/** 1 不會、2 不熟、3 普通、4 已熟悉 */
export type Rating = 1 | 2 | 3 | 4

export interface WordProgress {
  word_id: string
  level: number
  last_rating: number
  correct_count: number
  wrong_count: number
  first_learned_on: string
  last_reviewed_on: string
  due_on: string
}

const INTERVALS = [1, 3, 7, 14, 30] as const
export const MASTERED_LEVEL = 4

/** 台北日期，格式 YYYY-MM-DD。台灣沒有日光節約時間，固定加 8 小時。 */
export function taipeiDate(at: Date = new Date()): string {
  return new Date(at.getTime() + 8 * 3_600_000).toISOString().slice(0, 10)
}

export function addDays(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10)
}

/**
 * 在上傳完成前先算出畫面要顯示的進度。
 * 規則必須和資料庫的 private.rebuild_word 相同，tests/sync.test.ts 會比對兩者。
 */
export function applyReview(prev: WordProgress | undefined, wordId: string, rating: Rating, on: string): WordProgress {
  let level = prev?.level ?? 0
  let due = prev?.due_on
  const climbs = rating >= 3
  if (!climbs || !due || on >= due) {
    if (rating === 1) level = 1
    else if (rating === 2) level = Math.max(level - 1, 1)
    else level = Math.min(level + rating - 2, 5)
    due = addDays(on, INTERVALS[level - 1]!)
  }
  return {
    word_id: wordId,
    level,
    last_rating: rating,
    correct_count: (prev?.correct_count ?? 0) + (climbs ? 1 : 0),
    wrong_count: (prev?.wrong_count ?? 0) + (climbs ? 0 : 1),
    first_learned_on: prev?.first_learned_on ?? on,
    last_reviewed_on: on,
    due_on: due,
  }
}
