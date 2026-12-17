/**
 * 用自編模考估算多益分數區間，僅供參考，不是官方換算。
 * 對照點取自多益「題數越多、每題加分越少」的大致趨勢，中間用直線內插。
 */
const POINTS = [0, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100]
const SCALE = {
  listening: [5, 25, 75, 130, 185, 240, 295, 350, 405, 455, 495],
  reading: [5, 15, 50, 100, 150, 205, 260, 315, 370, 430, 495],
} as const

export type Range = [low: number, high: number]
export interface SectionResult {
  correct: number
  answered: number
}

function estimateSection(section: keyof typeof SCALE, { correct, answered }: SectionResult): Range {
  const percent = (correct / answered) * 100
  const i = Math.min(Math.floor(percent / 10), POINTS.length - 2)
  const [from, to] = [SCALE[section][i]!, SCALE[section][i + 1]!]
  const center = from + ((percent - POINTS[i]!) / 10) * (to - from)
  // 題數越少越不準，半套模考的區間放得更寬
  const margin = answered >= 90 ? 30 : 45
  const round = (n: number) => Math.min(495, Math.max(5, Math.round(n / 5) * 5))
  return [round(center - margin), round(center + margin)]
}

export function estimateScore(listening: SectionResult, reading: SectionResult): { listening: Range; reading: Range; total: Range } {
  const l = estimateSection('listening', listening)
  const r = estimateSection('reading', reading)
  return { listening: l, reading: r, total: [l[0] + r[0], l[1] + r[1]] }
}
