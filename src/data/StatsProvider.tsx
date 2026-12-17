import type { SupabaseClient } from '@supabase/supabase-js'
import { createContext, use, useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { addDays, taipeiDate } from '@/lib/srs'
import { supabase } from '@/lib/supabase'
import { readAll } from './api'
import type { Skill } from './outbox'
import { useStudy } from './StudyProvider'

export interface Person {
  user_id: string
  display_name: string
  completed_days: number
  streak: number
  longest_streak: number
  learned_words: number
  mastered_words: number
  study_minutes: number
  /** 對方關閉成績共享，或還沒有作答時為 null */
  accuracy: number | null
}

export interface DailyActivity {
  user_id: string
  day: string
  minutes: number
  words_reviewed: number
  words_learned: number
  tasks: number
  days_completed: number
  checked_in: boolean
}

export interface AccuracyRow {
  occurred_on: string
  skill: Skill
  part: number | null
  answered: number
  correct: number
}

export interface AttemptRow {
  id: string
  quiz_key: string
  seconds: number
  occurred_at: string
  answered: number
  correct: number
  listening_answered: number
  listening_correct: number
  reading_answered: number
  reading_correct: number
}

export interface Stats {
  me: Person | undefined
  partner: Person | undefined
  daily: DailyActivity[]
  accuracy: AccuracyRow[]
  /** 最新的在前面 */
  attempts: AttemptRow[]
  /** 資料庫還沒執行最新的 migration，部分統計無法顯示 */
  outdated: boolean
}

interface StatsValue {
  stats: Stats | null
  failed: boolean
  refresh: () => void
}

const HISTORY_DAYS = 180
/** 資料表或檢視不存在 */
const isMissing = (error: { code?: string } | null) => error?.code === 'PGRST205' || error?.code === '42P01'

export async function loadStats(db: SupabaseClient, userId: string, since = addDays(taipeiDate(), -HISTORY_DAYS)): Promise<Stats> {
  let outdated = false
  const optional = async <T,>(read: () => Promise<T[]>, probe: () => PromiseLike<{ error: { code?: string } | null }>): Promise<T[]> => {
    const { error } = await probe()
    if (isMissing(error)) {
      outdated = true
      return []
    }
    return read()
  }
  const [people, daily, accuracy, attempts] = await Promise.all([
    db.rpc('get_shared_progress'),
    readAll<DailyActivity>((from, to) =>
      db.rpc('get_shared_daily', { p_from: since }).order('day').order('user_id').range(from, to)),
    optional(
      () => readAll<AccuracyRow>((from, to) => db.from('accuracy_daily').select('occurred_on, skill, part, answered, correct').order('occurred_on').range(from, to)),
      () => db.from('accuracy_daily').select('occurred_on').limit(1),
    ),
    optional(
      () => readAll<AttemptRow>((from, to) =>
        db.from('attempt_results')
          .select('id, quiz_key, seconds, occurred_at, answered, correct, listening_answered, listening_correct, reading_answered, reading_correct')
          .order('occurred_at', { ascending: false })
          .range(from, to)),
      () => db.from('attempt_results').select('id').limit(1),
    ),
  ])
  if (people.error) throw people.error
  const all = people.data as Person[]
  return {
    me: all.find((p) => p.user_id === userId),
    partner: all.find((p) => p.user_id !== userId),
    // 舊版資料庫沒有這兩欄
    daily: daily.map((row) => ({ ...row, words_learned: row.words_learned ?? 0, days_completed: row.days_completed ?? 0 })),
    accuracy,
    attempts,
    outdated,
  }
}

const StatsContext = createContext<StatsValue | null>(null)

/** 統計由資料庫計算；離線時顯示上次的結果 */
export function StatsProvider({ children }: { children: ReactNode }) {
  const { userId, view } = useStudy()
  const since = view.goals.reduce((first, g) => g.starts_on < first ? g.starts_on : first, addDays(taipeiDate(), -HISTORY_DAYS))
  const cacheKey = `stats-cache-v2:${userId}`
  const [stats, setStats] = useState<Stats | null>(() => {
    try {
      return JSON.parse(localStorage.getItem(cacheKey) ?? 'null') as Stats | null
    } catch {
      return null
    }
  })
  const [failed, setFailed] = useState(false)
  const refresh = useCallback(() => {
    loadStats(supabase!, userId, since).then(
      (next) => {
        setStats(next)
        setFailed(false)
        try {
          localStorage.setItem(cacheKey, JSON.stringify(next))
        } catch {
          // 快取寫不進去不影響使用
        }
      },
      () => setFailed(true),
    )
  }, [userId, cacheKey, since])
  const value = useMemo(() => ({ stats, failed, refresh }), [stats, failed, refresh])
  return <StatsContext value={value}>{children}</StatsContext>
}

function useStatsContext(): StatsValue {
  const value = use(StatsContext)
  if (!value) throw new Error('useStats 必須在 StatsProvider 內使用')
  return value
}

/** 只讀取目前已有的統計，不觸發重新載入 */
export const useStatsSnapshot = () => useStatsContext().stats

/** 進入頁面，以及作答上傳完成後，都會重新載入統計 */
export function useStats(): Pick<StatsValue, 'stats' | 'failed'> {
  const { stats, failed, refresh } = useStatsContext()
  const { sync } = useStudy()
  const settled = sync.status === 'synced' && sync.pending === 0
  useEffect(() => {
    if (settled) refresh()
  }, [settled, refresh])
  return { stats, failed: failed || sync.status === 'offline' }
}
