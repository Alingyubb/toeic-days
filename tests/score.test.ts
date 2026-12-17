import { describe, expect, it } from 'vitest'
import { byWeek, weekStart } from '../src/lib/activity'
import { estimateScore } from '../src/lib/score'

const section = (correct: number, answered = 100) => ({ correct, answered })

describe('分數估算', () => {
  it('全對和全錯都落在合理範圍內', () => {
    expect(estimateScore(section(0), section(0)).total[0]).toBe(10)
    expect(estimateScore(section(100), section(100)).total[1]).toBe(990)
  })
  it('答對越多，估算越高，而且下限不會超過上限', () => {
    let previous = 0
    for (let n = 0; n <= 100; n++) {
      const { total } = estimateScore(section(n), section(n))
      expect(total[0]).toBeLessThanOrEqual(total[1])
      const center = (total[0] + total[1]) / 2
      expect(center).toBeGreaterThanOrEqual(previous)
      previous = center
      for (const value of total) expect(value % 5).toBe(0)
    }
  })
  it('半套模考題數較少，區間比完整模考寬', () => {
    const width = ([low, high]: [number, number]) => high - low
    expect(width(estimateScore(section(30, 50), section(30, 50)).total)).toBeGreaterThan(width(estimateScore(section(60), section(60)).total))
  })
})

describe('每週統計', () => {
  it('一週從星期一開始', () => {
    expect(weekStart('2026-12-17')).toBe('2026-12-14') // 星期四
    expect(weekStart('2026-12-14')).toBe('2026-12-14') // 星期一
    expect(weekStart('2026-12-20')).toBe('2026-12-14') // 星期日
  })
  it('依週加總，沒有紀錄的週是 0', () => {
    const row = (day: string, minutes: number) => ({ user_id: 'a', day, minutes, words_reviewed: 0, words_learned: 0, tasks: 0, days_completed: 0, checked_in: false })
    expect(byWeek([row('2026-12-14', 10), row('2026-12-20', 5), row('2026-12-06', 7)], '2026-12-17', 3).map((w) => [w.start, w.minutes]))
      .toEqual([['2026-11-30', 7], ['2026-12-07', 0], ['2026-12-14', 15]])
  })
})
