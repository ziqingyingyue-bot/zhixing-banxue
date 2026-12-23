<div align="center">

# 行知伴學

**面向學習場景的 AI 學習助手**

[![原始碼](https://img.shields.io/badge/原始碼-公開可讀-3B82F6?style=for-the-badge&labelColor=0B1628)](https://github.com/ziqingyingyue-bot/zhixing-banxue)
[![授權](https://img.shields.io/badge/授權-僅限非商業使用-1E3A5F?style=for-the-badge&labelColor=0B1628)](#授權與使用邊界)
[![版本](https://img.shields.io/badge/版本-v0.9.7-4F8CFF?style=for-the-badge&labelColor=0B1628)](https://github.com/ziqingyingyue-bot/zhixing-banxue/releases/latest)

從一道卡住的題開始，讓提問、理解、整理與複習連成一條路。

</div>

---

## 產品預覽

> 以下介面取自專案演示，均為學習示範內容；截圖頂部的除錯連線提示為開發版畫面。

<table>
<tr>
<td width="33.33%" align="center"><img src="docs/screenshots/ai-math-tutoring.png" width="100%" alt="AI 答疑：拍照上傳數學題，依題意、考點與易錯點分步講解"></td>
<td width="33.33%" align="center"><img src="docs/screenshots/ai-reading-tutoring.png" width="100%" alt="AI 答疑：依文章逐段追問，以提示及分步方式引導閱讀理解"></td>
<td width="33.33%" align="center"><img src="docs/screenshots/mistake-book.png" width="100%" alt="錯題本：依學科整理題目、掌握度與複習狀態"></td>
</tr>
<tr>
<td align="center"><b>AI 答疑</b><br/>拍照提問與分步解析</td>
<td align="center"><b>引導式學習</b><br/>按你的卡點繼續追問</td>
<td align="center"><b>錯題本</b><br/>把不會的題留下來複習</td>
</tr>
</table>

## 它能做什麼

- **AI 答疑**：支援文字、拍照上傳與追問；以「先給引導、再逐步解析」的節奏回答，串流輸出讓思路不會被一次倒完。
- **錯題整理與複習**：把題目、學科、錯誤原因與掌握度整理成錯題本，配合複習狀態與到期提醒。
- **主題閱讀與書庫**：依主題組織閱讀材料，提供書籍詳情、AI 導讀、脈絡梳理與個人筆記。
- **帳號、權益與學習額度**：靜默登入、手機號綁定、會員／次數包、配額流水與權益狀態管理，包含未成年使用友善的額度與同意留痕設計。
- **同步與邀請**：學習資料可雲端同步，邀請碼用於雙方獲得 AI 次數獎勵。
- **雙端入口**：微信小程式作為主要操作端，另提供網頁版答疑頁；支援本機演示用的 Mock 登入、Mock 支付、Mock SMS 與引導式 Mock AI。

## 原始碼結構

```text
zhixing-banxue/
├─ miniprogram/             微信小程式：頁面、元件、服務、Mock 與分包
├─ server/                  Node.js BFF：帳號、配額、錯題、書庫、同步、支付、AI 代理
│  ├─ src/                  路由、服務、仲介層、資料庫與 AI 適配
│  ├─ migrations/           MySQL 遷移腳本
│  ├─ scripts/              遷移、種子與煙霧檢查腳本
│  ├─ test/                 140 項自動化測試
│  └─ ui/                   網頁版答疑頁
├─ docs/                    設計、資料庫、支付、同步與驗收文件
├─ scripts/                 小程式靜態檢查與煙霧腳本
├─ i18n/                    國際化文案
└─ project.config.json      微信開發者工具專案設定
```

## 安裝與運行

### 方式一：從原始碼啟動（推薦開發者）

**環境需求**

| 元件 | 版本 |
|---|---|
| Node.js | ≥ 18（需要內建 `fetch` 與 `AbortSignal.timeout`） |
| MySQL | 8.0+（InnoDB / utf8mb4） |
| 微信開發者工具 | 穩定版（僅預覽小程式時需要，可用測試 AppID） |

以下以 Windows PowerShell 為例：

```powershell
# 1. 取得原始碼
git clone https://github.com/ziqingyingyue-bot/zhixing-banxue.git
cd .\zhixing-banxue\server

# 2. 安裝後端依賴
npm ci

# 3. 建立資料庫（MySQL 已在 PATH 時；否則請用資料庫管理工具執行同等 SQL）
mysql -u root -p -e "CREATE DATABASE IF NOT EXISTS zhixing_banxue DEFAULT CHARACTER SET utf8mb4;"

# 4. 準備本機設定（非生產環境有開發預設值；資料庫帳號不同才需修改 DB_*）
Copy-Item .\.env.example .\.env

# 5. 建表並寫入種子資料
node .\scripts\migrate.js

# 6. 啟動後端
node .\src\index.js
```

看到 `[zhixing] listening on :3000 (development)` 即表示啟動成功：

- 存活檢查：<http://127.0.0.1:3000/api/health>
- 就緒檢查：<http://127.0.0.1:3000/api/ready>（資料庫連通才回傳 200）
- 網頁版答疑：<http://127.0.0.1:3000/ui>

> 不需要一開始就申請真實微信商戶號或 AI Key：`.env.example` 預設開啟 `WX_MOCK=1`、`PAY_MOCK=1`、`SMS_PROVIDER=mock`、`AI_MOCK=1`。要接真實 AI 時，將 `AI_MOCK=0` 並填寫 `DSH_BASE_URL`、`DSH_API_KEY` 等欄位即可。真實密鑰只放自己的 `.env`，不要提交。

### 方式二：開啟微信小程式

1. 微信開發者工具 → 導入專案 → 選擇本倉庫根目錄。
2. 填入自己的 AppID，或選擇「測試號」。
3. 詳情 → 本地設定 → 勾選「不檢查合法網域、web-view、TLS 版本以及 HTTPS 憑證」。
4. 先依方式一啟動本地後端，再於開發者工具編譯執行小程式。

### 方式三：下載整合運行包

不想手動 `npm ci` 時，可直接到 **[Releases](https://github.com/ziqingyingyue-bot/zhixing-banxue/releases/latest)** 下載 `zhixing-banxue-runtime-v0.9.7.zip`（已含執行所需依賴與說明）。仍需自備 Node.js 與 MySQL，依壓縮包內 `README.md` 啟動即可。

### 執行測試

```powershell
cd .\server
npm test
```

本版共 140 項測試，覆蓋配額、訂單狀態機、支付簽章、錯題解析、同步、邀請、SSE、熔斷、觀測與 UI 契約。

## 技術棧

`WeChat Mini Program` · `JavaScript` · `Node.js ≥ 18` · `Express` · `MySQL 8` · `SSE / NDJSON` · `AI 答疑` · `風險控制與配額`

## 授權與使用邊界

本專案（原創源碼、文件、介面設計與發行包）以 **PolyForm Noncommercial License 1.0.0** 提供，**僅限非商業用途，禁止商用**。允許個人學習、研究、實驗、修改與非商業分享；不得將本專案用於收費產品、付費託管、商業內部部署或其他商業用途。如需商業授權，必須事先取得版權持有人的書面許可；本專案目前不授予任何商業權利。全文見 [LICENSE](LICENSE)。

- 完整致謝、直接依賴來源連結與授權一覽見 **[ACKNOWLEDGEMENTS.md](ACKNOWLEDGEMENTS.md)**；由鎖文件產生的全部第三方套件名單見 **[docs/THIRD_PARTY_COMPONENTS.md](docs/THIRD_PARTY_COMPONENTS.md)**。
- 第三方 npm 套件與其他元件依其各自原有許可，不因本專案而降級或升級。
- 開源不等於放棄隱私：倉庫不含真實 `.env`、密鑰、憑證、使用者資料、訂單或真實支付資料；演示截圖僅為學習示範內容。
- 公開演示資料、運行包同樣僅供非商業評測；第三方元件不因本專案而改變其原有許可。
- 本軟體按「現狀」提供，不附任何明示或默示的商業保證；真實上線前請自行完成 HTTPS、密鑰輪換、微信商戶與內容／個資合規。
