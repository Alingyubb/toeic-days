import { Suspense, useEffect } from 'react'
import { ErrorBoundary } from './ErrorBoundary'
import { useLocation, NavLink, Outlet } from 'react-router-dom'
import { BadgeWatcher } from '@/components/Badges'
import { Loading } from '@/components/Loading'
import { useStudy } from '@/data/StudyProvider'
import { taipeiDate } from '@/lib/srs'
import { useCompletedDays } from '@/study/tasks'
import { selectSet } from '@/study/sets'

function SyncBadge() {
  const { status, pending, rejected } = useStudy().sync
  if (rejected > 0)
    return <span className="text-sm font-semibold text-bad" role="status">有 {rejected} 筆紀錄無法上傳，已保留在這台裝置</span>
  if (status === 'offline')
    return <span className="text-sm font-semibold text-warn" role="status">離線中{pending > 0 && `，${pending} 筆待上傳`}</span>
  return <span className="text-sm text-ink-2" role="status">{pending > 0 || status === 'syncing' ? '同步中…' : '已同步'}</span>
}

export function Layout() {
  const location = useLocation()
  useCompletedDays()
  useEffect(() => { window.scrollTo({ top: 0 }) }, [location.pathname, location.search])
  const { words, view } = useStudy()
  const due = selectSet('due', words, view, taipeiDate()).length
  const links: [string, string, number?][] = [['/today', '今日'], ['/plan', '計畫'], ['/cards', '單字'], ['/review', '複習', due], ['/practice', '練習'], ['/together', '我們']]
  return (
    <div className="app-shell">
      {import.meta.env.MODE === 'mock' && <div className="bg-surface-2 px-4 py-1 text-center text-sm text-ink-2">本機測試版 · 進度不會存入正式帳號</div>}
      <header className="mx-auto flex max-w-5xl items-center gap-4 px-4 py-4 sm:px-6">
        <NavLink to="/" className="font-en shrink-0 font-semibold text-brand">TOEIC 60 Days</NavLink>
        <nav aria-label="主選單" className="main-nav">
          {links.map(([to, label, count]) => (
            <NavLink key={to} to={to} className="nav-link">
              {label}
              {!!count && <span className="nav-count" aria-label={`${count} 個待複習`}>{count > 999 ? '999+' : count}</span>}
            </NavLink>
          ))}
        </nav>
        <span className="ml-auto flex items-center gap-3 text-right"><SyncBadge /><NavLink to="/settings" className="shrink-0 font-semibold text-ink-2 hover:text-ink">設定</NavLink></span>
      </header>
      <main className="mx-auto max-w-5xl px-4 pt-2 sm:px-6"><Suspense fallback={<Loading />}><ErrorBoundary key={location.key}><Outlet /></ErrorBoundary></Suspense></main>
      <BadgeWatcher />
    </div>
  )
}
