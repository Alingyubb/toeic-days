import { lazy, Suspense, useState } from 'react'
import { Link } from 'react-router-dom'
import { BadgeWall } from '@/components/Badges'
import { AbilityCard, duration, percent, ScoreCard, shortDate, StatsNotice, Tile, WeaknessCard } from '@/components/Insights'
import { StudyHeatmap } from '@/components/StudyHeatmap'
import { useStats, type AttemptRow } from '@/data/StatsProvider'
import { useStudy } from '@/data/StudyProvider'
import { byWeek, type WeekSummary } from '@/lib/activity'
import { TOTAL_DAYS } from '@/lib/curriculum'
import { MASTERED_LEVEL, taipeiDate } from '@/lib/srs'
import { formatTime } from '@/quiz/AnswerReview'
import { DRILL_TYPES, parseDrillKey } from '@/quiz/drill'
import { PART_NAMES, WORD_MODES, type WordMode } from '@/quiz/items'

const WeeklyChart = lazy(() => import('@/components/WeeklyChart'))
const WEEKS = 8
const PAGE = 10

const TASK_NAMES: Record<string, string> = {
  grammar: '文法練習', listening: '聽力練習', reading: '閱讀練習', practice: 'Part 5 練習', quiz: '每日小測驗',
  basics: '短句聽力', sentences: '例句聽力', cloze: '例句填空',
  words: '單字測驗', test: '階段測驗', mistakes: '錯題重新測驗', 'mock-listening': '模考聽力', 'mock-reading': '模考閱讀',
}

/** 把存進資料庫的測驗代號轉成看得懂的名稱 */
export function quizName(key: string): string {
  const daily = /^day-(\d+)-(.+)$/.exec(key)
  if (daily) return `Day ${daily[1]}　${TASK_NAMES[daily[2]!] ?? '測驗'}`
  const part = /^part:(\d)$/.exec(key)
  if (part) return `Part ${part[1]} ${PART_NAMES[Number(part[1])]}`
  const vocab = /^vocab:([^:]+):/.exec(key)
  if (vocab) return `單字測驗　${WORD_MODES[vocab[1] as WordMode] ?? '綜合'}`
  const drill = parseDrillKey(key)
  if (drill) return `刷題　${drill.types.length === 1 ? DRILL_TYPES[drill.types[0]!] : '綜合'}`
  return key === 'mistakes' ? '錯題重新測驗' : '測驗'
}

export function StatsPage() {
  const { view } = useStudy()
  const { stats, failed } = useStats()
  const today = taipeiDate()
  const mine = (stats?.daily ?? []).filter((d) => d.user_id === stats?.me?.user_id)
  const weeks = byWeek(mine, today, WEEKS)
  const accuracy = stats?.accuracy ?? []
  const answered = accuracy.reduce((sum, r) => sum + r.answered, 0)
  const progress = [...view.progress.values()]

  return (
    <div className="grid gap-5">
      <h1 className="text-3xl font-bold">學習統計</h1>
      <StatsNotice failed={failed} outdated={!!stats?.outdated} cached={stats !== null} />
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <Tile label="完成課程" value={`${view.completedDays.size}／${TOTAL_DAYS}`} note={`完成率 ${percent(view.completedDays.size, TOTAL_DAYS)}%`} />
        <Tile label="累計學習時間" value={duration(stats?.me?.study_minutes ?? 0)} />
        <Tile label="連續打卡" value={`${stats?.me?.streak ?? 0} 天`} note={`最長 ${stats?.me?.longest_streak ?? 0} 天`} />
        <Tile label="學過的單字" value={`${progress.length} 個`} />
        <Tile label="已熟悉的單字" value={`${progress.filter((p) => p.level >= MASTERED_LEVEL).length} 個`} note="複習間隔 14 天以上" />
        <Tile label="測驗正確率" value={answered > 0 ? `${percent(accuracy.reduce((s, r) => s + r.correct, 0), answered)}%` : '－'} note={answered > 0 ? `共作答 ${answered} 題` : '還沒有作答'} />
      </dl>
      <div className="grid gap-5 lg:grid-cols-2">
        <WeeklyCard id="week-minutes" title="每週學習時間" unit="分鐘" weeks={weeks} pick={(w) => w.minutes} />
        <WeeklyCard id="week-words" title="每週新學單字" unit="個" weeks={weeks} pick={(w) => w.learned} />
        <AbilityCard rows={accuracy} />
        <WeaknessCard rows={accuracy} />
        <section className="card grid content-start gap-4 p-5" aria-labelledby="heat">
          <h2 id="heat" className="text-xl font-bold">學習紀錄</h2>
          <StudyHeatmap daily={mine} today={today} />
        </section>
        <ScoreCard attempts={stats?.attempts ?? []} />
      </div>
      <BadgeWall />
      <History attempts={stats?.attempts ?? []} />
    </div>
  )
}

function WeeklyCard({ id, title, unit, weeks, pick }: { id: string; title: string; unit: string; weeks: WeekSummary[]; pick: (week: WeekSummary) => number }) {
  const points = weeks.map((week) => ({ week: shortDate(week.start), value: pick(week) }))
  const empty = points.every((p) => p.value === 0)
  return (
    <section className="card grid content-start gap-4 p-5" aria-labelledby={id}>
      <h2 id={id} className="text-xl font-bold">{title}</h2>
      {empty ? (
        <p className="text-ink-2">開始學習後，這裡會顯示最近 {WEEKS} 週的變化。</p>
      ) : (
        <>
          <Suspense fallback={<p className="h-50 text-ink-2">載入圖表中…</p>}><WeeklyChart points={points} unit={unit} /></Suspense>
          <details>
            <summary className="cursor-pointer text-sm font-semibold text-brand">看表格</summary>
            <table className="mt-2 w-full text-left text-sm">
              <thead><tr className="text-ink-2"><th>週一日期</th><th>{title.replace('每週', '')}</th></tr></thead>
              <tbody>{points.map((p) => <tr key={p.week} className="border-t border-line"><td className="py-1">{p.week}</td><td>{p.value} {unit}</td></tr>)}</tbody>
            </table>
          </details>
        </>
      )}
    </section>
  )
}

function History({ attempts }: { attempts: AttemptRow[] }) {
  const [limit, setLimit] = useState(PAGE)
  return (
    <section className="card grid gap-3 p-5" aria-labelledby="history">
      <h2 id="history" className="text-xl font-bold">測驗紀錄</h2>
      {attempts.length === 0 ? <p className="text-ink-2">做完測驗後，可以在這裡回頭看每一題的解析。</p> : (
        <ul>
          {attempts.slice(0, limit).map((a) => (
            <li key={a.id} className="border-t border-line first:border-0">
              <Link to={`/attempts/${a.id}`} className="flex flex-wrap items-baseline gap-x-3 py-2.5 hover:text-brand">
                <span className="grow font-semibold">{quizName(a.quiz_key)}</span>
                <span className="font-en tabular-nums">{a.correct}／{a.answered}</span>
                <span className="text-sm text-ink-2">{formatTime(a.seconds)}</span>
                <span className="text-sm text-ink-2">{shortDate(taipeiDate(new Date(a.occurred_at)))}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {attempts.length > limit && <button className="btn btn-quiet justify-self-center" onClick={() => setLimit(limit + PAGE * 2)}>顯示更多</button>}
    </section>
  )
}
