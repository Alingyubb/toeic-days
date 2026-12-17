import { useDeferredValue, useState } from 'react'
import { Link } from 'react-router-dom'
import { FavoriteButton, SpeakButton, WordDetails } from '@/components/WordParts'
import { customIdOf } from '@/content/catalog'
import { CATEGORIES } from '@/content/types'
import type { CustomRow } from '@/data/outbox'
import { useStudy } from '@/data/StudyProvider'
import { download } from '@/lib/download'
import { taipeiDate } from '@/lib/srs'
import { searchWords, selectSet, SETS, toCsv, type SetKey } from '@/study/sets'
import { WordForm } from './WordForm'

const PAGE = 60

export function Library() {
  const { view, words } = useStudy()
  const today = taipeiDate()
  const [set, setSet] = useState<SetKey>('all')
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState('')
  const [limit, setLimit] = useState(PAGE)
  const [editing, setEditing] = useState<{ row: CustomRow | null } | null>(null)
  const found = searchWords(selectSet(set, words, view, today), useDeferredValue(query), category)


  return (
    <div className="grid gap-5">
      <header className="flex flex-wrap items-center gap-2">
        <h1 className="grow text-3xl font-bold">單字庫</h1>
        <button className="btn btn-quiet" disabled={found.length === 0} onClick={() => download(`單字庫-${SETS[set]}-${today}.csv`, toCsv(found, view), 'text/csv')}>匯出 CSV</button>
        <button className="btn btn-primary" onClick={() => setEditing({ row: null })}>新增單字</button>
      </header>
      <div role="group" aria-label="單字分類" className="flex flex-wrap gap-1.5">
        {(Object.keys(SETS) as SetKey[]).map((key) => (
          <button key={key} className="chip chip-filled" aria-pressed={set === key} onClick={() => { setSet(key); setLimit(PAGE) }}>
            {SETS[key]} <span className="font-en tabular-nums">{selectSet(key, words, view, today).length}</span>
          </button>
        ))}
      </div>
      <div className="grid gap-2 sm:grid-cols-[1fr_12rem]">
        <input className="field" type="search" aria-label="搜尋英文或中文" placeholder="搜尋英文或中文" value={query} onChange={(e) => setQuery(e.target.value)} />
        <select className="field" aria-label="情境分類" value={category} onChange={(e) => setCategory(e.target.value)}>
          <option value="">所有情境</option>
          {Object.entries(CATEGORIES).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select>
      </div>

      {found.length === 0 ? (
        <div className="card grid justify-items-start gap-3 p-6">
          <p>{query || category ? '沒有符合條件的單字，換個關鍵字或分類試試。' : `「${SETS[set]}」目前沒有單字。`}</p>
          {set === 'learned' && !query && !category && <Link className="btn btn-primary" to="/cards">開始學單字</Link>}
        </div>
      ) : (
        <ul className="grid gap-2">
          {found.slice(0, limit).map((word) => {
            const p = view.progress.get(word.id)
            const customId = customIdOf(word)
            return (
              <li key={word.id} className="card flex items-start gap-1 p-2 pl-4">
                <details className="min-w-0 grow">
                  <summary className="flex min-h-11 cursor-pointer flex-wrap items-baseline gap-x-3 py-1.5">
                    <span className="font-en text-lg font-semibold" lang="en">{word.word}</span>
                    <span className="font-en text-sm text-ink-2">{word.pos}</span>
                    <span>{word.zh}</span>
                    {p && <span className="ml-auto text-sm text-ink-2">{p.due_on <= today ? '今天要複習' : `${p.due_on.slice(5).replace('-', '/')} 複習`}</span>}
                  </summary>
                  <div className="grid gap-3 pb-3">
                    {word.ipa && <p className="font-en text-ink-2">{word.ipa}</p>}
                    <WordDetails word={word} />
                    {p && (
                      <p className="text-sm text-ink-2">
                        答對 {p.correct_count} 次，答錯 {p.wrong_count} 次。首次學習 {p.first_learned_on}，最後複習 {p.last_reviewed_on}。
                      </p>
                    )}
                    {customId && (
                      <button className="btn btn-quiet justify-self-start" onClick={() => setEditing({ row: view.custom.find((row) => row.id === customId) ?? null })}>
                        編輯
                      </button>
                    )}
                  </div>
                </details>
                <SpeakButton text={word.word} />
                <FavoriteButton word={word} />
              </li>
            )
          })}
        </ul>
      )}
      {found.length > limit && (
        <button className="btn btn-quiet justify-self-center" onClick={() => setLimit(limit + PAGE)}>顯示更多（還有 {found.length - limit} 個）</button>
      )}
      {editing && <WordForm row={editing.row} onCreated={(word) => {
        setSet('custom')
        setCategory('')
        setQuery(word)
        setLimit(PAGE)
      }} onClose={() => setEditing(null)} />}
    </div>
  )
}
