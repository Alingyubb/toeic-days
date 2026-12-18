import { beforeAll, describe, expect, it } from 'vitest'
import { loadCourse, type StudyWord } from '../src/content/catalog'
import type { StudyView } from '../src/data/store'
import { dayKind } from '../src/lib/curriculum'
import { buildQuiz, findItems, groupItems, isConfusable, openMistakes, partCount, sentenceItem, wordItem, type Quiz, type QuizContext } from '../src/quiz/items'
import { isCorrect, toAnswer, toSubmission } from '../src/quiz/submission'
import { pendingCompletion, dayProgress, LAST_BASICS_DAY, remainingTasks, tasksFor } from '../src/study/tasks'

const emptyView: StudyView = {
  progress: new Map(), favorites: new Set(), custom: [], tasks: new Map(), completedDays: new Set(), mistakes: [],
  badges: new Map(), profile: { display_name: '測試', daily_minutes: 90 }, goals: [],
}
let context: QuizContext
let words: StudyWord[]
beforeAll(async () => {
  const course = await loadCourse()
  words = [...course.days, ...course.books].flatMap((source) => source.words)
  context = { days: course.days, tests: course.tests, words, view: emptyView, today: '2026-12-20' }
})
const build = async (key: string, view = emptyView) => (await buildQuiz(key, { ...context, view }))!

function expectValid(quiz: Quiz, label: string) {
  expect(quiz.items.length, label).toBeGreaterThan(0)
  expect(new Set(quiz.items.map((i) => i.id)).size, label).toBe(quiz.items.length)
  for (const item of quiz.items) {
    expect(item.id.length, item.id).toBeLessThanOrEqual(80)
    if (item.input === 'choice') {
      expect(item.options.filter((o) => o === item.answer), item.id).toHaveLength(1)
      expect(new Set(item.options).size, item.id).toBe(item.options.length)
    }
  }
  expect(quiz.key.length).toBeLessThanOrEqual(80)
}

describe('單字出題', () => {
  it.each(['en-zh', 'zh-en', 'listen', 'spell'] as const)('%s：每個單字都能出題，而且只有一個正解', (mode) => {
    for (const word of words) {
      const item = wordItem(word, mode, words)
      if (mode === 'spell') expect(item.answer).toBe(word.word)
      else {
        expect(new Set(item.options).size, word.word).toBe(4)
        expect(item.options.filter((o) => o === item.answer), word.word).toHaveLength(1)
      }
    }
  })
  it('每個單字都能出例句聽力，四個翻譯只有一個正解', () => {
    for (const word of words) {
      const item = sentenceItem(word, 'sentence', words)!
      expect(new Set(item.options).size, word.word).toBe(4)
      expect(item.options, word.word).toContain(item.answer)
      expect(item.sentence).toBe(word.example!.en)
    }
  })
  it('例句填空挖空後能還原例句，選項意思不重複，且優先用相同詞性', () => {
    const made = words.flatMap((word) => sentenceItem(word, 'cloze', words) ?? [])
    expect(made.length).toBeGreaterThan(words.length * 0.85)
    for (const item of made) {
      expect(item.prompt.replace('______', item.answer).toLowerCase(), item.id).toBe(item.sentence!.toLowerCase())
      expect(new Set(item.options).size, item.id).toBe(4)
      const others = item.options.filter((o) => o !== item.answer).map((o) => words.filter((w) => w.word === o))
      for (const found of others) expect(found.some((w) => !isConfusable(item.word!, w)), item.id).toBe(true)
      if (item.word!.pos === 'n.') for (const found of others) expect(found.some((w) => w.pos === 'n.'), item.id).toBe(true)
    }
  })
  it('沒有例句的自建單字不出例句題', () => {
    const word = { ...words[0]!, id: 'custom:x', example: null }
    expect([sentenceItem(word, 'sentence', words), sentenceItem(word, 'cloze', words)]).toEqual([null, null])
  })
  it('意思相近的字不會互為選項', () => {
    const make = (id: string, zh: string, avoid?: string[]) => ({ id, word: id, zh, avoid }) as StudyWord
    expect(isConfusable(make('effect', '效果、影響'), make('affect', '影響到'))).toBe(true)
    expect(isConfusable(make('buy', '買'), make('purchase', '購買'))).toBe(true)
    expect(isConfusable(make('therefore', '因此', ['consequently']), make('consequently', '所以'))).toBe(true)
    expect(isConfusable(make('desk', '書桌'), make('phone', '電話'))).toBe(false)
  })
})

describe('每日測驗與模考', () => {
  it('每天的每一種練習都可以出題', async () => {
    for (const { day, counts } of context.days)
      for (const task of ['grammar', 'listening', 'reading', 'practice', 'quiz'] as const) {
        const quiz = await build(`day-${day}-${task}`)
        expectValid(quiz, `day-${day}-${task}`)
        expect(quiz.task).toEqual({ day, task })
        if (task === 'practice') expect(quiz.items).toHaveLength(counts.practice)
      }
  })
  it('每天都有例句練習，前 20 天另有短句聽力', async () => {
    for (const { day, counts } of context.days) {
      for (const task of ['sentences', 'cloze'] as const) {
        const quiz = await build(`day-${day}-${task}`)
        expectValid(quiz, quiz.key)
        expect(quiz.items.length, quiz.key).toBeGreaterThanOrEqual(14)
        expect(quiz.task).toEqual({ day, task })
      }
      const basics = await build(`day-${day}-basics`)
      expect(basics.items).toHaveLength(day <= LAST_BASICS_DAY ? 8 : 0)
      expect(counts.basics ?? 0).toBe(basics.items.length)
      expect(tasksFor(day).some((t) => t.id === 'basics')).toBe(basics.items.length > 0)
      expect(tasksFor(day).filter((t) => ['basics', 'sentences', 'cloze'].includes(t.id)).some((t) => t.required)).toBe(false)
    }
    expect(partCount(context.days[0]!, 2)).toBe(context.days[0]!.counts.parts[2]! + 8)
  })
  it('每份測驗都可以出題，模考有時間限制', async () => {
    for (const { day, counts } of context.tests) {
      const total = counts.practice + Object.values(counts.parts).reduce((a, b) => a + b, 0)
      if (dayKind(day) === 'checkpoint') {
        expectValid(await build(`day-${day}-words`), `day-${day}-words`)
        const quiz = await build(`day-${day}-test`)
        expectValid(quiz, `day-${day}-test`)
        expect(quiz.items).toHaveLength(total)
        expect(quiz.exam).toEqual({ seconds: null })
      } else {
        const [listening, reading] = [await build(`day-${day}-mock-listening`), await build(`day-${day}-mock-reading`)]
        for (const quiz of [listening, reading]) expectValid(quiz, quiz.key)
        expect(listening.items.length + reading.items.length).toBe(total)
        expect(listening.items.every((i) => i.skill === 'listening')).toBe(true)
        expect(listening.exam!.seconds).toBeGreaterThan(0)
      }
    }
  })
  it('考前複習沒有不熟的字時，改考其他學過的字', async () => {
    const progress = new Map(words.slice(0, 30).map((w) => [w.id, {
      word_id: w.id, level: 4, last_rating: 4, correct_count: 3, wrong_count: 0, first_learned_on: '2026-12-01', last_reviewed_on: '2026-12-01', due_on: '2027-01-01',
    }]))
    expect((await build('day-59-words', { ...emptyView, progress })).items).toHaveLength(20)
  })
  it('同一篇文章的題目會排在同一組', async () => {
    for (const group of groupItems((await build('day-1-reading')).items)) expect(new Set(group.map((i) => i.stimulus?.id)).size).toBe(1)
  })
  it.each(['', 'day-99-quiz', 'day-1-test', 'day-1-mock-listening', 'vocab:en-zh:unknown:10', 'part:9', 'constructor', 'day-0-words'])('拒絕無效的測驗代號「%s」', async (key) => {
    const quiz = await buildQuiz(key, context)
    expect(quiz === null || quiz.items.length === 0).toBe(true)
  })
})

describe('作答紀錄', () => {
  it('單字題同時更新複習進度，其他題目不會', async () => {
    const quiz = await build('day-1-quiz')
    const now = '2026-12-20T00:00:00.000Z'
    const answers = quiz.items.map((item, i) => toAnswer(item, i === 0 ? item.answer : undefined, now))
    const change = toSubmission(quiz.key, quiz.items, answers, 61.4)
    if (change.kind !== 'quiz') throw new Error('應為測驗紀錄')
    expect(change.attempt.seconds).toBe(61)
    expect(change.answers.filter((a) => a.is_correct)).toHaveLength(1)
    expect(change.reviews).toHaveLength(quiz.items.filter((i) => i.word).length)
    expect(change.reviews.map((r) => r.rating).sort()).toEqual([...Array(change.reviews.length - 1).fill(1), 3])
  })
  it('例句練習留下作答紀錄，但不影響複習排程', async () => {
    for (const task of ['sentences', 'cloze']) {
      const quiz = await build(`day-1-${task}`)
      const change = toSubmission(quiz.key, quiz.items, quiz.items.map((item) => toAnswer(item, item.answer, '2026-12-20T00:00:00.000Z')), 60)
      if (change.kind !== 'quiz') throw new Error('應為測驗紀錄')
      expect(change.answers.every((a) => a.is_correct)).toBe(true)
      expect(change.reviews).toEqual([])
    }
  })
  it('拼字題忽略大小寫；沒作答算錯', () => {
    const item = wordItem(words.find((w) => w.word === 'email')!, 'spell', words)
    expect([isCorrect(item, ' Email '), isCorrect(item, 'emial'), isCorrect(item, undefined)]).toEqual([true, false, false])
  })
})

describe('錯題本', () => {
  const wrong = (question_id: string, last_wrong_at: string, resolved = false) => ({ question_id, wrong_count: 1, last_wrong_at, resolved })
  it('列出未訂正的題目，最近的在前；找不到的題目會略過', async () => {
    const mistakes = [
      wrong('d01-g1', '2026-12-18T00:00:00Z'),
      wrong('word:w-name-n:spell', '2026-12-19T00:00:00Z'),
      wrong('d01-g2', '2026-12-20T00:00:00Z', true),
      wrong('word:custom:deleted:en-zh', '2026-12-20T00:00:00Z'),
      wrong('d99-g1', '2026-12-20T00:00:00Z'),
    ]
    const view = { ...emptyView, mistakes }
    expect((await openMistakes({ ...context, view })).map((m) => m.item.id)).toEqual(['word:w-name-n:spell', 'd01-g1'])
    expect((await build('mistakes', view)).items).toHaveLength(2)
    expect((await build('day-7-mistakes', view)).task).toEqual({ day: 7, task: 'mistakes' })
  })
  it('訂正還沒學過的單字時，不寫入複習紀錄', async () => {
    const known = { word_id: 'w-name-n', level: 1, last_rating: 1, correct_count: 0, wrong_count: 1, first_learned_on: '2026-12-18', last_reviewed_on: '2026-12-18', due_on: '2026-12-19' } as const
    const mistakes = [wrong('word:w-name-n:en-zh', '2026-12-19T00:00:00Z'), wrong('word:w-person-n:en-zh', '2026-12-19T00:00:00Z')]
    const quiz = await build('mistakes', { ...emptyView, mistakes, progress: new Map([['w-name-n', known]]) })
    const change = toSubmission(quiz.key, quiz.items, quiz.items.map((i) => toAnswer(i, i.answer, '2026-12-20T00:00:00.000Z')), 60)
    if (change.kind !== 'quiz') throw new Error('應為測驗紀錄')
    expect(change.answers).toHaveLength(2)
    expect(change.reviews.map((r) => r.word_id)).toEqual(['w-name-n'])
  })
  it('所有教材題目都能用 ID 找回來', async () => {
    const ids: string[] = []
    for (const { day } of context.days) for (const task of ['grammar', 'listening', 'reading', 'practice', 'basics', 'sentences', 'cloze']) ids.push(...(await build(`day-${day}-${task}`)).items.map((i) => i.id))
    expect((await findItems(ids, context)).size).toBe(ids.length)
  })
})

describe('每日任務', () => {
  const busy = { due: 3, mistakes: 2 }
  it('只計算必做任務', () => {
    const tasks = (done: string[]) => ({ ...emptyView, tasks: new Map([[1, new Set(done)]]) })
    expect(dayProgress(1, emptyView)).toBe(0)
    expect(dayProgress(1, tasks(['vocab', 'grammar', 'practice']))).toBeCloseTo(2 / 6)
    expect(dayProgress(1, { ...emptyView, completedDays: new Set([1]) })).toBe(1)
  })
  it('沒有到期單字或錯題時，對應任務不列入剩餘', () => {
    expect(remainingTasks(7, emptyView, busy).map((t) => t.id)).toEqual(['review', 'words', 'test', 'mistakes'])
    expect(remainingTasks(7, emptyView, { due: 0, mistakes: 0 }).map((t) => t.id)).toEqual(['words', 'test'])
  })
  it('60 天每一天都有必做任務，任務代號符合資料庫格式', () => {
    for (let day = 1; day <= 60; day++) {
      const tasks = tasksFor(day)
      expect(tasks.some((t) => t.required)).toBe(true)
      for (const t of tasks) expect(t.id).toMatch(/^[a-z][a-z0-9-]{1,30}$/)
    }
  })
})

it('測驗日先等交卷與訂正，再補記跨裝置完成日', () => {
  const done = new Set(['review', 'words'])
  const view = { ...emptyView, tasks: new Map([[7, done]]) }
  expect(pendingCompletion(7, view)).toBeNull()
  done.add('test')
  const mistakes = [{ question_id: 't07-p1', last_wrong_at: new Date().toISOString(), resolved: false, wrong_count: 1 }]
  expect(pendingCompletion(7, { ...view, mistakes })).toBeNull()
  expect(pendingCompletion(7, view)).toBe('mistakes')
  done.add('mistakes')
  expect(pendingCompletion(7, view)).toBe('day')
  expect(pendingCompletion(7, { ...view, completedDays: new Set([7]) })).toBeNull()
})
