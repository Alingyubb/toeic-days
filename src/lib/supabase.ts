import { createClient, type SupabaseClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined

/** 尚未設定環境變數時為 null，畫面會顯示設定提示。 */
export const supabase: SupabaseClient | null =
  url && key
    ? // 路由用掉了網址的 hash，所以驗證流程改用 query string（PKCE）
      createClient(url, key, { auth: { flowType: 'pkce', persistSession: true, autoRefreshToken: true } })
    : null
