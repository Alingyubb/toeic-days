import { sentenceTrack, trackPath, type Line, type Speaker } from './tracks'
export type { Speaker } from './tracks'

const synthesis = typeof window !== 'undefined' && 'speechSynthesis' in window
export const canSpeak = synthesis || typeof Audio !== 'undefined'
let playing: HTMLAudioElement | undefined

/** 慢速播放的設定存在這台裝置，模考固定用正常速度 */
const SLOW_RATE = 0.75
const listeners = new Set<() => void>()
let slow = false
try {
  slow = localStorage.getItem('slow-audio') === '1'
} catch {
  // 無法讀取時用正常速度
}
export const isSlow = () => slow
export function onSlowChange(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}
export function setSlow(next: boolean): void {
  slow = next
  if (playing) playing.playbackRate = next ? SLOW_RATE : 1
  try {
    localStorage.setItem('slow-audio', next ? '1' : '0')
  } catch {
    // 無痕模式可能禁止寫入，只在本次開啟期間有效
  }
  for (const listener of listeners) listener()
}

const FEMALE = /female|zira|jenny|aria|samantha|susan|hazel|karen|moira|tessa|google us english/i
const MALE = /\bmale|david|mark|guy|alex|daniel|george|james/i

function utter(text: string, speaker: Speaker | undefined, slowly: boolean): SpeechSynthesisUtterance {
  const utterance = new SpeechSynthesisUtterance(text)
  utterance.lang = 'en-US'
  utterance.rate = slowly ? 0.65 : 0.9
  const voices = speechSynthesis.getVoices().filter((v) => v.lang.startsWith('en'))
  const us = voices.filter((v) => v.lang.replace('_', '-') === 'en-US')
  const wanted = speaker?.startsWith('M') ? MALE : FEMALE
  const matching = speaker ? voices.filter((v) => wanted.test(v.name)) : us
  utterance.voice = matching[speaker?.endsWith('2') ? matching.length - 1 : 0] ?? us[0] ?? voices[0] ?? null
  // 裝置只有一種聲音時，用音高區分說話者
  if (speaker && matching.length === 0) utterance.pitch = speaker.startsWith('M') ? 0.7 : 1.2
  return utterance
}

export function speak(text: string): void {
  speakLines(sentenceTrack(text))
}

export function speakLines(lines: readonly Line[], slowly = slow): void {
  stopSpeaking()
  const fallback = () => {
    if (synthesis) for (const line of lines) speechSynthesis.speak(utter(line.text, line.speaker, slowly))
  }
  if (typeof Audio === 'undefined') return fallback()
  const audio = new Audio(trackPath(lines))
  // 有些瀏覽器載入檔案後會把速度重設成預設值，所以兩個都要設
  audio.defaultPlaybackRate = audio.playbackRate = slowly ? SLOW_RATE : 1
  playing = audio
  const fail = () => {
    if (playing !== audio) return
    playing = undefined
    audio.pause()
    fallback()
  }
  audio.onerror = fail
  audio.onended = () => { if (playing === audio) playing = undefined }
  void audio.play().catch(fail)
}

export function stopSpeaking(): void {
  const previous = playing
  playing = undefined
  previous?.pause()
  if (synthesis) speechSynthesis.cancel()
}
