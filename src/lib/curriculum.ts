export const TOTAL_DAYS = 60

export const PHASES = [
  { id: 1, from: 1, to: 10, title: '打底', focus: '基礎單字、基本句型、詞性' },
  { id: 2, from: 11, to: 20, title: '累積', focus: '常見單字、基礎文法' },
  { id: 3, from: 21, to: 30, title: '聽懂與讀懂', focus: '基礎聽力、閱讀理解' },
  { id: 4, from: 31, to: 40, title: '認識題型', focus: 'Part 1～7 題型練習' },
  { id: 5, from: 41, to: 50, title: '補強', focus: '弱點加強、解題技巧、速度' },
  { id: 6, from: 51, to: 60, title: '衝刺', focus: '模考、錯題、考前複習' },
] as const

export type DayKind = 'lesson' | 'checkpoint' | 'half-mock' | 'full-mock' | 'final-review'

export function dayKind(day: number): DayKind {
  if (!Number.isInteger(day) || day < 1 || day > TOTAL_DAYS) throw new RangeError(`Day ${day} 不在 1～${TOTAL_DAYS}`)
  if (day === 54 || day === 58) return 'full-mock'
  if (day >= 59) return 'final-review'
  if (day === 42 || day === 49) return 'half-mock'
  if (day % 7 === 0) return 'checkpoint'
  return 'lesson'
}

/** 目前 Day 是編號最小的未完成日；全部完成時為 null。 */
export function currentDay(completed: ReadonlySet<number>): number | null {
  for (let day = 1; day <= TOTAL_DAYS; day++) if (!completed.has(day)) return day
  return null
}
