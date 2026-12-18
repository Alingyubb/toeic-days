import { loadLesson, type LessonDay, type StudyWord } from '@/content/catalog'
import type { StudyView } from '@/data/store'
import { currentDay, TOTAL_DAYS } from '@/lib/curriculum'
import { shuffle } from '@/study/sets'
import { anyItem, canBlank, groupItems, lessonItems, partCount, PART_NAMES, practiceUnlessLearned, type QuizContext, type QuizItem, type WordMode } from './items'

/** 題型代號會組成測驗代號存進資料庫，不可任意更改 */
export const DRILL_TYPES = {
  vocab: '單字意思', spell: '單字拼寫', sentence: '例句聽力', cloze: '例句填空', grammar: '文法',
  p1: `Part 1 ${PART_NAMES[1]}`, p2: `Part 2 ${PART_NAMES[2]}`, p3: `Part 3 ${PART_NAMES[3]}`, p4: `Part 4 ${PART_NAMES[4]}`,
  p5: `Part 5 ${PART_NAMES[5]}`, p6: `Part 6 ${PART_NAMES[6]}`, p7: `Part 7 ${PART_NAMES[7]}`,
} as const
export type DrillType = keyof typeof DRILL_TYPES
export const ALL_TYPES = Object.keys(DRILL_TYPES) as DrillType[]

export const DRILL_PRESETS: { label: string; types: DrillType[] }[] = [
  { label: '基礎', types: ['vocab', 'sentence', 'cloze', 'grammar', 'p1', 'p2', 'p5'] },
  { label: '聽力', types: ['sentence', 'p1', 'p2', 'p3', 'p4'] },
  { label: '閱讀', types: ['cloze', 'grammar', 'p5', 'p6', 'p7'] },
  { label: '全部', types: ALL_TYPES },
]

const WORD_MODES_OF: Partial<Record<DrillType, WordMode[]>> = { vocab: ['en-zh', 'zh-en', 'listen'], spell: ['spell'], sentence: ['sentence'], cloze: ['cloze'] }
const partOf = (type: DrillType) => Number(/^p(\d)$/.exec(type)?.[1] ?? 0)

export const drillKey = (types: readonly DrillType[], to: number) => `drill:${to}:${ALL_TYPES.filter((t) => types.includes(t)).join('.')}`

export function parseDrillKey(key: string): { types: DrillType[]; to: number } | null {
  const match = /^drill:(\d{1,2}):([a-z0-9.]+)$/.exec(key)
  if (!match) return null
  const to = Number(match[1])
  const types = match[2]!.split('.')
  if (to < 1 || to > TOTAL_DAYS || !types.every((t): t is DrillType => Object.hasOwn(DRILL_TYPES, t))) return null
  return { types: [...new Set(types)], to }
}

/** 已經進行到第幾天：目前的 Day，或已完成的最後一天 */
export const reachedDay = (completed: ReadonlySet<number>) => Math.max(currentDay(completed) ?? TOTAL_DAYS, ...completed)

const canAsk = (word: StudyWord, mode: WordMode) => (mode === 'sentence' ? !!word.example?.zh : mode === 'cloze' ? canBlank(word) : true)

/** 每種題型在 Day 1～to 的題數，不必載入課文就能算 */
export function drillCounts(days: readonly LessonDay[], to: number): Record<DrillType, number> {
  const range = days.filter((d) => d.day <= to)
  const words = range.flatMap((d) => d.words)
  const count = (type: DrillType) => {
    const modes = WORD_MODES_OF[type]
    if (modes) return modes.reduce((sum, mode) => sum + words.filter((w) => canAsk(w, mode)).length, 0)
    return range.reduce((sum, d) => sum + (type === 'grammar' ? d.counts.grammar : partCount(d, partOf(type))), 0)
  }
  return Object.fromEntries(ALL_TYPES.map((type) => [type, count(type)])) as Record<DrillType, number>
}

/** 一次出現的題目：單題，或同一段聽力、同一篇文章的整組題目 */
interface Candidate {
  id: string
  size: number
  make: () => QuizItem[]
}

export interface Drill {
  key: string
  /** 一開始就準備好的題目，之後每答一組再用 take 補一組 */
  first: QuizItem[]
  take: (groups: number) => QuizItem[]
  /** 這一輪還沒刷過的題數，包含 first */
  unseen: number
  /** 全部刷過一輪，要重新開始時，列出要清掉的紀錄 */
  restarted: string[]
}

const AHEAD = 5

/** 刷題：在選定的題型和範圍內一直出題，先出沒刷過的，各題型輪流出現 */
export async function buildDrill(key: string, { days, words, view }: QuizContext, seen: ReadonlySet<string>): Promise<Drill | null> {
  const setup = parseDrillKey(key)
  if (!setup) return null
  const range = days.filter((d) => d.day <= setup.to)
  const needsLessons = setup.types.some((type) => !WORD_MODES_OF[type])
  const lessons = needsLessons ? (await Promise.all(range.map((d) => loadLesson(d.day)))).flatMap(lessonItems) : []

  const candidatesOf = (type: DrillType): Candidate[] => {
    const modes = WORD_MODES_OF[type]
    if (modes)
      return range.flatMap((d) => d.words).flatMap((word) =>
        modes.filter((mode) => canAsk(word, mode)).map((mode) => ({ id: `word:${word.id}:${mode}`, size: 1, make: () => wordQuestion(word, mode, words, view) })))
    const wanted = lessons.filter((item) => (type === 'grammar' ? item.skill === 'grammar' : item.part === partOf(type)))
    return groupItems(wanted).map((group) => ({ id: group[0]!.id, size: group.length, make: () => group }))
  }
  const all = setup.types.map(candidatesOf)
  const fresh = all.map((list) => list.filter((c) => !seen.has(c.id)))
  const restarting = fresh.every((list) => list.length === 0)
  const pools = (restarting ? all : fresh).map((list) => shuffle(list))
  const unseen = pools.flat().reduce((sum, c) => sum + c.size, 0)

  let turn: Candidate[][] = []
  const take = (groups: number) => {
    const items: QuizItem[] = []
    for (let i = 0; i < groups; i++) {
      turn = turn.filter((pool) => pool.length > 0)
      if (turn.length === 0) turn = shuffle(pools.filter((pool) => pool.length > 0))
      const next = turn.pop()?.pop()
      if (!next) break
      items.push(...next.make())
    }
    return items
  }
  return { key, first: take(AHEAD), take, unseen, restarted: restarting ? all.flat().map((c) => c.id) : [] }
}

function wordQuestion(word: StudyWord, mode: WordMode, words: readonly StudyWord[], view: StudyView): QuizItem[] {
  const item = anyItem(word, mode, words)
  return item ? [practiceUnlessLearned(item, view)] : []
}

// ───────────── 只存在這台裝置的設定和刷題紀錄 ─────────────

export interface DrillSetup {
  types: DrillType[]
  /** null 代表跟著目前進度 */
  to: number | null
}
const setupKey = (userId: string) => `drill-setup:${userId}`
const seenKey = (userId: string) => `drill-seen:${userId}`

function read(key: string): unknown {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null')
  } catch {
    return null
  }
}
function write(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    // 無法寫入時，只影響這台裝置的刷題順序，作答紀錄另外儲存
  }
}

export function readSetup(userId: string): DrillSetup {
  const saved = read(setupKey(userId)) as Partial<DrillSetup> | null
  const types = Array.isArray(saved?.types) ? ALL_TYPES.filter((t) => saved.types!.includes(t)) : []
  const to = typeof saved?.to === 'number' && saved.to >= 1 && saved.to <= TOTAL_DAYS ? saved.to : null
  return { types: types.length > 0 ? types : DRILL_PRESETS[0]!.types, to }
}
export const saveSetup = (userId: string, setup: DrillSetup) => write(setupKey(userId), setup)

export function readSeen(userId: string): Set<string> {
  const saved = read(seenKey(userId))
  return new Set(Array.isArray(saved) ? saved.filter((id) => typeof id === 'string') : [])
}
export const addSeen = (userId: string, id: string) => write(seenKey(userId), [...readSeen(userId).add(id)])
export function forgetSeen(userId: string, ids: readonly string[]): void {
  const gone = new Set(ids)
  write(seenKey(userId), [...readSeen(userId)].filter((id) => !gone.has(id)))
}
