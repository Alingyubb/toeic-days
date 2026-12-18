import { useState } from 'react'
import { daysUntil, examAdvice, readExamDate, saveExamDate } from '@/lib/exam'

export function ExamCountdown({ userId, today, lessonsLeft }: { userId: string; today: string; lessonsLeft: number }) {
  const [date, setDate] = useState(() => readExamDate(userId))
  const [editing, setEditing] = useState(false)
  const save = (next: string | null) => {
    saveExamDate(userId, next)
    setDate(next)
    setEditing(false)
  }
  const left = date ? daysUntil(date, today) : null

  return (
    <section className="card grid gap-3 p-5" aria-labelledby="exam">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="exam" className="text-xl font-bold">
          {left === null ? '考試日期' : left > 0 ? <>距離考試還有 <span className="font-en text-brand">{left}</span> 天</> : left === 0 ? '今天考試' : '考試已結束'}
        </h2>
        {date && !editing && <button className="btn btn-quiet" onClick={() => setEditing(true)}>更改日期</button>}
      </div>
      <p className="text-ink-2">{date ? examAdvice(date, today, lessonsLeft) : '設定考試日期後，會算出課程什麼時候能做完。'}</p>
      {(!date || editing) && (
        <form className="flex flex-wrap items-end gap-2" onSubmit={(event) => { event.preventDefault(); save(String(new FormData(event.currentTarget).get('date')) || null) }}>
          <label className="grid gap-1"><span className="text-sm">日期（只存在這台裝置）</span>
            <input className="field" type="date" name="date" min={today} required defaultValue={left !== null && left >= 0 ? date! : ''} /></label>
          <button className="btn btn-primary">儲存</button>
          {editing && <><button type="button" className="btn btn-quiet" onClick={() => setEditing(false)}>取消</button><button type="button" className="btn btn-quiet" onClick={() => save(null)}>清除</button></>}
        </form>
      )}
    </section>
  )
}
