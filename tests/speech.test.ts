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
