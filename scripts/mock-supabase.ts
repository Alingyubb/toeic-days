/**
 * 本機模擬後端，只供開發測試：npm run mock
 *
 * 用 PGlite 執行 supabase/migrations 的同一份結構與 RLS，並實作前端用到的少數 API。
 * 資料只存在記憶體，重新啟動就清空。Token 沒有簽章，絕對不能對外提供服務。
 *
 * 測試帳號：a@example.test、b@example.test，密碼都是 local-test-only
 * 模擬斷線：POST /__offline 內容為 {"on": true}
 */
import { createServer, type IncomingMessage, type Server } from 'node:http'
import { fileURLToPath } from 'node:url'
import { A, B, createDb } from '../tests/db.ts'

const PORT = 54399
const PASSWORD = 'local-test-only'
const USERS: Record<string, string> = { 'a@example.test': A, 'b@example.test': B }
const NAME = /^[a-z_]+$/

/** 測試也會直接呼叫，所以每次都用全新的資料庫 */
export async function createMockServer(): Promise<Server> {
  const { as } = await createDb()
  let offline = false

  const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url')

  function session(email: string) {
    const exp = Math.floor(Date.now() / 1000) + 86_400
    const sub = USERS[email]!
    return {
      access_token: `${encode({ alg: 'none' })}.${encode({ sub, email, exp, role: 'authenticated' })}.bG9jYWw`,
      token_type: 'bearer',
      expires_in: 86_400,
      expires_at: exp,
      refresh_token: email,
      user: { id: sub, email, aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' },
    }
  }

  function userOf(request: IncomingMessage): string | null {
    const payload = request.headers.authorization?.replace('Bearer ', '').split('.')[1]
    if (!payload) return null
    try {
      return (JSON.parse(Buffer.from(payload, 'base64url').toString()) as { sub?: string }).sub ?? null
    } catch {
      return null
    }
  }

  /** 支援 PostgREST 的 eq、gte、is.null 和 in 篩選 */
  function where(params: URLSearchParams, values: unknown[]): string {
    const clauses: string[] = []
    for (const [column, raw] of params) {
      if (['select', 'order', 'limit', 'offset', 'on_conflict', 'columns'].includes(column)) continue
      if (!NAME.test(column)) throw new Error(`不支援的篩選：${column}`)
      const [, op, value] = /^(eq|gte|is|in)\.(.*)$/s.exec(raw) ?? []
      if (op === 'is' && value === 'null') clauses.push(`${column} is null`)
      else if (op === 'eq') clauses.push(`${column} = $${values.push(value)}`)
      else if (op === 'gte') clauses.push(`${column} >= $${values.push(value)}`)
      else if (op === 'in') clauses.push(`${column} = any($${values.push(value!.slice(1, -1).split(',').map((v) => v.replace(/^"|"$/g, '')))})`)
      else throw new Error(`不支援的篩選：${raw}`)
    }
    return clauses.length > 0 ? ` where ${clauses.join(' and ')}` : ''
  }

  async function rest(request: IncomingMessage, url: URL, body: unknown): Promise<unknown> {
    const user = userOf(request)
    const [, rpc, name = ''] = /^\/rest\/v1\/(rpc\/)?(.+)$/.exec(url.pathname) ?? []
    if (!NAME.test(name)) throw new Error('不支援的路徑')
    const values: unknown[] = []

    if (rpc) {
      const args = Object.entries((body ?? {}) as Record<string, unknown>).map(([key, value]) => {
        if (!NAME.test(key)) throw new Error('不支援的參數')
        return `${key} => $${values.push(value)}`
      })
      if (name === 'submit_quiz') return void (await as(user, `select submit_quiz(${args.join(', ')})`, values))
      if (name === 'get_shared_daily') {
        const limit = Number(url.searchParams.get('limit') ?? 1000)
        const offset = Number(url.searchParams.get('offset') ?? 0)
        return (await as<{ rows: unknown }>(user, `select coalesce(json_agg(t), '[]') as rows from (select * from get_shared_daily(${args.join(', ')}) order by day, user_id limit $${values.push(limit)} offset $${values.push(offset)}) t`, values))[0]!.rows
      }
      return (await as<{ rows: unknown }>(user, `select coalesce(json_agg(t), '[]') as rows from ${name}(${args.join(', ')}) t`, values))[0]!.rows
    }

    if (request.method === 'GET' || request.method === 'HEAD') {
      const columns = (url.searchParams.get('select') ?? '*').replace(/\s/g, '')
      if (!/^[a-z_,*]+$/.test(columns)) throw new Error('不支援的欄位')
      const filter = where(url.searchParams, values)
      const [order, direction] = url.searchParams.get('order')?.split(',')[0]!.split('.') ?? []
      const limit = Number(url.searchParams.get('limit') ?? 1000)
      const offset = Number(url.searchParams.get('offset') ?? 0)
      const sql = `select ${columns} from ${name}${filter}${order && NAME.test(order) ? ` order by ${order}${direction === 'desc' ? ' desc' : ''}` : ''} limit ${limit} offset ${offset}`
      return (await as<{ rows: unknown }>(user, `select coalesce(json_agg(t), '[]') as rows from (${sql}) t`, values))[0]!.rows
    }

    if (request.method === 'DELETE') {
      await as(user, `delete from ${name}${where(url.searchParams, values)}`, values)
      return undefined
    }

    const rows = (Array.isArray(body) ? body : [body]) as Record<string, unknown>[]
    const columns = Object.keys(rows[0] ?? {})
    if (!columns.every((c) => NAME.test(c))) throw new Error('不支援的欄位')

    if (request.method === 'PATCH') {
      const sets = columns.map((c) => `${c} = $${values.push(rows[0]![c])}`)
      await as(user, `update ${name} set ${sets.join(', ')}${where(url.searchParams, values)}`, values)
      return undefined
    }
    const prefer = String(request.headers.prefer ?? '')
    const conflict = prefer.includes('ignore-duplicates')
      ? 'on conflict do nothing'
      : prefer.includes('merge-duplicates')
        ? `on conflict (id) do update set ${columns.map((c) => `${c} = excluded.${c}`).join(', ')}`
        : ''
    await as(user, `insert into ${name} (${columns.join(', ')})
      select ${columns.join(', ')} from jsonb_populate_recordset(null::${name}, $1) ${conflict}`, [rows])
    return undefined
  }

  return createServer(async (request, response) => {
    const url = new URL(request.url ?? '/', 'http://localhost')
    response.setHeader('Access-Control-Allow-Origin', '*')
    response.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, POST, PATCH, DELETE')
    response.setHeader('Access-Control-Allow-Headers', request.headers['access-control-request-headers'] ?? '*')
    const reply = (status: number, body?: unknown) => {
      response.writeHead(status, { 'Content-Type': 'application/json' })
      response.end(body === undefined ? undefined : JSON.stringify(body))
    }
    if (request.method === 'OPTIONS') return reply(204)

    let text = ''
    for await (const chunk of request) text += chunk
    const body: unknown = text ? JSON.parse(text) : undefined

    if (url.pathname === '/__offline') {
      offline = (body as { on: boolean }).on
      return reply(200, { offline })
    }
    if (offline) return void request.socket.destroy()

    if (url.pathname === '/auth/v1/token') {
      const { email = '', password, refresh_token } = body as { email?: string; password?: string; refresh_token?: string }
      const account = refresh_token ?? (password === PASSWORD ? email.toLowerCase() : '')
      return USERS[account] ? reply(200, session(account)) : reply(400, { code: 'invalid_credentials', msg: 'Invalid login credentials' })
    }
    if (url.pathname === '/auth/v1/user') {
      const email = Object.keys(USERS).find((key) => USERS[key] === userOf(request))
      return email ? reply(200, session(email).user) : reply(401, { code: 'bad_jwt', msg: 'invalid token' })
    }
    if (url.pathname.startsWith('/auth/v1/')) return reply(204)

    try {
      const result = await rest(request, url, body)
      reply(result === undefined ? 204 : 200, result)
    } catch (cause) {
      const error = cause as { code?: string; message: string }
      reply(error.code === '42501' ? 403 : 400, { code: error.code ?? 'mock', message: error.message, details: null, hint: null })
    }
  })
}

if (process.argv[1] === fileURLToPath(import.meta.url))
  (await createMockServer()).listen(PORT, '127.0.0.1', () => console.log(`模擬後端已啟動：http://localhost:${PORT}`))
