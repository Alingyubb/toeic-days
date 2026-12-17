-- 測驗正確率一律只有本人看得到，不再由 profiles.share_scores 決定。
-- share_scores 欄位保留不用，避免舊版網頁儲存設定時出錯。

create or replace function public.get_shared_progress()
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
    case when p.id = (select auth.uid()) then
      (select round(avg(q.is_correct::int), 3) from public.quiz_answers q where q.user_id = p.id)
    end
  from public.profiles p
$$;
