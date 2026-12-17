/** 載入中，或載入失敗時提供重試 */
export function Loading({ failed, retry }: { failed?: boolean; retry?: () => void }) {
  if (!failed) return <p className="p-6 text-ink-2" role="status">載入中…</p>
  return (
    <div className="card grid justify-items-start gap-4 p-6" role="alert">
      <p>內容載入失敗，請檢查網路後再試一次。</p>
      <button className="btn btn-primary" onClick={retry ?? (() => location.reload())}>再試一次</button>
    </div>
  )
}
