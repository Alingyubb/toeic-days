-- TOEIC 60 Days：初始資料庫結構
-- 原則：事件只新增不修改、id 由前端產生；統計數字一律由事件推導。

create schema if not exists private;
revoke all on schema private from public;

-- ───────────── 帳號與註冊白名單 ─────────────
-- Email 屬於個人資料，只在 Supabase 後台新增，不寫進 repo。
create table private.allowed_emails (
  email text primary key check (email = lower(email))
);

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null check (char_length(display_name) between 1 and 20),
  daily_minutes smallint not null default 90 check (daily_minutes between 15 and 240),
  share_scores boolean not null default true,
  created_at timestamptz not null default now()
);

create function private.enforce_allowlist() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.email is null
     or not exists (select 1 from private.allowed_emails a where a.email = lower(new.email)) then
    raise exception 'email_not_allowed';
  end if;
  return new;
end $$;

create trigger enforce_allowlist before insert or update of email on auth.users
  for each row execute function private.enforce_allowlist();

create function private.create_profile() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, coalesce(nullif(left(trim(new.raw_user_meta_data ->> 'display_name'), 20), ''), '學習者'));
  return new;
end $$;

create trigger create_profile after insert on auth.users
  for each row execute function private.create_profile();

-- 裝置時鐘可能過快，避免把紀錄寫到未來
create function private.clamp_occurred_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.occurred_at := least(new.occurred_at, now());
  return new;
end $$;

-- ───────────── 單字 ─────────────
create table public.custom_words (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  word text not null check (char_length(word) between 1 and 80),
  meaning_zh text not null check (char_length(meaning_zh) between 1 and 200),
  pos text,
  ipa text,
  example_en text,
  example_zh text,
  collocations text[] not null default '{}',
  category text,
  difficulty smallint check (difficulty between 1 and 5),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index on public.custom_words (user_id);

create table public.favorites (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  word_id text not null check (char_length(word_id) between 1 and 80),
  created_at timestamptz not null default now(),
  primary key (user_id, word_id)
);

-- rating：1 不會、2 不熟、3 普通、4 已熟悉。測驗答對記為 3，答錯記為 1。
create table public.review_logs (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  word_id text not null check (char_length(word_id) between 1 and 80),
  rating smallint not null check (rating between 1 and 4),
  source text not null check (source in ('card', 'quiz')),
  occurred_at timestamptz not null,
  occurred_on date not null generated always as ((occurred_at at time zone 'Asia/Taipei')::date) stored
);
create index on public.review_logs (user_id, word_id, occurred_at);
create index on public.review_logs (user_id, occurred_on);

-- 由 review_logs 推導，前端只能讀取
create table public.word_progress (
  user_id uuid not null references auth.users (id) on delete cascade,
  word_id text not null,
  level smallint not null check (level between 1 and 5),
  last_rating smallint not null,
  correct_count integer not null,
  wrong_count integer not null,
  first_learned_on date not null,
  last_reviewed_on date not null,
  due_on date not null,
  primary key (user_id, word_id)
);
create index on public.word_progress (user_id, due_on);

-- 依時間順序重播整段歷程，所以離線紀錄晚到或順序錯亂，結果都相同
create function private.rebuild_word(p_user uuid, p_word text) returns void
language plpgsql set search_path = '' as $$
declare
  intervals constant int[] := array[1, 3, 7, 14, 30];
  r record;
  lv int := 0;
  due date;
  first_on date;
  last_on date;
  last_rate int;
  ok int := 0;
  bad int := 0;
begin
  perform pg_advisory_xact_lock(hashtextextended(p_user::text || ':' || p_word, 0));
  for r in
    select l.rating, l.occurred_on from public.review_logs l
    where l.user_id = p_user and l.word_id = p_word
    order by l.occurred_at, l.id
  loop
    first_on := coalesce(first_on, r.occurred_on);
    last_on := r.occurred_on;
    last_rate := r.rating;
    if r.rating >= 3 then ok := ok + 1; else bad := bad + 1; end if;

    if r.rating = 1 then
      lv := 1;
    elsif r.rating = 2 then
      lv := greatest(lv - 1, 1);
    elsif due is null or r.occurred_on >= due then
      lv := least(lv + r.rating - 2, 5);
    else
      continue; -- 還沒到期就答對，不升級也不延後
    end if;
    due := r.occurred_on + intervals[lv];
  end loop;

  if first_on is null then return; end if;
  insert into public.word_progress
    (user_id, word_id, level, last_rating, correct_count, wrong_count, first_learned_on, last_reviewed_on, due_on)
  values (p_user, p_word, lv, last_rate, ok, bad, first_on, last_on, due)
  on conflict (user_id, word_id) do update set
    level = excluded.level, last_rating = excluded.last_rating,
    correct_count = excluded.correct_count, wrong_count = excluded.wrong_count,
    first_learned_on = excluded.first_learned_on, last_reviewed_on = excluded.last_reviewed_on,
    due_on = excluded.due_on;
end $$;

create function private.on_review_logs() returns trigger
language plpgsql security definer set search_path = '' as $$
declare k record;
begin
  -- 固定排序，避免兩台裝置同時上傳時互相鎖死
  for k in select distinct n.user_id, n.word_id from new_rows n order by 1, 2 loop
    perform private.rebuild_word(k.user_id, k.word_id);
  end loop;
  return null;
end $$;

create trigger clamp before insert on public.review_logs
  for each row execute function private.clamp_occurred_at();
create trigger rebuild after insert on public.review_logs
  referencing new table as new_rows for each statement execute function private.on_review_logs();

-- ───────────── 課程與學習時間 ─────────────
create table public.task_completions (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  day smallint not null check (day between 1 and 60),
  task text not null check (task ~ '^[a-z][a-z0-9-]{1,30}$'),
  occurred_at timestamptz not null,
  occurred_on date not null generated always as ((occurred_at at time zone 'Asia/Taipei')::date) stored,
  primary key (user_id, day, task)
);
create trigger clamp before insert on public.task_completions
  for each row execute function private.clamp_occurred_at();

create table public.day_completions (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  day smallint not null check (day between 1 and 60),
  occurred_at timestamptz not null,
  primary key (user_id, day)
);
create trigger clamp before insert on public.day_completions
  for each row execute function private.clamp_occurred_at();

create table public.study_sessions (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  activity text not null check (activity ~ '^[a-z][a-z0-9-]{1,30}$'),
  seconds integer not null check (seconds between 1 and 14400),
  occurred_at timestamptz not null,
  occurred_on date not null generated always as ((occurred_at at time zone 'Asia/Taipei')::date) stored
);
create index on public.study_sessions (user_id, occurred_on);
create trigger clamp before insert on public.study_sessions
  for each row execute function private.clamp_occurred_at();

-- ───────────── 測驗 ─────────────
create table public.quiz_attempts (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  quiz_key text not null check (char_length(quiz_key) between 1 and 80),
  seconds integer not null check (seconds between 0 and 14400),
  occurred_at timestamptz not null,
  unique (id, user_id)
);
create index on public.quiz_attempts (user_id, occurred_at);
create trigger clamp before insert on public.quiz_attempts
  for each row execute function private.clamp_occurred_at();

create table public.quiz_answers (
  attempt_id uuid not null,
  user_id uuid not null default auth.uid(),
  question_id text not null check (char_length(question_id) between 1 and 80),
  skill text not null check (skill in ('listening', 'reading', 'grammar', 'vocabulary')),
  part smallint check (part between 1 and 7),
  choice text check (char_length(choice) <= 200),
  is_correct boolean not null,
  occurred_at timestamptz not null,
  primary key (attempt_id, question_id),
  -- 連同 user_id 一起參照，無法把答案掛到別人的測驗上
  foreign key (attempt_id, user_id) references public.quiz_attempts (id, user_id) on delete cascade
);
create index on public.quiz_answers (user_id, question_id, occurred_at);
create trigger clamp before insert on public.quiz_answers
  for each row execute function private.clamp_occurred_at();

-- 測驗、答案和單字複習一次寫入，要嘛全部成功，要嘛全部不寫
create function public.submit_quiz(p_attempt jsonb, p_answers jsonb, p_reviews jsonb default '[]')
returns void language plpgsql security invoker set search_path = '' as $$
begin
  insert into public.quiz_attempts (id, quiz_key, seconds, occurred_at)
  select a.id, a.quiz_key, a.seconds, a.occurred_at
  from jsonb_to_record(p_attempt) as a(id uuid, quiz_key text, seconds int, occurred_at timestamptz)
  on conflict do nothing;

  insert into public.quiz_answers (attempt_id, question_id, skill, part, choice, is_correct, occurred_at)
  select (p_attempt ->> 'id')::uuid, q.question_id, q.skill, q.part, q.choice, q.is_correct, q.occurred_at
  from jsonb_to_recordset(p_answers)
    as q(question_id text, skill text, part smallint, choice text, is_correct boolean, occurred_at timestamptz)
  on conflict do nothing;

  insert into public.review_logs (id, word_id, rating, source, occurred_at)
  select r.id, r.word_id, r.rating, 'quiz', r.occurred_at
  from jsonb_to_recordset(p_reviews) as r(id uuid, word_id text, rating smallint, occurred_at timestamptz)
  on conflict do nothing;
end $$;

-- 最後一次答錯之後，再答對兩次才算訂正完成
create view public.mistakes with (security_invoker = true) as
select a.user_id, a.question_id, w.wrong_count, w.last_wrong_at,
       count(*) filter (where a.is_correct and a.occurred_at > w.last_wrong_at) >= 2 as resolved
from public.quiz_answers a
join (
  select user_id, question_id, count(*)::int as wrong_count, max(occurred_at) as last_wrong_at
  from public.quiz_answers where not is_correct group by user_id, question_id
) w using (user_id, question_id)
group by a.user_id, a.question_id, w.wrong_count, w.last_wrong_at;

-- ───────────── 打卡、徽章、共同目標 ─────────────
-- 當天完成一項任務，或複習滿 10 個不同單字
create view public.checkins with (security_invoker = true) as
select user_id, occurred_on from public.task_completions
union
select user_id, occurred_on from public.review_logs
group by user_id, occurred_on having count(distinct word_id) >= 10;

create table public.badges (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  badge text not null check (badge ~ '^[a-z][a-z0-9-]{1,30}$'),
  earned_at timestamptz not null default now(),
  primary key (user_id, badge)
);

create table public.shared_goals (
  id uuid primary key,
  created_by uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 40),
  metric text not null check (metric in ('days', 'words', 'minutes', 'checkins')),
  target integer not null check (target > 0),
  starts_on date not null,
  ends_on date not null check (ends_on >= starts_on)
);

-- ───────────── 雙人共享（只回傳彙總） ─────────────
create function public.get_shared_progress()
returns table (
  user_id uuid, display_name text, completed_days int, streak int, longest_streak int,
  learned_words int, mastered_words int, study_minutes int, accuracy numeric
) language sql stable security definer set search_path = '' as $$
  with islands as (
    select c.user_id, max(c.occurred_on) as last_on, count(*)::int as len
    from (
      select k.user_id, k.occurred_on,
             k.occurred_on - (row_number() over (partition by k.user_id order by k.occurred_on))::int as grp
      from public.checkins k
    ) c group by c.user_id, c.grp
  )
  select p.id, p.display_name,
    (select count(*)::int from public.day_completions d where d.user_id = p.id),
    -- 今天還沒打卡時，昨天為止的連續天數仍然保留
    coalesce((select i.len from islands i where i.user_id = p.id
              and i.last_on >= (now() at time zone 'Asia/Taipei')::date - 1), 0),
    coalesce((select max(i.len) from islands i where i.user_id = p.id), 0),
    (select count(*)::int from public.word_progress w where w.user_id = p.id),
    (select count(*)::int from public.word_progress w where w.user_id = p.id and w.level >= 4),
    (select (coalesce(sum(s.seconds), 0) / 60)::int from public.study_sessions s where s.user_id = p.id),
    case when p.share_scores or p.id = (select auth.uid()) then
      (select round(avg(q.is_correct::int), 3) from public.quiz_answers q where q.user_id = p.id)
    end
  from public.profiles p
$$;

create function public.get_shared_daily(p_from date)
returns table (user_id uuid, day date, minutes int, words_reviewed int, tasks int, checked_in boolean)
language sql stable security definer set search_path = '' as $$
  with m as (
    select s.user_id, s.occurred_on, (sum(s.seconds) / 60)::int as minutes
    from public.study_sessions s where s.occurred_on >= p_from group by 1, 2
  ), w as (
    select l.user_id, l.occurred_on, count(distinct l.word_id)::int as words
    from public.review_logs l where l.occurred_on >= p_from group by 1, 2
  ), t as (
    select c.user_id, c.occurred_on, count(*)::int as tasks
    from public.task_completions c where c.occurred_on >= p_from group by 1, 2
  )
  select user_id, occurred_on, coalesce(m.minutes, 0), coalesce(w.words, 0), coalesce(t.tasks, 0),
         coalesce(t.tasks, 0) > 0 or coalesce(w.words, 0) >= 10
  from m full join w using (user_id, occurred_on) full join t using (user_id, occurred_on)
$$;

-- ───────────── 權限 ─────────────
-- 先全部收回，再逐項開放；不依賴 Supabase 專案的預設授權
revoke all on all tables in schema public from public, anon, authenticated;
revoke all on all functions in schema public from public, anon, authenticated;
revoke all on all functions in schema private from public, anon, authenticated;

grant select on public.profiles, public.word_progress, public.mistakes, public.checkins to authenticated;
grant update (display_name, daily_minutes, share_scores) on public.profiles to authenticated;
grant select, insert on public.review_logs, public.task_completions, public.day_completions,
  public.study_sessions, public.quiz_attempts, public.quiz_answers, public.badges to authenticated;
grant select, insert, delete on public.favorites to authenticated;
grant select, insert, update on public.custom_words to authenticated;
grant select, insert, update, delete on public.shared_goals to authenticated;
grant execute on function public.submit_quiz(jsonb, jsonb, jsonb),
  public.get_shared_progress(), public.get_shared_daily(date) to authenticated;

alter table private.allowed_emails enable row level security;
alter table public.profiles enable row level security;
alter table public.shared_goals enable row level security;

create policy own_select on public.profiles for select to authenticated using (id = (select auth.uid()));
create policy own_update on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

create policy all_select on public.shared_goals for select to authenticated using (true);
create policy own_insert on public.shared_goals for insert to authenticated
  with check (created_by = (select auth.uid()));
create policy own_update on public.shared_goals for update to authenticated
  using (created_by = (select auth.uid())) with check (created_by = (select auth.uid()));
create policy own_delete on public.shared_goals for delete to authenticated
  using (created_by = (select auth.uid()));

-- 其餘個人資料表規則相同：只能碰自己的列。能做哪些動作由上面的 grant 決定。
do $$
declare t text;
begin
  foreach t in array array['custom_words', 'favorites', 'review_logs', 'word_progress', 'task_completions',
    'day_completions', 'study_sessions', 'quiz_attempts', 'quiz_answers', 'badges'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy own_rows on public.%I for all to authenticated
      using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))', t);
  end loop;
end $$;
