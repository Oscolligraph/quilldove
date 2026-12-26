import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const web = path.join(root, 'app', 'src', 'main', 'assets', 'www');
const shots = path.join(here, 'artifacts');
fs.mkdirSync(shots, { recursive: true });
const version = fs.readFileSync(path.join(root, 'VERSION'), 'utf8').trim();

const mime = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf', '.png': 'image/png', '.svg': 'image/svg+xml' };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (p === '/') p = '/index.html';
  const file = path.join(web, p);
  if (!file.startsWith(web) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end('not found'); return; }
  res.writeHead(200, { 'content-type': mime[path.extname(file)] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;

const filler = Array.from({ length: 45 }, (_, i) => `## 小节 ${i}\n\n长段落 ${i} 用来滚动并核对语言切换后的位置。\n\n`).join('\n');
const md = `---\ntitle: 晨间随笔\ntags: [日常, Quilldove]\n---\n\n# 晨间随笔\n\n把日子，**慢慢**读。这是唯一的一段专门用于搜索的词。\n\n${filler}\n## 尾声\n\n全文在本地读写。\n`;
const now = new Date().toISOString();
const boot = {
  version, autoCheck: false, repo: 'Oscolligraph/quilldove',
  settings: { theme: 'light', accent: '#B54832', fontSize: 17, fontFamily: 'serif' },
  folders: [{ id: 'folder-1', name: '我的笔记', count: 1 }],
  recents: [
    { key: 'lib|folder-1|文章/晨间随笔.md', title: '晨间随笔', name: '晨间随笔.md', source: 'library', folderId: 'folder-1', folderName: '我的笔记', relativePath: '文章/晨间随笔.md', pathLabel: '我的笔记 / 文章', size: md.length, modified: now, openedAt: Date.now() },
    { key: 'file|content://native-recent/single', title: 'Native recent - single', name: 'single.md', source: 'file', pathLabel: '单文件', size: 12, modified: now, openedAt: Date.now() - 1000 },
    { key: 'share|native-recent|shared', title: 'Native recent - shared', name: 'shared.md', source: 'share', pathLabel: '分享导入', size: 12, modified: now, openedAt: Date.now() - 2000 },
  ],
};
const doc = { title: '晨间随笔', name: '晨间随笔.md', markdown: md, folderId: 'folder-1', folderName: '我的笔记', relativePath: '文章/晨间随笔.md', pathLabel: '我的笔记 / 文章', source: 'library', key: 'lib|folder-1|文章/晨间随笔.md', uriString: '', fragment: '', size: md.length, modified: Date.now(), writable: true };

const browserCandidates = [
  process.env.BROWSER_PATH,
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser',
];
const executablePath = browserCandidates.find((candidate) => candidate && fs.existsSync(candidate));
const browser = await chromium.launch({ ...(executablePath ? { executablePath } : {}), headless: true, args: ['--no-sandbox'] });

let passed = 0;
const failures = [];
async function check(name, fn) {
  try { await fn(); console.log('PASS ' + name); passed += 1; }
  catch (err) { console.log('FAIL ' + name + ' :: ' + (err && err.stack || err)); failures.push(name); }
}
function assert(cond, message) { if (!cond) throw new Error(message || 'assertion failed'); }
const cjk = /[\u3400-\u9fff]/;

function readState() {
  return {
    lang: document.documentElement.lang,
    settingsLang: window.__quilldove.getSettings().language,
    i18nLang: window.QI18n.getLanguage(),
    stored: sessionStorage.getItem('__i18n_smoke_lang'),
    missing: window.QI18n.getMissing(),
    version: document.querySelector('.side-version') && document.querySelector('.side-version').innerText.trim(),
    home: document.querySelector('#homeView').innerText,
    overlay: document.querySelector('#appearanceOverlay').innerText,
  };
}

try {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  page.setDefaultTimeout(5000);
  const errors = [];
  page.on('pageerror', (err) => errors.push('pageerror: ' + err.message));
  page.on('console', (msg) => { if (msg.type() === 'error') errors.push('console: ' + msg.text()); });
  await page.addInitScript(({ boot, doc }) => {
    window.__calls = [];
    window.__saves = [];
    window.__exports = [];
    window.__docExports = [];
    window.__bridgeAvailable = false;
    window.__lang = sessionStorage.getItem('__i18n_smoke_lang') || 'zh-CN';
    const clone = (o) => JSON.parse(JSON.stringify(o));
    const emit = (o) => { const go = () => window.__bridge.receive(clone(o)); if (window.__bridge) go(); else setTimeout(go, 50); };
    window.Android = {
      getBootstrap() { window.__bridgeAvailable = true; window.__calls.push(['getBootstrap']); const b = clone(boot); b.settings = Object.assign({}, b.settings, { language: window.__lang }); return JSON.stringify(b); },
      getLanguage() { window.__calls.push(['getLanguage']); return window.__lang; },
      saveSettings(json) { const s = JSON.parse(json); window.__saves.push(s); window.__calls.push(['saveSettings']); if (s.language) { window.__lang = s.language; sessionStorage.setItem('__i18n_smoke_lang', s.language); } },
      onPageReady() {}, setSystemBars() {},
      openRecent() { emit({ type: 'document', doc: clone(doc) }); },
      openFolder() { emit({ type: 'folder', folder: clone(boot.folders[0]), docs: [{ title: doc.title, name: doc.name, relativePath: doc.relativePath, dir: '文章', size: doc.size, modified: doc.modified }], bootstrap: clone(boot) }); },
      openLibraryDoc() {}, openRelativeDoc() { return JSON.stringify({ error: 'not found' }); }, openRelativeAsset() { return false; }, loadImageData() { return ''; },
      copyText() {}, checkForUpdatesAuto() {}, checkForUpdates() {}, setAutoCheck() {},
      startExport(json) { window.__exports.push(JSON.parse(json)); },
      startDocumentExport(json) { window.__docExports.push(JSON.parse(json)); },
      saveSettingsNoop() {}, removeFolder() {}, clearRecents() {}, pickFile() {}, pickFolder() {}, pickCreateFile() {}, saveDocument() {}, saveDocumentAs() {}, createInFolder() {}, downloadUpdate() {}, cancelUpdateDownload() {}, installUpdate() {},
    };
  }, { boot, doc });

  async function homeReady() {
    await page.waitForSelector('#homeView:not([hidden])');
    await page.waitForTimeout(250);
  }
  async function openAppearance() {
    await page.locator('[data-action="open-appearance"]:visible').first().click();
    await page.waitForSelector('#appearanceOverlay:not([hidden])');
  }
  async function closeAppearance() {
    await page.locator('#appearanceOverlay button[data-action="close-sheet"]').click();
    await page.waitForSelector('#appearanceOverlay', { state: 'hidden' });
  }
  async function pickLanguage(code) {
    await page.locator(`[data-action="set-language"][data-language="${code}"]`).click();
    await page.waitForTimeout(350);
  }
  async function openReader() {
    await page.locator('.recent-item').first().click();
    await page.waitForSelector('#readerView:not([hidden])');
    await page.waitForTimeout(500);
  }
  function readerState() {
    return {
      open: window.__quilldove.state.search.open,
      q: window.__quilldove.state.search.query,
      total: window.__quilldove.state.search.total,
      cur: window.__quilldove.state.search.current,
      input: document.querySelector('#searchInput').value,
      bar: !document.querySelector('#searchBar').hidden,
      scroll: document.querySelector('#readerView').scrollTop,
      count: document.querySelector('#searchCount').textContent,
      active: window.__quilldove.state.headingsActive,
      outline: window.__quilldove.state.outline.length,
      missing: window.QI18n.getMissing(),
      lang: window.QI18n.getLanguage(),
    };
  }
  function assertReaderPreserved(st) {
    assert(st.open === true, 'search stays open');
    assert(st.q === '专门用于搜索' && st.input === st.q, 'search query stays intact: ' + JSON.stringify([st.q, st.input]));
    assert(st.total === 1 && st.cur === 0, 'search count stays intact');
    assert(st.bar === true, 'search bar stays visible');
    assert(st.scroll === 1400, 'reader scroll stays at 1400, got ' + st.scroll);
    assert(st.count === '1/1', 'search counter stays intact: ' + st.count);
    assert(st.active === '小节-9', 'active heading stays intact: ' + st.active);
    assert(st.outline === 47, 'outline length stays intact: ' + st.outline);
    assert(st.missing.length === 0, 'no missing translations: ' + JSON.stringify(st.missing));
  }

  await page.goto(base, { waitUntil: 'load' });
  await homeReady();

  await check('i18n: Chinese default, version and language controls are correct', async () => {
    const st = await page.evaluate(readState);
    await openAppearance();
    assert(version === '2.3.1', 'VERSION should be 2.3.1, got ' + version);
    assert(st.lang === 'zh-CN', 'html lang: ' + st.lang);
    assert(st.settingsLang === 'zh-CN' && st.i18nLang === 'zh-CN', 'default settings/i18n language');
    assert(st.version === 'v' + version, 'sidebar version: ' + st.version);
    assert(st.home.includes('把文字，安静地读完。') && st.home.includes('新建 Markdown 文档') && st.home.includes('最近阅读'), 'Chinese baseline home copy changed');
    assert(st.missing.length === 0, 'missing translations on Chinese home: ' + JSON.stringify(st.missing));
    const ui = await page.locator('#appearanceOverlay').innerText();
    assert(ui.includes('界面语言') && ui.includes('简体中文') && ui.includes('English'), 'language selector labels');
    assert(await page.locator('[data-action="set-language"][data-language="zh-CN"]').getAttribute('aria-pressed') === 'true', 'Chinese selected by default');
    assert(await page.locator('[data-action="set-language"][data-language="en"]').getAttribute('aria-pressed') === 'false', 'English not selected by default');
    await page.screenshot({ path: path.join(shots, 'i18n_01_zh_settings.png') });
  });

  await check('i18n: switching to English updates chrome immediately and persists the selection', async () => {
    await pickLanguage('en');
    const st = await page.evaluate(readState);
    assert(st.lang === 'en' && st.settingsLang === 'en' && st.i18nLang === 'en' && st.stored === 'en', 'English state not applied: ' + JSON.stringify([st.lang, st.settingsLang, st.i18nLang, st.stored]));
    const last = await page.evaluate(() => window.__saves.at(-1));
    assert(last && last.language === 'en', 'English not persisted through Android.saveSettings');
    assert(await page.locator('[data-action="set-language"][data-language="en"]').getAttribute('aria-pressed') === 'true', 'English selected');
    assert(st.home.includes('New Markdown document') && st.home.includes('Open file') && st.home.includes('Open folder') && st.home.includes('Read every word, undisturbed.'), 'English home copy missing: ' + JSON.stringify(st.home.slice(0, 900)));
    assert(st.home.includes('Recent') && st.home.includes('My folders') && (await page.locator('#sidebar').innerText()).includes('Check for updates'), 'English home chrome missing');
    assert(!st.home.includes('把文字，安静地读完。') && !st.home.includes('新建 Markdown 文档') && !st.home.includes('最近阅读'), 'Chinese chrome did not switch');
    assert(st.home.includes('晨间随笔') && st.home.includes('我的笔记'), 'user content should stay unchanged in the list');
    assert(!st.home.includes('单文件') && !st.home.includes('分享导入'), 'native-generated recent labels should be translated after switching: ' + JSON.stringify(st.home.slice(0, 1200)));
    const sidebarText = await page.locator('#sidebar').innerText();
    assert(sidebarText.includes('Single file') && sidebarText.includes('Shared import') && !sidebarText.includes('单文件') && !sidebarText.includes('分享导入'), 'sidebar recent labels should be translated after switching: ' + JSON.stringify(sidebarText));
    assert(st.overlay.includes('Reading settings') && st.overlay.includes('Language') && st.overlay.includes('Text size'), 'English settings overlay missing');
    assert(!st.overlay.includes('界面语言') && !st.overlay.includes('正文字号'), 'Chinese settings chrome remains');
    assert(st.missing.length === 0, 'missing translations after switching: ' + JSON.stringify(st.missing));
    assert(st.version === 'v' + version, 'version changed unexpectedly: ' + st.version);
    await page.screenshot({ path: path.join(shots, 'i18n_02_en_settings.png') });
    await closeAppearance();
  });

  await check('i18n: English persists across reload while reader user content is not translated', async () => {
    await page.reload({ waitUntil: 'load' });
    await homeReady();
    let st = await page.evaluate(readState);
    assert(st.lang === 'en' && st.settingsLang === 'en' && st.i18nLang === 'en', 'English was not loaded after reload');
    assert(st.home.includes('New Markdown document'), 'English home not rendered after reload: ' + JSON.stringify(st.home.slice(0, 900)));
    const calls = await page.evaluate(() => window.__calls.map((c) => c[0]));
    assert(calls.includes('getLanguage'), 'app did not read the native language on boot: ' + calls);
    await page.screenshot({ path: path.join(shots, 'i18n_03_en_home.png') });
    await openReader();
    assert((await page.locator('#docTitle').innerText()).trim() === '晨间随笔', 'document title translated or changed');
    const reader = await page.locator('#readerContent').innerText();
    assert(reader.includes('把日子，慢慢读。这是唯一的一段专门用于搜索的词。'), 'Chinese document body changed');
    assert((await page.locator('#docEnd').innerText()).trim() === 'End', 'English end mark missing');
    const meta = await page.locator('#docMeta').innerText();
    assert(meta.includes('words') && meta.includes('min read'), 'English reader metadata missing: ' + meta);
    st = await page.evaluate(readState);
    assert(st.missing.length === 0, 'missing translations on English reader: ' + JSON.stringify(st.missing));
    await page.screenshot({ path: path.join(shots, 'i18n_04_en_reader.png') });
  });

  await check('i18n: switching language preserves live search, outline, active heading and scroll', async () => {
    await page.evaluate(() => { document.querySelector('#readerView').scrollTop = 1400; });
    await page.waitForTimeout(100);
    await page.locator('[data-action="open-search"]:visible').first().click();
    await page.locator('#searchInput').fill('专门用于搜索');
    await page.waitForTimeout(350);
    await page.evaluate(() => { document.querySelector('#readerView').scrollTop = 1400; });
    await page.waitForTimeout(120);
    let st = await page.evaluate(readerState);
    assert(st.open && st.q === '专门用于搜索' && st.total === 1 && st.bar, 'search did not become active before switch: ' + JSON.stringify(st));
    assert(st.scroll === 1400, 'could not set reader scroll: ' + st.scroll);
    assert(st.active === '小节-9' && st.outline === 47, 'reader outline baseline mismatch: ' + JSON.stringify(st));
    await page.screenshot({ path: path.join(shots, 'i18n_05_en_reader_search.png') });
    await openAppearance();
    await pickLanguage('zh-CN');
    st = await page.evaluate(readerState);
    assert(st.lang === 'zh-CN' && st.missing.length === 0, 'did not return to Chinese cleanly: ' + JSON.stringify(st));
    assertReaderPreserved(st);
    assert((await page.locator('#appearanceOverlay').innerText()).includes('阅读设置'), 'settings overlay did not return to Chinese');
    await pickLanguage('en');
    st = await page.evaluate(readerState);
    assert(st.lang === 'en', 'did not return to English');
    assertReaderPreserved(st);
    await closeAppearance();
    assert(await page.locator('#searchInput').inputValue() === '专门用于搜索', 'search field lost after closing appearance');
    assert(await page.evaluate(() => !document.querySelector('#searchBar').hidden), 'search bar is not visible after closing appearance');
    await page.screenshot({ path: path.join(shots, 'i18n_06_en_reader_state_preserved.png') });
  });

  await check('i18n: English editor opens with localized chrome and keeps user-authored Chinese text', async () => {
    await page.reload({ waitUntil: 'load' });
    await homeReady();
    await openReader();
    await page.locator('[data-action="new-document"]:visible').first().click();
    await page.waitForSelector('#editorOverlay:not([hidden])');
    await page.waitForTimeout(350);
    const title = (await page.locator('#edTitle').innerText()).trim();
    assert(title === 'Untitled document', 'English new-document title: ' + title);
    const overlay = await page.locator('#editorOverlay').innerText();
    assert(overlay.includes('Markdown source') && overlay.includes('WYSIWYG') && overlay.includes('Save'), 'editor mode chrome is not English: ' + JSON.stringify(overlay.slice(0, 1600)));
    assert(overlay.includes('Start writing your Markdown') || (await page.locator('#edWysiwyg').getAttribute('data-placeholder') || '').includes('Start writing'), 'English editor placeholder missing');
    await page.locator('#edWysiwyg').click();
    await page.keyboard.type('编辑器里保留的中文用户内容。');
    await page.waitForTimeout(180);
    assert((await page.locator('#edWysiwyg').innerText()).includes('编辑器里保留的中文用户内容。'), 'typed Chinese text is missing from editor');
    const savedRich = await page.evaluate(() => window.QuilldoveEditor._test.serializeRich());
    assert(savedRich.includes('编辑器里保留的中文用户内容。'), 'serialized rich editor content changed or lost user text');
    const counts = await page.locator('#edWordCount').innerText();
    assert(/characters?|lines?/.test(counts) && !counts.includes('字符') && !counts.includes('行'), 'editor count chrome not localized: ' + counts);
    const st = await page.evaluate(() => ({ missing: window.QI18n.getMissing() }));
    assert(st.missing.length === 0, 'missing editor translations: ' + JSON.stringify(st.missing));
    await page.screenshot({ path: path.join(shots, 'i18n_07_en_editor.png') });
  });

  await check('i18n: export panel snapshots English, localizes success and refreshes after language change', async () => {
    await page.reload({ waitUntil: 'load' });
    await homeReady();
    await openReader();
    await page.locator('#moreBtn').click();
    await page.waitForTimeout(130);
    await page.locator('[data-action="open-export"]').click();
    await page.waitForSelector('#exportOverlay:not([hidden])');
    await page.waitForTimeout(300);
    assert((await page.locator('#exportHeading').innerText()).trim() === 'Export document', 'English export heading missing');
    assert((await page.locator('#exportGenerateLabel').innerText()).trim() === 'Generate and save to gallery', 'English PNG action missing');
    assert((await page.locator('#exportFootnote').innerText()).includes('Saves to Pictures/Quilldove by default'), 'English export footnote missing');
    assert((await page.locator('#exportDocumentTitle, #exportDocTitle').first().innerText()).includes('晨间随笔'), 'export doc title should stay unchanged');
    assert((await page.locator('#exportDocMeta').innerText()).includes('Long pages split into multiple PNGs'), 'English export metadata missing');
    assert((await page.evaluate(() => window.QI18n.getMissing())).length === 0, 'missing export panel translations');
    await page.screenshot({ path: path.join(shots, 'i18n_08_en_export_panel.png') });
    await page.locator('#exportGenerateBtn').click();
    await page.waitForTimeout(150);
    const beforePng = await page.evaluate(() => window.__exports.length);
    const p = await page.evaluate(() => window.__exports.at(-1));
    assert(beforePng === 1 && p && p.language === 'en', 'PNG payload did not snapshot English: ' + JSON.stringify(p && { language: p.language }));
    assert(p.title === '晨间随笔' && p.markdown.includes('把日子，**慢慢**读。'), 'PNG payload translated user content');
    assert(p.suggestedName === '晨间随笔-long-image.png', 'English suggested PNG name: ' + p.suggestedName);
    await page.evaluate(() => window.__bridge.receive({ type: 'exportResult', ok: true, cancelled: false, width: 1080, height: 4920, bytes: 407141, pageCount: 1, savedToGallery: true }));
    await page.waitForTimeout(150);
    const success = await page.locator('#exportStatus').innerText();
    assert(success.includes('PNG long image saved') && success.includes('1,080 × 4,920 px') && success.includes('398 KB') && success.includes('Saved to gallery Pictures/Quilldove'), 'English success message: ' + success);
    await page.screenshot({ path: path.join(shots, 'i18n_09_en_export_success.png') });
    await page.locator('#exportGenerateBtn').click();
    await page.waitForSelector('#exportOverlay', { state: 'hidden' });

    await page.locator('#moreBtn').click();
    await page.waitForTimeout(130);
    await page.locator('[data-action="open-export"]').click();
    await page.waitForSelector('#exportOverlay:not([hidden])');
    await page.locator('[data-export-format="word"]').click();
    await page.waitForTimeout(100);
    assert((await page.locator('#exportGenerateLabel').innerText()).trim() === 'Export Word document', 'English Word action missing');
    assert((await page.locator('#exportEyebrow').innerText()).trim() === 'WORD DOCUMENT', 'English Word eyebrow missing');
    await page.locator('#exportGenerateBtn').click();
    await page.waitForTimeout(180);
    const wp = await page.evaluate(() => window.__docExports.at(-1));
    assert(wp && wp.language === 'en' && wp.format === 'word', 'Word payload did not snapshot English: ' + JSON.stringify(wp && { language: wp.language, format: wp.format }));
    assert(wp.title === '晨间随笔' && wp.suggestedName === '晨间随笔.docx' && wp.markdown.includes('把日子，**慢慢**读。'), 'Word payload changed user content or name');
    await page.evaluate(() => window.__bridge.receive({ type: 'exportResult', format: 'word', ok: true, cancelled: false, bytes: 12345, fileName: '晨间随笔.docx', savedToDownloads: true }));
    await page.waitForTimeout(150);
    const wsuccess = await page.locator('#exportStatus').innerText();
    assert(wsuccess.includes('Word document saved') && wsuccess.includes('晨间随笔.docx') && wsuccess.includes('12 KB'), 'English Word success details: ' + wsuccess);
    await page.locator('#exportGenerateBtn').click();
    await page.waitForSelector('#exportOverlay', { state: 'hidden' });

    await openAppearance();
    await pickLanguage('zh-CN');
    await closeAppearance();
    await page.locator('#moreBtn').click();
    await page.waitForTimeout(130);
    await page.locator('[data-action="open-export"]').click();
    await page.waitForSelector('#exportOverlay:not([hidden])');
    assert((await page.locator('#exportHeading').innerText()).trim() === '导出文档', 'Chinese export heading not restored');
    assert((await page.locator('#exportGenerateLabel').innerText()).trim() === '生成并存入相册', 'Chinese PNG action not restored');
    await page.locator('#exportGenerateBtn').click();
    await page.waitForTimeout(150);
    const zp = await page.evaluate(() => window.__exports.at(-1));
    assert((await page.evaluate(() => window.__exports.length)) === 2 && zp.language === 'zh-CN' && zp.suggestedName === '晨间随笔-长图.png', 'second export did not snapshot the newly selected Chinese: ' + JSON.stringify({ language: zp.language, suggestedName: zp.suggestedName }));
    await page.evaluate(() => window.__bridge.receive({ type: 'exportResult', ok: true, cancelled: false, width: 1080, height: 4920, bytes: 407141, pageCount: 1, savedToGallery: true }));
    await page.waitForTimeout(150);
    const zsuccess = await page.locator('#exportStatus').innerText();
    assert(zsuccess.includes('已保存 PNG 长图') && zsuccess.includes('1080 × 4920 px') && zsuccess.includes('398 KB') && zsuccess.includes('Pictures/Quilldove'), 'Chinese success format changed: ' + zsuccess);
  });

  await check('i18n: hidden export pages honor query language, payload snapshot, and localize placeholders', async () => {
    const hctx = await browser.newContext({ viewport: { width: 412, height: 900 }, deviceScaleFactor: 2.625 });
    const ep = await hctx.newPage();
    const pageErrors = [];
    ep.on('pageerror', (err) => pageErrors.push(err.message));
    await ep.goto(base + '/export.html?lang=en', { waitUntil: 'load' });
    let state = await ep.evaluate(() => ({ lang: document.documentElement.lang, i18n: window.QI18n.getLanguage() }));
    assert(state.lang === 'en' && state.i18n === 'en', 'export.html?lang=en not initialized: ' + JSON.stringify(state));
    const pngPayload = (language) => ({
      version: 1, title: '导出标题', suggestedName: '导出标题-long-image.png', language,
      markdown: '# 导出标题\n\n正文保留。\n\n![缺失图片](assets/missing.png)\n', folderId: null, relativePath: '', style: 'paper', effectiveTheme: 'light', tokens: {}, settings: { fontFamily: 'serif', fontSize: 17, accent: '#B54832' }, allowMermaidFallback: false,
    });
    const epResult = await ep.evaluate((p) => window.__exportPreview(p), pngPayload('en'));
    assert(epResult.ok, 'English PNG preview failed: ' + JSON.stringify(epResult));
    const enPlaceholder = await ep.locator('#exportBody .image-missing').innerText();
    assert(/Image/i.test(enPlaceholder) && !cjk.test(enPlaceholder), 'PNG export placeholder not English: ' + enPlaceholder);
    assert((await ep.evaluate(() => window.QI18n.getMissing())).length === 0, 'missing PNG exporter translations');
    const epChinese = await ep.evaluate((p) => window.__exportPreview(p), pngPayload('zh-CN'));
    assert(epChinese.ok, 'Chinese PNG preview after English failed: ' + JSON.stringify(epChinese));
    const zhPlaceholder = await ep.locator('#exportBody .image-missing').innerText();
    assert(cjk.test(zhPlaceholder) && zhPlaceholder.includes('图片未能显示'), 'payload snapshot did not switch PNG exporter back to Chinese: ' + zhPlaceholder);

    const dp = await hctx.newPage();
    dp.on('pageerror', (err) => pageErrors.push(err.message));
    await dp.goto(base + '/doc-export.html?lang=en', { waitUntil: 'load' });
    state = await dp.evaluate(() => ({ lang: document.documentElement.lang, i18n: window.QI18n.getLanguage() }));
    assert(state.lang === 'en' && state.i18n === 'en', 'doc-export.html?lang=en not initialized: ' + JSON.stringify(state));
    const docPayload = (language) => ({ format: 'word', language, title: '导出标题', suggestedName: '导出标题.docx', folderId: null, relativePath: '', allowMermaidFallback: false, settings: { fontFamily: 'serif', fontSize: 17, accent: '#B54832' }, markdown: '# 导出标题\n\n正文保留。\n\n![缺失图片](assets/missing.png)\n' });
    let dr = await dp.evaluate((p) => window.__docExportPreview(p, { build: false }), docPayload('en'));
    assert(dr.ok, 'English doc preview failed: ' + JSON.stringify(dr));
    let dtext = await dp.locator('#docBody .image-missing').innerText();
    assert(/Image/i.test(dtext) && !cjk.test(dtext), 'doc export placeholder not English: ' + dtext);
    assert((await dp.evaluate(() => window.QI18n.getMissing())).length === 0, 'missing doc exporter translations');
    dr = await dp.evaluate((p) => window.__docExportPreview(p, { build: false }), docPayload('zh-CN'));
    assert(dr.ok, 'Chinese doc preview after English failed: ' + JSON.stringify(dr));
    dtext = await dp.locator('#docBody .image-missing').innerText();
    assert(cjk.test(dtext) && dtext.includes('图片未能显示'), 'payload snapshot did not switch doc exporter back to Chinese: ' + dtext);
    assert(pageErrors.length === 0, 'hidden export page errors: ' + JSON.stringify(pageErrors));
    await hctx.close();
  });

  await check('i18n: no uncaught page or console errors during the language flows', async () => {
    assert(errors.length === 0, 'page errors: ' + JSON.stringify(errors));
  });
  await ctx.close();
} finally {
  await browser.close();
  server.close();
}

console.log('\nRESULT passed=' + passed + ' failed=' + failures.length + (failures.length ? ' :: ' + failures.join(', ') : ''));
if (failures.length) process.exitCode = 1;
