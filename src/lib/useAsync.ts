import { useEffect, useRef, useState } from 'react'

interface AsyncState<T> {
  data: T | undefined
  failed: boolean
  retry: () => void
}

/** 依 key 載入一次資料；key 改變才會重新載入 */
export function useAsync<T>(load: () => Promise<T>, key: string): AsyncState<T> {
  const [state, setState] = useState<{ key: string; data?: T; failed?: boolean }>({ key })
  const [attempt, setAttempt] = useState(0)
  const latest = useRef(load)
  useEffect(() => {
    latest.current = load
  })
  useEffect(() => {
    let active = true
    setState({ key })
    latest.current().then(
      (data) => active && setState({ key, data }),
      () => active && setState({ key, failed: true }),
    )
    return () => {
      active = false
    }
  }, [key, attempt])
  const current = state.key === key ? state : undefined
  return { data: current?.data, failed: current?.failed ?? false, retry: () => setAttempt((n) => n + 1) }
}
