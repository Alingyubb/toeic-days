import { beforeEach, describe, expect, it } from 'vitest'
import { A, B, createDb } from './db'

let as: Awaited<ReturnType<typeof createDb>>['as']
beforeEach(async () => ({ as } = await createDb()))
const login = async (id: string, password: string) => (await as(null, 'select * from login_email($1, $2)', [id, password]))[0]

describe('選人登入', () => {
  it('未登入只看得到暱稱，看不到 Email', async () => {
    const people = await as(null, 'select * from login_people()')
    expect(people.map((p) => p.display_name).sort()).toEqual(['乙', '甲'].sort())
    expect(JSON.stringify(people)).not.toContain('@')
  })
  it('密碼正確才回傳 Email', async () => {
    expect(await login(A, 'local-test-only')).toEqual({ status: 'ok', email: 'a@example.test' })
    for (const bad of ['x', '', 'x'.repeat(500)]) expect(await login(A, bad)).toEqual({ status: 'wrong', email: null })
    expect(await login(crypto.randomUUID(), 'local-test-only')).toEqual({ status: 'wrong', email: null })
  })
  it('連續錯 10 次後，正確密碼也暫停，另一人不受影響', async () => {
    for (let i = 0; i < 10; i++) await login(A, 'wrong')
    expect(await login(A, 'local-test-only')).toEqual({ status: 'locked', email: null })
    expect(await login(B, 'local-test-only')).toMatchObject({ status: 'ok' })
  })
  it('讀不到失敗紀錄和帳號資料', async () => {
    for (const role of [null, A]) {
      await expect(as(role, 'select * from private.login_failures')).rejects.toThrow('permission denied')
      await expect(as(role, 'select * from auth.users')).rejects.toThrow('permission denied')
    }
  })
})
