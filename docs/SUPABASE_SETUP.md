# Supabase 設定步驟

整個網站只需要一個 Supabase 專案。開發和測試使用本機模擬後端（`npm run mock`），不會碰到這裡的資料。

Supabase 後台的選單名稱偶爾會調整；如果找不到，用後台的搜尋功能找相同的英文名稱。

## 1. 建立專案

1. 到 <https://supabase.com> 註冊或登入。
2. 按 **New project**，名稱可以填 `toeic`。
3. 產生資料庫密碼，存進你的密碼管理器。網站不會用到它，也不要貼到聊天或檔案裡。
4. 地區選離台灣近的，例如 Tokyo 或 Singapore。

## 2. 建立資料表

1. 左側開啟 **SQL Editor**，新增一個查詢。
2. 依照檔名順序，分別貼上 `supabase/migrations/` 裡每個檔案的全部內容，各按一次 **Run**。
3. 之後網站更新若新增了 migration 檔案，只要再執行新的那幾個，不要重複執行舊的。

## 3. 加入允許註冊的 Email

在 SQL Editor 執行以下內容，換成你們兩人的 Email，並且**全部用小寫**。這段不要存進專案檔案。

```sql
insert into private.allowed_emails (email) values
  ('第一個人的 email'),
  ('第二個人的 email');
```

## 4. 關閉驗證信

1. 到 **Authentication → Sign In / Providers**，在頁面最上方的 **User Signups** 區塊關閉 **Confirm email**，再按 **Save changes**。
2. 同一區塊的 **Allow new users to sign up** 保持開啟，**Allow anonymous sign-ins** 保持關閉。
3. 點開下方的 **Email**，把 **Minimum password length** 改成 `8`，再按 **Save**。

名單外的 Email 仍然無法註冊，因為資料庫會直接拒絕。

## 5. 把網站連到專案

1. 把專案根目錄的 `.env.example` 複製成 `.env.local`。
2. 在 Supabase 的專案設定找到 **Project URL** 和 **Publishable key**，填進 `.env.local`。
3. 重新啟動 `npm run dev`。

`.env.local` 已設定為不會上傳到 GitHub。
**不要**使用 `service_role` 或 `secret` 開頭的金鑰，它們可以繞過所有權限。

## 忘記密碼

Supabase 內建的重設信只能寄給專案成員，所以由管理者在 **SQL Editor** 直接設定新密碼。把 Email 和臨時密碼換掉後執行：

```sql
update auth.users
set encrypted_password = extensions.crypt('臨時密碼', extensions.gen_salt('bf'))
where email = '對方的 email';
```

對方用臨時密碼登入後，到「設定 → 變更密碼」改成自己的密碼。執行完請清空 SQL Editor，不要儲存這段查詢。
