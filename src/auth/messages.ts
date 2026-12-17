/** 把 Supabase 的英文錯誤轉成使用者看得懂、知道下一步的說明。 */
export function authErrorMessage(error: { message: string; code?: string }): string {
  const { code, message } = error
  if (code === 'invalid_credentials') return 'Email 或密碼不正確，請再檢查一次。'
  if (code === 'user_already_exists') return '這個 Email 已經註冊過，請直接登入。'
  if (code === 'weak_password') return '密碼太簡單，請至少用 8 個字元，並混合英文和數字。'
  if (code === 'over_request_rate_limit') return '嘗試次數太多，請等幾分鐘再試。'
  // 白名單由資料庫 trigger 把關，被擋下時 Auth 只會回傳這個通用錯誤
  if (message.includes('Database error saving new user')) return '這個 Email 不在允許名單內，請確認是否輸入正確。'
  if (/fetch|network/i.test(message)) return '連不上伺服器，請檢查網路後再試。'
  return `發生錯誤：${message}`
}
