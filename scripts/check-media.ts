import { existsSync, readFileSync, statSync } from 'node:fs'
import { loadContent } from './content-files.ts'
import { courseTracks } from './media.ts'

const root = new URL('../public/', import.meta.url)
const { part1 } = loadContent([], { drafts: false })
const credits: { file: string; license: string; page: string }[] =
  JSON.parse(readFileSync(new URL('../content/photo-credits.json', import.meta.url), 'utf8'))
const tracks = courseTracks()
const missing = [...tracks.keys()].filter(file => {
  const path = new URL(file, root)
  return !existsSync(path) || statSync(path).size < 1000
})
const invalid = part1.filter(item => {
  const photo = item.photo
  return !photo || !existsSync(new URL(photo.file, root)) ||
    !credits.some(c => c.file === photo.file && c.license && c.page.startsWith('https://'))
})
console.log(`照片與授權 ${part1.length - invalid.length}/${part1.length}，MP3 ${tracks.size - missing.length}/${tracks.size}`)
if (missing.length || invalid.length) {
  console.error('缺少或不完整的素材（前 10 筆）', [...invalid.map(item => item.id), ...missing].slice(0, 10))
  process.exitCode = 1
}
