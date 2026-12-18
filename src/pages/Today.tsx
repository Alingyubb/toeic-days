import { Link } from 'react-router-dom'
import { ExamCountdown } from '@/components/ExamCountdown'
import { AbilityCard, duration, percent, ScoreCard, StatsNotice, Tile, WeaknessCard } from '@/components/Insights'
import { StudyHeatmap } from '@/components/StudyHeatmap'
import { useStats, type Person } from '@/data/StatsProvider'
import { useStudy } from '@/data/StudyProvider'
import { currentDay, TOTAL_DAYS } from '@/lib/curriculum'
import { MASTERED_LEVEL, taipeiDate } from '@/lib/srs'
import { dayProgress, remainingTasks, useWorkload } from '@/study/tasks'

export function Today() {
  const { view, days, tests, finalReview, userId } = useStudy()
  const { stats, failed } = useStats()
  const today = taipeiDate()
  const load = useWorkload()
  const day = currentDay(view.completedDays)
  const info = [...days, ...tests, ...finalReview].find((d) => d.day === day)
  const left = day && info ? remainingTasks(day, view, load) : []
  const mine = (stats?.daily ?? []).filter((d) => d.user_id === userId)
  const minutes = mine.find((d) => d.day === today)?.minutes ?? 0
  const goal = view.profile.daily_minutes
  const accuracy = stats?.accuracy ?? []
  const answered = accuracy.reduce((sum, r) => sum + r.answered, 0)
  const progress = [...view.progress.values()]

  return (
    <div className="grid gap-5">
      <section className="card grid gap-4 p-6 sm:p-8">
        {day === null ? (
          <>
            <h1 className="text-3xl font-bold">60 天全部完成了</h1>
            <p className="text-ink-2">單字庫會繼續安排複習，每天花幾分鐘就能維持記憶。</p>
          </>
        ) : (
          <>
            <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-1">
              <h1 className="font-en text-5xl font-semibold">Day {day}</h1>
              <p className="text-ink-2">已完成 {view.completedDays.size} 天，還有 {TOTAL_DAYS - view.completedDays.size} 天</p>
            </div>
            {info ? (
              <>
                <p className="text-xl font-bold">{info.title}</p>
                <p className="text-sm text-ink-2">今日必做任務已完成 {Math.round(dayProgress(day, view) * 100)}%</p>
                <progress className="study-progress" value={dayProgress(day, view)} max={1} aria-label="今日必做任務進度" />
                {left.length > 0 && <p className="text-ink-2">還有 {left.length} 項必做任務：{left.map((t) => t.label).join('、')}，約 {left.reduce((sum, t) => sum + t.minutes, 0)} 分鐘</p>}
              </>
            ) : (
              <p className="text-ink-2">這一天的教材還在準備中，可以先複習學過的單字。</p>
            )}
          </>
        )}
        <div className="flex flex-wrap gap-2">
          {info && <Link className="btn btn-primary" to={`/day/${day}`}>{view.tasks.get(day!)?.size ? '繼續學習' : '開始學習'}</Link>}
          {load.due > 0 && <Link className={`btn ${info ? 'btn-quiet' : 'btn-primary'}`} to="/cards?set=due&from=/today">複習 {load.due} 個單字</Link>}
          {load.mistakes > 0 && <Link className="btn btn-quiet" to="/mistakes">訂正 {load.mistakes} 題</Link>}
          <Link className="btn btn-quiet" to="/drill">刷題</Link>
        </div>
        <div className="grid gap-1 border-t border-line pt-4">
          <p className="flex justify-between text-sm"><span>今天的學習時間</span><span>{minutes}／{goal} 分鐘{minutes >= goal && '，達標了！'}</span></p>
          <progress className="study-progress" value={Math.min(minutes, goal)} max={goal} aria-label="今天的學習時間" />
        </div>
      </section>

      <ExamCountdown userId={userId} today={today} lessonsLeft={TOTAL_DAYS - view.completedDays.size} />

      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Tile label="連續打卡" value={stats?.me ? `${stats.me.streak} 天` : '－'} note={stats?.me && `最長 ${stats.me.longest_streak} 天`} />
        <Tile label="累計學習時間" value={stats?.me ? duration(stats.me.study_minutes) : '－'} />
        <Tile label="學過的單字" value={`${progress.length} 個`} note={`已熟悉 ${progress.filter((p) => p.level >= MASTERED_LEVEL).length} 個`} />
        <Tile label="測驗正確率" value={answered > 0 ? `${percent(accuracy.reduce((s, r) => s + r.correct, 0), answered)}%` : '－'} note={answered > 0 ? `共作答 ${answered} 題` : '還沒有作答'} />
      </dl>
      <StatsNotice failed={failed} outdated={!!stats?.outdated} cached={stats !== null} />

      <div className="grid gap-5 lg:grid-cols-2">
        <section className="card grid content-start gap-4 p-5" aria-labelledby="heat">
          <h2 id="heat" className="text-xl font-bold">學習紀錄</h2>
          <StudyHeatmap daily={mine} today={today} />
        </section>
        <Partner partner={stats?.partner} loaded={stats !== null} />
        <AbilityCard rows={accuracy} />
        <WeaknessCard rows={accuracy} />
        <ScoreCard attempts={stats?.attempts ?? []} />
        <Link to="/stats" className="card grid content-center justify-items-center gap-1 p-6 text-center hover:border-brand">
          <span className="text-xl font-bold">學習統計與徽章</span>
          <span className="text-ink-2">每週變化、測驗紀錄，已獲得 {view.badges.size} 個徽章</span>
        </Link>
      </div>
    </div>
  )
}

function Partner({ partner, loaded }: { partner: Person | undefined; loaded: boolean }) {
  return (
    <section className="card grid content-start gap-4 p-5" aria-labelledby="partner">
      <div className="flex items-baseline justify-between gap-2">
        <h2 id="partner" className="text-xl font-bold">{partner ? `${partner.display_name}的進度` : '另一位的進度'}</h2>
        {partner && <Link to="/together" className="shrink-0 font-semibold text-brand">排行榜</Link>}
      </div>
      {partner ? (
        <dl className="grid grid-cols-2 gap-3">
          {[
            ['完成天數', `${partner.completed_days}／${TOTAL_DAYS}`],
            ['連續打卡', `${partner.streak} 天`],
            ['學過的單字', `${partner.learned_words} 個`],
            ['學習時間', duration(partner.study_minutes)],
          ].map(([label, value]) => (
            <div key={label}><dt className="text-sm text-ink-2">{label}</dt><dd className="font-en text-xl font-semibold">{value}</dd></div>
          ))}
        </dl>
      ) : (
        <p className="text-ink-2">{loaded ? '對方註冊後，這裡會顯示學習進度。' : '讀取中…'}</p>
      )}
    </section>
  )
}
