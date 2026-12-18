import { dayKind } from '../lib/curriculum.ts'
import {
  CATEGORIES,
  type BasicItem,
  type DayContent,
  type FinalReviewDay,
  type ListeningSet,
  type Part1Item,
  type Question,
  type ReadingSet,
  type SyllabusDay,
  type TestContent,
  type TestPartFile,
  type TestPlan,
  type TestPlanPart,
  type Word,
  type WordBook,
  type WordGroup,
} from './types.ts'

export interface AllContent {
  days: DayContent[]
  tests?: TestContent[]
  part1?: Part1Item[]
  basics?: BasicItem[]
  syllabus?: SyllabusDay[]
  testPlan?: TestPlan[]
  myWords?: WordGroup[]
  books?: WordBook[]
  finalReview?: FinalReviewDay[]
  /** 近義字分組（單字 ID），同組的字不會同時出現在測驗選項 */
  confusable?: string[][]
}

const CJK = /[㐀-鿿]/
const PLACEHOLDER = /待補|TODO|TBD|lorem|xxx/i
const ID = /^[a-z0-9]+(-[a-z0-9]+)*$/
const POS = /^(n|v|adj|adv|prep|conj|pron|phr)\.( \/ (n|v|adj|adv|prep|conj|pron|phr)\.)*$/
/** 這些用法提示會出現在測驗選項裡洩漏答案，所以要放在 note */
const HINT = /[＋+]|後面|不發音|不可數|也寫成|正式用字/

const simplify = (text: string) => text.toLowerCase().replace(/[.,?!]/g, '').replace(/\s+/g, ' ').trim()

/** 單字可能變化詞尾，所以只比對開頭幾個字母；片語開頭的 be 會變成 is、are，不檢查 */
function exampleUsesWord(word: string, sentence: string): boolean {
  const text = sentence.toLowerCase()
  return word
    .toLowerCase()
    .split(/[\s-]+/)
    .filter((part) => part !== 'be')
    .every((part) => text.includes(part.slice(0, Math.max(3, part.length - 2))))
}

/** 把例句中的單字挖空，同一個句型重複出現就是套版句 */
function sentencePattern(word: string, sentence: string): string {
  const stem = word.toLowerCase().slice(0, Math.max(3, word.length - 2))
  return simplify(sentence)
    .split(' ')
    .map((token) => (token.startsWith(stem) ? '_' : token === 'an' ? 'a' : token))
    .join(' ')
}

function createChecker() {
  const problems: string[] = []
  const ids = new Map<string, string>()

  const claim = (id: string, where: string) => {
    if (!ID.test(id)) problems.push(`${where}：id「${id}」只能用小寫英文、數字和連字號`)
    if (ids.has(id)) problems.push(`${where}：id「${id}」和 ${ids.get(id)} 重複`)
    ids.set(id, where)
  }
  const chinese = (text: string, where: string) => {
    if (!CJK.test(text)) problems.push(`${where}：缺少中文內容`)
  }

  const questions = (list: Question[], optionCount: number, needsStem: boolean, where: string) => {
    if (list.length === 0) problems.push(`${where}：沒有題目`)
    for (const q of list) {
      const at = `${where} ${q.id}`
      claim(q.id, at)
      if (needsStem && !q.stem?.trim()) problems.push(`${at}：缺少題目文字`)
      if (q.options.length !== optionCount) problems.push(`${at}：應有 ${optionCount} 個選項`)
      if (new Set(q.options.map((o) => o.trim().toLowerCase())).size !== q.options.length) problems.push(`${at}：選項重複`)
      if (!Number.isInteger(q.answer) || q.options[q.answer] === undefined) problems.push(`${at}：正解不在選項內`)
      if (q.options.some((o) => o.length > 200)) problems.push(`${at}：選項超過 200 個字元`)
      chinese(q.explain, `${at} 解析`)
      if (q.explain.length < 15) problems.push(`${at}：解析太短`)
    }
  }

  /** 正解不應集中在同一個位置，否則靠猜就能得分 */
  const balance = (list: Question[], where: string) => {
    if (list.length < 5) return
    const counts = new Map<number, number>()
    for (const q of list) counts.set(q.answer, (counts.get(q.answer) ?? 0) + 1)
    const most = Math.max(...counts.values())
    if (counts.size < 3 || (list.length >= 8 && most / list.length > 0.45))
      problems.push(`${where}：正解位置太集中（${[...counts].sort().map(([i, n]) => `${'ABCD'[i]} ${n} 題`).join('、')}）`)
  }

  /** 正解常常是最長的選項，是自編題最常見的破綻 */
  const longest = (list: Question[], where: string) => {
    if (list.length < 6) return
    const count = list.filter((q) => q.options.every((o, i) => i === q.answer || o.length < (q.options[q.answer] ?? '').length)).length
    if (count / list.length > (list.length >= 12 ? 0.45 : 0.6)) problems.push(`${where}：正解太常是最長的選項（${count}／${list.length} 題），請調整選項長度`)
  }

  const listening = (sets: ListeningSet[], at: string) => {
    for (const s of sets) {
      const here = `${at} 聽力 ${s.id}`
      claim(s.id, `${at} 聽力`)
      chinese(s.scriptZh, here)
      if (s.script.length === 0) problems.push(`${here}：沒有逐字稿`)
      if (s.part === 1 && !s.photo) problems.push(`${here}：Part 1 需要圖片`)
      const speakers = [...new Set(s.script.map((l) => l.speaker))]
      if (s.part === 3 && (!speakers.some((x) => x.startsWith('W')) || !speakers.some((x) => x.startsWith('M')))) problems.push(`${here}：Part 3 至少要一男一女`)
      if (s.part === 4 && speakers.length !== 1) problems.push(`${here}：Part 4 只能有一個人`)
      if (s.part >= 3 && s.script.length < 4) problems.push(`${here}：至少要 4 句`)
      const expected = s.part <= 2 ? 1 : 3
      if (s.questions.length !== expected) problems.push(`${here}：應有 ${expected} 題`)
      if (s.graphic !== undefined && !s.questions.some((q) => /graphic/i.test(q.stem ?? ''))) problems.push(`${here}：有圖表，但沒有題目提到 graphic`)
      questions(s.questions, s.part === 2 ? 3 : 4, s.part >= 3, `${at} 聽力`)
    }
    const of = (...parts: number[]) => sets.filter((s) => parts.includes(s.part)).flatMap((s) => s.questions)
    balance(of(1, 2), `${at} Part 2`)
    balance(of(3, 4), `${at} Part 3、4`)
    longest(of(3, 4), `${at} Part 3、4`)
  }

  const reading = (sets: ReadingSet[], at: string) => {
    for (const s of sets) {
      const here = `${at} 閱讀 ${s.id}`
      claim(s.id, `${at} 閱讀`)
      chinese(s.documentZh, here)
      questions(s.questions, 4, true, `${at} 閱讀`)
      if (s.part === 6) {
        const text = s.documents.map((d) => d.text).join('\n')
        if (s.questions.length !== 4) problems.push(`${here}：Part 6 應有 4 題`)
        s.questions.forEach((q, i) => {
          if (q.stem !== `[${i + 1}]` || !text.includes(`[${i + 1}]`)) problems.push(`${here}：第 ${i + 1} 格的 stem 或文章缺少 [${i + 1}]`)
        })
      } else {
        const multiple = s.documents.length > 1
        if (multiple ? s.questions.length !== 5 : s.questions.length < 2 || s.questions.length > 4)
          problems.push(`${here}：${multiple ? '多篇閱讀應有 5 題' : '單篇閱讀應有 2～4 題'}`)
      }
    }
    const all = sets.flatMap((s) => s.questions)
    balance(all, `${at} 閱讀`)
    longest(sets.filter((s) => s.part === 7).flatMap((s) => s.questions), `${at} Part 7`)
  }

  return { problems, claim, chinese, questions, balance, listening, reading }
}

function countParts(sets: { part: number }[]): Record<string, number> {
  const counts: Record<string, number> = {}
  for (const s of sets) counts[s.part] = (counts[s.part] ?? 0) + 1
  return counts
}

function compareParts(actual: Record<string, number>, expected: Record<string, number>, at: string): string[] {
  return [...new Set([...Object.keys(actual), ...Object.keys(expected)])]
    .filter((part) => (actual[part] ?? 0) !== (expected[part] ?? 0))
    .map((part) => `${at}：Part ${part} 有 ${actual[part] ?? 0} 組，應為 ${expected[part] ?? 0}`)
}

/** 檢查測驗的題數是否符合規劃 */
function compareWithPlan(test: Pick<TestContent, 'listening' | 'practice' | 'reading'>, parts: TestPlanPart[], at: string): string[] {
  const expected: Record<string, number> = {}
  let practice = 0
  let part7 = 0
  for (const part of parts) {
    for (const [key, n] of [...Object.entries(part.listening ?? {}), ...Object.entries(part.reading ?? {})]) expected[key] = (expected[key] ?? 0) + n
    practice += part.practice ?? 0
    part7 += part.part7Questions ?? 0
  }
  const problems = compareParts(countParts([...test.listening.filter((s) => s.part !== 1), ...test.reading]), expected, at)
  if (test.practice.length !== practice) problems.push(`${at}：Part 5 有 ${test.practice.length} 題，應為 ${practice}`)
  const actual7 = test.reading.filter((s) => s.part === 7).flatMap((s) => s.questions).length
  if (part7 > 0 && actual7 !== part7) problems.push(`${at}：Part 7 共 ${actual7} 題，應為 ${part7}`)
  return problems
}

export function validateTestPart(file: TestPartFile, plans: TestPlan[]): string[] {
  const check = createChecker()
  const at = `Day ${file.day}-${file.part}`
  const part = plans.find((p) => p.day === file.day)?.parts.find((p) => p.id === file.part)
  if (!part) return [`${at}：規劃裡沒有這個部分`]
  if (PLACEHOLDER.test(JSON.stringify(file))) check.problems.push(`${at}：含有待補內容`)
  check.listening(file.listening, at)
  if (part.practice) {
    check.questions(file.practice, 4, true, `${at} Part 5`)
    check.balance(file.practice, `${at} Part 5`)
  }
  check.reading(file.reading, at)
  check.problems.push(...compareWithPlan(file, [part], at))

  const prefix = `t${String(file.day).padStart(2, '0')}-`
  const numbered = (list: { id: string }[], letter: 'l' | 'p' | 'r') =>
    list.forEach((item, i) => {
      const want = `${prefix}${letter}${part.from[letter] + i}`
      if (item.id !== want) check.problems.push(`${at}：${item.id} 的編號應為 ${want}`)
    })
  numbered(file.listening, 'l')
  numbered(file.practice, 'p')
  numbered(file.reading, 'r')
  return check.problems
}

export const validateContent = (days: DayContent[]) => validateAll({ days })

/** 檢查全部教材，回傳問題清單；空陣列代表通過。 */
export function validateAll({ days, tests = [], part1 = [], basics = [], syllabus = [], testPlan = [], myWords = [], books = [], finalReview = [], confusable = [] }: AllContent): string[] {
  const check = createChecker()
  const { problems, claim, chinese } = check
  const words = new Map<string, string>()
  const patterns = new Map<string, string>()

  const checkWord = (w: Word, at: string) => {
    const here = `${at} ${w.word}`
    claim(w.id, here)
    const key = `${w.word.toLowerCase()}|${w.pos}`
    if (words.has(key)) problems.push(`${here}：和 ${words.get(key)} 的單字重複`)
    words.set(key, at)
    if (!POS.test(w.pos)) problems.push(`${here}：詞性格式錯誤「${w.pos}」`)
    if (!/^\/[^/]+\/$/.test(w.ipa)) problems.push(`${here}：音標格式錯誤`)
    if (!(w.category in CATEGORIES)) problems.push(`${here}：未知的分類 ${w.category}`)
    if (![1, 2, 3, 4, 5].includes(w.difficulty)) problems.push(`${here}：難易度應為 1～5`)
    if (HINT.test(w.zh)) problems.push(`${here}：中文只寫意思，用法提示請移到 note`)
    if (w.collocations.length === 0) problems.push(`${here}：缺少搭配詞`)
    for (const text of [w.zh, w.example.zh, w.usage, ...w.collocations.map((c) => c.zh), ...(w.note === undefined ? [] : [w.note])]) chinese(text, here)
    if (!exampleUsesWord(w.word, w.example.en)) problems.push(`${here}：例句沒有用到這個單字`)
    const pattern = sentencePattern(w.word, w.example.en)
    if (patterns.has(pattern)) problems.push(`${here}：例句和「${patterns.get(pattern)}」是同一個套版`)
    patterns.set(pattern, w.word)
  }

  for (const day of days) {
    const at = `Day ${day.day}`
    if (PLACEHOLDER.test(JSON.stringify(day))) problems.push(`${at}：含有待補內容`)
    if (dayKind(day.day) !== 'lesson') {
      problems.push(`${at}：這天不是新課程日`)
      continue
    }
    if (day.words.length < 20 || day.words.length > 30) problems.push(`${at}：新單字有 ${day.words.length} 個，應為 20～30 個`)

    const plan = syllabus.find((s) => s.day === day.day)
    if (plan?.words) {
      const have = new Map(day.words.map((w) => [w.id, w]))
      for (const want of plan.words) {
        const word = have.get(want.id)
        if (!word) {
          problems.push(`${at}：缺少課綱單字 ${want.word}（${want.id}）`)
          continue
        }
        if (word.word !== want.word || word.pos !== want.pos) problems.push(`${at} ${want.word}：單字或詞性和課綱不同，應為 ${want.word} ${want.pos}`)
        if (want.phrase) {
          const phrase = simplify(want.phrase)
          if (![word.example.en, ...word.collocations.map((c) => c.en)].some((text) => simplify(text).includes(phrase)))
            problems.push(`${at} ${want.word}：沒有用到使用者清單的「${want.phrase}」`)
        }
      }
      const wanted = new Set(plan.words.map((w) => w.id))
      for (const w of day.words) if (!wanted.has(w.id)) problems.push(`${at}：${w.word}（${w.id}）不在課綱內`)
      problems.push(...compareParts(countParts(day.listening), plan.listening ?? {}, `${at} 聽力`))
      problems.push(...compareParts(countParts(day.reading), plan.reading ?? {}, `${at} 閱讀`))
      if (day.practice.length !== plan.practice) problems.push(`${at}：Part 5 有 ${day.practice.length} 題，應為 ${plan.practice}`)
      if (day.grammar.questions.length !== 4) problems.push(`${at}：文法應有 4 題`)
    }

    const meanings = day.words.map((w) => w.zh)
    for (const zh of new Set(meanings)) if (meanings.filter((m) => m === zh).length > 1) problems.push(`${at}：有兩個單字的中文都是「${zh}」`)

    for (const w of day.words) checkWord(w, at)

    if (day.grammar.points.length === 0) problems.push(`${at}：沒有文法教學`)
    for (const p of day.grammar.points) {
      chinese(p.body, `${at} 文法 ${p.heading}`)
      if (p.examples.length === 0) problems.push(`${at} 文法 ${p.heading}：缺少例句`)
    }
    check.questions(day.grammar.questions, 4, true, `${at} 文法`)
    check.questions(day.practice, 4, true, `${at} 題型練習`)
    check.balance(day.practice, `${at} 題型練習`)
    if (day.listening.length === 0) problems.push(`${at}：沒有聽力練習`)
    check.listening(day.listening, at)
    if (day.reading.length === 0) problems.push(`${at}：沒有閱讀練習`)
    check.reading(day.reading, at)
  }

  for (const test of tests) {
    const at = `Day ${test.day}`
    const plan = testPlan.find((p) => p.day === test.day)
    if (!plan) {
      problems.push(`${at}：測驗規劃裡沒有這一天`)
      continue
    }
    if (PLACEHOLDER.test(JSON.stringify(test))) problems.push(`${at}：含有待補內容`)
    chinese(test.goal, at)
    check.listening(test.listening, at)
    check.questions(test.practice, 4, true, `${at} Part 5`)
    check.balance(test.practice, `${at} Part 5`)
    check.reading(test.reading, at)
    problems.push(...compareWithPlan(test, plan.parts, at))
  }

  for (const item of part1) check.listening([item], `Day ${item.day}`)

  if (PLACEHOLDER.test(JSON.stringify(basics))) problems.push('短句聽力：含有待補內容')
  const asked = new Map<string, string>()
  for (const day of new Set(basics.map((item) => item.day))) {
    const at = `Day ${day} 短句聽力`
    if (dayKind(day) !== 'lesson') problems.push(`${at}：這天不是新課程日`)
    const own = basics.filter((item) => item.day === day)
    if (own.some((item) => item.part !== 2 || !item.id.startsWith(`d${String(day).padStart(2, '0')}-b`))) problems.push(`${at}：應為 Part 2，編號以 b 開頭`)
    check.listening(own, at)
    for (const { id, script } of own) {
      const text = simplify(script[0]?.text ?? '')
      if (asked.has(text)) problems.push(`${at} ${id}：和 ${asked.get(text)} 的問句相同`)
      asked.set(text, id)
    }
  }

  for (const review of finalReview) {
    const at = `Day ${review.day}`
    if (dayKind(review.day) !== 'final-review') problems.push(`${at}：這天不是考前複習日`)
    if (review.sections.length === 0) problems.push(`${at}：沒有考前重點`)
    for (const section of review.sections) for (const point of section.points) chinese(point, `${at} ${section.heading}`)
  }

  for (const book of books) {
    if (PLACEHOLDER.test(JSON.stringify(book))) problems.push(`${book.title}：含有待補內容`)
    for (const w of book.words) checkWord(w, book.title)
  }

  const known = new Set([...days.flatMap((d) => d.words), ...books.flatMap((b) => b.words), ...syllabus.flatMap((d) => d.words ?? [])].map((w) => w.id))
  for (const group of myWords) for (const id of group.wordIds) if (!known.has(id)) problems.push(`使用者清單「${group.title}」：找不到單字 ${id}`)
  for (const book of books) {
    for (const section of book.sections) {
      const at = `${book.title}「${section.title}」`
      for (const id of section.wordIds) if (!known.has(id)) problems.push(`${at}：找不到單字 ${id}`)
      if (new Set(section.wordIds).size !== section.wordIds.length) problems.push(`${at}：有重複的單字`)
    }
    const listed = new Set(book.sections.flatMap((s) => s.wordIds))
    for (const w of book.words) if (!listed.has(w.id)) problems.push(`${book.title}：${w.word} 沒有排進任何一課`)
  }
  for (const group of confusable) for (const id of group) if (!known.has(id)) problems.push(`近義字分組：找不到單字 ${id}`)
  return problems
}
