import { applyReview, taipeiDate, type WordProgress } from '@/lib/srs'
import { Outbox, type Change, type CustomRow, type GoalRow, type Profile, type ReviewRow, type SendResult } from './outbox'

export interface Mistake {
  question_id: string
  wrong_count: number
  last_wrong_at: string
  /** 最後一次答錯之後，又答對兩次 */
  resolved: boolean
}

export interface Goal extends GoalRow {
  created_by: string
}

export interface StudyApi {
  send(changes: Change[]): Promise<SendResult>
  /** 不給 ids 時讀取全部 */
  progress(ids?: string[]): Promise<WordProgress[]>
  favorites(): Promise<string[]>
  custom(): Promise<CustomRow[]>
  tasks(): Promise<{ day: number; task: string }[]>
  completedDays(): Promise<number[]>
  mistakes(): Promise<Mistake[]>
  badges(): Promise<{ badge: string; earned_at: string }[]>
  profile(): Promise<Profile>
  goals(): Promise<Goal[]>
}

interface Server {
  progress: Record<string, WordProgress>
  favorites: string[]
  custom: CustomRow[]
  tasks: { day: number; task: string }[]
  completedDays: number[]
  mistakes: Mistake[]
  badges: { badge: string; earned_at: string }[]
  profile: Profile
  goals: Goal[]
}

export interface StudyView {
  progress: ReadonlyMap<string, WordProgress>
  favorites: ReadonlySet<string>
  custom: readonly CustomRow[]
  /** 每天已完成的任務 */
  tasks: ReadonlyMap<number, ReadonlySet<string>>
  completedDays: ReadonlySet<number>
  mistakes: readonly Mistake[]
  /** 徽章代號對應獲得時間 */
  badges: ReadonlyMap<string, string>
  profile: Profile
  /** 兩人共用的目標 */
  goals: readonly Goal[]
}

export type SyncStatus = 'syncing' | 'synced' | 'offline'

export interface StudyState {
  /** null 代表這台裝置還沒有任何資料可以顯示 */
  view: StudyView | null
  status: SyncStatus
  pending: number
  rejected: number
}

/** 伺服器資料加上還沒確認的變更，就是畫面要顯示的內容 */
export function project(server: Server, changes: readonly Change[], userId: string): StudyView {
  const progress = new Map(Object.entries(server.progress))
  const favorites = new Set(server.favorites)
  const custom = new Map(server.custom.map((row) => [row.id, row]))
  const tasks = new Map<number, Set<string>>()
  const completedDays = new Set(server.completedDays)
  const mistakes = new Map(server.mistakes.map((row) => [row.question_id, row]))
  const badges = new Map(server.badges.map((row) => [row.badge, row.earned_at]))
  const goals = new Map(server.goals.map((row) => [row.id, row]))
  let profile = server.profile
  const addTask = (day: number, task: string) => tasks.set(day, (tasks.get(day) ?? new Set()).add(task))
  const review = ({ word_id, rating, occurred_at }: Omit<ReviewRow, 'source'>) =>
    progress.set(word_id, applyReview(progress.get(word_id), word_id, rating, taipeiDate(new Date(occurred_at))))

  for (const { day, task } of server.tasks) addTask(day, task)
  for (const change of changes) {
    if (change.kind === 'review') review(change.row)
    else if (change.kind === 'task') addTask(change.row.day, change.row.task)
    else if (change.kind === 'day') completedDays.add(change.row.day)
    else if (change.kind === 'quiz') {
      change.reviews.forEach(review)
      // 是否訂正完成由伺服器判斷，這裡只先加入新的錯題
      for (const { question_id, is_correct, occurred_at } of change.answers)
        if (!is_correct)
          mistakes.set(question_id, {
            question_id,
            wrong_count: (mistakes.get(question_id)?.wrong_count ?? 0) + 1,
            last_wrong_at: occurred_at,
            resolved: false,
          })
    } else if (change.kind === 'badge') {
      if (!badges.has(change.row.badge)) badges.set(change.row.badge, change.row.earned_at)
    } else if (change.kind === 'profile') {
      profile = { ...profile, ...change.patch }
    } else if (change.kind === 'goal') {
      goals.set(change.row.id, { created_by: userId, ...change.row })
    } else if (change.kind === 'goal-delete') {
      goals.delete(change.id)
    } else if (change.kind === 'favorite') {
      if (change.on) favorites.add(change.word_id)
      else favorites.delete(change.word_id)
    } else if (change.kind === 'custom') {
      custom.set(change.row.id, change.row)
    }
  }
  return {
    progress,
    favorites,
    custom: [...custom.values()].filter((row) => !row.deleted_at),
    tasks,
    completedDays,
    mistakes: [...mistakes.values()].filter(({ question_id }) => {
      const id = /^word:custom:([^:]+):/.exec(question_id)?.[1]
      return !id || (custom.has(id) && !custom.get(id)?.deleted_at)
    }),
    badges,
    profile,
    goals: [...goals.values()],
  }
}

export class StudyStore {
  private readonly outbox: Outbox
  private readonly cacheKey: string
  private server: Server | null
  /** 已上傳，但還沒重新讀回伺服器結果的變更 */
  private unconfirmed: Change[] = []
  private loaded = false
  private disposed = false
  private listeners = new Set<() => void>()
  private queue: Promise<void> = Promise.resolve()
  private timer: ReturnType<typeof setTimeout> | undefined
  private state: StudyState

  constructor(
    private readonly userId: string,
    private readonly storage: Storage,
    private readonly api: StudyApi,
  ) {
    this.outbox = new Outbox(userId, storage, (changes) => api.send(changes))
    // 快取格式改變時要更新版本號
    this.cacheKey = `study-cache-v3:${userId}`
    this.server = this.readCache()
    this.state = this.build('syncing')
  }

  getState = (): StudyState => this.state

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  record(change: Change): void {
    this.outbox.add(change)
    this.publish(this.state.status)
    this.schedule(1_500)
  }

  /** 其他分頁改了佇列時，重新計算畫面 */
  reread(): void {
    this.publish(this.state.status)
  }

  /** 同一時間只跑一次同步，避免讀取結果蓋掉剛上傳的變更 */
  sync(options: { full?: boolean } = {}): Promise<void> {
    this.queue = this.queue.then(() => this.run(options.full ?? false))
    return this.queue
  }

  activate(): void { this.disposed = false }

  dispose(): void {
    this.disposed = true
    clearTimeout(this.timer)
  }

  private schedule(delay: number): void {
    if (this.disposed) return
    clearTimeout(this.timer)
    this.timer = setTimeout(() => void this.sync(), delay)
  }

  private async run(full: boolean): Promise<void> {
    if (this.disposed) return
    this.publish('syncing')
    try {
      const { sent, blocked } = await this.outbox.flush()
      this.unconfirmed.push(...sent)
      if (this.disposed) return
      await this.pull(full || !this.loaded)
      this.publish(blocked ? 'offline' : 'synced')
      if (blocked) this.schedule(30_000)
    } catch {
      // 變更都還在佇列或 unconfirmed 裡，稍後重試即可
      this.publish('offline')
      this.schedule(30_000)
    }
  }

  private async pull(full: boolean): Promise<void> {
    const { api, server } = this
    if (!full && this.unconfirmed.length === 0) return
    const ids = new Set<string>()
    const kinds = new Set<Change['kind']>()
    for (const change of this.unconfirmed) {
      kinds.add(change.kind)
      if (change.kind === 'review') ids.add(change.row.word_id)
      if (change.kind === 'quiz') for (const row of change.reviews) ids.add(row.word_id)
    }
    // 太多單字會讓網址過長，直接全部重讀
    const all = full || !server || ids.size > 200
    const keep = <T>(kind: Change['kind'] | Change['kind'][], current: T | undefined, read: () => Promise<T>) =>
      all || current === undefined || [kind].flat().some((k) => kinds.has(k)) ? read() : current
    const [progress, favorites, custom, tasks, completedDays, mistakes, badges, profile, goals] = await Promise.all([
      all ? api.progress() : ids.size > 0 ? api.progress([...ids]) : [],
      keep('favorite', server?.favorites, api.favorites),
      keep('custom', server?.custom, api.custom),
      keep('task', server?.tasks, api.tasks),
      keep('day', server?.completedDays, api.completedDays),
      keep('quiz', server?.mistakes, api.mistakes),
      keep('badge', server?.badges, api.badges),
      keep('profile', server?.profile, api.profile),
      keep(['goal', 'goal-delete'], server?.goals, api.goals),
    ])
    if (this.disposed) return
    const fresh = Object.fromEntries(progress.map((row) => [row.word_id, row]))
    this.server = {
      progress: all ? fresh : { ...server.progress, ...fresh },
      favorites, custom, tasks, completedDays, mistakes, badges, profile, goals,
    }
    this.loaded = true
    this.unconfirmed = []
    this.writeCache()
  }

  private build(status: SyncStatus): StudyState {
    const pending = this.outbox.pending()
    return {
      view: this.server && project(this.server, [...this.unconfirmed, ...pending], this.userId),
      status,
      pending: pending.length,
      rejected: this.outbox.rejectedCount(),
    }
  }

  private publish(status: SyncStatus): void {
    this.state = this.build(status)
    for (const listener of this.listeners) listener()
  }

  private readCache(): Server | null {
    try {
      return JSON.parse(this.storage.getItem(this.cacheKey) ?? 'null') as Server | null
    } catch {
      return null
    }
  }

  private writeCache(): void {
    try {
      this.storage.setItem(this.cacheKey, JSON.stringify(this.server))
    } catch {
      // 快取只用來加速開啟，寫不進去時下次重新下載即可
    }
  }
}
