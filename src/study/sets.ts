import { customIdOf, type StudyWord } from '@/content/catalog'
import { CATEGORIES } from '@/content/types'
import type { StudyView } from '@/data/store'
import { MASTERED_LEVEL, type WordProgress } from '@/lib/srs'

export const SETS = {
  all: '全部單字',
  learned: '全部已學',
  today: '今日單字',
  history: '歷史學習',
  due: '今日待複習',
  favorites: '收藏',
  weak: '不熟悉',
  wrong: '經常答錯',
  mastered: '已熟悉',
  custom: '我新增的',
} as const
export type SetKey = keyof typeof SETS

export const isSetKey = (value: string): value is SetKey => Object.hasOwn(SETS, value)

function matches(set: SetKey, word: StudyWord, p: WordProgress | undefined, view: StudyView, today: string): boolean {
  if (set === 'all') return true
  if (set === 'favorites') return view.favorites.has(word.id)
  if (set === 'custom') return customIdOf(word) !== null
  if (!p) return false
  switch (set) {
    case 'learned': return true
    case 'today': return p.first_learned_on === today
    case 'history': return p.first_learned_on < today
    case 'due': return p.due_on <= today
    case 'weak': return p.last_rating <= 2 || p.level === 1
    // 錯 2 次以上，而且錯的比例不低於四成
    case 'wrong': return p.wrong_count >= 2 && p.wrong_count / (p.wrong_count + p.correct_count) >= 0.4
    case 'mastered': return p.level >= MASTERED_LEVEL
  }
}

export function selectSet(set: SetKey, words: readonly StudyWord[], view: StudyView, today: string): StudyWord[] {
  const found = words.filter((word) => matches(set, word, view.progress.get(word.id), view, today))
  // 最早到期、最不熟的先複習
  if (set === 'due')
    found.sort((a, b) => {
      const x = view.progress.get(a.id)!
      const y = view.progress.get(b.id)!
      return x.due_on.localeCompare(y.due_on) || x.level - y.level
    })
  return found
}

export function searchWords(words: readonly StudyWord[], query: string, category: string): StudyWord[] {
  const q = query.trim().toLowerCase()
  return words.filter(
    (w) => (!category || w.category === category) && (!q || w.word.toLowerCase().includes(q) || w.zh.includes(q)),
  )
}

/** 給 Excel 開啟的 CSV：加上 BOM，並避免儲存格內容被當成公式執行 */
export function toCsv(words: readonly StudyWord[], view: StudyView): string {
  const cell = (value: string | number | null | undefined) => {
    const text = String(value ?? '')
    return `"${(/^[=+\-@\t\r]/.test(text) ? `'${text}` : text).replaceAll('"', '""')}"`
  }
  const header = ['英文', '詞性', '音標', '中文', '例句', '例句中文', '搭配詞', '分類', '難易度', '熟悉等級', '答對', '答錯', '首次學習', '最後複習', '下次複習']
  const rows = words.map((w) => {
    const p = view.progress.get(w.id)
    return [
      w.word, w.pos, w.ipa, w.zh, w.example?.en, w.example?.zh, w.collocations.map((c) => c.en).join('；'),
      w.category && CATEGORIES[w.category], w.difficulty, p?.level, p?.correct_count, p?.wrong_count,
      p?.first_learned_on, p?.last_reviewed_on, p?.due_on,
    ]
  })
  return '﻿' + [header, ...rows].map((row) => row.map(cell).join(',')).join('\r\n')
}

export function shuffle<T>(items: readonly T[]): T[] {
  const result = [...items]
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[result[i], result[j]] = [result[j]!, result[i]!]
  }
  return result
}

const meanings = (zh: string) => zh.split(/[、；，,;（）()／/…\s]+/).filter(Boolean)
const pairs = (text: string) => Array.from({ length: Math.max(text.length - 1, 0) }, (_, i) => text.slice(i, i + 2))

/** 意思太接近的字同時出現會有兩個正解，例如「影響」和「影響到」、「買」和「購買」 */
export function isConfusable(a: StudyWord, b: StudyWord): boolean {
  if (a.word.toLowerCase() === b.word.toLowerCase() || a.avoid?.includes(b.id)) return true
  return meanings(a.zh).some((x) => meanings(b.zh).some((y) => x.includes(y) || y.includes(x) || pairs(x).some((pair) => y.includes(pair))))
}

/** 四選一的中文選項；中文相同的字不會同時出現 */
export function buildChoices(word: StudyWord, pool: readonly StudyWord[]): string[] {
  const others = [...new Set(pool.filter(w => !isConfusable(word, w)).map((w) => w.zh))].filter((zh) => zh !== word.zh)
  return shuffle([word.zh, ...shuffle(others).slice(0, 3)])
}

export const spellingMatches = (input: string, word: string): boolean => {
  const normalize = (text: string) => text.trim().toLowerCase().replace(/\s+/g, ' ').replace(/[’‘]/g, "'")
  return normalize(input) === normalize(word)
}
