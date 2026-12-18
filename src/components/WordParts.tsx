import { CATEGORIES } from '@/content/types'
import type { StudyWord } from '@/content/catalog'
import { useStudy } from '@/data/StudyProvider'
import { useSyncExternalStore } from 'react'
import { canSpeak, isSlow, onSlowChange, setSlow, speak } from '@/lib/speech'

export function SpeakButton({ text, label = `播放 ${text} 的發音` }: { text: string; label?: string }) {
  if (!canSpeak) return null
  return (
    <button type="button" className="icon-btn" aria-label={label} title="播放發音" onClick={() => speak(text)}>
      <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M11 5 6 9H3v6h3l5 4zM15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13" />
      </svg>
    </button>
  )
}

/** 切換所有發音的速度，下次開啟也會記得 */
export function SlowToggle() {
  const slow = useSyncExternalStore(onSlowChange, isSlow)
  if (!canSpeak) return null
  return <button type="button" className="chip chip-filled" aria-pressed={slow} onClick={() => setSlow(!slow)}>慢速播放</button>
}

export function FavoriteButton({ word }: { word: StudyWord }) {
  const { view, record } = useStudy()
  const on = view.favorites.has(word.id)
  return (
    <button
      type="button"
      className={`icon-btn ${on ? 'text-warn' : ''}`}
      aria-pressed={on}
      aria-label={`收藏 ${word.word}`}
      title={on ? '取消收藏' : '加入收藏'}
      onClick={() => record({ kind: 'favorite', word_id: word.id, on: !on })}
    >
      <svg viewBox="0 0 24 24" className="size-5" fill={on ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2" strokeLinejoin="round" aria-hidden>
        <path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2L12 17.3l-5.6 2.9 1.1-6.2L3 9.6l6.2-.9z" />
      </svg>
    </button>
  )
}

/** 單字的完整說明：例句、搭配詞、情境 */
export function WordDetails({ word }: { word: StudyWord }) {
  return (
    <div className="grid gap-4 text-left">
      {word.example && (
        <div className="flex items-start gap-2">
          <div className="grow">
            <p className="font-en text-lg" lang="en">{word.example.en}</p>
            <p className="text-ink-2">{word.example.zh}</p>
          </div>
          <SpeakButton text={word.example.en} label="播放例句" />
        </div>
      )}
      {word.collocations.length > 0 && (
        <ul className="flex flex-wrap gap-2" aria-label="常見搭配詞">
          {word.collocations.map((c) => (
            <li key={c.en} className="rounded-lg bg-brand-soft px-3 py-1">
              <span className="font-en" lang="en">{c.en}</span>
              {c.zh && <span className="ml-2 text-ink-2">{c.zh}</span>}
            </li>
          ))}
        </ul>
      )}
      {word.note && <p className="rounded-lg bg-lilac-soft px-3 py-2">用法提醒：{word.note}</p>}
      {word.usage && <p className="text-ink-2">多益情境：{word.usage}</p>}
      <p className="text-sm text-ink-2">
        {[
          word.category && CATEGORIES[word.category],
          word.difficulty && `難易度 ${word.difficulty}／5`,
          word.day ? `Day ${word.day}` : word.book ?? '我新增的單字',
        ].filter(Boolean).join('　')}
      </p>
    </div>
  )
}
