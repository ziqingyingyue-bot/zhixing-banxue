# 第三方依賴清單（npm）

本清單由 `server/package-lock.json` 產生，記錄實際鎖定的直接與傳遞依賴。版本與授權欄位取自各套件在 lockfile／npm 中繼資料中的聲明；完整授權原文以各套件發佈物內附檔案為準。

- 安裝依賴條目（含巢狀版本）：83
- 不同名稱與版本組合：83
- 聲明授權統計：MIT 76 個、ISC 2 個、Apache-2.0 2 個、Unlicense 1 個、BSD-2-Clause 1 個、BSD-3-Clause 1 個

## 直接依賴

| 套件 | 版本 | 用途 | 授權 | 來源連結 |
| --- | --- | --- | --- | --- |
| `dotenv` | 16.6.1 | 載入 `.env` 本機設定 | BSD-2-Clause | [npm](https://www.npmjs.com/package/dotenv) · [registry](https://registry.npmjs.org/dotenv) |
| `express` | 4.22.3 | HTTP 路由、BFF 服務與中介層 | MIT | [npm](https://www.npmjs.com/package/express) · [registry](https://registry.npmjs.org/express) |
| `mysql2` | 3.24.6 | MySQL 連線、交易與預處理查詢 | MIT | [npm](https://www.npmjs.com/package/mysql2) · [registry](https://registry.npmjs.org/mysql2) |
| `node-sql-parser` | 5.4.0 | 開發測試：解析 SQL／遷移結構，執行期不安裝於生產環境 | Apache-2.0 | [npm](https://www.npmjs.com/package/node-sql-parser) · [registry](https://registry.npmjs.org/node-sql-parser) |

## 完整傳遞依賴

以下套件由上述直接依賴引入，一併致謝。類型為「開發」者僅供開發測試使用。

| 套件 | 版本 | 類型 | 聲明授權 | 連結 |
| --- | --- | --- | --- | --- |
| `@types/node` | 26.6.5 | 執行期 | MIT | [npm](https://www.npmjs.com/package/@types/node) |
| `@types/pegjs` | 0.10.6 | 開發 | MIT | [npm](https://www.npmjs.com/package/@types/pegjs) |
| `accepts` | 1.3.8 | 執行期 | MIT | [npm](https://www.npmjs.com/package/accepts) |
| `array-flatten` | 1.1.1 | 執行期 | MIT | [npm](https://www.npmjs.com/package/array-flatten) |
| `aws-ssl-profiles` | 1.1.2 | 執行期 | MIT | [npm](https://www.npmjs.com/package/aws-ssl-profiles) |
| `big-integer` | 1.6.52 | 開發 | Unlicense | [npm](https://www.npmjs.com/package/big-integer) |
| `body-parser` | 1.20.8 | 執行期 | MIT | [npm](https://www.npmjs.com/package/body-parser) |
| `bytes` | 3.1.2 | 執行期 | MIT | [npm](https://www.npmjs.com/package/bytes) |
| `call-bind-apply-helpers` | 1.0.2 | 執行期 | MIT | [npm](https://www.npmjs.com/package/call-bind-apply-helpers) |
| `call-bound` | 1.0.4 | 執行期 | MIT | [npm](https://www.npmjs.com/package/call-bound) |
| `content-disposition` | 0.5.4 | 執行期 | MIT | [npm](https://www.npmjs.com/package/content-disposition) |
| `content-type` | 1.0.5 | 執行期 | MIT | [npm](https://www.npmjs.com/package/content-type) |
| `cookie` | 0.7.2 | 執行期 | MIT | [npm](https://www.npmjs.com/package/cookie) |
| `cookie-signature` | 1.0.7 | 執行期 | MIT | [npm](https://www.npmjs.com/package/cookie-signature) |
| `debug` | 2.6.9 | 執行期 | MIT | [npm](https://www.npmjs.com/package/debug) |
| `depd` | 2.0.0 | 執行期 | MIT | [npm](https://www.npmjs.com/package/depd) |
| `destroy` | 1.2.0 | 執行期 | MIT | [npm](https://www.npmjs.com/package/destroy) |
| `dunder-proto` | 1.0.1 | 執行期 | MIT | [npm](https://www.npmjs.com/package/dunder-proto) |
| `ee-first` | 1.1.1 | 執行期 | MIT | [npm](https://www.npmjs.com/package/ee-first) |
| `encodeurl` | 2.0.0 | 執行期 | MIT | [npm](https://www.npmjs.com/package/encodeurl) |
| `es-define-property` | 1.0.1 | 執行期 | MIT | [npm](https://www.npmjs.com/package/es-define-property) |
| `es-errors` | 1.3.0 | 執行期 | MIT | [npm](https://www.npmjs.com/package/es-errors) |
| `es-object-atoms` | 1.1.2 | 執行期 | MIT | [npm](https://www.npmjs.com/package/es-object-atoms) |
| `escape-html` | 1.0.3 | 執行期 | MIT | [npm](https://www.npmjs.com/package/escape-html) |
| `etag` | 1.8.1 | 執行期 | MIT | [npm](https://www.npmjs.com/package/etag) |
| `finalhandler` | 1.3.2 | 執行期 | MIT | [npm](https://www.npmjs.com/package/finalhandler) |
| `forwarded` | 0.2.0 | 執行期 | MIT | [npm](https://www.npmjs.com/package/forwarded) |
| `fresh` | 0.5.2 | 執行期 | MIT | [npm](https://www.npmjs.com/package/fresh) |
| `function-bind` | 1.1.2 | 執行期 | MIT | [npm](https://www.npmjs.com/package/function-bind) |
| `generate-function` | 2.3.1 | 執行期 | MIT | [npm](https://www.npmjs.com/package/generate-function) |
| `get-intrinsic` | 1.3.0 | 執行期 | MIT | [npm](https://www.npmjs.com/package/get-intrinsic) |
| `get-proto` | 1.0.1 | 執行期 | MIT | [npm](https://www.npmjs.com/package/get-proto) |
| `gopd` | 1.2.0 | 執行期 | MIT | [npm](https://www.npmjs.com/package/gopd) |
| `has-symbols` | 1.1.0 | 執行期 | MIT | [npm](https://www.npmjs.com/package/has-symbols) |
| `hasown` | 2.0.4 | 執行期 | MIT | [npm](https://www.npmjs.com/package/hasown) |
| `http-errors` | 2.0.1 | 執行期 | MIT | [npm](https://www.npmjs.com/package/http-errors) |
| `iconv-lite` | 0.4.24 | 執行期 | MIT | [npm](https://www.npmjs.com/package/iconv-lite) |
| `iconv-lite` | 0.7.3 | 執行期 | MIT | [npm](https://www.npmjs.com/package/iconv-lite) |
| `inherits` | 2.0.4 | 執行期 | ISC | [npm](https://www.npmjs.com/package/inherits) |
| `ipaddr.js` | 1.9.1 | 執行期 | MIT | [npm](https://www.npmjs.com/package/ipaddr.js) |
| `is-property` | 1.0.2 | 執行期 | MIT | [npm](https://www.npmjs.com/package/is-property) |
| `long` | 5.3.2 | 執行期 | Apache-2.0 | [npm](https://www.npmjs.com/package/long) |
| `lru.min` | 1.1.5 | 執行期 | MIT | [npm](https://www.npmjs.com/package/lru.min) |
| `math-intrinsics` | 1.1.0 | 執行期 | MIT | [npm](https://www.npmjs.com/package/math-intrinsics) |
| `media-typer` | 0.3.0 | 執行期 | MIT | [npm](https://www.npmjs.com/package/media-typer) |
| `merge-descriptors` | 1.0.3 | 執行期 | MIT | [npm](https://www.npmjs.com/package/merge-descriptors) |
| `methods` | 1.1.2 | 執行期 | MIT | [npm](https://www.npmjs.com/package/methods) |
| `mime` | 1.6.0 | 執行期 | MIT | [npm](https://www.npmjs.com/package/mime) |
| `mime-db` | 1.52.0 | 執行期 | MIT | [npm](https://www.npmjs.com/package/mime-db) |
| `mime-types` | 2.1.35 | 執行期 | MIT | [npm](https://www.npmjs.com/package/mime-types) |
| `ms` | 2.0.0 | 執行期 | MIT | [npm](https://www.npmjs.com/package/ms) |
| `ms` | 2.1.3 | 執行期 | MIT | [npm](https://www.npmjs.com/package/ms) |
| `named-placeholders` | 1.1.6 | 執行期 | MIT | [npm](https://www.npmjs.com/package/named-placeholders) |
| `negotiator` | 0.6.3 | 執行期 | MIT | [npm](https://www.npmjs.com/package/negotiator) |
| `object-inspect` | 1.13.4 | 執行期 | MIT | [npm](https://www.npmjs.com/package/object-inspect) |
| `on-finished` | 2.4.1 | 執行期 | MIT | [npm](https://www.npmjs.com/package/on-finished) |
| `parseurl` | 1.3.3 | 執行期 | MIT | [npm](https://www.npmjs.com/package/parseurl) |
| `path-to-regexp` | 0.1.13 | 執行期 | MIT | [npm](https://www.npmjs.com/package/path-to-regexp) |
| `proxy-addr` | 2.0.8 | 執行期 | MIT | [npm](https://www.npmjs.com/package/proxy-addr) |
| `qs` | 6.16.1 | 執行期 | BSD-3-Clause | [npm](https://www.npmjs.com/package/qs) |
| `range-parser` | 1.2.1 | 執行期 | MIT | [npm](https://www.npmjs.com/package/range-parser) |
| `raw-body` | 2.5.3 | 執行期 | MIT | [npm](https://www.npmjs.com/package/raw-body) |
| `safe-buffer` | 5.2.1 | 執行期 | MIT | [npm](https://www.npmjs.com/package/safe-buffer) |
| `safer-buffer` | 2.1.2 | 執行期 | MIT | [npm](https://www.npmjs.com/package/safer-buffer) |
| `send` | 0.19.2 | 執行期 | MIT | [npm](https://www.npmjs.com/package/send) |
| `serve-static` | 1.16.3 | 執行期 | MIT | [npm](https://www.npmjs.com/package/serve-static) |
| `setprototypeof` | 1.2.0 | 執行期 | ISC | [npm](https://www.npmjs.com/package/setprototypeof) |
| `side-channel` | 1.1.1 | 執行期 | MIT | [npm](https://www.npmjs.com/package/side-channel) |
| `side-channel-list` | 1.0.1 | 執行期 | MIT | [npm](https://www.npmjs.com/package/side-channel-list) |
| `side-channel-map` | 1.0.1 | 執行期 | MIT | [npm](https://www.npmjs.com/package/side-channel-map) |
| `side-channel-weakmap` | 1.0.2 | 執行期 | MIT | [npm](https://www.npmjs.com/package/side-channel-weakmap) |
| `sql-escaper` | 1.5.2 | 執行期 | MIT | [npm](https://www.npmjs.com/package/sql-escaper) |
| `statuses` | 2.0.2 | 執行期 | MIT | [npm](https://www.npmjs.com/package/statuses) |
| `toidentifier` | 1.0.1 | 執行期 | MIT | [npm](https://www.npmjs.com/package/toidentifier) |
| `type-is` | 1.6.18 | 執行期 | MIT | [npm](https://www.npmjs.com/package/type-is) |
| `undici-types` | 8.9.0 | 執行期 | MIT | [npm](https://www.npmjs.com/package/undici-types) |
| `unpipe` | 1.0.0 | 執行期 | MIT | [npm](https://www.npmjs.com/package/unpipe) |
| `utils-merge` | 1.0.1 | 執行期 | MIT | [npm](https://www.npmjs.com/package/utils-merge) |
| `vary` | 1.1.2 | 執行期 | MIT | [npm](https://www.npmjs.com/package/vary) |

> 商標、作者與各套件原始碼版權歸各自權利人所有。此清單僅為歸屬與許可辨識之便利整理，不構成法律意見；若與套件實際 LICENSE 有差異，以套件發佈物中的原文為準。
