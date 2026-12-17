import { useEffect, useState } from 'react'
import { useStatsSnapshot } from '@/data/StatsProvider'
import { useStudy } from '@/data/StudyProvider'
import { BADGES, earnedBadges, type Badge } from '@/study/badges'

export function Medal({ badge, earned = true }: { badge: Badge; earned?: boolean }) {
  return <span aria-hidden className="medal" data-earned={earned}>{badge.mark}</span>
}

function BadgeList({ title, badges }: { title: string; badges: Badge[] }) {
  const { view } = useStudy()
  return (
    <div className="grid gap-4">
      <h3 className="flex items-baseline justify-between border-b border-line pb-2 font-bold">
        {title}
        <span className="text-sm font-normal text-ink-2">{badges.filter((badge) => view.badges.has(badge.id)).length}／{badges.length}</span>
      </h3>
      <ul className="grid grid-cols-3 gap-x-2 gap-y-4 sm:grid-cols-6">
        {badges.map((badge) => {
          const at = view.badges.get(badge.id)
          return (
            <li key={badge.id} className="grid content-start justify-items-center gap-1 text-center">
              <Medal badge={badge} earned={!!at} />
              <span className={`text-sm font-semibold ${at ? '' : 'text-ink-2'}`}>{badge.title}</span>
              <span className="text-xs text-ink-2">{badge.description}{at && <span className="sr-only">（已獲得）</span>}</span>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

export function BadgeWall() {
  const { view } = useStudy()
  const earned = BADGES.filter((badge) => view.badges.has(badge.id))
  return (
    <section className="card grid gap-4 p-5" aria-labelledby="badges">
      <div className="flex items-baseline justify-between">
        <h2 id="badges" className="text-xl font-bold">徽章</h2>
        <span className="text-ink-2">{earned.length}／{BADGES.length}</span>
      </div>
      <BadgeList title="兩人一起" badges={BADGES.filter((badge) => badge.duo)} />
      <BadgeList title="個人" badges={BADGES.filter((badge) => !badge.duo)} />
    </section>
  )
}

/** 達成條件時記錄徽章並跳出通知 */
export function BadgeWatcher() {
  const { view, record, books } = useStudy()
  const stats = useStatsSnapshot()
  const [queue, setQueue] = useState<Badge[]>([])
  const missing = earnedBadges(view, stats, books).filter((id) => !view.badges.has(id)).join()

  useEffect(() => {
    if (!missing) return
    const earned_at = new Date().toISOString()
    const fresh = missing.split(',').filter((badge) => record({ kind: 'badge', row: { badge, earned_at } }))
    setQueue((prev) => [...prev, ...BADGES.filter((badge) => fresh.includes(badge.id))])
  }, [missing, record])

  // 一次獲得好幾個時合併成一則通知
  const first = queue[0]
  useEffect(() => {
    if (!first) return
    const timer = setTimeout(() => setQueue([]), 6_000)
    return () => clearTimeout(timer)
  }, [first])

  return (
    <div aria-live="polite" className="toast-area">
      {first && (
        <div className="toast card">
          <Medal badge={first} />
          <div>
            <p className="font-bold">{queue.length === 1 ? `獲得徽章：${first.title}` : `一次獲得 ${queue.length} 個徽章`}</p>
            <p className="text-sm text-ink-2">{queue.length === 1 ? first.description : queue.map((badge) => badge.title).join('、')}</p>
          </div>
          <button className="icon-btn" aria-label="關閉通知" onClick={() => setQueue([])}>✕</button>
        </div>
      )}
    </div>
  )
}
