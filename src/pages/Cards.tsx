import { currentDay } from '@/lib/curriculum'
import { useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import type { StudyWord } from '@/content/catalog'
import { useStudy } from '@/data/StudyProvider'
import { taipeiDate } from '@/lib/srs'
import { CardSession } from '@/study/CardSession'
import { isSetKey, selectSet, shuffle, SETS, type SetKey } from '@/study/sets'
import { useAutoTasks, useCompleteTask } from '@/study/tasks'
import { returnPath } from './Quiz'

/** 一次練太多會記不住，所以單次最多 50 個 */
const SESSION_LIMIT = 50
const PICKS: SetKey[] = ['favorites', 'weak', 'wrong', 'learned', 'custom']

export function Cards() {
  const [params] = useSearchParams()
  const set = params.get('set')
  return set ? <Session key={params.toString()} set={set} exitTo={returnPath(params, set === 'due' ? '/review' : '/cards')} /> : <Picker />
}

function Session({ set, exitTo }: { set: string; exitTo: string }) {
  const { view, words, days, lists, books } = useStudy()
  const navigate = useNavigate()
  // 練習途中熟悉度會改變，所以開始時就固定這一輪的單字
  const [{ title, deck }] = useState<{ title: string; deck: StudyWord[] }>(() => {
    const day = days.find((d) => set === `day-${d.day}`)
    if (day) return { title: `Day ${day.day}　${day.title}`, deck: day.words }
    const list = lists[Number(/^list-(\d+)$/.exec(set)?.[1]) - 1]
    if (list) {
      const ids = new Set(list.wordIds)
      return { title: `我的清單　${list.title}`, deck: words.filter((w) => ids.has(w.id)) }
    }
    const [, bookId, no] = /^book-([a-z]+)-(\d+)$/.exec(set) ?? []
    const book = books.find((b) => b.id === bookId)
    const section = book?.sections.find((s) => s.no === Number(no))
    if (book && section) {
      const byId = new Map(words.map((w) => [w.id, w]))
      return { title: `${book.title}　${section.title}`, deck: section.wordIds.flatMap((id) => byId.get(id) ?? []) }
    }
    if (isSetKey(set)) {
      const pool = selectSet(set, words, view, taipeiDate())
      return { title: SETS[set], deck: (set !== 'due' && pool.length > SESSION_LIMIT ? shuffle(pool) : pool).slice(0, SESSION_LIMIT) }
    }
    return { title: '', deck: [] }
  })
  // 從每日任務進來時，學完或複習完就自動標記任務
  const lessonDay = Number(/^day-(\d+)$/.exec(set)?.[1] ?? /^\/day\/(\d+)$/.exec(exitTo)?.[1])
  useAutoTasks(lessonDay || undefined, days.find((d) => d.day === lessonDay))
  const [reviewDay] = useState(() => lessonDay || currentDay(view.completedDays))
  const complete = useCompleteTask()
  const reviewed = () => {
    if (reviewDay && selectSet('due', words, view, taipeiDate()).length === 1) complete(reviewDay, 'review')
  }
  const exit = () => navigate(exitTo)
  if (deck.length === 0)
    return (
      <div className="card grid justify-items-start gap-4 p-6">
        <p>這裡目前沒有單字可以練習。</p>
        <Link className="btn btn-primary" to="/cards">選擇其他單字</Link>
      </div>
    )
  return <CardSession onReviewed={set === 'due' ? reviewed : undefined} title={title} words={deck} activity={set === 'due' ? 'review' : 'vocab'} onExit={exit} />
}

function Picker() {
  const { view, words, days, lists, books } = useStudy()
  const known = new Set(words.map((w) => w.id))
  const today = taipeiDate()
  return (
    <div className="grid gap-8">
      <header className="flex items-center justify-between">
        <h1 className="text-3xl font-bold">單字卡</h1>
        <Link className="btn btn-quiet" to="/library">單字庫</Link>
      </header>
      {books.map((book) => (
        <section key={book.id} className="grid gap-3" aria-labelledby={`book-${book.id}`}>
          <h2 id={`book-${book.id}`} className="text-xl font-bold">{book.title}</h2>
          <ul className="grid gap-3 sm:grid-cols-2">
            {book.sections.map(({ no, title, wordIds }) => {
              const learned = wordIds.filter((id) => view.progress.has(id)).length
              return (
                <li key={no}>
                  <Link to={`/cards?set=book-${book.id}-${no}`} className="card grid gap-2 p-5 hover:border-brand">
                    <span className="text-lg font-bold">{title}</span>
                    <progress className="study-progress" value={learned} max={wordIds.length} aria-label="已學單字" />
                    <span className="text-sm text-ink-2">已學 {learned}／{wordIds.length} 個</span>
                  </Link>
                </li>
              )
            })}
          </ul>
        </section>
      ))}
      <section className="grid gap-3" aria-labelledby="by-day">
        <h2 id="by-day" className="text-xl font-bold">依課程學習</h2>
        <ul className="grid gap-3 sm:grid-cols-2">
          {days.map(({ day, title, words }) => {
            const learned = words.filter((w) => view.progress.has(w.id)).length
            return (
              <li key={day}>
                <Link to={`/cards?set=day-${day}`} className="card grid gap-2 p-5 hover:border-brand">
                  <span className="font-en font-semibold text-brand">Day {day}</span>
                  <span className="text-lg font-bold">{title}</span>
                  <progress className="study-progress" value={learned} max={words.length} aria-label="已學單字" />
                  <span className="text-sm text-ink-2">已學 {learned}／{words.length} 個</span>
                </Link>
              </li>
            )
          })}
        </ul>
      </section>
      {lists.length > 0 && (
        <section className="grid gap-3" aria-labelledby="by-list">
          <h2 id="by-list" className="text-xl font-bold">我的單字清單</h2>
          <p className="text-ink-2">原本「多益每日單字」的 {lists.length} 個主題。這些單字也都排進了 60 天課程，在哪裡學都會記錄到同一份進度。</p>
          <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {lists.map((list, i) => {
              const available = list.wordIds.filter((id) => known.has(id))
              const learned = available.filter((id) => view.progress.has(id)).length
              return available.length > 0 && (
                <li key={list.title}>
                  <Link to={`/cards?set=list-${i + 1}`} className="card grid h-full content-start gap-1.5 p-4 hover:border-brand">
                    <span className="font-bold">{list.title}</span>
                    <progress className="study-progress mt-auto" value={learned} max={available.length} aria-label="已學單字" />
                    <span className="text-sm text-ink-2">已學 {learned}／{available.length} 個</span>
                  </Link>
                </li>
              )
            })}
          </ul>
        </section>
      )}
      <section className="grid gap-3" aria-labelledby="by-set">
        <h2 id="by-set" className="text-xl font-bold">加強練習</h2>
        <ul className="flex flex-wrap gap-2">
          {PICKS.map((set) => {
            const count = selectSet(set, words, view, today).length
            return (
              <li key={set}>
                {count > 0 ? (
                  <Link className="btn btn-quiet" to={`/cards?set=${set}`}>{SETS[set]}　{count}</Link>
                ) : (
                  <span className="btn text-ink-2">{SETS[set]}　0</span>
                )}
              </li>
            )
          })}
        </ul>
        <p className="text-sm text-ink-2">每次最多練習 {SESSION_LIMIT} 個單字。</p>
      </section>
    </div>
  )
}
