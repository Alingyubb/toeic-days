import { lazy, Suspense, type ComponentType } from 'react'
import { HashRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AuthProvider, useAuth } from '@/auth/AuthProvider'
import { ErrorBoundary } from '@/components/ErrorBoundary'
import { Layout } from '@/components/Layout'
import { Loading } from '@/components/Loading'
import { StatsProvider } from '@/data/StatsProvider'
import { StudyProvider } from '@/data/StudyProvider'
import { Home } from '@/pages/Home'
import { Login } from '@/pages/Login'
import { Today } from '@/pages/Today'

/** 不常用的頁面點進去才載入，加快第一次開啟的速度 */
function page<K extends string>(load: () => Promise<Record<K, ComponentType>>, name: K) {
  return lazy(async () => ({ default: (await load())[name] }))
}
const Plan = page(() => import('@/pages/Plan'), 'Plan')
const DayPage = page(() => import('@/pages/Day'), 'DayPage')
const GrammarLesson = page(() => import('@/pages/Day'), 'GrammarLesson')
const TipsPage = page(() => import('@/pages/Day'), 'TipsPage')
const QuizPage = page(() => import('@/pages/Quiz'), 'QuizPage')
const DrillPage = page(() => import('@/pages/Drill'), 'DrillPage')
const Practice = page(() => import('@/pages/Practice'), 'Practice')
const Mistakes = page(() => import('@/pages/Practice'), 'Mistakes')
const Lessons = lazy(async () => ({ default: (await import('@/pages/Practice')).Lessons }))
const Cards = page(() => import('@/pages/Cards'), 'Cards')
const Review = page(() => import('@/pages/Review'), 'Review')
const Library = page(() => import('@/pages/Library'), 'Library')
const StatsPage = page(() => import('@/pages/Stats'), 'StatsPage')
const AttemptPage = page(() => import('@/pages/Attempt'), 'AttemptPage')
const Together = page(() => import('@/pages/Together'), 'Together')
const Settings = page(() => import('@/pages/Settings'), 'Settings')

function SignedInArea() {
  const auth = useAuth()
  if (auth.status === 'loading') return <Loading />
  if (auth.status === 'signed-out') return <Navigate to="/" replace />
  // 換帳號時用 key 重建，避免兩人的資料混在一起
  const userId = auth.session.user.id
  return (
    <StudyProvider key={userId} userId={userId}>
      <StatsProvider>
        <Layout />
      </StatsProvider>
    </StudyProvider>
  )
}

export function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <HashRouter>
          <Suspense fallback={<Loading />}>
            <Routes>
              <Route path="/" element={<Home />} />
              <Route path="/login" element={<Login mode="login" />} />
              <Route path="/register" element={<Login mode="register" />} />
              <Route element={<SignedInArea />}>
                <Route path="/today" element={<Today />} />
                <Route path="/plan" element={<Plan />} />
                <Route path="/day/:day" element={<DayPage />} />
                <Route path="/day/:day/grammar" element={<GrammarLesson />} />
                <Route path="/day/:day/tips" element={<TipsPage />} />
                <Route path="/quiz" element={<QuizPage />} />
                <Route path="/drill" element={<DrillPage />} />
                <Route path="/practice" element={<Practice />} />
                <Route path="/grammar" element={<Lessons kind="grammar" />} />
                <Route path="/listening" element={<Lessons kind="listening" />} />
                <Route path="/reading" element={<Lessons kind="reading" />} />
                <Route path="/mistakes" element={<Mistakes />} />
                <Route path="/cards" element={<Cards />} />
                <Route path="/review" element={<Review />} />
                <Route path="/library" element={<Library />} />
                <Route path="/stats" element={<StatsPage />} />
                <Route path="/attempts/:id" element={<AttemptPage />} />
                <Route path="/together" element={<Together />} />
                <Route path="/settings" element={<Settings />} />
              </Route>
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </Suspense>
        </HashRouter>
      </AuthProvider>
    </ErrorBoundary>
  )
}
