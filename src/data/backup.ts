import type { SupabaseClient } from '@supabase/supabase-js'
import { readAll } from './api'

/**
 * 個人學習紀錄的備份與還原。
 * 所有紀錄都有固定 ID，重複還原同一份備份不會重複計算。
 * 熟悉度、打卡、錯題本和統計都由這些紀錄推導，所以不用另外備份。
 */
const TABLES = [
  { name: 'review_logs', columns: 'id, word_id, rating, source, occurred_at', order: 'id', conflict: 'id' },
  { name: 'quiz_attempts', columns: 'id, quiz_key, seconds, occurred_at', order: 'id', conflict: 'id' },
  // 必須排在 quiz_attempts 後面，因為答案會參照測驗
  { name: 'quiz_answers', columns: 'attempt_id, question_id, skill, part, choice, is_correct, occurred_at', order: 'attempt_id', conflict: 'attempt_id,question_id' },
  { name: 'task_completions', columns: 'day, task, occurred_at', order: 'day', conflict: 'user_id,day,task' },
  { name: 'day_completions', columns: 'day, occurred_at', order: 'day', conflict: 'user_id,day' },
  { name: 'study_sessions', columns: 'id, activity, seconds, occurred_at', order: 'id', conflict: 'id' },
  { name: 'favorites', columns: 'word_id, created_at', order: 'word_id', conflict: 'user_id,word_id' },
  { name: 'custom_words', columns: 'id, word, meaning_zh, pos, ipa, example_en, example_zh, collocations, category, difficulty, updated_at, deleted_at', order: 'id', conflict: 'id' },
  { name: 'badges', columns: 'badge, earned_at', order: 'badge', conflict: 'user_id,badge' },
] as const

const APP = 'toeic-60-days'
const CHUNK = 500

export interface Backup {
  app: typeof APP
  version: 1
  exported_at: string
  tables: Record<string, Record<string, unknown>[]>
}

export async function exportBackup(db: SupabaseClient): Promise<Backup> {
  const tables: Backup['tables'] = {}
  for (const { name, columns, order, conflict } of TABLES) {
    tables[name] = await readAll<Record<string, unknown>>((from, to) => {
      // 排序要能唯一決定順序，分頁才不會漏掉或重複
      let query = db.from(name).select(columns).order(order)
      for (const column of conflict.split(',')) if (column !== order && column !== 'user_id') query = query.order(column)
      return query.range(from, to) as unknown as PromiseLike<{ data: Record<string, unknown>[] | null; error: { message: string } | null }>
    })
  }
  return { app: APP, version: 1, exported_at: new Date().toISOString(), tables }
}

export function parseBackup(text: string): Backup {
  let data: Partial<Backup>
  try {
    data = JSON.parse(text) as Partial<Backup>
  } catch {
    throw new Error('這不是有效的備份檔。')
  }
  if (data?.app !== APP || data.version !== 1 || typeof data.tables !== 'object') throw new Error('這不是本網站匯出的備份檔。')
  return data as Backup
}

/** 回傳送出的筆數；已經存在的紀錄會略過 */
export async function restoreBackup(db: SupabaseClient, backup: Backup): Promise<number> {
  let count = 0
  for (const { name, columns, conflict } of TABLES) {
    const allowed = columns.split(', ')
    const rows = (backup.tables[name] ?? []).map((row) => Object.fromEntries(allowed.map((column) => [column, row[column] ?? null])))
    for (let i = 0; i < rows.length; i += CHUNK) {
      const { error } = await db.from(name).upsert(rows.slice(i, i + CHUNK), { onConflict: conflict, ignoreDuplicates: true })
      if (error) throw new Error(`還原 ${name} 時發生錯誤：${error.message}`)
    }
    count += rows.length
  }
  return count
}
