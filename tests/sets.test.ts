import { describe, expect, it } from 'vitest'
import type { StudyWord } from '../src/content/catalog'
import type { StudyView } from '../src/data/store'
import type { WordProgress } from '../src/lib/srs'
import { buildChoices, searchWords, selectSet, spellingMatches, toCsv, type SetKey } from '../src/study/sets'

const TODAY = '2026-12-20'
const word = (id: string, extra: Partial<StudyWord> = {}): StudyWord => ({
  id, word: id, zh: `中文${id}`, pos: 'n.', ipa: null, example: null, collocations: [], usage: null, note: null, category: 'office', difficulty: 1, day: 1, ...extra,
})
const progress = (word_id: string, extra: Partial<WordProgress> = {}): WordProgress => ({
  word_id, level: 3, last_rating: 3, correct_count: 3, wrong_count: 0,
  first_learned_on: '2026-12-01', last_reviewed_on: '2026-12-10', due_on: '2026-12-25', ...extra,
})
const words = ['new', 'today', 'overdue', 'due', 'weak', 'wrong', 'mastered', 'custom:1'].map((id) => word(id))
const view: StudyView = {
  progress: new Map([
    progress('today', { first_learned_on: TODAY, level: 2 }),
    progress('overdue', { due_on: '2026-12-15' }),
    progress('due', { due_on: TODAY }),
    progress('weak', { last_rating: 2 }),
    progress('wrong', { wrong_count: 2, correct_count: 3 }),
    progress('mastered', { level: 4 }),
  ].map((p) => [p.word_id, p])),
  favorites: new Set(['new']),
  custom: [],
  tasks: new Map(),
  completedDays: new Set(),
  mistakes: [],
  badges: new Map(),
  profile: { display_name: '測試', daily_minutes: 90, share_scores: true },
  goals: [],
}

describe('單字庫分類', () => {
  it.each<[SetKey, string[]]>([
    ['learned', ['today', 'overdue', 'due', 'weak', 'wrong', 'mastered']],
    ['today', ['today']],
    ['history', ['overdue', 'due', 'weak', 'wrong', 'mastered']],
    ['due', ['overdue', 'due']],
    ['favorites', ['new']],
    ['weak', ['weak']],
    ['wrong', ['wrong']],
    ['mastered', ['mastered']],
    ['custom', ['custom:1']],
  ])('%s', (set, expected) => {
    expect(selectSet(set, words, view, TODAY).map((w) => w.id)).toEqual(expected)
  })
  it('可以用英文或中文搜尋，並搭配情境篩選', () => {
    const list = [word('Office', { zh: '辦公室' }), word('menu', { zh: '菜單', category: 'dining' })]
    expect(searchWords(list, ' OFF ', '').map((w) => w.id)).toEqual(['Office'])
    expect(searchWords(list, '菜', '').map((w) => w.id)).toEqual(['menu'])
    expect(searchWords(list, '', 'dining').map((w) => w.id)).toEqual(['menu'])
  })
})

describe('練習', () => {
  it('聽發音的選項排除近義字和同音同字的其他詞性', () => {
    const target = word('a', { word: 'purchase', zh: '購買', avoid: ['b'] })
    const pool = [target, word('b', { zh: '採購' }), word('c', { word: 'purchase', zh: '採購品' }), word('d', { zh: '書桌' })]
    expect(buildChoices(target, pool).sort()).toEqual(['書桌', '購買'].sort())
  })
  it('四個選項不重複，而且一定包含正解', () => {
    const pool = [word('a', { zh: '相同' }), word('b', { zh: '相同' }), word('c'), word('d'), word('e'), word('f')]
    for (let i = 0; i < 50; i++) {
      const choices = buildChoices(pool[0]!, pool)
      expect(choices).toContain('相同')
      expect(new Set(choices).size).toBe(4)
    }
  })
  it('拼字忽略大小寫和多餘空白，但不接受錯字', () => {
    expect(spellingMatches('  Floor   Plan ', 'floor plan')).toBe(true)
    expect(spellingMatches('flor plan', 'floor plan')).toBe(false)
  })
})

describe('匯出 CSV', () => {
  it('處理引號、逗號，並避免內容被 Excel 當成公式', () => {
    const csv = toCsv([word('x', { word: '=SUM(A1)', zh: '說「"好"」, 逗號' })], view)
    expect(csv.startsWith('﻿')).toBe(true)
    expect(csv).toContain(`"'=SUM(A1)"`)
    expect(csv).toContain('"說「""好""」, 逗號"')
  })
})
