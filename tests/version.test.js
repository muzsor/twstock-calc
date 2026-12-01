// 版本號一致性檢查 — 發版前執行: node tests/version.test.js
//
// 版本號手動寫在三處,任一處漏改都會出問題:
//   - app.js 的 APP_VERSION:決定 Service Worker 快取名稱與預快取的 ?v= 網址
//   - index.html 載入 theme-init.js / styles.css / app.js 的 ?v=:
//       與 APP_VERSION 不同時,SW 預快取的網址頁面根本不會請求,升級後第一次離線開啟會缺檔
//   - README 的版本徽章與 CHANGELOG 最新版本:給人看的,一併確認
const fs = require('fs');
const path = require('path');
const assert = require('assert');

const root = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(root, f), 'utf8');

const appVersion = (read('app.js').match(/const APP_VERSION = '([^']+)'/) || [])[1];
assert(appVersion, 'app.js 找不到 APP_VERSION');

const html = read('index.html');
const results = [];
const check = (name, ok, detail) => results.push({ name, ok, detail });

for (const file of ['theme-init.js', 'styles.css', 'app.js']) {
  const m = html.match(new RegExp(file.replace('.', '\\.') + '\\?v=([^"\']+)'));
  check(`index.html 的 ${file}?v= 與 APP_VERSION 一致`, !!m && m[1] === appVersion, m ? m[1] : '找不到');
}
const badge = (read('README.md').match(/badge\/version-([\d.]+)-/) || [])[1];
check('README 版本徽章與 APP_VERSION 一致', badge === appVersion, badge || '找不到');
const latest = (read('CHANGELOG.md').match(/^## \[(\d+\.\d+\.\d+)\]/m) || [])[1];
check('CHANGELOG 最新版本與 APP_VERSION 一致', latest === appVersion, latest || '找不到');

let fail = 0;
for (const r of results) {
  if (r.ok) console.log('✓', r.name);
  else { fail++; console.log('✗', r.name, `— 實際為 ${r.detail},APP_VERSION 為 ${appVersion}`); }
}
console.log(`${results.length - fail}/${results.length} 通過`);
process.exit(fail ? 1 : 0);
