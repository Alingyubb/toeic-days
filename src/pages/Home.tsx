import { Link } from 'react-router-dom'
import { useAuth } from '@/auth/AuthProvider'
import { dayKind, PHASES, type DayKind } from '@/lib/curriculum'

const KIND_STYLE: Record<DayKind, string> = {
  lesson: 'bg-brand-soft text-ink',
  checkpoint: 'bg-lilac-soft text-ink ring-1 ring-lilac',
  'half-mock': 'bg-lilac text-brand-ink',
  'full-mock': 'bg-brand text-brand-ink',
  'final-review': 'bg-surface-2 text-ink ring-1 ring-brand',
}
const LEGEND: [DayKind, string][] = [
  ['lesson', '新課程'],
  ['checkpoint', '階段測驗'],
  ['half-mock', '半套模考'],
  ['full-mock', '完整模考'],
  ['final-review', '考前複習'],
]

export function Home() {
  const signedIn = useAuth().status === 'signed-in'
  return (
    <main className="mx-auto grid max-w-5xl gap-12 px-5 py-8 sm:py-14">
      <header className="flex items-center justify-between gap-4">
        <span className="font-en text-lg font-semibold text-brand">TOEIC 60 Days</span>
        <Link className="btn btn-quiet" to={signedIn ? '/today' : '/login'}>{signedIn ? '開始學習' : '登入'}</Link>
      </header>
      <section className="grid gap-5">
        <h1 className="max-w-2xl text-4xl font-bold sm:text-5xl">兩個人，60 天，一起考過 550 分</h1>
        <p className="max-w-xl text-lg text-ink-2">
          從最基礎的單字和句型開始，每天 60～90 分鐘。學過的單字會在快忘記的時候回來找你。
        </p>
        {!signedIn && (import.meta.env.MODE === 'mock'
          ? <Link className="btn btn-primary justify-self-start" to="/login">使用測試帳號</Link>
          : <Link className="btn btn-primary justify-self-start" to="/register">建立帳號</Link>)}
      </section>
      <section className="grid gap-5" aria-labelledby="path">
        <h2 id="path" className="text-2xl font-bold">60 天的路線</h2>
        <ul className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
          {LEGEND.map(([kind, label]) => (
            <li key={kind} className="flex items-center gap-2">
              <span aria-hidden className={`size-4 rounded ${KIND_STYLE[kind]}`} />
              {label}
            </li>
          ))}
        </ul>
        <ol className="grid gap-3">
          {PHASES.map((phase) => (
            <li key={phase.id} className="card grid gap-3 p-4 sm:grid-cols-[13rem_1fr] sm:items-center sm:p-5">
              <div>
                <h3 className="font-bold">{phase.title}</h3>
                <p className="text-sm text-ink-2">{phase.focus}</p>
              </div>
              <ol className="grid grid-cols-10 gap-1 sm:gap-1.5">
                {Array.from({ length: phase.to - phase.from + 1 }, (_, i) => phase.from + i).map((day) => (
                  <li
                    key={day}
                    className={`grid aspect-square place-items-center rounded-md font-en text-xs font-medium tabular-nums sm:rounded-lg sm:text-sm ${KIND_STYLE[dayKind(day)]}`}
                  >
                    {day}
                  </li>
                ))}
              </ol>
            </li>
          ))}
        </ol>
      </section>
    </main>
  )
}
