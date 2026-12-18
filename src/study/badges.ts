import type { Course } from '@/content/catalog'
import type { DailyActivity, Stats } from '@/data/StatsProvider'
import type { StudyView } from '@/data/store'
import { goalProgress, mockScores, weekStart } from '@/lib/activity'
import { TOTAL_DAYS } from '@/lib/curriculum'
import { addDays, MASTERED_LEVEL } from '@/lib/srs'

/** 獎章上的字越短越好，最多 4 個字元 */
export interface Badge {
  /** 會存進資料庫，不可任意更改 */
  id: string
  mark: string
  title: string
  description: string
  /** 要兩個人都做到才會獲得 */
  duo?: boolean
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
  perfects: number
  quizzes: number
  favorites: number
  /** 學完的單字書課數 */
  bookSections: number
  bestReviewed: number
  bestMinutes: number
  weekend: boolean
  comeback: boolean
  /** 兩人同一天都打卡的累計天數 */
  together: number
  /** 以下都以兩人之中較少的那一位為準 */
  duoStreak: number
  duoDays: number
  duoLearned: number
  duoMinutes: number
  duoBestMinutes: number
  duoBestLearned: number
  duoSameDay: boolean
  duoWeekend: boolean
  duoWeekCheckIns: number
  duoGoals: number
}

const steps = (prefix: string, values: number[], make: (n: number) => Omit<Badge, 'id'>): Badge[] =>
  values.map((n) => ({ id: `${prefix}-${n}`, ...make(n) }))

const duo = (...args: Parameters<typeof steps>): Badge[] => steps(...args).map((badge) => ({ ...badge, duo: true }))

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
  ...steps('mocks', [4], (n) => ({ mark: `模${n}`, title: '模考全破', description: `完成 ${n} 次模擬測驗`, earned: (f) => f.mocks >= n })),
  ...steps('perfect', [5], (n) => ({ mark: `滿分${n}`, title: '滿分常客', description: `${n} 次測驗 10 題以上全部答對`, earned: (f) => f.perfects >= n })),
  ...steps('quizzes', [30, 100], (n) => ({ mark: `測${n}`, title: `測驗 ${n} 次`, description: `完成 ${n} 次練習或測驗`, earned: (f) => f.quizzes >= n })),
  ...steps('review-day', [50, 100], (n) => ({ mark: `複${n}`, title: n === 50 ? '複習火力' : '百字衝刺', description: `一天複習 ${n} 個不同單字`, earned: (f) => f.bestReviewed >= n })),
  { id: 'long-day', mark: '2時', title: '專注的一天', description: '一天學習滿 120 分鐘', earned: (f) => f.bestMinutes >= 120 },
  { id: 'weekend', mark: '週末', title: '週末不休息', description: '同一個週末的六、日都打卡', earned: (f) => f.weekend },
  { id: 'comeback', mark: '回來', title: '歡迎回來', description: '中斷 3 天以上後再次打卡', earned: (f) => f.comeback },
  { id: 'favorites-20', mark: '藏20', title: '單字收藏家', description: '收藏 20 個單字', earned: (f) => f.favorites >= 20 },
  { id: 'yellow-1', mark: '黃本', title: '黃本起步', description: '學過黃本一整課的單字', earned: (f) => f.bookSections >= 1 },
  ...duo('together', [1, 7, 14, 30, 60], (n) => ({
    mark: `雙${n}`, title: n === 1 ? '一起開始' : `一起 ${n} 天`, description: `兩人在同一天都打卡，累計 ${n} 天`, earned: (f) => f.together >= n,
  })),
  ...duo('duo-streak', [3, 7, 14, 30], (n) => ({
    mark: `連${n}`, title: `並肩 ${n} 天`, description: `兩人連續 ${n} 天都打卡`, earned: (f) => f.duoStreak >= n,
  })),
  ...duo('duo-days', [1, 10, 30, TOTAL_DAYS], (n) => ({
    mark: `課${n}`, title: n === 1 ? '一起出發' : n === TOTAL_DAYS ? '一起走完' : `一起完成 ${n} 天`, description: `兩人都完成 ${n} 天的課程`, earned: (f) => f.duoDays >= n,
  })),
  ...duo('duo-words', [100, 500, 1000], (n) => ({
    mark: n >= 1000 ? `字${n / 1000}千` : `字${n}`, title: `雙人 ${n} 字`, description: `兩人都學過 ${n} 個單字`, earned: (f) => f.duoLearned >= n,
  })),
  ...duo('duo-hours', [5, 20, 50], (n) => ({
    mark: `各${n}時`, title: `各學 ${n} 小時`, description: `兩人都累計學習 ${n} 小時`, earned: (f) => f.duoMinutes >= n * 60,
  })),
  { duo: true, id: 'duo-hour', mark: '默契', title: '默契一小時', description: '兩人在同一天都學習滿 60 分鐘', earned: (f) => f.duoBestMinutes >= 60 },
  { duo: true, id: 'duo-learn-30', mark: '同學', title: '今天一起背', description: '兩人在同一天都新學 30 個單字', earned: (f) => f.duoBestLearned >= 30 },
  { duo: true, id: 'duo-same-day', mark: '同步', title: '同步過關', description: '兩人在同一天都完成一天的課程', earned: (f) => f.duoSameDay },
  { duo: true, id: 'duo-weekend', mark: '雙週末', title: '週末讀書會', description: '同一個週末，兩人六、日都打卡', earned: (f) => f.duoWeekend },
  { duo: true, id: 'duo-week-5', mark: '穩定', title: '穩定搭檔', description: '同一週兩人各打卡 5 天以上', earned: (f) => f.duoWeekCheckIns >= 5 },
  ...duo('duo-goals', [1, 5], (n) => ({
    mark: `標${n}`, title: n === 1 ? '說到做到' : '目標收集者', description: `達成 ${n} 個共同目標`, earned: (f) => f.duoGoals >= n,
  })),
]

/** 連續日期最長有幾天 */
function longestRun(days: Set<string>): number {
  let best = 0
  for (const day of days) {
    if (days.has(addDays(day, -1))) continue
    let length = 1
    while (days.has(addDays(day, length))) length++
    best = Math.max(best, length)
  }
  return best
}

const hasWeekend = (days: Set<string>) => [...days].some((day) => day === addDays(weekStart(day), 5) && days.has(addDays(day, 1)))

function weeklyCheckIns(days: Set<string>): Map<string, number> {
  const weeks = new Map<string, number>()
  for (const day of days) weeks.set(weekStart(day), (weeks.get(weekStart(day)) ?? 0) + 1)
  return weeks
}

export function earnedBadges(view: StudyView, stats: Stats | null, books: Course['books'] = []): string[] {
  const progress = [...view.progress.values()]
  const { me, partner, daily = [], attempts = [] } = stats ?? {}
  const rowsOf = (id: string | undefined) => daily.filter((row) => row.user_id === id)
  const mine = rowsOf(me?.user_id)
  const theirs = new Map(rowsOf(partner?.user_id).map((row) => [row.day, row]))
  const myDays = new Set(mine.filter((row) => row.checked_in).map((row) => row.day))
  const theirDays = new Set([...theirs.values()].filter((row) => row.checked_in).map((row) => row.day))
  const both = new Set([...myDays].filter((day) => theirDays.has(day)))
  const theirWeeks = weeklyCheckIns(theirDays)
  const sorted = [...myDays].sort()
  /** 同一天兩人之中較少的數字，取最好的一天 */
  const bestTogether = (pick: (row: DailyActivity) => number) =>
    Math.max(0, ...mine.map((row) => Math.min(pick(row), theirs.has(row.day) ? pick(theirs.get(row.day)!) : 0)))
  // 刷題每 20 題存成一筆，不是完整的一次測驗
  const perfects = attempts.filter((a) => !a.quiz_key.startsWith('drill:') && a.answered >= 10 && a.correct === a.answered).length
  const facts: Facts = {
    days: view.completedDays.size,
    learned: progress.length,
    mastered: progress.filter((p) => p.level >= MASTERED_LEVEL).length,
    streak: me?.longest_streak ?? 0,
    minutes: me?.study_minutes ?? 0,
    corrected: view.mistakes.filter((m) => m.resolved).length,
    perfect: perfects >= 1,
    perfects,
    mocks: mockScores(attempts).length,
    quizzes: attempts.length,
    favorites: view.favorites.size,
    bookSections: books.flatMap((book) => book.sections).filter((s) => s.wordIds.every((id) => view.progress.has(id))).length,
    bestReviewed: Math.max(0, ...mine.map((row) => row.words_reviewed)),
    bestMinutes: Math.max(0, ...mine.map((row) => row.minutes)),
    weekend: hasWeekend(myDays),
    // 中間至少 3 天沒有打卡
    comeback: sorted.some((day, i) => i > 0 && addDays(sorted[i - 1]!, 4) <= day),
    together: both.size,
    duoStreak: longestRun(both),
    duoDays: Math.min(me?.completed_days ?? 0, partner?.completed_days ?? 0),
    duoLearned: Math.min(me?.learned_words ?? 0, partner?.learned_words ?? 0),
    duoMinutes: Math.min(me?.study_minutes ?? 0, partner?.study_minutes ?? 0),
    duoBestMinutes: bestTogether((row) => row.minutes),
    duoBestLearned: bestTogether((row) => row.words_learned),
    duoSameDay: bestTogether((row) => row.days_completed) >= 1,
    duoWeekend: hasWeekend(both),
    duoWeekCheckIns: Math.max(0, ...[...weeklyCheckIns(myDays)].map(([week, n]) => Math.min(n, theirWeeks.get(week) ?? 0))),
    duoGoals: partner ? view.goals.filter((goal) => goalProgress(goal, daily) >= goal.target).length : 0,
  }
  return BADGES.filter((badge) => badge.earned(facts)).map((badge) => badge.id)
}
