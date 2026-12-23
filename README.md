<div align="center">

# 行知伴學

**面向學習場景的 AI 學習助手**

[![狀態](https://img.shields.io/badge/狀態-公開展示-3B82F6?style=for-the-badge&labelColor=0B1628)](https://github.com/ziqingyingyue-bot/zhixing-banxue)
[![原始碼](https://img.shields.io/badge/原始碼-閉源-1E3A5F?style=for-the-badge&labelColor=0B1628)](#閉源與授權)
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

- **AI 答疑**：支援文字、拍照上傳與追問；預設以「先給引導、再逐步解析」的節奏回答，串流輸出讓思路不會被一次倒完。
- **錯題整理與複習**：把題目、學科、錯誤原因與掌握度整理成錯題本，配合複習狀態與到期提醒。
- **主題閱讀與書庫**：依主題組織閱讀材料，提供書籍詳情、AI 導讀、脈絡梳理與個人筆記。
- **帳號、權益與學習額度**：靜默登入、手機號綁定、會員／次數包、配額流水與權益狀態管理，包含未成年使用友善的額度與同意留痕設計。
- **同步與邀請**：學習資料可雲端同步，邀請碼用於雙方獲得 AI 次數獎勵。
- **雙端入口**：微信小程式作為主要操作端，另提供網頁版答疑與學習回顧入口；支援本機演示用的 Mock 登入、Mock 支付、Mock SMS 與引導式 Mock AI。

## 取得與運行

原始碼不在公開倉庫中，但公開提供**混淆後的演示運行包**，可供安裝、啟動與評測：

👉 **[下載最新演示運行版（GitHub Releases）](https://github.com/ziqingyingyue-bot/zhixing-banxue/releases/latest)**

- 資產名稱：`zhixing-banxue-runtime-v0.9.7.zip`，另附 `.sha256` 校驗檔。
- 需求：Windows 10／11 或可運行 Node.js 的系統、Node.js ≥ 18、MySQL 8.0+；預覽小程式介面需微信開發者工具，也可直接開啟內附的網頁版答疑頁。
- 運行包內附完整安裝說明。解壓後建立資料庫、執行資料庫遷移，再啟動後端即可；預設為本地 Mock 演示模式，不需要真實微信商戶號、短信或 AI Key。
- 這是演示發行版，不是直接面向公網生產環境的部署包；發行包不含原始源碼、開發測試、歷史記錄或任何真實帳號、密鑰與使用者資料。

### 安裝流程（摘要）

```powershell
mysql -u root -p -e "CREATE DATABASE IF NOT EXISTS zhixing_banxue DEFAULT CHARACTER SET utf8mb4;"
Expand-Archive .\zhixing-banxue-runtime-v0.9.7.zip -DestinationPath .
cd .\zhixing-banxue-runtime-v0.9.7\server
Copy-Item .\.env.example .\.env
node .\scripts\migrate.js
node .\src\index.js
```

啟動後開啟 `http://127.0.0.1:3000/ui` 即可查看網頁版；更多細節見運行包內的 `README.md`。

## 技術關鍵詞

`WeChat Mini Program` · `Node.js` · `MySQL` · `AI 答疑` · `串流輸出` · `錯題本` · `學習同步` · `權益與配額`

## 閉源與授權

本專案為**專有且保密的閉源軟體**，著作權歸 © 2026 洛影淵（ziqingyingyue-bot）所有，保留所有權利。原始碼、開發文件與測試不在公開倉庫中；公開的展示資料、截圖與混淆運行包僅供依發布條款下載、安裝與非商業評測，未經書面授權不得複製、修改、轉售、再分發或去除保護。詳見倉庫內授權檔。

第三方開源元件與其依賴仍受各自許可保護。公開展示僅使用專案自行提供的演示素材，不包含真實使用者個資或真實服務憑證。
