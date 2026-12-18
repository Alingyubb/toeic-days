import { useMemo, useState } from 'react'
import { addSeen, type Drill } from './drill'
import type { QuizItem } from './items'
import { QuizRunner } from './QuizRunner'

/** 刷題：每答完一組就補一組，直到刷完或使用者結束 */
export function DrillRunner({ drill, userId, onRestart, onExit }: { drill: Drill; userId: string; onRestart: () => void; onExit: () => void }) {
  const [items, setItems] = useState(drill.first)
  const quiz = useMemo(() => ({ key: drill.key, title: '刷題', items }), [drill.key, items])
  const onAnswered = (group: readonly QuizItem[]) => {
    addSeen(userId, group[0]!.id)
    const extra = drill.take(1)
    if (extra.length > 0) setItems((previous) => [...previous, ...extra])
  }
  return <QuizRunner quiz={quiz} endless={{ unseen: drill.unseen, repeat: drill.restarted.length > 0, onAnswered, onRestart }} onComplete={() => {}} onExit={onExit} />
}
