import { useState, type FormEvent } from 'react'
import { Link, Navigate } from 'react-router-dom'
import { useAuth } from '@/auth/AuthProvider'
import { authErrorMessage } from '@/auth/messages'
import { supabase } from '@/lib/supabase'

export function Login({ mode }: { mode: 'login' | 'register' }) {
  const auth = useAuth()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const mock = import.meta.env.MODE === 'mock'
  const registering = mode === 'register' && !mock

  if (auth.status === 'signed-in') return <Navigate to="/today" replace />

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!supabase) return
    const form = new FormData(event.currentTarget)
    const email = String(form.get('email')).trim()
    const password = String(form.get('password'))
    setBusy(true)
    setError(null)
    const { data, error } = registering
      ? await supabase.auth.signUp({
          email,
          password,
          options: { data: { display_name: String(form.get('name')).trim() } },
        })
      : await supabase.auth.signInWithPassword({ email, password })
    setBusy(false)
    if (error) setError(authErrorMessage(error))
    else if (registering && !data.session) setError('尚未登入。若已經註冊，請直接登入。若收到驗證信，請先完成驗證。')
  }

  return (
    <main className="mx-auto grid min-h-dvh max-w-md content-center gap-6 px-5 py-10">
      <Link to="/" className="font-en font-semibold text-brand">TOEIC 60 Days</Link>
      <h1 className="text-3xl font-bold">{registering ? '建立帳號' : '歡迎回來'}</h1>
      {mock && (
        <div className="card p-4" role="note">
          <strong>本機測試版，無法註冊正式帳號</strong>
          <p>帳號 a@example.test 或 b@example.test</p>
          <p>密碼 local-test-only</p>
          <p>請勿輸入真實密碼。測試紀錄不會存入正式帳號。</p>
        </div>
      )}
      {!supabase && (
        <p role="alert" className="card p-4 text-warn">
          尚未連接資料庫。請把 .env.example 複製成 .env.local 並填入 Supabase 設定，再重新啟動網站。
        </p>
      )}
      <form onSubmit={submit} className="card grid gap-4 p-6">
        {registering && (
          <label className="grid gap-1.5">
            <span className="font-semibold">暱稱</span>
            <input className="field" name="name" required maxLength={20} autoComplete="nickname" />
          </label>
        )}
        <label className="grid gap-1.5">
          <span className="font-semibold">Email</span>
          <input className="field" name="email" type="email" required autoComplete="email" />
        </label>
        <label className="grid gap-1.5">
          <span className="font-semibold">密碼</span>
          <input
            className="field"
            name="password"
            type="password"
            required
            minLength={registering ? 8 : undefined}
            autoComplete={registering ? 'new-password' : 'current-password'}
          />
          {registering && <span className="text-sm text-ink-2">至少 8 個字元，請不要和其他網站共用。</span>}
        </label>
        {error && <p role="alert" className="text-bad">{error}</p>}
        <button className="btn btn-primary" disabled={busy || !supabase}>
          {busy ? '處理中…' : registering ? '建立帳號' : '登入'}
        </button>
      </form>
      {!mock && <p className="text-ink-2">
        {registering ? '已經有帳號了？' : '第一次使用？'}
        <Link className="ml-1 font-semibold text-brand underline underline-offset-4" to={registering ? '/login' : '/register'}>
          {registering ? '登入' : '建立帳號'}
        </Link>
      </p>}
      {!mock && !registering && <p className="text-sm text-ink-2">忘記密碼時，請網站管理者在 Supabase 後台協助重設。</p>}
    </main>
  )
}
