import { describe, expect, it } from 'vitest'
import { daysUntil, examAdvice } from '../src/lib/exam'
import { addDays } from '../src/lib/srs'

describe('考試倒數', () => {
  it('計算剩餘天數，跨月跨年都正確', () => {
    expect(daysUntil('2027-03-28', '2026-12-18')).toBe(100)
    expect(daysUntil('2026-12-18', '2026-12-18')).toBe(0)
    expect(daysUntil('2026-12-17', '2026-12-18')).toBe(-1)
  })
  const advice = (daysLeft: number, lessonsLeft: number) => examAdvice(addDays('2026-12-18', daysLeft), '2026-12-18', lessonsLeft)
  it('每天讀的完成日期，以及扣掉最後兩週後的最低進度', () => {
    expect(advice(100, 60)).toBe('每天完成一天的課程，大約 2/16 做完，之後還有 40 天可以複習和模考。每週最少要完成 5 天才來得及。')
    expect(advice(100, 1)).toContain('最少要完成 1 天')
    // 剛好只能每天讀時，不再重複提醒最低進度
    expect(advice(74, 60)).toBe('每天完成一天的課程，大約 2/16 做完，之後還有 14 天可以複習和模考。')
    expect(advice(73, 60)).toContain('不夠')
  })
  it('時間不夠、考前兩週、當天和考完各有不同建議', () => {
    expect(advice(30, 60)).toContain('不夠')
    expect(advice(14, 20)).toContain('最後兩週')
    expect(advice(0, 20)).toContain('今天考試')
    expect(advice(-1, 20)).toContain('結束')
    expect(advice(50, 0)).toContain('全部完成')
  })
})
