import type { CustomRow } from '@/data/outbox'
import { CATEGORIES, type Bilingual, type Category, type DayContent, type FinalReviewDay, type TestContent, type WordBook, type WordGroup } from './types'

/** 課程單字和自建單字共用的格式；自建單字可能缺少部分欄位 */
export interface StudyWord {
  id: string
  word: string
  zh: string
  pos: string | null
  ipa: string | null
  example: Bilingual | null
  collocations: { en: string; zh: string | null }[]
  usage: string | null
  note: string | null
  category: Category | null
  difficulty: number | null
  day: number | null
  /** 不在 60 天課程、只出現在單字書的字，記錄書名 */
  book?: string
  /** 意思太接近、不能同時出現在選項裡的單字 ID */
  avoid?: string[]
}

/** 題數，parts 的 key 是 Part 編號 */
export interface QuestionCounts {
  grammar: number
  practice: number
  parts: Record<number, number>
  /** 加強用的短句聽力，不算在 parts 裡 */
  basics?: number
}

export interface LessonDay {
  day: number
  title: string
  goal: string
  grammar: string
  counts: QuestionCounts
  words: StudyWord[]
}

export interface TestInfo {
  day: number
  title: string
  goal: string
  /** 範圍涵蓋的課程天數 */
  covers: [number, number]
  counts: QuestionCounts
}

/** 開啟網站時就載入的部分 */
export interface Course {
  days: LessonDay[]
  tests: TestInfo[]
  /** 使用者自己的單字清單 */
  lists: WordGroup[]
  books: (Omit<WordBook, 'words'> & { words: StudyWord[] })[]
  finalReview: FinalReviewDay[]
}

export type LessonContent = Omit<DayContent, 'words'>

const index = () => import('virtual:course-index')

export const loadCourse = async (): Promise<Course> => (await index()).default

async function loadPiece<T>(loaders: Record<number, () => Promise<{ default: T }>>, day: number): Promise<T> {
  const load = loaders[day]
  if (!load) throw new Error(`沒有 Day ${day} 的教材`)
  return (await load()).default
}
export const loadLesson = async (day: number): Promise<LessonContent> => loadPiece((await index()).dayLoaders, day)
export const loadTest = async (day: number): Promise<TestContent> => loadPiece((await index()).testLoaders, day)

const CUSTOM_PREFIX = 'custom:'

export function fromCustom(row: CustomRow): StudyWord {
  return {
    id: CUSTOM_PREFIX + row.id,
    word: row.word,
    zh: row.meaning_zh,
    pos: row.pos,
    ipa: row.ipa,
    example: row.example_en ? { en: row.example_en, zh: row.example_zh ?? '' } : null,
    collocations: row.collocations.map((en) => ({ en, zh: null })),
    usage: null,
    note: null,
    category: row.category && row.category in CATEGORIES ? (row.category as Category) : null,
    difficulty: row.difficulty,
    day: null,
  }
}

export const customIdOf = (word: StudyWord): string | null =>
  word.id.startsWith(CUSTOM_PREFIX) ? word.id.slice(CUSTOM_PREFIX.length) : null
