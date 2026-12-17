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
