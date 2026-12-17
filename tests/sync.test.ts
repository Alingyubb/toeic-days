import { beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { Change, CustomRow, Profile, SendResult } from '../src/data/outbox'
import { StudyStore, type Goal, type Mistake, type StudyApi } from '../src/data/store'
import { applyReview, type Rating, type WordProgress } from '../src/lib/srs'
import { A, createDb } from './db'

const COLUMNS = `word_id, level, last_rating, correct_count, wrong_count,
  first_learned_on::text, last_reviewed_on::text, due_on::text`

let as: Awaited<ReturnType<typeof createDb>>['as']
beforeAll(async () => {
  ;({ as } = await createDb())
})

class MemoryStorage implements Storage {
  private map = new Map<string, string>()
  get length() { return this.map.size }
  key(i: number) { return [...this.map.keys()][i] ?? null }
  getItem(key: string) { return this.map.get(key) ?? null }
  setItem(key: string, value: string) { this.map.set(key, value) }
  removeItem(key: string) { this.map.delete(key) }
  clear() { this.map.clear() }
}

const id = () => crypto.randomUUID()
const review = (word_id: string, rating: Rating, occurred_at = new Date().toISOString()): Change => ({
  kind: 'review',
  row: { id: id(), word_id, rating, source: 'card', occurred_at },
})

/** 直接接到真正的資料庫結構，並可模擬斷線 */
function createApi() {
  const net = { online: true, loseReply: false, failReads: false }
  const read = async <T>(run: () => Promise<T>) => {
    if (!net.online || net.failReads) throw new Error('offline')
    return run()
  }
  const api: StudyApi = {
    async send(changes): Promise<SendResult> {
      if (!net.online) return 'retry'
      try {
        for (const change of changes) {
          if (change.kind === 'review')
            await as(A, `insert into review_logs (id, word_id, rating, source, occurred_at)
              select id, word_id, rating, source, occurred_at from jsonb_populate_record(null::review_logs, $1) on conflict do nothing`, [change.row])
          else if (change.kind === 'quiz') await as(A, 'select submit_quiz($1, $2, $3)', [change.attempt, change.answers, change.reviews])
          else if (change.kind === 'task')
            await as(A, 'insert into task_completions (day, task, occurred_at) values ($1, $2, $3) on conflict do nothing', [change.row.day, change.row.task, change.row.occurred_at])
          else if (change.kind === 'day')
            await as(A, 'insert into day_completions (day, occurred_at) values ($1, $2) on conflict do nothing', [change.row.day, change.row.occurred_at])
          else if (change.kind === 'favorite')
            await as(A, change.on ? 'insert into favorites (word_id) values ($1) on conflict do nothing' : 'delete from favorites where word_id = $1', [change.word_id])
        }
      } catch {
        return 'rejected'
      }
      return net.loseReply ? 'retry' : 'ok'
    },
    progress: (ids) => read(() => as<WordProgress>(A, `select ${COLUMNS} from word_progress where $1::text[] is null or word_id = any($1)`, [ids ?? null])),
    favorites: () => read(async () => (await as<{ word_id: string }>(A, 'select word_id from favorites')).map((r) => r.word_id)),
    custom: () => read(() => as<CustomRow>(A, 'select * from custom_words where deleted_at is null')),
    tasks: () => read(() => as<{ day: number; task: string }>(A, 'select day, task from task_completions')),
    completedDays: () => read(async () => (await as<{ day: number }>(A, 'select day from day_completions')).map((r) => r.day)),
    mistakes: () => read(() => as<Mistake>(A, 'select question_id, wrong_count, last_wrong_at, resolved from mistakes')),
    badges: () => read(() => as<{ badge: string; earned_at: string }>(A, 'select badge, earned_at from badges')),
    profile: () => read(async () => (await as<Profile>(A, 'select display_name, daily_minutes, share_scores from profiles'))[0]!),
    goals: () => read(() => as<Goal>(A, 'select * from shared_goals')),
  }
  return { api, net }
}

describe('前端和資料庫的複習規則一致', () => {
  it('600 筆隨機紀錄，逐字結果完全相同', async () => {
    let seed = 7
    const random = (n: number) => (seed = (seed * 1103515245 + 12345) % 2147483648) % n
    const local = new Map<string, WordProgress>()
    const rows = Array.from({ length: 600 }, (_, i) => {
      const at = new Date(Date.UTC(2026, 0, 1) + i * 9 * 3_600_000)
      return { id: id(), word_id: `parity-${random(6)}`, rating: (random(4) + 1) as Rating, source: 'card', occurred_at: at.toISOString() }
    })
    for (const row of rows) {
      const on = new Date(Date.parse(row.occurred_at) + 8 * 3_600_000).toISOString().slice(0, 10)
      local.set(row.word_id, applyReview(local.get(row.word_id), row.word_id, row.rating, on))
    }
    await as(A, `insert into review_logs (id, word_id, rating, source, occurred_at)
      select id, word_id, rating, source, occurred_at from jsonb_populate_recordset(null::review_logs, $1)`, [rows])
    const remote = await as<WordProgress>(A, `select ${COLUMNS} from word_progress where word_id like 'parity-%' order by word_id`)
    expect(remote).toHaveLength(6)
    expect(remote).toEqual([...local.values()].sort((a, b) => a.word_id.localeCompare(b.word_id)))
  })
})

describe('離線與同步', () => {
  let storage: MemoryStorage
  beforeEach(() => { storage = new MemoryStorage() })
  const open = (api: StudyApi) => new StudyStore(A, storage, api)
  const countLogs = async (word: string) => (await as(A, 'select id from review_logs where word_id = $1', [word])).length

  it('離開帳號後的清理工作只寫入原帳號的佇列，重新登入才傳送', async () => {
    const { api } = createApi()
    const store = open(api)
    await store.sync()
    store.dispose()
    store.record(review('after-dispose', 3))
    await store.sync()
    expect(await countLogs('after-dispose')).toBe(0)
    expect(store.getState().pending).toBe(1)
    store.activate()
    await store.sync()
    expect(await countLogs('after-dispose')).toBe(1)
    store.dispose()
  })

  it('斷線時作答立即顯示，關閉網頁再打開、連線後仍會上傳', async () => {
    const { api, net } = createApi()
    const first = open(api)
    await first.sync()
    net.online = false
    first.record(review('offline', 3))
    await first.sync()
    expect(first.getState()).toMatchObject({ status: 'offline', pending: 1 })
    expect(first.getState().view!.progress.get('offline')?.level).toBe(1)
    first.dispose()

    const reopened = open(api)
    expect(reopened.getState().view!.progress.get('offline')?.level).toBe(1)
    net.online = true
    await reopened.sync()
    expect(reopened.getState()).toMatchObject({ status: 'synced', pending: 0, rejected: 0 })
    expect(await countLogs('offline')).toBe(1)
    reopened.dispose()
  })

  it('伺服器已收到但回應遺失時，重送不會重複計算', async () => {
    const { api, net } = createApi()
    const store = open(api)
    await store.sync()
    net.loseReply = true
    store.record(review('lost-reply', 3))
    await store.sync()
    expect(store.getState().pending).toBe(1)
    net.loseReply = false
    await store.sync()
    expect(store.getState().pending).toBe(0)
    expect(await countLogs('lost-reply')).toBe(1)
    expect(store.getState().view!.progress.get('lost-reply')?.correct_count).toBe(1)
    store.dispose()
  })

  it('上傳成功但讀回失敗時，畫面上的進度不會倒退', async () => {
    const { api, net } = createApi()
    const store = open(api)
    await store.sync()
    net.failReads = true
    store.record(review('read-fails', 4))
    await store.sync()
    expect(store.getState()).toMatchObject({ status: 'offline', pending: 0 })
    expect(store.getState().view!.progress.get('read-fails')?.level).toBe(2)
    net.failReads = false
    await store.sync()
    expect(store.getState().view!.progress.get('read-fails')).toMatchObject({ level: 2, correct_count: 1 })
    store.dispose()
  })

  it('一筆被拒絕時，其他照常上傳，被拒絕的會保留並顯示數量', async () => {
    const { api } = createApi()
    const store = open(api)
    store.record(review('good-1', 3))
    store.record(review('bad', 9 as Rating))
    store.record(review('good-2', 3))
    await store.sync()
    expect(store.getState()).toMatchObject({ pending: 0, rejected: 1 })
    expect([await countLogs('good-1'), await countLogs('bad'), await countLogs('good-2')]).toEqual([1, 0, 1])
    store.dispose()
  })

  it('離線完成測驗和任務：立即顯示，連線後一起上傳，重送不重複', async () => {
    const { api, net } = createApi()
    const store = open(api)
    await store.sync()
    net.online = false
    const now = new Date().toISOString()
    const answer = { skill: 'vocabulary', part: null, occurred_at: now } as const
    store.record({
      kind: 'quiz',
      attempt: { id: id(), quiz_key: 'day-1-quiz', seconds: 60, occurred_at: now },
      answers: [
        { ...answer, question_id: 'quiz-right', choice: '對', is_correct: true },
        { ...answer, question_id: 'quiz-wrong', choice: '錯', is_correct: false },
      ],
      reviews: [{ id: id(), word_id: 'quiz-word', rating: 1, occurred_at: now }],
    })
    store.record({ kind: 'task', row: { day: 1, task: 'quiz', occurred_at: now } })
    store.record({ kind: 'day', row: { day: 1, occurred_at: now } })
    const check = () => {
      const view = store.getState().view!
      expect(view.progress.get('quiz-word')).toMatchObject({ level: 1, wrong_count: 1 })
      expect(view.mistakes).toMatchObject([{ question_id: 'quiz-wrong', wrong_count: 1, resolved: false }])
      expect([...view.tasks.get(1)!]).toEqual(['quiz'])
      expect([...view.completedDays]).toEqual([1])
    }
    check()
    net.online = true
    net.loseReply = true
    await store.sync()
    net.loseReply = false
    await store.sync()
    expect(store.getState()).toMatchObject({ status: 'synced', pending: 0, rejected: 0 })
    check()
    expect(await as(A, `select * from quiz_answers where question_id like 'quiz-%'`)).toHaveLength(2)
    store.dispose()
  })

  it('連續切換收藏，以最後一次為準', async () => {
    const { api } = createApi()
    const store = open(api)
    for (const on of [true, false, true]) store.record({ kind: 'favorite', word_id: 'fav', on })
    await store.sync()
    expect(store.getState().view!.favorites.has('fav')).toBe(true)
    store.record({ kind: 'favorite', word_id: 'fav', on: false })
    expect(store.getState().view!.favorites.has('fav')).toBe(false)
    await store.sync()
    expect(await as(A, `select * from favorites where word_id = 'fav'`)).toEqual([])
    store.dispose()
  })

  it('兩個帳號共用一台裝置時，佇列和快取互不混用', async () => {
    const { api, net } = createApi()
    const mine = open(api)
    await mine.sync()
    net.online = false
    mine.record(review('private', 3))
    const other = new StudyStore('another-user', storage, api)
    expect(other.getState()).toMatchObject({ view: null, pending: 0 })
    mine.dispose()
    other.dispose()
  })
})
