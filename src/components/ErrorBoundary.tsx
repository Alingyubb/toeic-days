import { Component, type ReactNode } from 'react'

/** 畫面發生未預期的錯誤時，提供重新載入，而不是整頁空白 */
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  render() {
    if (!this.state.failed) return this.props.children
    return (
      <div className="mx-auto grid min-h-dvh max-w-md content-center justify-items-start gap-4 p-6" role="alert">
        <h1 className="text-2xl font-bold">畫面發生錯誤</h1>
        <p>請先確認網路連線。離線時可從選單返回已載入的頁面，連線後再重新載入。</p>
        <button className="btn btn-primary" onClick={() => location.reload()}>重新載入</button>
      </div>
    )
  }
}
