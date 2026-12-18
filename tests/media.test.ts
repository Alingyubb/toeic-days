import { expect, it } from 'vitest'
import { loadContent } from '../scripts/content-files'
import { buildIndex } from '../scripts/vite-course'
import { listeningTrack, pronunciation, sentenceTrack, trackPath } from '../src/lib/tracks'

const content = loadContent([], { drafts: false })
const course = buildIndex(content)

it('60 天教材完整，個人清單和課程單字數量正確', () => {
  const days = [...course.days, ...course.tests, ...course.finalReview]
  expect(days.map(d => d.day).sort((a,b) => a-b)).toEqual(Array.from({ length: 60 }, (_, i) => i + 1))
  expect(course.days.flatMap(d => d.words)).toHaveLength(1437)
  expect(course.lists.flatMap(l => l.wordIds)).toHaveLength(630)
  expect(content.part1).toHaveLength(75)
  const ids = new Set([...course.days, ...course.books].flatMap(d => d.words).map(w => w.id))
  const yellow = course.books.find(b => b.id === 'yellow')!
  expect(yellow.sections.map(s => [s.no, s.wordIds.length])).toEqual([[1, 40], [2, 40]])
  expect(yellow.sections.flatMap(s => s.wordIds).filter(id => !ids.has(id))).toEqual([])
})

it.each([[42, 50], [49, 50], [54, 100], [58, 100]])('Day %i 的聽力與閱讀題數都正確', (day, count) => {
  const { practice, parts } = course.tests.find(t => t.day === day)!.counts
  const sum = (...ids: number[]) => ids.reduce((n, id) => n + (parts[id] ?? 0), 0)
  expect(sum(1,2,3,4)).toBe(count)
  expect(practice + sum(6,7)).toBe(count)
})

it('照片題只念四個選項，應答題問答換人', () => {
  for (const set of content.part1) {
    const options = set.questions[0]!.options
    const track = listeningTrack({ ...set, options })
    expect(track.filter((_, i) => i % 2).map(l => l.text)).toEqual(options)
    expect(track).toHaveLength(8)
  }
  const set = content.days.flatMap(d => d.listening).find(s => s.part === 2)!
  const track = listeningTrack({ ...set, options: set.questions[0]!.options })
  expect(track[0]!.speaker[0]).not.toBe(track[1]!.speaker[0])
  expect(trackPath(track)).not.toBe(trackPath(set.script))
  expect(pronunciation(sentenceTrack('resume'))).toBe('ɹˈɛzəmˌeɪ')
})
