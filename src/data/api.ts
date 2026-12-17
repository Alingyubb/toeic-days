import type { SupabaseClient } from '@supabase/supabase-js'
import type { WordProgress } from '@/lib/srs'
import type { Change, CustomRow, Profile, SendResult } from './outbox'
import type { Goal, Mistake, StudyApi } from './store'

const PAGE = 1000
const PROGRESS_COLUMNS =
  'word_id, level, last_rating, correct_count, wrong_count, first_learned_on, last_reviewed_on, due_on'
const CUSTOM_COLUMNS =
  'id, word, meaning_zh, pos, ipa, example_en, example_zh, collocations, category, difficulty, updated_at, deleted_at'

interface Page<T> {
  data: T[] | null
  error: { message: string } | null
}

/** Supabase 一次最多回傳 1000 列，而單字超過 1000 個，所以要分頁讀完 */
export async function readAll<T>(page: (from: number, to: number) => PromiseLike<Page<T>>): Promise<T[]> {
  const rows: T[] = []
  for (;;) {
    const { data, error } = await page(rows.length, rows.length + PAGE - 1)
    if (error) throw new Error(error.message)
    rows.push(...(data ?? []))
    if ((data ?? []).length < PAGE) return rows
  }
}

export function createStudyApi(db: SupabaseClient, userId: string): StudyApi {
  function request(changes: Change[]) {
    const first = changes[0]!
    const ignore = { onConflict: 'id', ignoreDuplicates: true }
    switch (first.kind) {
      case 'review':
        return db.from('review_logs').upsert(changes.flatMap((c) => (c.kind === 'review' ? [c.row] : [])), ignore)
      case 'session':
        return db.from('study_sessions').upsert(changes.flatMap((c) => (c.kind === 'session' ? [c.row] : [])), ignore)
      case 'quiz':
        return db.rpc('submit_quiz', { p_attempt: first.attempt, p_answers: first.answers, p_reviews: first.reviews })
      case 'task':
        return db.from('task_completions').upsert(first.row, { onConflict: 'user_id,day,task', ignoreDuplicates: true })
      case 'day':
        return db.from('day_completions').upsert(first.row, { onConflict: 'user_id,day', ignoreDuplicates: true })
      case 'badge':
        return db.from('badges').upsert(first.row, { onConflict: 'user_id,badge', ignoreDuplicates: true })
      case 'profile':
        return db.from('profiles').update(first.patch).eq('id', userId)
      case 'goal':
        return db.from('shared_goals').upsert(first.row)
      case 'goal-delete':
        return db.from('shared_goals').delete().eq('id', first.id)
      case 'custom':
        return db.from('custom_words').upsert(first.row)
      case 'favorite':
        return first.on
          ? db.from('favorites').upsert({ word_id: first.word_id }, { onConflict: 'user_id,word_id', ignoreDuplicates: true })
          : db.from('favorites').delete().eq('word_id', first.word_id)
    }
  }

  return {
    async send(changes): Promise<SendResult> {
      // 分頁切換帳號時，原帳號的佇列只可使用原帳號的憑證。
      const { data: { session } } = await db.auth.getSession()
      if (!session || session.user.id !== userId) return 'retry'
      const { error, status } = await request(changes).setHeader('Authorization', 'Bearer ' + session.access_token)
      if (!error) return 'ok'
      // 0 是連不上網路，401 是登入憑證過期，兩者都可以稍後重試
      return [0, 401, 408, 429].includes(status) || status >= 500 ? 'retry' : 'rejected'
    },
    progress: (ids) =>
      readAll<WordProgress>((from, to) => {
        const query = db.from('word_progress').select(PROGRESS_COLUMNS)
        return (ids ? query.in('word_id', ids) : query).order('word_id').range(from, to)
      }),
    favorites: async () =>
      (await readAll<{ word_id: string }>((from, to) =>
        db.from('favorites').select('word_id').order('word_id').range(from, to),
      )).map((row) => row.word_id),
    custom: () =>
      readAll<CustomRow>((from, to) =>
        db.from('custom_words').select(CUSTOM_COLUMNS).is('deleted_at', null).order('id').range(from, to),
      ),
    tasks: () =>
      readAll<{ day: number; task: string }>((from, to) =>
        db.from('task_completions').select('day, task').order('day').order('task').range(from, to),
      ),
    completedDays: async () =>
      (await readAll<{ day: number }>((from, to) =>
        db.from('day_completions').select('day').order('day').range(from, to),
      )).map((row) => row.day),
    mistakes: () =>
      readAll<Mistake>((from, to) =>
        db.from('mistakes').select('question_id, wrong_count, last_wrong_at, resolved').order('question_id').range(from, to),
      ),
    badges: () =>
      readAll<{ badge: string; earned_at: string }>((from, to) =>
        db.from('badges').select('badge, earned_at').order('badge').range(from, to),
      ),
    profile: async () => {
      const [row] = await readAll<Profile>((from, to) =>
        db.from('profiles').select('display_name, daily_minutes, share_scores').eq('id', userId).order('id').range(from, to),
      )
      if (!row) throw new Error('找不到個人資料')
      return row
    },
    goals: () =>
      readAll<Goal>((from, to) =>
        db.from('shared_goals').select('id, title, metric, target, starts_on, ends_on, created_by').order('ends_on').range(from, to),
      ),
  }
}
