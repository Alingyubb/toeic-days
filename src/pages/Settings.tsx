import { useState, type ChangeEvent, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '@/auth/AuthProvider'
import { authErrorMessage } from '@/auth/messages'
import { signOutHere } from '@/auth/people'
import { exportBackup, parseBackup, restoreBackup } from '@/data/backup'
import { useStudy } from '@/data/StudyProvider'
import { download } from '@/lib/download'
import { taipeiDate } from '@/lib/srs'
import { supabase } from '@/lib/supabase'
import { useTheme, type Theme } from '@/lib/theme'

const THEMES: [Theme, string][] = [['light', '淺色'], ['dark', '深色'], ['system', '跟隨裝置']]

type Message = { good: boolean; text: string } | null
const Notice = ({ message }: { message: Message }) =>
  message && <p role={message.good ? 'status' : 'alert'} className={message.good ? 'text-good' : 'text-bad'}>{message.text}</p>

export function Settings() {
  const auth = useAuth()
  const [theme, setTheme] = useTheme()
  return (
    <div className="mx-auto grid max-w-2xl gap-5">
      <h1 className="text-3xl font-bold">個人設定</h1>
      <ProfileForm />
      <fieldset className="card grid gap-3 p-5">
        <legend className="sr-only">外觀</legend>
        <span aria-hidden className="text-xl font-bold">外觀</span>
        <div className="flex flex-wrap gap-2">
          {THEMES.map(([value, label]) => (
            <label key={value} className="btn btn-quiet has-checked:bg-brand has-checked:text-brand-ink has-focus-visible:outline-3 has-focus-visible:outline-brand">
              <input type="radio" name="theme" className="sr-only" checked={theme === value} onChange={() => setTheme(value)} />
              {label}
            </label>
          ))}
        </div>
      </fieldset>
      <BackupCard />
      <PasswordForm />
      {auth.status === 'signed-in' && (
        <section className="card grid gap-3 p-5">
          <h2 className="text-xl font-bold">帳號</h2>
          <p className="text-ink-2">{auth.session.user.email}</p>
          <div className="flex flex-wrap gap-2">
            <Link className="btn btn-primary" to="/">切換使用者</Link>
            <button className="btn btn-quiet" onClick={() => signOutHere(auth.session.user.id)}>登出這台裝置</button>
          </div>
          <p className="text-sm text-ink-2">登出後，下次在這台裝置要重新輸入密碼。</p>
        </section>
      )}
    </div>
  )
}

function ProfileForm() {
  const { view, record } = useStudy()
  const { display_name, daily_minutes, share_scores } = view.profile
  const [message, setMessage] = useState<Message>(null)
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const patch = {
      display_name: String(form.get('display_name')).trim(),
      daily_minutes: Number(form.get('daily_minutes')),
      share_scores: form.get('share_scores') === 'on',
    }
    if (record({ kind: 'profile', patch })) setMessage({ good: true, text: '已儲存。' })
  }
  return (
    // 從另一台裝置同步到新設定時，用 key 重建表單
    <form key={`${display_name}|${daily_minutes}|${share_scores}`} className="card grid gap-4 p-5" onSubmit={submit}>
      <h2 className="text-xl font-bold">學習設定</h2>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="grid gap-1"><span className="font-semibold">暱稱</span><input className="field" name="display_name" required maxLength={20} pattern=".*\S.*" defaultValue={display_name} /></label>
        <label className="grid gap-1"><span className="font-semibold">每日學習目標（分鐘）</span><input className="field" name="daily_minutes" type="number" inputMode="numeric" required min={15} max={240} step={5} defaultValue={daily_minutes} /></label>
      </div>
      <label className="flex items-start gap-3">
        <input type="checkbox" name="share_scores" className="mt-1.5 size-5 accent-brand" defaultChecked={share_scores} />
        <span><span className="font-semibold">讓另一位看到我的測驗正確率</span><span className="block text-sm text-ink-2">關閉後，對方只會看到天數、打卡、單字數和學習時間。</span></span>
      </label>
      <div className="flex items-center gap-3"><button className="btn btn-primary">儲存</button><Notice message={message} /></div>
    </form>
  )
}

function BackupCard() {
  const { sync } = useStudy()
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<Message>(null)
  const run = async (work: () => Promise<string>) => {
    setBusy(true)
    setMessage(null)
    try {
      setMessage({ good: true, text: await work() })
    } catch (error) {
      setMessage({ good: false, text: error instanceof Error ? error.message : '發生錯誤，請稍後再試。' })
    }
    setBusy(false)
  }
  const restore = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (file)
      void run(async () => {
        const count = await restoreBackup(supabase!, parseBackup(await file.text()))
        setTimeout(() => location.reload(), 1_500)
        return `已還原 ${count} 筆紀錄，頁面即將重新載入。`
      })
  }
  return (
    <section className="card grid gap-3 p-5">
      <h2 className="text-xl font-bold">備份學習紀錄</h2>
      <p className="text-ink-2">學習紀錄平常就會自動存到雲端。建議每個月另外下載一份備份，放在自己的電腦或雲端硬碟。</p>
      <div className="flex flex-wrap gap-2">
        <button className="btn btn-primary" disabled={busy || sync.pending > 0} onClick={() => run(async () => {
          const backup = await exportBackup(supabase!)
          download(`TOEIC學習紀錄-${taipeiDate()}.json`, JSON.stringify(backup), 'application/json')
          return '備份檔已下載。'
        })}>{busy ? '處理中…' : '下載備份'}</button>
        <label className={`btn btn-quiet has-focus-visible:outline-3 has-focus-visible:outline-brand ${busy ? 'pointer-events-none opacity-55' : ''}`}>
          從備份還原<input type="file" accept="application/json,.json" className="sr-only" disabled={busy} onChange={restore} />
        </label>
      </div>
      {sync.pending > 0 && <p className="text-sm text-ink-2">還有 {sync.pending} 筆紀錄正在上傳，完成後才能備份。</p>}
      <p className="text-sm text-ink-2">還原只會補上缺少的紀錄，不會刪除或重複現有的資料。</p>
      <Notice message={message} />
    </section>
  )
}

function PasswordForm() {
  const [message, setMessage] = useState<Message>(null)
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const form = event.currentTarget
    const data = new FormData(form)
    if (data.get('password') !== data.get('again')) return setMessage({ good: false, text: '兩次輸入的密碼不一樣。' })
    const { error } = await supabase!.auth.updateUser({ password: String(data.get('password')) })
    if (!error) form.reset()
    setMessage(error ? { good: false, text: authErrorMessage(error) } : { good: true, text: '密碼已更新。' })
  }
  return (
    <form className="card grid gap-4 p-5" onSubmit={submit}>
      <h2 className="text-xl font-bold">變更密碼</h2>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="grid gap-1"><span className="font-semibold">新密碼</span><input className="field" name="password" type="password" required minLength={8} autoComplete="new-password" /></label>
        <label className="grid gap-1"><span className="font-semibold">再輸入一次</span><input className="field" name="again" type="password" required minLength={8} autoComplete="new-password" /></label>
      </div>
      <div className="flex items-center gap-3"><button className="btn btn-quiet">變更密碼</button><Notice message={message} /></div>
    </form>
  )
}
