import { useStudyTimer } from '@/study/useStudyTimer'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Loading } from '@/components/Loading'
import { readAll } from '@/data/api'
import type { AnswerRow } from '@/data/outbox'
import { useStudy } from '@/data/StudyProvider'
import { taipeiDate } from '@/lib/srs'
import { supabase } from '@/lib/supabase'
import { useAsync } from '@/lib/useAsync'
import { AnswerReview } from '@/quiz/AnswerReview'
import { findItems } from '@/quiz/items'
import { quizName } from './Stats'

/** 回頭看以前的測驗：題目來自教材，作答來自資料庫 */
export function AttemptPage() {
  useStudyTimer('review')
  const { id = '' } = useParams()
  const study = useStudy()
  const navigate = useNavigate()
  const { data, failed, retry } = useAsync(async () => {
    const [attempt] = await readAll<{ quiz_key: string; seconds: number }>((from, to) =>
      supabase!.from('quiz_attempts').select('quiz_key, seconds').eq('id', id).order('id').range(from, to))
    if (!attempt) return null
    const answers = await readAll<Pick<AnswerRow, 'question_id' | 'choice' | 'is_correct'>>((from, to) =>
      supabase!.from('quiz_answers').select('question_id, choice, is_correct').eq('attempt_id', id).order('question_id').range(from, to))
    const found = await findItems(answers.map((a) => a.question_id), { ...study, today: taipeiDate() })
    // 單字題的干擾選項隨機產生，舊紀錄只顯示當時的作答與正解。
    for (const { question_id, choice } of answers) {
      const item = found.get(question_id)
      if (item?.word && item.input === 'choice') {
        item.options = [...new Set(choice ? [choice, item.answer] : [item.answer])]
        item.optionNotes = undefined
      }
    }
    return { attempt, answers, items: [...found.values()] }
  }, id)

  if (data === undefined) return <Loading failed={failed} retry={retry} />
  if (!data || data.items.length === 0)
    return (
      <div className="card grid justify-items-start gap-4 p-6">
        <p>找不到這次測驗的內容。</p>
        <Link className="btn btn-primary" to="/stats">回到學習統計</Link>
      </div>
    )
  const answers = new Map(data.answers.map((a) => [a.question_id, a]))
  // 依教材順序排列，同一篇文章的題目才會在一起
  const items = [...data.items].sort((a, b) => a.id.localeCompare(b.id, 'en', { numeric: true }))
  return (
    <AnswerReview
      title={quizName(data.attempt.quiz_key)}
      items={items}
      choices={Object.fromEntries(data.answers.map((a) => [a.question_id, a.choice ?? undefined]))}
      isRight={(item) => answers.get(item.id)?.is_correct ?? false}
      seconds={data.attempt.seconds}
      note={items.length < data.answers.length && <p className="text-sm text-ink-2">有 {data.answers.length - items.length} 題已從教材移除，沒有列出。</p>}
    >
      <button className="btn btn-primary" onClick={() => navigate('/stats')}>回到學習統計</button>
    </AnswerReview>
  )
}
