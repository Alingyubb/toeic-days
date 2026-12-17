import { describe, expect, it } from 'vitest'
import { loadContent } from '../scripts/content-files'
import type { DayContent } from '../src/content/types'
import { validateAll, validateContent } from '../src/content/validate'
import { currentDay, dayKind } from '../src/lib/curriculum'

const content = loadContent()
const { days } = content

describe('教材', () => {
  it('全部通過檢查', () => {
    expect(validateAll(content)).toEqual([])
  })

  const broken = (change: (day: DayContent) => void) => {
    const copy = structuredClone(days[0]!)
    change(copy)
    return validateContent([copy]).join('\n')
  }
  it.each<[string, (day: DayContent) => void, string]>([
    ['正解超出選項', (d) => { d.practice[0]!.answer = 9 }, '正解不在選項內'],
    ['選項重複', (d) => { d.practice[0]!.options[0] = d.practice[0]!.options[1]! }, '選項重複'],
    ['id 重複', (d) => { d.words[1]!.id = d.words[0]!.id }, '重複'],
    ['待補內容', (d) => { d.goal = '待補' }, '含有待補內容'],
    ['例句沒有用到單字', (d) => { d.words[0]!.example.en = 'It is sunny.' }, '例句沒有用到這個單字'],
    ['套版例句', (d) => {
      d.words[0]!.example.en = 'The manager discussed the name.'
      d.words[1]!.example.en = 'The manager discussed the person.'
    }, '同一個套版'],
    ['Part 1 沒有圖片', (d) => { d.listening[0]!.part = 1 }, 'Part 1 需要圖片'],
  ])('抓得到：%s', (_name, change, message) => {
    expect(broken(change)).toContain(message)
  })
})

describe('課程編排', () => {
  const all = Array.from({ length: 60 }, (_, i) => dayKind(i + 1))
  const count = (kind: string) => all.filter((k) => k === kind).length

  it('48 天新課程、6 次週測、2 次半套、2 次完整模考、2 天考前複習', () => {
    expect([count('lesson'), count('checkpoint'), count('half-mock'), count('full-mock'), count('final-review')])
      .toEqual([48, 6, 2, 2, 2])
  })
  it('目前 Day 是最小的未完成日', () => {
    expect(currentDay(new Set())).toBe(1)
    expect(currentDay(new Set([1, 2, 5]))).toBe(3)
    expect(currentDay(new Set(all.map((_, i) => i + 1)))).toBeNull()
  })
})
