// 台股交易計算機 — 主應用邏輯
//
// 由 index.html 抽離 (v1.3.1),為了 HTML/CSS/JS 三層職責分離。
// 注意:主題與模式的初始套用在 theme-init.js (於 <head> 同步載入,早於 CSS 解析),
// 這裡只負責之後的切換與持久化。

  const $ = id => document.getElementById(id);
  // 改這裡 → 自動觸發 SW 換版 + footer 顯示;index.html 的 ?v= 與 README 徽章也要一起改
  // (node tests/version.test.js 會檢查三處是否一致)
  const APP_VERSION = '1.6.0';
  const STORAGE_KEY = 'twStockCalc.settings.v1';
  const DIVIDEND_STORAGE_KEY = 'twStockCalc.dividend.v1';   // 除權息獨立持久化
  const APP_MODE_KEY = 'twStockCalc.appMode';                // 頂層模式
  const THEME_KEY = 'twStockCalc.theme';  // 主題獨立 key (供 head 內早於 style 的 script 讀取)
  const TAB_KEY = 'twStockCalc.activeTab';
  const RANGE_KEY = 'twStockCalc.rangeHalf';  // 區間試算上下列數
  // 全部輸入欄位都持久化,重新整理可直接接續上次的試算
  // DOM 欄位用 PERSIST_DOM_KEYS;JS 模組狀態 (direction/unit/productType/shortType) 與 buyEntries 在 save/load 顯式處理
  const PERSIST_DOM_KEYS = ['sellPrice', 'discount', 'minFee', 'marginRate', 'borrowRate', 'borrowDays', 'targetReturn'];
  const DIVIDEND_PERSIST_KEYS = ['prePrice', 'cashDividend', 'stockDividend', 'dividendShares',
                                 'dividendBuyCost',
                                 'healthRate', 'healthThreshold', 'otherIncome'];
  // ============================================================
  // 每年需檢查的法規參數 — 稅制或費率變動時只改這一區
  //   計算常數與頁面上的年度 / 費率說明 (renderRuleNotes) 都從這裡帶入
  // ============================================================
  const RULES = {
    incomeTaxYear: 2025,                 // 綜所稅級距適用的所得年度 (隔年 5 月申報)
    healthInsRatePct: 2.11,              // 二代健保補充保費率 (%)
    healthInsRateSince: 2021,            // 現行補充保費率開始實施的年度
    healthInsThreshold: 20000,           // 補充保費起徵點 (元)
    daytradeHalfTaxUntil: '2027-12-31',  // 現股當沖證交稅減半 (0.15%) 的期限
  };
  // 綜所稅級距 (RULES.incomeTaxYear 年度,與 113 年度相同);最高稅率 40% (107 年度起已無 45%)
  const TAX_BRACKETS = [
    { limit:  590000, rate: 0.05 },
    { limit: 1330000, rate: 0.12 },
    { limit: 2660000, rate: 0.20 },
    { limit: 4980000, rate: 0.30 },
    { limit: Infinity, rate: 0.40 },
  ];
  const DIVIDEND_CREDIT_RATE = 0.085;    // 股利合併計稅可抵減比率
  const DIVIDEND_CREDIT_CAP  = 80000;    // 可抵減稅額每戶上限
  const DIVIDEND_SEPARATE_RATE = 0.28;   // 股利分開計稅稅率
  const HEALTH_INS_CAP = 10_000_000;     // 二代健保補充保費單次給付計收上限 (超過部分不扣)

  const MAX_BUY_ENTRIES = 10;  // 加碼上限
  const ENTRY_NUMERALS = ['①','②','③','④','⑤','⑥','⑦','⑧','⑨','⑩'];
  const DEFAULTS = {
    direction: 'long', unit: 'lot',
    buyEntries: [{ price: 100, qty: 1 }],
    sellPrice: 110,
    productType: 'stock', discount: 1, minFee: 20,
    // 做空方式:margin = 融券 (賣出時一次收借券費);sbl = 借券 (年化費率 × 天數 / 365)
    shortType: 'margin',
    marginRate: 0.08,               // 融券借券費率 (%),一次收取
    borrowRate: 1, borrowDays: 1,   // 借券 (SBL) 年化費率 (%) 與天數
    targetReturn: 5,
  };
  const DIVIDEND_DEFAULTS = {
    prePrice: 50, cashDividend: 2.5, stockDividend: 0,
    dividendShares: 10, dividendUnit: 'lot',
    dividendBuyCost: 0,    // 0 = 不啟用成本降低試算
    healthRate: RULES.healthInsRatePct, healthThreshold: RULES.healthInsThreshold,
    otherIncome: 600000,   // 落在 12% 級距
  };
  // 現股當沖 0.15% 為減半優惠,期限見 RULES.daytradeHalfTaxUntil (過期時頁面會提醒)
  const TAX_RATES = { stock: 0.003, etf: 0.001, daytrade: 0.0015, none: 0 };
  // 報告用,與 #productTypeGroup 按鈕文字一致
  const PRODUCT_LABELS = { stock: '一般股票（0.3%）', etf: 'ETF（0.1%）', daytrade: '現股當沖（0.15%）', none: '免稅' };
  const SHORT_TYPE_LABELS = { margin: '融券', sbl: '借券（SBL）' };
  // 複製 / 分享出去的報告最後一行 (報告常被轉傳,離開這個頁面也要看得到)
  const REPORT_DISCLAIMER = '※ 僅供試算參考，不構成投資建議；實際金額以券商對帳單與主管機關公告為準';
  const FEE_RATE = 0.001425;
  const THEME_COLORS = { light: '#f5f5f5', dark: '#000000' };  // 對應 meta theme-color
  // Favicon 雙版本 (data URL,瞬間切換無 network 請求)
  //   light = 白底 + 灰邊 (在淺色瀏覽器分頁仍可見);dark = 黑底
  const FAVICON_DARK  = "data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'><rect width='32' height='32' fill='%23111' rx='6'/><rect x='6' y='9' width='8' height='14' fill='%23d4302a'/><rect x='18' y='12' width='8' height='11' fill='%231f8f4f'/></svg>";
  const FAVICON_LIGHT = "data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'><rect x='0.5' y='0.5' width='31' height='31' fill='%23fff' stroke='%23d0d0d0' rx='6'/><rect x='6' y='9' width='8' height='14' fill='%23d4302a'/><rect x='18' y='12' width='8' height='11' fill='%231f8f4f'/></svg>";
  // 數字欄位的輸入規則 (打字 / 貼上過濾、離開欄位時的範圍校正、計算時讀值共用)
  //   min / max:允許範圍;int:只能輸入整數;neg:可輸入負號;optional:可留空 (視為 0)
  //   以 input id 或買進列表的 class 對應
  const FIELD_RULES = {
    sellPrice:        { min: 0, max: 100000 },
    'buy-entry-price':{ min: 0, max: 100000 },
    'buy-entry-qty':  { min: 1, max: 10000000, int: true },
    discount:         { min: 0.01, max: 1 },
    minFee:           { min: 0, max: 1000, int: true },
    marginRate:       { min: 0, max: 100 },
    borrowRate:       { min: 0, max: 100 },
    borrowDays:       { min: 0, max: 3650, int: true },
    targetReturn:     { min: -100, max: 10000, neg: true },
    prePrice:         { min: 0, max: 100000 },
    cashDividend:     { min: 0, max: 100000 },
    stockDividend:    { min: 0, max: 100 },
    dividendShares:   { min: 0, max: 1e9, int: true },
    dividendBuyCost:  { min: 0, max: 100000, optional: true },
    healthRate:       { min: 0, max: 100 },
    healthThreshold:  { min: 0, max: 1e9, int: true },
    otherIncome:      { min: 0, max: 1e11, int: true },
  };
  const ruleOf = el => FIELD_RULES[el.id] || FIELD_RULES[[...el.classList].find(c => FIELD_RULES[c])] || null;
  const RANGE_HALF_OPTIONS = [5, 10, 20];  // 可選的上下列數
  const RANGE_HALF_DEFAULT = 5;
  const RETURN_BAR_CAP = 10;  // 進度條視覺上限 ±10%

  // 多筆加碼:deep clone 避免共用同一個物件 reference
  function cloneDefaultBuyEntries() {
    return DEFAULTS.buyEntries.map(e => ({ price: e.price, qty: e.qty }));
  }

  let unit = DEFAULTS.unit;
  let direction = DEFAULTS.direction;
  let productType = DEFAULTS.productType;
  let shortType = DEFAULTS.shortType;
  let activeTab = 'detail';
  let rangeRowsHalf = RANGE_HALF_DEFAULT;  // 動態狀態
  let buyEntries = cloneDefaultBuyEntries();  // 多筆加碼,動態陣列
  let appMode = 'trade';                      // 'trade' | 'dividend'
  let dividendUnit = DIVIDEND_DEFAULTS.dividendUnit;   // 除權息獨立單位 (張/股)
  // 報告 (buildReportText / buildDividendReportText) 從 snapshot 讀,不反讀 DOM textContent
  let lastTradeData = null;
  let lastDividendData = null;
  // 區間表狀態:'empty' / 'rows';切換才重建 <tr>,同模式內只動 cell
  let _rangeTableMode = 'empty';
  // 從 <head> 早於 style 的 init script 已設好 data-theme-mode,讀回來避免雙重邏輯
  let themeMode = document.documentElement.getAttribute('data-theme-mode') || 'auto';

  // ============================================================
  // 格式化
  // ============================================================
  function fmtNum(n, dp) {
    if (!isFinite(n) || isNaN(n)) return '-';
    return n.toLocaleString('zh-TW', { minimumFractionDigits: dp, maximumFractionDigits: dp });
  }
  function fmtMoney(n, dp) {
    if (!isFinite(n) || isNaN(n)) return '-';
    const sign = n < 0 ? '-' : '';
    const abs = Math.abs(n);
    if (dp === undefined || dp === null) {
      // 小數部分 < 0.005 時 toFixed(2) 已會 round 回整數,不必再顯示 .00
      const hasDecimal = Math.abs(abs - Math.round(abs)) >= 0.005;
      dp = hasDecimal ? 2 : 0;
    }
    return sign + 'NT$ ' + fmtNum(abs, dp);
  }
  const round2 = n => Math.round(n * 100) / 100;

  // 折數顯示:1.0 → "原價",0.6 → "6折",0.38 → "3.8折",0.55 → "5.5折"
  function formatDiscount(d) {
    if (!isFinite(d) || d >= 1) return '原價';
    if (d <= 0) return String(d);
    const pct = d * 10;
    return parseFloat(pct.toFixed(2)).toString() + '折';
  }

  // ============================================================
  // 升降單位 (tick)
  // ============================================================
  function getTickSize(price, productType) {
    if (productType === 'etf') return price < 50 ? 0.01 : 0.05;
    if (price < 10) return 0.01;
    if (price < 50) return 0.05;
    if (price < 100) return 0.10;
    if (price < 500) return 0.50;
    if (price < 1000) return 1.00;
    return 5.00;
  }

  // 價格的小數位數:升降單位 < 1 元時 2 位,否則 0 位
  const tickDecimals = tick => (tick < 1 ? 2 : 0);
  const fixTick = (price, tick) => parseFloat(price.toFixed(tickDecimals(tick)));

  // 下一個合法價位 (嚴格大於 price);price 不在合法價位上時,取上方最近的合法價位
  //   各級距的邊界 (10 / 50 / 100 / 500 / 1000) 同時是上下兩級的整數倍,跨級距不會落在不合法價位
  function tickUp(price, productType) {
    const tick = getTickSize(price, productType);
    return fixTick((Math.floor(price / tick + 1e-9) + 1) * tick, tick);
  }
  // 上一個合法價位 (嚴格小於 price);用「略低於 price」的升降單位,100 元往下是 99.9 而不是 99.5
  function tickDown(price, productType) {
    const tick = getTickSize(price - 1e-9, productType);
    return fixTick(Math.max(0, (Math.ceil(price / tick - 1e-9) - 1) * tick), tick);
  }

  // 讀數字欄位:空白、非數字 → 0;負數 → 0 (可輸入負號的欄位除外);超過上限 → 上限
  //   避免 Infinity / NaN 流進計算。低於下限 (例如數量 < 1) 不在這裡修正,交給欄位驗證顯示錯誤
  function readNum(id) {
    const el = $(id);
    const v = el ? parseFloat(el.value) : NaN;
    if (!isFinite(v)) return 0;
    const r = FIELD_RULES[id];
    const lo = r && r.neg ? r.min : 0;
    return Math.min(r ? r.max : Infinity, Math.max(lo, v));
  }

  // 從 localStorage 讀回的數字欄位:不是合法數字或超出規則範圍 → null (改用預設值),
  //   避免存到半途的錯誤值 (例如把折數存成 6) 讓下次開啟一進來就是錯誤狀態
  function cleanStoredNum(v, rule) {
    if (v === undefined || v === null || v === '') return null;
    const n = parseFloat(v);
    if (!isFinite(n)) return null;
    if (rule) {
      // 低於下限也不採用 (例如輸入到一半的折數「0」),下次開啟不會一進來就是錯誤
      if (n < rule.min || n > rule.max) return null;
      if (rule.int && !Number.isInteger(n)) return null;
    }
    return String(n);
  }

  // ============================================================
  // 共用計算 helper
  // ============================================================
  function readInputs() {
    let discount = parseFloat($('discount').value);
    if (!isFinite(discount) || discount <= 0 || discount > 1) discount = 1;

    const sharesPerUnit = unit === 'lot' ? 1000 : 1;

    return {
      buyEntries,                                                // 多筆加碼
      sellPrice: readNum('sellPrice'),
      sharesPerUnit,
      discount,
      minFee: readNum('minFee'),
      productType,
      taxRate: TAX_RATES[productType] ?? 0.003,
      // 借券費占賣出金額的比率;做多、現股當沖 (先賣後買不需借券) 為 0
      borrowEffRate: calcShortBorrowRate(direction, productType, shortType,
        readNum('marginRate'), readNum('borrowRate'), readNum('borrowDays')),
    };
  }

  // 這筆交易是否需要借券 (才有借券費):只有做空,且不是現股當沖
  //   現股當沖的先賣後買是用當日買回的股票交割,不需融券或借券
  function shortNeedsBorrow(dir, product) {
    return dir === 'short' && product !== 'daytrade';
  }

  // 依交易條件決定借券費率;不需借券時為 0
  function calcShortBorrowRate(dir, product, type, marginRatePct, annualRatePct, days) {
    if (!shortNeedsBorrow(dir, product)) return 0;
    return calcBorrowEffRate(type, marginRatePct, annualRatePct, days);
  }

  // 借券費占賣出金額的比率 (費率輸入單位為 %)
  //   融券 (margin):賣出時一次收取 → 費率本身,與天數無關
  //   借券 (sbl):年化費率 × 天數 / 365
  //   負值、NaN 一律視為 0
  function calcBorrowEffRate(type, marginRatePct, annualRatePct, days) {
    const pos = v => Math.max(0, isFinite(v) ? v : 0);
    if (type === 'sbl') return pos(annualRatePct) / 100 * pos(days) / 365;
    return pos(marginRatePct) / 100;
  }

  // 計算手續費 (含最低門檻、無條件捨去)
  function calcFee(amount, discount, minFee) {
    if (amount <= 0) return 0;
    return Math.max(minFee, Math.floor(amount * FEE_RATE * discount));
  }

  // 計算單邊的金額、手續費、稅、借券費
  function calcSide(price, shares, discount, minFee, taxRate, borrowEffRate, isSell) {
    const amount = round2(price * shares);
    const fee = calcFee(amount, discount, minFee);
    const tax = isSell ? Math.floor(amount * taxRate) : 0;
    // + 1e-6:避免 0.08% 這類費率的浮點誤差 (79.99999…) 被無條件捨去少 1 元
    const borrowFee = isSell ? Math.floor(amount * borrowEffRate + 1e-6) : 0;
    return { amount, fee, tax, borrowFee };
  }

  // 多筆買進加碼:每筆獨立適用最低手續費 (券商每筆收一次)
  //   entries: [{ price, qty }, ...]
  //   sharesPerUnit: 'lot' → 1000, 'share' → 1
  //   無效 entry (price<=0 或 qty<=0) 自動跳過
  function calcMultiBuy(entries, sharesPerUnit, discount, minFee, taxRate) {
    let totalAmount = 0, totalFee = 0, totalShares = 0;
    for (const e of (entries || [])) {
      if (!e || e.price <= 0 || e.qty <= 0) continue;
      const shares = e.qty * sharesPerUnit;
      const side = calcSide(e.price, shares, discount, minFee, taxRate, 0, false);
      totalAmount += side.amount;
      totalFee += side.fee;
      totalShares += shares;
    }
    const totalCost = round2(totalAmount + totalFee);
    return {
      totalAmount: round2(totalAmount),
      totalFee,
      totalCost,
      totalShares,
      avgCost: totalShares > 0 ? round2(totalCost / totalShares) : 0,
    };
  }

  // 損益兩平價:做多 → 最低賣價;做空 → 最高回補價
  // 公式假設賣方手續費按比例;若按比例 < minFee,改用最低門檻反推
  function calcBreakeven({ totalCost, netSell, shares, discount, minFee, taxRate, dir }) {
    if (shares <= 0) return 0;
    if (dir === 'short') {
      const factor = 1 + FEE_RATE * discount;
      if (factor <= 0 || netSell <= 0) return 0;
      let be = netSell / (shares * factor);
      if (be * shares * FEE_RATE * discount < minFee) {
        be = (netSell - minFee) / shares;
      }
      return be;
    } else {
      const factor = 1 - FEE_RATE * discount - taxRate;
      if (factor <= 0) return 0;
      let be = totalCost / (shares * factor);
      if (be * shares * FEE_RATE * discount < minFee && (1 - taxRate) > 0) {
        be = (totalCost + minFee) / (shares * (1 - taxRate));
      }
      return be;
    }
  }

  // 達到指定報酬率所需的另一邊價格
  //   做多: 鎖定 buyPrice/totalCost,求 sellPrice 使 profit = targetRate × totalCost
  //   做空: 鎖定 sellPrice/netSell,求 buyPrice 使 profit = targetRate × sellAmount
  function calcTargetPrice({ totalCost, netSell, sellAmount, shares, discount, minFee, taxRate, dir, targetRate }) {
    if (shares <= 0) return 0;
    if (dir === 'short') {
      const targetProfit = targetRate * sellAmount;
      const targetBuyTotal = netSell - targetProfit; // 回補方的總現金支出 (含手續費)
      const factor = 1 + FEE_RATE * discount;
      if (factor <= 0 || targetBuyTotal <= 0) return 0;
      let price = targetBuyTotal / (shares * factor);
      if (price * shares * FEE_RATE * discount < minFee) {
        price = (targetBuyTotal - minFee) / shares;
      }
      return price;
    } else {
      const targetTotalIn = totalCost * (1 + targetRate); // 賣方需收回的金額 (扣費前)
      const factor = 1 - FEE_RATE * discount - taxRate;
      if (factor <= 0) return 0;
      let price = targetTotalIn / (shares * factor);
      if (price * shares * FEE_RATE * discount < minFee && (1 - taxRate) > 0) {
        price = (targetTotalIn + minFee) / (shares * (1 - taxRate));
      }
      return price;
    }
  }

  // 把價位對齊到合法 tick:做多賣價向上、做空回補價向下
  function snapPriceToTick(price, productType, dir) {
    const tick = getTickSize(price, productType);
    const eps = 1e-9;
    const aligned = dir === 'short'
      ? Math.floor((price + eps) / tick) * tick
      : Math.ceil((price - eps) / tick) * tick;
    return { value: aligned, decimals: tick < 1 ? 2 : 0 };
  }

  // ============================================================
  // 一筆交易的完整損益 — 詳細試算、區間試算、損益兩平 / 目標價反推都用這一個函式
  //   entries:買進 (做多) 或回補 (做空) 列表,每筆獨立適用最低手續費
  //   賣出 (做多) 或放空 (做空) 一次成交全部股數
  //   報酬率基準:做多 → 買進總成本;做空 → 放空金額
  // ============================================================
  const netOfSell = sell => round2(sell.amount - sell.fee - sell.tax - sell.borrowFee);

  function calcTrade({ entries, sellPrice, sharesPerUnit, discount, minFee, taxRate, borrowEffRate, dir }) {
    const buyAgg = calcMultiBuy(entries, sharesPerUnit, discount, minFee, taxRate);
    const shares = buyAgg.totalShares;
    const sell = calcSide(sellPrice, shares, discount, minFee, taxRate, borrowEffRate, true);
    const netSell = netOfSell(sell);
    const profit = round2(netSell - buyAgg.totalCost);
    const basis = dir === 'short' ? sell.amount : buyAgg.totalCost;
    const returnRate = basis > 0 ? (profit / basis) * 100 : 0;
    const totalFees = buyAgg.totalFee + sell.fee + sell.tax + sell.borrowFee;
    return { buyAgg, shares, sell, netSell, profit, basis, returnRate, totalFees };
  }

  // 單一情境的損益 (一筆買進、一筆賣出);內部走 calcTrade,與畫面上的計算完全同一套
  function calcScenarioProfit({ buyPrice, sellPrice, shares, discount, minFee, taxRate, borrowEffRate, dir }) {
    if (shares <= 0 || buyPrice <= 0 || sellPrice <= 0) {
      return { profit: 0, returnRate: 0, totalCost: 0, netSell: 0 };
    }
    const t = calcTrade({ entries: [{ price: buyPrice, qty: shares }], sellPrice, sharesPerUnit: 1,
                          discount, minFee, taxRate, borrowEffRate, dir });
    return { profit: t.profit, returnRate: t.returnRate, totalCost: t.buyAgg.totalCost, netSell: t.netSell };
  }

  // 變動「價格」那一側,其他條件不變時的交易結果
  //   做多:變動賣出價格;做空:變動回補價格 (所有回補筆數都以這個價格成交,各筆仍各自計手續費)
  //   價格還沒填 (≤ 0) 的回補筆數維持不列入計算,與詳細試算一致
  function tradeAtPrice(trade, dir, price) {
    return calcTrade(dir === 'short'
      ? Object.assign({}, trade, { entries: trade.entries.map(e => (e.price > 0 ? { price, qty: e.qty } : e)) })
      : Object.assign({}, trade, { sellPrice: price }));
  }

  // 找出「可以掛單」且損益 ≥ targetProfit 的價位
  //   做多:最低的合法賣出價;做空:最高的合法回補價;找不到回 0
  //   estimate 為公式估算值 (calcBreakeven / calcTargetPrice),從它附近逐檔確認,
  //   以實際計算 (含手續費無條件捨去、最低手續費、每筆分開計費) 為準,不會差 1 元
  function solveTickPrice(trade, dir, targetProfit, estimate) {
    if (!(estimate > 0) || !isFinite(estimate)) return 0;
    const pt = trade.productType;
    const ok = p => p > 0 && tradeAtPrice(trade, dir, p).profit >= targetProfit - 1e-9;
    const MAX_STEPS = 2000;
    let p = fixTick(snapPriceToTick(estimate, pt, dir).value, getTickSize(estimate, pt));
    if (dir === 'short') {
      for (let i = 0; i < MAX_STEPS && p > 0 && !ok(p); i++) p = tickDown(p, pt);
      if (!ok(p)) return 0;
      for (let i = 0; i < MAX_STEPS && ok(tickUp(p, pt)); i++) p = tickUp(p, pt);
    } else {
      for (let i = 0; i < MAX_STEPS && !ok(p); i++) p = tickUp(p, pt);
      if (!ok(p)) return 0;
      for (let i = 0; i < MAX_STEPS && ok(tickDown(p, pt)); i++) p = tickDown(p, pt);
    }
    return p;
  }

  // 目標報酬率 (%) 對應的可掛單價位;targetPct = 0 即損益兩平價
  function solveTargetPrice(trade, dir, targetPct) {
    const base = calcTrade(trade);
    if (base.shares <= 0) return 0;
    const rate = targetPct / 100;
    const { discount, minFee, taxRate } = trade;
    const estimate = calcTargetPrice({
      totalCost: base.buyAgg.totalCost, netSell: base.netSell, sellAmount: base.sell.amount,
      shares: base.shares, discount, minFee, taxRate, dir, targetRate: rate,
    });
    return solveTickPrice(trade, dir, rate * base.basis, estimate);
  }

  // ============================================================
  // 除權息計算
  // ------------------------------------------------------------
  // 名詞:
  //   - 現金股利 (cash):每股配發現金 (元)
  //   - 股票股利 (stock):每股配發股票之「面額金額」(元/股,面額 10 元為基準)
  //         例如配 1 元 = 每股配 0.1 股 = 1000 股變 1100 股
  // 公式:
  //   - 除權息參考價 = (除權息前股價 − 現金股利) / (1 + 股票股利 / 10)
  //   - 配股後股數   = 持股 × (1 + 股票股利 / 10)
  //   - 填權息漲幅   = (除權息前股價 / 參考價 − 1) × 100%   (目標即還原至前股價)
  //   - 殖利率       = 股利 / 除權息前股價 × 100%
  // 二代健保補充保費:同一次給付 (現金股利 + 股票股利面額) ≥ 起徵點時,依費率收取
  // ============================================================
  // 綜所稅級距、股利課稅與補充保費常數集中在檔案開頭的「每年需檢查的法規參數」

  function calcExDividendPrice(prePrice, cashDividend, stockDividend) {
    if (!(prePrice > 0)) return 0;
    const cash  = Math.max(0, cashDividend  || 0);
    const stock = Math.max(0, stockDividend || 0);
    const denom = 1 + stock / 10;
    if (denom <= 0) return 0;
    // 病態輸入 (cash > prePrice) 會跑出負參考價,鎖在 0
    return Math.max(0, (prePrice - cash) / denom);
  }

  // 現金股利收入 + 二代健保補充保費
  //   依健保署規定 (https://www.nhi.gov.tw/ch/cp-2893-bba7c-3150-1.html):
  //     - 股票股利「以股票之面額每股 10 元計算」應扣補充保費 (非市價)
  //     - 同一基準日的現金股利與股票股利視為「同一次給付」,合併判定門檻
  //     - 單次給付達起徵點 (預設 20,000 元) 以上、未超過 1,000 萬部分才計入計收基數
  //     - 費率預設 2.11% (自 110/1/1 起);預設值集中在 RULES
  //     - 保費金額四捨五入到元 (對齊健保署 cloudicweb.nhi.gov.tw/esrv/trialbill 試算器)
  //   公式:
  //     - 現金 gross  = shares × cashDividend
  //     - 股票面額 gross = shares × stockDividend  (= 持股 × 股利元/股 = 面額金額)
  //     - totalGross = cash + stock face value
  //     - feeBase    = min(totalGross, 10,000,000)
  //     - healthIns  = totalGross >= threshold ? round(feeBase × rate) : 0
  //   補充保費全額從現金股利扣繳;若現金不足由股東另繳 (此處不分流,net 可能為負)
  //   第 5 個 arg `stockDividend` 為選填,沒提供時 stockGross = 0、不影響舊呼叫者
  function calcCashDividendIncome(shares, cashDividend, healthRate, healthThreshold, stockDividend) {
    const s     = Math.max(0, shares || 0);
    const cash  = Math.max(0, cashDividend || 0);
    const rate  = Math.max(0, healthRate || 0);
    const thr   = Math.max(0, healthThreshold || 0);
    const stock = Math.max(0, stockDividend || 0);
    const gross = round2(s * cash);
    const stockGross = round2(s * stock);   // 面額計算 (股利元 = 面額金額)
    const totalGross = round2(gross + stockGross);
    const feeBase    = Math.min(totalGross, HEALTH_INS_CAP);
    // 先取 4dp 清掉 JS 浮點雜訊 (2.11/100 在 IEEE 754 ≈ 0.021099999...,
    // 直接 round(25000 × rate) 會得 527 而非 528,與健保署試算器不一致)
    const feeAmount  = Math.round(feeBase * rate * 1e4) / 1e4;
    const healthIns  = totalGross >= thr ? Math.round(feeAmount) : 0;
    const net = round2(gross - healthIns);
    return { gross, stockGross, totalGross, healthIns, net };
  }

  function calcStockDividendShares(shares, stockDividend) {
    const s     = Math.max(0, shares || 0);
    const stock = Math.max(0, stockDividend || 0);
    const allocated = s * (stock / 10);
    const totalShares = s + allocated;
    const wholeShares = Math.floor(totalShares);
    const fractionalShares = totalShares - wholeShares;
    return { allocated, totalShares, wholeShares, fractionalShares };
  }

  // 除權息後每股成本降低多少
  //   buyPrice:      使用者輸入的每股買進均價
  //   shares:        原始持股 (股,已轉換)
  //   cashDividend:  每股現金股利
  //   stockDividend: 每股股票股利 (面額 10 元基準)
  //   healthInsFee:  二代健保補充保費 (從現金股利中扣除,以實領現金為準)
  //   邏輯:新每股成本 = (原總成本 − 實領現金) / 配股後總股數
  //   忽略買進手續費等成本(以使用者輸入的「均價」為單一基準)
  function calcCostReduction(buyPrice, shares, cashDividend, stockDividend, healthInsFee) {
    const p     = Math.max(0, buyPrice      || 0);
    const s     = Math.max(0, shares        || 0);
    const cash  = Math.max(0, cashDividend  || 0);
    const stock = Math.max(0, stockDividend || 0);
    const ins   = Math.max(0, healthInsFee  || 0);
    if (p <= 0 || s <= 0) {
      return { originalCost: 0, netCash: 0, newShares: 0, newCostTotal: 0,
               newCostPerShare: 0, costReduction: 0, costReductionPct: 0 };
    }
    const originalCost   = round2(p * s);
    const netCash        = round2(s * cash - ins);
    // 配股不改變總投入(白拿股票),只有現金股利會降總成本
    const newCostTotal   = round2(originalCost - netCash);
    const newShares      = s * (1 + stock / 10);
    const newCostPerShare = newShares > 0 ? round2(newCostTotal / newShares) : 0;
    const costReduction  = round2(p - newCostPerShare);
    const costReductionPct = p > 0 ? (costReduction / p) * 100 : 0;
    return { originalCost, netCash, newShares, newCostTotal,
             newCostPerShare, costReduction, costReductionPct };
  }

  function calcFillDividendGain(prePrice, refPrice) {
    if (!(prePrice > 0) || !(refPrice > 0)) return { gainPct: 0, targetPrice: 0 };
    return { gainPct: (prePrice / refPrice - 1) * 100, targetPrice: prePrice };
  }

  function calcDividendYield(cashDividend, stockDividend, prePrice) {
    if (!(prePrice > 0)) return { cash: 0, stock: 0, total: 0 };
    const cash  = Math.max(0, cashDividend  || 0) / prePrice * 100;
    const stock = Math.max(0, stockDividend || 0) / prePrice * 100;
    return { cash, stock, total: cash + stock };
  }

  // 累進稅:income 落在各級距按差額逐級加總 (台灣綜所稅 2025 年度級距)
  function calcProgressiveTax(income) {
    const inc = Math.max(0, income || 0);
    if (inc === 0) return 0;
    let tax = 0, prev = 0;
    for (const b of TAX_BRACKETS) {
      if (inc <= b.limit) { tax += (inc - prev) * b.rate; return tax; }
      tax += (b.limit - prev) * b.rate;
      prev = b.limit;
    }
    return tax;
  }

  // 股利課稅:比較合併課稅 + 8.5% 抵減 vs 28% 分離課稅
  //   方案 A 的「額外稅」是「加進股利的累進總稅」減「不加股利的累進總稅」
  //         — 這樣才精確,股利可能跨級距導致邊際稅率提升
  function calcDividendTax(dividendIncome, otherIncome) {
    const div   = Math.max(0, dividendIncome || 0);
    const other = Math.max(0, otherIncome || 0);
    // A:合併課稅 + 8.5% 抵減 (上限 8 萬 / 戶 / 年)
    const taxWith    = calcProgressiveTax(other + div);
    const taxWithout = calcProgressiveTax(other);
    const additionalTaxA = taxWith - taxWithout;
    const creditA = Math.min(div * DIVIDEND_CREDIT_RATE, DIVIDEND_CREDIT_CAP);
    const netA = additionalTaxA - creditA;   // 負值代表可退稅
    // B:28% 分離課稅
    const netB = div * DIVIDEND_SEPARATE_RATE;
    const better = netA <= netB ? 'A' : 'B';
    return {
      methodA: { additionalTax: additionalTaxA, credit: creditA, netTax: netA },
      methodB: { netTax: netB },
      better,
    };
  }

  // ============================================================
  // UI 同步
  // ============================================================
  // 渲染買進列表 (innerHTML 重畫,事件用 delegation 處理)
  //   每筆含 stepper (+/− 按鈕) 與升降單位提示;第 1 筆不渲染刪除按鈕
  //   渲染後重新跑 attach*Inputs (idempotent) 讓滾輪 + stepper 都能用
  //   數字欄位一律 type="text" + inputmode:手機顯示數字鍵盤,點進欄位可全選直接覆蓋 (見「數字欄位」區)
  function renderBuyList() {
    const list = $('buyList');
    if (!list) return;
    const unitLabel = unit === 'lot' ? '張' : '股';
    const count = buyEntries.length;
    list.innerHTML = buyEntries.map((entry, i) => {
      const num = ENTRY_NUMERALS[i] || ('(' + (i + 1) + ')');
      const tick = getTickSize(entry.price, productType);
      const priceValid = entry.price > 0;
      const removeBtn = i === 0 ? '' :
        '<button type="button" class="buy-entry-remove" aria-label="刪除第 ' + (i + 1) + ' 筆">×</button>';
      return '<div class="buy-entry" data-index="' + i + '">' +
        '<div class="buy-entry-line">' +
          '<span class="buy-entry-num" aria-hidden="true">' + num + '</span>' +
          '<div class="number-stepper">' +
            '<input class="buy-entry-price" type="text" data-num autocomplete="off" enterkeyhint="done" ' +
              'value="' + (entry.price > 0 ? entry.price : '') + '" step="' + tick + '" ' +
              'inputmode="decimal" aria-label="第 ' + (i + 1) + ' 筆價格">' +
            '<button type="button" class="stepper-btn" data-step="dec" aria-label="減少第 ' + (i + 1) + ' 筆價格"></button>' +
            '<button type="button" class="stepper-btn" data-step="inc" aria-label="增加第 ' + (i + 1) + ' 筆價格"></button>' +
          '</div>' +
          '<span class="buy-entry-times" aria-hidden="true">×</span>' +
          '<div class="number-stepper">' +
            '<input class="buy-entry-qty" type="text" data-num autocomplete="off" enterkeyhint="done" ' +
              'value="' + (entry.qty > 0 ? entry.qty : '') + '" step="1" ' +
              'inputmode="numeric" aria-label="第 ' + (i + 1) + ' 筆數量">' +
            '<button type="button" class="stepper-btn" data-step="dec" aria-label="減少第 ' + (i + 1) + ' 筆數量"></button>' +
            '<button type="button" class="stepper-btn" data-step="inc" aria-label="增加第 ' + (i + 1) + ' 筆數量"></button>' +
          '</div>' +
          '<span class="buy-entry-unit">' + unitLabel + '</span>' +
          removeBtn +
        '</div>' +
        '<div class="buy-entry-tick' + (priceValid ? '' : ' invalid') + '">' +
          '升降單位 NT$ ' + tick.toFixed(2) +
        '</div>' +
      '</div>';
    }).join('');
    $('buyListCount').textContent = count;
    $('addBuyEntry').hidden = count >= MAX_BUY_ENTRIES;
    // 重新 attach wheel + steppers (兩者都 idempotent;函式宣告會 hoist,啟動時也可直接呼叫)
    attachWheelToNumberInputs();
    attachSteppers();
  }

  // 加碼 / 刪除
  function addBuyEntry() {
    if (buyEntries.length >= MAX_BUY_ENTRIES) return;
    // 用最後一筆的價量當預設,使用者方便修改
    const last = buyEntries[buyEntries.length - 1] || DEFAULTS.buyEntries[0];
    buyEntries.push({ price: last.price, qty: last.qty });
    renderBuyList();
    calculate();
    saveSettings();
  }
  // 刪除後可「復原」;焦點移到上一筆的刪除鈕 (第 1 筆沒有刪除鈕時改到「新增一筆」),不會掉回頁面頂端
  function removeBuyEntry(index) {
    if (index <= 0 || index >= buyEntries.length) return;  // 第 1 筆不能刪
    const [removed] = buyEntries.splice(index, 1);
    renderBuyList();
    calculate();
    saveSettings();
    const prev = document.querySelector('.buy-entry[data-index="' + (index - 1) + '"] .buy-entry-remove');
    (prev || $('addBuyEntry')).focus({ preventScroll: true });
    toast('已刪除第 ' + (index + 1) + ' 筆', null, {
      label: '復原',
      run: () => {
        if (buyEntries.length >= MAX_BUY_ENTRIES) return;
        buyEntries.splice(index, 0, removed);
        renderBuyList();
        calculate();
        saveSettings();
      },
    });
  }

  // 顯示總股數 + 平均成本 (≥2 筆才顯示)
  function updateBuyListSummary(buyAgg) {
    const summary = $('buyListSummary');
    if (!summary) return;
    if (buyEntries.length < 2 || buyAgg.totalShares <= 0) {
      summary.hidden = true;
      return;
    }
    summary.hidden = false;
    $('buyTotalShares').textContent = fmtNum(buyAgg.totalShares, 0) + ' 股';
    $('buyAvgCost').textContent = 'NT$ ' + buyAgg.avgCost.toFixed(2);
  }

  function updateTickSizes() {
    const sp = parseFloat($('sellPrice').value) || 0;
    const sellTick = getTickSize(sp, productType);
    $('sellPrice').step = sellTick;
    $('sellTickHint').textContent = '升降單位 NT$ ' + sellTick.toFixed(2);
    // 買進列表內各筆 input 的 step 由 renderBuyList 處理
  }

  // 做多 / 做空的結果標籤:做空時「買進」是回補、「賣出」是放空
  const SIDE_LABELS = {
    long:  { buyList: '買進列表', sellPrice: '賣出價格（元）', breakeven: '損益兩平賣價',
             buyAmount: '買進金額', buyFee: '買進手續費', totalCost: '買進總成本',
             sellAmount: '賣出金額', sellFee: '賣出手續費', netSell: '賣出淨收入' },
    short: { buyList: '回補列表', sellPrice: '放空價格（元）', breakeven: '損益兩平回補價',
             buyAmount: '回補金額', buyFee: '回補手續費', totalCost: '回補總成本',
             sellAmount: '放空金額', sellFee: '放空手續費', netSell: '放空淨收入' },
  };

  function updateDirectionUI() {
    const isShort = direction === 'short';
    const needsBorrow = shortNeedsBorrow(direction, productType);
    const L = SIDE_LABELS[isShort ? 'short' : 'long'];
    $('buyListLabel').firstChild.textContent = L.buyList;
    $('sellPriceLabel').textContent = L.sellPrice;
    $('breakevenLabel').textContent = L.breakeven;
    ['buyAmount', 'buyFee', 'totalCost', 'sellAmount', 'sellFee', 'netSell'].forEach(k => {
      $(k + 'Label').textContent = L[k];
    });
    // 有借券費時,總交易成本也包含借券費,標籤跟著說清楚
    $('totalFeesLabel').textContent = needsBorrow ? '總交易成本（手續費＋稅＋借券費）' : '總交易成本（手續費＋稅）';
    $('borrowFeeRow').hidden = !needsBorrow;
    // 做空方式與對應的費率欄位:融券只有一次收的費率;借券 (SBL) 有年化費率與天數
    // 現股當沖的先賣後買不需借券 → 隱藏借券相關欄位,改顯示說明
    $('daytradeShortNote').hidden = !(isShort && !needsBorrow);
    $('shortTypeField').hidden = !needsBorrow;
    $('marginFeeField').hidden = !(needsBorrow && shortType === 'margin');
    $('borrowField').hidden    = !(needsBorrow && shortType === 'sbl');
  }

  // 一組切換按鈕:符合 isActive 的那顆標成 active + aria-pressed (所有按鈕群組共用)
  function syncGroup(container, isActive) {
    if (!container) return;
    for (const b of container.children) {
      const active = !!isActive(b);
      b.classList.toggle('active', active);
      b.setAttribute('aria-pressed', active);
    }
  }
  function syncDiscountGroup() {
    const d = parseFloat($('discount').value);
    syncGroup($('discountGroup'), b => Math.abs(parseFloat(b.dataset.discount) - d) < 0.001);
  }
  function syncToggleGroups() {
    syncGroup($('directionGroup'),   b => b.dataset.dir === direction);
    syncGroup($('unitGroup'),        b => b.dataset.unit === unit);
    syncGroup($('productTypeGroup'), b => b.dataset.product === productType);
    syncGroup($('shortTypeGroup'),   b => b.dataset.shortType === shortType);
    syncGroup($('rangeGroup'),       b => parseInt(b.dataset.half, 10) === rangeRowsHalf);
    syncDiscountGroup();
  }

  // ============================================================
  // 主題切換
  //   themeMode: 'auto' | 'light' | 'dark'
  //   - auto: 根據 prefers-color-scheme 自動決定,並監聽系統變化
  //   - light/dark: 強制鎖定,不受系統影響
  // 為避免 FOUC,初始套用由 theme-init.js 處理;這裡負責切換與持久化。
  // UI 為單一循環按鈕 (auto → light → dark → auto),圖示由 data-current-theme 屬性切換
  // ============================================================
  const THEME_ORDER = ['auto', 'light', 'dark'];
  const THEME_LABELS = { auto: '跟隨系統', light: '淺色', dark: '深色' };

  function syncThemeButton() {
    const btn = $('themeBtn');
    if (!btn) return;
    btn.setAttribute('data-current-theme', themeMode);
    const label = THEME_LABELS[themeMode] || themeMode;
    btn.setAttribute('aria-label', '切換主題（目前：' + label + '）');
    btn.title = '主題：' + label;
  }

  function cycleTheme() {
    const next = THEME_ORDER[(THEME_ORDER.indexOf(themeMode) + 1) % THEME_ORDER.length];
    applyTheme(next);
  }

  function applyTheme(mode) {
    if (mode !== 'auto' && mode !== 'light' && mode !== 'dark') mode = 'auto';
    themeMode = mode;
    const effective = mode === 'auto'
      ? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')
      : mode;
    const root = document.documentElement;
    // 切換主題的瞬間暫停所有轉場:否則有轉場的按鈕會慢慢變色、沒轉場的卡片立刻變,看起來像閃一下
    root.classList.add('theme-switching');
    root.setAttribute('data-theme', effective);
    root.setAttribute('data-theme-mode', mode);
    // 跟隨系統時兩個 theme-color 依 media 各自生效;強制淺 / 深色時兩個都改成同一色
    document.querySelectorAll('meta[name="theme-color"]').forEach(m => {
      const own = m.media.includes('dark') ? 'dark' : 'light';
      m.setAttribute('content', THEME_COLORS[mode === 'auto' ? own : effective]);
    });
    // Favicon 隨主題切換 (深色用黑底版,淺色用白底+灰邊版)
    const favicon = $('favicon');
    if (favicon) favicon.href = effective === 'dark' ? FAVICON_DARK : FAVICON_LIGHT;
    try { localStorage.setItem(THEME_KEY, mode); } catch (_) {}
    syncThemeButton();
    requestAnimationFrame(() => requestAnimationFrame(() => root.classList.remove('theme-switching')));
  }

  // 主畫面圖示 (apple-touch-icon) 跟系統深淺色走,不跟 App 內主題:
  // iOS 只在「加入主畫面」當下讀取,系統深色時加入就拿到深色版
  const APPLE_ICON_LIGHT = 'icons/apple-touch-icon.png';
  const APPLE_ICON_DARK  = 'icons/apple-touch-icon-dark.png';
  const systemDarkMql = matchMedia('(prefers-color-scheme: dark)');
  function syncAppleTouchIcon() {
    const link = $('appleTouchIcon');
    if (link) link.setAttribute('href', systemDarkMql.matches ? APPLE_ICON_DARK : APPLE_ICON_LIGHT);
  }

  // 系統主題變化時,只在 auto 模式下跟著切
  systemDarkMql.addEventListener('change', () => {
    if (themeMode === 'auto') applyTheme('auto');
    syncAppleTouchIcon();
  });

  // ============================================================
  // 輸入驗證
  //   error (紅) = 阻塞性錯誤,值會讓計算失準
  //   warn  (黃) = 軟性警示,計算仍可進行
  // ============================================================
  const VALIDATORS = {
    sellPrice:    { type: 'error', test: v => v > 0,                            msg: '請輸入大於 0 的價格' },
    discount:     { type: 'error', test: v => v > 0 && v <= 1,                  msg: '請輸入 0.01～1 之間的折數，例如 6 折填 0.6' },
    minFee:       { type: 'error', test: v => v >= 0,                           msg: '不可為負數' },
    marginRate:   { type: 'warn',  test: v => v >= 0 && v <= 1,                 msg: '費率超出常見範圍（0～1%），請確認' },
    borrowDays:   { type: 'error', test: v => v >= 0 && Number.isInteger(v),    msg: '請輸入 0 以上的整數' },
    borrowRate:   { type: 'warn',  test: v => v >= 0 && v <= 50,                msg: '年化費率超出常見範圍（0～50%），請確認' },
    targetReturn: { type: 'warn',  test: v => v >= -100 && v <= 100,            msg: '報酬率超出常見範圍（±100%），請確認' },
  };
  // 共用驗證套用:讀 input value、跑 test、套用 has-error / has-warn class + aria
  //   skipPredicate(id) → 回 true 則跳過 (例如借券欄在做多時隱藏)
  //   空白:選填欄位 (FIELD_RULES.optional) 視為有效;其他欄位顯示「請輸入數值」,不再誤報「不可為負數」
  //   訊息內容沒變就不重寫,螢幕閱讀器不會每打一個字就重念一次
  function applyValidators(validators, skipPredicate) {
    Object.entries(validators).forEach(([id, { type, test, msg }]) => {
      const el = $(id);
      if (!el) return;
      if (skipPredicate && skipPredicate(id)) {
        clearFieldError(id, el);
        return;
      }
      const empty = el.value.trim() === '';
      const rule = FIELD_RULES[id];
      const v = parseFloat(el.value);
      const valid = empty ? !!(rule && rule.optional) : (isFinite(v) && test(v));
      const field = el.closest('.field');
      const errEl = $(id + 'Error');
      if (valid) {
        clearFieldError(id, el, field, errEl);
      } else {
        const kind = empty ? 'error' : type;
        if (field) {
          field.classList.remove(kind === 'error' ? 'has-warn' : 'has-error');
          field.classList.add('has-' + kind);
        }
        el.setAttribute('aria-invalid', kind === 'error' ? 'true' : 'false');
        el.setAttribute('aria-describedby', id + 'Error');
        setText(errEl, empty ? '請輸入數值' : msg);
      }
    });
  }
  // 文字有變才寫入 (避免 live region 重複播報、也省一次 layout)
  function setText(el, text) {
    if (el && el.textContent !== text) el.textContent = text;
  }
  function validateInputs() {
    // 只驗證目前看得到的借券欄位 (做多全部跳過;融券只看 marginRate;借券只看年化費率與天數)
    const needsBorrow = shortNeedsBorrow(direction, productType);
    applyValidators(VALIDATORS, id => {
      if (id === 'marginRate') return !needsBorrow || shortType !== 'margin';
      if (id === 'borrowRate' || id === 'borrowDays') return !needsBorrow || shortType !== 'sbl';
      return false;
    });
    validateBuyEntries();
  }
  // 多筆買進驗證 (顯示在 #buyListField 上,訊息列在 #buyEntriesError)
  function validateBuyEntries() {
    const field = $('buyListField');
    const errEl = $('buyEntriesError');
    if (!field || !errEl) return;
    const errors = [];
    buyEntries.forEach((e, i) => {
      if (!(e.price > 0)) errors.push('第 ' + (i + 1) + ' 筆價格須大於 0');
      else if (!(e.qty >= 1 && Number.isInteger(e.qty))) errors.push('第 ' + (i + 1) + ' 筆數量須為 1 以上的整數');
    });
    field.classList.toggle('has-error', errors.length > 0);
    setText(errEl, errors.length === 0 ? ''
      : errors[0] + (errors.length > 1 ? '（另有 ' + (errors.length - 1) + ' 項錯誤）' : ''));
  }
  function clearFieldError(id, el, field, errEl) {
    field = field || el.closest('.field');
    errEl = errEl || $(id + 'Error');
    if (field) field.classList.remove('has-error', 'has-warn');
    el.removeAttribute('aria-invalid');
    el.removeAttribute('aria-describedby');
    setText(errEl, '');
  }

  // ============================================================
  // 通用:把 returnRate 套到 ±cap% 視覺範圍的填充條 (left/right %)
  //   fill 元素需有 position:absolute, top/bottom:0
  // ============================================================
  //   填充條固定在右半邊 (left:50%; width:50%),以 transform: scaleX 伸縮:
  //   正值往右、負值以中線為軸翻到左邊;只動 transform,不觸發 layout
  function applyBarFill(fill, rr, cap) {
    const valid = isFinite(rr);
    const clipped = valid ? Math.max(-cap, Math.min(cap, rr)) : 0;
    fill.style.transform = 'scaleX(' + (clipped / cap) + ')';
    fill.classList.toggle('loss', clipped < 0);
  }

  // ============================================================
  // 報酬率視覺進度條
  //   視覺範圍 ±RETURN_BAR_CAP%,超出時加 overflow 條紋表示
  // ============================================================
  function updateReturnBar(rr) {
    const bar = $('returnBar');
    const fill = $('returnBarFill');
    if (!bar || !fill) return;
    applyBarFill(fill, rr, RETURN_BAR_CAP);
    const valid = isFinite(rr);
    bar.classList.toggle('overflow', valid && Math.abs(rr) > RETURN_BAR_CAP);
    bar.classList.toggle('overflow-pos', valid && rr > RETURN_BAR_CAP);
    bar.classList.toggle('overflow-neg', valid && rr < -RETURN_BAR_CAP);
  }

  // 行動底部 sticky 結果列 — 同步損益、報酬率、進度填充
  function updateMobileBar(profit, returnRate) {
    const bar = $('mobileResultBar');
    if (!bar) return;
    const profitEl = $('mobileBarProfit');
    const returnEl = $('mobileBarReturn');
    const fill = $('mobileBarFill');
    if (profitEl) profitEl.textContent = signed(profit, fmtMoney(profit));
    if (returnEl) returnEl.textContent = fmtPct(returnRate);
    bar.classList.remove('mode-dividend');
    bar.classList.toggle('profit', profit > 0);
    bar.classList.toggle('loss',   profit < 0);
    if (fill) applyBarFill(fill, returnRate, RETURN_BAR_CAP);
  }

  // 除權息模式的底部結果列:實領現金 + 總殖利率 (金色,不套紅綠損益色)
  function updateMobileBarDividend(net, totalYield) {
    const bar = $('mobileResultBar');
    if (!bar) return;
    bar.classList.add('mode-dividend');
    bar.classList.remove('profit', 'loss');
    const profitEl = $('mobileBarProfit');
    const returnEl = $('mobileBarReturn');
    if (profitEl) profitEl.textContent = '實領 ' + fmtMoney(net);
    if (returnEl) returnEl.textContent = '殖利率 ' + (isFinite(totalYield) ? totalYield.toFixed(2) : '0.00') + '%';
  }

  // 螢幕閱讀器播報:輸入停頓 1 秒後才念一次重點 (啟動時不念)
  let _announceReady = false, _announceTimer = 0;
  function scheduleAnnounce(text) {
    if (!_announceReady) return;
    clearTimeout(_announceTimer);
    _announceTimer = setTimeout(() => {
      const el = $('srAnnounce');
      if (el) el.textContent = text;
    }, 1000);
  }

  // ============================================================
  // 主計算
  // ============================================================
  // 目前畫面上的交易條件 (calcTrade / tradeAtPrice / solveTargetPrice 的輸入)
  function currentTrade() {
    const inp = readInputs();
    return {
      entries: inp.buyEntries, sellPrice: inp.sellPrice, sharesPerUnit: inp.sharesPerUnit,
      discount: inp.discount, minFee: inp.minFee, taxRate: inp.taxRate,
      borrowEffRate: inp.borrowEffRate, productType: inp.productType, dir: direction,
    };
  }

  // 損益的三種狀態:獲利 / 虧損 / 剛好打平 (打平不套紅綠色)
  const pnlClass = n => (n > 0 ? 'profit' : n < 0 ? 'loss' : '');
  const signed = (n, text) => (n > 0 ? '+' : '') + text;
  const fmtPct = r => signed(r, (isFinite(r) ? r.toFixed(2) : '0.00') + '%');

  // 做空且有多筆回補時,「設為損益兩平價 / 套用目標報酬」無法決定要改哪一筆 → 停用並說明
  function updateSnapAvailability() {
    const blocked = direction === 'short' && buyEntries.length > 1;
    $('snapBreakeven').disabled = blocked;
    $('snapTarget').disabled = blocked;
    $('snapMultiNote').hidden = !blocked;
  }

  function calculate() {
    updateTickSizes();
    validateInputs();
    updateSnapAvailability();
    const trade = currentTrade();
    const t = calcTrade(trade);
    const { buyAgg, shares, sell, netSell, profit, returnRate, totalFees } = t;
    const { totalAmount: buyAmount, totalFee: buyFee, totalCost, avgCost } = buyAgg;
    updateBuyListSummary(buyAgg);

    // 損益兩平價:實際可掛單、且照這個價格成交不會虧損的價位
    const breakeven = shares > 0 && (direction === 'long' || trade.sellPrice > 0)
      ? solveTargetPrice(trade, direction, 0) : 0;

    $('buyAmount').textContent     = fmtMoney(buyAmount);
    $('buyFee').textContent        = fmtMoney(buyFee);
    $('totalCost').textContent     = fmtMoney(totalCost);
    $('costPerShare').textContent  = shares > 0 ? 'NT$ ' + avgCost.toFixed(2) : '-';
    $('sellAmount').textContent    = fmtMoney(sell.amount);
    $('sellFee').textContent       = fmtMoney(sell.fee);
    $('tax').textContent           = fmtMoney(sell.tax);
    $('borrowFee').textContent     = fmtMoney(sell.borrowFee);
    $('netSell').textContent       = fmtMoney(netSell);
    $('netPerShare').textContent   = shares > 0 ? 'NT$ ' + (netSell / shares).toFixed(2) : '-';
    $('totalFees').textContent     = fmtMoney(totalFees);
    $('profit').textContent        = signed(profit, fmtMoney(profit));
    $('returnRate').textContent    = fmtPct(returnRate);
    $('breakeven').textContent     = breakeven > 0 ? 'NT$ ' + breakeven.toFixed(2) : '-';

    // snapshot 給 buildReportText 用
    lastTradeData = {
      direction, unit, productType, shortType,
      buyEntries: buyEntries.map(e => ({ price: e.price, qty: e.qty })),
      sellPriceInput: $('sellPrice').value,
      discount, discountInput: $('discount').value,
      marginRateInput: $('marginRate').value,
      borrowRateInput: $('borrowRate').value, borrowDaysInput: $('borrowDays').value,
      shares, avgCost,
      buyAmount, buyFee, totalCost,
      sellAmount: sell.amount, sellFee: sell.fee, tax: sell.tax, borrowFee: sell.borrowFee,
      netSell, netPerShare: shares > 0 ? netSell / shares : 0,
      profit, returnRate, breakeven, totalFees,
    };

    const cls = pnlClass(profit);
    $('profitRow').className = ('result-row big ' + cls).trim();
    $('returnRow').className = ('result-row ' + cls).trim();
    updateReturnBar(returnRate);
    if (appMode === 'trade') {   // 底部列與播報只反映目前模式
      updateMobileBar(profit, returnRate);
      scheduleAnnounce('損益 ' + $('profit').textContent + '，報酬率 ' + $('returnRate').textContent);
    }

    // 區間試算只在 active 時重畫;切回 range tab 由 switchTab 觸發
    if (activeTab === 'range') renderRangeTable(trade, t, breakeven);
  }

  // ============================================================
  // 區間試算 — 渲染表格
  //   中心列 = 目前的交易條件,損益與「詳細試算」完全相同 (同一個 calcTrade 結果)
  //   其他列 = 只改變價格那一側,逐檔取合法價位 (跨 10 / 50 / 100… 元級距時升降單位跟著變)
  //     做多:變動賣出價格;做空:變動回補價格 (所有回補筆數都以該價成交,各筆分開計手續費)
  //     做空中心列顯示的是平均回補價
  //   價格低於最小升降單位時不再往下列 (不會出現 0 元或重複的列)
  // ============================================================
  function buildRangeRows(trade, base, dir, half) {
    const pt = trade.productType;
    const center = dir === 'short' ? base.buyAgg.totalAmount / base.shares : trade.sellPrice;
    const row = (price, r, isCenter) => ({ price, profit: r.profit, returnRate: r.returnRate, isCenter });
    const above = [], below = [];
    for (let i = 0, p = center; i < half; i++) {
      p = tickUp(p, pt);
      above.unshift(row(p, tradeAtPrice(trade, dir, p), false));
    }
    for (let i = 0, p = center; i < half; i++) {
      p = tickDown(p, pt);
      if (!(p > 0)) break;
      below.push(row(p, tradeAtPrice(trade, dir, p), false));
    }
    return above.concat([row(center, base, true)], below);
  }

  function renderRangeTable(trade, base, be) {
    trade = trade || currentTrade();
    base = base || calcTrade(trade);
    const isShort = direction === 'short';
    const { shares, buyAgg } = base;
    const sellPrice = trade.sellPrice;
    const center = isShort ? (shares > 0 ? buyAgg.totalAmount / shares : 0) : sellPrice;

    const body = $('rangeTableBody');
    const elFixedLabel = $('rangeFixedLabel');
    const elFixedValue = $('rangeFixedValue');
    const elBeLabel = $('rangeBreakevenLabel');
    const elBe = $('rangeBreakeven');
    const elCpLabel = $('rangeCenterProfitLabel');
    const elCp = $('rangeCenterProfit');
    const elCpRow = $('rangeCenterProfitRow');
    const elPriceLabel = $('rangePriceLabel');

    // 動態標籤
    elPriceLabel.textContent = isShort ? '回補價格' : '賣出價格';
    elBeLabel.textContent = isShort ? '損益兩平回補價' : '損益兩平賣價';
    elCpLabel.textContent = isShort ? '目前回補價格的損益' : '目前賣出價格的損益';
    elFixedLabel.textContent = isShort ? '放空淨收入' : '買進總成本';

    // 同步 help 文字裡的 N 與總列數
    const half = rangeRowsHalf;
    $('rangeHalfText').textContent = half;
    $('rangeTotalText').textContent = half * 2 + 1;

    if (shares <= 0 || center <= 0 || sellPrice <= 0) {
      if (_rangeTableMode !== 'empty') {
        body.innerHTML = '<tr><td colspan="3" class="empty">請先輸入有效的價格與數量</td></tr>';
        _rangeTableMode = 'empty';
      }
      elFixedValue.textContent = '-';
      elBe.textContent = '-';
      elCp.textContent = '-';
      elCpRow.className = 'result-row big';
      return;
    }

    if (be === undefined) be = solveTargetPrice(trade, direction, 0);
    const rows = buildRangeRows(trade, base, direction, half);
    // 整欄統一小數位數:任何一列的升降單位 < 1 元就全部顯示 2 位
    const decimals = rows.some(r => getTickSize(r.price, trade.productType) < 1) ? 2 : 0;

    // 摘要區 (中心列的損益 = 詳細試算的損益)
    elFixedValue.textContent = fmtMoney(isShort ? base.netSell : buyAgg.totalCost);
    elBe.textContent = be > 0 ? 'NT$ ' + be.toFixed(2) : '-';
    elCp.textContent = signed(base.profit, fmtMoney(base.profit));
    elCpRow.className = ('result-row big ' + pnlClass(base.profit)).trim();

    // 從 empty 切回 rows 時清空一次;之後同模式內只動 td.textContent / className,不重建 <tr>
    if (_rangeTableMode !== 'rows') {
      body.innerHTML = '';
      _rangeTableMode = 'rows';
    }
    // 維持 row 數目:多了刪、少了補 (rangeRowsHalf 切換時才會差)
    while (body.children.length > rows.length) body.removeChild(body.lastChild);
    while (body.children.length < rows.length) {
      const tr = document.createElement('tr');
      tr.appendChild(document.createElement('td'));
      tr.appendChild(document.createElement('td'));
      tr.appendChild(document.createElement('td'));
      body.appendChild(tr);
    }
    // 做空多筆回補時,中心列是各筆的平均回補價
    const avgMark = isShort && trade.entries.length > 1 ? '（平均）' : '';
    rows.forEach((r, i) => {
      const tr = body.children[i];
      const cls = r.profit > 0 ? 'profit-cell gain' : (r.profit < 0 ? 'profit-cell lose' : 'profit-cell');
      const profitDp = Math.abs(r.profit - Math.round(r.profit)) > 1e-6 ? 2 : 0;
      const trCls = r.isCenter ? 'center' : '';
      if (tr.className !== trCls) tr.className = trCls;
      const c0 = tr.children[0], c1 = tr.children[1], c2 = tr.children[2];
      // 中心列是使用者輸入的價格 (或平均回補價),可能不在合法價位上:有小數就照實顯示 2 位
      const dp = r.isCenter && !Number.isInteger(round2(r.price)) ? 2 : decimals;
      const txt0 = r.price.toFixed(dp) + (r.isCenter ? avgMark : '');
      const txt1 = signed(r.profit, fmtNum(r.profit, profitDp));
      const txt2 = fmtPct(r.returnRate);
      if (c0.textContent !== txt0) c0.textContent = txt0;
      if (c1.className   !== cls)  c1.className   = cls;
      if (c1.textContent !== txt1) c1.textContent = txt1;
      if (c2.className   !== cls)  c2.className   = cls;
      if (c2.textContent !== txt2) c2.textContent = txt2;
    });
  }

  // ============================================================
  // Tab 切換
  // ============================================================
  function switchTab(name, skipRender) {
    if (name !== 'detail' && name !== 'range') name = 'detail';
    activeTab = name;
    // WAI-ARIA tabs:只有選中的分頁可用 Tab 鍵進入,其餘用方向鍵切換 (roving tabindex)
    document.querySelectorAll('#tabNav button').forEach(b => {
      const active = b.dataset.tab === name;
      b.classList.toggle('active', active);
      b.setAttribute('aria-selected', active);
      b.tabIndex = active ? 0 : -1;
    });
    document.querySelectorAll('.tab-content').forEach(c => {
      c.hidden = c.dataset.tab !== name;
    });
    // 區間齒輪只在 range tab 顯示;切離時順手關閉自己的 popover (不動條件齒輪)
    const gearHost = $('rangeGearHost');
    if (gearHost) gearHost.hidden = (name !== 'range');
    if (name !== 'range') {
      const pop = $('rangeGearPopover');
      const btn = $('rangeGearBtn');
      if (pop) pop.hidden = true;
      if (btn) btn.setAttribute('aria-expanded', 'false');
      syncPopoverBackdrop();
    }
    try { localStorage.setItem(TAB_KEY, name); } catch (_) {}
    if (name === 'range' && !skipRender) renderRangeTable();
    refreshMobileBarVisibility();
  }

  // ============================================================
  // 模式切換 (交易試算 / 除權息試算)
  // ------------------------------------------------------------
  // 兩個 layout 用 hidden 切換而非條件 render,避免事件 binding 重複附加
  // 切模式時關閉所有 popover;行動底部結果列改顯示該模式的重點 (損益 / 實領現金)
  // ============================================================
  function applyMode(name) {
    if (name !== 'trade' && name !== 'dividend') name = 'trade';
    appMode = name;
    // data-app-mode 由 <head> 早期 script 設定 (避免 FOUC),這裡同步更新
    document.documentElement.setAttribute('data-app-mode', name);
    document.querySelectorAll('#modeGroup button').forEach(b => {
      const active = b.dataset.mode === name;
      b.classList.toggle('active', active);
      b.setAttribute('aria-pressed', active);
    });
    const sub = $('appSubtitle');
    if (sub) sub.textContent = (name === 'dividend')
      ? '試算除權息參考價、配股配息與股利所得稅'
      : '試算手續費、證交稅與實際損益';
    closeAllPopovers();
    try { localStorage.setItem(APP_MODE_KEY, name); } catch (_) {}
    if (name === 'dividend') calculateDividend();
    else calculate();
    refreshMobileBarVisibility();   // 底部結果列內容與自動隱藏的目標列都隨模式切換
  }

  // ============================================================
  // 除權息計算
  // ============================================================
  const DIVIDEND_VALIDATORS = {
    prePrice:        { type: 'error', test: v => v > 0,                msg: '請輸入大於 0 的股價' },
    cashDividend:    { type: 'error', test: v => v >= 0,               msg: '不可為負數' },
    stockDividend:   { type: 'error', test: v => v >= 0,               msg: '不可為負數' },
    dividendShares:  { type: 'error', test: v => v >= 0,               msg: '不可為負數' },
    dividendBuyCost: { type: 'error', test: v => v >= 0,               msg: '不可為負數' },
    healthRate:      { type: 'warn',  test: v => v >= 0 && v <= 10,    msg: '費率超出常見範圍（0～10%），請確認' },
    healthThreshold: { type: 'error', test: v => v >= 0,               msg: '不可為負數' },
    otherIncome:     { type: 'error', test: v => v >= 0,               msg: '不可為負數' },
  };

  function validateDividendInputs() {
    applyValidators(DIVIDEND_VALIDATORS);
    // 軟警示:現金與股票股利都為 0
    const cash  = parseFloat($('cashDividend').value)  || 0;
    const stock = parseFloat($('stockDividend').value) || 0;
    if (cash === 0 && stock === 0) {
      const field = $('cashDividend').closest('.field');
      const errEl = $('cashDividendError');
      if (field && !field.classList.contains('has-error')) {
        field.classList.add('has-warn');
        $('cashDividend').setAttribute('aria-describedby', 'cashDividendError');
        if (errEl) errEl.textContent = '現金股利與股票股利皆為 0，沒有可試算的除權息';
      }
    }
  }

  function readDividendInputs() {
    const prePrice        = readNum('prePrice');
    const cashDividend    = readNum('cashDividend');
    const stockDividend   = readNum('stockDividend');
    const dividendShares  = readNum('dividendShares');
    const sharesPerUnit   = dividendUnit === 'lot' ? 1000 : 1;
    const totalShares     = dividendShares * sharesPerUnit;
    const dividendBuyCost = readNum('dividendBuyCost');
    const healthRate      = readNum('healthRate') / 100;
    const healthThreshold = readNum('healthThreshold');
    const otherIncome     = readNum('otherIncome');
    return { prePrice, cashDividend, stockDividend, dividendShares,
             sharesPerUnit, totalShares, dividendBuyCost,
             healthRate, healthThreshold, otherIncome };
  }

  // 邊際稅率:income 落在哪個級距 (最後一級 limit 為 Infinity,一定找得到)
  const currentMarginalRate = income => TAX_BRACKETS.find(b => income <= b.limit).rate;

  // 除權息結果「哪些項目要顯示」— 畫面與複製報告共用,兩邊不會各說各話
  function dividendFlags(r) {
    const hasDividend = r.cashDividend > 0 || r.stockDividend > 0;
    return {
      hasRef:         r.prePrice > 0 && hasDividend,   // 參考價、調降、填權息
      showStockYield: r.stockDividend > 0,
      showFee:        r.cashIncome.healthIns > 0,
      hasStockGross:  r.cashIncome.stockGross > 0,
      showStockAlloc: r.stockDividend > 0 && r.totalShares > 0,
      showCostRed:    r.dividendBuyCost > 0 && r.totalShares > 0 && hasDividend,
      showBuyCostTotal: r.dividendBuyCost > 0 && r.totalShares > 0,
    };
  }
  // A 案淨稅額:負值代表可退稅 (退稅 0.5 元以內視為 0,不顯示「退稅 NT$ 0」)
  const fmtNetTaxA = netA => (netA < -0.5 ? '退稅 ' + fmtMoney(Math.abs(netA)) : fmtMoney(Math.max(0, netA)));

  function calculateDividend() {
    validateDividendInputs();
    const inp = readDividendInputs();
    const { prePrice, cashDividend, stockDividend, totalShares,
            dividendBuyCost,
            healthRate, healthThreshold, otherIncome } = inp;

    const refPrice   = calcExDividendPrice(prePrice, cashDividend, stockDividend);
    const drop       = round2(prePrice - refPrice);
    const cashIncome = calcCashDividendIncome(totalShares, cashDividend, healthRate, healthThreshold,
                                              stockDividend);
    const stockAlloc = calcStockDividendShares(totalShares, stockDividend);
    const fill       = calcFillDividendGain(prePrice, refPrice);
    const yieldData  = calcDividendYield(cashDividend, stockDividend, prePrice);
    const costRed    = calcCostReduction(dividendBuyCost, totalShares, cashDividend, stockDividend, cashIncome.healthIns);

    // 股利所得 = 現金股利 + 股票股利(面額) 課稅 (= 補充保費的單次給付總額)
    const dividendIncome = cashIncome.totalGross;
    const taxData = calcDividendTax(dividendIncome, otherIncome);
    const marginalRate = currentMarginalRate(otherIncome + dividendIncome);

    const renderData = {
      prePrice, refPrice, drop,
      cashDividend, stockDividend, totalShares,
      dividendBuyCost, costRed,
      cashIncome, stockAlloc, fill, yieldData,
      dividendIncome, taxData, marginalRate, otherIncome,
    };
    renderDividend(renderData);
    if (appMode === 'dividend') {   // 底部列與播報只反映目前模式
      updateMobileBarDividend(cashIncome.net, yieldData.total);
      scheduleAnnounce('實領現金 ' + fmtMoney(cashIncome.net) + '，總殖利率 ' + yieldData.total.toFixed(2) + '%');
    }
    // snapshot 給 buildDividendReportText 用 (renderData + 原始輸入欄位)
    lastDividendData = Object.assign({}, renderData, {
      dividendUnit,
      prePriceInput:        $('prePrice').value,
      cashDividendInput:    $('cashDividend').value,
      stockDividendInput:   $('stockDividend').value,
      dividendSharesInput:  $('dividendShares').value,
    });
    // 持久化由呼叫端 scheduleSaveDividend 處理 (debounce);doReset/applyMode 路徑改顯式呼叫
  }

  // 除權息結果區的 DOM 節點 cache (首次 render 時建立)
  let divDom = null;
  function ensureDivDom() {
    if (divDom) return divDom;
    divDom = {};
    [
      'exDivPrice', 'priceDrop',
      'dividendGross', 'healthInsRow', 'healthInsBasisRow', 'healthInsHelp',
      'healthInsFee', 'healthInsBasis', 'dividendNet',
      'stockAllocSection', 'allocatedShares', 'totalSharesAfter', 'wholeFractionShares',
      'costReductionSection', 'newCostTotal', 'newCostPerShare', 'newCostReduction',
      'fillGainPct', 'fillTargetPrice',
      'cashYield', 'stockYieldRow', 'stockYield', 'totalYield',
      'marginalRateText', 'otherIncomeText', 'taxAddA', 'taxCreditA', 'taxNetA', 'taxNetB',
      'taxMethodABadge', 'taxMethodBBadge', 'taxMethodA', 'taxMethodB',
      'dividendSharesTotal', 'dividendBuyCostHelp', 'dividendBuyCostTotal',
    ].forEach(id => { divDom[id] = $(id); });
    return divDom;
  }

  function renderDividend(r) {
    const d = ensureDivDom();
    const f = dividendFlags(r);
    // 參考價
    if (f.hasRef) {
      d.exDivPrice.textContent = 'NT$ ' + r.refPrice.toFixed(2);
      d.priceDrop.textContent  = '-NT$ ' + r.drop.toFixed(2);
    } else {
      d.exDivPrice.textContent = '-';
      d.priceDrop.textContent  = '-';
    }

    // 現金股利收入
    d.dividendGross.textContent = fmtMoney(r.cashIncome.gross);
    // 補充保費合併計算:有股票股利時顯示「補充保費計算基礎」sub 行 + 法規說明
    const hasStock = f.hasStockGross;
    const showFee  = f.showFee;
    d.healthInsRow.hidden      = !showFee;
    d.healthInsBasisRow.hidden = !(hasStock && showFee);
    d.healthInsHelp.hidden     = !hasStock;
    if (showFee) {
      d.healthInsFee.textContent = '-' + fmtMoney(r.cashIncome.healthIns);
      if (hasStock) {
        d.healthInsBasis.textContent =
          '現金 ' + fmtMoney(r.cashIncome.gross) +
          ' + 股票面額 ' + fmtMoney(r.cashIncome.stockGross) +
          ' = ' + fmtMoney(r.cashIncome.totalGross);
      }
    }
    d.dividendNet.textContent = fmtMoney(r.cashIncome.net);

    // 配股 (僅在股票股利 > 0 才顯示)
    if (f.showStockAlloc) {
      d.stockAllocSection.hidden = false;
      d.allocatedShares.textContent  = fmtNum(r.stockAlloc.allocated, 2) + ' 股';
      d.totalSharesAfter.textContent = fmtNum(r.stockAlloc.totalShares, 2) + ' 股';
      d.wholeFractionShares.textContent =
        fmtNum(r.stockAlloc.wholeShares, 0) + ' 整股 + ' +
        r.stockAlloc.fractionalShares.toFixed(2) + ' 畸零股';
    } else {
      d.stockAllocSection.hidden = true;
    }

    // 成本降低 (僅在使用者填寫買進均價 > 0 且有持股時顯示)
    if (f.showCostRed) {
      d.costReductionSection.hidden = false;
      d.newCostTotal.textContent     = fmtMoney(r.costRed.newCostTotal);
      d.newCostPerShare.textContent  = 'NT$ ' + r.costRed.newCostPerShare.toFixed(2);
      d.newCostReduction.textContent =
        '每股降低 NT$ ' + r.costRed.costReduction.toFixed(2) + '（' +
        r.costRed.costReductionPct.toFixed(2) + '%）';
    } else {
      d.costReductionSection.hidden = true;
    }

    // 填權息 (沒有股利就沒有「填權息」可言,與參考價同一個條件)
    if (f.hasRef && r.refPrice > 0) {
      d.fillGainPct.textContent      = r.fill.gainPct.toFixed(2) + '%';
      d.fillTargetPrice.textContent  = 'NT$ ' + r.fill.targetPrice.toFixed(2);
    } else {
      d.fillGainPct.textContent      = '-';
      d.fillTargetPrice.textContent  = '-';
    }

    // 殖利率
    d.cashYield.textContent = r.yieldData.cash.toFixed(2) + '%';
    if (f.showStockYield) {
      d.stockYieldRow.hidden = false;
      d.stockYield.textContent = r.yieldData.stock.toFixed(2) + '%';
    } else {
      d.stockYieldRow.hidden = true;
    }
    d.totalYield.textContent = r.yieldData.total.toFixed(2) + '%';

    // 股利所得稅
    d.marginalRateText.textContent = (r.marginalRate * 100).toFixed(0) + '%';
    d.otherIncomeText.textContent  = Math.round(r.otherIncome).toLocaleString('en-US');
    d.taxAddA.textContent    = fmtMoney(r.taxData.methodA.additionalTax);
    d.taxCreditA.textContent = '-' + fmtMoney(r.taxData.methodA.credit);
    d.taxNetA.textContent = fmtNetTaxA(r.taxData.methodA.netTax);
    d.taxNetB.textContent = fmtMoney(r.taxData.methodB.netTax);

    // 「較省稅」標籤 (退稅情境也算 A 優)
    const aBetter = r.taxData.better === 'A';
    d.taxMethodABadge.hidden = !aBetter;
    d.taxMethodBBadge.hidden = aBetter;
    d.taxMethodA.classList.toggle('recommended', aBetter);
    d.taxMethodB.classList.toggle('recommended', !aBetter);

    // 合計股數提示
    d.dividendSharesTotal.textContent = Math.round(r.totalShares).toLocaleString('en-US');

    // 合計持有成本提示 (有填買進均價才顯示)
    d.dividendBuyCostHelp.hidden = !f.showBuyCostTotal;
    if (f.showBuyCostTotal) {
      d.dividendBuyCostTotal.textContent =
        Math.round(r.dividendBuyCost * r.totalShares).toLocaleString('en-US');
    }
  }

  // 把 RULES 的年度與費率寫進頁面說明;現股當沖減半過期時改為提醒
  function isDaytradeHalfTaxExpired(now) {
    return now > new Date(RULES.daytradeHalfTaxUntil + 'T23:59:59+08:00');
  }
  function renderRuleNotes() {
    const y = RULES.incomeTaxYear;
    const until = RULES.daytradeHalfTaxUntil.replace(/-/g, '/');
    const expired = isDaytradeHalfTaxExpired(new Date());
    $('ruleTaxYear').textContent = y + ' 年度（' + (y + 1) + ' 年申報）';
    $('healthRateHelp').textContent =
      '自 ' + RULES.healthInsRateSince + ' 年起為 ' + RULES.healthInsRatePct + '%，實際以健保署最新公告為準';
    $('ruleDaytradeNote').textContent = expired
      ? '※ 現股當沖證交稅減半已於 ' + until + ' 到期，0.15% 可能已不適用，請以最新法規為準'
      : '※ 現股當沖證交稅減半至 ' + until + ' 止（政策可能變更，請以最新法規為準）';
    $('daytradeExpiredNote').hidden = !expired;
    $('daytradeExpiredNote').textContent =
      '現股當沖證交稅減半已於 ' + until + ' 到期，0.15% 可能已不適用，請確認最新稅率';
    // 健保費率與起徵點的欄位預設值也從 RULES 帶入 (使用者存過的值會在 loadDividendSettings 覆蓋)
    $('healthRate').value = DIVIDEND_DEFAULTS.healthRate;
    $('healthThreshold').value = DIVIDEND_DEFAULTS.healthThreshold;
  }

  function syncDividendUnitGroup() {
    syncGroup($('dividendUnitGroup'), b => b.dataset.dividendUnit === dividendUnit);
    const u = $('dividendSharesUnit');
    if (u) u.textContent = '（' + (dividendUnit === 'lot' ? '張' : '股') + '）';
  }

  // localStorage 讀 JSON;沒有、壞掉或不是物件 → null
  function readStored(key) {
    try {
      const data = JSON.parse(localStorage.getItem(key));
      return data && typeof data === 'object' ? data : null;
    } catch (_) { return null; }
  }

  // 來自 RULES、每年可能調整的欄位 (健保費率、起徵點):
  //   只在使用者改成「不同於當時預設值」時才存;存檔同時記下當時的預設值。
  //   之後 RULES 更新時,沒改過的使用者自動改用新預設,改過的保留自己的值
  const RULE_KEYS = ['healthRate', 'healthThreshold'];
  // v1.6.0 以前的存檔沒有記預設值;當時的預設一直是 2.11% / 20,000 元
  const LEGACY_RULE_DEFAULTS = { healthRate: '2.11', healthThreshold: '20000' };
  const ruleDefaultsNow = () => ({
    healthRate: String(DIVIDEND_DEFAULTS.healthRate), healthThreshold: String(DIVIDEND_DEFAULTS.healthThreshold),
  });
  const sameNum = (a, b) => parseFloat(a) === parseFloat(b);

  // 目前除權息欄位的狀態 (存檔與「復原」快照共用同一份格式)
  function dividendState() {
    const data = { schema: 2, dividendUnit, ruleDefaults: ruleDefaultsNow() };
    DIVIDEND_PERSIST_KEYS.forEach(k => {
      if (!$(k)) return;
      if (RULE_KEYS.includes(k) && sameNum($(k).value, data.ruleDefaults[k])) return;
      data[k] = $(k).value;
    });
    return data;
  }
  function saveDividendSettings() {
    try { localStorage.setItem(DIVIDEND_STORAGE_KEY, JSON.stringify(dividendState())); } catch (_) {}
  }
  // data 省略時讀 localStorage;欄位值逐一檢查,不合法的略過 (保留目前畫面上的預設值)
  function loadDividendSettings(data = readStored(DIVIDEND_STORAGE_KEY)) {
    try {
      if (!data) return;
      if (data.dividendUnit === 'lot' || data.dividendUnit === 'share') {
        dividendUnit = data.dividendUnit;
      }
      const savedDefaults = (data.ruleDefaults && typeof data.ruleDefaults === 'object')
        ? data.ruleDefaults : LEGACY_RULE_DEFAULTS;
      DIVIDEND_PERSIST_KEYS.forEach(k => {
        const v = cleanStoredNum(data[k], FIELD_RULES[k]);
        if (v === null || !$(k)) return;
        // 存的是當時的預設值 → 視為沒改過,沿用目前 RULES 的預設 (renderRuleNotes 已寫入)
        if (RULE_KEYS.includes(k) && sameNum(v, savedDefaults[k])) return;
        $(k).value = v;
      });
    } catch (_) {}
  }

  // 除權息欄位寫回預設值 (不動 storage、不重算;由呼叫端決定)
  function applyDividendDefaults() {
    dividendUnit = DIVIDEND_DEFAULTS.dividendUnit;
    $('prePrice').value        = DIVIDEND_DEFAULTS.prePrice;
    $('cashDividend').value    = DIVIDEND_DEFAULTS.cashDividend;
    $('stockDividend').value   = DIVIDEND_DEFAULTS.stockDividend;
    $('dividendShares').value  = DIVIDEND_DEFAULTS.dividendShares;
    $('dividendBuyCost').value = DIVIDEND_DEFAULTS.dividendBuyCost;
    $('healthRate').value      = DIVIDEND_DEFAULTS.healthRate;
    $('healthThreshold').value = DIVIDEND_DEFAULTS.healthThreshold;
    $('otherIncome').value     = DIVIDEND_DEFAULTS.otherIncome;
    syncDividendUnitGroup();
  }

  function buildDividendReportText() {
    const d = lastDividendData;
    if (!d) return '（尚未計算）';
    const unitLabel = d.dividendUnit === 'lot' ? '張' : '股';
    const { hasRef, showStockYield, showFee, hasStockGross, showStockAlloc, showCostRed, showBuyCostTotal } = dividendFlags(d);
    const hasFill = hasRef && d.refPrice > 0;
    const refPriceStr = hasRef ? 'NT$ ' + d.refPrice.toFixed(2) : '-';
    const dropStr     = hasRef ? '-NT$ ' + d.drop.toFixed(2)    : '-';
    const fillGainStr   = hasFill ? d.fill.gainPct.toFixed(2) + '%'    : '-';
    const fillTargetStr = hasFill ? 'NT$ ' + d.fill.targetPrice.toFixed(2) : '-';

    const lines = [
      '台股除權息計算結果',
      '─────────────',
      '除權息前股價：' + d.prePriceInput + ' 元',
      '現金股利：' + d.cashDividendInput + ' 元/股',
      '股票股利：' + d.stockDividendInput + ' 元/股',
      '持股：' + d.dividendSharesInput + ' ' + unitLabel +
        '（共 ' + Math.round(d.totalShares).toLocaleString('en-US') + ' 股）',
    ];
    if (showBuyCostTotal) {
      lines.push('持有成本：' + fmtMoney(d.dividendBuyCost * d.totalShares));
    }
    lines.push(
      '─────────────',
      '除權息參考價：' + refPriceStr,
      '除權息調降：' + dropStr,
      '填權息所需漲幅：' + fillGainStr,
      '填權息目標價：' + fillTargetStr,
      '現金殖利率：' + d.yieldData.cash.toFixed(2) + '%',
    );
    if (showStockYield) {
      lines.push('股票殖利率：' + d.yieldData.stock.toFixed(2) + '%');
    }
    lines.push(
      '總殖利率：' + d.yieldData.total.toFixed(2) + '%',
      '─────────────',
      '現金股利收入：' + fmtMoney(d.cashIncome.gross),
    );
    if (showFee) {
      lines.push('二代健保補充保費：-' + fmtMoney(d.cashIncome.healthIns));
      if (hasStockGross) {
        lines.push('  （補充保費計算基礎：現金 ' + fmtMoney(d.cashIncome.gross) +
          ' + 股票面額 ' + fmtMoney(d.cashIncome.stockGross) +
          ' = ' + fmtMoney(d.cashIncome.totalGross) + '）');
      }
    }
    lines.push('實領現金：' + fmtMoney(d.cashIncome.net));
    if (showStockAlloc) {
      lines.push(
        '配股數：' + fmtNum(d.stockAlloc.allocated, 2) + ' 股',
        '配股後總股數：' + fmtNum(d.stockAlloc.totalShares, 2) + ' 股',
        '  （' + fmtNum(d.stockAlloc.wholeShares, 0) +
          ' 整股 + ' + d.stockAlloc.fractionalShares.toFixed(2) + ' 畸零股）',
      );
    }
    if (showCostRed) {
      lines.push(
        '除權息後總持有成本：' + fmtMoney(d.costRed.newCostTotal),
          '  （每股 NT$ ' + d.costRed.newCostPerShare.toFixed(2) +
          '，每股降低 NT$ ' + d.costRed.costReduction.toFixed(2) +
          '，降幅 ' + d.costRed.costReductionPct.toFixed(2) + '%）',
      );
    }
    lines.push(
      '─────────────',
      '邊際稅率：' + (d.marginalRate * 100).toFixed(0) + '%',
      'A. 合併課稅（8.5% 抵減）淨增加稅額：' + fmtNetTaxA(d.taxData.methodA.netTax),
      'B. 分離課稅（28%）應納稅額：' + fmtMoney(d.taxData.methodB.netTax),
      '較省稅方案：' + (d.taxData.better === 'A' ? 'A. 合併課稅' : 'B. 分離課稅'),
      '─────────────',
      REPORT_DISCLAIMER,
    );
    return lines.join('\n');
  }

  // ============================================================
  // 快速設定價格:設為損益兩平價 / 套用目標報酬
  // ============================================================
  // 兩個按鈕共用:用 solveTargetPrice 找出可掛單、且確實達到目標的價位
  //   做多: 修改賣出價格
  //   做空: 只有一筆回補時修改這一筆的回補價 (多筆回補時按鈕停用,見 updateSnapAvailability)
  function snapToReturn(targetPct, doneMsg) {
    if (direction === 'short' && buyEntries.length > 1) return;
    const trade = currentTrade();
    if (calcTrade(trade).shares <= 0) return toast('請先輸入有效的價格與數量', 'error');
    if (direction === 'short' && !(trade.sellPrice > 0)) return toast('請先輸入放空價格', 'error');
    const price = solveTargetPrice(trade, direction, targetPct);
    if (!(price > 0)) {
      return toast(targetPct === 0 ? '無法計算損益兩平價，請檢查輸入' : '無法達成這個目標報酬，請調整數值', 'error');
    }
    const text = price.toFixed(tickDecimals(getTickSize(price, productType)));
    if (direction === 'short') {
      buyEntries[0].price = parseFloat(text);
      renderBuyList();
    } else {
      $('sellPrice').value = text;
    }
    calculate();
    saveSettings();
    toast(doneMsg);
  }
  function snapToBreakeven() {
    snapToReturn(0, direction === 'short' ? '已將回補價設為損益兩平價' : '已將賣出價格設為損益兩平價');
  }
  function snapToTarget() {
    const targetPct = parseFloat($('targetReturn').value);
    if (!isFinite(targetPct)) return toast('請輸入目標報酬率', 'error');
    snapToReturn(Math.max(-100, Math.min(FIELD_RULES.targetReturn.max, targetPct)),
      '已套用目標報酬 ' + targetPct + '%');
  }

  // ============================================================
  // 重置 / 複製
  // ============================================================
  // 交易試算的狀態寫回預設值 (不動 storage、不重畫)
  function applyTradeDefaults() {
    direction = DEFAULTS.direction;
    unit = DEFAULTS.unit;
    productType = DEFAULTS.productType;
    shortType = DEFAULTS.shortType;
    rangeRowsHalf = RANGE_HALF_DEFAULT;
    buyEntries = cloneDefaultBuyEntries();
    $('sellPrice').value    = DEFAULTS.sellPrice;
    $('discount').value     = DEFAULTS.discount;
    $('minFee').value       = DEFAULTS.minFee;
    $('marginRate').value   = DEFAULTS.marginRate;
    $('borrowRate').value   = DEFAULTS.borrowRate;
    $('borrowDays').value   = DEFAULTS.borrowDays;
    $('targetReturn').value = DEFAULTS.targetReturn;
  }
  function refreshTradeUI() {
    syncToggleGroups();
    updateDirectionUI();
    renderBuyList();
    calculate();
  }

  // 重置只清目前模式 (另一模式的資料不受影響);重置前先留一份快照,提示氣泡可「復原」
  function doReset() {
    flushPendingSaves();
    if (appMode === 'dividend') {
      const before = dividendState();
      try { localStorage.removeItem(DIVIDEND_STORAGE_KEY); } catch (_) {}
      applyDividendDefaults();
      calculateDividend();
      toast('已重置為預設值', null, { label: '復原', run: () => {
        applyDividendDefaults();
        loadDividendSettings(before);
        syncDividendUnitGroup();
        calculateDividend();
        saveDividendSettings();
      } });
      return;
    }
    const before = { state: tradeState(), half: rangeRowsHalf };
    try { localStorage.removeItem(STORAGE_KEY); } catch (_) {}
    try { localStorage.removeItem(RANGE_KEY); } catch (_) {}
    applyTradeDefaults();
    refreshTradeUI();
    toast('已重置為預設值', null, { label: '復原', run: () => {
      applyTradeDefaults();
      loadSettings(before.state);
      rangeRowsHalf = before.half;
      try { localStorage.setItem(RANGE_KEY, String(before.half)); } catch (_) {}
      refreshTradeUI();
      saveSettings();
    } });
  }

  // 清除這台裝置上本工具的所有資料 (兩種模式的輸入、主題、分頁…),然後重新載入成全新狀態
  function clearAllData() {
    clearTimeout(_saveTimer); clearTimeout(_saveDivTimer);
    _saveTimer = _saveDivTimer = 0;
    try {
      Object.keys(localStorage)
        .filter(k => k.startsWith('twStockCalc.'))
        .forEach(k => localStorage.removeItem(k));
    } catch (_) {}
    location.reload();   // 上面已取消待存的計時器,重新載入前不會把畫面上的值又存回去
  }

  // 確認對話框 (重置、清除資料共用);不支援 <dialog> 時 fallback 到 confirm()
  let _confirmAction = null;
  function showConfirm({ title, text, info, warn, danger, okLabel, onOk }) {
    $('confirmDialogTitle').textContent = title;
    $('confirmDialogText').textContent = text;
    $('confirmDialogNoteInfo').textContent = info;
    $('confirmDialogWarn').textContent = warn;
    $('confirmDialogWarn').classList.toggle('is-danger', !!danger);
    $('confirmDialogOk').textContent = okLabel;
    const dlg = $('confirmDialog');
    if (dlg && typeof dlg.showModal === 'function') {
      _confirmAction = onOk;
      dlg.showModal();
    } else if (window.confirm(text + '\n\n' + info + '\n' + warn)) {
      onOk();
    }
  }
  function showResetConfirm() {
    const isDividend = appMode === 'dividend';
    showConfirm({
      title: '確定要重置嗎？',
      // 第二行列出項目:窄螢幕上不會把長句從詞的中間折斷
      text: isDividend
        ? '除權息試算的所有欄位與設定將還原為預設值：\n健保費率、起徵點、綜合所得淨額、股價、股利、持股與買進均價'
        : '交易試算的所有欄位與設定將還原為預設值：\n手續費折扣、證交稅率、交易方向、做空方式、區間顯示範圍',
      info: isDividend ? '交易試算的資料不受影響。' : '除權息試算的資料不受影響。',
      warn: '重置後可在提示中按「復原」。',
      okLabel: '確定重置',
      onOk: doReset,
    });
  }
  function showClearDataConfirm() {
    showConfirm({
      title: '清除此裝置上的資料？',
      text: '將刪除本工具存在這台裝置瀏覽器中的所有資料：\n交易試算與除權息試算的全部輸入、主題與顯示設定',
      info: '資料只存在這台裝置，不影響其他裝置。',
      warn: '此動作無法復原。',
      danger: true,
      okLabel: '清除資料',
      onOk: clearAllData,
    });
  }

  function buildReportText() {
    const d = lastTradeData;
    if (!d) return '（尚未計算）';
    const isShort = d.direction === 'short';
    const unitLabel = d.unit === 'lot' ? '張' : '股';
    const L = SIDE_LABELS[isShort ? 'short' : 'long'];
    const needsBorrow = shortNeedsBorrow(d.direction, d.productType);
    const buyLabel  = isShort ? '回補' : '買進';
    const sellLabel = isShort ? '放空價格' : '賣出價格';   // 值後面已帶「元」,標籤不再加 (元)
    const breakevenLabel = L.breakeven;
    const shortHow = needsBorrow ? (SHORT_TYPE_LABELS[d.shortType] || '融券') : '現股當沖';
    const sharePrice = px => 'NT$ ' + px.toFixed(2);
    const lines = [
      '台股交易計算結果',
      '─────────────',
      '方向：' + (isShort ? '做空（' + shortHow + '）' : '做多'),
      buyLabel + '列表（共 ' + d.buyEntries.length + ' 筆）：',
    ];
    d.buyEntries.forEach((e, i) => {
      const num = ENTRY_NUMERALS[i] || ('(' + (i + 1) + ')');
      lines.push('  ' + num + ' ' + e.price + ' 元 × ' + e.qty + ' ' + unitLabel);
    });
    lines.push(
      sellLabel + '：' + d.sellPriceInput + ' 元',
      '證交稅率：' + (PRODUCT_LABELS[d.productType] || d.productType),
      '手續費折扣：' + formatDiscount(d.discount) + '（' + d.discountInput + '）',
    );
    if (needsBorrow) {
      lines.push(d.shortType === 'sbl'
        ? '借券費率：年化 ' + d.borrowRateInput + '% × ' + d.borrowDaysInput + ' 天'
        : '借券費率：' + d.marginRateInput + '%（賣出時一次收取）');
    }
    lines.push(
      '※ ' + breakevenLabel + '：' + (d.breakeven > 0 ? sharePrice(d.breakeven) : '-'),
      '─────────────',
      L.buyAmount + '：' + fmtMoney(d.buyAmount),
      L.buyFee + '：' + fmtMoney(d.buyFee),
      L.totalCost + '：' + fmtMoney(d.totalCost),
      '每股實際成本：' + (d.shares > 0 ? sharePrice(d.avgCost) : '-'),
      L.sellAmount + '：' + fmtMoney(d.sellAmount),
      L.sellFee + '：' + fmtMoney(d.sellFee),
      '證交稅：' + fmtMoney(d.tax),
    );
    if (needsBorrow) lines.push('借券費：' + fmtMoney(d.borrowFee));
    lines.push(
      L.netSell + '：' + fmtMoney(d.netSell),
      '每股實際淨收入：' + (d.shares > 0 ? sharePrice(d.netPerShare) : '-'),
      '─────────────',
      '損益：' + signed(d.profit, fmtMoney(d.profit)),
      '報酬率：' + fmtPct(d.returnRate),
      '總交易成本：' + fmtMoney(d.totalFees),
      '─────────────',
      REPORT_DISCLAIMER,
    );
    return lines.join('\n');
  }

  // 觸控裝置且支援 Web Share → 「複製結果」改為「分享結果」(可直接分享到 LINE 等);桌面維持複製
  //   分享由系統分享面板處理,本工具本身仍不發任何網路請求
  const CAN_SHARE = typeof navigator.share === 'function' && matchMedia('(pointer: coarse)').matches;
  function setupShareButton() {
    if (!CAN_SHARE) return;
    const btn = $('copyBtn');
    btn.setAttribute('data-share', '');
    btn.title = '分享結果';
    $('copyBtnLabel').textContent = '分享結果';
  }

  // 分享面板開著時再按一次:不重複開啟,也不會因為 InvalidStateError 誤退回「已複製」
  let _sharing = false;
  async function copyResult() {
    const text = appMode === 'dividend' ? buildDividendReportText() : buildReportText();
    if (CAN_SHARE) {
      if (_sharing) return;
      _sharing = true;
      try {
        // 只傳內文:LINE 等 App 會把 title 與 text 接在一起,造成「台股交易計算機」與報告標題重複
        await navigator.share({ text });
        return;
      } catch (e) {
        // 使用者自己關掉分享面板 / 前一個分享還沒結束
        if (e && (e.name === 'AbortError' || e.name === 'InvalidStateError')) return;
        // 其他錯誤 (權限、不支援的內容…) → 退回複製
      } finally {
        _sharing = false;
      }
    }
    try {
      await navigator.clipboard.writeText(text);
      toast('已複製到剪貼簿');
      return;
    } catch (_) { /* fallback to execCommand */ }
    // Fallback: 為 file:// 協議或不支援 Clipboard API 的情況
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    let copied = false;
    try { copied = document.execCommand('copy'); } catch (_) {}
    if (copied) toast('已複製到剪貼簿');
    else toast('無法複製，瀏覽器未允許使用剪貼簿', 'error');
    document.body.removeChild(ta);
  }

  // 提示氣泡;顏色依語意 (見 styles.css 開頭的顏色語意表):
  //   kind 省略 = 一般提示 (藍);'warn' = 需要留意,例如數值被自動調整 (橘);'error' = 錯誤 (紅)
  //   action = { label, run } 時附一顆按鈕 (例如「復原」),停留時間拉長讓人來得及按
  function toast(msg, kind, action) {
    const el = $('toast');
    const btn = $('toastAction');
    $('toastMsg').textContent = msg;
    el.classList.toggle('err', kind === 'error');
    el.classList.toggle('warn', kind === 'warn');
    el.classList.toggle('has-action', !!action);
    btn.hidden = !action;
    btn.onclick = null;
    if (action) {
      btn.textContent = action.label;
      btn.onclick = () => { hideToast(); action.run(); };
    }
    el.classList.add('show');
    clearTimeout(toast._t);
    toast._t = setTimeout(hideToast, action ? 5000 : 1800);
  }
  function hideToast() {
    clearTimeout(toast._t);
    $('toast').classList.remove('show');
    // 按鈕等淡出動畫結束後一併隱藏:提示消失後 Tab 鍵不會停在看不見的「復原」上
    //   (期間若又跳出新提示就不動它)
    $('toastAction').onclick = null;
    setTimeout(() => { if (!$('toast').classList.contains('show')) $('toastAction').hidden = true; }, 300);
  }

  // ============================================================
  // localStorage 持久化(全部輸入欄位都記住)
  // ============================================================
  // 目前交易試算的狀態 (存檔與「復原」快照共用同一份格式)
  function tradeState() {
    const data = { schema: 2, buyEntries: buyEntries.map(e => ({ price: e.price, qty: e.qty })),
                   direction, unit, productType, shortType };
    PERSIST_DOM_KEYS.forEach(k => { if ($(k)) data[k] = $(k).value; });
    return data;
  }
  function saveSettings() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(tradeState())); } catch (_) {}
  }
  // data 省略時讀 localStorage;每個值都經過與輸入時相同的檢查,不合法的略過 (保留預設值)
  function loadSettings(data = readStored(STORAGE_KEY)) {
    try {
      if (!data) return;
      if (data.direction === 'long' || data.direction === 'short') direction = data.direction;
      if (data.unit === 'lot' || data.unit === 'share') unit = data.unit;
      // hasOwn:避免 "constructor" 之類物件內建屬性名稱被當成合法的商品類別
      //   (不用 Object.hasOwn:iOS 15.4 以前沒有,會讓後面的欄位全部讀不回來)
      if (typeof data.productType === 'string' && Object.prototype.hasOwnProperty.call(TAX_RATES, data.productType)) productType = data.productType;
      if (data.shortType === 'margin' || data.shortType === 'sbl') shortType = data.shortType;
      // v1.5.0 以前沒有做空方式,borrowRate 是「年化 0.08%」的舊預設 (其實是融券費率):
      // 舊資料不帶回這個值,借券 (SBL) 年化費率改用新預設 1%
      if (data.shortType === undefined && String(data.borrowRate) === '0.08') delete data.borrowRate;
      PERSIST_DOM_KEYS.forEach(k => {
        const v = cleanStoredNum(data[k], FIELD_RULES[k]);
        if (v !== null && $(k)) $(k).value = v;
      });
      // buyEntries 新 schema (含舊 buyPrice + quantity 自動 migrate)
      if (Array.isArray(data.buyEntries) && data.buyEntries.length > 0) {
        const cleaned = data.buyEntries
          .slice(0, MAX_BUY_ENTRIES)
          .map(e => ({
            price: Math.min(FIELD_RULES['buy-entry-price'].max, Math.max(0, parseFloat(e && e.price) || 0)),
            qty:   Math.min(FIELD_RULES['buy-entry-qty'].max, Math.max(1, Math.round(parseFloat(e && e.qty) || 1))),
          }))
          .filter(e => e.price > 0);
        if (cleaned.length > 0) buyEntries = cleaned;
      } else if (data.buyPrice !== undefined && data.quantity !== undefined) {
        // 舊 schema migrate → 單筆 entry
        buyEntries = [{
          price: Math.max(0, parseFloat(data.buyPrice) || DEFAULTS.buyEntries[0].price),
          qty:   Math.max(1, Math.round(parseFloat(data.quantity) || 1)),
        }];
      }
    } catch (_) {}
  }

  // ============================================================
  // 節流:calculate 用 rAF 合併同一 frame 內多次呼叫;localStorage 寫入用 300ms timer。
  // pagehide / visibilitychange 強制 flush,避免關分頁時丟最後輸入。
  // ============================================================
  let _calcRaf = 0, _calcDivRaf = 0, _saveTimer = 0, _saveDivTimer = 0;
  function scheduleCalculate() {
    if (_calcRaf) return;
    _calcRaf = requestAnimationFrame(() => { _calcRaf = 0; calculate(); });
  }
  function scheduleCalculateDividend() {
    if (_calcDivRaf) return;
    _calcDivRaf = requestAnimationFrame(() => { _calcDivRaf = 0; calculateDividend(); });
  }
  function scheduleSave() {
    clearTimeout(_saveTimer);
    _saveTimer = setTimeout(() => { _saveTimer = 0; saveSettings(); }, 300);
  }
  function scheduleSaveDividend() {
    clearTimeout(_saveDivTimer);
    _saveDivTimer = setTimeout(() => { _saveDivTimer = 0; saveDividendSettings(); }, 300);
  }
  function flushPendingSaves() {
    if (_saveTimer)    { clearTimeout(_saveTimer);    _saveTimer = 0;    saveSettings(); }
    if (_saveDivTimer) { clearTimeout(_saveDivTimer); _saveDivTimer = 0; saveDividendSettings(); }
  }
  window.addEventListener('pagehide', flushPendingSaves);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flushPendingSaves();
  });

  // ============================================================
  // 數字欄位 (所有 input[data-num]) — 共用一套行為
  //   - type="text" + inputmode:手機顯示數字鍵盤;避開 type="number" 無法全選、滾輪誤改、
  //     貼上「600,000」變成空值等問題
  //   - 打字 / 貼上只留數字與一個小數點 (整數欄位沒有小數點;只有目標報酬可在開頭輸入負號),
  //     全形數字自動轉半形、千分位逗號自動去掉
  //   - 點進欄位自動全選,直接打字就取代原值;已在編輯中再點一下則照常放置游標
  //   - 離開欄位時,超出 FIELD_RULES 範圍的值改回範圍內並提示 (不會默默改掉)
  //   - Enter:目標報酬直接套用,其他欄位收起鍵盤
  // ============================================================
  const isNumField = el => el instanceof HTMLInputElement && el.hasAttribute('data-num');

  // 整數欄位也保留小數點:直接刪掉會讓「1.5」變「15」、貼上「1,000.00」變「100000」(數字悄悄放大);
  // 改為留著讓驗證顯示錯誤 (不列入計算),離開欄位時再由 clampField 取整數並提示
  function cleanNum(raw, rule) {
    // 全形數字、小數點、負號 → 半形 (中文輸入法有時會打出全形)
    let s = String(raw).replace(/[０-９．－]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xFEE0));
    const neg = !!(rule && rule.neg) && /^\s*-/.test(s);
    s = s.replace(/[^0-9.]/g, '');
    const dot = s.indexOf('.');
    if (dot !== -1) s = s.slice(0, dot + 1) + s.slice(dot + 1).replace(/\./g, '');
    return (neg ? '-' : '') + s;
  }

  // capture:先於各欄位自己的 input 監聽器執行,後面讀到的一定是乾淨的值
  let _freshFocus = null;
  document.addEventListener('input', e => {
    const el = e.target;
    if (!isNumField(el)) return;
    _freshFocus = null;
    const rule = ruleOf(el);
    const cleaned = cleanNum(el.value, rule);
    if (cleaned === el.value) return;
    const caret = cleanNum(el.value.slice(0, el.selectionStart ?? el.value.length), rule).length;
    el.value = cleaned;
    try { el.setSelectionRange(caret, caret); } catch (_) {}
  }, true);

  // 點進欄位全選:focusin 先選一次;滑鼠放開與 click 會把選取改成游標,所以第一次點擊再選一次
  const selectAll = el => {
    el.select();
    setTimeout(() => { if (document.activeElement === el && el === _freshFocus) el.select(); }, 0);
  };
  document.addEventListener('focusin', e => {
    if (!isNumField(e.target)) return;
    _freshFocus = e.target;
    selectAll(e.target);
  });
  document.addEventListener('focusout', e => { if (e.target === _freshFocus) _freshFocus = null; });
  document.addEventListener('mouseup', e => { if (e.target === _freshFocus) e.preventDefault(); });
  document.addEventListener('click', e => {
    if (e.target !== _freshFocus) return;
    selectAll(e.target);
    _freshFocus = null;
  });

  // 離開欄位:範圍校正 (capture,先於各欄位的 change 監聽器,計算讀到的是校正後的值)
  function clampField(el) {
    const rule = ruleOf(el);
    const raw = el.value.trim();
    if (!rule || raw === '' || raw === '-') {
      if (raw === '-') el.value = '';
      return;
    }
    let v = parseFloat(raw);
    if (Number.isNaN(v)) return;
    if (!isFinite(v)) v = rule.max + 1;   // 貼上超長數字 (Infinity) → 走下面「超過上限」的校正
    // 整數欄位:「1000.00」這種整數寫法直接整理成 1000;真的有小數 (1.5 張) 取整數並提示
    if (rule.int && !Number.isInteger(v)) {
      v = Math.floor(v);
      el.value = String(v);
      toast('只能輸入整數，已調整為 ' + v.toLocaleString('en-US'), 'warn');
    } else if (rule.int && raw !== String(v)) {
      el.value = String(v);
    }
    // 折數輸入習慣:打「6」代表 6 折 → 0.6
    if (el.id === 'discount' && v > 1 && v <= 10) {
      const d = parseFloat((v / 10).toFixed(4));
      el.value = String(d);
      syncDiscountGroup();
      toast('已換算為 ' + d + '（' + formatDiscount(d) + '）');
      return;
    }
    const lo = rule.min, hi = rule.max;
    if (v < lo || v > hi) {
      v = v < lo ? lo : hi;
      el.value = String(v);
      if (el.id === 'discount') syncDiscountGroup();
      toast((v === lo ? '最小' : '最大') + '可輸入 ' + v.toLocaleString('en-US') + '，已自動調整', 'warn');
    }
  }
  document.addEventListener('change', e => { if (isNumField(e.target)) clampField(e.target); }, true);

  // Enter:目標報酬 = 套用;其他欄位 = 完成輸入 (收起手機鍵盤)
  document.addEventListener('keydown', e => {
    if (e.key !== 'Enter' || !isNumField(e.target) || e.isComposing) return;
    e.preventDefault();
    const el = e.target;
    el.blur();   // 觸發 change → 範圍校正
    if (el.id === 'targetReturn' && !$('snapTarget').disabled) snapToTarget();
  });

  // 價格欄位用升降單位步進 (從不合法價位會先對齊到最近的合法價位,100 元往下是 99.9);
  // 其他欄位用 step 屬性;都會夾在 FIELD_RULES 範圍內。按鈕、滾輪共用
  function stepInput(el, dir) {
    if (el.disabled || el.readOnly) return;
    const rule = ruleOf(el) || { min: 0, max: Infinity };
    const cur = parseFloat(el.value) || 0;
    let next;
    if (el.id === 'sellPrice' || el.classList.contains('buy-entry-price')) {
      next = dir > 0 ? tickUp(cur, productType) : tickDown(cur, productType);
      if (!(next > 0)) return;
    } else {
      const stepAttr = el.getAttribute('step') || '1';
      const decimals = (stepAttr.split('.')[1] || '').length;
      next = parseFloat((cur + dir * (parseFloat(stepAttr) || 1)).toFixed(decimals));
    }
    next = Math.min(rule.max, Math.max(rule.min, next));
    el.value = String(next);
    el.dispatchEvent(new Event('input',  { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  }

  // ============================================================
  // 事件綁定
  // ============================================================
  ['sellPrice', 'discount', 'minFee', 'marginRate', 'borrowRate', 'borrowDays'].forEach(id => {
    $(id).addEventListener('input',  () => { scheduleCalculate(); scheduleSave(); });
    $(id).addEventListener('change', () => { scheduleCalculate(); scheduleSave(); });
  });
  ['input', 'change'].forEach(type =>
    $('targetReturn').addEventListener(type, () => { scheduleSave(); validateInputs(); }));
  // ± 切換目標報酬正負號 (iOS 小數鍵盤無負號可打)
  $('targetReturnSign').addEventListener('click', () => {
    const el = $('targetReturn');
    const v = parseFloat(el.value);
    if (!isFinite(v) || v === 0) return;
    el.value = String(-v);
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  });

  // 買進列表 event delegation (input 改值 + 刪除按鈕)
  //   數量不是 1 以上的整數時不列入計算 (與價格 ≤ 0 相同),並由驗證顯示錯誤
  function onBuyEntryInput(e) {
    const el = e.target;
    const entry = el.closest('.buy-entry');
    if (!entry) return;
    const idx = parseInt(entry.dataset.index, 10);
    if (!buyEntries[idx]) return;
    if (el.classList.contains('buy-entry-price')) {
      buyEntries[idx].price = Math.min(FIELD_RULES['buy-entry-price'].max, parseFloat(el.value) || 0);
      // 即時更新該筆的 step 與 tick 提示 (不重畫整列避免 focus 跑掉)
      const tick = getTickSize(buyEntries[idx].price, productType);
      el.setAttribute('step', tick);
      const tickEl = entry.querySelector('.buy-entry-tick');
      if (tickEl) {
        tickEl.textContent = '升降單位 NT$ ' + tick.toFixed(2);
        tickEl.classList.toggle('invalid', !(buyEntries[idx].price > 0));
      }
    } else if (el.classList.contains('buy-entry-qty')) {
      const q = parseFloat(el.value);
      buyEntries[idx].qty = Number.isInteger(q) && q >= 1 ? Math.min(FIELD_RULES['buy-entry-qty'].max, q) : 0;
    }
    scheduleCalculate();
    scheduleSave();
  }
  $('buyList').addEventListener('input', onBuyEntryInput);
  $('buyList').addEventListener('change', onBuyEntryInput);
  $('buyList').addEventListener('click', e => {
    const removeBtn = e.target.closest('.buy-entry-remove');
    // 連點兩下:第一下刪掉後,下一筆的 × 會移到游標下方,第二下不能接著刪
    if (!removeBtn || removeBtn.disabled || e.detail > 1) return;
    const entry = removeBtn.closest('.buy-entry');
    const idx = parseInt(entry.dataset.index, 10);
    removeBuyEntry(idx);
  });
  $('addBuyEntry').addEventListener('click', addBuyEntry);

  $('directionGroup').addEventListener('click', e => {
    if (e.target.tagName !== 'BUTTON') return;
    direction = e.target.dataset.dir;
    syncToggleGroups();
    updateDirectionUI();
    calculate();
    saveSettings();
  });

  // 張 / 股切換:只改數量的單位,數字本身不換算 (5 張切成股就是 5 股)
  $('unitGroup').addEventListener('click', e => {
    if (e.target.tagName !== 'BUTTON') return;
    unit = e.target.dataset.unit;
    syncToggleGroups();
    renderBuyList();   // 單位變更要重新 render entry 上的單位文字
    calculate();
    saveSettings();
  });

  // 做空方式切換 (融券 / 借券 SBL)
  $('shortTypeGroup').addEventListener('click', e => {
    if (e.target.tagName !== 'BUTTON') return;
    shortType = e.target.dataset.shortType;
    syncToggleGroups();
    updateDirectionUI();
    calculate();
    saveSettings();
  });

  $('productTypeGroup').addEventListener('click', e => {
    if (e.target.tagName !== 'BUTTON') return;
    productType = e.target.dataset.product;
    syncToggleGroups();
    updateDirectionUI();   // 現股當沖做空不需借券,借券欄位要跟著顯示 / 隱藏
    renderBuyList();   // 證交稅率 (商品) 變更會改變 tick,要重新 render entry 的 step
    calculate();
    saveSettings();
  });

  $('discountGroup').addEventListener('click', e => {
    if (e.target.tagName !== 'BUTTON') return;
    $('discount').value = e.target.dataset.discount;
    syncDiscountGroup();
    calculate();
    saveSettings();
  });
  // 打字時只同步折扣按鈕;「6 → 0.6」換算與範圍校正在離開欄位時由 clampField 處理 (會提示)
  $('discount').addEventListener('input', syncDiscountGroup);

  $('snapBreakeven').addEventListener('click', snapToBreakeven);
  $('snapTarget').addEventListener('click', snapToTarget);
  $('resetBtn').addEventListener('click', showResetConfirm);
  $('copyBtn').addEventListener('click', copyResult);

  $('clearDataBtn').addEventListener('click', showClearDataConfirm);

  // 確認 dialog 按鈕 (重置、清除資料共用;要執行的動作由 showConfirm 帶入)
  const confirmDlg = $('confirmDialog');
  if (confirmDlg) {
    $('confirmDialogCancel').addEventListener('click', () => confirmDlg.close());
    $('confirmDialogOk').addEventListener('click', () => {
      const action = _confirmAction;
      confirmDlg.close();
      if (action) action();
    });
    confirmDlg.addEventListener('close', () => { _confirmAction = null; });
    // 點 backdrop 關閉
    confirmDlg.addEventListener('click', e => {
      if (e.target === confirmDlg) confirmDlg.close();
    });
  }

  // 齒輪 popover 開合
  //   手機 / 觸控裝置:畫面正中央 + 遮罩,行為同對話框 (aria-modal、Tab 鍵只在面板內循環)
  //   桌面:跟在齒輪旁,非 modal,點外側或 Esc 關閉
  //   開啟時焦點移到面板 (不直接點進輸入框,避免手機一開就跳出鍵盤);
  //   以 Esc、×、遮罩關閉時焦點回到齒輪
  const popoverModalMql = matchMedia('(max-width: 760px), (pointer: coarse)');
  function syncPopoverBackdrop() {
    const backdrop = $('popoverBackdrop');
    if (backdrop) backdrop.hidden = !document.querySelector('.popover:not([hidden])');
  }
  function closeAllPopovers(returnFocus) {
    const openBtn = document.querySelector('.gear-btn[aria-expanded="true"]');
    // 焦點還在面板內的輸入框就先移除:iOS 點遮罩等非互動區域不會自動失焦,
    // 否則鍵盤留著、底部結果列 (hidden-by-focus) 也不會回來
    const active = document.activeElement;
    const focusWasInside = !!(active && active.closest && active.closest('.popover'));
    if (focusWasInside) active.blur();
    document.querySelectorAll('.popover').forEach(p => { p.hidden = true; });
    document.querySelectorAll('.gear-btn[aria-expanded="true"]').forEach(b => {
      b.setAttribute('aria-expanded', 'false');
    });
    syncPopoverBackdrop();
    if (openBtn && (returnFocus === true || focusWasInside && returnFocus !== false)) {
      openBtn.focus({ preventScroll: true });
    }
  }
  function togglePopover(btn) {
    const popId = btn.getAttribute('aria-controls');
    const pop = $(popId);
    if (!pop) return;
    const isOpen = !pop.hidden;
    closeAllPopovers(false);
    if (!isOpen) {
      pop.hidden = false;
      btn.setAttribute('aria-expanded', 'true');
      if (popoverModalMql.matches) pop.setAttribute('aria-modal', 'true');
      else pop.removeAttribute('aria-modal');
      pop.focus({ preventScroll: true });
    }
    syncPopoverBackdrop();
  }
  document.querySelectorAll('.gear-btn').forEach(btn => {
    btn.addEventListener('click', e => {
      e.stopPropagation();
      togglePopover(btn);
    });
  });
  document.querySelectorAll('[data-close-popover]').forEach(btn => {
    btn.addEventListener('click', e => {
      e.stopPropagation();
      closeAllPopovers(true);
    });
  });
  // 點 popover 外側關閉 (不影響齒輪自身的 toggle);焦點交給被點的東西,不搶回齒輪
  //   pointerdown 同時涵蓋滑鼠與觸控,觸控不必等相容 mousedown
  //   遮罩改在 click 才關:整個點擊被遮罩吃掉,不會穿透點到下方按鈕
  document.addEventListener('pointerdown', e => {
    if (e.target.closest('.popover')) return;
    if (e.target.closest('.gear-btn')) return;
    if (e.target.closest('.popover-backdrop')) return;
    if (!document.querySelector('.popover:not([hidden])')) return;
    closeAllPopovers(false);
  });
  $('popoverBackdrop').addEventListener('click', () => closeAllPopovers(true));
  // ESC 關閉 popover (dialog 自己會處理自己的 ESC);modal 模式下 Tab 只在面板內循環
  document.addEventListener('keydown', e => {
    const pop = document.querySelector('.popover:not([hidden])');
    if (!pop) return;
    if (e.key === 'Escape') { closeAllPopovers(true); return; }
    if (e.key !== 'Tab' || !popoverModalMql.matches) return;
    const items = [...pop.querySelectorAll('button, input, [tabindex]:not([tabindex="-1"])')]
      .filter(el => !el.disabled && el.offsetParent !== null);
    if (!items.length) return;
    const first = items[0], last = items[items.length - 1];
    if (e.shiftKey && (document.activeElement === first || document.activeElement === pop)) {
      e.preventDefault(); last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault(); first.focus();
    }
  });

  // 結果分頁:左右方向鍵 / Home / End 切換 (WAI-ARIA tabs)
  $('tabNav').addEventListener('keydown', e => {
    const tabs = [...$('tabNav').querySelectorAll('[role="tab"]')];
    const i = tabs.indexOf(document.activeElement);
    if (i < 0) return;
    const keys = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: tabs.length - 1 };
    if (!(e.key in keys)) return;
    e.preventDefault();
    const next = tabs[(keys[e.key] + tabs.length) % tabs.length];
    switchTab(next.dataset.tab);
    next.focus();
  });

  // 系統「減少動態效果」開啟時,捲動也不要平滑動畫
  const reducedMotionMql = matchMedia('(prefers-reduced-motion: reduce)');
  const scrollBehavior = () => (reducedMotionMql.matches ? 'auto' : 'smooth');

  // 行動底部結果列 — 對應的「重點列」:底部列顯示的就是這一列的數字
  //   交易/詳細 → 損益列;交易/區間 → 目前價格的損益列;除權息 → 實領現金列
  function mobileBarTargetId() {
    if (appMode === 'dividend') return 'dividendNetRow';
    return activeTab === 'range' ? 'rangeCenterProfitRow' : 'profitRow';
  }

  // 點擊 → 把重點列捲到畫面中央 (原本捲到結果卡頂端,先看到的是買進金額)
  const mobileBarTap = $('mobileBarTap');
  if (mobileBarTap) {
    mobileBarTap.addEventListener('click', () => {
      const row = $(mobileBarTargetId());
      if (row) row.scrollIntoView({ behavior: scrollBehavior(), block: 'center' });
    });
  }

  // 重點列出現在畫面上時自動隱藏底部列 (資訊重複)
  //   原本觀察整張結果卡 ≥50%:區間 ±20 時卡片比兩個螢幕還高,永遠達不到 → 底部列不會隱藏
  //   三個重點列都觀察;隱藏 (display:none) 的列不會相交,所以只有目前模式 / 分頁的那一列有效
  const _visibleBarTargets = new Set();
  function refreshMobileBarVisibility() {
    const bar = $('mobileResultBar');
    if (!bar) return;
    const hide = _visibleBarTargets.has(mobileBarTargetId());
    bar.classList.toggle('hidden-by-scroll', hide);
    bar.inert = hide;   // 看不到時也不能用 Tab 停在上面、螢幕閱讀器也不念
  }
  function setupMobileBarAutoHide() {
    if (!('IntersectionObserver' in window)) return;
    const observer = new IntersectionObserver(entries => {
      entries.forEach(entry => {
        if (entry.isIntersecting && entry.intersectionRatio >= 0.6) _visibleBarTargets.add(entry.target.id);
        else _visibleBarTargets.delete(entry.target.id);
      });
      refreshMobileBarVisibility();
    }, {
      threshold: [0, 0.6, 1],
      rootMargin: '0px 0px -84px 0px',   // 扣掉底部列本身的高度:被底部列蓋住不算「看得到」
    });
    ['profitRow', 'rangeCenterProfitRow', 'dividendNetRow'].forEach(id => {
      if ($(id)) observer.observe($(id));
    });
  }
  setupMobileBarAutoHide();

  // 輸入中 (鍵盤彈出) 隱藏底部列,避免壓在鍵盤上方吃掉可視空間、蓋住正在輸入的欄位
  //   focusout → 下一個 focusin 之間會短暫沒有焦點,延後一拍再判斷,避免閃爍
  const isTextEntry = el => !!el && el.matches && el.matches('input, select, textarea');
  const mobileBar = $('mobileResultBar');
  if (mobileBar) {
    document.addEventListener('focusin', e => {
      if (isTextEntry(e.target)) mobileBar.classList.add('hidden-by-focus');
    });
    document.addEventListener('focusout', () => {
      setTimeout(() => {
        if (!isTextEntry(document.activeElement)) mobileBar.classList.remove('hidden-by-focus');
      }, 0);
    });
  }

  $('themeBtn').addEventListener('click', cycleTheme);

  // Tab 切換
  $('tabNav').addEventListener('click', e => {
    if (e.target.tagName !== 'BUTTON') return;
    switchTab(e.target.dataset.tab);
  });

  // 模式切換 (頂層 segmented control)
  $('modeGroup').addEventListener('click', e => {
    if (e.target.tagName !== 'BUTTON') return;
    applyMode(e.target.dataset.mode);
  });

  // 除權息輸入欄位
  ['prePrice', 'cashDividend', 'stockDividend', 'dividendShares', 'dividendBuyCost',
   'healthRate', 'healthThreshold', 'otherIncome'].forEach(id => {
    const el = $(id);
    if (!el) return;
    el.addEventListener('input',  () => { scheduleCalculateDividend(); scheduleSaveDividend(); });
    el.addEventListener('change', () => { scheduleCalculateDividend(); scheduleSaveDividend(); });
  });

  // 除權息持股單位切換 (button click,低頻,直接呼叫);與交易試算相同,只改單位、數字不換算
  $('dividendUnitGroup').addEventListener('click', e => {
    if (e.target.tagName !== 'BUTTON') return;
    dividendUnit = e.target.dataset.dividendUnit;
    syncDividendUnitGroup();
    calculateDividend();
    saveDividendSettings();
  });

  // 區間試算範圍切換
  $('rangeGroup').addEventListener('click', e => {
    if (e.target.tagName !== 'BUTTON') return;
    const h = parseInt(e.target.dataset.half, 10);
    if (!RANGE_HALF_OPTIONS.includes(h)) return;
    rangeRowsHalf = h;
    syncToggleGroups();
    try { localStorage.setItem(RANGE_KEY, String(h)); } catch (_) {}
    renderRangeTable();
    // 選完範圍就關閉設定面板 (面板裡只有這一個選項);焦點在面板內時還給齒輪,不會遺失
    closeAllPopovers();
  });

  // ============================================================
  // 滾輪調整數字欄位 (只在欄位取得焦點時接管,不影響一般捲動)
  // ------------------------------------------------------------
  //   - 步進規則與 ± 按鈕相同 (stepInput):價格依升降單位、其他依 step,並夾在 FIELD_RULES 範圍內
  //   - 累積捲動量,每 100px 才跳一格:滑鼠滾輪一格 ≈ 一步;
  //     觸控板的細碎捲動不會一下跳好幾十檔
  //   - passive: false 才能 preventDefault
  // ============================================================
  const WHEEL_STEP_PX = 100;
  function attachWheelToNumberInputs() {
    document.querySelectorAll('input[data-num]').forEach(el => {
      if (el.dataset.wheelAttached) return;   // 對動態加入的買進列 input 仍可重複呼叫
      el.dataset.wheelAttached = '1';
      let acc = 0;
      el.addEventListener('wheel', (e) => {
        if (document.activeElement !== el || el.disabled || el.readOnly) return;
        e.preventDefault();
        acc += e.deltaMode === 1 ? e.deltaY * 34 : e.deltaY;   // deltaMode 1 = 以「行」為單位 (Firefox)
        while (Math.abs(acc) >= WHEEL_STEP_PX) {
          stepInput(el, acc < 0 ? 1 : -1);
          acc -= Math.sign(acc) * WHEEL_STEP_PX;
        }
      }, { passive: false });
      el.addEventListener('blur', () => { acc = 0; });
    });
  }

  // 步進按鈕:單擊 ±1 步,長按 350ms 後 100ms/次連續 (每一步走 stepInput,與滾輪相同)
  //   觸控:手指放開才算單擊,移動超過容許距離或瀏覽器接手捲動 (pointercancel) 就取消
  //         → 手指剛好按在按鈕上開始滑動捲頁,不會誤改價格 / 數量
  //   滑鼠:按下即生效 (維持桌面手感)
  function attachSteppers() {
    const HOLD_DELAY = 350;
    const REPEAT_MS = 100;
    const MOVE_TOLERANCE = 10;   // px
    document.querySelectorAll('.number-stepper').forEach(wrap => {
      if (wrap.dataset.steppersAttached) return;   // 對動態加入的買進列也可重複呼叫
      wrap.dataset.steppersAttached = '1';
      const input = wrap.querySelector('input[data-num]');
      if (!input) return;
      wrap.querySelectorAll('.stepper-btn').forEach(btn => {
        const dir = btn.dataset.step === 'inc' ? 1 : -1;
        let holdTimer = null, repeatTimer = null;
        let pressed = false, stepped = false, isMouse = false, startX = 0, startY = 0;
        const doStep = () => stepInput(input, dir);
        const stop = () => {
          clearTimeout(holdTimer);
          clearInterval(repeatTimer);
          holdTimer = repeatTimer = null;
          pressed = false;
          btn.classList.remove('holding');
        };
        btn.addEventListener('pointerdown', e => {
          if (e.button !== 0) return;   // 只處理主要按鍵 / 單指
          e.preventDefault();  // 避免觸控時連動 focus 行為
          pressed = true;
          isMouse = e.pointerType === 'mouse';
          startX = e.clientX;
          startY = e.clientY;
          stepped = false;
          btn.classList.add('holding');
          if (isMouse) { doStep(); stepped = true; }
          holdTimer = setTimeout(() => {
            if (!stepped) doStep();   // 觸控長按的第一步;滑鼠已在按下時走過
            stepped = true;
            repeatTimer = setInterval(doStep, REPEAT_MS);
          }, HOLD_DELAY);
        });
        btn.addEventListener('pointermove', e => {
          if (!pressed || isMouse) return;
          if (Math.hypot(e.clientX - startX, e.clientY - startY) > MOVE_TOLERANCE) stop();
        });
        btn.addEventListener('pointerup', () => {
          if (pressed && !stepped) doStep();   // 觸控短按:放開才算一次
          stop();
        });
        // 離開、被瀏覽器接手捲動 (pointercancel)、失焦都取消,不補步進
        ['pointerleave', 'pointercancel', 'blur'].forEach(ev =>
          btn.addEventListener(ev, stop)
        );
        // 鍵盤可訪問:Enter / Space 觸發單擊 (long-press 對鍵盤不適用)
        btn.addEventListener('keydown', e => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            doStep();
          }
        });
      });
    });
  }

  // 為 tests.html 暴露純函數 (iframe 透過 window.__calc 存取)
  window.__calc = {
    fmtNum, fmtMoney, round2, getTickSize, formatDiscount,
    calcFee, calcSide, calcBreakeven, calcTargetPrice, snapPriceToTick,
    calcScenarioProfit, calcMultiBuy, calcBorrowEffRate, calcShortBorrowRate,
    // 畫面實際使用的交易計算 (詳細試算、區間試算、損益兩平 / 目標價)
    calcTrade, tradeAtPrice, solveTargetPrice, buildRangeRows, tickUp, tickDown,
    // 輸入與存檔的清理規則
    cleanNum, cleanStoredNum, FIELD_RULES,
    // 除權息純函數
    calcExDividendPrice, calcCashDividendIncome, calcStockDividendShares,
    calcFillDividendGain, calcDividendYield, calcCostReduction,
    calcProgressiveTax, calcDividendTax, dividendFlags,
    TAX_RATES, FEE_RATE,
    TAX_BRACKETS, DIVIDEND_CREDIT_RATE, DIVIDEND_CREDIT_CAP, DIVIDEND_SEPARATE_RATE,
    HEALTH_INS_CAP, RULES, isDaytradeHalfTaxExpired,
  };

  // ============================================================
  // 啟動
  // ============================================================
  loadSettings();
  renderRuleNotes();   // 先寫入法規說明與預設值,再由使用者存檔覆蓋
  loadDividendSettings();
  applyTheme(themeMode);  // 同步 meta theme-color + 按鈕狀態 (CSS 已由 theme-init.js 套用)
  syncAppleTouchIcon();
  setupShareButton();
  // 還原上次的分頁
  try {
    const savedTab = localStorage.getItem(TAB_KEY);
    if (savedTab === 'detail' || savedTab === 'range') activeTab = savedTab;
  } catch (_) {}
  // 還原區間範圍
  try {
    const savedHalf = parseInt(localStorage.getItem(RANGE_KEY), 10);
    if (RANGE_HALF_OPTIONS.includes(savedHalf)) rangeRowsHalf = savedHalf;
  } catch (_) {}
  // 還原模式
  try {
    const savedMode = localStorage.getItem(APP_MODE_KEY);
    if (savedMode === 'trade' || savedMode === 'dividend') appMode = savedMode;
  } catch (_) {}
  syncToggleGroups();
  updateDirectionUI();
  syncDividendUnitGroup();
  renderBuyList();   // 初始畫出買進列表 (同時掛上所有數字欄位的滾輪與步進按鈕)
  switchTab(activeTab, true);   // 只切分頁;計算在下面的 applyMode 做一次
  saveSettings();   // 確保啟動時舊 schema 立即升到新 schema (含 buyEntries)
  applyMode(appMode);   // 套用初始模式並計算 (layout / footer / 底部結果列也一起對齊)
  _announceReady = true;   // 之後的變動才播報 (啟動時不念)
  // 第一次畫面完成後才開啟轉場:載入時報酬率條不會從 0 慢慢長出來
  requestAnimationFrame(() => requestAnimationFrame(() =>
    document.documentElement.classList.add('motion-ready')));

  // Footer 版本標示
  const versionTag = $('appVersionTag');
  if (versionTag) versionTag.textContent = 'v' + APP_VERSION;

  // PWA — 註冊 Service Worker
  //   - 帶 ?v=APP_VERSION:版本變動會被視為新 SW → 自動清舊 cache + 立即接管
  //   - 跳過 file:// 協議 (SW 在 file:// 不工作,避免無謂 console error)
  //   - 失敗無聲,不影響網頁本身功能
  //   - 新版接管時,只有「這個頁面跑的還是舊版程式」才提示重新整理
  //     (例如網路慢、頁面先由舊快取顯示,或其他分頁還開著舊版);
  //     一般線上更新時頁面本身已經是新版,不必提示。第一次安裝 (原本沒有 SW 控制) 也不提示
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    const hadController = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      const ctrl = navigator.serviceWorker.controller;
      if (!hadController || !ctrl) return;
      const swVersion = new URL(ctrl.scriptURL).searchParams.get('v');
      if (swVersion === APP_VERSION) return;
      toast('已下載新版本，重新整理即可使用', null, { label: '重新整理', run: () => location.reload() });
    });
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js?v=' + APP_VERSION).catch(() => {});
    });
    // 離線功能準備完成 → 頁尾顯示「可離線使用」
    navigator.serviceWorker.ready.then(() => { $('offlineTag').hidden = false; }).catch(() => {});
  }
