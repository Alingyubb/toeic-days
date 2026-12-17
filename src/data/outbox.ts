import type { Rating } from '@/lib/srs'

export interface ReviewRow {
  id: string
  word_id: string
  rating: Rating
  source: 'card' | 'quiz'
  occurred_at: string
}

export interface CustomRow {
  id: string
  word: string
  meaning_zh: string
  pos: string | null
  ipa: string | null
  example_en: string | null
  example_zh: string | null
  collocations: string[]
  category: string | null
  difficulty: number | null
  updated_at: string
  deleted_at: string | null
}

export interface SessionRow {
  id: string
  activity: string
  seconds: number
  occurred_at: string
}

export type Skill = 'listening' | 'reading' | 'grammar' | 'vocabulary'

export interface AnswerRow {
  question_id: string
  skill: Skill
  part: number | null
  choice: string | null
  is_correct: boolean
  occurred_at: string
}

export interface QuizSubmission {
  attempt: { id: string; quiz_key: string; seconds: number; occurred_at: string }
  answers: AnswerRow[]
  /** 題目對應到單字時，同時更新該單字的複習進度 */
  reviews: Omit<ReviewRow, 'source'>[]
}

export interface Profile {
  display_name: string
  daily_minutes: number
  share_scores: boolean
}

export type GoalMetric = 'days' | 'words' | 'minutes' | 'checkins'

export interface GoalRow {
  id: string
  title: string
  metric: GoalMetric
  target: number
  starts_on: string
  ends_on: string
}

export interface TaskRow {
  day: number
  task: string
  occurred_at: string
}

export type Change =
  | ({ kind: 'quiz' } & QuizSubmission)
  | { kind: 'task'; row: TaskRow }
  | { kind: 'day'; row: { day: number; occurred_at: string } }
  | { kind: 'badge'; row: { badge: string; earned_at: string } }
  | { kind: 'profile'; patch: Partial<Profile> }
  | { kind: 'goal'; row: GoalRow }
  | { kind: 'goal-delete'; id: string }
  | { kind: 'review'; row: ReviewRow }
  | { kind: 'favorite'; word_id: string; on: boolean }
  | { kind: 'custom'; row: CustomRow }
  | { kind: 'session'; row: SessionRow }

/** retry：稍後再送；rejected：伺服器拒絕，再送也不會成功 */
export type SendResult = 'ok' | 'retry' | 'rejected'

interface Entry {
  key: string
  change: Change
}

const BATCH = 100
let sequence = 0

/**
 * 裝置上的待上傳佇列。每筆變更各用一個 key，多個分頁同時寫入也不會互相覆蓋。
 * 只有伺服器確認收到才會移除；被拒絕的會移到另一區保留，不會無聲消失。
 */
export class Outbox {
  private readonly prefix: string
  private readonly rejectedPrefix: string

  constructor(
    userId: string,
    private readonly storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem' | 'key' | 'length'>,
    private readonly send: (changes: Change[]) => Promise<SendResult>,
  ) {
    this.prefix = `outbox:${userId}:`
    this.rejectedPrefix = `outbox-rejected:${userId}:`
  }

  /** 儲存空間已滿時會拋出例外，由呼叫端告知使用者 */
  add(change: Change): void {
    const order = `${String(Date.now()).padStart(15, '0')}-${String(sequence++).padStart(8, '0')}`
    this.storage.setItem(`${this.prefix}${order}-${crypto.randomUUID()}`, JSON.stringify(change))
  }

  pending(): Change[] {
    return this.entries().map((entry) => entry.change)
  }

  rejectedCount(): number {
    return this.keys(this.rejectedPrefix).length
  }

  async flush(): Promise<{ sent: Change[]; blocked: boolean }> {
    const sent: Change[] = []
    for (;;) {
      const batch = nextBatch(this.entries())
      if (batch.length === 0) return { sent, blocked: false }
      const result = await this.send(batch.map((entry) => entry.change))
      if (result === 'retry') return { sent, blocked: true }
      if (result === 'rejected' && batch.length > 1) {
        // 一筆有問題會讓整批失敗，改成逐筆送出，找出有問題的那筆
        for (const entry of batch) {
          const single = await this.send([entry.change])
          if (single === 'retry') return { sent, blocked: true }
          this.settle(entry, single, sent)
        }
      } else {
        for (const entry of batch) this.settle(entry, result, sent)
      }
    }
  }

  private settle(entry: Entry, result: SendResult, sent: Change[]): void {
    if (result === 'ok') sent.push(entry.change)
    else this.storage.setItem(entry.key.replace(this.prefix, this.rejectedPrefix), JSON.stringify(entry.change))
    this.storage.removeItem(entry.key)
  }

  private keys(prefix: string): string[] {
    const found: string[] = []
    for (let i = 0; i < this.storage.length; i++) {
      const key = this.storage.key(i)
      if (key?.startsWith(prefix)) found.push(key)
    }
    return found.sort()
  }

  private entries(): Entry[] {
    return this.keys(this.prefix).flatMap((key) => {
      const raw = this.storage.getItem(key)
      return raw ? [{ key, change: JSON.parse(raw) as Change }] : []
    })
  }
}

/** 複習和學習時間可以整批送，其餘照順序逐筆送 */
function nextBatch(entries: Entry[]): Entry[] {
  const kind = entries[0]?.change.kind
  if (kind !== 'review' && kind !== 'session') return entries.slice(0, 1)
  const end = entries.findIndex((entry) => entry.change.kind !== kind)
  return entries.slice(0, Math.min(end === -1 ? entries.length : end, BATCH))
}
