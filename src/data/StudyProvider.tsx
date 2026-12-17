import { createContext, use, useCallback, useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from 'react'
import { fromCustom, loadCourse, type Course, type StudyWord } from '@/content/catalog'
import { supabase } from '@/lib/supabase'
import { createStudyApi } from './api'
import type { Change } from './outbox'
import { StudyStore, type StudyState, type StudyView } from './store'

interface Study extends Course {
  userId: string
  view: StudyView
  /** 課程單字加上自建單字 */
  words: StudyWord[]
  sync: Pick<StudyState, 'status' | 'pending' | 'rejected'>
  /** 儲存失敗時回傳 false，畫面會顯示警告 */
  record: (change: Change) => boolean
}

const StudyContext = createContext<Study | null>(null)

const FULL_REFRESH_MS = 5 * 60_000

export function StudyProvider({ userId, children }: { userId: string; children: ReactNode }) {
  const store = useMemo(() => new StudyStore(userId, localStorage, createStudyApi(supabase!, userId)), [userId])
  const state = useSyncExternalStore(store.subscribe, store.getState)
  const [course, setCourse] = useState<Course | null>(null)
  const [courseError, setCourseError] = useState(false)
  const [storageFull, setStorageFull] = useState(false)

  useEffect(() => {
    loadCourse().then(setCourse, () => setCourseError(true))
  }, [])

  useEffect(() => {
    store.activate()
    let refreshedAt = Date.now()
    void store.sync({ full: true })
    const refresh = () => {
      if (document.visibilityState !== 'visible') return
      // 從另一台裝置回來時，重新讀取完整進度
      const full = Date.now() - refreshedAt > FULL_REFRESH_MS
      if (full) refreshedAt = Date.now()
      void store.sync({ full })
    }
    const onStorage = (event: StorageEvent) => {
      if (event.key?.startsWith('outbox')) store.reread()
    }
    window.addEventListener('online', refresh)
    document.addEventListener('visibilitychange', refresh)
    window.addEventListener('storage', onStorage)
    return () => {
      window.removeEventListener('online', refresh)
      document.removeEventListener('visibilitychange', refresh)
      window.removeEventListener('storage', onStorage)
      store.dispose()
    }
  }, [store])

  const record = useCallback(
    (change: Change) => {
      try {
        store.record(change)
        return true
      } catch {
        setStorageFull(true)
        return false
      }
    },
    [store],
  )

  const study = useMemo<Study | null>(() => {
    if (!state.view || !course) return null
    const words = [...course.days.flatMap((day) => day.words), ...course.books.flatMap((book) => book.words), ...state.view.custom.map(fromCustom)]
    return { ...course, userId, view: state.view, words, sync: state, record }
  }, [state, course, userId, record])

  if (!study) {
    const failed = courseError || state.status === 'offline'
    return (
      <div className="mx-auto grid min-h-dvh max-w-md content-center gap-4 p-6" role="status">
        {failed ? (
          <>
            <p>讀取不到學習資料，請檢查網路後再試一次。</p>
            <button className="btn btn-primary justify-self-start" onClick={() => location.reload()}>重新載入</button>
          </>
        ) : (
          <p className="text-ink-2">正在讀取你的學習進度…</p>
        )}
      </div>
    )
  }

  return (
    <StudyContext value={study}>
      {storageFull && (
        <p role="alert" className="bg-bad px-4 py-2 text-center font-semibold text-bg">
          這台裝置的儲存空間已滿，剛才的作答沒有存到。請清出空間後重新整理，再繼續學習。
        </p>
      )}
      {children}
    </StudyContext>
  )
}

export function useStudy(): Study {
  const study = use(StudyContext)
  if (!study) throw new Error('useStudy 必須在 StudyProvider 內使用')
  return study
}
