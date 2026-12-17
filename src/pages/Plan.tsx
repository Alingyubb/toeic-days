import { Link } from 'react-router-dom'
import { useStudy } from '@/data/StudyProvider'
import { currentDay, dayKind, PHASES, TOTAL_DAYS, type DayKind } from '@/lib/curriculum'
import { dayProgress } from '@/study/tasks'

const KIND_LABEL: Record<DayKind, string | null> = {
  lesson: null, checkpoint: '測驗', 'half-mock': '半模考', 'full-mock': '模考', 'final-review': '考前',
}

export function Plan() {
  const { view, days, tests, finalReview } = useStudy()
  const titles = new Map([...days, ...tests, ...finalReview].map((d) => [d.day, d.title]))
  const current = currentDay(view.completedDays)
  return (
    <div className="grid gap-6">
      <header className="grid gap-2">
        <h1 className="text-3xl font-bold">60 天計畫</h1>
        <p className="text-ink-2">
          已完成 {view.completedDays.size}／{TOTAL_DAYS} 天。每一天都可以自由選擇，建議從{current ? ` Day ${current} ` : '複習'}開始。
        </p>
        <progress className="study-progress" value={view.completedDays.size} max={TOTAL_DAYS} aria-label="60 天完成進度" />
      </header>
      {PHASES.map((phase) => {
        const range = Array.from({ length: phase.to - phase.from + 1 }, (_, i) => phase.from + i)
        return (
          <section key={phase.id} className="card grid gap-3 p-4 sm:p-5" aria-labelledby={`phase-${phase.id}`}>
            <div>
              <h2 id={`phase-${phase.id}`} className="text-xl font-bold">{phase.title}</h2>
              <p className="text-sm text-ink-2">Day {phase.from}～{phase.to}　{phase.focus}</p>
            </div>
            <ol className="grid grid-cols-5 gap-2 sm:grid-cols-10">
              {range.map((day) => {
                const done = view.completedDays.has(day)
                const progress = dayProgress(day, view)
                const status = done ? '完成' : day === current ? '目前' : progress > 0 ? `${Math.round(progress * 100)}%` : KIND_LABEL[dayKind(day)]
                const title = titles.get(day)
                const cell = <><span className="font-en text-lg font-semibold tabular-nums">{day}</span><span className="text-xs">{status ?? (title ? '未開始' : '準備中')}</span></>
                return (
                  <li key={day}>
                    {title ? (
                      <Link to={`/day/${day}`} className="day-cell" data-state={done ? 'done' : day === current ? 'current' : 'open'} title={title} aria-label={`Day ${day} ${title}，${status ?? '未開始'}`}>{cell}</Link>
                    ) : (
                      <span className="day-cell" data-state="locked">{cell}</span>
                    )}
                  </li>
                )
              })}
            </ol>
            <details>
              <summary className="cursor-pointer text-sm font-semibold text-brand">每天學什麼</summary>
              <ul className="grid gap-x-6 pt-2 sm:grid-cols-2">
                {range.map((day) => titles.has(day) && (
                  <li key={day}><Link to={`/day/${day}`} className="flex gap-3 border-t border-line py-1.5 hover:text-brand"><span className="font-en w-14 shrink-0 font-semibold">Day {day}</span>{titles.get(day)}</Link></li>
                ))}
              </ul>
            </details>
          </section>
        )
      })}
      {titles.size < TOTAL_DAYS && <p className="text-sm text-ink-2">虛線框的日子教材還在準備中，完成後就會自動開放。</p>}
    </div>
  )
}
