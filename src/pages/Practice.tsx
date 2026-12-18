import { useStudyTimer } from '@/study/useStudyTimer'
import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Loading } from '@/components/Loading'
import type { LessonDay } from '@/content/catalog'
import { useStudy } from '@/data/StudyProvider'
import { dayKind } from '@/lib/curriculum'
import { taipeiDate } from '@/lib/srs'
import { useAsync } from '@/lib/useAsync'
import { openMistakes, partCount, PART_NAMES, topicLabel, WORD_MODES } from '@/quiz/items'
import { selectSet, SETS, type SetKey } from '@/study/sets'
import { countOpenMistakes } from '@/study/tasks'
import { quizLink } from './Quiz'

const TEST_SETS: SetKey[] = ['learned', 'weak', 'wrong', 'favorites', 'mastered']

export function Practice() {
  const { view, words, days, tests } = useStudy()
  const navigate = useNavigate()
  const today = taipeiDate()
  const [set, setSet] = useState<SetKey>('learned')
  const available = selectSet(set, words, view, today).length
  const mistakes = countOpenMistakes(view)

  const start = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    navigate(quizLink(`vocab:${form.get('mode')}:${set}:${form.get('count')}`, '/practice'))
  }
  const areas: [string, string, string][] = [
    ['/grammar', '文法學習', `${days.length} 個單元`],
    ['/listening', '聽力練習', '依每日課程'],
    ['/reading', '閱讀練習', '依每日課程'],
    ['/mistakes', '錯題本', mistakes > 0 ? `${mistakes} 題待訂正` : '沒有待訂正的題目'],
  ]

  return (
    <div className="grid gap-8">
      <h1 className="text-3xl font-bold">練習與測驗</h1>
      <Link to="/drill" className="card flex items-center justify-between gap-4 border-brand p-5 hover:bg-surface-2">
        <span className="grid gap-1"><span className="text-xl font-bold">刷題區</span><span className="text-ink-2">自己選題型，題目一直出，想停就停</span></span>
        <span aria-hidden className="shrink-0 text-lg font-bold text-brand">開始</span>
      </Link>
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {areas.map(([to, title, note]) => (
          <li key={to}><Link to={to} className="card grid h-full gap-1 p-4 hover:border-brand"><span className="text-lg font-bold">{title}</span><span className="text-sm text-ink-2">{note}</span></Link></li>
        ))}
      </ul>
      <section className="card grid gap-4 p-5" aria-labelledby="word-test">
        <h2 id="word-test" className="text-xl font-bold">單字測驗</h2>
        <form className="grid gap-4 sm:grid-cols-3" onSubmit={start}>
          <label className="grid gap-1"><span className="font-semibold">題型</span>
            <select className="field" name="mode">
              <option value="mixed">綜合</option>
              {Object.entries(WORD_MODES).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
            </select></label>
          <label className="grid gap-1"><span className="font-semibold">單字範圍</span>
            <select className="field" value={set} onChange={(e) => setSet(e.target.value as SetKey)}>
              {TEST_SETS.map((key) => <option key={key} value={key}>{SETS[key]}（{selectSet(key, words, view, today).length}）</option>)}
            </select></label>
          <label className="grid gap-1"><span className="font-semibold">題數</span>
            <select className="field" name="count" defaultValue="20">{[10, 20, 40].map((n) => <option key={n} value={n}>最多 {n} 題</option>)}</select></label>
          <div className="flex flex-wrap items-center gap-3 sm:col-span-3">
            <button className="btn btn-primary" disabled={available === 0}>開始測驗</button>
            {available === 0 && <span className="text-ink-2">這個範圍還沒有單字，先去<Link className="text-brand underline" to="/cards">學單字</Link>。</span>}
          </div>
        </form>
      </section>
      <section className="grid gap-3" aria-labelledby="parts">
        <h2 id="parts" className="text-xl font-bold">多益題型練習</h2>
        <p className="text-ink-2">從每日課程隨機出題，每次約 20 題。</p>
        <ul className="grid gap-2 sm:grid-cols-2">
          {Object.entries(PART_NAMES).map(([part, name]) => {
            const count = days.reduce((sum, d) => sum + partCount(d, Number(part)), 0)
            const body = <><span><span className="font-en font-semibold">Part {part}</span>　{name}</span><span className="text-sm text-ink-2">{count > 0 ? `${count} 題` : '還沒有題目'}</span></>
            const style = 'card flex items-center justify-between gap-3 p-4'
            return <li key={part}>{count > 0 ? <Link className={`${style} hover:border-brand`} to={quizLink(`part:${part}`, '/practice')}>{body}</Link> : <div className={`${style} text-ink-2`}>{body}</div>}</li>
          })}
        </ul>
      </section>
      {tests.length > 0 && (
        <section className="grid gap-3" aria-labelledby="tests">
          <h2 id="tests" className="text-xl font-bold">階段測驗與模擬測驗</h2>
          <ul className="grid gap-2 sm:grid-cols-2">
            {tests.map((test) => (
              <li key={test.day}>
                <Link className="card flex items-center gap-3 p-4 hover:border-brand" to={`/day/${test.day}`}>
                  <span className="font-en shrink-0 font-semibold text-brand">Day {test.day}</span>
                  <span className="grow">{test.title}</span>
                  {view.completedDays.has(test.day) ? <span className="shrink-0 font-semibold text-good">已完成</span>
                    : <span className="shrink-0 text-sm text-ink-2">{{ checkpoint: '週測', 'half-mock': '約 1 小時', 'full-mock': '約 2 小時', lesson: '', 'final-review': '' }[dayKind(test.day)]}</span>}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}

const summarize = (day: LessonDay, parts: number[]) => {
  const present = parts.filter((part) => day.counts.parts[part])
  return `${present.map((part) => `Part ${part}`).join('、')}，共 ${present.reduce((sum, part) => sum + day.counts.parts[part]!, 0)} 題`
}
const LESSONS = {
  grammar: { title: '文法學習', describe: (d: LessonDay) => d.grammar, link: (d: LessonDay) => `/day/${d.day}/grammar` },
  listening: { title: '聽力練習', describe: (d: LessonDay) => summarize(d, [1, 2, 3, 4]), link: (d: LessonDay) => quizLink(`day-${d.day}-listening`, '/listening') },
  reading: { title: '閱讀練習', describe: (d: LessonDay) => summarize(d, [6, 7]), link: (d: LessonDay) => quizLink(`day-${d.day}-reading`, '/reading') },
}

export function Lessons({ kind }: { kind: keyof typeof LESSONS }) {
  const { days, view } = useStudy()
  const { title, describe, link } = LESSONS[kind]
  return (
    <div className="grid gap-5">
      <header className="grid gap-1"><Link to="/practice" className="justify-self-start font-semibold text-brand">練習與測驗</Link><h1 className="text-3xl font-bold">{title}</h1></header>
      <ul className="grid gap-2">
        {days.map((day) => (
          <li key={day.day}>
            <Link to={link(day)} className="card flex flex-wrap items-center gap-x-4 gap-y-1 p-4 hover:border-brand">
              <span className="font-en w-16 shrink-0 font-semibold text-brand">Day {day.day}</span>
              <span className="min-w-40 grow font-medium">{describe(day)}</span>
              {kind !== 'grammar' && <span className="text-sm text-ink-2">{day.title}</span>}
              {view.tasks.get(day.day)?.has(kind) && <span className="shrink-0 font-semibold text-good">已完成</span>}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  )
}

export function Mistakes() {
  useStudyTimer('review')
  const study = useStudy()
  const { view } = study
  const unresolved = view.mistakes.filter((m) => !m.resolved)
  const { data: open, failed, retry } = useAsync(
    () => openMistakes({ ...study, today: taipeiDate() }),
    unresolved.map((m) => `${m.question_id}${m.wrong_count}`).sort().join(),
  )
  const topics = new Map<string, number>()
  for (const { item } of open ?? []) {
    const label = topicLabel(item.skill, item.part)
    topics.set(label, (topics.get(label) ?? 0) + 1)
  }
  return (
    <div className="grid gap-5">
      <header className="grid gap-1">
        <Link to="/practice" className="justify-self-start font-semibold text-brand">練習與測驗</Link>
        <h1 className="text-3xl font-bold">錯題本</h1>
        <p className="text-ink-2">答錯的題目會自動出現在這裡，之後再答對兩次就會移出。已訂正 {view.mistakes.length - unresolved.length} 題。</p>
      </header>
      {!open ? <Loading failed={failed} retry={retry} /> : open.length === 0 ? (
        <p className="card p-6">目前沒有待訂正的題目。</p>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-3">
            <Link className="btn btn-primary" to={quizLink('mistakes', '/mistakes')}>重新測驗 {Math.min(open.length, 20)} 題</Link>
            <span className="text-ink-2">{[...topics].sort((a, b) => b[1] - a[1]).map(([label, n]) => `${label} ${n} 題`).join('，')}</span>
          </div>
          <ul className="grid gap-2">
            {open.map(({ item, wrongCount }) => (
              <li key={item.id} className="card p-4">
                <details>
                  <summary className="flex cursor-pointer flex-wrap items-baseline gap-x-3">
                    <span className="text-sm text-ink-2">{item.wordMode ? WORD_MODES[item.wordMode] : topicLabel(item.skill, item.part)}</span>
                    <span className="grow font-en font-medium">{(item.part !== 6 && item.prompt) || (item.stimulus?.type === 'audio' ? item.stimulus.script[0]?.text : item.stimulus?.type === 'document' ? `${item.stimulus.documents[0]!.text.slice(0, 60)}… ${item.prompt}` : item.word?.word)}</span>
                    <span className="text-sm text-bad">答錯 {wrongCount} 次</span>
                  </summary>
                  <div className="grid gap-1 pt-3">
                    <p>正解：<span className="font-en font-semibold text-good">{item.answer}</span></p>
                    <p className="text-ink-2">{item.explain}</p>
                  </div>
                </details>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  )
}
