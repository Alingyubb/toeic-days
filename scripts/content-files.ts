import { existsSync, readdirSync, readFileSync } from 'node:fs'
import type { AllContent } from '../src/content/validate.ts'

const ROOT = new URL('../content/', import.meta.url)
/** 撰寫中的教材先放這裡，校對完成後再用 npm run publish:content 搬進 content/days */
const DRAFTS = new URL('../.build/days/', import.meta.url)
export const dayFile = (day: number) => `day-${String(day).padStart(2, '0')}.json`

function read<T>(path: string, root = ROOT): T {
  try {
    return JSON.parse(readFileSync(new URL(path, root), 'utf8')) as T
  } catch (cause) {
    throw new Error(`${path} 無法讀取：${(cause as Error).message}`)
  }
}
const readOptional = <T>(path: string, fallback: T): T => (existsSync(new URL(path, ROOT)) ? read<T>(path) : fallback)

/** 給了 only 時，其他日期的檔案壞掉也不影響檢查 */
function readFolder<T extends { day: number }>(folder: URL, only: number[], drafts?: URL): T[] {
  const list = (dir?: URL) => (dir && existsSync(dir) ? readdirSync(dir).filter((file) => file.endsWith('.json')) : [])
  const drafted = new Set(list(drafts))
  return [...new Set([...list(folder), ...drafted])]
    .sort()
    .flatMap((file) => {
      try {
        const content = read<T>(file, drafted.has(file) ? drafts : folder)
        if (file !== dayFile(content.day)) throw new Error(`${file} 的 day 欄位是 ${content.day}，和檔名不符`)
        return [content]
      } catch (cause) {
        if (only.length === 0 || only.some((day) => file === dayFile(day))) throw cause
        return []
      }
    })
}

/** drafts 為 false 時只讀已發布的教材，網站建置時使用 */
export const loadContent = (only: number[] = [], { drafts = true } = {}): Required<AllContent> => ({
  syllabus: read('syllabus.json'),
  testPlan: readOptional('test-plan.json', []),
  myWords: readOptional('my-words.json', []),
  books: readOptional('books.json', []),
  days: readFolder(new URL('days/', ROOT), only, drafts ? DRAFTS : undefined),
  tests: readFolder(new URL('tests/', ROOT), only),
  part1: readOptional('part1.json', []),
  basics: readOptional('basics.json', []),
  finalReview: readOptional('final-review.json', []),
  confusable: readOptional('confusable.json', []),
})
