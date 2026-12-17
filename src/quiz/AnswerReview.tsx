import { useState, type ReactNode } from 'react'
import { groupItems, type QuizItem } from './items'
import { QuestionView, StimulusView, topicScores } from './QuestionParts'

export const formatTime = (seconds: number) =>
  seconds < 60 ? `${seconds} 秒` : `${Math.floor(seconds / 60)} 分${seconds % 60 ? ` ${seconds % 60} 秒` : '鐘'}`

/** 測驗結果：正確率、弱點，以及逐題解析 */
export function AnswerReview({ title, items, choices, isRight, seconds, note, children }: {
  title: string
  items: readonly QuizItem[]
  choices: Readonly<Record<string, string | undefined>>
  isRight: (item: QuizItem) => boolean
  seconds: number
  /** 顯示在分數下方的補充說明 */
  note?: ReactNode
  /** 操作按鈕 */
  children: ReactNode
}) {
  const wrong = items.filter((item) => !isRight(item))
  const [showAll, setShowAll] = useState(false)
  const topics = topicScores(items, isRight)
  const weakest = topics[0]
  const numbers = new Map(items.map((item, i) => [item.id, i + 1]))
  const groups = groupItems(items).filter((group) => showAll || group.some((item) => !isRight(item)))

  return (
    <div className="mx-auto grid w-full max-w-2xl gap-5">
      <section className="card grid gap-4 p-6">
        <h1 className="text-lg font-bold">{title}</h1>
        <p className="font-en text-5xl font-semibold text-brand">{Math.round(((items.length - wrong.length) / items.length) * 100)}%</p>
        <p>答對 {items.length - wrong.length}／{items.length} 題，用了 {formatTime(seconds)}。</p>
        <dl className="grid gap-2">
          {topics.map(({ label, total, right }) => (
            <div key={label} className="grid grid-cols-[1fr_auto] gap-x-3">
              <dt>{label}</dt>
              <dd className="font-en tabular-nums">{right}／{total}</dd>
              <progress className="study-progress col-span-2" value={right} max={total} aria-label={`${label}答對比例`} />
            </div>
          ))}
        </dl>
        {wrong.length === 0 ? (
          <p className="font-semibold text-good">全部答對！</p>
        ) : (
          <p className="text-ink-2">
            {topics.length > 1 && weakest && weakest.right < weakest.total && `這次最需要加強的是「${weakest.label}」。`}
            答錯的題目會放進錯題本，之後再答對兩次就會移出。
          </p>
        )}
        {note}
        <div className="flex flex-wrap gap-2">{children}</div>
      </section>
      <section className="grid gap-4" aria-labelledby="answers">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="answers" className="text-xl font-bold">{showAll ? '全部題目' : '答錯的題目'}</h2>
          <button className="chip chip-filled" aria-pressed={showAll} onClick={() => setShowAll(!showAll)}>看全部題目</button>
        </div>
        {groups.length === 0 && <p className="text-ink-2">沒有答錯的題目。</p>}
        {groups.map((group) => {
          const stimulus = group[0]!.stimulus
          return (
            <div key={group[0]!.id} className="grid gap-3">
              {stimulus && <StimulusView stimulus={stimulus} group={group} revealed autoPlay={false} />}
              {group.filter((item) => showAll || !isRight(item)).map((item) => (
                <QuestionView key={item.id} item={item} number={numbers.get(item.id)!} choice={choices[item.id]} right={isRight(item)} revealed />
              ))}
            </div>
          )
        })}
      </section>
    </div>
  )
}
