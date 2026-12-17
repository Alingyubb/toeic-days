/**
 * 檢查教材
 *   npm run check:content                     檢查全部
 *   npm run check:content -- 2 3              只列出指定日期的問題
 *   npm run check:content -- --part <檔案>    檢查測驗片段
 */
import { readFileSync } from 'node:fs'
import { validateAll, validateTestPart } from '../src/content/validate.ts'
import type { TestPartFile } from '../src/content/types.ts'
import { loadContent } from './content-files.ts'

const args = process.argv.slice(2)
let problems: string[]
let label: string

if (args[0] === '--part') {
  const file = JSON.parse(readFileSync(args[1]!, 'utf8')) as TestPartFile
  problems = validateTestPart(file, loadContent([0]).testPlan)
  label = args[1]!
} else {
  const only = args.map(Number)
  if (only.some(Number.isNaN)) throw new Error(`看不懂的參數：${args.join(' ')}`)
  const content = loadContent(only)
  problems = validateAll(content).filter((p) => only.length === 0 || only.some((d) => p.startsWith(`Day ${d} `) || p.startsWith(`Day ${d}：`)))
  const existing = new Set([...content.days, ...content.tests].map((d) => d.day))
  for (const day of only) if (!existing.has(day)) problems.push(`Day ${day}：找不到教材檔案`)
  label = only.length > 0 ? `Day ${only.join('、')}` : `${content.days.length} 天課程、${content.tests.length} 份測驗`
}

for (const problem of problems) console.log(problem)
console.log(problems.length === 0 ? `通過：${label}` : `共 ${problems.length} 個問題`)
process.exitCode = problems.length === 0 ? 0 : 1
