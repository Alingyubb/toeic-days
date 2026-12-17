import { loadLesson, loadTest, type LessonContent, type LessonDay, type StudyWord, type TestInfo } from '@/content/catalog'
import type { ListeningSet, Question, ReadingSet, TestContent } from '@/content/types'
import type { Skill } from '@/data/outbox'
import type { StudyView } from '@/data/store'
import { dayKind } from '@/lib/curriculum'
import { isConfusable, isSetKey, selectSet, SETS, shuffle } from '@/study/sets'
import type { TaskId } from '@/study/tasks'

export type Stimulus =
  | { type: 'audio'; id: string; part: ListeningSet['part']; script: ListeningSet['script']; zh: string; photo?: ListeningSet['photo']; graphic?: string }
  | { type: 'document'; id: string; documents: ReadingSet['documents']; zh: string }

export interface QuizItem {
  id: string
  skill: Skill
  part: number | null
  prompt: string
  input: 'choice' | 'spelling'
  options: string[]
  answer: string
  explain: string
  /** Part 1、2 的選項只用聽的，作答後才顯示文字 */
  audioOptions?: boolean
  stimulus?: Stimulus
  word?: StudyWord
  wordMode?: WordMode
}

export interface Quiz {
  key: string
  title: string
  items: QuizItem[]
  task?: { day: number; task: TaskId }
  /** 考試模式：全部作答完才看答案。seconds 為 null 時不限時 */
  exam?: { seconds: number | null }
}

export const WORD_MODES = { 'en-zh': '英翻中', 'zh-en': '中翻英', listen: '聽力辨識', spell: '單字拼寫' } as const
export type WordMode = keyof typeof WORD_MODES

export const PART_NAMES: Record<number, string> = {
  1: '照片描述', 2: '應答問題', 3: '簡短對話', 4: '簡短獨白', 5: '句子填空', 6: '段落填空', 7: '文章理解',
}
const SKILL_NAMES: Record<Skill, string> = { listening: '聽力', reading: '閱讀', grammar: '文法', vocabulary: '單字' }
export const topicLabel = (skill: Skill, part: number | null) =>
  part ? `Part ${part} ${PART_NAMES[part]}` : SKILL_NAMES[skill]

const DAILY_WORDS = 8
const WEEKLY_WORDS = 20
const MISTAKE_LIMIT = 20
const PART_LIMIT = 20
/** 為了湊滿題型練習，最多同時載入幾天的教材 */
const PART_DAYS = 8
const MINUTES = { 'half-mock': { listening: 25, reading: 38 }, 'full-mock': { listening: 45, reading: 75 } } as const

function fromQuestion(q: Question, skill: Skill, part: number | null, stimulus?: Stimulus): QuizItem {
  return {
    id: q.id, skill, part, prompt: q.stem ?? '', input: 'choice',
    options: q.options, answer: q.options[q.answer]!, explain: q.explain,
    audioOptions: part === 1 || part === 2, stimulus,
  }
}

const grammarItems = ({ grammar }: LessonContent) => grammar.questions.map((q) => fromQuestion(q, 'grammar', null))
const practiceItems = ({ practice }: { practice: Question[] }) => practice.map((q) => fromQuestion(q, 'reading', 5))
const listeningItems = ({ listening }: { listening: ListeningSet[] }) =>
  listening.flatMap((s) => {
    const stimulus: Stimulus = { type: 'audio', id: s.id, part: s.part, script: s.script, zh: s.scriptZh, photo: s.photo, graphic: s.graphic }
    return s.questions.map((q) => fromQuestion(q, 'listening', s.part, stimulus))
  })
const readingItems = ({ reading }: { reading: ReadingSet[] }) =>
  reading.flatMap((s) => {
    const stimulus: Stimulus = { type: 'document', id: s.id, documents: s.documents, zh: s.documentZh }
    return s.questions.map((q) => fromQuestion(q, 'reading', s.part, stimulus))
  })
const testItems = (test: TestContent) => [...listeningItems(test), ...practiceItems(test), ...readingItems(test)]
const lessonItems = (lesson: LessonContent) => [...grammarItems(lesson), ...testItems(lesson)]

export { isConfusable } from '@/study/sets'

export function wordItem(word: StudyWord, mode: WordMode, pool: readonly StudyWord[]): QuizItem {
  const text = (w: StudyWord) => (mode === 'zh-en' ? w.word : w.zh)
  const wrong = new Set<string>()
  if (mode !== 'spell')
    for (const other of shuffle(pool)) {
      if (wrong.size === 3) break
      if (other.id !== word.id && !isConfusable(word, other)) wrong.add(text(other))
    }
  return {
    id: `word:${word.id}:${mode}`,
    skill: 'vocabulary',
    part: null,
    prompt: mode === 'en-zh' ? word.word : mode === 'listen' ? '' : word.zh,
    input: mode === 'spell' ? 'spelling' : 'choice',
    options: mode === 'spell' ? [] : shuffle([text(word), ...wrong]),
    answer: mode === 'spell' ? word.word : text(word),
    explain: `${word.word}${word.pos ? `（${word.pos}）` : ''}：${word.zh}${word.example ? `。例句：${word.example.en}（${word.example.zh}）` : ''}`,
    word,
    wordMode: mode,
  }
}

const ROTATION: WordMode[] = ['en-zh', 'zh-en', 'listen', 'spell']
const mixedItems = (words: readonly StudyWord[], pool: readonly StudyWord[]) =>
  words.map((word, i) => wordItem(word, ROTATION[i % ROTATION.length]!, pool))

/** 同一段聽力或同一篇文章的題目要一起出現 */
export function groupItems(items: readonly QuizItem[]): QuizItem[][] {
  const groups: QuizItem[][] = []
  for (const item of items) {
    const last = groups.at(-1)
    if (item.stimulus && last?.[0]?.stimulus?.id === item.stimulus.id) last.push(item)
    else groups.push([item])
  }
  return groups
}

export interface QuizContext {
  days: readonly LessonDay[]
  tests: readonly TestInfo[]
  words: readonly StudyWord[]
  view: StudyView
  today: string
}

/** 依題目 ID 找回題目，只載入需要的教材。找不到的（例如已刪除的自建單字）會略過。 */
export async function findItems(ids: readonly string[], { days, tests, words }: QuizContext): Promise<Map<string, QuizItem>> {
  const found = new Map<string, QuizItem>()
  const sources = new Set<string>()
  for (const id of ids) {
    const match = /^word:(.+):(en-zh|zh-en|listen|spell)$/.exec(id)
    if (match) {
      const word = words.find((w) => w.id === match[1])
      if (word) found.set(id, wordItem(word, match[2] as WordMode, words))
    } else {
      const source = /^([dt]\d+)-/.exec(id)?.[1]
      if (source) sources.add(source)
    }
  }
  await Promise.all(
    [...sources].map(async (source) => {
      const day = Number(source.slice(1))
      const items =
        source.startsWith('d') ? (days.some((d) => d.day === day) ? lessonItems(await loadLesson(day)) : [])
        : tests.some((t) => t.day === day) ? testItems(await loadTest(day)) : []
      for (const item of items) if (ids.includes(item.id)) found.set(item.id, item)
    }),
  )
  return found
}

export interface OpenMistake {
  item: QuizItem
  wrongCount: number
}

/** 尚未訂正的錯題，最近答錯的排前面 */
export async function openMistakes(context: QuizContext, limit = Infinity): Promise<OpenMistake[]> {
  const open = context.view.mistakes.filter((m) => !m.resolved).sort((a, b) => b.last_wrong_at.localeCompare(a.last_wrong_at)).slice(0, limit)
  const items = await findItems(open.map((m) => m.question_id), context)
  return open.flatMap((m) => {
    const item = items.get(m.question_id)
    return item ? [{ item, wrongCount: m.wrong_count }] : []
  })
}

/** 依 key 產生測驗。key 會存進資料庫，格式不可任意更改。 */
export async function buildQuiz(key: string, context: QuizContext): Promise<Quiz | null> {
  const { days, tests, words, view, today } = context

  const lesson = /^day-(\d+)-(grammar|listening|reading|practice|quiz)$/.exec(key)
  if (lesson) {
    const day = Number(lesson[1])
    const info = days.find((d) => d.day === day)
    if (!info) return null
    const content = await loadLesson(day)
    const task = lesson[2] as 'grammar' | 'listening' | 'reading' | 'practice' | 'quiz'
    const build = {
      grammar: () => grammarItems(content),
      listening: () => listeningItems(content),
      reading: () => readingItems(content),
      practice: () => practiceItems(content),
      quiz: () => [...mixedItems(shuffle(info.words).slice(0, DAILY_WORDS), words), ...shuffle(grammarItems(content)).slice(0, 2)],
    }
    const name = { grammar: '文法練習', listening: '聽力練習', reading: '閱讀練習', practice: 'Part 5 練習', quiz: '每日小測驗' }
    return { key, title: `Day ${day}　${name[task]}`, items: build[task](), task: { day, task } }
  }

  const weekly = /^day-(\d+)-(words|test)$/.exec(key)
  if (weekly) {
    const day = Number(weekly[1])
    if (weekly[2] === 'words') {
      // 週測考這幾天學的單字；考前複習改考不熟的單字
      const test = tests.find((t) => t.day === day)
      const pool = test
        ? days.filter((d) => d.day >= test.covers[0] && d.day <= test.covers[1]).flatMap((d) => d.words)
        : day > 0 && day <= 60 && dayKind(day) === 'final-review' ? selectSet('weak', words, view, today) : []
      const chosen = shuffle(pool).slice(0, WEEKLY_WORDS)
      // 不熟的字不到 20 個時，用其他學過的字補滿
      if (!test && chosen.length < WEEKLY_WORDS)
        chosen.push(...shuffle(selectSet('learned', words, view, today).filter((w) => !chosen.includes(w))).slice(0, WEEKLY_WORDS - chosen.length))
      const items = mixedItems(chosen, words)
      return { key, title: `Day ${day}　${test ? '本週單字測驗' : '不熟單字測驗'}`, items, task: { day, task: 'words' } }
    }
    const test = tests.find((t) => t.day === day)
    if (!test || dayKind(day) !== 'checkpoint') return null
    return { key, title: `Day ${day}　${test.title}`, items: testItems(await loadTest(day)), task: { day, task: 'test' }, exam: { seconds: null } }
  }

  const mock = /^day-(\d+)-mock-(listening|reading)$/.exec(key)
  if (mock) {
    const day = Number(mock[1])
    const info = tests.find((t) => t.day === day)
    const kind = info && dayKind(day)
    if (!info || (kind !== 'half-mock' && kind !== 'full-mock')) return null
    const section = mock[2] as 'listening' | 'reading'
    const test = await loadTest(day)
    return {
      key,
      title: `${info.title}　${section === 'listening' ? '聽力' : '閱讀'}`,
      items: section === 'listening' ? listeningItems(test) : [...practiceItems(test), ...readingItems(test)],
      task: { day, task: `mock-${section}` },
      exam: { seconds: MINUTES[kind][section] * 60 },
    }
  }

  const vocab = /^vocab:(en-zh|zh-en|listen|spell|mixed):([a-z]+):(\d+)$/.exec(key)
  if (vocab && isSetKey(vocab[2]!)) {
    const chosen = shuffle(selectSet(vocab[2], words, view, today)).slice(0, Number(vocab[3]))
    const mode = vocab[1] as WordMode | 'mixed'
    return {
      key,
      title: `${mode === 'mixed' ? '綜合單字測驗' : WORD_MODES[mode]}　${SETS[vocab[2]]}`,
      items: mode === 'mixed' ? mixedItems(chosen, words) : chosen.map((w) => wordItem(w, mode, words)),
    }
  }

  const part = /^part:([1-7])$/.exec(key)
  if (part) {
    const n = Number(part[1])
    const count = (d: LessonDay) => (n === 5 ? d.counts.practice : (d.counts.parts[n] ?? 0))
    const chosen = shuffle(days.filter((d) => count(d) > 0)).slice(0, PART_DAYS)
    const contents = await Promise.all(chosen.map((d) => loadLesson(d.day)))
    const groups = shuffle(contents.flatMap((c) => groupItems(testItems(c).filter((i) => i.part === n))))
    const items: QuizItem[] = []
    for (const group of groups) if (items.length < PART_LIMIT) items.push(...group)
    return { key, title: `Part ${n} ${PART_NAMES[n]}`, items }
  }

  const retry = /^(?:day-(\d+)-)?mistakes$/.exec(key)
  if (retry) {
    const items = (await openMistakes(context, MISTAKE_LIMIT)).map((m) => m.item)
    // 同一篇文章的錯題排在一起，避免重複閱讀
    items.sort((a, b) => (a.stimulus?.id ?? '').localeCompare(b.stimulus?.id ?? ''))
    return { key, title: '錯題重新測驗', items, ...(retry[1] && { task: { day: Number(retry[1]), task: 'mistakes' as const } }) }
  }
  return null
}
