import { useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Loading } from '@/components/Loading'
import { useStudy } from '@/data/StudyProvider'
import { taipeiDate } from '@/lib/srs'
import { useAsync } from '@/lib/useAsync'
import { ExamRunner } from '@/quiz/ExamRunner'
import { buildDrill, forgetSeen, readSeen } from '@/quiz/drill'
import { DrillRunner } from '@/quiz/DrillRunner'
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
  const Session = key.startsWith('drill:') ? DrillSession : QuizSession
  return <Session key={key} quizKey={key} exitTo={returnPath(params, '/practice')} />
}

function DrillSession({ quizKey, exitTo }: { quizKey: string; exitTo: string }) {
  const study = useStudy()
  const navigate = useNavigate()
  // 每一輪用不同的 key，重新開始時才會換掉整個作答畫面
  const [round, setRound] = useState(0)
  const { data: drill, failed, retry } = useAsync(async () => {
    const built = await buildDrill(quizKey, { ...study, today: taipeiDate() }, readSeen(study.userId))
    if (built) forgetSeen(study.userId, built.restarted)
    return built
  }, `${quizKey}#${round}`)
  const exit = () => navigate(exitTo)
  if (drill === undefined) return <Loading failed={failed} retry={retry} />
  if (!drill || drill.first.length === 0) return <NoQuestions text={drill ? '這個範圍沒有題目，換題型或把範圍加大。' : '找不到這份練習。'} onExit={exit} />
  return <DrillRunner key={round} drill={drill} userId={study.userId} onRestart={() => setRound(round + 1)} onExit={exit} />
}

const NoQuestions = ({ text, onExit }: { text: string; onExit: () => void }) => (
  <div className="card grid justify-items-start gap-4 p-6">
    <p>{text}</p>
    <button className="btn btn-primary" onClick={onExit}>返回</button>
  </div>
)

function QuizSession({ quizKey, exitTo }: { quizKey: string; exitTo: string }) {
  const study = useStudy()
  const complete = useCompleteTask()
  const navigate = useNavigate()
  // 題目在進入時產生一次；作答途中進度改變也不會換題
  const { data: quiz, failed, retry } = useAsync(() => buildQuiz(quizKey, { ...study, today: taipeiDate() }), quizKey)
  const exit = () => navigate(exitTo)

  if (quiz === undefined) return <Loading failed={failed} retry={retry} />
  if (!quiz || quiz.items.length === 0)
    return <NoQuestions text={quiz ? '目前沒有符合條件的題目。先學幾個單字或做幾題練習再回來。' : '找不到這份測驗。'} onExit={exit} />
  const Runner = quiz.exam ? ExamRunner : QuizRunner
  return <Runner quiz={quiz} onComplete={() => quiz.task && complete(quiz.task.day, quiz.task.task)} onExit={exit} />
}
