-- 僅供已執行 0001、尚未套用 0002 與 0003 的專案使用。
-- 以下兩個版本在同一個交易內執行，失敗時不會只更新一部分。
begin;
-- 每天各能力、各 Part 的作答數與答對數，供儀表板和弱點分析使用

create view public.accuracy_daily with (security_invoker = true) as
select user_id,
       (occurred_at at time zone 'Asia/Taipei')::date as occurred_on,
       skill,
       part,
       count(*)::int as answered,
       (count(*) filter (where is_correct))::int as correct
from public.quiz_answers
group by 1, 2, 3, 4;

revoke all on public.accuracy_daily from public, anon, authenticated;
grant select on public.accuracy_daily to authenticated;

-- 測驗歷史、模考分數估算，以及共同目標需要的每日新學單字與完成天數

create view public.attempt_results with (security_invoker = true) as
select a.user_id,
       a.id,
       a.quiz_key,
       a.seconds,
       a.occurred_at,
       count(*)::int as answered,
       (count(*) filter (where q.is_correct))::int as correct,
       (count(*) filter (where q.skill = 'listening'))::int as listening_answered,
       (count(*) filter (where q.skill = 'listening' and q.is_correct))::int as listening_correct,
       (count(*) filter (where q.skill = 'reading'))::int as reading_answered,
       (count(*) filter (where q.skill = 'reading' and q.is_correct))::int as reading_correct
from public.quiz_attempts a
join public.quiz_answers q on q.attempt_id = a.id
group by a.id;

revoke all on public.attempt_results from public, anon, authenticated;
grant select on public.attempt_results to authenticated;

-- 回傳欄位改變，必須先刪除再建立
drop function public.get_shared_daily(date);

create function public.get_shared_daily(p_from date)
returns table (
  user_id uuid, day date, minutes int, words_reviewed int, words_learned int,
  tasks int, days_completed int, checked_in boolean
) language sql stable security definer set search_path = '' as $$
  with facts as (
    select s.user_id, s.occurred_on as day, s.seconds, 0 as reviewed, 0 as learned, 0 as tasks, 0 as days
    from public.study_sessions s
    union all
    select l.user_id, l.occurred_on, 0, count(distinct l.word_id)::int, 0, 0, 0
    from public.review_logs l group by 1, 2
    union all
    select w.user_id, w.first_learned_on, 0, 0, 1, 0, 0 from public.word_progress w
    union all
    select t.user_id, t.occurred_on, 0, 0, 0, 1, 0 from public.task_completions t
    union all
    select d.user_id, (d.occurred_at at time zone 'Asia/Taipei')::date, 0, 0, 0, 0, 1 from public.day_completions d
  )
  select f.user_id, f.day, (sum(f.seconds) / 60)::int, sum(f.reviewed)::int, sum(f.learned)::int,
         sum(f.tasks)::int, sum(f.days)::int,
         -- 和 checkins 的規則相同：完成一項任務，或複習滿 10 個不同單字
         sum(f.tasks) > 0 or sum(f.reviewed) >= 10
  from facts f
  where f.day >= p_from
  group by 1, 2
$$;

revoke all on function public.get_shared_daily(date) from public, anon, authenticated;
grant execute on function public.get_shared_daily(date) to authenticated;

commit;
