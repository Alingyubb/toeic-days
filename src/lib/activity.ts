import type { AttemptRow, DailyActivity } from '@/data/StatsProvider'
import type { GoalMetric, GoalRow } from '@/data/outbox'
import { dayKind } from './curriculum'
import { estimateScore } from './score'
import { addDays } from './srs'

/** 排行榜只比投入，不比分數 */
export const POINTS = { minute: 1, word: 0.5, task: 5, checkIn: 10 } as const

export interface Totals {
  minutes: number
  reviewed: number
  learned: number
  tasks: number
  days: number
  checkIns: number
}

export function totals(rows: readonly DailyActivity[]): Totals {
  const sum = (pick: (row: DailyActivity) => number) => rows.reduce((total, row) => total + pick(row), 0)
  return {
    minutes: sum((r) => r.minutes),
    reviewed: sum((r) => r.words_reviewed),
    learned: sum((r) => r.words_learned),
    tasks: sum((r) => r.tasks),
    days: sum((r) => r.days_completed),
    checkIns: rows.filter((r) => r.checked_in).length,
  }
}

export const effortPoints = (t: Totals) =>
  Math.round(t.minutes * POINTS.minute + t.reviewed * POINTS.word + t.tasks * POINTS.task + t.checkIns * POINTS.checkIn)

/** 這一天所屬週的星期一 */
export const weekStart = (date: string) => addDays(date, -((new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7))

export const inRange = (rows: readonly DailyActivity[], from: string, to: string) => rows.filter((r) => r.day >= from && r.day <= to)

export interface WeekSummary extends Totals {
  start: string
}

export function byWeek(rows: readonly DailyActivity[], today: string, weeks: number): WeekSummary[] {
  const last = weekStart(today)
  return Array.from({ length: weeks }, (_, i) => {
    const start = addDays(last, (i - weeks + 1) * 7)
    return { start, ...totals(inRange(rows, start, addDays(start, 6))) }
  })
}

export const GOAL_METRICS: Record<GoalMetric, { label: string; unit: string }> = {
  minutes: { label: '兩人合計學習時間', unit: '分鐘' },
  words: { label: '兩人合計新學單字', unit: '個' },
  days: { label: '兩人合計完成課程', unit: '天' },
  checkins: { label: '兩人同一天都打卡', unit: '天' },
}

/** 共同目標目前的進度，兩人合計 */
export function goalProgress(goal: GoalRow, daily: readonly DailyActivity[]): number {
  const rows = inRange(daily, goal.starts_on, goal.ends_on)
  if (goal.metric === 'checkins') {
    const people = new Map<string, Set<string>>()
    for (const row of rows) if (row.checked_in) people.set(row.day, (people.get(row.day) ?? new Set()).add(row.user_id))
    return [...people.values()].filter((set) => set.size >= 2).length
  }
  const t = totals(rows)
  return { minutes: t.minutes, words: t.learned, days: t.days }[goal.metric]
}

export interface MockScore {
  day: number
  /** 兩段之中較晚完成的時間 */
  finishedAt: string
  estimate: ReturnType<typeof estimateScore>
}

/** 每次模考以最近一次作答為準；聽力和閱讀都做完才估算。依時間由新到舊排列。 */
export function mockScores(attempts: readonly AttemptRow[]): MockScore[] {
  const latest = (key: string) => attempts.find((a) => a.quiz_key === key)
  const days = new Set(attempts.flatMap((a) => /^day-(\d+)-mock-/.exec(a.quiz_key)?.[1] ?? []).map(Number))
  return [...days]
    .filter((day) => dayKind(day) === 'half-mock' || dayKind(day) === 'full-mock')
    .flatMap((day) => {
      const l = latest(`day-${day}-mock-listening`)
      const r = latest(`day-${day}-mock-reading`)
      if (!l?.listening_answered || !r?.reading_answered) return []
      return [{
        day,
        finishedAt: l.occurred_at > r.occurred_at ? l.occurred_at : r.occurred_at,
        estimate: estimateScore(
          { correct: l.listening_correct, answered: l.listening_answered },
          { correct: r.reading_correct, answered: r.reading_answered },
        ),
      }]
    })
    .sort((a, b) => b.finishedAt.localeCompare(a.finishedAt))
}
