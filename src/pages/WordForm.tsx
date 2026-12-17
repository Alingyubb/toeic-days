import { useEffect, useRef, useState, type FormEvent } from 'react'
import { CATEGORIES } from '@/content/types'
import type { CustomRow } from '@/data/outbox'
import { useStudy } from '@/data/StudyProvider'

const POS = ['n.', 'v.', 'adj.', 'adv.', 'prep.', 'conj.', 'pron.', 'phr.']

/** row 為 null 時是新增 */
export function WordForm({ row, onClose, onCreated }: { row: CustomRow | null; onClose: () => void; onCreated: (word: string) => void }) {
  const { record } = useStudy()
  const dialog = useRef<HTMLDialogElement>(null)
  const [confirming, setConfirming] = useState(false)
  useEffect(() => dialog.current?.showModal(), [])

  const save = (next: CustomRow) => {
    if (record({ kind: 'custom', row: next })) {
      if (!row) onCreated(next.word)
      onClose()
    }
  }
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const text = (name: string) => String(form.get(name) ?? '').trim()
    save({
      id: row?.id ?? crypto.randomUUID(),
      word: text('word'),
      meaning_zh: text('meaning_zh'),
      pos: text('pos') || null,
      ipa: text('ipa') || null,
      example_en: text('example_en') || null,
      example_zh: text('example_zh') || null,
      collocations: text('collocations').split(/[,，;；\n]/).map((c) => c.trim()).filter(Boolean),
      category: text('category') || null,
      difficulty: Number(text('difficulty')) || null,
      updated_at: new Date().toISOString(),
      deleted_at: null,
    })
  }

  return (
    <dialog ref={dialog} onClose={onClose} className="card m-auto w-[min(36rem,calc(100vw-2rem))] p-6 text-ink backdrop:bg-black/50" aria-labelledby="word-form">
      <form onSubmit={submit} className="grid gap-4">
        <h2 id="word-form" className="text-xl font-bold">{row ? '編輯單字' : '新增單字'}</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="grid gap-1"><span className="font-semibold">英文（必填）</span>
            <input className="field font-en" name="word" lang="en" required pattern=".*\S.*" maxLength={80} defaultValue={row?.word} autoCapitalize="none" /></label>
          <label className="grid gap-1"><span className="font-semibold">中文（必填）</span>
            <input className="field" name="meaning_zh" required pattern=".*\S.*" maxLength={200} defaultValue={row?.meaning_zh} /></label>
          <label className="grid gap-1"><span className="font-semibold">詞性</span>
            <select className="field" name="pos" defaultValue={row?.pos ?? ''}>
              <option value="">未設定</option>{POS.map((p) => <option key={p}>{p}</option>)}
            </select></label>
          <label className="grid gap-1"><span className="font-semibold">音標</span>
            <input className="field font-en" name="ipa" defaultValue={row?.ipa ?? ''} /></label>
          <label className="grid gap-1"><span className="font-semibold">分類</span>
            <select className="field" name="category" defaultValue={row?.category ?? ''}>
              <option value="">未分類</option>{Object.entries(CATEGORIES).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
            </select></label>
          <label className="grid gap-1"><span className="font-semibold">難易度</span>
            <select className="field" name="difficulty" defaultValue={row?.difficulty ?? ''}>
              <option value="">未設定</option>{[1, 2, 3, 4, 5].map((n) => <option key={n}>{n}</option>)}
            </select></label>
        </div>
        <label className="grid gap-1"><span className="font-semibold">英文例句</span>
          <input className="field font-en" name="example_en" lang="en" defaultValue={row?.example_en ?? ''} /></label>
        <label className="grid gap-1"><span className="font-semibold">例句中文</span>
          <input className="field" name="example_zh" defaultValue={row?.example_zh ?? ''} /></label>
        <label className="grid gap-1"><span className="font-semibold">搭配詞</span>
          <input className="field font-en" name="collocations" defaultValue={row?.collocations.join(', ')} />
          <span className="text-sm text-ink-2">有多個時用逗號分開</span></label>
        <div className="flex flex-wrap gap-2">
          <button className="btn btn-primary">{row ? '儲存' : '新增單字'}</button>
          <button type="button" className="btn btn-quiet" onClick={onClose}>取消</button>
          {row && (
            <button
              type="button"
              className="btn ml-auto text-bad"
              onClick={() => (confirming ? save({ ...row, deleted_at: new Date().toISOString() }) : setConfirming(true))}
            >
              {confirming ? '再按一次就刪除' : '刪除'}
            </button>
          )}
        </div>
      </form>
    </dialog>
  )
}
