/**
 * 蒙眼解題：校對者先在看不到答案的情況下作答，再和標準答案比對。
 *   npm run -s blind -- show <教材檔>               列出題目，不含答案、解析和中文翻譯
 *   npm run -s blind -- check <教材檔> <作答檔>     比對結果
 * 作答檔是 JSON 物件，例如 {"d02-g1": "B", "d02-l1-q1": "A"}
 */
import { readFileSync } from 'node:fs'
import type { DayContent, Question, TestPartFile } from '../src/content/types.ts'

const LETTERS = 'ABCD'
const [mode, path, answerPath] = process.argv.slice(2)
if ((mode !== 'show' && mode !== 'check') || !path) throw new Error('用法：blind show <教材檔>，或 blind check <教材檔> <作答檔>')

const file = JSON.parse(readFileSync(path, 'utf8')) as Partial<DayContent & TestPartFile>
const groups: { heading: string; context: string[]; questions: Question[] }[] = [
  { heading: '文法', context: [], questions: file.grammar?.questions ?? [] },
  { heading: 'Part 5', context: [], questions: file.practice ?? [] },
  ...(file.listening ?? []).map((s) => ({
    heading: `${s.id}　Part ${s.part}`,
    context: [...s.script.map((l) => `${l.speaker}: ${l.text}`), ...(s.graphic ? ['[圖表]', s.graphic] : []), ...(s.photo ? [`[照片] ${s.photo.alt}`] : [])],
    questions: s.questions,
  })),
  ...(file.reading ?? []).map((s) => ({
    heading: `${s.id}　Part ${s.part}`,
    context: s.documents.map((d) => `[${d.kind}]\n${d.text}`),
    questions: s.questions,
  })),
].filter((group) => group.questions.length > 0)

const format = (q: Question) => [`${q.id}  ${q.stem ?? ''}`.trimEnd(), ...q.options.map((o, i) => `   ${LETTERS[i]}. ${o}`)].join('\n')

if (mode === 'show') {
  for (const group of groups) console.log([`\n=== ${group.heading}`, ...group.context, ...group.questions.map(format)].join('\n'))
} else {
  if (!answerPath) throw new Error('缺少作答檔')
  const answers = JSON.parse(readFileSync(answerPath, 'utf8')) as Record<string, string>
  const all = groups.flatMap((group) => group.questions)
  const missing = all.filter((q) => !answers[q.id])
  const wrong = all.filter((q) => answers[q.id] && answers[q.id]!.trim().toUpperCase() !== LETTERS[q.answer])
  for (const q of wrong) console.log(`\n不一致 ${format(q)}\n   你的答案 ${answers[q.id]}，標準答案 ${LETTERS[q.answer]}\n   解析：${q.explain}`)
  if (missing.length > 0) console.log(`\n沒有作答：${missing.map((q) => q.id).join(', ')}`)
  console.log(`\n共 ${all.length} 題，一致 ${all.length - wrong.length - missing.length}，不一致 ${wrong.length}，未作答 ${missing.length}`)
  process.exitCode = wrong.length + missing.length === 0 ? 0 : 1
}
