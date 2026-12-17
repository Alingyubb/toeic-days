import { useState } from 'react'
import type { DailyActivity } from '@/data/StatsProvider'
import { addDays } from '@/lib/srs'

const WEEKS = 12
const WEEKDAYS = ['一', '二', '三', '四', '五', '六', '日']
const STEPS = [1, 20, 45, 75]
const level = (minutes: number) => STEPS.filter((step) => minutes >= step).length
const label = (date: string) => `${Number(date.slice(5, 7))} 月 ${Number(date.slice(8))} 日`

/** 最近 12 週的每日學習時間。點一格或用滑鼠移過去，下方會顯示當天數字。 */
export function StudyHeatmap({ daily, today }: { daily: DailyActivity[]; today: string }) {
  const byDate = new Map(daily.map((row) => [row.day, row]))
  const weekday = (new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7
  const first = addDays(today, -weekday - (WEEKS - 1) * 7)
  const dates = Array.from({ length: WEEKS * 7 }, (_, i) => addDays(first, i)).filter((date) => date <= today)
  const [selected, setSelected] = useState(today)
  const shown = byDate.get(selected)
  const studied = dates.filter((date) => (byDate.get(date)?.minutes ?? 0) > 0 || byDate.get(date)?.checked_in)

  return (
    <div className="grid gap-3">
      <div className="flex max-w-md gap-2">
        <div aria-hidden className="grid grid-rows-7 gap-[3px] text-xs text-ink-2">
          {WEEKDAYS.map((day) => <span key={day} className="grid place-items-center">{day}</span>)}
        </div>
        <div
          role="img"
          aria-label={`最近 ${WEEKS} 週有 ${studied.length} 天學習紀錄`}
          className="grid grow grid-flow-col grid-rows-7 gap-[3px]"
          style={{ gridTemplateColumns: `repeat(${WEEKS}, minmax(0, 1fr))` }}
        >
          {dates.map((date) => (
            <span
              key={date}
              className="heat"
              data-level={level(byDate.get(date)?.minutes ?? 0)}
              data-selected={date === selected}
              onPointerEnter={() => setSelected(date)}
              onClick={() => setSelected(date)}
            />
          ))}
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <p aria-live="polite">
          <span className="mr-2 font-semibold">{selected === today ? '今天' : label(selected)}</span>
          {shown ? `${shown.minutes} 分鐘，複習 ${shown.words_reviewed} 個單字` : '沒有紀錄'}
        </p>
        <p aria-hidden className="flex items-center gap-1 text-ink-2">
          少{[0, 1, 2, 3, 4].map((n) => <span key={n} className="heat size-4" data-level={n} />)}多
        </p>
      </div>
      {studied.length > 0 && (
        <details>
          <summary className="cursor-pointer text-sm font-semibold text-brand">看表格</summary>
          <table className="mt-2 w-full text-left text-sm">
            <thead><tr className="text-ink-2"><th>日期</th><th>學習時間</th><th>複習單字</th><th>完成任務</th></tr></thead>
            <tbody>
              {studied.toReversed().map((date) => {
                const row = byDate.get(date)!
                return <tr key={date} className="border-t border-line"><td className="py-1">{label(date)}</td><td>{row.minutes} 分鐘</td><td>{row.words_reviewed} 個</td><td>{row.tasks} 項</td></tr>
              })}
            </tbody>
          </table>
        </details>
      )}
    </div>
  )
}
