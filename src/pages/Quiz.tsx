import { useNavigate, useSearchParams } from 'react-router-dom'
import { Loading } from '@/components/Loading'
import { useStudy } from '@/data/StudyProvider'
import { taipeiDate } from '@/lib/srs'
import { useAsync } from '@/lib/useAsync'
import { ExamRunner } from '@/quiz/ExamRunner'
import { buildQuiz } from '@/quiz/items'
import { QuizRunner } from '@/quiz/QuizRunner'
import { useCompleteTask } from '@/study/tasks'

/** 只接受站內路徑，避免網址參數把人帶到別的地方 */
export function returnPath(params: URLSearchParams, fallback: string): string {
  const from = params.get('from')
  return from && /^\/[a-z0-9/-]*$/.test(from) && !from.startsWith('//') ? from : fallback
}

export const quizLink = (key: string, from: string) => `/quiz?key=${encodeURIComponent(key)}&from=${encodeURIComponent(from)}`

export function QuizPage() {
  const [params] = useSearchParams()
  const key = params.get('key') ?? ''
  return <QuizSession key={key} quizKey={key} exitTo={returnPath(params, '/practice')} />
}

function QuizSession({ quizKey, exitTo }: { quizKey: string; exitTo: string }) {
  const study = useStudy()
  const complete = useCompleteTask()
  const navigate = useNavigate()
  // 題目在進入時產生一次；作答途中進度改變也不會換題
  const { data: quiz, failed, retry } = useAsync(() => buildQuiz(quizKey, { ...study, today: taipeiDate() }), quizKey)
  const exit = () => navigate(exitTo)

  if (quiz === undefined) return <Loading failed={failed} retry={retry} />
  if (!quiz || quiz.items.length === 0)
    return (
      <div className="card grid justify-items-start gap-4 p-6">
        <p>{quiz ? '目前沒有符合條件的題目。先學幾個單字或做幾題練習再回來。' : '找不到這份測驗。'}</p>
        <button className="btn btn-primary" onClick={exit}>返回</button>
      </div>
    )
  const Runner = quiz.exam ? ExamRunner : QuizRunner
  return <Runner quiz={quiz} onComplete={() => quiz.task && complete(quiz.task.day, quiz.task.task)} onExit={exit} />
}
