import { afterEach, expect, it, vi } from 'vitest'
import { sentenceTrack, trackPath } from '../src/lib/tracks'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.resetModules()
})

it('優先用教材音檔，只有目前播放失敗的那一段才改用合成語音', async () => {
  const spoken: string[] = []
  const players: Player[] = []
  class Player {
    onerror?: () => void
    pause = vi.fn()
    play = vi.fn().mockResolvedValue(undefined)
    constructor(public src: string) { players.push(this) }
  }
  const synth = { cancel() {}, getVoices: () => [], speak: ({ text }: { text: string }) => spoken.push(text) }
  vi.stubGlobal('window', { speechSynthesis: synth })
  vi.stubGlobal('speechSynthesis', synth)
  vi.stubGlobal('SpeechSynthesisUtterance', class { constructor(public text: string) {} })
  vi.stubGlobal('Audio', Player)
  const { speak, stopSpeaking } = await import('../src/lib/speech')
  speak('name')
  expect(players[0]?.src).toBe(trackPath(sentenceTrack('name')))
  expect(players[0]?.play).toHaveBeenCalledOnce()
  expect(spoken).toEqual([])
  speak('other')
  expect(players[0]?.pause).toHaveBeenCalledOnce()
  players[0]?.onerror?.()
  expect(spoken).toEqual([])
  players[1]?.onerror?.()
  players[1]?.onerror?.()
  expect(spoken).toEqual(['other'])
  speak('stop')
  stopSpeaking()
  players[2]?.onerror?.()
  expect(spoken).toEqual(['other'])
})

it('慢速播放會套用到正在播放和之後的發音，考試仍用正常速度', async () => {
  const players: Player[] = []
  class Player {
    playbackRate = 1
    defaultPlaybackRate = 1
    pause = vi.fn()
    play = vi.fn().mockResolvedValue(undefined)
    constructor(public src: string) { players.push(this) }
  }
  const saved = new Map<string, string>()
  vi.stubGlobal('localStorage', { getItem: (k: string) => saved.get(k) ?? null, setItem: (k: string, v: string) => saved.set(k, v) })
  vi.stubGlobal('Audio', Player)
  const { isSlow, setSlow, speak, speakLines } = await import('../src/lib/speech')
  speak('one')
  expect(players[0]!.playbackRate).toBe(1)
  setSlow(true)
  expect([isSlow(), players[0]!.playbackRate, saved.get('slow-audio')]).toEqual([true, 0.75, '1'])
  speak('two')
  expect([players[1]!.playbackRate, players[1]!.defaultPlaybackRate]).toEqual([0.75, 0.75])
  speakLines(sentenceTrack('exam'), false)
  expect(players[2]!.playbackRate).toBe(1)
  setSlow(false)
  expect(isSlow()).toBe(false)
})
