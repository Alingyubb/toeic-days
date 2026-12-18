import { addDays } from './srs'

/** 考前至少留給複習和模考的天數 */
export const FINAL_REVIEW_DAYS = 14

export const daysUntil = (date: string, today: string): number => Math.round((Date.parse(`${date}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000)

/** 依考試日期和還沒完成的課程天數，算出一句進度建議 */
export function examAdvice(date: string, today: string, lessonsLeft: number): string {
  const daysLeft = daysUntil(date, today)
  if (daysLeft < 0) return '考試已經結束，可以設定下一次的考試日期。'
  if (daysLeft === 0) return '今天考試，記得帶身分證件，加油！'
  if (lessonsLeft === 0) return '課程全部完成了。每天複習到期的單字、訂正錯題，保持手感。'
  if (daysLeft <= FINAL_REVIEW_DAYS) return '最後兩週以複習為主：複習到期的單字、訂正錯題，再做一次完整模考。'
  const perWeek = Math.ceil((lessonsLeft * 7) / (daysLeft - FINAL_REVIEW_DAYS))
  if (perWeek > 7) return '剩下的時間不夠做完全部課程。先照順序往下做，最後兩週改做完整模考和錯題。'
  const [, month, day] = addDays(today, lessonsLeft).split('-').map(Number)
  const daily = `每天完成一天的課程，大約 ${month}/${day} 做完，之後還有 ${daysLeft - lessonsLeft} 天可以複習和模考。`
  return perWeek === 7 ? daily : `${daily}每週最少要完成 ${perWeek} 天才來得及。`
}

/** 考試日期只存在這台裝置，依使用者分開記錄 */
const key = (userId: string) => `exam-date:${userId}`
export function readExamDate(userId: string): string | null {
  try {
    const date = localStorage.getItem(key(userId))
    return date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : null
  } catch {
    return null
  }
}
export function saveExamDate(userId: string, date: string | null): void {
  try {
    if (date) localStorage.setItem(key(userId), date)
    else localStorage.removeItem(key(userId))
  } catch {
    // 無痕模式可能禁止寫入，日期只在本次開啟期間有效
  }
}
