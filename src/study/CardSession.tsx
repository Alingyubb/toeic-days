import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { FavoriteButton, SlowToggle, SpeakButton, WordDetails } from '@/components/WordParts'
import type { StudyWord } from '@/content/catalog'
import { useStudy } from '@/data/StudyProvider'
import { canSpeak, speak } from '@/lib/speech'
import { applyReview, taipeiDate, type Rating } from '@/lib/srs'
import { buildChoices, shuffle, spellingMatches } from './sets'
import { useStudyTimer } from './useStudyTimer'

type Mode = 'en-zh' | 'zh-en' | 'listen' | 'spell'
const MODES: [Mode, string][] = [
  ['en-zh', '看英文'],
  ['zh-en', '看中文'],
  ...(canSpeak ? ([['listen', '聽發音']] as [Mode, string][]) : []),
  ['spell', '拼字'],
]
const RATINGS: [Rating, string, string][] = [
  [1, '不會', 'text-bad'],
  [2, '不熟', 'text-warn'],
  [3, '普通', 'text-brand'],
  [4, '已熟悉', 'text-good'],
]

const isTyping = (target: EventTarget | null) =>
  target instanceof HTMLElement && target.closest('input, textarea, select, [contenteditable]') !== null

function dueLabel(due: string, today: string): string {
  const days = Math.round((Date.parse(due) - Date.parse(today)) / 86_400_000)
  return days <= 1 ? '明天' : `${days} 天後`
}

interface Props {
  title: string
  words: StudyWord[]
  activity: 'vocab' | 'review'
  onReviewed?: (() => void) | undefined
  onExit: () => void
}

export function CardSession({ title, words, activity, onReviewed, onExit }: Props) {
  const { view, record, words: pool } = useStudy()
  useStudyTimer(activity)
  const [mode, setMode] = useState<Mode>('en-zh')
  const [deck, setDeck] = useState(words)
  const [shuffled, setShuffled] = useState(false)
  const [position, setPosition] = useState(0)
  const [results, setResults] = useState<Record<string, Rating>>({})

  const word = deck[position]
  const start = (next: StudyWord[]) => {
    setDeck(next)
    setPosition(0)
    setResults({})
  }
  const answer = (rating: Rating, source: 'card' | 'quiz') => {
    if (!word) return
    const saved = record({
      kind: 'review',
      row: { id: crypto.randomUUID(), word_id: word.id, rating, source, occurred_at: new Date().toISOString() },
    })
    if (saved && (view.progress.get(word.id)?.due_on ?? '9999') <= taipeiDate()) onReviewed?.()
    if (saved) setResults((prev) => ({ ...prev, [word.id]: rating }))
  }
  const go = (step: number) => setPosition((p) => Math.max(0, Math.min(p + step, deck.length)))

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (isTyping(event.target) || event.ctrlKey || event.metaKey || event.altKey) return
      if (event.key === 'ArrowLeft') go(-1)
      if (event.key === 'ArrowRight') go(1)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  return (
    <div className="mx-auto grid w-full max-w-2xl gap-5">
      <header className="flex items-center gap-3">
        <button className="btn btn-quiet shrink-0" onClick={onExit}>結束</button>
        <h1 className="grow truncate text-lg font-bold">{title}</h1>
        <span className="shrink-0 whitespace-nowrap font-en tabular-nums text-ink-2">{Math.min(position + 1, deck.length)}／{deck.length}</span>
      </header>
      <progress className="study-progress" value={position} max={deck.length} aria-label="本次練習進度" />

      <div className="flex flex-wrap items-center gap-2">
        <div role="group" aria-label="練習方式" className="flex flex-wrap gap-1 rounded-2xl bg-surface-2 p-1">
          {MODES.map(([value, label]) => (
            <button key={value} aria-pressed={mode === value} className="chip" onClick={() => { setMode(value); start(deck) }}>
              {label}
            </button>
          ))}
        </div>
        <button
          aria-pressed={shuffled}
          className="chip ml-auto"
          onClick={() => {
            start(shuffled ? words.filter((w) => deck.includes(w)) : shuffle(deck))
            setShuffled(!shuffled)
          }}
        >
          隨機排列
        </button>
      </div>

      {word ? (
        <>
          <Card key={`${mode}:${word.id}:${position}`} mode={mode} word={word} pool={pool} onAnswer={answer} onNext={() => go(1)} />
          <nav className="flex justify-between" aria-label="切換單字">
            <button className="btn btn-quiet" disabled={position === 0} onClick={() => go(-1)}>上一張</button>
            <button className="btn btn-quiet" onClick={() => go(1)}>{results[word.id] ? '下一張' : '先跳過'}</button>
          </nav>
        </>
      ) : (
        <Summary deck={deck} results={results} onRetry={start} onExit={onExit} />
      )}
    </div>
  )
}

interface CardProps {
  mode: Mode
  word: StudyWord
  pool: StudyWord[]
  onAnswer: (rating: Rating, source: 'card' | 'quiz') => void
  onNext: () => void
}

function Card(props: CardProps) {
  if (props.mode === 'listen') return <ListenCard {...props} />
  if (props.mode === 'spell') return <SpellCard {...props} />
  return <FlipCard {...props} />
}

function FlipCard({ mode, word, onAnswer, onNext }: CardProps) {
  const { view } = useStudy()
  const [flipped, setFlipped] = useState(false)
  const today = taipeiDate()
  const progress = view.progress.get(word.id)
  const rate = (rating: Rating) => {
    onAnswer(rating, 'card')
    onNext()
  }

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (isTyping(event.target) || event.ctrlKey || event.metaKey || event.altKey || event.repeat) return
      // 焦點在按鈕上時，空白鍵交給按鈕自己處理
      if (event.key === ' ' && !(event.target instanceof HTMLButtonElement)) {
        event.preventDefault()
        setFlipped((f) => !f)
      }
      if (flipped && ['1', '2', '3', '4'].includes(event.key)) rate(Number(event.key) as Rating)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  return (
    <div className="grid gap-4">
      <div className="flip" data-flipped={flipped}>
        <button className="flip-face card" inert={flipped} onClick={() => setFlipped(true)}>
          {mode === 'en-zh' ? (
            <span className="font-en text-4xl font-semibold sm:text-5xl" lang="en">{word.word}</span>
          ) : (
            <span className="text-3xl font-bold sm:text-4xl">{word.zh}</span>
          )}
          {word.pos && <span className="font-en text-ink-2">{word.pos}</span>}
          <span className="text-sm text-ink-2">點一下看答案</span>
        </button>
        <div className="flip-face flip-back card" inert={!flipped}>
          <div className="flex w-full items-start gap-1">
            <div className="grow text-left">
              <p className="font-en text-3xl font-semibold" lang="en">{word.word}</p>
              <p className="font-en text-ink-2">{[word.ipa, word.pos].filter(Boolean).join('　')}</p>
              <p className="mt-1 text-2xl font-bold">{word.zh}</p>
            </div>
            <SpeakButton text={word.word} />
            <FavoriteButton word={word} />
          </div>
          <div className="w-full"><WordDetails word={word} /></div>
          <button className="text-sm text-brand underline underline-offset-4" onClick={() => setFlipped(false)}>翻回正面</button>
        </div>
      </div>
      {flipped ? (
        <div className="rate-bar" role="group" aria-label="你對這個單字的熟悉程度">
          {RATINGS.map(([rating, label, color]) => (
            <button key={rating} className="card grid justify-items-center px-1 py-2 hover:bg-surface-2 sm:py-3" onClick={() => rate(rating)}>
              <span className={`font-bold sm:text-lg ${color}`}>{label}</span>
              <span className="text-sm text-ink-2">{dueLabel(applyReview(progress, word.id, rating, today).due_on, today)}</span>
            </button>
          ))}
        </div>
      ) : (
        <button className="btn btn-primary" onClick={() => setFlipped(true)}>看答案</button>
      )}
    </div>
  )
}

function Verdict({ correct, word, onNext }: { correct: boolean; word: StudyWord; onNext: () => void }) {
  const next = useRef<HTMLButtonElement>(null)
  useEffect(() => next.current?.focus(), [])
  return (
    <div className="card grid gap-4 p-5">
      <div className="flex items-start gap-1">
        <div className="grow" role="status">
          <p className={`font-bold ${correct ? 'text-good' : 'text-bad'}`}>{correct ? '答對了' : '答錯了，明天會再複習'}</p>
          <p className="font-en text-2xl font-semibold" lang="en">{word.word}</p>
          <p className="font-en text-ink-2">{[word.ipa, word.pos].filter(Boolean).join('　')}</p>
          <p className="text-xl font-bold">{word.zh}</p>
        </div>
        <SpeakButton text={word.word} />
        <FavoriteButton word={word} />
      </div>
      <WordDetails word={word} />
      <button ref={next} className="btn btn-primary" onClick={onNext}>下一張</button>
    </div>
  )
}

function ListenCard({ word, pool, onAnswer, onNext }: CardProps) {
  const choices = useMemo(() => buildChoices(word, pool), [word.id])
  const [picked, setPicked] = useState<string | null>(null)
  useEffect(() => speak(word.word), [word.word])

  const pick = (zh: string) => {
    setPicked(zh)
    onAnswer(zh === word.zh ? 3 : 1, 'quiz')
  }
  if (picked !== null) return <Verdict correct={picked === word.zh} word={word} onNext={onNext} />
  return (
    <div className="card grid gap-5 p-6">
      <div className="flex flex-wrap items-center justify-center gap-2">
        <button className="btn btn-primary" onClick={() => speak(word.word)}>再聽一次</button>
        <SlowToggle />
      </div>
      <div className="grid gap-2 sm:grid-cols-2" role="group" aria-label="選出聽到的單字意思">
        {choices.map((zh) => (
          <button key={zh} className="btn btn-quiet min-h-14 text-lg" onClick={() => pick(zh)}>{zh}</button>
        ))}
      </div>
    </div>
  )
}

function SpellCard({ word, onAnswer, onNext }: CardProps) {
  const [result, setResult] = useState<{ input: string; correct: boolean } | null>(null)
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const input = String(new FormData(event.currentTarget).get('spelling'))
    if (!input.trim()) return
    const correct = spellingMatches(input, word.word)
    setResult({ input, correct })
    onAnswer(correct ? 3 : 1, 'quiz')
  }
  if (result)
    return (
      <div className="grid gap-3">
        {!result.correct && <p className="text-ink-2">你寫的是 <span className="font-en text-bad" lang="en">{result.input}</span></p>}
        <Verdict correct={result.correct} word={word} onNext={onNext} />
      </div>
    )
  return (
    <form className="card grid gap-5 p-6" onSubmit={submit}>
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-2xl font-bold">{word.zh}</p>
          <p className="font-en text-ink-2">{word.pos}　{word.word[0]} 開頭，{word.word.length} 個字元</p>
        </div>
        <SpeakButton text={word.word} label="播放發音" />
      </div>
      <label className="grid gap-1.5">
        <span className="font-semibold">拼出英文</span>
        <input name="spelling" className="field font-en text-xl" lang="en" autoFocus autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false} />
      </label>
      <button className="btn btn-primary">檢查答案</button>
    </form>
  )
}

function Summary({ deck, results, onRetry, onExit }: {
  deck: StudyWord[]
  results: Record<string, Rating>
  onRetry: (words: StudyWord[]) => void
  onExit: () => void
}) {
  const weak = deck.filter((w) => (results[w.id] ?? 4) <= 2)
  const skipped = deck.filter((w) => !results[w.id])
  return (
    <section className="card grid gap-4 p-6" aria-labelledby="done">
      <h2 id="done" className="text-2xl font-bold">這一輪完成了</h2>
      <p>
        練習了 {deck.length - skipped.length} 個單字，其中 {weak.length} 個還不熟
        {skipped.length > 0 && `，另外跳過了 ${skipped.length} 個`}。
      </p>
      <div className="flex flex-wrap gap-2">
        {weak.length > 0 && <button className="btn btn-primary" onClick={() => onRetry(weak)}>再練不熟的 {weak.length} 個</button>}
        {skipped.length > 0 && <button className="btn btn-quiet" onClick={() => onRetry(skipped)}>練跳過的 {skipped.length} 個</button>}
        <button className="btn btn-quiet" onClick={onExit}>結束</button>
      </div>
    </section>
  )
}
