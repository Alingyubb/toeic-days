/** 教材格式。id 一經發布就永久固定，學習紀錄會引用它。 */

export const CATEGORIES = {
  office: '辦公室',
  business: '商業',
  meeting: '會議',
  transport: '交通',
  travel: '旅遊',
  dining: '餐飲',
  shopping: '購物',
  jobs: '求職',
  finance: '金融',
  daily: '日常生活',
} as const
export type Category = keyof typeof CATEGORIES

export interface Bilingual {
  en: string
  zh: string
}

export interface Word {
  id: string
  word: string
  /** 例如 n.、v. / n.、phr. */
  pos: string
  /** 美式 IPA，含前後斜線 */
  ipa: string
  zh: string
  example: Bilingual
  collocations: Bilingual[]
  /** 多益中常出現的情境 */
  usage: string
  /** 用法提醒，例如「後面不加 about」「不可數」 */
  note?: string
  category: Category
  /** 1 最簡單，5 最難 */
  difficulty: 1 | 2 | 3 | 4 | 5
}

export interface Question {
  id: string
  /** 題目文字。Part 1、2 只用聽的，不提供 */
  stem?: string
  options: string[]
  /** 正確選項的索引，從 0 開始 */
  answer: number
  /** 中文解析，要說明其他選項錯在哪裡 */
  explain: string
}

export interface ListeningSet {
  id: string
  part: 1 | 2 | 3 | 4
  /** 每句指定說話者，產生音檔時對應不同聲音 */
  script: { speaker: 'W1' | 'W2' | 'M1' | 'M2'; text: string }[]
  scriptZh: string
  photo?: { file: string; alt: string }
  /** 圖表題顯示在畫面上的文字表格，用換行和 | 分隔 */
  graphic?: string
  questions: Question[]
}

export interface ReadingSet {
  id: string
  part: 6 | 7
  documents: { kind: string; text: string }[]
  documentZh: string
  questions: Question[]
}

export interface Grammar {
  title: string
  points: { heading: string; body: string; examples: Bilingual[] }[]
  questions: Question[]
}

export interface DayContent {
  day: number
  title: string
  goal: string
  words: Word[]
  grammar: Grammar
  listening: ListeningSet[]
  reading: ReadingSet[]
  /** Part 5 單句填空 */
  practice: Question[]
  /** 加強用的短句聽力（Part 2），由 basics.json 併入 */
  basics?: ListeningSet[]
}

/** 週測與模考。單字題由程式依學過的單字出題，不寫在教材裡 */
export interface TestContent {
  day: number
  title: string
  /** 一句話說明範圍與作答建議 */
  goal: string
  listening: ListeningSet[]
  practice: Question[]
  reading: ReadingSet[]
}

/** Part 1 照片題，依 day 併入當天的聽力 */
export interface Part1Item extends ListeningSet {
  day: number
  part: 1
}

/** 加強用的短句聽力，依 day 併入當天的課程 */
export interface BasicItem extends ListeningSet {
  day: number
  part: 2
}

/** 使用者自己的單字清單，保留原本的分組，內容引用課程單字 */
export interface WordGroup {
  title: string
  wordIds: string[]
}

/** 使用者自己的單字書：只收單字，例句和說明自行編寫 */
export interface WordBook {
  id: string
  title: string
  /** no 和 id 會出現在網址，發布後不要改 */
  sections: (WordGroup & { no: number })[]
  /** 60 天課程沒有的字，不屬於任何一天 */
  words: Word[]
}

/** Day 59、60 的考前重點 */
export interface FinalReviewDay {
  day: number
  title: string
  goal: string
  sections: { heading: string; points: string[] }[]
}

// ───────────── 編寫教材用的規劃，不會放進網站 ─────────────

export interface SyllabusDay {
  day: number
  title: string
  grammar: string
  /** 各 Part 的組數；Day 1 沒有這些欄位 */
  listening?: Record<string, number>
  reading?: Record<string, number>
  practice?: number
  listeningNotes?: string[]
  readingNotes?: string[]
  words?: { id: string; word: string; pos: string; zh?: string; phrase?: string; phraseZh?: string }[]
}

export interface TestPlanPart {
  id: string
  listening?: Record<string, number>
  practice?: number
  reading?: Record<string, number>
  /** Part 7 的總題數 */
  part7Questions?: number
  /** 各種編號的起始值，避免同一份測驗的不同部分重複 */
  from: { l: number; p: number; r: number }
  notes: string[]
}

export interface TestPlan {
  day: number
  title: string
  goal: string
  /** 測驗範圍涵蓋的課程天數 */
  covers: [number, number]
  parts: TestPlanPart[]
}

/** 分開撰寫的測驗片段，合併後才是 TestContent */
export interface TestPartFile {
  day: number
  part: string
  listening: ListeningSet[]
  practice: Question[]
  reading: ReadingSet[]
}
