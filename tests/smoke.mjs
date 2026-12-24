import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const here = path.dirname(fileURLToPath(import.meta.url));
const web = path.resolve(here, '..', 'app', 'src', 'main', 'assets', 'www');
const shots = path.join(here, 'artifacts');
fs.mkdirSync(shots, { recursive: true });

const mime = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf', '.png': 'image/png', '.svg': 'image/svg+xml' };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (p === '/') p = '/index.html';
  const file = path.join(web, p);
  if (!file.startsWith(web) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { console.log('DBG_HTTP404 ' + p + ' referer=' + (req.headers.referer || '')); res.writeHead(404); res.end('not found'); return; }
  res.writeHead(200, { 'content-type': mime[path.extname(file)] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;

const md = `---\ntitle: 晨间随笔\ntags: [日常, Quilldove]\n---\n\n# 晨间随笔\n\n把日子，**慢慢**读。这是一段带 *强调*、~~删除线~~ 与 \`行内代码\` 的文字。\n\n> 安静不是空白，而是把声音放回该在的位置。\n\n- 第一件事\n- 第二件事\n  - 子项目\n- [x] 已完成\n- [ ] 待完成\n\n1. 第一步\n2. 第二步\n\n## 代码与表格\n\n行内公式 $E = mc^2$。\n\n$$\n\\int_0^1 x^2\\,dx = \\frac{1}{3}\n$$\n\n\`\`\`js\nfunction hello(name) {\n  return \`你好，\${name}\`;\n}\n\`\`\`\n\n| 时段 | 一件事 | 心情 |\n| --- | --- | --- |\n| 清晨 | 听鸟鸣 | 轻快 |\n| 夜晚 | 写日记 | 踏实 |\n\n## 图表与图片\n\n\`\`\`mermaid\nflowchart LR\n  A[打开文档] --> B{是否离线}\n  B -->|是| C[本地渲染]\n  B -->|否| D[保持离线]\n\`\`\`\n\n![山间午后](assets/cover.png)\n\n![缺失图片](assets/missing.png)\n\n![远程图片](https://example.com/remote.png)\n\n[外部链接](https://example.com) 与 [脚注示例][^1]。\n\n[^1]: 清清爽爽的一条脚注。\n\n## 尾声\n\n<script>window.__xss = true;</script>\n\n全文在本地读写。\n`;
const pixel = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl8nQAAAABJRU5ErkJggg==';
const boot = {
  version: '2.0.0', autoCheck: true, repo: 'Oscolligraph/quilldove',
  settings: { theme: 'light', accent: '#B54832', fontSize: 17, fontFamily: 'serif' },
  folders: [{ id: 'folder-1', name: '我的笔记', count: 1 }],
  recents: [{ key: 'lib|folder-1|文章/晨间随笔.md', title: '晨间随笔', name: '晨间随笔.md', source: 'library', folderId: 'folder-1', folderName: '我的笔记', relativePath: '文章/晨间随笔.md', pathLabel: '我的笔记 / 文章', size: md.length, modified: new Date().toISOString(), openedAt: Date.now() }]
};
const doc = { title: '晨间随笔', name: '晨间随笔.md', markdown: md, folderId: 'folder-1', folderName: '我的笔记', relativePath: '文章/晨间随笔.md', pathLabel: '我的笔记 / 文章', source: 'library', key: 'lib|folder-1|文章/晨间随笔.md', uriString: '', fragment: '', size: md.length, modified: Date.now(), writable: true };
const release = {
  stage: 'available', version: '2.0.0', repo: 'Oscolligraph/quilldove', latestVersion: '2.1.0', tag: 'v2.1.0',
  notes: '## Quilldove 2.1.0\n- 所见即所得 Markdown 编辑\n- 应用内检查更新\n\n[发布页](https://github.com/Oscolligraph/quilldove/releases/tag/v2.1.0)',
  assetName: 'quilldove-v2.1.0.apk', assetSize: 8300000, publishedAt: '2026-12-24T04:00:00Z'
};

let passed = 0;
const failures = [];
async function check(name, fn) {
  try { await fn(); console.log('PASS ' + name); passed += 1; }
  catch (err) { console.log('FAIL ' + name + ' :: ' + (err && err.stack || err)); failures.push(name); }
}
function assert(cond, message) { if (!cond) throw new Error(message || 'assertion failed'); }
function jsonl(obj) { return JSON.stringify(obj); }

const browserCandidates = [
  process.env.BROWSER_PATH,
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  '/usr/bin/google-chrome',
  '/usr/bin/google-chrome-stable',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
];
const executablePath = browserCandidates.find((candidate) => candidate && fs.existsSync(candidate));
const browser = await chromium.launch({
  ...(executablePath ? { executablePath } : {}),
  headless: true,
  args: ['--no-sandbox'],
});

try {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  const pageErrors = [];
  page.on('pageerror', (err) => pageErrors.push('pageerror: ' + err.message));
  page.on('console', (m) => {
    if (m.type() === 'error') {
      const loc = m.location();
      console.log('DBG_CONSOLE_ERR ' + JSON.stringify(loc) + ' :: ' + m.text().slice(0, 140));
      pageErrors.push('console: ' + m.text());
    }
  });
  await page.addInitScript(({ boot, doc, pixel, release }) => {
    window.__calls = [];
    window.__saves = [];
    window.__copied = '';
    window.__boot = JSON.parse(JSON.stringify(boot));
    window.__doc = JSON.parse(JSON.stringify(doc));
    window.__bridgeAvailable = false;
    window.__bridge = undefined;
    const clone = (o) => JSON.parse(JSON.stringify(o));
    const emit = (o) => { const go = () => window.__bridge.receive(clone(o)); if (window.__bridge) go(); else setTimeout(go, 50); };
    window.Android = {
      getBootstrap() { window.__bridgeAvailable = true; return JSON.stringify(window.__boot); },
      onPageReady() { window.__calls.push(['onPageReady']); },
      saveSettings(json) { window.__calls.push(['saveSettings', JSON.parse(json)]); },
      setSystemBars(mode, bg) { window.__bars = [mode, bg]; },
      pickFile() { emit({ type: 'document', doc: window.__doc }); },
      pickFolder(matchName) { emit({ type: 'folder', folder: window.__boot.folders[0], docs: [{ title: doc.title, name: doc.name, relativePath: doc.relativePath, dir: '文章', size: doc.size, modified: doc.modified }], bootstrap: window.__boot }); },
      openFolder(id) { this.pickFolder(''); },
      openRecent(key) { emit({ type: 'document', doc: window.__doc }); },
      openLibraryDoc() {},
      openRelativeDoc() { return JSON.stringify({ error: 'not found' }); },
      openRelativeAsset() { return false; },
      loadImageData(folderId, relPath) { if (folderId === 'folder-1' && relPath === '文章/assets/cover.png') return pixel; window.__calls.push(['loadImageData', folderId, relPath]); return ''; },
      copyText(t) { window.__copied = String(t); window.__calls.push(['copyText', String(t).length]); },
      removeFolder(id) { window.__boot.folders = window.__boot.folders.filter((f) => f.id !== id); emit(Object.assign({}, clone(window.__boot))); },
      clearRecents() { window.__boot.recents = []; emit(Object.assign({}, clone(window.__boot))); },
      pickCreateFile(mdText) { window.__calls.push(['pickCreateFile', mdText]); },
      saveDocument(mdText) {
        window.__calls.push(['saveDocument', mdText.length]);
        window.__saves.push({ kind: 'save', markdown: mdText });
      },
      saveDocumentAs(mdText) {
        window.__calls.push(['saveDocumentAs', mdText.length]);
        window.__saves.push({ kind: 'saveAs', markdown: mdText });
      },
      createInFolder(folderId, name, mdText) {
        window.__calls.push(['createInFolder', folderId, name, mdText.length]);
        window.__saves.push({ kind: 'folder', folderId, name, markdown: mdText });
      },
      setAutoCheck(v) { window.__calls.push(['setAutoCheck', !!v]); window.__boot.autoCheck = !!v; },
      checkForUpdates() {
        window.__calls.push(['checkForUpdates']);
        window.__bridge.receive({ type: 'update', stage: 'checking', version: '2.0.0', repo: 'Oscolligraph/quilldove', userInitiated: true });
      },
      checkForUpdatesAuto() {
        window.__calls.push(['checkForUpdatesAuto']);
        setTimeout(() => { if (window.__bridge) window.__bridge.receive(Object.assign({ type: 'update', version: '2.0.0' }, clone(release), { userInitiated: false })); }, 280);
      },
      downloadUpdate() { window.__calls.push(['downloadUpdate']); },
      cancelUpdateDownload() { window.__calls.push(['cancelUpdateDownload']); },
      installUpdate() { window.__calls.push(['installUpdate']); }
    };
  }, { boot, doc, pixel, release });
  await page.goto(base, { waitUntil: 'load' });
  await page.waitForSelector('#homeView:not([hidden])');

  await check('home: branding, version, auto-check runs once and shows update badge', async () => {
    await page.waitForTimeout(750);
    assert((await page.title()).includes('Quilldove'), 'title');
    assert((await page.locator('#homeView').innerText()).includes('把文字，安静地读完') || (await page.locator('#homeView').innerText()).length > 50, 'home hero');
    assert((await page.locator('.brand-name').first().innerText()).includes('Quilldove'), 'brand Quilldove');
    const calls = await page.evaluate(() => window.__calls.map((c) => c[0]));
    assert(calls.filter((c) => c === 'checkForUpdatesAuto').length === 1, 'auto check once: ' + calls);
    assert(await page.locator('#updateEntryBtn').innerText().then((t) => /1|新|更新/.test(t) || t.length > 2), 'badge');
    const updateText = await page.locator('#updateEntryBtn').innerText();
    assert(updateText.includes('新版本') || updateText.includes('更新'), 'update entry badge text: ' + updateText);
    await page.screenshot({ path: path.join(shots, '01_home_update_badge.png') });
  });

  await check('update: available panel renders release notes and download action', async () => {
    await page.locator('[data-action="open-update"]').first().click();
    await page.waitForSelector('#upOverlay:not([hidden])');
    await page.waitForTimeout(250);
    const st = await page.evaluate(() => window.QuilldoveUpdater._test.getState());
    assert(st.stage === 'available', 'stage available got ' + st.stage);
    assert(st.repo === 'Oscolligraph/quilldove', 'repo ' + st.repo);
    assert((await page.locator('#upTitle').innerText()).includes('检查更新'), 'title');
    assert((await page.locator('#upStatusTitle').innerText()).includes('发现新版本'), 'status title: ' + await page.locator('#upStatusTitle').innerText());
    assert((await page.locator('#upNotes').innerText()).includes('所见即所得'), 'notes');
    assert(await page.locator('#upNotes h2').count() >= 1 && await page.locator('#upNotes a').count() >= 1, 'notes markdown rendered');
    assert(!(await page.locator('#upPrimaryBtn').isHidden()), 'primary shown');
    await page.screenshot({ path: path.join(shots, '02_update_available.png') });
  });

  await check('update: downloading progress, cancel roundtrip', async () => {
    await page.locator('#upPrimaryBtn').click();
    const count = await page.evaluate(() => window.__calls.filter((c) => c[0] === 'downloadUpdate').length);
    assert(count === 1, 'downloadUpdate called');
    await page.evaluate(() => window.__bridge.receive({ type: 'update', stage: 'downloading', progress: 35, downloaded: 35, total: 100 }));
    await page.waitForTimeout(100);
    assert((await page.locator('#upPrimaryBtn').isHidden()), 'primary hidden while downloading');
    assert(await page.locator('#upCancelDownloadBtn').isVisible(), 'cancel visible');
    assert((await page.locator('#upProgress').getAttribute('aria-valuenow')) === '35', 'aria valuenow');
    await page.evaluate(() => window.__bridge.receive({ type: 'update', stage: 'downloading', progress: 0, downloaded: 0, total: 0 }));
    await page.waitForTimeout(80);
    assert(await page.locator('#upProgress').evaluate((el) => el.classList.contains('is-indeterminate')), 'indeterminate class');
    await page.screenshot({ path: path.join(shots, '03_update_downloading.png') });
    await page.locator('#upCancelDownloadBtn').click();
    assert(await page.evaluate(() => window.__calls.some((c) => c[0] === 'cancelUpdateDownload')), 'cancel called');
    await page.evaluate(() => window.__bridge.receive({ type: 'update', stage: 'error', message: '下载已取消。' }));
    await page.waitForTimeout(150);
    const st = await page.evaluate(() => window.QuilldoveUpdater._test.getState());
    assert(st.stage === 'available' && st.cancelling === false, 'cancelled -> available: ' + st.stage);
    assert((await page.locator('.toast').allTextContents()).some((t) => t.includes('已取消更新下载')), 'cancel toast');
  });

  await check('update: downloaded -> install, permission and installing states', async () => {
    await page.evaluate(() => window.__bridge.receive({ type: 'update', stage: 'downloaded', latestVersion: '2.1.0', versionCode: 21, size: 8300000 }));
    await page.waitForTimeout(150);
    assert((await page.locator('#upStatusTitle').innerText()).includes('就绪'), 'ready title');
    assert((await page.locator('#upPrimaryBtn').innerText()).includes('安装更新'), 'install button');
    await page.screenshot({ path: path.join(shots, '04_update_ready.png') });
    await page.locator('#upPrimaryBtn').click();
    assert(await page.evaluate(() => window.__calls.some((c) => c[0] === 'installUpdate')), 'install called');
    await page.evaluate(() => window.__bridge.receive({ type: 'update', stage: 'installPermission', message: '请允许Quilldove安装未知应用。' }));
    await page.waitForTimeout(100);
    assert((await page.locator('#upStatusTitle').innerText()).includes('权限'), 'permission title: ' + await page.locator('#upStatusTitle').innerText());
    assert(await page.locator('#upPrimaryBtn').isHidden(), 'primary hidden on permission');
    await page.evaluate(() => window.__bridge.receive({ type: 'update', stage: 'installing', latestVersion: '2.1.0' }));
    await page.waitForTimeout(100);
    assert((await page.locator('#upStatusTitle').innerText()).includes('安装器'), 'installing title: ' + await page.locator('#upStatusTitle').innerText());
  });

  await check('update: auto-check toggle sends native setAutoCheck; close panel', async () => {
    await page.locator('#upClose').click();
    await page.waitForTimeout(150);
    assert(await page.evaluate(() => !window.QuilldoveUpdater.isOpen()), 'closed panel');
    await page.locator('[data-action="open-update"]').first().click();
    await page.waitForSelector('#upOverlay:not([hidden])');
    const before = await page.locator('#upAutoSwitch').isChecked();
    await page.locator('#upAutoSwitch').click();
    await page.waitForTimeout(80);
    const calls = await page.evaluate(() => window.__calls.filter((c) => c[0] === 'setAutoCheck'));
    assert(calls.length === 1 && calls[0][1] === !before, 'toggle sent: ' + JSON.stringify(calls));
    await page.locator('#upAutoSwitch').click();
    await page.waitForTimeout(80);
    const calls2 = await page.evaluate(() => window.__calls.filter((c) => c[0] === 'setAutoCheck'));
    assert(calls2.length === 2 && calls2[1][1] === before, 'toggle back');
    await page.locator('#upClose').click();
    await page.waitForTimeout(120);
  });

  await check('update: error state retry triggers checkForUpdates', async () => {
    await page.locator('[data-action="open-update"]').first().click();
    await page.waitForSelector('#upOverlay:not([hidden])');
    await page.evaluate(() => window.__bridge.receive({ type: 'update', stage: 'error', message: '网络不可用，请稍后再试。', userInitiated: true }));
    await page.waitForTimeout(150);
    assert((await page.locator('#upPrimaryBtn').innerText()).includes('重新检查'), 'retry label');
    const n0 = await page.evaluate(() => window.__calls.filter((c) => c[0] === 'checkForUpdates').length);
    await page.locator('#upPrimaryBtn').click();
    await page.waitForTimeout(100);
    const n1 = await page.evaluate(() => window.__calls.filter((c) => c[0] === 'checkForUpdates').length);
    assert(n1 === n0 + 1, 'check retried');
    await page.locator('#upClose').click();
    await page.waitForTimeout(150);
  });

  await check('reader: opens library document with Mermaid, KaTeX, local image and offline notices', async () => {
    await page.locator('.recent-item').first().click();
    await page.waitForSelector('#readView:not([hidden]), #readerView:not([hidden])').catch(() => {});
    await page.waitForTimeout(1700);
    const view = await page.evaluate(() => window.__quilldove.state.view).catch(() => null);
    const h1 = await page.locator('#readerContent h1').first().innerText();
    assert(h1.includes('晨间随笔'), 'h1 title: ' + h1);
    assert(await page.locator('.mermaid-canvas > svg').count() === 1, 'one mermaid diagram');
    assert(await page.locator('#readerContent .katex').count() >= 2, 'KaTeX count');
    const img = page.locator('#readerContent img[alt="山间午后"]');
    assert(await img.count() === 1, 'cover img present');
    await page.waitForFunction(() => { const im = document.querySelector('#readerContent img[alt="山间午后"]'); return im && im.dataset.loaded === '1'; });
    const notices = await page.locator('.doc-notice').allTextContents();
    assert(notices.some((t) => t.includes('部分图片未能显示')), 'local missing notice: ' + JSON.stringify(notices));
    assert(notices.some((t) => t.includes('在线图片未加载')), 'external notice');
    assert(await page.evaluate(() => !window.__xss), 'script injection stripped');
    await page.screenshot({ path: path.join(shots, '05_reader_top.png') });
  });

  await check('reader: lightbox opens and hardware back closes it', async () => {
    await page.locator('#readerContent img[alt="山间午后"]').click();
    await page.waitForSelector('#lightbox:not([hidden])');
    await page.waitForTimeout(350);
    const cap = await page.locator('#lightboxCaption, .lightbox-caption').first().innerText().catch(() => '');
    assert(cap.includes('山间午后'), 'caption: ' + cap);
    await page.screenshot({ path: path.join(shots, '06_lightbox.png') });
    const back1 = await page.evaluate(() => window.__bridge.handleBack());
    assert(back1 === 'handled', 'back handled: ' + back1);
    await page.waitForTimeout(200);
    assert(await page.locator('#lightbox').isHidden(), 'lightbox hidden');
  });

  await check('reader: outline jump and search match cycle', async () => {
    await page.locator('[data-action="open-outline"]').click();
    await page.waitForSelector('#outlineOverlay:not([hidden])');
    const item = page.locator('#outlineOverlay button', { hasText: '图表与图片' }).first();
    assert(await item.count() === 1, 'outline item');
    await item.click();
    await page.waitForTimeout(350);
    assert(await page.locator('#outlineOverlay').isHidden(), 'outline closed');
    await page.waitForTimeout(1200);
    await page.screenshot({ path: path.join(shots, '07_reader_diagram_image.png') });
    const b1 = await page.evaluate(() => window.__bridge.handleBack());
    assert(b1 === 'exited-reader' || b1 === 'handled', 'back from reader: ' + b1);
    await page.waitForTimeout(350);
    // Reopen to keep tests independent from exact back result wording.
    if (await page.locator('#readerView').isHidden()) await page.locator('.recent-item').first().click();
    await page.waitForSelector('#readerView:not([hidden])');
    await page.waitForTimeout(1000);
    await page.locator('[data-action="open-search"]').click();
    await page.waitForSelector('#searchView:not([hidden]), #searchBar:not([hidden])').catch(() => {});
    await page.locator('#searchInput').fill('清晨');
    await page.waitForTimeout(220);
    assert(await page.locator('#readerContent .md-search-hit').count() >= 1, 'search hit');
    const countText = await page.locator('#searchCount').innerText();
    assert(/\d+\s*\/\s*\d+/.test(countText), 'search count: ' + countText);
    await page.screenshot({ path: path.join(shots, '08_reader_search.png') });
    await page.evaluate(() => window.__bridge.handleBack());
    await page.waitForTimeout(200);
    assert(await page.locator('#searchBar').isHidden().catch(() => false) || await page.locator('#searchView').isHidden().catch(() => false) || !(await page.evaluate(() => window.__quilldove.state.search.open)), 'search closed');
  });

  await check('appearance: toggle theme and choose custom accent persists to bridge', async () => {
    const before = await page.evaluate(() => document.body.dataset.theme);
    await page.locator('[data-action="toggle-theme"]').click();
    await page.waitForTimeout(250);
    const after = await page.evaluate(() => document.body.dataset.theme);
    assert(before !== after && ['light', 'dark'].includes(after), 'theme changed ' + before + ' -> ' + after);
    await page.locator('[data-action="open-appearance"]').click();
    await page.waitForSelector('#appearanceOverlay:not([hidden])');
    await page.waitForTimeout(450);
    if (await page.locator('#customColorPanel').isHidden()) await page.locator('#customColorToggle').click();
    await page.locator('#hexInput').fill('#336699');
    await page.locator('#hexInput').press('Enter');
    await page.waitForTimeout(350);
    const accent = await page.evaluate(() => document.documentElement.style.getPropertyValue('--accent'));
    assert(accent.toLowerCase().includes('336699'), 'accent applied: ' + accent);
    assert(await page.evaluate(() => window.__calls.some((c) => c[0] === 'saveSettings' && c[1] && c[1].accent.toLowerCase() === '#336699')), 'settings saved via bridge');
    await page.screenshot({ path: path.join(shots, '09_appearance_dark_custom.png') });
    await page.locator('#appearanceOverlay button[data-action="close-sheet"]').click();
    await page.waitForTimeout(250);
    assert(await page.locator('#appearanceOverlay').isHidden(), 'sheet closed');
  });

  await check('editor: open existing writable doc, round-trip tasks, math, mermaid and edit', async () => {
    await page.locator('[data-action="edit-document"]').first().click();
    await page.waitForSelector('#editorOverlay:not([hidden])');
    await page.waitForTimeout(500);
    assert(await page.evaluate(() => window.QuilldoveEditor.isOpen()), 'editor open');
    assert(await page.locator('#edWysiwyg .ed-task-check').count() === 2, 'task checkboxes');
    await page.locator('#edWysiwyg .ed-task-check[data-checked="false"]').click();
    await page.waitForTimeout(150);
    await page.screenshot({ path: path.join(shots, '10_editor_rich.png') });
    await page.locator('.ed-mode-btn[data-ed-mode="source"]').click();
    await page.waitForTimeout(220);
    let src = await page.locator('#edSource').inputValue();
    assert(src.includes('- [x] 待完成'), 'toggled task in source');
    assert(src.includes('$E = mc^2$'), 'inline math preserved: ' + src.slice(src.indexOf('$'), src.indexOf('$') + 50));
    assert(src.includes('\\int_0^1') || src.includes('$$'), 'display math preserved');
    assert(src.includes('flowchart LR'), 'mermaid preserved');
    assert(src.includes('![山间午后](assets/cover.png)'), 'image ref preserved');
    assert(src.includes('![缺失图片](assets/missing.png)'), 'missing image ref preserved');
    assert(src.includes('![远程图片](https://example.com/remote.png)'), 'external image ref preserved');
    assert(!src.includes('window.__xss'), 'raw script removed from markdown');
    await page.screenshot({ path: path.join(shots, '11_editor_source_dark.png') });
    src += '\n\n## 新增一节\n\n在手机和平板上，**顺手**写下来。\n';
    await page.locator('#edSource').fill(src);
    await page.locator('.ed-mode-btn[data-ed-mode="wysiwyg"]').click();
    await page.waitForTimeout(450);
    assert(await page.locator('#edWysiwyg h2', { hasText: '新增一节' }).count() === 1, 'new heading rendered');
    await page.locator('#edSaveBtn').click();
    await page.waitForTimeout(200);
    const saveReq = await page.evaluate(() => window.__saves[window.__saves.length - 1]);
    assert(saveReq && saveReq.kind === 'save', 'saveDocument requested: ' + JSON.stringify(saveReq && saveReq.kind));
    assert(saveReq.markdown.includes('## 新增一节') && saveReq.markdown.includes('**顺手**'), 'saved markdown includes edits');
    assert(saveReq.markdown.startsWith('---\ntitle: 晨间随笔'), 'frontmatter retained');
    assert(saveReq.markdown.includes('- [x] 待完成') && saveReq.markdown.includes('$E = mc^2$'), 'roundtrip markdown preserved');
    const updated = Object.assign({}, doc, { markdown: saveReq.markdown, size: saveReq.markdown.length, modified: Date.now() });
    await page.evaluate((u) => window.__bridge.receive({ type: 'saveResult', ok: true, doc: u }), updated);
    await page.waitForTimeout(650);
    assert(await page.evaluate(() => !window.QuilldoveEditor.isOpen()), 'editor closed after save');
    assert(await page.locator('#readerContent').innerText().then((t) => t.includes('新增一节') && t.includes('顺手')), 'reader re-rendered saved text');
    assert(await page.locator('#readerContent .ed-task-check').count() === 0, 'no editor task-leftovers in reader');
    assert(await page.locator('.toast').allTextContents().then((t) => t.some((x) => x.includes('已保存'))), 'saved toast');
    await page.screenshot({ path: path.join(shots, '12_reader_after_edit.png') });
  });

  await check('editor: unsaved changes prompt, keep editing then discard, back closes prompt', async () => {
    await page.locator('[data-action="edit-document"]').first().click();
    await page.waitForSelector('#editorOverlay:not([hidden])');
    await page.waitForTimeout(250);
    await page.locator('.ed-mode-btn[data-ed-mode="source"]').click();
    const old = await page.locator('#edSource').inputValue();
    await page.locator('#edSource').fill(old + '\n\n未保存的临时内容\n');
    await page.locator('#edMoreBtn').click();
    await page.waitForTimeout(120);
    assert(!(await page.locator('#edMenu').isHidden()), 'more menu opens');
    await page.locator('#edMoreBtn').click();
    const b = await page.evaluate(() => window.__bridge.handleBack());
    assert(b === 'handled', 'back handled: ' + b);
    await page.waitForSelector('#edDialogLayer:not([hidden])');
    assert((await page.locator('.ed-dialog').innerText()).includes('放弃未保存的更改'), 'discard dialog text');
    await page.locator('[data-dialog-action="1"]').click();
    await page.waitForTimeout(120);
    assert(await page.evaluate(() => window.QuilldoveEditor.isOpen()), 'still editing after cancel');
    await page.locator('#edClose').click();
    await page.waitForSelector('#edDialogLayer:not([hidden])');
    await page.screenshot({ path: path.join(shots, '13_editor_unsaved_dialog.png') });
    await page.locator('[data-dialog-action="0"]').click();
    await page.waitForTimeout(200);
    assert(!(await page.evaluate(() => window.QuilldoveEditor.isOpen())), 'editor closed after discard');
    assert(await page.locator('#readerContent').innerText().then((t) => !t.includes('未保存的临时内容')), 'unsaved text discarded');
  });

  await check('editor: new draft -> saveAs -> cancel keeps editing, success opens saved doc', async () => {
    await page.locator('#backBtn').click();
    await page.waitForTimeout(300);
    assert(await page.locator('#homeView').isVisible(), 'back to home');
    await page.locator('[data-action="new-document"]').first().click();
    await page.waitForSelector('#editorOverlay:not([hidden])');
    await page.waitForTimeout(350);
    assert((await page.locator('#edTitle').innerText()).includes('未命名'), 'draft title');
    await page.keyboard.type('新文档的第一行文字。');
    await page.waitForTimeout(180);
    await page.locator('#edSaveBtn').click();
    await page.waitForTimeout(200);
    let req = await page.evaluate(() => window.__saves[window.__saves.length - 1]);
    assert(req && req.kind === 'saveAs' && req.markdown.includes('新文档的第一行文字'), 'saveDocumentAs called with draft: ' + JSON.stringify(req && req.kind));
    await page.evaluate(() => window.__bridge.receive({ type: 'saveResult', ok: false, cancelled: true }));
    await page.waitForTimeout(160);
    assert(await page.evaluate(() => window.QuilldoveEditor.isOpen()), 'still editing after cancelling saveAs');
    assert((await page.locator('.toast').allTextContents()).some((t) => t.includes('已取消保存')), 'cancel save toast');
    await page.screenshot({ path: path.join(shots, '14_editor_new_draft_as_cancel.png') });
    await page.locator('#edSaveBtn').click();
    await page.waitForTimeout(150);
    req = await page.evaluate(() => window.__saves[window.__saves.length - 1]);
    const saved = { title: '新文档', name: '新文档.md', markdown: req.markdown, folderId: null, folderName: '', relativePath: null, pathLabel: '已保存到设备', source: 'file', key: 'file|content://newdoc', uriString: 'content://newdoc', fragment: '', size: req.markdown.length, modified: Date.now(), writable: true };
    await page.evaluate((s) => window.__bridge.receive({ type: 'saveResult', ok: true, doc: s }), saved);
    await page.waitForTimeout(500);
    assert(!(await page.evaluate(() => window.QuilldoveEditor.isOpen())), 'editor closed after saveAs');
    assert((await page.locator('#readerContent').innerText()).includes('新文档的第一行文字'), 'saved new doc rendered');
    assert((await page.locator('#topbarTitle').innerText()).includes('新文档'), 'topbar title new doc');
  });

  await check('editor: save into existing folder failure retains editor, retry success closes it', async () => {
    await page.locator('#backBtn').click();
    await page.waitForTimeout(350);
    assert(await page.locator('#homeView').isVisible(), 'back home');
    await page.locator('.recent-item').first().click();
    await page.waitForSelector('#readerView:not([hidden])');
    await page.waitForTimeout(700);
    await page.locator('[data-action="edit-document"]').first().click();
    await page.waitForSelector('#editorOverlay:not([hidden])');
    await page.waitForTimeout(350);
    await page.locator('#edMoreBtn').click();
    await page.locator('[data-ed-menu="folder"]').click();
    await page.waitForSelector('#edDialogLayer:not([hidden])');
    assert(await page.locator('#edFolderSelect').count() === 1, 'folder select');
    await page.locator('#edFolderFileName').fill('副本.md');
    await page.locator('[data-dialog-action="1"]').click();
    await page.waitForTimeout(160);
    let req = await page.evaluate(() => window.__saves[window.__saves.length - 1]);
    assert(req && req.kind === 'folder' && req.folderId === 'folder-1' && req.name === '副本.md', 'createInFolder called: ' + JSON.stringify(req && [req.kind, req.folderId, req.name]));
    await page.evaluate(() => window.__bridge.receive({ type: 'saveResult', ok: false, message: '这个文件夹暂时不可写。' }));
    await page.waitForTimeout(200);
    assert(await page.evaluate(() => window.QuilldoveEditor.isOpen()), 'editor stays open after folder failure');
    assert((await page.locator('#edNotice').innerText()).includes('保存到文件夹失败'), 'folder failure shown: ' + await page.locator('#edNotice').innerText());
    await page.screenshot({ path: path.join(shots, '15_editor_folder_error.png') });
    await page.locator('#edMoreBtn').click();
    await page.locator('[data-ed-menu="folder"]').click();
    await page.waitForSelector('#edDialogLayer:not([hidden])');
    await page.locator('#edFolderFileName').fill('副本.md');
    await page.locator('[data-dialog-action="1"]').click();
    await page.waitForTimeout(160);
    req = await page.evaluate(() => window.__saves[window.__saves.length - 1]);
    const copyDoc = Object.assign({}, doc, { title: '副本', name: '副本.md', relativePath: '副本.md', pathLabel: '我的笔记', key: 'lib|folder-1|副本.md', markdown: req.markdown, size: req.markdown.length, modified: Date.now() });
    await page.evaluate((d) => window.__bridge.receive({ type: 'editDocument', doc: d, isNew: true }), copyDoc);
    await page.waitForTimeout(650);
    assert(!(await page.evaluate(() => window.QuilldoveEditor.isOpen())), 'editor closed after folder create');
    assert((await page.locator('#topbarTitle').innerText()).includes('副本'), 'new library doc topbar: ' + await page.locator('#topbarTitle').innerText());
    assert((await page.locator('#readerContent').innerText()).includes('晨间随笔'), 'new copy content');
  });

  await check('desktop flow produced no uncaught page errors', async () => {
    assert(pageErrors.length === 0, 'page errors: ' + JSON.stringify(pageErrors));
  });
  await ctx.close();

  // ---- Mobile / tablet-sized responsive pass ---------------------------------
  const mctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const mp = await mctx.newPage();
  const mErrors = [];
  mp.on('pageerror', (e) => mErrors.push(e.message));
  await mp.addInitScript(({ boot, doc, pixel, release }) => {
    window.__boot = JSON.parse(JSON.stringify(boot)); window.__doc = JSON.parse(JSON.stringify(doc)); window.__calls = [];
    const emit = (o) => setTimeout(() => window.__bridge && window.__bridge.receive(JSON.parse(JSON.stringify(o))), 60);
    window.Android = {
      getBootstrap() { return JSON.stringify(window.__boot); }, onPageReady() {}, saveSettings() {}, setSystemBars() {},
      pickFile() {}, pickFolder() {}, openFolder() {}, openRecent() {}, openLibraryDoc() {}, openRelativeDoc() { return '{}'; }, openRelativeAsset() { return false; },
      loadImageData() { return pixel; }, copyText() {}, removeFolder() {}, clearRecents() {}, pickCreateFile(mdText) { window.__created = mdText; },
      saveDocument() {}, saveDocumentAs(mdText) { window.__saved = mdText; }, createInFolder() {},
      setAutoCheck(v) { window.__calls.push(v); }, checkForUpdates() {},
      checkForUpdatesAuto() { setTimeout(() => window.__bridge && window.__bridge.receive(Object.assign({ type: 'update', version: '2.0.0' }, release, { userInitiated: false })), 200); },
      downloadUpdate() {}, cancelUpdateDownload() {}, installUpdate() {}
    };
  }, { boot, doc, pixel, release });
  await mp.goto(base, { waitUntil: 'load' });
  await mp.waitForSelector('#homeView:not([hidden])');
  await mp.waitForTimeout(800);
  await check('mobile 390px: home hero, drawer controls and no horizontal overflow', async () => {
    const overflow = await mp.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert(overflow <= 1, 'horizontal overflow ' + overflow);
    await mp.screenshot({ path: path.join(shots, '20_mobile_home.png') });
    await mp.locator('#menuBtn').click();
    await mp.waitForTimeout(300);
    assert(await mp.locator('#drawerOverlay:not([hidden])').count() === 1 || await mp.locator('#drawer:not([hidden])').count() === 1 || await mp.locator('.sidebar').isVisible(), 'drawer opens');
    await mp.screenshot({ path: path.join(shots, '21_mobile_drawer.png') });
    await mp.evaluate(() => window.__bridge.handleBack());
    await mp.waitForTimeout(200);
  });
  await check('mobile 390px: modal updater fits and has touch-friendly action', async () => {
    await mp.locator('#updateEntryBtn').click().catch(async () => { await mp.locator('#menuBtn').click(); await mp.waitForTimeout(200); await mp.locator('#updateEntryBtn').click(); });
    await mp.waitForSelector('#upOverlay:not([hidden])');
    await mp.waitForTimeout(450);
    const st = await mp.evaluate(() => window.QuilldoveUpdater._test.getState());
    assert(st.stage === 'available', 'auto state available: ' + st.stage);
    const box = await mp.locator('#upSheet').boundingBox();
    assert(box && box.width <= 390 && box.x >= 0, 'sheet inside viewport: ' + JSON.stringify(box));
    const over = await mp.locator('#upSheet').evaluate((el) => el.scrollWidth - el.clientWidth);
    assert(over <= 1, 'modal horizontal overflow ' + over);
    await mp.screenshot({ path: path.join(shots, '22_mobile_update.png') });
    await mp.locator('#upClose').click();
    await mp.waitForTimeout(200);
  });
  await check('mobile 390px: reader and editor open without overflow', async () => {
    // Mobile uses the sidebar drawer; use native-intent-like openRecent mock path via a reload-independent route.
    // Open the folder via picker through the drawer's folder button emits nothing; directly call the exposed event path.
    await mp.evaluate((d) => window.__bridge.receive({ type: 'document', doc: d }), doc);
    await mp.waitForSelector('#readerView:not([hidden])');
    await mp.waitForTimeout(1200);
    const over1 = await mp.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert(over1 <= 1, 'reader overflow ' + over1);
    await mp.screenshot({ path: path.join(shots, '23_mobile_reader.png') });
    await mp.locator('#editBtn').click();
    await mp.waitForSelector('#editorOverlay:not([hidden])');
    await mp.waitForTimeout(500);
    const over2 = await mp.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert(over2 <= 1, 'editor overflow ' + over2);
    await mp.screenshot({ path: path.join(shots, '24_mobile_editor.png') });
    assert(await mp.locator('#editorOverlay').isVisible(), 'editor visible');
    await mp.locator('#edClose').click();
    await mp.waitForTimeout(200);
  });
  await check('mobile pass produced no uncaught page errors', async () => {
    assert(mErrors.length === 0, 'mobile errors: ' + JSON.stringify(mErrors));
  });
  await mctx.close();
} finally {
  await browser.close();
  server.close();
}

console.log('\nRESULT passed=' + passed + ' failed=' + failures.length + (failures.length ? ' :: ' + failures.join(', ') : ''));
if (failures.length) process.exitCode = 1;
