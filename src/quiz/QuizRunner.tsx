import { useEffect, useMemo, useRef, useState } from 'react'
import type { AnswerRow } from '@/data/outbox'
import { useStudy } from '@/data/StudyProvider'
import { stopSpeaking } from '@/lib/speech'
import { useStudyTimer } from '@/study/useStudyTimer'
import { AnswerReview } from './AnswerReview'
import { groupItems, type Quiz, type QuizItem } from './items'
import { QuestionView, StimulusView } from './QuestionParts'
import { isCorrect, toAnswer, toSubmission } from './submission'

interface Props {
  quiz: Quiz
  /** 全部作答完畢時呼叫一次 */
  onComplete: () => void
  onExit: () => void
  /** 刷題模式：題目會一直補，隨時可以結束看結果 */
  endless?: {
    unseen: number
    /** 全部刷過一輪後，重新開始的一輪 */
    repeat: boolean
    /** 每答完一組呼叫一次，由外層補上新的題目 */
    onAnswered: (group: readonly QuizItem[]) => void
    onRestart: () => void
  }
}

/** 刷題可能持續很久，每隔幾題就存一次 */
const SAVE_EVERY = 20

/** 一般練習：每答完一題（或一個題組）就看解析 */
export function QuizRunner({ quiz, onComplete, onExit, endless }: Props) {
  const { record } = useStudy()
  const { key, title, items } = quiz
  const groups = useMemo(() => groupItems(items), [items])
  const [index, setIndex] = useState(0)
  const [choices, setChoices] = useState<Record<string, string>>({})
  const [checked, setChecked] = useState(false)
  const [seconds, setSeconds] = useState(0)
  const [retrying, setRetrying] = useState(false)
  const [stopped, setStopped] = useState(false)
  useStudyTimer('quiz', 2, !retrying)
  const answers = useRef<AnswerRow[]>([])
  const startedAt = useRef(Date.now())
  const next = useRef<HTMLButtonElement>(null)

  const group = groups[index]
  const isRight = (item: QuizItem) => isCorrect(item, choices[item.id])
  const answered = endless ? groups.slice(0, checked ? index + 1 : index).flat() : items
  const elapsed = () => (Date.now() - startedAt.current) / 1000
  const submittedSeconds = useRef(0)
  const stoppedAt = useRef(0)

  const submit = useRef<() => boolean>(() => true)
  useEffect(() => {
    submit.current = () => {
      if (answers.current.length === 0) return true
      const seconds = elapsed()
      if (!record(toSubmission(key, items, answers.current, seconds - submittedSeconds.current))) return false
      submittedSeconds.current = seconds
      answers.current = []
      return true
    }
  })
  // 手機切到背景後可能直接關閉頁面，先將已作答的題目存入佇列。
  useEffect(() => {
    const save = () => submit.current()
    const onVisibility = () => { if (document.hidden) save() }
    document.addEventListener('visibilitychange', onVisibility)
    window.addEventListener('pagehide', save)
    return () => {
      document.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('pagehide', save)
      save()
      stopSpeaking()
    }
  }, [])

  const check = (picked: Record<string, string>) => {
    if (!group || checked) return
    const now = new Date().toISOString()
    answers.current.push(...group.map((item) => toAnswer(item, picked[item.id], now)))
    setChoices(picked)
    setChecked(true)
    if (endless) {
      if (answers.current.length >= SAVE_EVERY) submit.current()
      endless.onAnswered(group)
    }
  }
  const choose = (item: QuizItem, choice: string) => {
    const picked = { ...choices, [item.id]: choice }
    // 單題直接看結果；題組要全部選完再一起檢查
    if (group?.length === 1) check(picked)
    else setChoices(picked)
  }
  const advance = () => {
    stopSpeaking()
    if (index + 1 === groups.length) {
      setSeconds(Math.round(elapsed()))
      if (!submit.current()) return false
      onComplete()
    }
    setIndex(index + 1)
    setChecked(false)
    window.scrollTo({ top: 0 })
    return true
  }
  const finish = () => {
    if (!endless) {
      if (checked && index + 1 === groups.length ? advance() : submit.current()) onExit()
      return
    }
    if (!submit.current()) return
    if (answered.length === 0) return onExit()
    stopSpeaking()
    setSeconds(Math.round(elapsed()))
    stoppedAt.current = Date.now()
    setStopped(true)
    window.scrollTo({ top: 0 })
  }
  const resume = () => {
    // 看結果的時間不算作答時間
    startedAt.current += Date.now() - stoppedAt.current
    setStopped(false)
    if (checked) advance()
  }
  useEffect(() => {
    if (checked) next.current?.focus({ preventScroll: true })
  }, [checked])

  if (!group || stopped) {
    const more = index + (checked ? 1 : 0) < groups.length
    const wrong = answered.filter((item) => !isRight(item))
    if (retrying) return <QuizRunner quiz={{ key, title: `${title}（錯題）`, items: wrong }} onComplete={() => {}} onExit={onExit} />
    return (
      <AnswerReview title={title} items={answered} choices={choices} isRight={isRight} seconds={seconds}
        note={endless && !more && <p className="font-semibold text-good">這個範圍的題目都刷過一輪了。</p>}>
        {endless && <button className="btn btn-primary" onClick={more ? resume : endless.onRestart}>{more ? '繼續刷題' : '再刷一輪'}</button>}
        <button className={`btn ${endless ? 'btn-quiet' : 'btn-primary'}`} onClick={onExit}>{endless ? '換題型' : '完成'}</button>
        {wrong.length > 0 && <button className="btn btn-quiet" onClick={() => setRetrying(true)}>重做錯的 {wrong.length} 題</button>}
      </AnswerReview>
    )
  }

  const stimulus = group[0]!.stimulus
  const streak = endless ? answered.length - 1 - answered.findLastIndex((item) => !isRight(item)) : 0
  return (
    <div className="mx-auto grid w-full max-w-2xl gap-5">
      <header className="flex items-center gap-3">
        <button className="btn btn-quiet" onClick={finish}>結束</button>
        <h1 className="grow truncate text-lg font-bold">{title}</h1>
        {endless ? <span className="text-ink-2">答對 <span className="font-en tabular-nums">{answered.filter(isRight).length}／{answered.length}</span></span>
          : <span className="font-en tabular-nums text-ink-2">{index + 1}／{groups.length}</span>}
      </header>
      {endless ? <p className="text-sm text-ink-2">{streak >= 3 && <span className="font-semibold text-good">連續答對 {streak} 題。</span>}{endless.repeat ? '都刷過了，重新開始。這一輪還有' : '還有'} {(endless.unseen - answered.length).toLocaleString()} 題{!endless.repeat && '沒刷過'}</p>
        : <progress className="study-progress" value={index} max={groups.length} aria-label="測驗進度" />}
      {stimulus && <StimulusView key={stimulus.id} stimulus={stimulus} group={group} revealed={checked} />}
      {group.map((item, i) => (
        <QuestionView
          key={item.id}
          item={item}
          number={group.length > 1 ? i + 1 : null}
          choice={choices[item.id]}
          right={isRight(item)}
          revealed={checked}
          onChoose={(choice) => choose(item, choice)}
        />
      ))}
      <div className="action-bar">
        {checked ? (
          <button key="advance" ref={next} onKeyDown={(e) => { if (e.repeat) e.preventDefault() }} className="btn btn-primary" onClick={advance}>{index + 1 === groups.length ? '看結果' : '下一題'}</button>
        ) : group.length > 1 ? (
          <button className="btn btn-primary" disabled={group.some((item) => !choices[item.id])} onClick={() => check(choices)}>檢查答案</button>
        ) : (
          <button className="btn btn-quiet" onClick={() => check(choices)}>不知道，看答案</button>
        )}
      </div>
    </div>
  )
}
