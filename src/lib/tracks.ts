import type { ListeningSet } from '../content/types.ts'

export type Speaker = 'W1' | 'W2' | 'M1' | 'M2'
export interface Line {
  speaker: Speaker
  text: string
}

const LETTERS = ['A', 'B', 'C', 'D']

/** cyrb53：簡單、同步、碰撞機率極低的雜湊，網站和音檔工具共用 */
function hash(text: string): string {
  let a = 0xdeadbeef
  let b = 0x41c6ce57
  for (const char of text) {
    const code = char.codePointAt(0)!
    a = Math.imul(a ^ code, 2654435761)
    b = Math.imul(b ^ code, 1597334677)
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909)
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909)
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36).padStart(11, '0')
}

/** 多音字單獨播放時，依課程裡的詞性發音。 */
const pronunciations = new Map(Object.entries({
  use: 'jˈuːz', close: 'klˈoʊz', present: 'pɹɪzˈɛnt', resume: 'ɹˈɛzəmˌeɪ',
  graduate: 'ɡɹˈædʒuˌeɪt', update: 'ˌʌpdˈeɪt', refund: 'ɹˈiːfʌnd',
  transfer: 'tɹænsfˈɜː', transport: 'tɹænspˈɔːɹt', distribute: 'dɪstɹˈɪbjuːt',
  upgrade: 'ˌʌpɡɹˈeɪd', increase: 'ɪnkɹˈiːs', decrease: 'dɪkɹˈiːs', conduct: 'kəndˈʌkt',
}))

export const pronunciation = (lines: readonly Line[]) =>
  lines.length === 1 ? pronunciations.get(lines[0]!.text) : undefined

/** 檔名由內容決定：文字或說話者改變，就是另一個音檔，不會播到舊的內容 */
export function trackPath(lines: readonly Line[]): string {
  const key = hash(JSON.stringify(lines.map((line) => [line.speaker, line.text])) + (pronunciation(lines) ?? ''))
  return `audio/${key.slice(-2)}/${key}.mp3`
}

/** 單字、例句等單句發音 */
export const sentenceTrack = (text: string): Line[] => [{ speaker: 'W1', text }]

/**
 * 一組聽力實際要播放的內容：
 * Part 1 只念四個選項；Part 2 念問句，再由另一個人念三個選項；Part 3、4 只念對話或獨白。
 */
export function listeningTrack(set: Pick<ListeningSet, 'part' | 'script'> & { options: readonly string[] }): Line[] {
  const first = set.script[0]?.speaker ?? 'W1'
  if (set.part > 2) return set.script
  const voice = set.part === 1 ? first : first.startsWith('W') ? 'M1' : 'W1'
  const options = set.options.flatMap<Line>((text, i) => [{ speaker: voice, text: `${LETTERS[i]}.` }, { speaker: voice, text }])
  return set.part === 1 ? options : [...set.script, ...options]
}
