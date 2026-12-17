# 備份與還原

學習紀錄存在 Supabase。免費方案不保證能下載官方備份，所以準備了兩種方式。

## 個人備份（建議每個月一次）

**設定 → 備份學習紀錄 → 下載備份**，會得到一個 JSON 檔，包含你自己的所有紀錄。

還原時按「從備份還原」選擇檔案。每筆紀錄都有固定編號，重複還原不會重複計算，也不會刪除現有資料。

## 自動備份

`ops/backup.yml` 會每 3 天匯出整個資料庫，同時讓免費的 Supabase 專案不會因為閒置而暫停。

備份含有兩人的學習紀錄，**一定要放在另一個私人 repo**，不可以放進本專案的公開 repo。

1. 在 GitHub 建立一個 **Private** repo，例如 `toeic-backup`。
2. 把 `ops/backup.yml` 複製到那個 repo 的 `.github/workflows/backup.yml`。
3. 在 Supabase 按上方的 **Connect**，複製 **Session pooler** 的連線字串，把 `[YOUR-PASSWORD]` 換成資料庫密碼。GitHub Actions 不支援 IPv6，所以不能用 Direct connection。
4. 在私人 repo 的 **Settings → Secrets and variables → Actions → Secrets** 新增 `SUPABASE_DB_URL`，貼上連線字串。這個字串等同資料庫密碼，只能放在 Secrets。
5. **Actions → 備份學習紀錄 → Run workflow** 手動執行一次，確認 `backups/` 出現檔案。

## 換到新的 Supabase 專案

1. 在舊網站各自下載個人備份。
2. 依 [Supabase 設定](SUPABASE_SETUP.md) 建立新專案，並更新網站的兩個連線設定。
3. 兩人在新網站重新註冊，再各自從備份還原。
