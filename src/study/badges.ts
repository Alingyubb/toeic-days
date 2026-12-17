import type { Stats } from '@/data/StatsProvider'
import type { StudyView } from '@/data/store'
import { mockScores } from '@/lib/activity'
import { TOTAL_DAYS } from '@/lib/curriculum'
import { MASTERED_LEVEL } from '@/lib/srs'

/** 獎章上的字越短越好，最多 4 個字元 */
export interface Badge {
  /** 會存進資料庫，不可任意更改 */
  id: string
  mark: string
  title: string
  description: string
  earned: (facts: Facts) => boolean
}

interface Facts {
  days: number
  learned: number
  mastered: number
  streak: number
  minutes: number
  corrected: number
  perfect: boolean
  mocks: number
  together: number
}

const steps = (prefix: string, values: number[], make: (n: number) => Omit<Badge, 'id'>): Badge[] =>
  values.map((n) => ({ id: `${prefix}-${n}`, ...make(n) }))

export const BADGES: Badge[] = [
  ...steps('days', [1, 10, 20, 30, 40, 50, TOTAL_DAYS], (n) => ({
    mark: `D${n}`,
    title: n === 1 ? '踏出第一步' : n === TOTAL_DAYS ? '走完全程' : `完成 ${n} 天`,
    description: `完成 ${n} 天的課程`,
    earned: (f) => f.days >= n,
  })),
  ...steps('streak', [3, 7, 14, 30, 60], (n) => ({
    mark: `${n}天`, title: `連續 ${n} 天`, description: `連續打卡 ${n} 天`, earned: (f) => f.streak >= n,
  })),
  ...steps('words', [100, 300, 600, 1000, 1400], (n) => ({
    mark: `${n}`, title: `${n} 個單字`, description: `學過 ${n} 個單字`, earned: (f) => f.learned >= n,
  })),
  ...steps('mastered', [50, 200, 500, 1000], (n) => ({
    mark: n >= 1000 ? `熟${n / 1000}千` : `熟${n}`, title: `熟悉 ${n} 字`, description: `${n} 個單字達到已熟悉`, earned: (f) => f.mastered >= n,
  })),
  ...steps('hours', [5, 20, 50, 90], (n) => ({
    mark: `${n}時`, title: `學習 ${n} 小時`, description: `累計學習 ${n} 小時`, earned: (f) => f.minutes >= n * 60,
  })),
  { id: 'perfect', mark: '滿分', title: '全部答對', description: '一次測驗 10 題以上全部答對', earned: (f) => f.perfect },
  ...steps('corrected', [10, 50, 150], (n) => ({
    mark: `訂${n}`, title: `訂正 ${n} 題`, description: `${n} 題錯題訂正完成`, earned: (f) => f.corrected >= n,
  })),
  { id: 'first-mock', mark: '模考', title: '完成模考', description: '完成一次模擬測驗的聽力和閱讀', earned: (f) => f.mocks >= 1 },
  ...steps('together', [1, 7, 30], (n) => ({
    mark: `雙${n}`, title: n === 1 ? '一起開始' : `一起 ${n} 天`, description: `兩人在同一天都打卡，累計 ${n} 天`, earned: (f) => f.together >= n,
  })),
]

export function earnedBadges(view: StudyView, stats: Stats | null): string[] {
  const progress = [...view.progress.values()]
  const checkedIn = new Map<string, number>()
  for (const row of stats?.daily ?? []) if (row.checked_in) checkedIn.set(row.day, (checkedIn.get(row.day) ?? 0) + 1)
  const facts: Facts = {
    days: view.completedDays.size,
    learned: progress.length,
    mastered: progress.filter((p) => p.level >= MASTERED_LEVEL).length,
    streak: stats?.me?.longest_streak ?? 0,
    minutes: stats?.me?.study_minutes ?? 0,
    corrected: view.mistakes.filter((m) => m.resolved).length,
    perfect: (stats?.attempts ?? []).some((a) => a.answered >= 10 && a.correct === a.answered),
    mocks: mockScores(stats?.attempts ?? []).length,
    together: [...checkedIn.values()].filter((n) => n >= 2).length,
  }
  return BADGES.filter((badge) => badge.earned(facts)).map((badge) => badge.id)
}
