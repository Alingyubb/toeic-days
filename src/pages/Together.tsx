import { useState, type FormEvent } from 'react'
import { duration, percent, shortDate, StatsNotice } from '@/components/Insights'
import type { GoalMetric } from '@/data/outbox'
import { useStats, type DailyActivity, type Person } from '@/data/StatsProvider'
import type { Goal } from '@/data/store'
import { useStudy } from '@/data/StudyProvider'
import { effortPoints, GOAL_METRICS, goalProgress, inRange, POINTS, totals, weekStart } from '@/lib/activity'
import { TOTAL_DAYS } from '@/lib/curriculum'
import { addDays, taipeiDate } from '@/lib/srs'

const STRIP_DAYS = 14

export function Together() {
  const { stats, failed } = useStats()
  const today = taipeiDate()
  const people = [stats?.me, stats?.partner].filter((p) => p !== undefined)
  const daily = stats?.daily ?? []
  return (
    <div className="grid gap-5">
      <h1 className="text-3xl font-bold">進度</h1>
      <StatsNotice failed={failed} outdated={!!stats?.outdated} cached={stats !== null} />
      {stats && !stats.partner && <p className="card p-5">另一位還沒註冊。對方建立帳號後，這裡會自動顯示兩人的進度。</p>}
      {people.length > 0 && (
        <>
          <WeeklyRace people={people} daily={daily} today={today} />
          <Comparison people={people} />
          <CheckInStrip people={people} daily={daily} today={today} />
        </>
      )}
      <Goals daily={daily} today={today} />
    </div>
  )
}

/** 顏色固定跟著人，不隨名次改變 */
const PERSON_COLOR = ['var(--series-listening)', 'var(--series-reading)']

function WeeklyRace({ people, daily, today }: { people: Person[]; daily: DailyActivity[]; today: string }) {
  const start = weekStart(today)
  const entries = people
    .map((person, i) => {
      const t = totals(inRange(daily.filter((d) => d.user_id === person.user_id), start, today))
      return { person, color: PERSON_COLOR[i]!, totals: t, points: effortPoints(t) }
    })
    .sort((a, b) => b.points - a.points)
  const best = Math.max(...entries.map((e) => e.points), 1)
  const tie = entries.length > 1 && entries[0]!.points === entries[1]!.points
  return (
    <section className="card grid gap-4 p-5" aria-labelledby="race">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="race" className="text-xl font-bold">本週排行榜</h2>
        <span className="text-sm text-ink-2">{shortDate(start)}～{shortDate(addDays(start, 6))}</span>
      </div>
      <ol className="grid gap-4">
        {entries.map(({ person, color, totals: t, points }, i) => (
          <li key={person.user_id} className="grid gap-1">
            <div className="flex items-baseline gap-2">
              <span className="font-en w-6 text-lg font-semibold">{tie ? 1 : i + 1}</span>
              <span className="grow font-bold">{person.display_name}</span>
              <span className="font-en text-xl font-semibold tabular-nums">{points}</span><span className="text-sm text-ink-2">點</span>
            </div>
            <div className="ml-8 h-2.5 overflow-hidden rounded-full bg-surface-2"><div className="h-full rounded-full" style={{ width: `${(points / best) * 100}%`, background: color }} /></div>
            <p className="ml-8 text-sm text-ink-2">學習 {t.minutes} 分鐘、複習 {t.reviewed} 個單字、完成 {t.tasks} 項任務、打卡 {t.checkIns} 天</p>
          </li>
        ))}
      </ol>
      <p className="text-sm text-ink-2">
        只比投入，不比分數：每分鐘 {POINTS.minute} 點、每個複習單字 {POINTS.word} 點、每項任務 {POINTS.task} 點、每天打卡 {POINTS.checkIn} 點。每週一重新計算。
      </p>
    </section>
  )
}

function Comparison({ people }: { people: Person[] }) {
  const rows: [string, (p: Person) => string][] = [
    ['完成天數', (p) => `${p.completed_days}／${TOTAL_DAYS}`],
    ['課程完成率', (p) => `${percent(p.completed_days, TOTAL_DAYS)}%`],
    ['連續打卡', (p) => `${p.streak} 天`],
    ['學過的單字', (p) => `${p.learned_words} 個`],
    ['已熟悉的單字', (p) => `${p.mastered_words} 個`],
    ['累計學習時間', (p) => duration(p.study_minutes)],
    // 對方的正確率資料庫不會提供，和還沒作答一樣顯示「無」
    ['測驗正確率', (p) => (p.accuracy === null ? '無' : `${Math.round(Number(p.accuracy) * 100)}%`)],
  ]
  return (
    <section className="card p-5" aria-labelledby="compare">
      <h2 id="compare" className="mb-3 text-xl font-bold">累計進度</h2>
      <table className="w-full text-left">
        <thead><tr className="text-ink-2"><td />{people.map((p) => <th key={p.user_id} scope="col" className="pb-2">{p.display_name}</th>)}</tr></thead>
        <tbody>
          {rows.map(([label, value]) => (
            <tr key={label} className="border-t border-line"><th scope="row" className="py-2 font-normal text-ink-2">{label}</th>{people.map((p) => <td key={p.user_id} className="font-semibold">{value(p)}</td>)}</tr>
          ))}
        </tbody>
      </table>
    </section>
  )
}

function CheckInStrip({ people, daily, today }: { people: Person[]; daily: DailyActivity[]; today: string }) {
  const dates = Array.from({ length: STRIP_DAYS }, (_, i) => addDays(today, i - STRIP_DAYS + 1))
  return (
    <section className="card grid gap-4 p-5" aria-labelledby="strip">
      <h2 id="strip" className="text-xl font-bold">最近 {STRIP_DAYS} 天打卡</h2>
      {people.map((person, i) => {
        const done = new Set(daily.filter((d) => d.user_id === person.user_id && d.checked_in).map((d) => d.day))
        return (
          <div key={person.user_id} className="grid gap-1.5">
            <p className="flex justify-between"><span className="font-semibold">{person.display_name}</span><span className="text-sm text-ink-2">{done.has(today) ? '今天已打卡' : '今天還沒打卡'}</span></p>
            <div className="grid gap-1" style={{ gridTemplateColumns: `repeat(${STRIP_DAYS}, minmax(0, 1fr))` }} role="img"
              aria-label={`最近 ${STRIP_DAYS} 天打卡 ${dates.filter((d) => done.has(d)).length} 天`}>
              {dates.map((date) => <span key={date} title={`${shortDate(date)}${done.has(date) ? ' 已打卡' : ''}`} className="aspect-square rounded" style={{ background: done.has(date) ? PERSON_COLOR[i] : 'var(--surface-2)' }} />)}
            </div>
          </div>
        )
      })}
      <p className="flex justify-between text-sm text-ink-2"><span>{shortDate(dates[0]!)}</span><span>今天</span></p>
    </section>
  )
}

function Goals({ daily, today }: { daily: DailyActivity[]; today: string }) {
  const { view, userId, record } = useStudy()
  const [editing, setEditing] = useState<Goal | 'new' | null>(null)
  const [deleting, setDeleting] = useState<string | null>(null)
  const goals = [...view.goals].sort((a, b) => b.ends_on.localeCompare(a.ends_on))
  return (
    <section className="card grid gap-4 p-5" aria-labelledby="goals">
      <div className="flex items-center justify-between gap-2">
        <h2 id="goals" className="text-xl font-bold">共同目標</h2>
        {editing === null && <button className="btn btn-quiet" onClick={() => setEditing('new')}>新增目標</button>}
      </div>
      {editing !== null && <GoalForm key={editing === 'new' ? 'new' : editing.id} goal={editing === 'new' ? null : editing} today={today} onClose={() => setEditing(null)} />}
      {goals.length === 0 && editing === null && <p className="text-ink-2">設定一個兩人一起完成的目標，例如「一起學 300 個單字」。</p>}
      <ul className="grid gap-4">
        {goals.map((goal) => {
          const value = goalProgress(goal, daily)
          const { label, unit } = GOAL_METRICS[goal.metric]
          const status = value >= goal.target ? '達成了！' : goal.ends_on < today ? '已結束' : goal.starts_on > today ? '還沒開始' : `${shortDate(goal.ends_on)} 截止`
          return (
            <li key={goal.id} className="grid gap-1.5 border-t border-line pt-4 first:border-0 first:pt-0">
              <div className="flex flex-wrap items-baseline justify-between gap-x-3"><span className="font-bold">{goal.title}</span><span className={`text-sm ${value >= goal.target ? 'font-semibold text-good' : 'text-ink-2'}`}>{status}</span></div>
              <progress className="study-progress" value={Math.min(value, goal.target)} max={goal.target} aria-label={`${goal.title}進度`} />
              <p className="text-sm text-ink-2">{label}：{value}／{goal.target} {unit}（{shortDate(goal.starts_on)}～{shortDate(goal.ends_on)}）</p>
              {goal.created_by === userId && (
                <div className="flex gap-2 text-sm">
                  <button className="chip" onClick={() => setEditing(goal)}>編輯</button>
                  <button className="chip text-bad" onClick={() => {
                    if (deleting !== goal.id) return setDeleting(goal.id)
                    record({ kind: 'goal-delete', id: goal.id })
                    setDeleting(null)
                  }}>{deleting === goal.id ? '再按一次就刪除' : '刪除'}</button>
                </div>
              )}
            </li>
          )
        })}
      </ul>
    </section>
  )
}

function GoalForm({ goal, today, onClose }: { goal: Goal | null; today: string; onClose: () => void }) {
  const { record } = useStudy()
  const [error, setError] = useState<string | null>(null)
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const text = (name: string) => String(form.get(name)).trim()
    const [starts_on, ends_on] = [text('starts_on'), text('ends_on')]
    if (ends_on < starts_on) return setError('結束日期不能早於開始日期。')
    const row = { id: goal?.id ?? crypto.randomUUID(), title: text('title'), metric: text('metric') as GoalMetric, target: Number(text('target')), starts_on, ends_on }
    if (record({ kind: 'goal', row })) onClose()
  }
  return (
    <form className="grid gap-4 rounded-2xl bg-surface-2 p-4 sm:grid-cols-2" onSubmit={submit}>
      <label className="grid gap-1 sm:col-span-2"><span className="font-semibold">目標名稱</span><input className="field" name="title" required maxLength={40} pattern=".*\S.*" defaultValue={goal?.title} placeholder="例如：聖誕節前一起學 300 個單字" /></label>
      <label className="grid gap-1"><span className="font-semibold">計算方式</span>
        <select className="field" name="metric" defaultValue={goal?.metric ?? 'words'}>{Object.entries(GOAL_METRICS).map(([key, { label }]) => <option key={key} value={key}>{label}</option>)}</select></label>
      <label className="grid gap-1"><span className="font-semibold">目標數量</span><input className="field" name="target" type="number" inputMode="numeric" min={1} max={100000} required defaultValue={goal?.target ?? 300} /></label>
      <label className="grid gap-1"><span className="font-semibold">開始</span><input className="field" name="starts_on" type="date" required defaultValue={goal?.starts_on ?? today} /></label>
      <label className="grid gap-1"><span className="font-semibold">結束</span><input className="field" name="ends_on" type="date" required defaultValue={goal?.ends_on ?? addDays(today, 13)} /></label>
      {error && <p role="alert" className="text-bad sm:col-span-2">{error}</p>}
      <div className="flex gap-2 sm:col-span-2"><button className="btn btn-primary">{goal ? '儲存' : '新增目標'}</button><button type="button" className="btn btn-quiet" onClick={onClose}>取消</button></div>
    </form>
  )
}
