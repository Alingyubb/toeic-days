import { useCallback, useEffect } from 'react'
import type { LessonDay } from '@/content/catalog'
import { useStudy } from '@/data/StudyProvider'
import type { StudyView } from '@/data/store'
import { dayKind, type DayKind } from '@/lib/curriculum'
import { taipeiDate } from '@/lib/srs'
import { selectSet } from './sets'

/** 任務代號會存進資料庫，不可任意更改 */
export type TaskId =
  | 'vocab' | 'review' | 'grammar' | 'listening' | 'reading' | 'quiz' | 'practice'
  | 'basics' | 'sentences' | 'cloze'
  | 'words' | 'test' | 'mistakes' | 'mock-listening' | 'mock-reading' | 'tips'

export interface Task {
  id: TaskId
  label: string
  minutes: number
  required: boolean
}

const task = (id: TaskId, label: string, minutes: number, required = true): Task => ({ id, label, minutes, required })

const TASKS: Record<DayKind, Task[]> = {
  lesson: [
    task('vocab', '學新單字', 20),
    task('review', '複習學過的單字', 10),
    task('grammar', '文法', 10),
    task('listening', '聽力', 8),
    task('reading', '閱讀', 7),
    task('quiz', '每日小測驗', 5),
    task('basics', '短句聽力', 6, false),
    task('sentences', '例句聽力', 8, false),
    task('cloze', '例句填空', 6, false),
    task('practice', 'Part 5 題型練習', 8, false),
  ],
  checkpoint: [
    task('review', '複習學過的單字', 10),
    task('words', '本週單字測驗', 8),
    task('test', '階段測驗', 25),
    task('mistakes', '訂正錯題', 10),
  ],
  'half-mock': [
    task('mock-listening', '聽力測驗', 25),
    task('mock-reading', '閱讀測驗', 38),
    task('review', '複習學過的單字', 10, false),
    task('mistakes', '訂正錯題', 15, false),
  ],
  'full-mock': [
    task('mock-listening', '聽力測驗', 45),
    task('mock-reading', '閱讀測驗', 75),
    task('review', '複習學過的單字', 10, false),
    task('mistakes', '訂正錯題', 20, false),
  ],
  'final-review': [
    task('tips', '閱讀考前重點', 10),
    task('review', '複習學過的單字', 15),
    task('mistakes', '訂正錯題', 15),
    task('words', '不熟單字測驗', 10),
  ],
}

/** 短句聽力只排在前 20 天，之後的聽力以課程題型為主 */
export const LAST_BASICS_DAY = 20
export const tasksFor = (day: number): Task[] => TASKS[dayKind(day)].filter((t) => t.id !== 'basics' || day <= LAST_BASICS_DAY)
const requiredFor = (day: number) => tasksFor(day).filter((t) => t.required)

/** 用來判斷有沒有東西可做：到期單字數和待訂正的錯題數 */
export interface Workload {
  due: number
  mistakes: number
}
/** 沒有到期單字，或沒有待訂正的錯題時，對應的任務不用做 */
export const isIdle = (id: TaskId, load: Workload) => (id === 'review' && load.due === 0) || (id === 'mistakes' && load.mistakes === 0)

/** 還沒完成、而且現在有東西可做的必做任務 */
export const remainingTasks = (day: number, view: StudyView, load: Workload) =>
  requiredFor(day).filter((t) => !view.tasks.get(day)?.has(t.id) && !isIdle(t.id, load))

/** 已完成的必做任務比例，0～1 */
export function dayProgress(day: number, view: StudyView): number {
  if (view.completedDays.has(day)) return 1
  const done = view.tasks.get(day)
  const required = requiredFor(day)
  return required.filter((t) => done?.has(t.id)).length / required.length
}

export const countOpenMistakes = (view: StudyView) => view.mistakes.filter((m) => !m.resolved).length

export function useWorkload(): Workload {
  const { view, words } = useStudy()
  return { due: selectSet('due', words, view, taipeiDate()).length, mistakes: countOpenMistakes(view) }
}

/**
 * 記錄任務完成；必做任務全部完成時，這一天也跟著完成。
 * 沒有東西可做的複習和訂正視為完成，第一天才不會卡住。
 */
export function useCompleteTask() {
  const { view, words, record } = useStudy()
  return useCallback(
    (day: number, id: TaskId) => {
      const occurred_at = new Date().toISOString()
      const done = new Set<string>(view.tasks.get(day))
      const finish = (taskId: TaskId) => {
        if (done.has(taskId)) return
        if (record({ kind: 'task', row: { day, task: taskId, occurred_at } })) done.add(taskId)
      }
      // 錯題需等測驗寫入後，再依最新錯題本判斷。
      if (id === 'mistakes') return
      finish(id)
      if (requiredFor(day).some(t => t.id === 'review') && !selectSet('due', words, view, taipeiDate()).length)
        finish('review')
      if (!view.completedDays.has(day) && requiredFor(day).every((t) => done.has(t.id))) record({ kind: 'day', row: { day, occurred_at } })
    },
    [view, words, record],
  )
}

/** 單字全部學完、到期單字複習完、錯題訂正完時，自動標記對應的任務 */
export function useAutoTasks(day: number | undefined, lesson?: LessonDay): void {
  const { view } = useStudy()
  const complete = useCompleteTask()
  const load = useWorkload()
  const done = day === undefined ? undefined : view.tasks.get(day)
  let ready: TaskId | undefined
  if (lesson && !done?.has('vocab') && lesson.words.every((w) => view.progress.has(w.id))) ready = 'vocab'
  // 至少做過一項才自動標記，避免只是打開頁面就被記錄
  else if (day !== undefined && done?.size && !done.has('review') && !load.due && requiredFor(day).some(t => t.id === 'review')) ready = 'review'
  useEffect(() => {
    if (day !== undefined && ready) complete(day, ready)
  }, [day, ready, complete])
}

export function pendingCompletion(day: number, view: StudyView): 'day' | 'mistakes' | null {
  if (view.completedDays.has(day)) return null
  const done = view.tasks.get(day)
  const required = requiredFor(day)
  if (required.every(t => done?.has(t.id))) return 'day'
  if (required.every(t => t.id === 'mistakes' || done?.has(t.id)) && !countOpenMistakes(view)) return 'mistakes'
  return null
}

/** 多台裝置各完成一部分任務時，也能在同步後補記完成日。 */
export function useCompletedDays() {
  const { view, record } = useStudy()
  useEffect(() => {
    for (const day of view.tasks.keys()) {
      const pending = pendingCompletion(day, view)
      if (!pending) continue
      const occurred_at = new Date().toISOString()
      if (pending === 'day') {
        record({ kind: 'day', row: { day, occurred_at } })
      } else {
        record({ kind: 'task', row: { day, task: 'mistakes', occurred_at } })
      }
    }
  }, [view, record])
}
