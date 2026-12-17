import type { Session } from '@supabase/supabase-js'
import { createContext, use, useEffect, useState, type ReactNode } from 'react'
import { supabase } from '@/lib/supabase'
import { rememberSession } from './people'

type AuthState = { status: 'loading' } | { status: 'signed-out' } | { status: 'signed-in'; session: Session }

const AuthContext = createContext<AuthState>({ status: 'loading' })

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>(supabase ? { status: 'loading' } : { status: 'signed-out' })

  useEffect(() => {
    if (!supabase) return
    // 訂閱後會立刻收到 INITIAL_SESSION，不需要另外呼叫 getSession
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      if (session) rememberSession(session)
      setState(session ? { status: 'signed-in', session } : { status: 'signed-out' })
    })
    return () => data.subscription.unsubscribe()
  }, [])

  return <AuthContext value={state}>{children}</AuthContext>
}

export const useAuth = () => use(AuthContext)
