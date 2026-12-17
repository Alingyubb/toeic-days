import { Link } from 'react-router-dom'
import { useStudy } from '@/data/StudyProvider'
import { addDays, taipeiDate } from '@/lib/srs'
import { selectSet } from '@/study/sets'

const LEVELS = ['1 天', '3 天', '7 天', '14 天', '30 天']

export function Review() {
  const { view, words } = useStudy()
  const today = taipeiDate()
  const due = selectSet('due', words, view, today)
  const learned = selectSet('learned', words, view, today)
  const dueOn = (date: string) => learned.filter((w) => view.progress.get(w.id)!.due_on === date).length
  const coming = Array.from({ length: 7 }, (_, i) => addDays(today, i + 1))

  return (
    <div className="grid gap-8">
      <h1 className="text-3xl font-bold">複習中心</h1>
      <section className="card grid justify-items-start gap-3 p-6">
        {due.length > 0 ? (
          <>
            <p className="text-xl font-bold">今天有 <span className="font-en text-3xl text-brand">{due.length}</span> 個單字要複習</p>
            <p className="text-ink-2">
              最早到期的會先出現。{due.length > 50 && '一次練 50 個，練完再回來繼續。'}
            </p>
            <Link className="btn btn-primary" to="/cards?set=due">開始複習</Link>
          </>
        ) : learned.length > 0 ? (
          <>
            <p className="text-xl font-bold">今天的複習都完成了</p>
            <Link className="btn btn-quiet" to="/cards">學新單字</Link>
          </>
        ) : (
          <>
            <p className="text-xl font-bold">還沒有需要複習的單字</p>
            <p className="text-ink-2">學過的單字會從隔天開始出現在這裡。</p>
            <Link className="btn btn-primary" to="/cards">開始學單字</Link>
          </>
        )}
      </section>
      {learned.length > 0 && (
        <div className="grid gap-4 sm:grid-cols-2">
          <section className="card p-5" aria-labelledby="coming">
            <h2 id="coming" className="mb-2 font-bold">接下來 7 天</h2>
            <dl>
              {coming.map((date, i) => (
                <div key={date} className="flex justify-between border-t border-line py-1.5 first:border-0">
                  <dt>{i === 0 ? '明天' : `${Number(date.slice(5, 7))} 月 ${Number(date.slice(8))} 日`}</dt>
                  <dd className="font-en tabular-nums">{dueOn(date)} 個</dd>
                </div>
              ))}
            </dl>
          </section>
          <section className="card p-5" aria-labelledby="levels">
            <h2 id="levels" className="mb-2 font-bold">記憶階段</h2>
            <dl>
              {LEVELS.map((interval, i) => (
                <div key={interval} className="flex justify-between border-t border-line py-1.5 first:border-0">
                  <dt>每隔 {interval} 複習</dt>
                  <dd className="font-en tabular-nums">{learned.filter((w) => view.progress.get(w.id)!.level === i + 1).length} 個</dd>
                </div>
              ))}
            </dl>
            <p className="mt-2 text-sm text-ink-2">間隔 14 天以上算已熟悉。</p>
          </section>
        </div>
      )}
    </div>
  )
}
