import type { Plugin } from 'vite'
import type { Course, LessonDay, TestInfo } from '../src/content/catalog.ts'
import type { BasicItem, DayContent, ListeningSet, Part1Item, ReadingSet, Word } from '../src/content/types.ts'
import type { AllContent } from '../src/content/validate.ts'
import { loadContent } from './content-files.ts'

/**
 * 把教材拆成小檔案：
 * - virtual:course-index 只有標題、題數和單字，開啟網站時載入
 * - 每天的課文、每份測驗各自一個檔案，點進去才載入
 */
const INDEX = 'virtual:course-index'
const PIECE = /^virtual:course-(day|test)\/(\d+)$/

/** 照片題獨立存檔，載入時排在當天聽力的最前面 */
export function withPart1<T extends { day: number; listening: ListeningSet[] }>(content: T, part1: Part1Item[]): T {
  const own = part1.filter((item) => item.day === content.day).map(({ day: _day, ...set }) => set)
  return own.length === 0 ? content : { ...content, listening: [...own, ...content.listening] }
}

/** 短句聽力獨立存檔，只有部分日期有 */
export function withBasics(content: DayContent, basics: BasicItem[]): DayContent {
  const own = basics.filter((item) => item.day === content.day).map(({ day: _day, ...set }) => set)
  return own.length === 0 ? content : { ...content, basics: own }
}

function countQuestions(sets: (ListeningSet | ReadingSet)[]): Record<number, number> {
  const counts: Record<number, number> = {}
  for (const set of sets) counts[set.part] = (counts[set.part] ?? 0) + set.questions.length
  return counts
}

export function buildIndex({ days, tests = [], part1 = [], basics = [], testPlan = [], myWords = [], books = [], finalReview = [], confusable = [] }: AllContent): Course {
  const avoid = new Map<string, Set<string>>()
  for (const group of confusable) for (const id of group) avoid.set(id, new Set([...(avoid.get(id) ?? []), ...group.filter((other) => other !== id)]))
  const study = (word: Word, day: number | null) => ({ ...word, note: word.note ?? null, day, ...(avoid.has(word.id) && { avoid: [...avoid.get(word.id)!] }) })
  return {
    days: days
      .map((raw) => withBasics(withPart1(raw, part1), basics))
      .map<LessonDay>(({ day, title, goal, grammar, words, listening, reading, practice, basics: extra }) => ({
        day,
        title,
        goal,
        grammar: grammar.title,
        counts: { grammar: grammar.questions.length, practice: practice.length, parts: countQuestions([...listening, ...reading]), ...(extra && { basics: extra.length }) },
        words: words.map((word) => study(word, day)),
      })),
    tests: tests
      .map((raw) => withPart1(raw, part1))
      .map<TestInfo>(({ day, title, goal, listening, reading, practice }) => ({
        day,
        title,
        goal,
        covers: testPlan.find((plan) => plan.day === day)?.covers ?? [1, day - 1],
        counts: { grammar: 0, practice: practice.length, parts: countQuestions([...listening, ...reading]) },
      })),
    lists: myWords,
    books: books.map(({ words, ...book }) => ({ ...book, words: words.map((word) => ({ ...study(word, null), book: book.title })) })),
    finalReview,
  }
}

/** drafts 為 true 時連同 .build/days 的草稿一起載入，只給本機預覽用 */
export function coursePlugin({ drafts = false } = {}): Plugin {
  const asModule = (data: unknown) => `export default JSON.parse(${JSON.stringify(JSON.stringify(data))})`
  return {
    name: 'course-content',
    resolveId(id) {
      return id === INDEX || PIECE.test(id) ? `\0${id}` : undefined
    },
    load(resolved) {
      if (!resolved.startsWith('\0virtual:course-')) return undefined
      const id = resolved.slice(1)
      const content = loadContent([], { drafts })
      if (id === INDEX) {
        const loaders = (kind: 'day' | 'test', list: { day: number }[]) =>
          `{${list.map(({ day }) => `${day}: () => import('virtual:course-${kind}/${day}')`).join(',')}}`
        return [
          asModule(buildIndex(content)),
          `export const dayLoaders = ${loaders('day', content.days)}`,
          `export const testLoaders = ${loaders('test', content.tests)}`,
        ].join('\n')
      }
      const [, kind, day] = PIECE.exec(id)!
      if (kind === 'test') return asModule(withPart1(content.tests.find((t) => t.day === Number(day))!, content.part1))
      const { words: _words, ...lesson } = withBasics(withPart1<DayContent>(content.days.find((d) => d.day === Number(day))!, content.part1), content.basics)
      return asModule(lesson)
    },
    configureServer(server) {
      const refresh = (file: string) => {
        if (!/[\\/]content[\\/].+\.json$/.test(file)) return
        for (const [id, module] of server.moduleGraph.idToModuleMap) if (id.startsWith('\0virtual:course-')) server.moduleGraph.invalidateModule(module)
        server.ws.send({ type: 'full-reload' })
      }
      server.watcher.on('change', refresh).on('add', refresh).on('unlink', refresh)
    },
  }
}
