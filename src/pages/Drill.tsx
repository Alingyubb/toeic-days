import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useStats } from '@/data/StatsProvider'
import { useStudy } from '@/data/StudyProvider'
import { TOTAL_DAYS } from '@/lib/curriculum'
import { taipeiDate } from '@/lib/srs'
import { ALL_TYPES, DRILL_PRESETS, DRILL_TYPES, drillCounts, drillKey, reachedDay, readSetup, saveSetup, type DrillSetup, type DrillType } from '@/quiz/drill'
import { countOpenMistakes } from '@/study/tasks'
import { quizLink } from './Quiz'

const RANGES = [10, 20, 30, 40, 50, TOTAL_DAYS]

export function DrillPage() {
  const { view, days, userId } = useStudy()
  const { stats, failed } = useStats()
  const navigate = useNavigate()
  const [setup, setSetup] = useState(() => readSetup(userId))
  const reached = reachedDay(view.completedDays)
  const to = Math.max(setup.to ?? reached, reached)
  const counts = useMemo(() => drillCounts(days, to), [days, to])
  const total = setup.types.reduce((sum, type) => sum + counts[type], 0)
  const mistakes = countOpenMistakes(view)
  const drills = (stats?.attempts ?? []).filter((a) => a.quiz_key.startsWith('drill:'))
  const today = drills.filter((a) => taipeiDate(new Date(a.occurred_at)) === taipeiDate()).reduce((sum, a) => sum + a.answered, 0)

  const change = (patch: Partial<DrillSetup>) => {
    const next = { ...setup, ...patch }
    setSetup(next)
    saveSetup(userId, next)
  }
  const toggle = (type: DrillType) => change({ types: setup.types.includes(type) ? setup.types.filter((t) => t !== type) : [...setup.types, type] })
  const isPreset = (types: DrillType[]) => types.length === setup.types.length && types.every((t) => setup.types.includes(t))

  return (
    <div className="mx-auto grid w-full max-w-2xl gap-6">
      <header className="grid gap-1">
        <Link to="/practice" className="justify-self-start font-semibold text-brand">練習與測驗</Link>
        <h1 className="text-3xl font-bold">刷題區</h1>
        <p className="text-ink-2">題目會一直出，想停就按「結束」。每題答完馬上看解析，答錯的會放進錯題本。</p>
        {!failed && drills.length > 0 && <p className="font-semibold">今天刷了 {today} 題，累計 {drills.reduce((sum, a) => sum + a.answered, 0)} 題</p>}
      </header>

      <section className="card grid gap-4 p-5" aria-labelledby="types">
        <h2 id="types" className="text-xl font-bold">要刷什麼題型？</h2>
        <div className="flex flex-wrap gap-2" role="group" aria-label="常用組合">
          {DRILL_PRESETS.map(({ label, types }) => (
            <button key={label} type="button" className="chip chip-filled" aria-pressed={isPreset(types)} onClick={() => change({ types })}>{label}</button>
          ))}
        </div>
        <div className="grid gap-x-4 gap-y-1 border-t border-line pt-3 sm:grid-cols-2" role="group" aria-label="題型">
          {ALL_TYPES.map((type) => (
            <label key={type} className="flex min-h-11 cursor-pointer items-center gap-3">
              <input type="checkbox" className="size-5 accent-brand" checked={setup.types.includes(type)} onChange={() => toggle(type)} />
              <span className="grow">{DRILL_TYPES[type]}</span>
              <span className="text-sm text-ink-2">{counts[type]} 題</span>
            </label>
          ))}
        </div>
        <label className="grid gap-1"><span className="font-semibold">題目範圍</span>
          <select className="field" value={to === reached ? 'now' : to} onChange={(e) => change({ to: e.target.value === 'now' ? null : Number(e.target.value) })}>
            <option value="now">目前進度（Day 1{reached > 1 && `～${reached}`}）</option>
            {RANGES.filter((day) => day > reached).map((day) => <option key={day} value={day}>{day === TOTAL_DAYS ? '全部' : `前 ${day} 天`}（Day 1～{day}）</option>)}
          </select></label>
      </section>

      <div className="grid gap-2">
        <button className="btn btn-primary text-lg" disabled={total === 0} onClick={() => navigate(quizLink(drillKey(setup.types, to), '/drill'))}>開始刷題</button>
        <p className="text-center text-sm text-ink-2" role="status">
          {total > 0 ? `共 ${total.toLocaleString()} 題，先出沒刷過的` : setup.types.length === 0 ? '先選至少一種題型' : '這個範圍還沒有這種題型，換題型或把範圍加大'}
        </p>
      </div>
      {mistakes > 0 && <Link className="btn btn-quiet justify-self-center" to="/mistakes">訂正錯題本的 {mistakes} 題</Link>}
    </div>
  )
}
