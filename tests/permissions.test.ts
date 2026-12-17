import { beforeAll, describe, expect, it } from 'vitest'
import { A, B, createDb } from './db'

type Db = Awaited<ReturnType<typeof createDb>>
let db: Db['db'], as: Db['as']

const uuid = () => crypto.randomUUID()
const PERSONAL = [
  'custom_words', 'favorites', 'review_logs', 'word_progress', 'task_completions', 'day_completions',
  'study_sessions', 'quiz_attempts', 'quiz_answers', 'badges', 'mistakes', 'checkins',
  'accuracy_daily', 'attempt_results',
]

beforeAll(async () => {
  ;({ db, as } = await createDb())
  const now = new Date()
  await as(A, `insert into custom_words (id, word, meaning_zh) values ($1, 'memo', '備忘錄')`, [uuid()])
  await as(A, `insert into favorites (word_id) values ('w1')`)
  await as(A, `insert into task_completions (day, task, occurred_at) values (1, 'vocab', now())`)
  await as(A, `insert into day_completions (day, occurred_at) values (1, now())`)
  await as(A, `insert into study_sessions (id, activity, seconds, occurred_at) values ($1, 'vocab', 600, now())`, [uuid()])
  await as(A, `insert into badges (badge) values ('first-day')`)
  await as(A, `select submit_quiz($1, $2, $3)`, [
    { id: uuid(), quiz_key: 'day-1', seconds: 60, occurred_at: now },
    [
      { question_id: 'q1', skill: 'grammar', part: 5, choice: 'A', is_correct: false, occurred_at: now },
      { question_id: 'q2', skill: 'grammar', part: 5, choice: 'B', is_correct: true, occurred_at: now },
    ],
    [{ id: uuid(), word_id: 'w1', rating: 1, occurred_at: now }],
  ])
})

describe('註冊白名單', () => {
  it('拒絕名單外、空白的 Email，以及改成名單外的 Email', async () => {
    const insert = `insert into auth.users values ($1, $2, '{}')`
    await expect(db.query(insert, [uuid(), 'x@example.test'])).rejects.toThrow('email_not_allowed')
    await expect(db.query(insert, [uuid(), null])).rejects.toThrow('email_not_allowed')
    await expect(db.query(`update auth.users set email = 'x@example.test' where id = $1`, [A])).rejects.toThrow('email_not_allowed')
  })
  it('登入者讀不到白名單', async () => {
    await expect(as(A, 'select * from private.allowed_emails')).rejects.toThrow('permission denied')
  })
})

describe('個人資料隔離', () => {
  it('測試清單涵蓋所有資料表和 view，且每張表都啟用 RLS', async () => {
    const { rows } = await db.query<{ relname: string; relkind: string; relrowsecurity: boolean }>(
      `select relname, relkind, relrowsecurity from pg_class
       where relnamespace = 'public'::regnamespace and relkind in ('r', 'v')`,
    )
    expect(rows.map((r) => r.relname).sort()).toEqual([...PERSONAL, 'profiles', 'shared_goals'].sort())
    expect(rows.filter((r) => r.relkind === 'r' && !r.relrowsecurity)).toEqual([])
  })
  it.each(PERSONAL)('%s：本人讀得到，對方讀不到，未登入被拒絕', async (table) => {
    expect((await as(A, `select * from ${table}`)).length).toBeGreaterThan(0)
    expect(await as(B, `select * from ${table}`)).toEqual([])
    await expect(as(null, `select * from ${table}`)).rejects.toThrow('permission denied')
  })
  it('不能用對方的身分新增資料', async () => {
    await expect(as(B, `insert into favorites (user_id, word_id) values ($1, 'w9')`, [A])).rejects.toThrow('row-level security')
    await expect(
      as(B, `insert into review_logs (id, user_id, word_id, rating, source, occurred_at)
             values ($1, $2, 'w1', 4, 'card', now())`, [uuid(), A]),
    ).rejects.toThrow('row-level security')
  })
  it('不能修改或刪除對方的資料', async () => {
    expect(await as(B, `update custom_words set word = 'hacked' returning id`)).toEqual([])
    expect(await as(B, `delete from favorites returning word_id`)).toEqual([])
    expect(await as(B, `update profiles set display_name = 'hacked' where id = $1 returning id`, [A])).toEqual([])
  })
  it('不能把答案掛到對方的測驗上', async () => {
    const { rows } = await db.query<{ id: string }>('select id from quiz_attempts limit 1')
    await expect(
      as(B, `insert into quiz_answers (attempt_id, question_id, skill, is_correct, occurred_at)
             values ($1, 'q3', 'grammar', true, now())`, [rows[0]!.id]),
    ).rejects.toThrow('foreign key')
  })
  it('本人也不能竄改歷程或直接改熟悉度', async () => {
    await expect(as(A, 'update review_logs set rating = 4')).rejects.toThrow('permission denied')
    await expect(as(A, 'delete from quiz_answers')).rejects.toThrow('permission denied')
    await expect(as(A, 'update word_progress set level = 5')).rejects.toThrow('permission denied')
  })
})

describe('雙人共享', () => {
  const accuracyOfA = async (viewer: string) =>
    (await as<{ user_id: string; accuracy: string | null }>(viewer, 'select * from get_shared_progress()'))
      .find((r) => r.user_id === A)!.accuracy

  it('對方看得到彙總，未登入不行', async () => {
    const row = (await as(B, 'select * from get_shared_progress()')).find((r) => r.user_id === A)
    expect(row).toMatchObject({ display_name: '甲', completed_days: 1, streak: 1, learned_words: 1, study_minutes: 10 })
    expect(await as(B, `select * from get_shared_daily('2000-01-01')`)).toHaveLength(1)
    await expect(as(null, 'select * from get_shared_progress()')).rejects.toThrow('permission denied')
    await expect(as(null, `select * from get_shared_daily('2000-01-01')`)).rejects.toThrow('permission denied')
  })
  it('測驗正確率只有本人看得到，舊的共享設定也不能公開', async () => {
    for (const shared of [true, false]) {
      await as(A, 'update profiles set share_scores = $1 where id = auth.uid()', [shared])
      expect(await accuracyOfA(B)).toBeNull()
      expect(Number(await accuracyOfA(A))).toBe(0.5)
    }
    expect(await as(B, 'select * from accuracy_daily')).toEqual([])
    expect(await as(B, 'select * from attempt_results')).toEqual([])
  })
  it('共同目標雙方可見，只有建立者能修改', async () => {
    await as(A, `insert into shared_goals (id, title, metric, target, starts_on, ends_on)
      values ($1, '一起背 500 字', 'words', 500, '2026-12-20', '2027-01-20')`, [uuid()])
    expect(await as(B, 'select * from shared_goals')).toHaveLength(1)
    expect(await as(B, 'update shared_goals set target = 1 returning id')).toEqual([])
    expect(await as(B, 'delete from shared_goals returning id')).toEqual([])
  })
})
