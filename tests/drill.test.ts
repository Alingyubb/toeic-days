import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { loadCourse } from '../src/content/catalog'
import type { StudyView } from '../src/data/store'
import { quizName } from '../src/pages/Stats'
import { addSeen, ALL_TYPES, buildDrill, drillCounts, drillKey, forgetSeen, parseDrillKey, reachedDay, readSeen, readSetup, saveSetup, type Drill, type DrillType } from '../src/quiz/drill'
import { findItems, groupItems, type QuizContext } from '../src/quiz/items'
import { toAnswer, toSubmission } from '../src/quiz/submission'

const view: StudyView = {
  progress: new Map(), favorites: new Set(), custom: [], tasks: new Map(), completedDays: new Set(), mistakes: [],
  badges: new Map(), profile: { display_name: '測試', daily_minutes: 90 }, goals: [],
}
let context: QuizContext
beforeAll(async () => {
  const course = await loadCourse()
  context = { days: course.days, tests: course.tests, words: [...course.days, ...course.books].flatMap((s) => s.words), view, today: '2026-12-20' }
})
const build = async (types: DrillType[], to: number, seen: string[] = []) => (await buildDrill(drillKey(types, to), context, new Set(seen)))!
/** 一路刷到沒有題目 */
const drain = (drill: Drill) => {
  const items = [...drill.first]
  for (let more = drill.take(1); more.length > 0; more = drill.take(1)) items.push(...more)
  return items
}

describe('刷題代號', () => {
  it('可以來回轉換，選滿所有題型也符合資料庫長度', () => {
    const key = drillKey(['p2', 'vocab'], 20)
    expect(key).toBe('drill:20:vocab.p2')
    expect(parseDrillKey(key)).toEqual({ types: ['vocab', 'p2'], to: 20 })
    expect(drillKey(ALL_TYPES, 60).length).toBeLessThanOrEqual(80)
    expect(parseDrillKey(drillKey(ALL_TYPES, 60))!.types).toEqual(ALL_TYPES)
  })
  it.each(['drill:0:vocab', 'drill:61:vocab', 'drill:10:', 'drill:10:p9', 'drill:10:toString', 'drill:10:vocab..p1', 'mistakes'])('拒絕無效的代號「%s」', async (key) => {
    expect(parseDrillKey(key)).toBeNull()
    expect(await buildDrill(key, context, new Set())).toBeNull()
  })
  it('測驗紀錄顯示看得懂的名稱', () => {
    expect(quizName('drill:20:p2')).toBe('刷題　Part 2 應答問題')
    expect(quizName('drill:20:vocab.p2')).toBe('刷題　綜合')
  })
})

describe('刷題出題', () => {
  it('每種題型的題數和實際出的題目一致，而且不重複', async () => {
    const counts = drillCounts(context.days, 10)
    for (const type of ALL_TYPES) {
      const drill = await build([type], 10)
      const items = drain(drill)
      expect(items.length, type).toBe(counts[type])
      expect(drill.unseen, type).toBe(counts[type])
      expect(new Set(items.map((i) => i.id)).size, type).toBe(items.length)
      for (const item of items) if (item.input === 'choice') expect(item.options, item.id).toContain(item.answer)
    }
  })
  it('全部 60 天每種題型都有題目', () => {
    for (const [type, count] of Object.entries(drillCounts(context.days, 60))) expect(count, type).toBeGreaterThan(0)
  })
  it('各題型輪流出現，同一篇文章的題目不拆開', async () => {
    const drill = await build(['vocab', 'grammar', 'p2', 'p7'], 20)
    const groups = groupItems([...drill.first, ...drill.take(35)])
    expect(groups).toHaveLength(40)
    const tally = (test: (g: (typeof groups)[number]) => boolean) => groups.filter(test).length
    expect(tally((g) => g[0]!.part === 2)).toBe(10)
    expect(tally((g) => g[0]!.skill === 'grammar')).toBe(10)
    const reading = groups.filter((g) => g[0]!.part === 7)
    expect(reading).toHaveLength(10)
    expect(reading.every((g) => g.length >= 2)).toBe(true)
  })
  it('刷過的不再出現；全部刷完後重新開始', async () => {
    const ids = drain(await build(['grammar'], 3)).map((i) => i.id)
    const rest = await build(['grammar'], 3, ids.slice(0, 5))
    expect(drain(rest).map((i) => i.id).sort()).toEqual(ids.slice().sort().filter((id) => !ids.slice(0, 5).includes(id)))
    expect(rest.restarted).toEqual([])
    const again = await build(['grammar'], 3, [...ids, 'd20-g1'])
    expect(drain(again)).toHaveLength(ids.length)
    expect([...again.restarted].sort()).toEqual([...ids].sort())
  })
  it('不出測驗和模考的題目，所有題目都能從紀錄找回來', async () => {
    const items = drain(await build(ALL_TYPES, 4))
    expect(items.some((i) => /^t\d/.test(i.id))).toBe(false)
    expect((await findItems(items.map((i) => i.id), context)).size).toBe(items.length)
  })
  it('範圍內沒有這種題型時，沒有題目', async () => {
    const type = ALL_TYPES.find((t) => drillCounts(context.days, 1)[t] === 0)!
    expect((await build([type], 1)).first).toEqual([])
  })
  it('只有學過的單字會寫入複習紀錄', async () => {
    const [known, unknown] = context.days[0]!.words
    const progress = new Map([[known!.id, {
      word_id: known!.id, level: 2, last_rating: 3 as const, correct_count: 1, wrong_count: 0, first_learned_on: '2026-12-18', last_reviewed_on: '2026-12-18', due_on: '2026-12-21',
    }]])
    const drill = (await buildDrill('drill:1:vocab.cloze', { ...context, view: { ...view, progress } }, new Set()))!
    const items = drain(drill)
    const change = toSubmission(drill.key, items, items.map((i) => toAnswer(i, i.answer, '2026-12-20T00:00:00.000Z')), 60)
    if (change.kind !== 'quiz') throw new Error('應為測驗紀錄')
    expect(change.answers).toHaveLength(items.length)
    expect(items.some((i) => i.word?.id === unknown!.id)).toBe(true)
    expect(new Set(change.reviews.map((r) => r.word_id))).toEqual(new Set([known!.id]))
    expect(change.reviews).toHaveLength(3)
  })
})

describe('這台裝置的刷題設定', () => {
  afterEach(() => vi.unstubAllGlobals())
  const stub = () => {
    const saved = new Map<string, string>()
    vi.stubGlobal('localStorage', { getItem: (k: string) => saved.get(k) ?? null, setItem: (k: string, v: string) => saved.set(k, v) })
    return saved
  }
  it('兩個人分開記錄，內容壞掉時回到預設值', () => {
    const saved = stub()
    saveSetup('a', { types: ['p5'], to: 20 })
    addSeen('a', 'd01-g1')
    addSeen('a', 'd01-g2')
    forgetSeen('a', ['d01-g1'])
    expect(readSetup('a')).toEqual({ types: ['p5'], to: 20 })
    expect([...readSeen('a')]).toEqual(['d01-g2'])
    expect([readSetup('b').to, readSeen('b').size]).toEqual([null, 0])
    expect(readSetup('b').types.length).toBeGreaterThan(0)
    saved.set('drill-setup:a', '{"types":"x","to":999}')
    saved.set('drill-seen:a', '{壞掉')
    expect(readSetup('a')).toEqual(readSetup('b'))
    expect(readSeen('a').size).toBe(0)
  })
  it('目前進度取目前的 Day 和已完成的最後一天', () => {
    expect(reachedDay(new Set())).toBe(1)
    expect(reachedDay(new Set([1, 2, 9]))).toBe(9)
    expect(reachedDay(new Set(Array.from({ length: 60 }, (_, i) => i + 1)))).toBe(60)
  })
})
