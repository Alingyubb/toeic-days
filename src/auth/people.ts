import type { Session } from '@supabase/supabase-js'
import { supabase } from '@/lib/supabase'

export interface LoginPerson {
  id: string
  display_name: string
}

const PEOPLE = 'login-people'
const SESSIONS = 'person-sessions'

function read<T>(key: string, fallback: T): T {
  try {
    return (JSON.parse(localStorage.getItem(key) ?? 'null') as T | null) ?? fallback
  } catch {
    return fallback
  }
}
function write(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    // 存不進去時，下次需要重新輸入密碼
  }
}

type Saved = Record<string, Pick<Session, 'access_token' | 'refresh_token'>>

export const cachedPeople = () => read<LoginPerson[]>(PEOPLE, [])

export async function loadPeople(): Promise<LoginPerson[]> {
  const { data, error } = await supabase!.rpc('login_people')
  if (error) throw error
  write(PEOPLE, data)
  return data as LoginPerson[]
}

/** 憑證更新時也要跟著存，舊的 refresh token 用過就會失效 */
export function rememberSession({ user, access_token, refresh_token }: Session): void {
  write(SESSIONS, { ...read<Saved>(SESSIONS, {}), [user.id]: { access_token, refresh_token } })
}

export function forgetSession(id: string): void {
  const { [id]: _gone, ...rest } = read<Saved>(SESSIONS, {})
  write(SESSIONS, rest)
}

/** 這台裝置登入過就直接切換。password：需要輸入密碼；offline：連不上網路 */
export async function enterAs(id: string): Promise<'ok' | 'password' | 'offline'> {
  const { data } = await supabase!.auth.getSession()
  if (data.session?.user.id === id) return 'ok'
  const saved = read<Saved>(SESSIONS, {})[id]
  if (!saved) return 'password'
  const { data: next, error } = await supabase!.auth.setSession(saved)
  if (!error && next.session?.user.id === id) return 'ok'
  if (error?.name === 'AuthRetryableFetchError') return 'offline'
  forgetSession(id)
  return 'password'
}

/** 成功時回傳 null，否則回傳要顯示的說明 */
export async function signInWithPassword(id: string, password: string): Promise<string | null> {
  const { data, error } = await supabase!.rpc('login_email', { p_id: id, p_password: password })
  if (error) return '目前連不上伺服器，請檢查網路後再試。'
  const { status, email } = (data as { status: string; email: string | null }[])[0]!
  if (status === 'locked') return '密碼錯誤太多次，請等 15 分鐘再試。'
  if (status !== 'ok' || !email) return '密碼不正確，請再檢查一次。'
  const result = await supabase!.auth.signInWithPassword({ email, password })
  return result.error ? '登入失敗，請稍後再試。' : null
}

export async function signOutHere(id: string): Promise<void> {
  await supabase!.auth.signOut({ scope: 'local' })
  forgetSession(id)
}
