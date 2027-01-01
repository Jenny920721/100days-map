# 百日謊言・京城世界觀地圖（GitHub Pages + Supabase 版）

繁體中文非官方粉絲導覽。網站本體是靜態檔案（放 GitHub Pages），
留言與遊戲成績存在 Supabase（免費方案即可）。

## 檔案說明

| 檔案 | 用途 |
|---|---|
| `index.html` | 網站本體（七個地點、換裝遊戲等全部互動） |
| `assets/` | 圖片、影片、音檔（486 個，約 105MB） |
| `supabase-config.js` | **你要填** Supabase URL 與 anon key |
| `supabase-bridge.js` | 前端串接：留言、成績、排行榜、成績圖下載 |
| `supabase-schema.sql` | 建表 + RLS 權限，貼到 Supabase SQL Editor 執行 |

## 步驟一：註冊 Supabase 並建專案

1. 到 https://supabase.com 用 GitHub 或 Email 註冊（免費）。
2. New project → 取名（例如 `100days`）→ 設資料庫密碼（自己保管好）→ Region 選離台灣近的（例如 Northeast Asia / Tokyo）→ Create。
3. 等專案建好（約 1–2 分鐘）。

## 步驟二：建資料表

1. 左側選單 **SQL Editor** → New query。
2. 把 `supabase-schema.sql` 整份貼上 → **Run**。
3. 看到 Success 就好。左側 **Table Editor** 應該出現 `messages` 和 `scores` 兩張表。

權限設計（RLS）：任何人可以讀留言/排行榜、可以新增；
不能直接改或刪別人的留言。刪除要輸入留言時設的密碼（走 `delete_message`），
檢舉累計 5 次自動隱藏（走 `report_message`）。站主刪留言直接在 Table Editor 刪那一列。

## 步驟三：填鑰匙

1. Supabase 後台 → **Project Settings → API**。
2. 複製 **Project URL** 和 **anon public** key。
3. 打開 `supabase-config.js`，把 `YOUR_SUPABASE_URL`、`YOUR_SUPABASE_ANON_KEY` 換掉。

⚠️ anon key 可以公開放前端（權限由 RLS 控制）；
**service_role key 絕對不要放進任何前端檔案或 GitHub**，它能繞過所有權限。

## 步驟四：推上 GitHub Pages

1. 在 GitHub 建一個新的 repository（例如 `100days-map`），公開（Public）才能用免費 Pages。
2. 把這個資料夾的全部檔案推上去（`index.html` 要在 repo 根目錄）。
   - 網頁上傳：repo 頁面 → Add file → Upload files（檔案多、約 105MB，網頁上傳可能很慢，建議用 Git 指令或 GitHub Desktop）。
   - Git 指令：
     ```
     cd 100days-github
     git init
     git add .
     git commit -m "百日謊言京城地圖"
     git branch -M main
     git remote add origin https://github.com/你的帳號/100days-map.git
     git push -u origin main
     ```
3. repo → **Settings → Pages** → Source 選 `Deploy from a branch` → Branch 選 `main` / `(root)` → Save。
4. 等 1–2 分鐘，網址會是 `https://你的帳號.github.io/100days-map/`。

## 步驟五：測試

打開你的 GitHub Pages 網址：
- 典當舖留一張吊牌、京城日報寫一句祝賀 → 換手機或無痕視窗打開，留言還在 = 成功。
- 喜園玩完一局 → 結算畫面按「下載成績圖」會有圖、「排行榜」看得到成績。

## 注意事項

- 沒填 `supabase-config.js` 時網站照常能玩，留言只存自己裝置（原本行為）。
- 留言密碼是前端 SHA-256 後才送出，資料庫不存明碼；但這是輕量防刪機制，不要用重要密碼。
- Supabase 免費專案閒置約一週會暫停（paused），到後台按 Restore 就能恢復，資料不會不見。
- 圖片來源標示在站內各區下方；官方網站 https://100days-of-deception.com
