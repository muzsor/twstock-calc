// 早於 CSS 套用主題與模式,避免初次載入閃光 (FOUC) 與 layout 切換閃爍
// 在 <head> 以一般 <script src> 同步載入 (不可加 defer / async),才能在畫面第一次繪製前生效
// 獨立成檔案而不寫在 HTML 裡:CSP 不必開放 'unsafe-inline',注入的程式碼無法執行
(function () {
  var root = document.documentElement;
  try {
    var mode = localStorage.getItem('twStockCalc.theme') || 'auto';
    if (mode !== 'auto' && mode !== 'light' && mode !== 'dark') mode = 'auto';
    var effective = mode === 'auto'
      ? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')
      : mode;
    root.setAttribute('data-theme', effective);
    root.setAttribute('data-theme-mode', mode);
  } catch (_) {
    root.setAttribute('data-theme', 'dark');
    root.setAttribute('data-theme-mode', 'auto');
  }
  try {
    var appMode = localStorage.getItem('twStockCalc.appMode') || 'trade';
    if (appMode !== 'trade' && appMode !== 'dividend') appMode = 'trade';
    root.setAttribute('data-app-mode', appMode);
  } catch (_) {
    root.setAttribute('data-app-mode', 'trade');
  }
  // 防止被其他網站用 iframe 嵌入 (點擊劫持):GitHub Pages 無法送 X-Frame-Options / frame-ancestors 標頭,
  // 只能在頁面端處理。同網域嵌入 (tests.html) 不受影響
  if (window.top !== window.self) {
    var crossOrigin = false;
    try { crossOrigin = window.top.location.origin !== window.location.origin; } catch (_) { crossOrigin = true; }
    if (crossOrigin) root.hidden = true;
  }
})();
