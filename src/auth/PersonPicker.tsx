import { useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { supabase } from '@/lib/supabase'
import { cachedPeople, enterAs, loadPeople, signInWithPassword, type LoginPerson } from './people'

const MAX_PEOPLE = 2

export function PersonPicker() {
  const navigate = useNavigate()
  const [people, setPeople] = useState(cachedPeople)
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading')
  const [asking, setAsking] = useState<LoginPerson | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!supabase) return setState('failed')
    loadPeople().then((list) => { setPeople(list); setState('ready') }, () => setState('failed'))
  }, [])

  const choose = async (person: LoginPerson) => {
    setBusy(true)
    setError(null)
    const result = await enterAs(person.id)
    setBusy(false)
    if (result === 'ok') navigate('/today')
    else if (result === 'offline') setError('目前沒有網路，連線後才能切換使用者。')
    else setAsking(person)
  }
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const password = String(new FormData(event.currentTarget).get('password'))
    setBusy(true)
    setError(null)
    const message = await signInWithPassword(asking!.id, password)
    setBusy(false)
    if (message) setError(message)
    else navigate('/today')
  }

  if (asking)
    return (
      <form onSubmit={submit} className="card grid max-w-md gap-4 p-6">
        <h2 className="text-2xl font-bold">{asking.display_name}</h2>
        <label className="grid gap-1.5">
          <span className="font-semibold">密碼</span>
          <input className="field" name="password" type="password" required autoFocus autoComplete="current-password" />
          <span className="text-sm text-ink-2">這台裝置只要輸入一次，之後點名字就能進去。</span>
        </label>
        {error && <p role="alert" className="text-bad">{error}</p>}
        <div className="flex gap-2">
          <button className="btn btn-primary" disabled={busy}>{busy ? '處理中…' : '進入'}</button>
          <button type="button" className="btn btn-quiet" onClick={() => { setAsking(null); setError(null) }}>返回</button>
        </div>
      </form>
    )

  return (
    <div className="grid max-w-2xl gap-4">
      <p className="text-lg text-ink-2">請選擇使用者</p>
      <div className="grid gap-3 sm:grid-cols-2">
        {people.map((person) => (
          <button key={person.id} className="card flex min-h-24 items-center gap-4 p-5 text-left hover:border-brand" disabled={busy} onClick={() => choose(person)}>
            <span aria-hidden className="grid size-12 shrink-0 place-items-center rounded-full bg-brand-soft text-xl font-bold">{[...person.display_name][0]}</span>
            <span className="min-w-0 truncate text-xl font-bold">{person.display_name}</span>
          </button>
        ))}
        {state === 'ready' && people.length < MAX_PEOPLE && (
          <Link className="card grid min-h-24 place-content-center p-5 text-center hover:border-brand" to="/register">
            <span className="text-lg font-bold">第一次使用</span><span className="text-ink-2">建立帳號</span>
          </Link>
        )}
      </div>
      {state === 'loading' && people.length === 0 && <p role="status" className="text-ink-2">載入中…</p>}
      {state === 'failed' && people.length === 0 && (
        <p role="alert">目前讀不到使用者名單，請稍後再試，或<Link className="font-semibold text-brand underline" to="/login">用 Email 登入</Link>。</p>
      )}
      {error && <p role="alert" className="text-bad">{error}</p>}
    </div>
  )
}
