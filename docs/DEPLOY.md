# 部署到 GitHub Pages

網站只會在你手動按下部署時更新。平常推送程式碼只會執行檢查，不會影響正式網站。

## 第一次部署

### 1. 建立 repo 並上傳

repo 必須是公開的，因為免費帳號的 GitHub Pages 只支援公開 repo。上傳前確認 `.env.local`、`*.docx`、`backups/` 沒有被加入，它們已列在 `.gitignore`。

### 2. 設定資料庫連線

到 repo 的 **Settings → Secrets and variables → Actions → Variables**，新增兩個 **Repository variables**：

| 名稱 | 值 |
|---|---|
| `VITE_SUPABASE_URL` | Supabase 的 Project URL |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Supabase 的 Publishable key |

這兩個值本來就會出現在網站裡，所以用 Variables 就可以，資料安全由資料庫的 RLS 負責。**不要**填入 `sb_secret_` 或 `service_role` 開頭的金鑰。

### 3. 開啟 Pages

**Settings → Pages → Build and deployment → Source** 選擇 **GitHub Actions**。

### 4. 部署

**Actions → 部署網站 → Run workflow**。完成後，網址會是 `https://<帳號>.github.io/<repo 名稱>/`。

### 5. 告訴 Supabase 新網址

到 Supabase 的 **Authentication → URL Configuration**，把 **Site URL** 改成上面的網址。

## 更新網站

1. 在本機修改，執行 `npm test` 和 `npm run build`，並用 `npm run dev:mock` 實際操作一次。
2. 推送到 `main`，等「檢查」通過。
3. 如果 `supabase/migrations/` 有新檔案，**先**到 Supabase 的 SQL Editor 執行，再部署網站。
4. **Actions → 部署網站 → Run workflow**。

學習紀錄存在 Supabase，更新網站不會影響紀錄。如果開著舊版網頁而無法載入課程，請在連線時重新整理。

## 回到上一版

在 GitHub 從上次成功部署的 commit 建立修復分支，確認資料庫仍相容，再到 **Actions → 部署網站 → Run workflow** 選擇該分支部署。
