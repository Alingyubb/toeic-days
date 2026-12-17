import { lazy, Suspense } from 'react'
import type { AccuracyPoint } from '@/components/AccuracyChart'
import type { AccuracyRow } from '@/data/StatsProvider'
import { mockScores } from '@/lib/activity'
import type { AttemptRow } from '@/data/StatsProvider'
import { topicLabel } from '@/quiz/items'

const AccuracyChart = lazy(() => import('@/components/AccuracyChart'))

/** 題數太少時正確率起伏很大，不拿來判斷弱點 */
const MIN_ANSWERS = 5
const TARGET = 550

export const percent = (correct: number, answered: number) => Math.round((correct / answered) * 100)
export const duration = (minutes: number) => (minutes < 60 ? `${minutes} 分鐘` : `${(minutes / 60).toFixed(1)} 小時`)
export const shortDate = (date: string) => `${Number(date.slice(5, 7))}/${Number(date.slice(8, 10))}`

function byDay(rows: readonly AccuracyRow[]): AccuracyPoint[] {
  const rate = (date: string, skill: string) => {
    const found = rows.filter((r) => r.occurred_on === date && r.skill === skill)
    const answered = found.reduce((sum, r) => sum + r.answered, 0)
    return answered === 0 ? null : percent(found.reduce((sum, r) => sum + r.correct, 0), answered)
  }
  return [...new Set(rows.map((r) => r.occurred_on))]
    .sort()
    .map((date) => ({ date, listening: rate(date, 'listening'), reading: rate(date, 'reading') }))
    .filter((p) => p.listening !== null || p.reading !== null)
}

export function AbilityCard({ rows }: { rows: readonly AccuracyRow[] }) {
  const points = byDay(rows)
  return (
    <section className="card grid content-start gap-4 p-5" aria-labelledby="ability">
      <h2 id="ability" className="text-xl font-bold">聽力與閱讀正確率</h2>
      {points.length < 2 ? (
        <p className="text-ink-2">至少有兩天的聽力或閱讀練習後，就能看出變化。</p>
      ) : (
        <>
          <Suspense fallback={<p className="h-60 text-ink-2">載入圖表中…</p>}><AccuracyChart points={points} /></Suspense>
          <details>
            <summary className="cursor-pointer text-sm font-semibold text-brand">看表格</summary>
            <table className="mt-2 w-full text-left text-sm">
              <thead><tr className="text-ink-2"><th>日期</th><th>聽力</th><th>閱讀</th></tr></thead>
              <tbody>
                {[...points].reverse().map((p) => (
                  <tr key={p.date} className="border-t border-line"><td className="py-1">{p.date}</td><td>{p.listening === null ? '－' : `${p.listening}%`}</td><td>{p.reading === null ? '－' : `${p.reading}%`}</td></tr>
                ))}
              </tbody>
            </table>
          </details>
        </>
      )}
    </section>
  )
}

export function WeaknessCard({ rows }: { rows: readonly AccuracyRow[] }) {
  const byTopic = new Map<string, { label: string; answered: number; correct: number }>()
  for (const row of rows) {
    const label = topicLabel(row.skill, row.part)
    const topic = byTopic.get(label) ?? { label, answered: 0, correct: 0 }
    topic.answered += row.answered
    topic.correct += row.correct
    byTopic.set(label, topic)
  }
  const topics = [...byTopic.values()].filter((t) => t.answered >= MIN_ANSWERS).sort((a, b) => a.correct / a.answered - b.correct / b.answered)
  return (
    <section className="card grid content-start gap-4 p-5" aria-labelledby="weakness">
      <h2 id="weakness" className="text-xl font-bold">各題型正確率</h2>
      {topics.length === 0 ? (
        <p className="text-ink-2">同一種題型作答滿 {MIN_ANSWERS} 題後，就會顯示在這裡。</p>
      ) : (
        <>
          <p className="text-ink-2">最需要加強的排在最前面。</p>
          <dl className="grid gap-3">
            {topics.map(({ label, answered, correct }) => (
              <div key={label} className="grid grid-cols-[1fr_auto] gap-x-3">
                <dt>{label}</dt>
                <dd><span className="font-en font-semibold tabular-nums">{percent(correct, answered)}%</span><span className="ml-2 text-sm text-ink-2">{correct}／{answered} 題</span></dd>
                <progress className="study-progress col-span-2" value={correct} max={answered} aria-label={`${label}正確率`} />
              </div>
            ))}
          </dl>
        </>
      )}
    </section>
  )
}

const DISCLAIMER = '這是依自編模擬測驗估算的非官方參考值，不是多益成績。單字量和平日練習的正確率不會換算成分數。'

export function ScoreCard({ attempts }: { attempts: readonly AttemptRow[] }) {
  const scores = mockScores(attempts)
  const latest = scores[0]
  return (
    <section className="card grid content-start gap-3 p-5" aria-labelledby="goal">
      <h2 id="goal" className="text-xl font-bold">多益 {TARGET} 分目標</h2>
      {latest ? (
        <>
          <p className="text-ink-2">Day {latest.day} 模考估算</p>
          <p className="font-en text-4xl font-semibold text-brand">{latest.estimate.total[0]}～{latest.estimate.total[1]}</p>
          <p>聽力 {latest.estimate.listening.join('～')}，閱讀 {latest.estimate.reading.join('～')}</p>
          <p className="font-semibold">
            {latest.estimate.total[0] >= TARGET ? `估算區間已經超過 ${TARGET} 分，繼續保持。`
              : latest.estimate.total[1] >= TARGET ? `${TARGET} 分落在估算區間內，再加強弱點就更有把握。`
              : `估算區間的上緣離 ${TARGET} 分還差 ${TARGET - latest.estimate.total[1]} 分。`}
          </p>
          {scores.length > 1 && (
            <ul className="text-sm text-ink-2">
              {scores.slice(1).map((s) => <li key={s.day}>Day {s.day}：{s.estimate.total[0]}～{s.estimate.total[1]}</li>)}
            </ul>
          )}
        </>
      ) : (
        <p>完成 Day 42 的半套模考（聽力和閱讀）後，這裡會估算分數區間。</p>
      )}
      <p className="text-sm text-ink-2">{DISCLAIMER}</p>
    </section>
  )
}

export const Tile = ({ label, value, note }: { label: string; value: string; note?: string }) => (
  <div className="card p-4">
    <dt className="text-sm text-ink-2">{label}</dt>
    <dd>
      <span className="font-en text-2xl font-semibold">{value}</span>
      {note && <span className="block text-sm text-ink-2">{note}</span>}
    </dd>
  </div>
)

/** 統計讀取失敗或資料庫版本太舊時的說明 */
export function StatsNotice({ failed, outdated, cached }: { failed: boolean; outdated: boolean; cached: boolean }) {
  if (failed) return <p className="text-sm text-warn" role="status">目前讀不到最新統計{cached && '，以下是上次的結果'}。</p>
  if (outdated) return <p className="card p-4 text-warn" role="status">資料庫需要更新，部分統計才會顯示。請依 docs/SUPABASE_SETUP.md 執行新的 migration 檔案。</p>
  return null
}
