// Local profile (nickname + avatar) smoke test.
// Run: node profile-smoke.mjs  (requires Edge/Chrome + playwright-core, same as smoke.mjs)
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
  if (!file.startsWith(web) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end('not found'); return; }
  res.writeHead(200, { 'content-type': mime[path.extname(file)] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;

// Old settings shape: no `profile` key at all (backward compatibility).
const boot = {
  version: '2.0.0', autoCheck: true, repo: 'Oscolligraph/quilldove',
  settings: { theme: 'light', accent: '#B54832', fontSize: 17, fontFamily: 'serif', language: 'zh-CN' },
  folders: [],
  recents: []
};
const PNG_1X1 = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl8nQAAAABJRU5ErkJggg==', 'base64');
const MAX_AVATAR_CHARS = 300 * 1024;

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

let passed = 0;
const failures = [];
async function check(name, fn) {
  try { await fn(); console.log('PASS ' + name); passed += 1; }
  catch (err) { console.log('FAIL ' + name + ' :: ' + (err && err.stack || err)); failures.push(name); }
}
function assert(cond, message) { if (!cond) throw new Error(message || 'assertion failed'); }

function mockInitScript({ boot }) {
  const clone = (o) => JSON.parse(JSON.stringify(o));
  window.__bootSeed = clone(boot);
  window.__saves = [];
  window.__calls = [];
  window.__requests = [];
  const currentBoot = () => {
    const raw = sessionStorage.getItem('__profile_boot');
    if (raw) { try { return JSON.parse(raw); } catch (e) { /* fall through */ } }
    return clone(window.__bootSeed);
  };
  window.__currentBoot = currentBoot;
  window.Android = {
    getBootstrap() { window.__bridgeAvailable = true; return JSON.stringify(currentBoot()); },
    onPageReady() { window.__calls.push(['onPageReady']); },
    getLanguage() { return currentBoot().settings.language || 'zh-CN'; },
    saveSettings(json) {
      const s = JSON.parse(json);
      window.__saves.push(s);
      window.__calls.push(['saveSettings']);
      const b = currentBoot();
      b.settings = s;
      sessionStorage.setItem('__profile_boot', JSON.stringify(b));
    },
    setSystemBars() {}, setAutoCheck() {}, checkForUpdatesAuto() { window.__calls.push(['checkForUpdatesAuto']); }, checkForUpdates() {},
    copyText() {}, pickFile() {}, pickFolder() {}, openFolder() {}, openRecent() {}, openLibraryDoc() {},
    openRelativeDoc() { return '{}'; }, openRelativeAsset() { return false; }, loadImageData() { return ''; },
    removeFolder() {}, clearRecents() {}, pickCreateFile() {}, saveDocument() {}, saveDocumentAs() {}, createInFolder() {},
    downloadUpdate() {}, cancelUpdateDownload() {}, installUpdate() {}, startExport() {}, goBack() {},
  };
}

try {
  // ------------------------------------------------------------------ desktop
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  const pageErrors = [];
  const requests = [];
  page.on('pageerror', (err) => pageErrors.push('pageerror: ' + err.message));
  page.on('console', (m) => { if (m.type() === 'error') pageErrors.push('console: ' + m.text()); });
  page.on('request', (r) => { const u = r.url(); if (!u.startsWith(base) && !u.startsWith('data:') && !u.startsWith('blob:')) requests.push(u); });
  await page.addInitScript(mockInitScript, { boot });

  const homeReady = async () => {
    await page.waitForSelector('#homeView:not([hidden])');
    await page.waitForTimeout(300);
  };
  const savedSettings = () => page.evaluate(() => {
    const arr = window.__saves;
    return arr.length ? arr[arr.length - 1] : null;
  });
  const savedCount = () => page.evaluate(() => window.__saves.length);
  const profile = () => page.evaluate(() => window.__quilldove.getSettings().profile);
  const openProfile = async () => {
    await page.locator('#profileCard').click();
    await page.waitForSelector('#profileOverlay:not([hidden])');
    await page.waitForTimeout(120);
  };
  const cardState = () => page.evaluate(() => {
    const card = document.getElementById('profileCard');
    const avatar = document.getElementById('profileCardAvatar');
    const img = avatar.querySelector('img');
    return {
      name: document.getElementById('profileCardName').textContent,
      badge: img ? '' : (avatar.querySelector('.profile-avatar-char') || {}).textContent || '',
      imgSrc: img ? img.getAttribute('src') : '',
      imgRound: img ? getComputedStyle(img).borderRadius : '',
      cardLabel: card.getAttribute('aria-label'),
      cardTitle: card.getAttribute('title'),
      sub: card.querySelector('.profile-card-sub').textContent,
      overlayHidden: document.getElementById('profileOverlay').hidden,
    };
  });
  const previewState = () => page.evaluate(() => {
    const p = document.getElementById('profileAvatarPreview');
    const img = p.querySelector('img');
    return {
      badge: img ? '' : (p.querySelector('.profile-avatar-char') || {}).textContent || '',
      imgSrc: img ? img.getAttribute('src') : '',
      imgRound: img ? getComputedStyle(img).borderRadius : '',
      role: p.getAttribute('role'),
      label: p.getAttribute('aria-label'),
      clearDisabled: document.getElementById('profileClearAvatar').disabled,
      errorHidden: document.getElementById('profileAvatarError').hidden,
      errorText: document.getElementById('profileAvatarError').textContent,
    };
  });
  const waitPreviewImage = async () => {
    await page.waitForFunction(() => {
      const el = document.querySelector('#profileAvatarPreview img');
      const btn = document.getElementById('profilePickAvatar');
      return !!el && !btn.disabled;
    });
  };
  const closeAppearance = async () => {
    await page.locator('#appearanceOverlay button[data-action="close-sheet"]').last().click();
    await page.waitForSelector('#appearanceOverlay', { state: 'hidden' });
  };
  const pickLanguage = async (code) => {
    await page.locator(`[data-action="set-language"][data-language="${code}"]`).click();
    await page.waitForTimeout(350);
  };

  await page.goto(base, { waitUntil: 'load' });
  await homeReady();

  await check('profile: legacy settings without profile load with localized default card', async () => {
    const card = await cardState();
    assert(card.name === '本地用户', 'default nickname: ' + card.name);
    assert(card.badge === '本', 'default badge: ' + card.badge);
    assert(card.imgSrc === '', 'no default image');
    assert(card.sub === '本地资料，仅保存在此设备', 'subtitle: ' + card.sub);
    assert(card.cardLabel === '编辑个人资料：本地用户', 'card aria-label: ' + card.cardLabel);
    assert(card.cardTitle === '编辑个人资料', 'card title: ' + card.cardTitle);
    assert(card.overlayHidden === true, 'overlay hidden initially');
    const st = await page.evaluate(() => window.__quilldove.getSettings());
    assert(st.profile && st.profile.nickname === '' && st.profile.avatarDataUrl === '', 'normalized empty profile: ' + JSON.stringify(st.profile));
    assert(st.theme === 'light' && st.accent === '#B54832' && st.fontSize === 17 && st.fontFamily === 'serif' && st.language === 'zh-CN', 'existing settings preserved');
    await page.screenshot({ path: path.join(shots, 'profile_01_default_zh.png') });
  });

  await check('profile: dialog opens with focus, previews nickname, trims and saves without losing other settings', async () => {
    await openProfile();
    const focused = await page.evaluate(() => document.activeElement && document.activeElement.id);
    assert(focused === 'profileNicknameInput', 'nickname input focused, got ' + focused);
    assert(await page.locator('#profileNicknameInput').inputValue() === '', 'empty nickname input for default');
    let pv = await previewState();
    assert(pv.badge === '本' && pv.imgSrc === '', 'preview default badge: ' + JSON.stringify(pv));
    assert(pv.clearDisabled === true, 'clear disabled with default avatar');
    await page.locator('#profileNicknameInput').fill('  阿墨  ');
    pv = await previewState();
    assert(pv.badge === '阿', 'preview follows nickname initial: ' + pv.badge);
    const before = await savedCount();
    await page.locator('#profileSaveBtn').click();
    await page.waitForSelector('#profileOverlay', { state: 'hidden' });
    await page.waitForTimeout(120);
    assert(await savedCount() === before + 1, 'one saveSettings call');
    const saved = await savedSettings();
    assert(saved.profile.nickname === '阿墨', 'trimmed nickname saved: ' + JSON.stringify(saved.profile));
    assert(saved.profile.avatarDataUrl === '', 'empty avatar saved');
    assert(saved.theme === 'light' && saved.accent === '#B54832' && saved.fontSize === 17 && saved.fontFamily === 'serif' && saved.language === 'zh-CN', 'other settings kept: ' + JSON.stringify(saved));
    const card = await cardState();
    assert(card.name === '阿墨' && card.badge === '阿', 'card updated immediately: ' + JSON.stringify(card));
    assert(card.cardLabel === '编辑个人资料：阿墨', 'card aria-label updated: ' + card.cardLabel);
    assert((await page.locator('.toast').allTextContents()).some((t) => t.includes('已保存本地资料')), 'save toast');
  });

  await check('profile: cancel, Escape, backdrop and back discard edits without writing', async () => {
    const before = await savedCount();
    await openProfile();
    await page.locator('#profileNicknameInput').fill('临时名字');
    assert((await previewState()).badge === '临', 'draft preview while typing');
    await page.locator('#profileCancelBtn').click();
    await page.waitForSelector('#profileOverlay', { state: 'hidden' });
    let card = await cardState();
    assert(card.name === '阿墨' && card.badge === '阿', 'cancel keeps saved profile: ' + JSON.stringify(card));
    assert(await savedCount() === before, 'cancel does not call saveSettings');

    await openProfile();
    assert(await page.locator('#profileNicknameInput').inputValue() === '阿墨', 'reopened dialog resets to saved nickname');
    await page.locator('#profileNicknameInput').fill('丢弃一');
    await page.keyboard.press('Escape');
    await page.waitForSelector('#profileOverlay', { state: 'hidden' });
    card = await cardState();
    assert(card.name === '阿墨', 'Escape keeps saved profile');
    assert(await savedCount() === before, 'Escape does not call saveSettings');

    await openProfile();
    await page.locator('#profileNicknameInput').fill('丢弃二');
    await page.locator('#profileOverlay .overlay-backdrop').click({ position: { x: 8, y: 8 } });
    await page.waitForSelector('#profileOverlay', { state: 'hidden' });
    assert((await cardState()).name === '阿墨', 'backdrop click keeps saved profile');

    await openProfile();
    await page.locator('#profileNicknameInput').fill('丢弃三');
    const handled = await page.evaluate(() => window.__quilldove.handleBack());
    assert(handled === 'handled', 'hardware back handled by profile overlay: ' + handled);
    await page.waitForSelector('#profileOverlay', { state: 'hidden' });
    assert((await cardState()).name === '阿墨', 'back keeps saved profile');
    assert(await savedCount() === before, 'no save during cancelled edits');
  });

  await check('profile: saved nickname survives reload alongside existing settings', async () => {
    const before = await savedCount();
    await page.reload({ waitUntil: 'load' });
    await homeReady();
    const card = await cardState();
    assert(card.name === '阿墨' && card.badge === '阿', 'reloaded card: ' + JSON.stringify(card));
    const st = await page.evaluate(() => window.__quilldove.getSettings());
    assert(st.theme === 'light' && st.accent === '#B54832' && st.fontSize === 17 && st.fontFamily === 'serif' && st.language === 'zh-CN', 'other settings after reload: ' + JSON.stringify(st));
    assert(st.profile.nickname === '阿墨' && st.profile.avatarDataUrl === '', 'profile after reload: ' + JSON.stringify(st.profile));
    assert(before >= 1, 'sanity');
  });

  let jpegDataUrl = '';
  await check('profile: JPEG avatar is rasterized to a bounded JPEG data URL, cancelled then saved and persisted', async () => {
    jpegDataUrl = await page.evaluate(() => {
      const c = document.createElement('canvas');
      c.width = 40; c.height = 24;
      const g = c.getContext('2d');
      const grad = g.createLinearGradient(0, 0, 40, 24);
      grad.addColorStop(0, '#e7684f'); grad.addColorStop(0.5, '#f3efe6'); grad.addColorStop(1, '#2a6b8a');
      g.fillStyle = grad; g.fillRect(0, 0, 40, 24);
      g.fillStyle = '#ffffff'; g.fillRect(16, 6, 8, 12);
      return c.toDataURL('image/jpeg', 0.92);
    });
    const jpegBuf = Buffer.from(jpegDataUrl.split(',')[1], 'base64');

    await openProfile();
    const before = await savedCount();
    await page.locator('#profileAvatarInput').setInputFiles({ name: 'avatar.jpg', mimeType: 'image/jpeg', buffer: jpegBuf });
    await waitPreviewImage();
    let pv = await previewState();
    assert(pv.imgSrc.startsWith('data:image/jpeg;base64,'), 'preview is jpeg data URL: ' + pv.imgSrc.slice(0, 40));
    assert(pv.imgSrc.length <= MAX_AVATAR_CHARS, 'preview under cap: ' + pv.imgSrc.length);
    assert(pv.imgRound === '50%', 'preview circular crop: ' + pv.imgRound);
    assert(pv.clearDisabled === false, 'clear enabled after choosing avatar');
    assert(pv.errorHidden === true, 'no inline error on valid image');
    await page.locator('#profileCancelBtn').click();
    await page.waitForSelector('#profileOverlay', { state: 'hidden' });
    let card = await cardState();
    assert(card.imgSrc === '' && card.badge === '阿', 'cancel keeps default avatar: ' + JSON.stringify(card));
    assert(await savedCount() === before, 'cancel does not persist chosen avatar');

    await openProfile();
    await page.locator('#profileAvatarInput').setInputFiles({ name: 'avatar.jpg', mimeType: 'image/jpeg', buffer: jpegBuf });
    await waitPreviewImage();
    pv = await previewState();
    assert((await page.locator('#profileAvatarPreview img').evaluate((el) => [el.naturalWidth, el.naturalHeight])).join('x') === '160x160', 'decoded avatar should be 160x160');
    await page.locator('#profileSaveBtn').click();
    await page.waitForSelector('#profileOverlay', { state: 'hidden' });
    await page.waitForTimeout(120);
    const saved = await savedSettings();
    assert(saved.profile.nickname === '阿墨', 'nickname kept with avatar: ' + JSON.stringify(saved.profile));
    assert(saved.profile.avatarDataUrl === pv.imgSrc, 'saved avatar matches preview');
    assert(saved.profile.avatarDataUrl.startsWith('data:image/jpeg;base64,'), 'saved avatar is JPEG');
    assert(saved.profile.avatarDataUrl.length <= MAX_AVATAR_CHARS, 'saved avatar under 300 KB cap: ' + saved.profile.avatarDataUrl.length);
    assert(saved.theme === 'light' && saved.accent === '#B54832' && saved.fontSize === 17 && saved.fontFamily === 'serif' && saved.language === 'zh-CN', 'other settings kept with avatar');
    card = await cardState();
    assert(card.imgSrc === saved.profile.avatarDataUrl, 'card avatar updated from saved profile');
    assert(card.imgRound === '50%', 'card avatar circular crop: ' + card.imgRound);
    assert(card.badge === '', 'no letter badge while custom avatar set');

    await page.reload({ waitUntil: 'load' });
    await homeReady();
    card = await cardState();
    assert(card.name === '阿墨' && card.imgSrc === saved.profile.avatarDataUrl, 'avatar persisted across reload');
    assert(card.sub === '本地资料，仅保存在此设备', 'subtitle kept after reload');
  });

  await check('profile: PNG input becomes a JPEG raster (never raw SVG); clear restores the default badge', async () => {
    await openProfile();
    await page.locator('#profileAvatarInput').setInputFiles({ name: 'tiny.png', mimeType: 'image/png', buffer: PNG_1X1 });
    await page.waitForFunction(() => {
      const el = document.querySelector('#profileAvatarPreview img');
      const btn = document.getElementById('profilePickAvatar');
      return !!el && !btn.disabled && el.src.includes('data:image/jpeg');
    });
    const pv = await previewState();
    assert(pv.imgSrc.startsWith('data:image/jpeg;base64,'), 'PNG rasterized to JPEG data URL: ' + pv.imgSrc.slice(0, 40));
    assert(!pv.imgSrc.startsWith('data:image/svg'), 'never SVG');
    assert(pv.imgSrc.length <= MAX_AVATAR_CHARS, 'PNG raster under cap: ' + pv.imgSrc.length);
    await page.locator('#profileSaveBtn').click();
    await page.waitForSelector('#profileOverlay', { state: 'hidden' });
    await page.waitForTimeout(120);
    let saved = await savedSettings();
    assert(saved.profile.avatarDataUrl === pv.imgSrc, 'rasterized PNG saved');
    assert(saved.profile.nickname === '阿墨', 'nickname preserved');

    // Reject SVG and corrupt bytes while the saved avatar is still in place.
    await openProfile();
    const before = await savedCount();
    await page.locator('#profileAvatarInput').setInputFiles({
      name: 'evil.svg', mimeType: 'image/svg+xml',
      buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16"><script>window.__profileXss = 1;</script><rect width="16" height="16" fill="red"/></svg>'),
    });
    await page.waitForFunction(() => !document.getElementById('profileAvatarError').hidden);
    let err = await previewState();
    assert(err.errorText.includes('请选择图片文件'), 'SVG rejected with friendly error: ' + err.errorText);
    assert(err.imgSrc === saved.profile.avatarDataUrl, 'draft avatar unchanged by rejected SVG');
    assert(await page.evaluate(() => typeof window.__profileXss === 'undefined'), 'SVG script never executed');

    await page.locator('#profileAvatarInput').setInputFiles({ name: 'broken.png', mimeType: 'image/png', buffer: Buffer.from('this is not a png') });
    await page.waitForFunction(() => {
      const el = document.getElementById('profileAvatarError');
      return !el.hidden && el.textContent.includes('无法读取');
    });
    err = await previewState();
    assert(err.errorText.includes('无法读取这张图片'), 'corrupt image error: ' + err.errorText);
    assert(err.imgSrc === saved.profile.avatarDataUrl, 'draft avatar unchanged by corrupt image');
    assert(await savedCount() === before, 'no save for rejected files');
    await page.screenshot({ path: path.join(shots, 'profile_02_error_zh.png') });

    // Clear then save -> default initial badge derived from the saved nickname.
    await page.locator('#profileClearAvatar').click();
    let pv2 = await previewState();
    assert(pv2.badge === '阿' && pv2.imgSrc === '', 'clear shows nickname initial: ' + JSON.stringify(pv2));
    assert(pv2.clearDisabled === true, 'clear disabled after clearing');
    await page.locator('#profileSaveBtn').click();
    await page.waitForSelector('#profileOverlay', { state: 'hidden' });
    await page.waitForTimeout(120);
    saved = await savedSettings();
    assert(saved.profile.avatarDataUrl === '' && saved.profile.nickname === '阿墨', 'cleared avatar saved as empty string: ' + JSON.stringify(saved.profile));
    const card = await cardState();
    assert(card.imgSrc === '' && card.badge === '阿', 'card restored to default badge: ' + JSON.stringify(card));
    await page.reload({ waitUntil: 'load' });
    await homeReady();
    const after = await cardState();
    assert(after.imgSrc === '' && after.badge === '阿' && after.name === '阿墨', 'cleared avatar persists after reload: ' + JSON.stringify(after));
  });

  await check('profile: switching to English keeps the user nickname and localizes every profile string', async () => {
    await page.locator('[data-action="open-appearance"]:visible').first().click();
    await page.waitForSelector('#appearanceOverlay:not([hidden])');
    await pickLanguage('en');
    await page.waitForTimeout(200);
    await closeAppearance();
    let card = await cardState();
    assert(card.name === '阿墨', 'user nickname is not translated: ' + card.name);
    assert(card.badge === '阿', 'initial badge stays 阿: ' + card.badge);
    assert(card.sub === 'Local profile, stored only on this device', 'English subtitle: ' + card.sub);
    assert(card.cardLabel === 'Edit profile: 阿墨', 'English card aria-label: ' + card.cardLabel);
    assert(card.cardTitle === 'Edit profile', 'English card title: ' + card.cardTitle);
    await openProfile();
    const dialog = page.locator('#profileDialog');
    const text = await dialog.innerText();
    assert(text.includes('Profile') && text.includes('Avatar'), 'English heading/labels: ' + text.slice(0, 200));
    assert(text.includes('Choose local image') && text.includes('Use default avatar'), 'English picker buttons');
    assert(text.includes('Nickname') && text.includes('Cancel') && text.includes('Save'), 'English nickname/actions');
    assert(text.includes('Your profile is stored only on this device') && text.includes('nothing is uploaded'), 'English privacy intro');
    assert(text.includes('The image is cropped and saved only on this device'), 'English avatar hint');
    assert(text.includes('Up to 24 characters. Leave blank to use the default nickname.'), 'English nickname hint');
    assert(await page.locator('#profileNicknameInput').getAttribute('placeholder') === 'Leave blank to use the default nickname', 'English placeholder');
    assert(await page.locator('#profileNicknameInput').inputValue() === '阿墨', 'nickname input untouched by language switch');
    assert(await page.locator('#profileCloseBtn').getAttribute('aria-label') === 'Close profile', 'English close aria-label');
    assert(await page.locator('#profileAvatarPreview').getAttribute('aria-label') === 'Avatar preview', 'English preview aria-label');
    assert((await page.locator('#profilePickLabel').innerText()) === 'Choose local image', 'English pick label');
    assert((await page.evaluate(() => window.QI18n.getMissing())).length === 0, 'no missing English translations: ' + JSON.stringify(await page.evaluate(() => window.QI18n.getMissing())));
    await page.screenshot({ path: path.join(shots, 'profile_03_en_desktop.png') });
    await page.locator('#profileCancelBtn').click();
    await page.waitForSelector('#profileOverlay', { state: 'hidden' });
  });

  await check('profile: empty nickname falls back to the localized default and follows later language switches', async () => {
    await openProfile();
    await page.locator('#profileNicknameInput').fill('   ');
    await page.locator('#profileSaveBtn').click();
    await page.waitForSelector('#profileOverlay', { state: 'hidden' });
    await page.waitForTimeout(120);
    let saved = await savedSettings();
    assert(saved.profile.nickname === '' && saved.profile.avatarDataUrl === '', 'blank nickname stored as empty: ' + JSON.stringify(saved.profile));
    assert(saved.language === 'en', 'English language kept while saving profile');
    let card = await cardState();
    assert(card.name === 'Local user' && card.badge === 'L', 'English default nickname/badge: ' + JSON.stringify(card));
    assert(card.cardLabel === 'Edit profile: Local user', 'English default aria-label: ' + card.cardLabel);

    // Default nickname follows a language switch without any profile write.
    await page.locator('[data-action="open-appearance"]:visible').first().click();
    await page.waitForSelector('#appearanceOverlay:not([hidden])');
    await pickLanguage('zh-CN');
    await page.waitForTimeout(200);
    await closeAppearance();
    card = await cardState();
    assert(card.name === '本地用户' && card.badge === '本', 'Chinese default after switch: ' + JSON.stringify(card));
    assert(card.sub === '本地资料，仅保存在此设备', 'Chinese subtitle after switch: ' + card.sub);
    assert(card.cardLabel === '编辑个人资料：本地用户', 'Chinese aria-label after switch: ' + card.cardLabel);
    assert((await page.evaluate(() => window.QI18n.getMissing())).length === 0, 'no missing translations after returning to Chinese');

    await page.reload({ waitUntil: 'load' });
    await homeReady();
    card = await cardState();
    assert(card.name === '本地用户' && card.badge === '本', 'empty nickname + zh locale persists after reload: ' + JSON.stringify(card));

    // Explicit nickname is stored raw and survives language switches untranslated.
    await page.locator('[data-action="open-appearance"]:visible').first().click();
    await page.waitForSelector('#appearanceOverlay:not([hidden])');
    await pickLanguage('en');
    await page.waitForTimeout(200);
    await closeAppearance();
    await openProfile();
    await page.locator('#profileNicknameInput').fill('  Ada Lovelace  ');
    await page.locator('#profileSaveBtn').click();
    await page.waitForSelector('#profileOverlay', { state: 'hidden' });
    await page.waitForTimeout(120);
    saved = await savedSettings();
    assert(saved.profile.nickname === 'Ada Lovelace', 'user nickname saved as typed (trimmed): ' + JSON.stringify(saved.profile));
    card = await cardState();
    assert(card.name === 'Ada Lovelace' && card.badge === 'A', 'English user nickname and initial: ' + JSON.stringify(card));
    await page.reload({ waitUntil: 'load' });
    await homeReady();
    card = await cardState();
    assert(card.name === 'Ada Lovelace' && card.badge === 'A', 'user nickname persists after reload: ' + JSON.stringify(card));
  });

  await check('profile: desktop sidebar card and dialog fit without horizontal overflow', async () => {
    const layout = await page.evaluate(() => {
      const card = document.getElementById('profileCard');
      const sidebar = document.querySelector('.sidebar');
      const cardBox = card.getBoundingClientRect();
      const sideBox = sidebar.getBoundingClientRect();
      const nameEl = document.getElementById('profileCardName');
      const scroll = document.querySelector('.side-scroll');
      return {
        cardOverflow: card.scrollWidth - card.clientWidth,
        nameOverflow: nameEl.scrollWidth - nameEl.clientWidth,
        cardInSidebar: cardBox.left >= sideBox.left - 0.5 && cardBox.right <= sideBox.right + 0.5,
        cardTopInView: cardBox.top >= 0 && cardBox.bottom <= window.innerHeight + 0.5,
        cardHeight: cardBox.height,
        sideScrollWidth: scroll ? scroll.scrollWidth - scroll.clientWidth : 0,
      };
    });
    assert(layout.cardOverflow <= 1, 'card horizontal overflow: ' + JSON.stringify(layout));
    assert(layout.nameOverflow <= 1, 'card name should ellipsize: ' + JSON.stringify(layout));
    assert(layout.cardInSidebar && layout.cardTopInView, 'card inside sidebar/viewport: ' + JSON.stringify(layout));
    assert(layout.sideScrollWidth <= 1, 'sidebar scroll horizontal overflow: ' + JSON.stringify(layout));
    assert(layout.cardHeight >= 40, 'card touch/click height: ' + layout.cardHeight);

    await openProfile();
    await page.waitForTimeout(260);
    const sheet = await page.evaluate(() => {
      const dialog = document.getElementById('profileDialog');
      const box = dialog.getBoundingClientRect();
      const body = dialog.querySelector('.sheet-body');
      return {
        box: { x: box.x, y: box.y, w: box.width, h: box.height, bottom: box.bottom, right: box.right },
        dialogOverflow: dialog.scrollWidth - dialog.clientWidth,
        bodyOverflow: body.scrollWidth - body.clientWidth,
        vw: window.innerWidth, vh: window.innerHeight,
      };
    });
    assert(sheet.box.w <= 520.5 && sheet.box.x >= 0 && sheet.box.right <= sheet.vw + 0.5, 'dialog width/position: ' + JSON.stringify(sheet));
    assert(sheet.box.y >= 0 && sheet.box.bottom <= sheet.vh + 0.5, 'dialog vertical fit: ' + JSON.stringify(sheet));
    assert(sheet.dialogOverflow <= 1 && sheet.bodyOverflow <= 1, 'dialog horizontal overflow: ' + JSON.stringify(sheet));
    await page.screenshot({ path: path.join(shots, 'profile_04_desktop_dialog_en.png') });
    await page.keyboard.press('Escape');
    await page.waitForSelector('#profileOverlay', { state: 'hidden' });
  });

  await check('profile: no external network requests and no page/console errors during desktop flows', async () => {
    assert(requests.length === 0, 'unexpected external requests: ' + JSON.stringify(requests));
    const nav = await page.evaluate(() => performance.getEntriesByType('resource').map((r) => r.name).filter((n) => !n.startsWith(location.origin) && !n.startsWith('data:') && !n.startsWith('blob:')));
    assert(nav.length === 0, 'unexpected external resources: ' + JSON.stringify(nav));
    assert(pageErrors.length === 0, 'page/console errors: ' + JSON.stringify(pageErrors));
  });
  await ctx.close();

  // ------------------------------------------------------------------- mobile
  const mctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const mp = await mctx.newPage();
  const mErrors = [];
  mp.on('pageerror', (e) => mErrors.push('pageerror: ' + e.message));
  mp.on('console', (m) => { if (m.type() === 'error') mErrors.push('console: ' + m.text()); });
  await mp.addInitScript(mockInitScript, { boot });
  await mp.goto(base, { waitUntil: 'load' });
  await mp.waitForSelector('#homeView:not([hidden])');
  await mp.waitForTimeout(400);

  await check('profile mobile 390px: drawer card opens the sheet, fits the viewport and saves avatar + nickname', async () => {
    const overflow = await mp.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert(overflow <= 1, 'home horizontal overflow ' + overflow);
    await mp.locator('#menuBtn').click();
    await mp.waitForTimeout(320);
    assert(await mp.locator('#profileCard').isVisible(), 'profile card visible in mobile drawer');
    const cardBox = await mp.locator('#profileCard').boundingBox();
    assert(cardBox && cardBox.x >= 0 && cardBox.x + cardBox.width <= 390 + 0.5, 'card fits viewport: ' + JSON.stringify(cardBox));
    await mp.screenshot({ path: path.join(shots, 'profile_05_mobile_drawer.png') });
    await mp.locator('#profileCard').click();
    await mp.waitForSelector('#profileOverlay:not([hidden])');
    await mp.waitForTimeout(360);
    const state = await mp.evaluate(() => {
      const dialog = document.getElementById('profileDialog');
      const box = dialog.getBoundingClientRect();
      const body = dialog.querySelector('.sheet-body');
      const sidebar = document.querySelector('.sidebar');
      return {
        box: { x: box.x, y: box.y, w: box.width, h: box.height, bottom: box.bottom, right: box.right },
        overflow: dialog.scrollWidth - dialog.clientWidth,
        bodyOverflow: body.scrollWidth - body.clientWidth,
        bodyScrollable: body.scrollHeight > body.clientHeight,
        drawerOpen: sidebar.classList.contains('open'),
        vw: window.innerWidth, vh: window.innerHeight,
        pageOverflow: document.documentElement.scrollWidth - window.innerWidth,
      };
    });
    assert(state.box.x >= -0.5 && state.box.right <= state.vw + 0.5, 'mobile sheet horizontal fit: ' + JSON.stringify(state));
    assert(state.box.bottom <= state.vh + 0.5 && state.box.y >= -0.5, 'mobile sheet vertical fit: ' + JSON.stringify(state));
    assert(state.overflow <= 1 && state.bodyOverflow <= 1, 'mobile dialog content overflow: ' + JSON.stringify(state));
    assert(state.pageOverflow <= 1, 'page horizontal overflow with overlay open: ' + JSON.stringify(state));
    assert(state.drawerOpen === false, 'drawer closed behind the profile sheet');
    const touchTargets = await mp.evaluate(() => {
      const ids = ['profilePickAvatar', 'profileClearAvatar', 'profileCancelBtn', 'profileSaveBtn', 'profileCloseBtn'];
      const out = {};
      ids.forEach((id) => { const el = document.getElementById(id); const r = el.getBoundingClientRect(); out[id] = [Math.round(r.width), Math.round(r.height), r.left >= 0 && r.right <= window.innerWidth + 0.5]; });
      return out;
    });
    Object.keys(touchTargets).forEach((id) => {
      const [w, h, inside] = touchTargets[id];
      assert(w >= 32 && h >= 32 && inside, 'touch target too small/outside for ' + id + ': ' + JSON.stringify(touchTargets[id]));
    });
    await mp.screenshot({ path: path.join(shots, 'profile_06_mobile_sheet.png') });

    const buf = await mp.evaluate(() => {
      const c = document.createElement('canvas'); c.width = 32; c.height = 32;
      const g = c.getContext('2d'); g.fillStyle = '#4f8f6b'; g.fillRect(0, 0, 32, 32); g.fillStyle = '#f5efe2'; g.beginPath(); g.arc(16, 16, 8, 0, Math.PI * 2); g.fill();
      return c.toDataURL('image/jpeg', 0.9).split(',')[1];
    });
    await mp.locator('#profileNicknameInput').fill('移动用户');
    await mp.locator('#profileAvatarInput').setInputFiles({ name: 'm.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(buf, 'base64') });
    await mp.waitForFunction(() => {
      const el = document.querySelector('#profileAvatarPreview img');
      const btn = document.getElementById('profilePickAvatar');
      return !!el && !btn.disabled;
    });
    await mp.locator('#profileSaveBtn').click();
    await mp.waitForSelector('#profileOverlay', { state: 'hidden' });
    await mp.waitForTimeout(150);
    const card = await mp.evaluate(() => {
      const avatar = document.getElementById('profileCardAvatar');
      const img = avatar.querySelector('img');
      return { name: document.getElementById('profileCardName').textContent, img: img ? img.getAttribute('src') : '', hidden: !!img && img.hidden };
    });
    assert(card.name === '移动用户' && card.img.startsWith('data:image/jpeg;base64,') && card.img.length <= MAX_AVATAR_CHARS, 'mobile saved card: ' + JSON.stringify({ name: card.name, imgLen: card.img.length }));
    const saved = await mp.evaluate(() => { const a = window.__saves; return a.length ? a[a.length - 1] : null; });
    assert(saved.profile.nickname === '移动用户' && saved.profile.avatarDataUrl === card.img, 'mobile saved profile matches card');
    await mp.screenshot({ path: path.join(shots, 'profile_07_mobile_home_after.png') });

    // Drawer card reflects the saved avatar too.
    await mp.locator('#menuBtn').click();
    await mp.waitForTimeout(320);
    const drawerImg = await mp.locator('#profileCardAvatar img').getAttribute('src');
    assert(drawerImg === saved.profile.avatarDataUrl, 'drawer card avatar updated');
    await mp.screenshot({ path: path.join(shots, 'profile_08_mobile_drawer_after.png') });
  });

  await check('profile mobile 390px: no uncaught page errors', async () => {
    assert(mErrors.length === 0, 'mobile errors: ' + JSON.stringify(mErrors));
  });
  await mctx.close();
} finally {
  await browser.close();
  await new Promise((resolve) => server.close(resolve));
}

console.log('\nRESULT passed=' + passed + ' failed=' + failures.length);
if (failures.length) { console.log('FAILED: ' + failures.join(' | ')); process.exitCode = 1; }
