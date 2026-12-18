import type { AnswerRow, Change } from '@/data/outbox'
import { spellingMatches } from '@/study/sets'
import type { QuizItem } from './items'

export const isCorrect = (item: QuizItem, choice: string | undefined): boolean =>
  choice !== undefined && (item.input === 'spelling' ? spellingMatches(choice, item.answer) : choice === item.answer)

export const toAnswer = (item: QuizItem, choice: string | undefined, occurred_at: string): AnswerRow => ({
  question_id: item.id,
  skill: item.skill,
  part: item.part,
  choice: choice ?? null,
  is_correct: isCorrect(item, choice),
  occurred_at,
})

/** 例句練習可以自由多做，不影響單字的複習排程 */
const countsAsReview = ({ wordMode }: QuizItem) => wordMode !== 'sentence' && wordMode !== 'cloze'

/** 一次測驗的完整紀錄；單字題會同時更新該單字的複習進度 */
export function toSubmission(quizKey: string, items: readonly QuizItem[], answers: AnswerRow[], seconds: number): Change {
  const wordOf = new Map(items.filter(countsAsReview).map((item) => [item.id, item.word?.id]))
  return {
    kind: 'quiz',
    attempt: {
      id: crypto.randomUUID(),
      quiz_key: quizKey,
      seconds: Math.min(Math.max(Math.round(seconds), 0), 14_400),
      occurred_at: new Date().toISOString(),
    },
    answers,
    reviews: answers.flatMap((row) => {
      const word_id = wordOf.get(row.question_id)
      return word_id ? [{ id: crypto.randomUUID(), word_id, rating: row.is_correct ? 3 : 1, occurred_at: row.occurred_at } as const] : []
    }),
  }
}
