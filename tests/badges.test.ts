import { describe, expect, it } from 'vitest'
import type { DailyActivity, Stats } from '../src/data/StatsProvider'
import { earnedBadges } from '../src/study/badges'

type View = Parameters<typeof earnedBadges>[0]
type Day = Partial<DailyActivity>
const view = (extra: object = {}) =>
  ({ progress: new Map(), completedDays: new Set(), mistakes: [], favorites: new Set(), goals: [], ...extra }) as unknown as View
const person = (user_id: string, extra = {}) =>
  ({ user_id, display_name: user_id, completed_days: 0, streak: 0, longest_streak: 0, learned_words: 0, mastered_words: 0, study_minutes: 0, accuracy: null, ...extra })
const rows = (user_id: string, days: Record<string, Day>): DailyActivity[] =>
  Object.entries(days).map(([day, extra]) => ({ user_id, day, minutes: 0, words_reviewed: 0, words_learned: 0, tasks: 1, days_completed: 0, checked_in: true, ...extra }))
const stats = (me: Record<string, Day>, partner: Record<string, Day>, people: [object?, object?] = []): Stats =>
  ({ me: person('me', people[0]), partner: person('you', people[1]), daily: [...rows('me', me), ...rows('you', partner)], accuracy: [], attempts: [], outdated: false })
/** 2026-12-14 是星期一 */
const days = (...dates: number[]) => Object.fromEntries(dates.map((d) => [`2026-12-${d}`, {} as Day]))

describe('雙人徽章', () => {
  it('只有一個人做到時不會獲得任何雙人徽章', () => {
    const busy = Object.fromEntries(Object.keys(days(14, 15, 16, 17, 18, 19, 20)).map((d) => [d, { minutes: 120, words_learned: 40, days_completed: 1 }]))
    const lots = { completed_days: 60, learned_words: 1400, study_minutes: 9000 }
    expect(earnedBadges(view(), stats(busy, {}, [lots])).filter((id) => /^(duo|together)/.test(id))).toEqual([])
  })
  it('連續、同週、週末和同一天的條件都要兩人重疊', () => {
    const week = days(14, 15, 16, 17, 18, 19, 20)
    const got = earnedBadges(view(), stats(week, week))
    expect(got).toEqual(expect.arrayContaining(['together-7', 'duo-streak-3', 'duo-streak-7', 'duo-weekend', 'duo-week-5']))
    const apart = earnedBadges(view(), stats(days(14, 15, 18, 19), days(15, 16, 17, 18, 20)))
    expect(apart).toContain('together-1')
    for (const id of ['duo-streak-3', 'duo-weekend', 'duo-week-5']) expect(apart).not.toContain(id)
  })
  it('同一天的成果以較少的人為準', () => {
    const me = { '2026-12-15': { minutes: 90, words_learned: 30, days_completed: 1 } }
    expect(earnedBadges(view(), stats(me, { '2026-12-15': { minutes: 60, words_learned: 30, days_completed: 1 } })))
      .toEqual(expect.arrayContaining(['duo-hour', 'duo-learn-30', 'duo-same-day']))
    const less = earnedBadges(view(), stats(me, { '2026-12-15': { minutes: 59 }, '2026-12-16': { minutes: 90, words_learned: 30, days_completed: 1 } }))
    for (const id of ['duo-hour', 'duo-learn-30', 'duo-same-day']) expect(less).not.toContain(id)
  })
  it('累計和共同目標', () => {
    const goal = (target: number) => ({ id: String(target), title: '', metric: 'checkins', target, starts_on: '2026-12-14', ends_on: '2026-12-20' })
    const both = days(14, 15)
    const got = earnedBadges(view({ goals: [goal(2), goal(3)] }), stats(both, both, [{ completed_days: 12, learned_words: 600, study_minutes: 400 }, { completed_days: 10, learned_words: 499, study_minutes: 300 }]))
    expect(got).toEqual(expect.arrayContaining(['duo-days-10', 'duo-words-100', 'duo-hours-5', 'duo-goals-1']))
    for (const id of ['duo-words-500', 'duo-goals-5', 'duo-days-30']) expect(got).not.toContain(id)
  })
})

describe('個人徽章', () => {
  it('中斷至少 3 天後回來才算', () => {
    expect(earnedBadges(view(), stats(days(14, 18), {}))).toContain('comeback')
    expect(earnedBadges(view(), stats(days(14, 17), {}))).not.toContain('comeback')
  })
  it('週末、單日複習、單日時間和單字書', () => {
    const got = earnedBadges(
      view({ progress: new Map([['a', { level: 1 }], ['b', { level: 1 }]]) }),
      stats({ '2026-12-19': { words_reviewed: 60, minutes: 120 }, '2026-12-20': {} }, {}),
      [{ id: 'yellow', title: '黃本', words: [], sections: [{ no: 1, title: '', wordIds: ['a', 'b'] }, { no: 2, title: '', wordIds: ['a', 'c'] }] }],
    )
    expect(got).toEqual(expect.arrayContaining(['weekend', 'review-day-50', 'long-day', 'yellow-1']))
    expect(got).not.toContain('review-day-100')
  })
  it('還沒有統計資料時不會出錯', () => {
    expect(earnedBadges(view(), null)).toEqual([])
  })
})
