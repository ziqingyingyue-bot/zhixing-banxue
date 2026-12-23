# 致謝與第三方引用

行知伴學的完成，離不開許多開源作者、平台與基礎設施的長期投入。本專案的原創源碼、文件與介面以 [PolyForm Noncommercial License 1.0.0](LICENSE) 提供，僅限非商業用途；下列第三方專案、商標與平台仍歸各自權利人所有，並依其原有條款使用。

## 直接使用的開源套件

以下版本取自 `server/package-lock.json`（2026-12 鎖定）。完整直接與傳遞依賴共 **83 個套件**，逐項名稱、版本、聲明授權與連結見 **[docs/THIRD_PARTY_COMPONENTS.md](docs/THIRD_PARTY_COMPONENTS.md)**。

| 套件 | 鎖定版本 | 在本專案中的用途 | 來源與連結 | 聲明授權 |
|---|---|---|---|---|
| **Express** | `4.22.3` | Node.js BFF 的 HTTP 路由、JSON 中介層、錯誤處理與靜態頁服務 | [GitHub](https://github.com/expressjs/express) · [npm](https://www.npmjs.com/package/express) | MIT |
| **mysql2** | `3.24.6` | MySQL 連線池、交易、預查詢與結果型別轉換 | [GitHub](https://github.com/sidorares/node-mysql2) · [npm](https://www.npmjs.com/package/mysql2) | MIT |
| **dotenv** | `16.6.1` | 從本機 `.env` 載入執行環境設定；範例檔不含真實密鑰 | [GitHub](https://github.com/motdotla/dotenv) · [npm](https://www.npmjs.com/package/dotenv) | BSD-2-Clause |
| **node-sql-parser** | `5.4.0` | 開發測試用：解析 SQL 與檢查遷移語法；非運行時必要依賴 | [GitHub](https://github.com/taozhi8833998/node-sql-parser) · [npm](https://www.npmjs.com/package/node-sql-parser) | Apache-2.0 |

上述套件引入的 79 個傳遞依賴包含 `body-parser`、`cookie`、`qs`、`iconv-lite`、`long`、`lru.min`、`sql-escaper` 等，分別由 Express、mysql2、dotenv 與 node-sql-parser 的作者與社群維護；其完整名單和各自聲明授權均已列在上述清單，衷心感謝每一位維護者、貢獻者與安全回報者。

## 平台、執行環境與工具

| 名稱 | 連結 | 在本專案中的角色 | 備註 |
|---|---|---|---|
| **Node.js** | [nodejs.org](https://nodejs.org/) · [GitHub](https://github.com/nodejs/node) | 後端執行環境與內建 `fetch`、`crypto`、`node:test` 等能力 | Node.js 依其 MIT 風格許可；本專案要求 ≥ 18 |
| **MySQL** | [mysql.com](https://www.mysql.com/) · [MySQL 文件](https://dev.mysql.com/doc/) | 學習資料、帳號、配額、訂單與同步的關聯式資料庫；本專案透過 mysql2 連接使用者自備的 MySQL 8+，不隨倉庫分發 MySQL 伺服器 | MySQL 為 Oracle 的商標與產品；伺服器依其 GPL／商業授權取得 |
| **微信小程式平台與開發者工具** | [小程式開發文件](https://developers.weixin.qq.com/miniprogram/dev/framework/) · [開發者工具下載](https://developers.weixin.qq.com/miniprogram/dev/devtools/download.html) | 小程式頁面執行、登入、圖片與 API 權限；使用者以自有 AppID 或測試號在開發者工具預覽 | 微信、WeChat、微信支付等名稱與商標歸騰訊及相關權利人 |
| **微信支付 v3／商戶平台** | [微信支付商戶平台](https://pay.weixin.qq.com/) · [API v3 開發文件](https://pay.weixin.qq.com/wiki/doc/apiv3/index.shtml) | 正式模式可選的支付、退款與回調驗簽標的；預設以本地 Mock 流程演示，不附商戶號、憑證或私鑰 | 商戶接入受微信支付協議約束；本專案非微信官方產品 |
| **Python 與 Pillow（PIL）** | [Python](https://www.python.org/) · [Pillow](https://python-pillow.org/) · [GitHub](https://github.com/python-pillow/Pillow) | 僅開發期 `scripts/gen_icons.py` 用於生成小程式 TabBar 圖示；不參與伺服器或小程式執行 | Pillow 為 MIT-CMU／HPND 類開放源碼許可；圖示為本專案以腳本生成的資產 |

## 感謝與致敬

- **感謝 Express、mysql2、dotenv、node-sql-parser 的作者與維護者**，以及所有傳遞依賴的開發者。你們使 HTTP、資料庫、交易、設定與 SQL 工具變得可靠，讓本專案能把精力放在學習流程與安全設計。
- **感謝 Node.js、MySQL、Pillow 社群與所有測試者、翻譯者、資安研究者**。一個能被信賴的學習產品，背後是無數基礎設施與看不見的維護工作。
- **感謝微信小程式與微信支付生態文件、開源範例的貢獻者**，讓開發者能理解登入、會話、訂閱訊息、支付簽章與內容安全的規範。本專案僅使用官方平台能力與公開協議，與騰訊、微信均無隸屬、合作或背書關係。
- **感謝所有開源授權與許可工具的維護者**，包括 MIT、Apache-2.0、BSD、ISC、Unlicense 等授權文本與 SPDX 生態，讓軟體的歸屬與共享有清楚可依的邊界。

## 素材與內容邊界

- `docs/screenshots/` 三張介面截圖取自本專案自行錄製的演示，使用者可透過公開 README 查看，僅為學習示範內容；不包含真實學生個資。
- 小程式圖示由 `scripts/gen_icons.py` 以 Pillow 生成；展示文案、介面設計與教學示例由本專案整理。第三方教材、字型、圖片或開源專案若未隨倉庫提供，則不在本專案的授權範圍。
- 第三方 npm 套件依其發佈物內原許可，不因本專案採用 PolyForm Noncommercial License 而改變。第三方名稱與商標歸各自權利人所有，亦不代表其對本專案的背書。

再次誠摯感謝所有讓這個專案得以學習、成形與被檢驗的開源作者、平台維護者與社群。
