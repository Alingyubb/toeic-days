import { beforeAll, describe, expect, it } from 'vitest'
import { A, createDb } from './db'

let as: Awaited<ReturnType<typeof createDb>>['as']
beforeAll(async () => {
  ;({ as } = await createDb())
})

type Log = [at: string, rating: 1 | 2 | 3 | 4]
const id = () => crypto.randomUUID()
const day = (d: number) => `2026-03-${String(d).padStart(2, '0')}T12:00:00+08:00`

async function review(word: string, logs: Log[]) {
  for (const [at, rating] of logs)
    await as(A, `insert into review_logs (id, word_id, rating, source, occurred_at) values ($1, $2, $3, 'card', $4)`, [id(), word, rating, at])
  const rows = await as(A, `select level, due_on::text, correct_count, wrong_count, first_learned_on::text
    from word_progress where word_id = $1`, [word])
  return rows[0]
}

describe('間隔複習', () => {
  it('到期時答「普通」，依 1、3、7、14、30 天前進', async () => {
    const steps = [
      [1, '2026-03-02'], [2, '2026-03-05'], [5, '2026-03-12'], [12, '2026-03-26'], [26, '2026-04-25'],
    ] as const
    for (const [i, [on, due]] of steps.entries())
      expect(await review('steady', [[day(on), 3]])).toMatchObject({ level: i + 1, due_on: due })
  })
  it('「已熟悉」跳一級，「不熟」退一級，「不會」回到第 1 級', async () => {
    expect(await review('mixed', [[day(1), 4]])).toMatchObject({ level: 2, due_on: '2026-03-04' })
    expect(await review('mixed', [[day(4), 4]])).toMatchObject({ level: 4, due_on: '2026-03-18' })
    expect(await review('mixed', [[day(18), 2]])).toMatchObject({ level: 3, due_on: '2026-03-25' })
    expect(await review('mixed', [[day(25), 1]])).toMatchObject({ level: 1, due_on: '2026-03-26', correct_count: 2, wrong_count: 2 })
  })
  it('同一天反覆答對不會升級', async () => {
    const at = (minute: number) => `2026-03-01T12:0${minute}:00+08:00`
    expect(await review('cram', [[at(0), 3], [at(1), 4], [at(2), 4]])).toMatchObject({ level: 1, due_on: '2026-03-02', correct_count: 3 })
  })
  it('離線紀錄順序錯亂時，結果與正常順序相同', async () => {
    const logs: Log[] = [[day(1), 3], [day(2), 3], [day(5), 1], [day(6), 3]]
    expect(await review('late', [...logs].reverse())).toEqual(await review('ordered', logs))
  })
  it('同一筆重送不會重複計算', async () => {
    const same = id()
    for (let i = 0; i < 2; i++)
      await as(A, `insert into review_logs (id, word_id, rating, source, occurred_at)
        values ($1, 'dup', 3, 'card', $2) on conflict do nothing`, [same, day(1)])
    expect(await as(A, `select correct_count from word_progress where word_id = 'dup'`)).toEqual([{ correct_count: 1 }])
  })
  it('以台北時間換日', async () => {
    expect(await review('midnight', [['2026-03-01T23:59:00+08:00', 3]])).toMatchObject({ first_learned_on: '2026-03-01' })
    expect(await review('after', [['2026-03-01T16:01:00Z', 3]])).toMatchObject({ first_learned_on: '2026-03-02' })
  })
  it('裝置時鐘過快時，不會寫入未來日期', async () => {
    await review('future', [['2099-01-01T00:00:00Z', 3]])
    expect(await as(A, `select occurred_at <= now() as ok from review_logs where word_id = 'future'`)).toEqual([{ ok: true }])
  })
})

describe('測驗與錯題', () => {
  const submit = (attempt: string, correct: boolean, at: string) =>
    as(A, 'select submit_quiz($1, $2)', [
      { id: attempt, quiz_key: 'day-1', seconds: 30, occurred_at: at },
      [{ question_id: 'q1', skill: 'grammar', part: 5, choice: 'A', is_correct: correct, occurred_at: at }],
    ])
  const mistake = () => as(A, `select wrong_count, resolved from mistakes where question_id = 'q1'`)

  it('重送不重複；再答對兩次才算訂正完成；又答錯會重新開啟', async () => {
    const first = id()
    await submit(first, false, day(1))
    await submit(first, false, day(1))
    expect(await mistake()).toEqual([{ wrong_count: 1, resolved: false }])
    await submit(id(), true, day(2))
    expect(await mistake()).toEqual([{ wrong_count: 1, resolved: false }])
    await submit(id(), true, day(3))
    expect(await mistake()).toEqual([{ wrong_count: 1, resolved: true }])
    await submit(id(), false, day(4))
    expect(await mistake()).toEqual([{ wrong_count: 2, resolved: false }])
  })
  it('答案格式錯誤時，整份測驗都不寫入', async () => {
    const attempt = id()
    await expect(
      as(A, 'select submit_quiz($1, $2)', [
        { id: attempt, quiz_key: 'bad', seconds: 1, occurred_at: day(1) },
        [{ question_id: 'q1', skill: 'unknown', is_correct: true, occurred_at: day(1) }],
      ]),
    ).rejects.toThrow('check constraint')
    expect(await as(A, 'select id from quiz_attempts where id = $1', [attempt])).toEqual([])
  })
})
