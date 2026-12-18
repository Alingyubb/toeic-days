import { loadContent } from './content-files.ts'
import { listeningTrack, sentenceTrack, trackPath, type Line } from '../src/lib/tracks.ts'

export function courseTracks() {
  const { days, tests, part1, basics, books } = loadContent([], { drafts: false })
  const tracks = new Map<string, Line[]>()
  const add = (lines: Line[]) => tracks.set(trackPath(lines), lines)
  for (const word of [...days, ...books].flatMap((source) => source.words)) {
    add(sentenceTrack(word.word))
    add(sentenceTrack(word.example.en))
  }
  for (const day of days) {
    for (const point of day.grammar.points) for (const example of point.examples) add(sentenceTrack(example.en))
  }
  for (const set of [...days.flatMap((d) => d.listening), ...tests.flatMap((t) => t.listening), ...part1, ...basics])
    add(listeningTrack({ part: set.part, script: set.script, options: set.questions[0]!.options }))
  return tracks
}
