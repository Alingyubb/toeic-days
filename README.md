# TOEIC 60 Days

兩個人一起使用的多益學習網站：60 天課程、單字間隔複習、測驗與模擬考、錯題本和雙人進度。目標是從初學者走到 550 分。

- 前端：React、TypeScript、Vite、Tailwind CSS
- 帳號與資料庫：Supabase（Postgres + Auth），以 RLS 限制每個人只能存取自己的資料
- 部署：GitHub Pages，由 GitHub Actions 手動觸發
- 不使用需要付費的 AI API

## 功能

| 頁面 | 內容 |
|---|---|
| 今日 | 目前天數、今日任務、學習時間、熱力圖、弱點、另一位的進度 |
| 計畫 | 60 天課程，每天都可以自由選擇 |
| 單字 | 單字卡（看英文、看中文、聽發音、拼字）、單字庫、個人清單、自建單字、匯出 CSV |
| 複習 | 依 1、3、7、14、30 天安排，按照熟悉度調整 |
| 練習 | 文法、聽力、閱讀、Part 1～7 題型、單字測驗、錯題本 |
| 測驗 | 6 次週測、2 次半套模考、2 次完整模考，限時作答，交卷後逐題解析 |
| 進度 | 本週排行榜、累計進度、打卡紀錄、共同目標 |
| 統計 | 每週變化、各題型正確率、測驗紀錄、非官方分數估算、徽章 |
| 設定 | 暱稱、每日目標、成績共享、深淺色、備份與還原、變更密碼 |

已載入的課程可以在斷線後繼續作答，紀錄會先存在裝置上，連線後自動上傳。首次開啟課程、讀取照片及下載語音需要連線。

## 在本機執行

需要 [Node.js](https://nodejs.org/) 24 以上。

```powershell
npm install
```

先用測試帳號試用，不需要任何設定。開兩個終端機視窗，各執行一個：

```powershell
npm run mock
```

```powershell
npm run dev:mock
```

開啟 <http://localhost:5174>，帳號 `a@example.test` 或 `b@example.test`，密碼 `local-test-only`。資料只存在記憶體，重新啟動就會清空。

要連到真正的資料庫，先完成 [Supabase 設定](docs/SUPABASE_SETUP.md)，再執行：

```powershell
npm run dev
```

## 文件

| 文件 | 內容 |
|---|---|
| [使用說明](docs/USER_GUIDE.md) | 給兩位使用者看的操作方式 |
| [Supabase 設定](docs/SUPABASE_SETUP.md) | 建立資料庫、白名單和帳號 |
| [部署網站](docs/DEPLOY.md) | 發布到 GitHub Pages 與更新版本 |
| [備份與還原](docs/BACKUP.md) | 個人備份、自動備份、換資料庫 |
| [教材撰寫指南](docs/CONTENT_GUIDE.md) | 修改單字、題目和課程 |
| [CLAUDE.md](CLAUDE.md) | 開發規範與已確認的決定 |

## 常用指令

| 指令 | 用途 |
|---|---|
| `npm run dev` | 連到真正資料庫的開發模式 |
| `npm run mock`、`npm run dev:mock` | 用假資料開發與測試 |
| `npm test` | 資料庫權限、同步、複習機制、出題和備份測試 |
| `npm run check:content` | 檢查教材 |
| `npm run build` | 型別檢查並建置到 `dist/` |

## 專案結構

```
content/            教材：課綱、每日課程、測驗、照片題、個人單字清單
docs/               文件
ops/                資料庫自動備份範本（給另一個私人 repo 使用）
public/             圖示、音檔、照片
scripts/            教材檢查、發布工具、本機模擬後端
src/
  auth/             登入狀態
  components/       共用元件
  content/          教材的型別、載入與檢查規則
  data/             離線佇列、同步、統計、備份
  lib/              日期、間隔複習、分數估算等純函式
  pages/            各頁面
  quiz/             出題、練習模式、考試模式
  study/            單字卡、每日任務、徽章
supabase/migrations 資料庫結構與權限
tests/              自動測試
```

## 說明

- 所有題目都是自行編寫，不是官方考題。
- 分數估算只依據自編模擬測驗，是非官方參考值，不代表多益成績。
- TOEIC 是 ETS 的註冊商標。本專案與 ETS 無關，也未經其認可。
