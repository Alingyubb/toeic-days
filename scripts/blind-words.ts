/**
 * 單字的蒙眼稽核：稽核者只看到單字和詞性，自己寫出音標和中文，再和教材比對。
 *   npm run -s blind:words -- show <第幾批>/<總批數>
 *   npm run -s blind:words -- check <第幾批>/<總批數> <作答檔>
 * 作答檔是 JSON 物件：{"w-work-v": ["/wɝːk/", "工作"]}
 */
import { readFileSync } from 'node:fs'
import { loadContent } from './content-files.ts'

const [mode, range = '', answerPath] = process.argv.slice(2)
const [index, total] = range.split('/').map(Number)
if ((mode !== 'show' && mode !== 'check') || !index || !total) throw new Error('用法：blind:words show 1/12，或 blind:words check 1/12 <作答檔>')

const all = loadContent().days.flatMap((day) => day.words.map((word) => ({ ...word, day: day.day })))
const size = Math.ceil(all.length / total)
const words = all.slice((index - 1) * size, index * size)

const VOWELS = /[aeiouæɑɒɔəɚɛɜɝɪʊʌ]/
/** 消除不同字典的標法差異，只留下會影響發音的部分 */
function normalize(ipa: string) {
  let text = ipa
    .replace(/[/[\]().ˌːˑ‿ \u0329\u032F\u0361]/g, '')
    .replace(/ɹ|r/g, 'r').replace(/ɡ/g, 'g').replace(/ʧ/g, 'tʃ').replace(/ʤ/g, 'dʒ').replace(/ɾ|t̬/g, 't').replace(/ɫ/g, 'l')
    .replace(/ɜr|ɝr|ɜ|ɝ/g, 'ɚ').replace(/ər|ɚr/g, 'ɚ').replace(/əʊ/g, 'oʊ').replace(/ɛ/g, 'e').replace(/[ɔɒ]/g, 'ɑ').replace(/ʌ/g, 'ə').replace(/j?u/g, 'u')
    .replace(/i(?![aeɪ])/g, 'ɪ').replace(/ɪɪ/g, 'ɪ')
  // 主重音改用「第幾個母音」表示，不受音節分界的標法影響
  const before = text.split('ˈ')[0]!
  const stress = text.includes('ˈ') ? [...before].filter((c) => VOWELS.test(c)).length : 0
  text = text.replace(/ˈ/g, '').replace(/ə(?=[lnm])/g, '')
  return { sounds: text, stress }
}

if (mode === 'show') {
  for (const w of words) console.log(`${w.id}\t${w.word}\t${w.pos}`)
} else {
  const answers = JSON.parse(readFileSync(answerPath!, 'utf8')) as Record<string, [string, string]>
  const missing = words.filter((w) => !answers[w.id])
  let different = 0
  for (const w of words) {
    const answer = answers[w.id]
    if (!answer) continue
    const [a, b] = [normalize(w.ipa), normalize(answer[0])]
    const issues = [...(a.sounds !== b.sounds ? ['音標不同'] : []), ...(a.stress !== b.stress ? ['重音位置不同'] : [])]
    if (issues.length > 0) different++
    console.log(`${w.id}\tDay ${w.day}\t${issues.length > 0 ? `⚠ ${issues.join('、')}：教材 ${w.ipa}，你寫 ${answer[0]}` : '音標一致'}\t中文：教材「${w.zh}」，你寫「${answer[1]}」\t例句：${w.example.en}`)
  }
  console.log(`\n共 ${words.length} 字，音標不同 ${different}，未作答 ${missing.length}${missing.length > 0 ? `：${missing.map((w) => w.id).join(', ')}` : ''}`)
}
