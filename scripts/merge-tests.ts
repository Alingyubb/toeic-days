/** 把 .build/test-parts 裡分開撰寫的片段合併成 content/tests/day-XX.json：npm run merge:tests */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import type { TestContent, TestPartFile } from '../src/content/types.ts'
import { dayFile, loadContent } from './content-files.ts'

const PARTS = new URL('../.build/test-parts/', import.meta.url)
const OUT = new URL('../content/tests/', import.meta.url)
mkdirSync(OUT, { recursive: true })

for (const plan of loadContent([0]).testPlan) {
  const paths = plan.parts.map((part) => new URL(dayFile(plan.day).replace('.json', `-${part.id}.json`), PARTS))
  const missing = paths.filter((path) => !existsSync(path))
  if (missing.length > 0) {
    console.log(`Day ${plan.day}：還缺 ${missing.length} 個片段，略過`)
    continue
  }
  const files = paths.map((path) => JSON.parse(readFileSync(path, 'utf8')) as TestPartFile)
  const byPart = (a: { part: number }, b: { part: number }) => a.part - b.part
  const test: TestContent = {
    day: plan.day,
    title: plan.title,
    goal: plan.goal,
    listening: files.flatMap((f) => f.listening).sort(byPart),
    practice: files.flatMap((f) => f.practice),
    reading: files.flatMap((f) => f.reading).sort(byPart),
  }
  writeFileSync(new URL(dayFile(plan.day), OUT), JSON.stringify(test, null, 2) + '\n')
  console.log(`Day ${plan.day}：已合併 ${files.length} 個片段`)
}
