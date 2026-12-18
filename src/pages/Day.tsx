import { useStudyTimer } from '@/study/useStudyTimer'
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom'
import { Loading } from '@/components/Loading'
import { SpeakButton } from '@/components/WordParts'
import { loadLesson, type QuestionCounts } from '@/content/catalog'
import { useStudy } from '@/data/StudyProvider'
import { dayKind, TOTAL_DAYS } from '@/lib/curriculum'
import { useAsync } from '@/lib/useAsync'
import { dayProgress, isIdle, remainingTasks, tasksFor, useAutoTasks, useCompleteTask, useWorkload, type TaskId } from '@/study/tasks'
import { quizLink } from './Quiz'

const sum = (counts: QuestionCounts, ...parts: number[]) => parts.reduce((total, part) => total + (counts.parts[part] ?? 0), 0)

function useDayNumber(): number | null {
  const number = Number(useParams().day)
  return Number.isInteger(number) && number >= 1 && number <= TOTAL_DAYS ? number : null
}

export function DayPage() {
  const number = useDayNumber()
  return number === null ? <Navigate to="/plan" replace /> : <DayTasks key={number} number={number} />
}

function DayTasks({ number }: { number: number }) {
  const { view, days, tests, finalReview } = useStudy()
  const lesson = days.find((d) => d.day === number)
  const test = tests.find((t) => t.day === number)
  const final = finalReview.find((f) => f.day === number)
  const info = lesson ?? test ?? final
  const load = useWorkload()
  useAutoTasks(number, lesson)

  if (!info)
    return (
      <div className="card grid justify-items-start gap-4 p-6">
        <h1 className="text-2xl font-bold">Day {number}</h1>
        <p>這一天的教材還在準備中。</p>
        <Link className="btn btn-primary" to="/plan">回到 60 天計畫</Link>
      </div>
    )

  const here = `/day/${number}`
  const done = view.tasks.get(number)
  const quiz = (task: string) => quizLink(`day-${number}-${task}`, here)
  const learned = lesson?.words.filter((w) => view.progress.has(w.id)).length ?? 0
  const counts = lesson?.counts ?? test?.counts ?? { grammar: 0, practice: 0, parts: {} }
  const minutes = Object.fromEntries(tasksFor(number).map((t) => [t.id, t.minutes]))
  const tasks: Record<TaskId, { link: string; detail: string }> = {
    vocab: { link: `/cards?set=day-${number}&from=${here}`, detail: `已學 ${learned}／${lesson?.words.length ?? 0} 個` },
    review: { link: `/cards?set=due&from=${here}`, detail: load.due > 0 ? `還有 ${load.due} 個到期` : '目前沒有到期的單字' },
    grammar: { link: `${here}/grammar`, detail: lesson?.grammar ?? '' },
    listening: { link: quiz('listening'), detail: `${sum(counts, 1, 2, 3, 4)} 題` },
    reading: { link: quiz('reading'), detail: `${sum(counts, 6, 7)} 題` },
    quiz: { link: quiz('quiz'), detail: '10 題，單字和文法' },
    practice: { link: quiz('practice'), detail: `${counts.practice} 題` },
    basics: { link: quiz('basics'), detail: `${counts.basics ?? 0} 題，聽問句選回答` },
    sentences: { link: quiz('sentences'), detail: '15 題，聽今天的例句選意思' },
    cloze: { link: quiz('cloze'), detail: '最多 15 題，把單字填回例句' },
    words: { link: quiz('words'), detail: test ? `從 Day ${test.covers[0]}～${test.covers[1]} 的單字出 20 題` : '從不熟的單字出 20 題' },
    test: { link: quiz('test'), detail: `${sum(counts, 1, 2, 3, 4, 6, 7) + counts.practice} 題，交卷後看解析` },
    mistakes: { link: quiz('mistakes'), detail: load.mistakes > 0 ? `${load.mistakes} 題待訂正，做完一輪${load.mistakes > 20 ? '（20 題）' : ''}就算完成` : '目前沒有待訂正的題目' },
    'mock-listening': { link: quiz('mock-listening'), detail: `${sum(counts, 1, 2, 3, 4)} 題，限時 ${minutes['mock-listening']} 分鐘` },
    'mock-reading': { link: quiz('mock-reading'), detail: `${sum(counts, 6, 7) + counts.practice} 題，限時 ${minutes['mock-reading']} 分鐘` },
    tips: { link: `${here}/tips`, detail: '作答策略與注意事項' },
  }
  const left = remainingTasks(number, view, load)
  const next = left[0]
  const remaining = left.reduce((total, t) => total + t.minutes, 0)
  const complete = view.completedDays.has(number)
  const following = [...days, ...tests, ...finalReview].map((d) => d.day).filter((d) => d > number).sort((a, b) => a - b)[0]

  const list = (required: boolean) => (
    <ul className="grid gap-2">
      {tasksFor(number).filter((t) => t.required === required).map((task) => {
        const finished = done?.has(task.id)
        const idle = isIdle(task.id, load)
        const body = (
          <>
            <span aria-hidden className={`grid size-7 shrink-0 place-items-center rounded-full border-2 text-sm font-bold ${finished ? 'border-good bg-good text-bg' : 'border-line'}`}>{finished && '✓'}</span>
            <span className="min-w-0 grow">
              <span className="block font-bold">{task.label}{finished && <span className="sr-only">（已完成）</span>}</span>
              <span className="block text-sm text-ink-2">{tasks[task.id].detail}</span>
            </span>
            <span className="shrink-0 text-sm text-ink-2">{idle && !finished ? '今天不用做' : `約 ${task.minutes} 分鐘`}</span>
          </>
        )
        const style = 'card flex items-center gap-3 p-4'
        return <li key={task.id}>{idle ? <div className={style}>{body}</div> : <Link className={`${style} hover:border-brand`} to={tasks[task.id].link}>{body}</Link>}</li>
      })}
    </ul>
  )
  const hasExtra = tasksFor(number).some((t) => !t.required)

  return (
    <div className="mx-auto grid max-w-2xl gap-6">
      <header className="grid gap-2">
        <Link to="/plan" className="justify-self-start font-semibold text-brand">60 天計畫</Link>
        <h1 className="text-3xl font-bold"><span className="font-en">Day {number}</span>　{info.title}</h1>
        <p className="text-ink-2">{info.goal}</p>
        <progress className="study-progress" value={dayProgress(number, view)} max={1} aria-label="必做任務進度" />
      </header>
      {complete ? (
        <section className="card grid justify-items-start gap-3 border-good p-5" role="status">
          <p className="text-xl font-bold text-good">Day {number} 完成了</p>
          {following ? <Link className="btn btn-primary" to={`/day/${following}`}>前往 Day {following}</Link> : <p className="text-ink-2">明天記得回來複習單字。</p>}
        </section>
      ) : (
        next && <Link className="btn btn-primary justify-self-start" to={tasks[next.id].link}>{done?.size ? '繼續' : '開始'}：{next.label}</Link>
      )}
      <section className="grid gap-3" aria-labelledby="required">
        <div className="flex items-baseline justify-between">
          <h2 id="required" className="text-xl font-bold">必做</h2>
          {remaining > 0 && <span className="text-ink-2">還需要約 {remaining} 分鐘</span>}
        </div>
        {list(true)}
        {dayKind(number) === 'full-mock' && <p className="text-sm text-ink-2">完整模考約 2 小時。時間不夠時，可以把聽力和閱讀分成兩天做。</p>}
      </section>
      {hasExtra && (
        <section className="grid gap-3" aria-labelledby="extra">
          <h2 id="extra" className="text-xl font-bold">加強</h2>
          {list(false)}
        </section>
      )}
    </div>
  )
}

export function GrammarLesson() {
  useStudyTimer('grammar')
  const number = useDayNumber()
  const { data, failed, retry } = useAsync(() => loadLesson(number ?? 0), String(number))
  if (number === null) return <Navigate to="/grammar" replace />
  if (!data) return <Loading failed={failed} retry={retry} />
  const { grammar } = data
  return (
    <article className="mx-auto grid max-w-2xl gap-6">
      <header className="grid gap-1">
        <Link to={`/day/${number}`} className="justify-self-start font-semibold text-brand">Day {number}</Link>
        <h1 className="text-3xl font-bold">{grammar.title}</h1>
      </header>
      {grammar.points.map((point) => (
        <section key={point.heading} className="card grid gap-3 p-5">
          <h2 className="text-xl font-bold">{point.heading}</h2>
          <p>{point.body}</p>
          <ul className="grid gap-1">
            {point.examples.map((example) => (
              <li key={example.en} className="flex items-center gap-2 border-t border-line pt-1">
                <div className="grow">
                  <p className="font-en text-lg" lang="en">{example.en}</p>
                  <p className="text-ink-2">{example.zh}</p>
                </div>
                <SpeakButton text={example.en} label="播放例句" />
              </li>
            ))}
          </ul>
        </section>
      ))}
      <Link className="btn btn-primary justify-self-start" to={quizLink(`day-${number}-grammar`, `/day/${number}`)}>做 {grammar.questions.length} 題練習</Link>
    </article>
  )
}

export function TipsPage() {
  useStudyTimer('review')
  const number = useDayNumber()
  const { finalReview } = useStudy()
  const complete = useCompleteTask()
  const navigate = useNavigate()
  const review = finalReview.find((f) => f.day === number)
  if (!review) return <Navigate to="/plan" replace />
  return (
    <article className="mx-auto grid max-w-2xl gap-6">
      <header className="grid gap-1">
        <Link to={`/day/${review.day}`} className="justify-self-start font-semibold text-brand">Day {review.day}</Link>
        <h1 className="text-3xl font-bold">{review.title}</h1>
      </header>
      {review.sections.map((section) => (
        <section key={section.heading} className="card grid gap-3 p-5">
          <h2 className="text-xl font-bold">{section.heading}</h2>
          <ul className="list-disc space-y-2 pl-5">{section.points.map((point) => <li key={point}>{point}</li>)}</ul>
        </section>
      ))}
      <button className="btn btn-primary justify-self-start" onClick={() => { complete(review.day, 'tips'); navigate(`/day/${review.day}`) }}>我看完了</button>
    </article>
  )
}
