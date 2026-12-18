import { useEffect, useMemo, useRef, useState } from 'react'
import { useStudy } from '@/data/StudyProvider'
import { stopSpeaking } from '@/lib/speech'
import { useStudyTimer } from '@/study/useStudyTimer'
import { AnswerReview, formatTime } from './AnswerReview'
import { groupItems, topicLabel, type Quiz, type QuizItem } from './items'
import { QuestionView, StimulusView } from './QuestionParts'
import { isCorrect, toAnswer, toSubmission } from './submission'

interface Draft {
  choices: Record<string, string>
  index: number
  /** 已經用掉的秒數；關閉網頁期間不計時 */
  elapsed: number
}

function readDraft(key: string, items: readonly QuizItem[]): Draft | null {
  try {
    const draft = JSON.parse(localStorage.getItem(key) ?? 'null') as Draft | null
    if (!draft) return null
    // 教材更新後，已經不存在的題目或選項要略過
    const valid = new Map(items.map((item) => [item.id, item]))
    const choices = Object.fromEntries(Object.entries(draft.choices).filter(([id, choice]) => valid.get(id)?.options.includes(choice)))
    return { ...draft, choices }
  } catch {
    return null
  }
}

const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`

/** 考試模式：可以前後切換題目，全部交卷後才看答案。作答隨時存在這台裝置上。 */
export function ExamRunner({ quiz, onComplete, onExit }: { quiz: Quiz; onComplete: () => void; onExit: () => void }) {
  const { record, userId } = useStudy()
  const { key, title, items } = quiz
  const limit = quiz.exam?.seconds ?? null
  const draftKey = `exam-draft:${userId}:${key}`
  const groups = useMemo(() => groupItems(items), [items])
  const numbers = useMemo(() => new Map(items.map((item, i) => [item.id, i + 1])), [items])

  const [saved] = useState(() => readDraft(draftKey, items))
  const [phase, setPhase] = useState<'intro' | 'running' | 'done'>('intro')
  const [draft, setDraft] = useState<Draft>({ choices: {}, index: 0, elapsed: 0 })
  const [confirming, setConfirming] = useState(false)

  const save = (next: Draft) => {
    setDraft(next)
    try {
      localStorage.setItem(draftKey, JSON.stringify(next))
    } catch {
      // 存不進去時仍可繼續作答，只是重新整理後無法接續
    }
  }
  const start = (from: Draft) => {
    save(from)
    setPhase('running')
  }
  const finish = (elapsed = draft.elapsed) => {
    stopSpeaking()
    const now = new Date().toISOString()
    const answers = items.map((item) => toAnswer(item, draft.choices[item.id], now))
    if (!record(toSubmission(key, items, answers, elapsed))) return
    setDraft({ ...draft, elapsed })
    localStorage.removeItem(draftKey)
    setPhase('done')
    onComplete()
    window.scrollTo({ top: 0 })
  }

  const latest = useRef({ draft, save, finish })
  useEffect(() => {
    latest.current = { draft, save, finish }
  })
  useEffect(() => {
    if (phase !== 'running') return
    let last = performance.now()
    let spent = latest.current.draft.elapsed * 1000
    const reset = () => { last = performance.now() }
    document.addEventListener('visibilitychange', reset)
    const timer = setInterval(() => {
      const now = performance.now()
      const delta = now - last
      last = now
      if (document.hidden || delta > 5000) return
      spent += delta
      const { draft, save, finish } = latest.current
      const elapsed = Math.floor(spent / 1000)
      if (limit !== null && elapsed >= limit) finish(limit)
      else save({ ...draft, elapsed })
    }, 1000)
    return () => {
      document.removeEventListener('visibilitychange', reset)
      clearInterval(timer)
      stopSpeaking()
    }
  }, [phase, limit])

  if (phase === 'done')
    return (
      <AnswerReview title={title} items={items} choices={draft.choices} isRight={(item) => isCorrect(item, draft.choices[item.id])} seconds={draft.elapsed}
        note={limit !== null && <p className="text-ink-2">聽力和閱讀兩段都完成後，「今日」和「統計」頁會顯示非官方的分數估算區間。</p>}>
        <button className="btn btn-primary" onClick={onExit}>完成</button>
      </AnswerReview>
    )

  const answered = items.filter((item) => draft.choices[item.id]).length
  if (phase === 'intro') {
    const parts = [...new Set(items.map((item) => topicLabel(item.skill, item.part)))]
    const count = saved ? Object.keys(saved.choices).length : 0
    return (
      <section className="card mx-auto grid w-full max-w-2xl gap-4 p-6">
        <h1 className="text-2xl font-bold">{title}</h1>
        <ul className="list-disc space-y-1 pl-5">
          <li>共 {items.length} 題：{parts.join('、')}。</li>
          <li>{limit === null ? '沒有時間限制，慢慢作答。' : `限時 ${Math.round(limit / 60)} 分鐘，時間到會自動交卷。`}</li>
          <li>交卷後才會看到答案和解析。沒有倒扣，不會的題目也要猜一個。</li>
          <li>作答會隨時存在這台裝置上，不小心關掉網頁也能接著寫。</li>
        </ul>
        <div className="flex flex-wrap gap-2">
          {saved && count > 0 ? (
            <>
              <button className="btn btn-primary" onClick={() => start(saved)}>
                繼續上次的作答（已答 {count} 題{limit !== null && `，剩 ${clock(Math.max(limit - saved.elapsed, 0))}`}）
              </button>
              <button className="btn btn-quiet" onClick={() => { if (window.confirm('重新開始會清除上次的作答，確定要繼續嗎？')) start({ choices: {}, index: 0, elapsed: 0 }) }}>重新開始</button>
            </>
          ) : (
            <button className="btn btn-primary" onClick={() => start({ choices: {}, index: 0, elapsed: 0 })}>開始作答</button>
          )}
          <button className="btn btn-quiet" onClick={onExit}>返回</button>
        </div>
      </section>
    )
  }

  const group = groups[Math.min(draft.index, groups.length - 1)]!
  const stimulus = group[0]!.stimulus
  const go = (index: number) => {
    stopSpeaking()
    setConfirming(false)
    save({ ...draft, index })
    window.scrollTo({ top: 0 })
  }
  const remaining = limit === null ? null : Math.max(limit - draft.elapsed, 0)
  const last = draft.index === groups.length - 1

  return (
    <div className="mx-auto grid w-full max-w-2xl gap-5">
      <StudyClock />
      <header className="exam-bar">
        <h1 className="min-w-0 grow truncate font-bold">{title}</h1>
        <span className="text-sm text-ink-2">已答 {answered}／{items.length}</span>
        <span className={`font-en text-lg font-semibold tabular-nums ${remaining !== null && remaining < 300 ? 'text-bad' : ''}`} aria-label={remaining === null ? '已用時間' : '剩餘時間'}>
          {remaining === null ? clock(draft.elapsed) : clock(remaining)}
        </span>
      </header>
      {stimulus && <StimulusView key={stimulus.id} stimulus={stimulus} group={group} revealed={false} exam />}
      {group.map((item) => (
        <QuestionView key={item.id} item={item} number={numbers.get(item.id)!} choice={draft.choices[item.id]} right={false} revealed={false}
          onChoose={(choice) => save({ ...draft, choices: { ...draft.choices, [item.id]: choice } })} />
      ))}
      <details className="card p-4">
        <summary className="cursor-pointer font-semibold">題號總覽</summary>
        <ol className="grid grid-cols-8 gap-1.5 pt-3 sm:grid-cols-10">
          {groups.flatMap((g, i) => g.map((item) => (
            <li key={item.id}>
              <button className="number-cell" data-answered={!!draft.choices[item.id]} aria-current={i === draft.index ? 'step' : undefined}
                aria-label={`第 ${numbers.get(item.id)} 題，${draft.choices[item.id] ? '已作答' : '未作答'}`} onClick={() => go(i)}>
                {numbers.get(item.id)}
              </button>
            </li>
          )))}
        </ol>
      </details>
      {confirming ? (
        <div className="card grid gap-3 p-4" role="alertdialog" aria-label="確認交卷">
          <p className="font-semibold">{answered < items.length ? `還有 ${items.length - answered} 題沒有作答，確定要交卷嗎？` : '全部都作答了，確定要交卷嗎？'}</p>
          <div className="flex gap-2">
            <button className="btn btn-primary" onClick={() => finish()}>交卷</button>
            <button autoFocus className="btn btn-quiet" onClick={() => setConfirming(false)}>繼續作答</button>
          </div>
        </div>
      ) : (
        <div className="action-bar grid-cols-[auto_1fr_auto]">
          <button className="btn btn-quiet" disabled={draft.index === 0} onClick={() => go(draft.index - 1)}>上一題</button>
          <button className="btn btn-quiet" onClick={() => setConfirming(true)}>交卷</button>
          <button className="btn btn-primary" onClick={() => (last ? setConfirming(true) : go(draft.index + 1))}>{last ? '完成' : '下一題'}</button>
        </div>
      )}
      <p className="text-center text-sm text-ink-2">中途離開也沒關係，{limit === null ? '' : '計時會暫停，'}下次可以繼續。已用 {formatTime(draft.elapsed)}。</p>
    </div>
  )
}

/** 閱讀長文時不會一直點畫面，所以放寬閒置時間 */
function StudyClock() {
  useStudyTimer('exam', 10)
  return null
}
