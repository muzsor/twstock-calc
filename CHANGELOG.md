# 變更紀錄

本專案採用 [Keep a Changelog](https://keepachangelog.com/zh-TW/1.1.0/) 格式;版本號遵循 [Semantic Versioning](https://semver.org/lang/zh-TW/)。

## [Unreleased]

## [1.6.0] — 2026-12-01

修正數個會算錯的地方，數字欄位改為點一下就能直接改寫，並強化安全性、離線更新與無障礙。

### Fixed
- **做空多筆回補時「設為損益兩平價 / 套用目標報酬」結果不對**：原本以全部股數算出單一回補價，卻只寫進第 1 筆。多筆回補時無法決定要改哪一筆，改為停用按鈕並說明，請參考「損益兩平回補價」。
- **區間試算的中心列與詳細試算不一致**（做空多筆回補）：原本以平均回補價、單筆手續費重算。現在中心列直接取詳細試算的結果，其他列各筆分開計手續費。
- **區間試算出現不合法的價位**：原本整張表用中心價的升降單位，跨 100 元時仍以 0.1 元遞增；低價股往下會出現多列 0 元。現在逐檔取合法價位，到最小價位就停止。
- **損益兩平價照著賣反而虧錢**：原本把公式值四捨五入顯示（例如 10.28 買進顯示 10.35，賣在 10.35 虧 1 元）。現在顯示與設定的都是「可掛單、且照這個價格成交不會虧」的價位；目標報酬價同理。
- **健保補充保費率等每年更新的預設值，舊使用者永遠用舊值**：只要動過除權息欄位，費率就被存起來。現在只有改成非預設值才會儲存，預設值更新時自動套用。
- **損益剛好打平時顯示為紅色（獲利色）**：改為不套色。
- **折數輸入「6」會默默改回原價**：現在自動換算為 0.6 並提示；超出範圍的值改回範圍內時也會提示。
- **留空的欄位顯示「不可為負數」**：改為「請輸入數值」；選填的買進均價留空不再報錯。
- **股數輸入 1.5 張會以 1,500 股計算**：輸入中有小數的數量不列入計算，離開欄位時取整數並提示；貼上「1,000.00」會正確讀成 1,000。
- **輸入極大的數字會出現 Infinity**：所有數字欄位都有上限。
- **Mac 觸控板在價格欄上捲動時，價格一次跳數十檔**：改為累積捲動距離，約一格滾輪才跳一檔。
- **連點兩下刪除會刪掉兩筆**。
- **分享面板開著時再按一次，會誤顯示「已複製」**。
- **步進按鈕從不合法價位出發會跳到不合法價位**（例如 100.3 按 + 變 100.8）；100 元按 − 會跳到 99.5。現在都對齊合法價位，100 元往下是 99.9。
- **畫面與複製報告的顯示條件不一致**（例如沒有股利時，畫面顯示填權息漲幅，報告卻顯示「-」）：改為共用同一份判斷。
- **手機 320px 寬時底部結果列超出畫面**。
- **讀回存檔時沒有檢查數值**：存到一半的錯誤值（例如折數 6 或 0）、不合法的商品類型會讓下次開啟一進來就是錯誤狀態，現在一律略過並改用預設值。

### Security
- **CSP 不再允許內嵌程式與樣式（移除 `'unsafe-inline'`）**：`<head>` 的主題初始化移到 `theme-init.js`，18 個 `style` 屬性改為 class 與 `hidden`；`default-src` 改為 `'none'`，`base-uri` 改為 `'none'`。
- **防止被其他網站用 iframe 嵌入（點擊劫持）**：GitHub Pages 無法送出 `frame-ancestors` 標頭，改由頁面判斷，被跨網域嵌入時不顯示內容；同網域的 `tests.html` 不受影響。
- 加上 `referrer` 為 `no-referrer`。
- `tests.html` 加上 `noindex`。

### Changed
- **數字欄位改為 `type="text"` + `inputmode`**：點一下就全選、直接打字取代；只收數字與一個小數點（目標報酬可輸入負號），全形數字自動轉半形，貼上「600,000」也能正確讀取；按 Enter 完成輸入，目標報酬按 Enter 直接套用。
- **刪除買進紀錄、重置預設可以「復原」**：提示氣泡附「復原」按鈕；確定重置按鈕改為紅色。
- **新增「清除此裝置上的資料」**（頁尾）：一次刪除本工具存在這台裝置的所有資料；頁尾說明資料只存在這台裝置。
- **Service Worker**：
  - 只清除本工具自己的舊快取（`twstock-calc-` 開頭），不再誤刪 `github.io` 同網域其他專案的離線快取。
  - 安裝新版時略過瀏覽器 HTTP 快取，避免把剛部署前的舊檔存進新版快取。
  - 伺服器回 404 / 5xx 時改用快取頁面；轉址照常交給瀏覽器處理（之後改用自訂網域也能導向新網址）。
  - 只快取本工具自己的檔案；網址帶不同參數開啟時首頁只存一份；`tests.html` 不再被接管。
  - 新版接管時，只有頁面仍在執行舊版程式才提示「重新整理」。
- **新增 `node tests/version.test.js`**：檢查 `APP_VERSION`、`index.html` 的 `?v=`、README 徽章與 CHANGELOG 四處版本號一致。
- **無障礙**：
  - 支援系統「減少動態效果」。
  - 設定面板開啟時焦點移入、關閉時回到齒輪；手機上 Tab 鍵只在面板內循環。
  - 錯誤訊息改為 `aria-live="polite"`，內容沒變不重念。
  - 結果分頁支援方向鍵切換（WAI-ARIA tabs）。
  - 標題不再包含設定按鈕與表單；結果卡補上標題。
  - 底部結果列的數值念得到，隱藏時不能用 Tab 停留。
  - 焦點框改為清楚的藍色外框。
- **顏色語意統一**（規則見 README「顏色語意」）：一般提示氣泡由綠色改為藍色（綠色在本工具代表虧損）；數值被自動調整、數量未換算改為橘色；錯誤提示改用錯誤紅，不再借用獲利紅；「重置後可按復原」與做空多筆回補的停用說明改為藍色提示；結果分頁的選取底線與模式切換同色。
- **對比度**：頁尾與說明灰字、警示橘字、區間試算中心價、虧損綠底白字、深色模式藍底白字與藍字，全部提高到 4.5:1 以上。
- **動畫**：轉場一律列出屬性（不再用 `transition: all`）並共用同一條曲線；報酬率條改以 `transform` 伸縮，不觸發重新排版，載入時也不再從 0 長出來；切換主題時不再閃一下；底部結果列重新出現時有滑入動畫。
- **用詞統一**：介面括號統一為全形；「賣出價 / 賣價」統一為「賣出價格」；兩種模式的「股」都標示「（零股）」；窄螢幕時按鈕的括號說明整段換行。
- **頁尾**：版本號改為小膠囊，下方加上「● 可離線使用」（離線功能準備完成後才出現）；「清除此裝置上的資料」移到版本號上方。頁尾與各處說明文字在手機上只在標點處換行，不會把詞從中間折斷；確認框的說明與附註分行顯示。
- **複製 / 分享的報告最後加上免責聲明**；免責聲明「開發者不對計算結果的準確性負責」兩種模式都顯示。
- **程式整理**：
  - 交易計算集中到 `calcTrade`，詳細試算、區間試算、損益兩平與目標價共用（原本重複 7 處）。
  - 按鈕群組同步、滾輪與步進按鈕共用同一個函式。
  - 啟動時不再重複計算。
  - 單元測試新增 50 項（共 304 項），涵蓋畫面實際使用的計算。

## [1.5.0] — 2026-10-19

手機（iPhone 17 / iOS 27）操作優化、修正 PWA 停在舊版的問題，並校對介面文字、改善深淺色模式的可辨識度。

### Added
- **做空方式可選融券或借券 (SBL)**：融券為賣出金額 × 0.08%，賣出時一次收取；借券為年化費率（預設 1%）× 天數。預設融券。現股當沖的先賣後買不需借券，不收借券費。
- **除權息模式的手機底部結果列**：顯示實領現金與總殖利率。
- **手機上可直接分享結果**：支援系統分享時，「複製結果」改為「分享結果」（可分享到 LINE）。
- **目標報酬加入 ± 按鈕**：iOS 小數鍵盤沒有負號，原本無法輸入負值。
- **PNG 主畫面圖示與深色版**：系統為深色時加入主畫面會拿到深色圖示。

### Changed
- **手機頁首精簡**：模式切換與工具列併成一列，重置 / 複製改為圖示，輸入區上移約 90px。
- **底部結果列**：點擊直接捲到損益列；輸入時自動隱藏，不再壓在鍵盤上。
- **設定面板**：手機與觸控裝置改為畫面正中央顯示；區間試算選完範圍自動關閉。
- **觸控目標放大到 44px**，觸控裝置點按後不再殘留 hover 樣式。
- **深淺色模式的輸入框與按鈕一眼可分**：輸入框凹下、按鈕浮起，外框對比由 1.5:1 提高到 3:1 以上。
- **介面文字全面校對**：統一全形標點；「商品類型」改為「證交稅率」、「對齊損益兩平」改為「設為損益兩平價」、「推薦」改為「較省稅」；錯誤訊息改寫得更具體。
- 手續費折扣 5 顆固定一列；短數字欄位手機維持兩欄。
- 螢幕閱讀器改為輸入停頓後才播報重點，不再每打一個字就念整張結果卡。
- 支援 iPhone 動態島與主畫面指示條的安全區域（`viewport-fit=cover`）。
- 稅制說明更新為 2025 年度（2026 年申報）；經查財政部公告，級距與股利規則沿用前一年度。
- **每年需檢查的法規參數集中在 `app.js` 的 `RULES`**：稅制年度、健保費率與起徵點、當沖減稅期限；頁面說明自動帶入，當沖減稅到期後會顯示提醒。
- 做空時明細與複製結果改用「回補」「放空」，與回補列表一致。
- 分享結果只送出內文，避免標題重複；manifest 加上 `id`；淺色模式按鈕 hover 不再變成接近輸入框的灰色。
- Service Worker 單元測試移入專案：`node tests/sw.test.js`。
- README 標題改為置中圖示版、更新預覽截圖，並校正過時的說明。

### Fixed
- **PWA 永遠停在舊版**：頁面改為 network-first，已安裝的使用者會自動更新。
- **首次安裝後離線開啟抓不到 CSS / JS**。
- **手機上設定面板超出螢幕左緣、被底部列蓋住**。
- **捲動頁面時誤改價格 / 數量**：觸控改為放開才算點擊，滑動即取消。
- **iOS 輸入目標報酬時畫面自動放大**。
- **說明文字與事實不符**：健保費率 2.11% 為 2021 年起實施；畸零股按面額（非市價）折付現金；邊際稅率含股利推算；做空的總交易成本包含借券費。
- **複製失敗卻顯示「已複製」**；複製結果的價格單位重複。
- **提示訊息在手機上過早換行**，只剩一個字在第二行。
- **iOS 主畫面圖示周圍出現雙層圓角 / 灰邊**。
- **部署漏傳圖示會讓新版 Service Worker 安裝失敗**：只有頁面、CSS、JS 必須快取成功，圖示改為選用。
- **iOS 關閉設定面板後，鍵盤與底部結果列可能卡住**：關閉時主動讓面板內的輸入框失焦。
- 移除寫在 meta 中無效的 CSP `frame-ancestors`，主控台不再每次報錯。
- **綜所稅級距多了不存在的 45% 級距**：現行最高稅率為 498 萬以上 40%，高所得的股利稅試算不再高估。

## [1.4.2] — 2026-06-03

### Added
- **除權息模式新增「合計持有成本」即時提示**：在「我的買進成本(每股,選填)」input 下方，比照「持股數量」既有的「合計 X 股」hint 設計，新增「合計持有成本 NT$ XXX 元」一行。買進成本填 0 或留空時整行 `hidden`，大於 0 才顯示。同步在「複製結果」的「持股」行之後條件性追加「持有成本: NT$ XXX 元」一行（僅當買進成本 > 0）。`divDom` cache 加入 `dividendBuyCostHelp` 與 `dividendBuyCostTotal` 兩個節點。

### Changed
- **重置預設對話框改為 mode-aware，並把「不可復原」獨立成警告**：原本對話框固定顯示「商品類型、手續費設定與區間範圍」，在除權息模式下完全不對應該模式存在的設定，使用者按下時容易疑惑「會不會誤清另一模式」。改為依 `appMode` 動態切換主文案，按 UI 由上至下的順序列項目（交易：進階設定 → 商品類型 → 交易方向 → 所有輸入欄位 → 區間試算的範圍顯示設定；除權息：進階設定 → 股價 → 股利 → 持股數量 → 買進成本），並補上「另一模式試算的資料不受影響。」一句，對應 `doReset` / `doResetDividend` 兩模式各自獨立 storage 的設計意圖。將「此動作無法復原。」獨立成 `<strong class="confirm-dialog-warn">`，套用粗體 + `--err-color`（紅）凸顯 destructive action；附註區整體上方加 `var(--border-dashed)` 虛線分隔（沿用 `.field-snap` 同款視覺語言）。`showResetConfirm()` 同時更新 `<dialog>` 不支援時 fallback 的 `window.confirm()` 文字，維持 mode-aware 一致。
- **「股價蒸發」改名為「除權息調降」**：原詞在台股媒體常見但語意有誤導 — 股價在除權息日的下降實際是對應現金股利 / 股票股利稀釋的機械式對齊，投資人總資產（股票市值 + 現金股利）並未真的「蒸發」；若市場接受配息配股題材還會「填權息」漲回原價。改用中性的「除權息調降」描述事實而不帶損失暗示。影響 UI 結果區 sub label、複製結果文字、與 README「股價變化」段；CHANGELOG 1.3.0 內的歷史紀錄保留原文不動。
- **3 個齒輪按鈕補上 hover tooltip**：原本只設了 `aria-label`（僅輔助技術讀取），沒設 `title`，滑鼠 hover 看不到原生 tooltip。補上 `title` 屬性與 `aria-label` 內容一致；順手把區間試算齒輪太籠統的 `aria-label="顯示設定"` 升級為「區間試算顯示範圍設定」，兩個屬性同步，輔助技術與 hover 看到相同描述。

## [1.4.1] — 2026-06-02

效能、安全與程式碼品質的小幅優化，沒有功能變更。

### Changed
- **`renderRangeTable` 改為 cell-level 增量更新**：新增 `_rangeTableMode` 狀態機（`'empty'` / `'rows'`），同模式內保留 `<tr>` / `<td>` 節點，只動 `textContent` 與 `className`；跨模式或 ±N 切換時才動 DOM 結構。原本每次 input 都把整段 `<tbody>` innerHTML 重建。
- **`calculate()` 加 active tab 保護**：`renderRangeTable()` 只在「區間試算」分頁時呼叫，切回 range 分頁由 `switchTab` 觸發一次。「詳細試算」分頁下省下整段範圍表重建。
- **input 事件加 rAF 合併 + localStorage 寫入 300ms throttle**：`scheduleCalculate` / `scheduleSave` 用 `requestAnimationFrame` 與 timer 把同一 frame / 連續打字內的多次呼叫合併；`pagehide` 與 `visibilitychange → hidden` 強制 flush，避免關分頁時丟最後輸入。除權息模式同樣處理。
- **`buildReportText` / `buildDividendReportText` 改從結構化 snapshot 讀**：`calculate()` / `calculateDividend()` 結束時把所有原始值存進 `lastTradeData` / `lastDividendData`，報告函數從 snapshot 用 `fmtMoney` 等 helper 重組，不再反讀 DOM `textContent`。
- **`PERSIST_KEYS` 拆為 `PERSIST_DOM_KEYS`**：原本一份混合「DOM 欄位 + JS 變數」的清單，`loadSettings()` 內另有一份 inline 寫死的同類清單。改為 DOM 欄位收斂到 `PERSIST_DOM_KEYS` 一份，JS 變數（direction / unit / productType）在 save/load 顯式處理。
- **抽出 `applyValidators(validators, skipPredicate)` helper**：`validateInputs` 與 `validateDividendInputs` 共用同一套錯誤套用邏輯；trade 用 `skipPredicate` 處理借券欄做多時跳過。
- **`renderDividend` 把 33 個輸出節點 cache 到 `divDom` 物件**，後續用 `d.xxx` 取代 `$('xxx')`。
- Service Worker `cache.put` 加 `.catch(() => {})`，配額滿 / 私密模式等失敗無聲略過。

### Security
- **加 CSP meta tag**：把 README 宣稱的「零外部請求」承諾從口頭轉成瀏覽器強制執行。鎖死 `default-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'none'`，`'unsafe-inline'` 只開給 `<head>` FOUC 防止 script 與既有 HTML inline style 屬性。`frame-ancestors 'self'` 保留 tests.html iframe 可載入 index.html。

### Fixed
- **`calcExDividendPrice` 病態輸入鎖在 0**：`cashDividend > prePrice` 時（例：股價 5、現金股利 10）原本會跑出負參考價，改為 `Math.max(0, ...)`。
- **`fmtMoney` 整數判斷門檻收緊**：從 `> 1e-6` 改為 `>= 0.005`，與 2dp 顯示行為一致 — 小數部分 < 0.005 時 `toFixed(2)` 已會 round 回整數，不必再顯示 `.00`。
- **折扣欄位輸入超出範圍時 blur 自動 clamp**：`change` 觸發時，若值 `> 1` / `≤ 0` / NaN，寫回 `1`。原本只在 `readInputs` 內部 clamp，但欄位仍顯示輸入值與紅框，畫面與計算不同步。

## [1.4.0] — 2026-05-29

### Added
- **除權息後持有成本試算**:新增「我的買進成本(每股)」輸入,試算除權息後「每股實質成本」與「總持有成本」如何下降。買進成本未填則此區塊不顯示。
- **股票股利二代健保補充保費**:依健保署規定,現金股利與股票股利(按每股面額 10 元計算)合併視為「同一次給付」,單次給付達 20,000 元以上、未超過 1,000 萬部分扣繳 2.11%。修正原本「只計現金股利」的疏漏。

### Changed
- **除權息結果區重排為兩大資訊群組**,使用者能直接對照而不必跨區塊跳讀:
  - **股價變化**:除權息參考價 → 填權息 → 殖利率
  - **我會拿到什麼**:實領現金 → 配股股數 → 除權息後總持有成本
- **視覺層次三階**:
  - 第一階(大字):**除權息參考價** + **實領現金** 同階,股價變化的結果與實際入袋金額兩個最重要的數字一同凸顯
  - 第二階(略小):**除權息後總持有成本**,屬於 derived info
  - **金色強調**只用在「實領現金」一處,避免色彩貶值
- **整體可讀性提升**:label 字色升一階達 WCAG AA;高亮列 label 加粗(`買進總成本 / 賣出淨收入` 等中間結果形成明顯 anchor);help 文字、買進列表附屬資訊等淺色文字一併升階;輸入欄位、按鈕、help 等字級多處 +1~2px。
- **小區塊視覺整理**:「快捷對齊」加頂部虛線分隔成為獨立區塊;「+ 加碼買進」與 section 之間的虛線顏色加深,深淺主題對稱可見。

## [1.3.1] — 2026-05-29

### Changed
- **拆分主腳本為獨立檔案** `app.js`：`<script>` 區塊從 `index.html` 抽出(~76 KB / ~1714 行)，改用 `<script defer src="app.js?v=1.3.1"></script>` 引用，並放置於 `<head>` 利用 defer 讓 JS 與 HTML parsing 平行下載。
  - `index.html` 從 2318 行縮減至 602 行，純粹只剩結構與最小必要的 FOUC 防止 script。
  - 沿用 v1.2.1 拆 CSS 的同一條思路：HTML/CSS/JS 三層職責完全分離。
  - 改主邏輯不必動 HTML，小幅 UI 微調不必動 JS，diff 更乾淨。
  - 首次載入多一個同源 HTTP/2 請求(~30–50 ms)，之後 SW 已快取就沒差別。
  - 編輯器與 IDE 終於能對 `.js` 做完整的 lint / format / autocomplete(原本 inline 在 HTML 內的 JS 工具支援度不一)。
- **`<head>` 內 FOUC 防止 script 仍保留 inline**：這段要在 CSS 解析前同步執行(設定 `data-theme` / `data-app-mode`)，搬到外部 defer 就擋不住 FOUC 了。
- `sw.js` `ASSETS` precache 清單加入 `./app.js`，離線冷啟動仍能完整載入。
- `APP_VERSION` 從 `index.html` 移到 `app.js`;改版時需同步更新 `index.html` 內兩處 `?v=` query(styles.css 與 app.js)。

## [1.3.0] — 2026-05-28

### Added
- **除權息試算模式**：頂部加上模式切換鈕「交易試算 / 除權息試算」，兩個 layout 用 `:root[data-app-mode]` CSS 屬性切換顯示;初始模式由 `<head>` 內的早期 inline script 設定，避免切換時 layout 閃一下。兩種模式各自獨立持久化(`twStockCalc.dividend.v1` / `twStockCalc.appMode`)，設定不互相污染。
- **除權息計算左卡**：除權息前股價、現金股利、股票股利、持股(獨立張/股單位);齒輪 popover 收納進階設定(二代健保補充保費率 / 起徵點 / 股利以外綜合所得淨額)。
- **除權息試算結果右卡**(6 個區塊)：
  - 除權息參考價 + 股價蒸發
  - 現金股利收入 + 二代健保補充保費(單筆 ≥ 起徵點才扣)+ 實領
  - 配股後總股數 + 整股/畸零股拆解(畸零股顯示小數)
  - 填權息所需漲幅 + 目標價
  - 現金/股票/合計殖利率
  - 股利所得稅試算：**合併課稅(8.5% 抵減，上限 8 萬)vs 分離課稅(28%)**，自動比較並標示推薦方案;以累進稅率精算「股利造成的額外稅」(支援退稅情境，負值顯示)
- **7 個新純函數**暴露於 `window.__calc`：`calcExDividendPrice` / `calcCashDividendIncome` / `calcStockDividendShares` / `calcFillDividendGain` / `calcDividendYield` / `calcProgressiveTax` / `calcDividendTax`
- **單元測試 +45 個**(133 → 178)：覆蓋 7 個函數的基本案例、邊界(0 股利、0 股價、負值 clamp)、台灣綜所稅累進級距(2024 年度)、補充保費門檻、高低所得 A/B 方案比較。

### Changed
- **reset / copy 按鈕變 mode-aware**：除權息模式下重置清除 dividend storage、複製產生對應的 dividend report。
- **行動底部 sticky 結果列**在除權息模式下自動隱藏(該欄不適用)，body padding 同步取消預留。
- **footer 免責聲明**拆為交易/除權息兩段，按當前模式顯示對應警語(健保費率、綜所稅級距、畸零股換現金等)。

### Refactored
- 沿用既有 `.theme-toggle` 樣式邏輯但放大成 `.mode-toggle`(15px 字 / 22px padding，iOS pill 視覺)，作為更主要的頂層導航。
- **頂部控制區重組為一行兩端對齊**：mode 切換靠左、theme + 重置 + 複製靠右，省下原本獨佔的 `.mode-bar` 一列;`.btn-action` 改 `inline-flex` 並加 SVG 圖示(重置：循環箭頭;複製：重疊矩形)，保留文字標籤。mobile 上自動 wrap 成兩排並置中。
- **模式 active 強化辨識**：active 按鈕改用主藍色字 + 內縮 3px 藍色底線 indicator(`::after`)，配合原本的浮起卡片背景，遠距離一眼可辨;與 result-card tab「下線 + 重字」的視覺語言呼應。
- **主題切換改為單一循環圖示按鈕**：原本 3 段式 segmented pill(跟隨/淺/深 + 色點)改為 36×36 icon button，點擊循環 `auto → light → dark`，圖示依當前狀態切換(Feather monitor / sun / moon)，hover 與 aria-label 顯示當前主題;節省約 130px 寬度，讓 mode 切換在頂部更顯眼。

## [1.2.1] — 2026-05-28

### Changed
- **拆分樣式為獨立檔案** `styles.css`：`<style>` 區塊從 `index.html` 抽出(~32 KB / ~1200 行)，改用 `<link rel="stylesheet" href="styles.css?v=1.2.1">` 引用。
  - `index.html` 從 109 KB / 2823 行縮減至 76 KB / 1621 行，可讀性與維護性提升。
  - 首次載入多一個同源 HTTP/2 請求(~50ms)，GZip 後傳輸量幾乎不變。
  - 改 CSS 不需動 HTML，小幅改樣式時 diff 更清晰。
- `sw.js` `ASSETS` precache 清單加入 `./styles.css`，離線時冷啟動仍能正確套用樣式。
- 保留 `<head>` 內 theme init `<script>`(在 `<link>` 前)避免 FOUC。

## [1.2.0] — 2026-05-27

### Added
- **多筆加碼買進**：交易條件改為「買進列表」，支援 1~10 筆加碼，每筆獨立 price/qty，共用全域設定(折扣、商品類型、最低手續費、單位)。
  - 加權平均成本顯示在列表下方(≥2 筆才顯示)
  - 損益兩平計算採加權平均(沿用既有公式，以 aggregated `totalCost` / `totalShares` 餵入)
  - 第 1 筆不能刪除，第 2 筆以後皆可刪;達 10 筆時「+ 加碼買進」隱藏
- **`calcMultiBuy(entries, sharesPerUnit, discount, minFee, taxRate)` 純函數**：每筆獨立適用最低手續費(券商每筆收一次);回傳 `{ totalAmount, totalFee, totalCost, totalShares, avgCost }`。
- localStorage 自動 migrate 舊 schema(`buyPrice` + `quantity` → 單筆 `buyEntries`)。
- 行動底部 sticky 結果列加大(profit 19px / return 16px / min-height 68px / 進度條 8px)，手機觸控與視覺更舒適。

### Changed
- 「+ 加碼買進」按鈕採 **dashed border placeholder 風格**(`.add-entry-btn`)，與一般按鈕做視覺區分。
- 移除「交易數量」獨立欄位(整合進每筆加碼)，保留「張/股」單位選擇器為全域設定。
- 區間試算：做多用 aggregated `totalCost` 為固定側;做空多筆回補時中心 = 加權平均回補價(假想全部單一價回補)。
- snap 對齊損益兩平 / 目標報酬：做空模式改寫入第 1 筆 entry 的 price(其他筆維持)。
- **交易條件欄位順序重排**：做空時「借券費率 / 持有天數」改顯示在「交易方向」下方(原本在尾部);所有方向都把「單位」與「賣出價格」對調，現順序為：商品類型 → 交易方向 →(借券)→ 買進/回補列表 → 單位 → 賣出/放空價格 → 快捷對齊。
- **行動下買進列表改用 grid layout**：① 標號 / price stepper / × 同列、qty stepper /「張」label 同列;每筆 layout 一致(第 1 筆無 × 但保留欄位寬度)。
- **desktop 下 price 比 qty 寬**(`flex: 1.5 : 1`);第 2 筆以後用 `:nth-child(n+2)` 把 qty `flex-basis` 拉到 140px，補回 ×刪除按鈕擠占的空間，讓 qty 不至於太窄。mobile 維持同寬 grid layout。
- **第 10 筆達上限**時「+ 加碼買進」改用 `hidden` 完全隱藏(原本為 disabled 灰色顯示)。
- **區間試算與快捷對齊說明文字改寫**：移除「左側」「另一邊」等依賴位置的詞，改用直接點名「賣出價/回補價」「買進價/放空價」，行動上下排版下也清楚。
- 所有 user-visible 半形「,」一致改全形「，」(13 處)。

### Fixed
- **`.add-entry-btn[hidden]` 不生效**：`.add-entry-btn { display: block }` 蓋掉 UA `[hidden]` 預設，加 `.add-entry-btn[hidden] { display: none }` 補回(同 1.1.0 `.popover-host[hidden]` 修法的延伸)。
- **做空時 `#borrowField` 與下方 `#buyListField` 擠在一起**：`.row` 缺 `margin-bottom`，補 14px 對齊 `.field` 標準間距。

### Refactored
- **CSS 共用基礎重構**(零視覺變化，已用 computed-style 與 rule inspection 對齊 baseline 驗證)：
  - 新增 `--t-quick / --t-fast / --t-mid` transition 時間變數，17 處 transition 改用變數，改動效一致只動一處。
  - `button { font-family: inherit; cursor: pointer }` 與 `input, select { font-family: inherit }` 全域 reset，12 個 button class 與 3 個 input/select rule 內共 27 行重複移除。
  - `input[type=number]` 原生 spinner 全域隱藏(從 `.snap-target input` 升級為 generic rule)。
  - `font-variant-numeric: tabular-nums` 用 multi-selector 集中(10 處 selector 合併一條規則)。
  - 4 個 outlined button(`.btn-action` / `.btn-group button` / `.snap-action` / `.buy-entry-remove`)共用 `border + background + transition`;前 3 者共用 hover state(`.buy-entry-remove` 例外維持紅色危險樣式)。
  - icon button(`.gear-btn` / `.popover-close`)共用 base + hover。
  - 複合控制元件 wrapper(`.snap-target` / `.number-stepper`)共用 base + hover + focus-within。
  - `<style>` 區整體 -25 行;新元件加進 multi-selector list 即可繼承共用樣式。

### Limitations
- 多筆「賣」與部分出場暫不支援(只支援多筆買 / 多筆回補，全部賣出 / 全部回補)。
- 每筆加碼共用全域設定;不支援單筆獨立折扣 / 商品類型。

## [1.1.0] — 2026-05-27

### Added
- **PWA 支援**：加入 `manifest.json` 與 `sw.js`，cache-first 策略，首次造訪後完全離線可用。同源限制維持「零外部請求」承諾。
- **App icon** 雙版本：`icons/icon.svg`(深色，黑底)+ `icons/icon-light.svg`(淺色，白底+灰邊)，100×100 viewBox。
- **favicon 隨主題動態切換**：`applyTheme()` 切換 32×32 viewBox 的 data URL;`apple-touch-icon` 用 `prefers-color-scheme` media query 對應系統主題。
- **行動底部 sticky 結果列**(`@media (max-width: 760px)`)：即時顯示損益、報酬率、mini 進度條，結果卡片進入視窗 ≥50% 時用 IntersectionObserver 自動隱藏，點擊跳到完整結果。
- **三個高頻 input 加 +/− 步進按鈕**(買進價、賣出價、交易數量)：右側兩顆 ≥44px 觸控目標，沿用 `input.step`(買賣價為動態 tick)，支援單擊 ±step 與長按 350ms→100ms/次連續加減。鍵盤可用 Enter/Space 觸發。
- **行動裝置觸控目標全面 ≥44px**：`.btn-group button`、`.snap-action`、`.snap-target` 在 mobile 斷點加大 padding。
- **區間試算表加 horizontal overflow wrap**：避免窄螢幕被擠壓。
- **版本系統**：`APP_VERSION` 常數為單一來源，驅動 SW cache name(改一處全部失效);footer 顯示版本號;新增 `CHANGELOG.md`。

### Changed
- 底部結果列右側 CTA 從 `↑` 改為「詳情 →」，意圖更明確。

### Fixed
- **左右卡片不對稱**：`<input>` 預設 `size=20` 在 flex 容器內貢獻 ~220px 內在寬度，撐爆 grid `1fr 1fr`。`.number-stepper input` 從 `width: auto` 改為 `width: 0` 修正。
- **重置 confirm dialog 跑到左上角**：全域 `* { margin: 0 }` reset 蓋掉原生 `<dialog>` 的 `margin: auto`。加 `position: fixed; inset: 0; margin: auto;` 顯式置中。
- **`.popover-host[hidden]` 不生效**：`.popover-host { display: inline-block }` 蓋掉 `[hidden]` 預設樣式，加 `.popover-host[hidden] { display: none }` 補回。

## [1.0.0] — 2026-05-27

初始發布，涵蓋計算引擎與所有 UI 功能。

### 計算
- 手續費(`0.1425% × 折數`、最低 20 元、無條件捨去)
- 證交稅(一般 0.3% / ETF 0.1% / 當沖 0.15% / 免稅)
- 借券費(年化費率 × 持有天數 / 365)
- 損益、報酬率、損益兩平價、目標報酬反推
- 升降單位 (tick) 自動依股價區間切換

### UI
- 詳細試算 / 區間試算雙分頁(右卡頂部 tab 切換)
- 區間試算：以變動側(做多賣價、做空回補價)為中心，上下各 5 個 tick 共 11 列;中心列暖金色背景、中心損益用紅綠醒目區塊
- 進階設定齒輪 popover(手續費折扣 + 最低手續費)，寬度 420px、觸控目標 ≥44px
- 報酬率視覺進度條(±10% 視覺範圍，正紅負綠)
- 8 個輸入欄位即時驗證(紅框錯誤 / 黃框警示，`aria-invalid` + `aria-describedby`)
- 重置預設加 `<dialog>` 確認(置中、ESC / backdrop 關閉)
- 交易條件欄位順序：商品類型 → 交易方向 → 買賣價 → 數量 → 快捷對齊
- 商品類型 / 折扣 / 數量 / 區間範圍 快捷按鈕組
- 快捷對齊：對齊損益兩平、套用目標報酬率
- 主題切換(淺色 / 深色 / 跟隨系統)，`THEME_KEY` localStorage 持久化

### 持久化與互動
- 全部輸入欄位用 `STORAGE_KEY` localStorage 持久化(重整可接續上次試算)
- 區間範圍選擇用 `RANGE_KEY` 獨立持久化
- 當前分頁用 `TAB_KEY` 持久化
- 鍵盤滾輪微調 number input
- ARIA 標籤、focus ring、鍵盤可訪問
- 剪貼簿複製結果(`navigator.clipboard` + `execCommand` fallback)

### 品質
- 純前端、零依賴、零建置步驟
- 零 fetch / XHR / WebSocket / analytics / cookies / CDN
- `tests.html` 內含 109 個單元測試(`fmtMoney` / `calcFee` / `calcSide` / `calcBreakeven` / `calcTargetPrice` / `snapPriceToTick` / `getTickSize` / `calcScenarioProfit`)
