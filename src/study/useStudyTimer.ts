import { taipeiDate } from '@/lib/srs'
import { useEffect } from 'react'
import { useStudy } from '@/data/StudyProvider'

const IDLE_MINUTES = 2
const MIN_SECONDS = 10

/** 累計實際學習時間：切到其他分頁，或超過 idleMinutes 沒有操作時暫停 */
export function useStudyTimer(activity: string, idleMinutes = IDLE_MINUTES, enabled = true): void {
  const { record } = useStudy()
  useEffect(() => {
    if (!enabled) return
    let seconds = 0
    let lastInput = Date.now()
    let startedAt = new Date()
    const touch = () => {
      lastInput = Date.now()
    }
    const save = () => {
      if (seconds >= MIN_SECONDS)
        record({ kind: 'session', row: { id: crypto.randomUUID(), activity, seconds: Math.min(seconds, 14_400), occurred_at: startedAt.toISOString() } })
      seconds = 0
      startedAt = new Date()
    }
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') save()
      else touch()
    }
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible' && Date.now() - lastInput < idleMinutes * 60_000) {
        if (seconds && taipeiDate(startedAt) !== taipeiDate()) save()
        if (!seconds) startedAt = new Date()
        seconds++
      }
    }, 1_000)
    window.addEventListener('pointerdown', touch)
    window.addEventListener('keydown', touch)
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      clearInterval(timer)
      window.removeEventListener('pointerdown', touch)
      window.removeEventListener('keydown', touch)
      document.removeEventListener('visibilitychange', onVisibility)
      save()
    }
  }, [activity, record, idleMinutes, enabled])
}
