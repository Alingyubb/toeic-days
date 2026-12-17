import type { AddressInfo } from 'node:net'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createMockServer } from '../scripts/mock-supabase'
import { createStudyApi } from '../src/data/api'
import { exportBackup, parseBackup, restoreBackup } from '../src/data/backup'
import type { Change } from '../src/data/outbox'
import { loadStats } from '../src/data/StatsProvider'
import { effortPoints, goalProgress, mockScores, totals } from '../src/lib/activity'
import { taipeiDate } from '../src/lib/srs'
import { BADGES, earnedBadges } from '../src/study/badges'
import { A, B } from './db'

/** 用真正的 supabase-js 連到模擬後端，確認前端送出的請求和資料庫權限相容 */
const closers: (() => void)[] = []
async function connect() {
  const server = await createMockServer()
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  closers.push(() => server.close())
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  const signIn = async (email: string) => {
    const client = createClient(url, 'local', { auth: { persistSession: false, autoRefreshToken: false, storageKey: email } })
    const { error } = await client.auth.signInWithPassword({ email, password: 'local-test-only' })
    if (error) throw error
    return client
  }
  return { a: await signIn('a@example.test'), b: await signIn('b@example.test') }
}

let a: SupabaseClient, b: SupabaseClient
beforeEach(async () => ({ a, b } = await connect()))
afterEach(() => closers.splice(0).forEach((close) => close()))

const id = () => crypto.randomUUID()
const now = () => new Date().toISOString()
const answer = (question_id: string, is_correct: boolean, skill: 'listening' | 'reading' | 'vocabulary', part: number | null) =>
  ({ question_id, skill, part, choice: 'x', is_correct, occurred_at: now() })
const quiz = (quiz_key: string, answers: ReturnType<typeof answer>[], reviews: string[] = []): Change => ({
  kind: 'quiz',
  attempt: { id: id(), quiz_key, seconds: 60, occurred_at: now() },
  answers,
  reviews: reviews.map((word_id) => ({ id: id(), word_id, rating: 1, occurred_at: now() })),
})

it('換帳號後舊佇列不會寫進新帳號', async () => {
  const old = createStudyApi(b, A)
  expect(await old.send([reviewChange()])).toBe('retry')
  expect(await createStudyApi(b, B).progress()).toEqual([])
  function reviewChange(): Change {
    return { kind: 'review', row: { id: id(), word_id: 'cross-account', rating: 3, source: 'card', occurred_at: now() } }
  }
})

const changes = (): Change[] => [
  { kind: 'review', row: { id: id(), word_id: 'w-work-v', rating: 3, source: 'card', occurred_at: now() } },
  { kind: 'favorite', word_id: 'w-work-v', on: true },
  { kind: 'custom', row: { id: id(), word: 'memo', meaning_zh: '備忘錄', pos: 'n.', ipa: null, example_en: null, example_zh: null, collocations: ['write a memo'], category: null, difficulty: 2, updated_at: now(), deleted_at: null } },
  { kind: 'session', row: { id: id(), activity: 'vocab', seconds: 1800, occurred_at: now() } },
  quiz('day-42-mock-listening', [answer('t42-l1-q1', true, 'listening', 2), answer('t42-l2-q1', false, 'listening', 2)]),
  quiz('day-42-mock-reading', [answer('t42-p1', true, 'reading', 5)], ['w-job-n']),
  { kind: 'task', row: { day: 1, task: 'vocab', occurred_at: now() } },
  { kind: 'day', row: { day: 1, occurred_at: now() } },
  { kind: 'badge', row: { badge: 'days-1', earned_at: now() } },
  { kind: 'profile', patch: { display_name: '小明', daily_minutes: 60 } },
]

async function snapshot(client: SupabaseClient, userId: string) {
  const api = createStudyApi(client, userId)
  const [progress, favorites, custom, tasks, days, mistakes, badges] = await Promise.all([
    api.progress(), api.favorites(), api.custom(), api.tasks(), api.completedDays(), api.mistakes(), api.badges()])
  return { progress, favorites, custom, tasks, days, mistakes, badges }
}

describe('API 與資料庫', () => {
  it('每一種變更都能上傳，重送不會重複', async () => {
    const api = createStudyApi(a, A)
    const list = changes()
    for (let round = 0; round < 2; round++) for (const change of list) expect(await api.send([change]), change.kind).toBe('ok')
    const view = await snapshot(a, A)
    expect(view.progress.map((p) => [p.word_id, p.level])).toEqual([['w-job-n', 1], ['w-work-v', 1]])
    expect(view.favorites).toEqual(['w-work-v'])
    expect(view.custom[0]).toMatchObject({ word: 'memo', collocations: ['write a memo'] })
    expect(view.tasks).toEqual([{ day: 1, task: 'vocab' }])
    expect(view.days).toEqual([1])
    expect(view.mistakes).toMatchObject([{ question_id: 't42-l2-q1', wrong_count: 1, resolved: false }])
    expect(view.badges.map((x) => x.badge)).toEqual(['days-1'])
    expect(await api.profile()).toEqual({ display_name: '小明', daily_minutes: 60, share_scores: true })
    expect(await snapshot(b, B)).toEqual({ progress: [], favorites: [], custom: [], tasks: [], days: [], mistakes: [], badges: [] })
  })

  it('登入憑證失效時稍後重試，格式錯誤時不再重試', async () => {
    const api = createStudyApi(a, A)
    expect(await api.send([{ kind: 'task', row: { day: 99, task: 'vocab', occurred_at: now() } }])).toBe('rejected')
    const unreachable = createClient('http://127.0.0.1:9', 'local', { auth: { persistSession: false } })
    expect(await createStudyApi(unreachable, A).send([{ kind: 'favorite', word_id: 'x', on: true }])).toBe('retry')
  })

  it('共同目標兩人都看得到，只有建立者能修改和刪除', async () => {
    const [mine, theirs] = [createStudyApi(a, A), createStudyApi(b, B)]
    const row = { id: id(), title: '一起學 10 分鐘', metric: 'minutes' as const, target: 10, starts_on: taipeiDate(), ends_on: taipeiDate() }
    expect(await mine.send([{ kind: 'goal', row }])).toBe('ok')
    expect(await theirs.goals()).toEqual([{ ...row, created_by: A }])
    await theirs.send([{ kind: 'goal', row: { ...row, target: 1 } }])
    await theirs.send([{ kind: 'goal-delete', id: row.id }])
    expect((await mine.goals())[0]).toMatchObject({ target: 10 })
    expect(await mine.send([{ kind: 'goal', row: { ...row, target: 20 } }])).toBe('ok')
    expect((await theirs.goals())[0]).toMatchObject({ target: 20 })
    expect(await mine.send([{ kind: 'goal-delete', id: row.id }])).toBe('ok')
    expect(await theirs.goals()).toEqual([])
  })
})

describe('統計', () => {
  it('彙總、模考估算、徽章和共同目標都依實際紀錄計算', async () => {
    const api = createStudyApi(a, A)
    for (const change of changes()) await api.send([change])
    await createStudyApi(b, B).send([{ kind: 'task', row: { day: 1, task: 'vocab', occurred_at: now() } }])

    const stats = await loadStats(a, A)
    expect(stats.outdated).toBe(false)
    expect(stats.me).toMatchObject({ display_name: '小明', completed_days: 1, streak: 1, learned_words: 2, study_minutes: 30 })
    expect(stats.partner).toMatchObject({ display_name: '乙', completed_days: 0, streak: 1, accuracy: null })
    const mine = stats.daily.filter((d) => d.user_id === A)
    expect(mine).toMatchObject([{ day: taipeiDate(), minutes: 30, words_reviewed: 2, words_learned: 2, tasks: 1, days_completed: 1, checked_in: true }])
    expect(effortPoints(totals(mine))).toBe(30 + 1 + 5 + 10)
    expect(stats.attempts).toHaveLength(2)
    expect(mockScores(stats.attempts)).toMatchObject([{ day: 42 }])

    const goal = { id: id(), title: '', target: 1, starts_on: taipeiDate(), ends_on: taipeiDate() }
    expect((['minutes', 'words', 'days', 'checkins'] as const).map((metric) => goalProgress({ ...goal, metric }, stats.daily))).toEqual([30, 2, 1, 1])

    const progress = new Map((await api.progress()).map((p) => [p.word_id, p]))
    const view = { progress, completedDays: new Set([1]), mistakes: [], favorites: new Set(), goals: [] } as unknown as Parameters<typeof earnedBadges>[0]
    expect(earnedBadges(view, stats).sort()).toEqual(['days-1', 'first-mock', 'together-1'])
  })

  it('徽章代號不重複，而且符合資料庫格式', () => {
    expect(new Set(BADGES.map((x) => x.id)).size).toBe(BADGES.length)
    for (const { id, mark } of BADGES) {
      expect(id).toMatch(/^[a-z][a-z0-9-]{1,30}$/)
      expect(mark.length).toBeLessThanOrEqual(4)
    }
  })
})

describe('備份與還原', () => {
  it('還原到全新的資料庫後，進度完全相同；重複還原不會重複計算', async () => {
    const api = createStudyApi(a, A)
    for (const change of changes()) await api.send([change])
    const before = await snapshot(a, A)
    const file = JSON.stringify(await exportBackup(a))
    expect(file).not.toContain(A)

    const fresh = await connect()
    for (let i = 0; i < 2; i++) await restoreBackup(fresh.a, parseBackup(file))
    expect(await snapshot(fresh.a, A)).toEqual(before)
  })
  it('拒絕不是本網站匯出的檔案', () => {
    for (const text of ['不是 JSON', '{}', 'null', '{"app":"other","version":1,"tables":{}}']) expect(() => parseBackup(text)).toThrow('備份檔')
  })
})
