/** 草稿全部通過檢查後，搬進 content/days：npm run publish:content */
import { copyFileSync, existsSync, readdirSync, rmSync } from 'node:fs'
import { validateAll } from '../src/content/validate.ts'
import { loadContent } from './content-files.ts'

const DRAFTS = new URL('../.build/days/', import.meta.url)
const OUT = new URL('../content/days/', import.meta.url)
const problems = validateAll(loadContent())
if (problems.length > 0) {
  console.log(problems.join('\n'))
  console.log(`共 ${problems.length} 個問題，沒有發布任何檔案`)
  process.exit(1)
}
const files = existsSync(DRAFTS) ? readdirSync(DRAFTS).filter((file) => file.endsWith('.json')) : []
for (const file of files) {
  copyFileSync(new URL(file, DRAFTS), new URL(file, OUT))
  rmSync(new URL(file, DRAFTS))
}
console.log(`已發布 ${files.length} 天教材`)
