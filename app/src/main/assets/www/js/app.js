/* Quilldove · 本地优先的 Markdown 读写工具 */
(function () {
  'use strict';

  // ---------------------------------------------------------------------------
  // Constants & state
  // ---------------------------------------------------------------------------

  const NATIVE = !!(window.Android && typeof window.Android.getBootstrap === 'function');
  const APP_TITLE = 'Quilldove';
  const APP_VERSION = '2.4.0';
  const THEME_STORAGE = 'quilldove_settings';
  const WELCOME_STORAGE = 'quilldove_welcomed';

  const DEFAULT_SETTINGS = Object.freeze({
    theme: 'system',
    accent: '#B44B36',
    fontSize: 17,
    fontFamily: 'serif',
    language: 'zh-CN'
  });

  const ACCENT_PRESETS = [
    { name: '陶土', value: '#B44B36' },
    { name: '琥珀', value: '#99651F' },
    { name: '苔绿', value: '#5B7C4A' },
    { name: '松石', value: '#2A7C77' },
    { name: '群青', value: '#435F9E' },
    { name: '绛紫', value: '#805C97' }
  ];

  const I18N = window.QI18n || null;

  function T(source, vars) {
    return I18N ? I18N.t(source, vars) : source;
  }

  function normalizedLanguage(value) {
    return I18N ? I18N.normalizeLanguage(value) : (value === 'en' ? 'en' : 'zh-CN');
  }

  const LIGHT_TOKENS = Object.freeze({
    '--bg': '#F4F0E7',
    '--surface': '#FAF7F1',
    '--surface-raised': '#FFFCF6',
    '--surface-muted': '#EDE7DB',
    '--code-bg': '#EAE3D6',
    '--text': '#22201C',
    '--text-soft': '#5F584E',
    '--text-faint': '#6D6458',
    '--border': '#DDD5C7',
    '--border-soft': '#E8E1D5',
    '--border-strong': '#C8BEAE',
    '--shadow-rgb': '60, 45, 25',
    '--scrim': 'rgba(25, 22, 18, .38)',
    '--danger': '#A7362B'
  });

  const DARK_TOKENS = Object.freeze({
    '--bg': '#121211',
    '--surface': '#1B1A18',
    '--surface-muted': '#161614',
    '--surface-raised': '#242320',
    '--code-bg': '#1F1E1B',
    '--text': '#EDE7DC',
    '--text-soft': '#C3BBAE',
    '--text-faint': '#9C9385',
    '--border': '#37342E',
    '--border-soft': '#2A2824',
    '--border-strong': '#4E483F',
    '--shadow-rgb': '0, 0, 0',
    '--scrim': 'rgba(0, 0, 0, .58)',
    '--danger': '#ED8F80'
  });

  const IMAGE_MISSING_EXTERNAL = 'online';
  const IMAGE_MISSING_LOCAL = 'local';
  const MAX_SEARCH_MATCHES = 500;
  const MAX_DOC_SIZE = 8 * 1024 * 1024;

  let settings = Object.assign({}, DEFAULT_SETTINGS);
  let els = {};
  let md = null;
  let purify = null;
  let markdownEngine = null;
  let persistTimer = 0;
  let toastTimer = 0;
  let scrollRaf = 0;
  let searchTimer = 0;
  let mermaidSeq = 0;
  let mermaidPromise = null;
  let mermaidQueue = Promise.resolve();
  let mermaidRefreshTimer = 0;
  let diagramSeq = 0;
  let loadingTimer = 0;

  const state = {
    view: 'home',
    folders: [],
    recents: [],
    activeFolder: null,
    activeFolderDocs: [],
    currentDoc: null,
    readerReturnView: 'home',
    pendingOpenReturn: 'home',
    pickFolderReturn: 'home',
    matchName: '',
    scroll: { home: 0, folder: 0 },
    outline: [],
    headingsActive: null,
    docRunId: 0,
    docMetaTimer: 0,
    notices: new Map(),
    imageIssues: { external: 0, local: 0 },
    mermaidBlocks: [],
    mermaidErrors: 0,
    currentMermaidKey: '',
    search: { open: false, query: '', matches: [], current: -1, total: 0 },
    overlays: { drawer: false, outline: false, sheet: false, confirm: false, lightbox: false, diagram: false },
    customOpen: false,
    confirmAction: null,
    focusReturn: null,
    loading: false,
    diagram: { open: false, zoom: 1, baseWidth: 360, svg: null, originalWidth: 0 },
    autoCheck: true,
    editorReturnView: 'home',
    lastThemeKey: '',
    moreOpen: false
  };

  // ---------------------------------------------------------------------------
  // Small helpers
  // ---------------------------------------------------------------------------

  function $(id) { return document.getElementById(id); }

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function iconSvg(name, className) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('class', className || 'icon');
    svg.setAttribute('aria-hidden', 'true');
    const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
    use.setAttribute('href', '#' + name);
    svg.appendChild(use);
    return svg;
  }

  function iconHtml(name) {
    return '<svg class="icon" aria-hidden="true"><use href="#' + name + '"></use></svg>';
  }

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function pad2(n) {
    return String(n).padStart(2, '0');
  }

  function safeDecode(value) {
    try { return decodeURIComponent(value); } catch (err) { return value; }
  }

  function escapeHtml(value) {
    return String(value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatNumber(n) {
    const value = Math.max(0, Math.round(n));
    if (I18N && I18N.getLanguage() === 'en' && typeof Intl !== 'undefined' && Intl.NumberFormat) {
      try { return new Intl.NumberFormat(I18N.locale()).format(value); } catch (err) { /* fall through */ }
    }
    return String(value).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }

  function formatBytes(bytes) {
    const n = Number(bytes) || 0;
    if (n < 1024) return n + ' B';
    if (n < 1024 * 1024) return (n / 1024).toFixed(n < 10240 ? 1 : 0) + ' KB';
    return (n / 1024 / 1024).toFixed(1) + ' MB';
  }

  function timestampMs(modified) {
    const n = Number(modified);
    if (!isFinite(n) || n <= 0) return 0;
    return n < 1e11 ? n * 1000 : n;
  }

  function formatDay(modified) {
    const ms = timestampMs(modified);
    if (!ms) return '';
    const d = new Date(ms);
    if (isNaN(d.getTime())) return '';
    if (I18N && I18N.getLanguage() === 'en') {
      try {
        return new Intl.DateTimeFormat(I18N.locale(), { year: 'numeric', month: 'short', day: 'numeric' }).format(d);
      } catch (err) {
        return (d.getMonth() + 1) + '/' + d.getDate() + '/' + d.getFullYear();
      }
    }
    return d.getFullYear() + '年' + (d.getMonth() + 1) + '月' + d.getDate() + '日';
  }

  function stripExt(name) {
    return String(name || '').replace(/\.[^./\\]+$/, '');
  }

  function isMarkdownName(name) {
    return /\.(md|markdown|mdown|mkd)$/i.test(String(name || ''));
  }

  function sourceLabel(source) {
    if (source === 'library') return T('文件夹');
    if (source === 'file') return T('本地文件');
    if (source === 'share') return T('分享文本');
    return T('本地文档');
  }

  function localizeStoredLabel(value) {
    // AppStore stores these two native-generated recents labels verbatim. Translate only the
    // exact sentinel values at display time, so a language switch also refreshes old history rows.
    if (value === '单文件' || value === '分享导入') return T(value);
    return value;
  }

  function displayTitle(doc) {
    if (!doc) return T('未命名文档');
    const title = (doc.title || stripExt(doc.name) || '').trim();
    return title || T('未命名文档');
  }

  function dirnameOf(relPath) {
    if (!relPath) return '';
    const s = String(relPath).replace(/\\/g, '/');
    const idx = s.lastIndexOf('/');
    return idx > 0 ? s.slice(0, idx) : '';
  }

  function resolveRelativePath(baseDir, rawPath) {
    let p = String(rawPath || '').replace(/\\/g, '/');
    if (!p) return baseDir || '';
    const parts = [];
    if (!p.startsWith('/')) {
      for (const seg of String(baseDir || '').split('/')) {
        if (seg) parts.push(seg);
      }
    }
    for (const seg of p.split('/')) {
      if (!seg || seg === '.') continue;
      if (seg === '..') {
        if (!parts.length) return null;
        parts.pop();
      } else {
        parts.push(seg);
      }
    }
    const joined = parts.join('/');
    if (!joined || joined.indexOf('\0') >= 0) return null;
    return joined;
  }

  // ---------------------------------------------------------------------------
  // Colour utilities (hex / hsl / contrast)
  // ---------------------------------------------------------------------------

  function normalizeHex(value) {
    if (typeof value !== 'string') return null;
    let s = value.trim();
    if (!s) return null;
    if (s[0] !== '#') s = '#' + s;
    if (/^#[0-9a-fA-F]{3}$/.test(s)) {
      s = '#' + s[1] + s[1] + s[2] + s[2] + s[3] + s[3];
    }
    if (!/^#[0-9a-fA-F]{6}$/.test(s)) return null;
    return s.toUpperCase();
  }

  function hexToRgb(hex) {
    const s = normalizeHex(hex) || '#000000';
    return {
      r: parseInt(s.slice(1, 3), 16),
      g: parseInt(s.slice(3, 5), 16),
      b: parseInt(s.slice(5, 7), 16)
    };
  }

  function rgbToHex(rgb) {
    const c = (v) => clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0').toUpperCase();
    return '#' + c(rgb.r) + c(rgb.g) + c(rgb.b);
  }

  function mixRgb(a, b, t) {
    return {
      r: a.r + (b.r - a.r) * t,
      g: a.g + (b.g - a.g) * t,
      b: a.b + (b.b - a.b) * t
    };
  }

  function mixHex(aHex, bHex, t) {
    return rgbToHex(mixRgb(hexToRgb(aHex), hexToRgb(bHex), t));
  }

  function rgbToHsl(rgb) {
    const r = rgb.r / 255, g = rgb.g / 255, b = rgb.b / 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    const l = (max + min) / 2;
    let h = 0, s = 0;
    if (max !== min) {
      const d = max - min;
      s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
      switch (max) {
        case r: h = (g - b) / d + (g < b ? 6 : 0); break;
        case g: h = (b - r) / d + 2; break;
        default: h = (r - g) / d + 4; break;
      }
      h *= 60;
    }
    return { h: Math.round(h), s: Math.round(s * 100), l: Math.round(l * 100) };
  }

  function hslToRgb(h, s, l) {
    h = ((Number(h) % 360) + 360) % 360;
    s = clamp(Number(s), 0, 100) / 100;
    l = clamp(Number(l), 0, 100) / 100;
    const c = (1 - Math.abs(2 * l - 1)) * s;
    const x = c * (1 - Math.abs((h / 60) % 2 - 1));
    const m = l - c / 2;
    let r = 0, g = 0, b = 0;
    if (h < 60) { r = c; g = x; }
    else if (h < 120) { r = x; g = c; }
    else if (h < 180) { g = c; b = x; }
    else if (h < 240) { g = x; b = c; }
    else if (h < 300) { r = x; b = c; }
    else { r = c; b = x; }
    return { r: Math.round((r + m) * 255), g: Math.round((g + m) * 255), b: Math.round((b + m) * 255) };
  }

  function hslToHex(h, s, l) {
    return rgbToHex(hslToRgb(h, s, l));
  }

  function relativeLuminance(rgb) {
    const f = (v) => {
      const c = v / 255;
      return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
    };
    return 0.2126 * f(rgb.r) + 0.7152 * f(rgb.g) + 0.0722 * f(rgb.b);
  }

  function contrastRatio(a, b) {
    const la = relativeLuminance(a), lb = relativeLuminance(b);
    const hi = Math.max(la, lb), lo = Math.min(la, lb);
    return (hi + 0.05) / (lo + 0.05);
  }

  function contrastText(bgHex) {
    const bg = hexToRgb(bgHex);
    const white = { r: 255, g: 255, b: 255 };
    const ink = { r: 24, g: 22, b: 19 };
    return contrastRatio(bg, white) >= contrastRatio(bg, ink) ? '#FFFFFF' : '#181613';
  }

  function readableAccent(rawHex, surfaceHex, dark) {
    const surface = hexToRgb(surfaceHex);
    let current = hexToRgb(rawHex);
    if (contrastRatio(current, surface) >= 4.6) return rgbToHex(current);
    const target = dark ? { r: 255, g: 250, b: 242 } : { r: 24, g: 18, b: 13 };
    for (let i = 1; i <= 40; i++) {
      const mixed = mixRgb(current, target, i / 40);
      if (contrastRatio(mixed, surface) >= 4.6) return rgbToHex(mixed);
    }
    return rgbToHex(target);
  }

  function normalizeSettings(raw) {
    const src = raw && typeof raw === 'object' ? raw : {};
    const theme = (src.theme === 'light' || src.theme === 'dark' || src.theme === 'system') ? src.theme : DEFAULT_SETTINGS.theme;
    const accent = normalizeHex(src.accent) || DEFAULT_SETTINGS.accent;
    let fontSize = Number(src.fontSize);
    if (!isFinite(fontSize)) fontSize = DEFAULT_SETTINGS.fontSize;
    fontSize = clamp(Math.round(fontSize), 14, 24);
    const fontFamily = src.fontFamily === 'sans' ? 'sans' : 'serif';
    const language = normalizedLanguage(src.language);
    const profile = (window.QuilldoveProfile && typeof window.QuilldoveProfile.normalizeProfile === 'function')
      ? window.QuilldoveProfile.normalizeProfile(src.profile)
      : { nickname: '', avatarDataUrl: '' };
    return { theme: theme, accent: accent, fontSize: fontSize, fontFamily: fontFamily, language: language, profile: profile };
  }

  // ---------------------------------------------------------------------------
  // Theme, settings and system bars
  // ---------------------------------------------------------------------------

  let mediaDark = null;
  let systemDark = null;

  // 原生 uiMode 才是跟随系统模式的唯一真源：部分系统 WebView 的
  // prefers-color-scheme 会滞后或停留在旧值，因此 App 内优先使用桥接值，
  // 仅在无桥的浏览器预览中退回 matchMedia。
  function readNativeSystemTheme() {
    if (!NATIVE) return null;
    const raw = bridgeCall('getSystemTheme');
    if (raw === 'dark') return true;
    if (raw === 'light') return false;
    return null;
  }

  function systemThemeDark() {
    if (typeof systemDark === 'boolean') return systemDark;
    return !!(mediaDark && mediaDark.matches);
  }

  function applySystemThemeValue(value) {
    let next = null;
    if (value === 'dark' || value === true) next = true;
    else if (value === 'light' || value === false) next = false;
    if (next === null || next === systemDark) return;
    systemDark = next;
    if (settings.theme !== 'system') return;
    const oldKey = state.lastThemeKey;
    applyVisualSettings();
    syncAppearanceUI();
    afterThemeChange(oldKey);
  }

  function effectiveTheme() {
    if (settings.theme === 'system') return systemThemeDark() ? 'dark' : 'light';
    return settings.theme === 'dark' ? 'dark' : 'light';
  }

  function themeKey() {
    return effectiveTheme() + '|' + settings.accent;
  }

  function applyVisualSettings() {
    const actual = effectiveTheme();
    const tokens = actual === 'dark' ? DARK_TOKENS : LIGHT_TOKENS;
    const surface = tokens['--surface'];
    const raw = settings.accent;
    const accentRgb = hexToRgb(raw);
    const root = document.documentElement;
    Object.keys(tokens).forEach((key) => root.style.setProperty(key, tokens[key]));
    root.style.setProperty('--accent', raw);
    root.style.setProperty('--accent-fg', contrastText(raw));
    root.style.setProperty('--accent-text', readableAccent(raw, surface, actual === 'dark'));
    root.style.setProperty('--accent-soft', 'rgba(' + accentRgb.r + ',' + accentRgb.g + ',' + accentRgb.b + ',' + (actual === 'dark' ? 0.18 : 0.11) + ')');
    root.style.setProperty('--accent-soft-strong', 'rgba(' + accentRgb.r + ',' + accentRgb.g + ',' + accentRgb.b + ',' + (actual === 'dark' ? 0.30 : 0.22) + ')');
    root.style.setProperty('--accent-line', 'rgba(' + accentRgb.r + ',' + accentRgb.g + ',' + accentRgb.b + ',' + (actual === 'dark' ? 0.52 : 0.42) + ')');
    root.style.setProperty('--reader-font-size', settings.fontSize + 'px');
    root.style.setProperty('--reader-line-height', settings.fontFamily === 'sans' ? '1.8' : '1.86');
    root.style.colorScheme = actual;
    document.body.dataset.theme = actual;
    document.body.dataset.font = settings.fontFamily;
    const meta = $('metaTheme');
    if (meta) meta.setAttribute('content', tokens['--bg']);
    updateThemeButton();
    if (window.Android && typeof window.Android.setSystemBars === 'function') {
      try { window.Android.setSystemBars(actual === 'dark' ? 'dark' : 'light', tokens['--bg']); } catch (err) { /* ignore bridge errors */ }
    }
    state.lastThemeKey = actual + '|' + raw;
  }

  function updateThemeButton() {
    if (!els.themeBtn) return;
    const actual = effectiveTheme();
    const use = $('themeIconUse');
    if (use) use.setAttribute('href', actual === 'dark' ? '#i-sun' : '#i-moon');
    const label = actual === 'dark' ? T('切换到浅色模式') : T('切换到深色模式');
    els.themeBtn.setAttribute('aria-label', label);
    els.themeBtn.setAttribute('title', label);
  }

  function persistSettingsNow() {
    if (persistTimer) { clearTimeout(persistTimer); persistTimer = 0; }
    const json = JSON.stringify(settings);
    try {
      if (NATIVE) {
        if (typeof window.Android.saveSettings === 'function') window.Android.saveSettings(json);
      } else {
        localStorage.setItem(THEME_STORAGE, json);
      }
    } catch (err) {
      // Saving preferences failing should never break reading.
      console.warn('settings save failed', err);
    }
  }

  function schedulePersistSettings() {
    if (persistTimer) clearTimeout(persistTimer);
    persistTimer = setTimeout(persistSettingsNow, 140);
  }

  function afterThemeChange(oldKey) {
    if (themeKey() !== oldKey) scheduleMermaidThemeRefresh();
  }

  function refreshLanguageUI() {
    if (I18N) I18N.setLanguage(settings.language);
    buildSwatches();
    updateThemeButton();
    renderSidebar();
    renderHome();
    if (state.view === 'folder') {
      renderFolder();
    } else if (state.view === 'reader' && state.currentDoc) {
      const top = els.readerView ? els.readerView.scrollTop : 0;
      const activeHeading = state.headingsActive;
      const searchOpen = state.search.open;
      const searchQuery = searchOpen && els.searchInput ? els.searchInput.value : '';
      const searchCurrent = state.search.current;
      renderReader(state.currentDoc);
      if (activeHeading && state.outline.some(function (entry) { return entry.id === activeHeading; })) {
        state.headingsActive = activeHeading;
        updateOutlineActive();
      }
      if (searchOpen) {
        if (els.searchBar) els.searchBar.hidden = false;
        state.search.open = true;
        document.body.classList.add('search-open');
        if (els.searchInput) els.searchInput.value = searchQuery;
        runSearch(searchQuery);
        if (state.search.matches.length && searchCurrent >= 0) {
          setCurrentSearchMatch(Math.min(searchCurrent, state.search.matches.length - 1), false);
        }
      }
      if (els.readerView) els.readerView.scrollTop = top;
      updateReaderScrollUI();
    }
    updateTopbar();
    syncAppearanceUI();
    ['QuilldoveEditor', 'QuilldoveUpdater', 'QuilldoveExportUI'].forEach(function (name) {
      const mod = window[name];
      if (mod && typeof mod.onLanguageChange === 'function') {
        try { mod.onLanguageChange(settings.language); } catch (err) { console.error(name + ' language refresh failed', err); }
      }
    });
  }

  function applySettingsPatch(patch, opts) {
    opts = opts || {};
    const oldKey = themeKey();
    const oldLanguage = settings.language;
    settings = normalizeSettings(Object.assign({}, settings, patch));
    applyVisualSettings();
    if (oldLanguage !== settings.language) refreshLanguageUI();
    else syncAppearanceUI(opts.syncOptions || undefined);
    afterThemeChange(oldKey);
    if (opts.persist === 'now') persistSettingsNow();
    else if (opts.persist === 'debounce') schedulePersistSettings();
  }

  function applyServerSettings(raw) {
    const oldKey = themeKey();
    const oldLanguage = settings.language;
    settings = normalizeSettings(raw);
    applyVisualSettings();
    if (oldLanguage !== settings.language) refreshLanguageUI();
    else syncAppearanceUI();
    afterThemeChange(oldKey);
  }

  function isPresetAccent(hex) {
    return ACCENT_PRESETS.some((p) => p.value === hex);
  }

  function buildSwatches() {
    const wrap = $('accentSwatches');
    if (!wrap) return;
    wrap.replaceChildren();
    ACCENT_PRESETS.forEach((preset) => {
      const btn = el('button', 'swatch-option');
      btn.type = 'button';
      btn.dataset.action = 'select-accent';
      btn.dataset.accent = preset.value;
      const presetName = T(preset.name);
      btn.setAttribute('aria-label', presetName + ' ' + preset.value);
      btn.title = presetName;
      const dot = el('span', 'swatch-dot');
      dot.style.setProperty('--sw', preset.value);
      dot.style.setProperty('--sw-fg', contrastText(preset.value));
      dot.appendChild(iconSvg('i-check'));
      btn.appendChild(dot);
      btn.appendChild(el('span', 'swatch-name', presetName));
      wrap.appendChild(btn);
    });
  }

  function setCustomPanel(open) {
    state.customOpen = !!open;
    if (els.customColorPanel) els.customColorPanel.hidden = !state.customOpen;
    if (els.customColorToggle) els.customColorToggle.setAttribute('aria-expanded', state.customOpen ? 'true' : 'false');
  }

  function syncColorSliderValues(hex) {
    const hsl = rgbToHsl(hexToRgb(hex));
    if (els.hueRange) els.hueRange.value = String(hsl.h);
    if (els.satRange) els.satRange.value = String(clamp(hsl.s, 15, 95));
    if (els.lightRange) els.lightRange.value = String(clamp(hsl.l, 22, 72));
    if (els.hueValue) els.hueValue.textContent = hsl.h + '°';
    if (els.satValue) els.satValue.textContent = hsl.s + '%';
    if (els.lightValue) els.lightValue.textContent = hsl.l + '%';
  }

  function syncAppearanceUI(opts) {
    opts = opts || {};
    const syncSliders = opts.sliders !== false;
    const themeBtns = document.querySelectorAll('#themeSegmented [data-theme]');
    themeBtns.forEach((btn) => {
      const selected = btn.dataset.theme === settings.theme;
      btn.classList.toggle('selected', selected);
      btn.setAttribute('aria-pressed', selected ? 'true' : 'false');
    });
    const preset = isPresetAccent(settings.accent);
    const swatches = document.querySelectorAll('#accentSwatches .swatch-option');
    swatches.forEach((btn) => {
      const selected = btn.dataset.accent === settings.accent;
      btn.classList.toggle('selected', selected);
      btn.setAttribute('aria-pressed', selected ? 'true' : 'false');
    });
    if (els.customColorToggle) {
      els.customColorToggle.classList.toggle('is-custom', !preset);
      els.customColorToggle.setAttribute('aria-expanded', state.customOpen ? 'true' : 'false');
    }
    if (els.customColorPanel) els.customColorPanel.hidden = !state.customOpen;
    if (els.customColorHex) els.customColorHex.textContent = settings.accent;
    if (els.customChip) {
      if (preset) els.customChip.style.removeProperty('background');
      else els.customChip.style.background = settings.accent;
    }
    if (syncSliders) {
      syncColorSliderValues(settings.accent);
      if (els.hexInput) {
        els.hexInput.value = settings.accent;
        els.hexInput.classList.remove('invalid');
      }
      if (els.hexPreview) els.hexPreview.style.background = settings.accent;
    }
    if (els.fontSizeValue) els.fontSizeValue.textContent = String(settings.fontSize);
    if (els.fontSizeRange) els.fontSizeRange.value = String(settings.fontSize);
    if (els.fontDec) els.fontDec.disabled = settings.fontSize <= 14;
    if (els.fontInc) els.fontInc.disabled = settings.fontSize >= 24;
    const fontBtns = document.querySelectorAll('#fontSegmented [data-family]');
    fontBtns.forEach((btn) => {
      const selected = btn.dataset.family === settings.fontFamily;
      btn.classList.toggle('selected', selected);
      btn.setAttribute('aria-pressed', selected ? 'true' : 'false');
    });
    const languageBtns = document.querySelectorAll('#languageSegmented [data-language]');
    languageBtns.forEach((btn) => {
      const selected = btn.dataset.language === settings.language;
      btn.classList.toggle('selected', selected);
      btn.setAttribute('aria-pressed', selected ? 'true' : 'false');
    });
  }

  function onColorSliderInput() {
    const h = Number(els.hueRange.value);
    const s = Number(els.satRange.value);
    const l = Number(els.lightRange.value);
    if (els.hueValue) els.hueValue.textContent = h + '°';
    if (els.satValue) els.satValue.textContent = s + '%';
    if (els.lightValue) els.lightValue.textContent = l + '%';
    const hex = hslToHex(h, s, l);
    if (els.hexInput) { els.hexInput.value = hex; els.hexInput.classList.remove('invalid'); }
    if (els.hexPreview) els.hexPreview.style.background = hex;
    applySettingsPatch({ accent: hex }, { syncOptions: { sliders: false }, persist: 'debounce' });
  }

  function applyHexInput(commit) {
    if (!els.hexInput) return;
    const hex = normalizeHex(els.hexInput.value);
    if (!hex) {
      if (commit) {
        els.hexInput.classList.remove('invalid');
        syncAppearanceUI();
        toast(T('请输入 3 位或 6 位十六进制色值，例如 #B44B36。'));
      } else {
        els.hexInput.classList.add('invalid');
      }
      return;
    }
    els.hexInput.classList.remove('invalid');
    const oldKey = themeKey();
    settings = normalizeSettings(Object.assign({}, settings, { accent: hex }));
    applyVisualSettings();
    // Keep the text exactly as the user typed it while they are still editing.
    syncColorSliderValues(hex);
    syncAppearanceUI({ sliders: false });
    if (els.hexPreview) els.hexPreview.style.background = hex;
    afterThemeChange(oldKey);
    if (commit) persistSettingsNow(); else schedulePersistSettings();
  }

  function chooseAccent(hex, opts) {
    const normalized = normalizeHex(hex);
    if (!normalized) return;
    opts = opts || {};
    if (opts.closeCustom) setCustomPanel(false);
    applySettingsPatch({ accent: normalized }, { persist: opts.persist ? 'now' : 'debounce' });
  }

  function adjustFontSize(delta, commit) {
    const next = clamp(settings.fontSize + delta, 14, 24);
    if (next === settings.fontSize) return;
    applySettingsPatch({ fontSize: next }, { persist: commit ? 'now' : 'debounce' });
  }

  function onSystemThemeChange() {
    // App 内由原生 uiMode 事件驱动，WebView 的媒体查询不作为依据。
    if (NATIVE) return;
    if (settings.theme !== 'system') return;
    const oldKey = state.lastThemeKey;
    applyVisualSettings();
    syncAppearanceUI();
    afterThemeChange(oldKey);
  }

  // ---------------------------------------------------------------------------
  // Toast / loading / confirm / drawers
  // ---------------------------------------------------------------------------

  function toast(message, duration) {
    if (!els.toast || !message) return;
    els.toast.textContent = String(message);
    els.toast.hidden = false;
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      els.toast.hidden = true;
      toastTimer = 0;
    }, duration || 2400);
  }

  function showLoading(title, detail) {
    if (!els.loadingOverlay) return;
    els.loadingTitle.textContent = title || T('正在打开');
    els.loadingDetail.textContent = detail || '';
    els.loadingOverlay.hidden = false;
    state.loading = true;
    if (loadingTimer) clearTimeout(loadingTimer);
    loadingTimer = setTimeout(() => {
      if (!state.loading) return;
      hideLoading();
      toast(T('操作用时较长，请重试。'));
    }, 30000);
  }

  function hideLoading() {
    state.loading = false;
    if (loadingTimer) { clearTimeout(loadingTimer); loadingTimer = 0; }
    if (els.loadingOverlay) els.loadingOverlay.hidden = true;
  }

  function openDrawer() {
    if (!els.sidebar) return;
    els.sidebar.classList.add('open');
    els.drawerScrim.hidden = false;
    state.overlays.drawer = true;
  }

  function closeDrawer() {
    if (!els.sidebar) return;
    els.sidebar.classList.remove('open');
    els.drawerScrim.hidden = true;
    state.overlays.drawer = false;
  }

  function closeReaderMore() {
    if (!els.readerMoreMenu || !state.moreOpen) return;
    els.readerMoreMenu.hidden = true;
    if (els.moreBtn) els.moreBtn.setAttribute('aria-expanded', 'false');
    state.moreOpen = false;
  }

  function toggleReaderMore() {
    if (state.view !== 'reader' || !els.readerMoreMenu || !els.moreBtn) return;
    const next = !state.moreOpen;
    els.readerMoreMenu.hidden = !next;
    els.moreBtn.setAttribute('aria-expanded', next ? 'true' : 'false');
    state.moreOpen = next;
    if (next) {
      const first = els.readerMoreMenu.querySelector('[role="menuitem"]');
      if (first) { try { first.focus(); } catch (err) { /* ignore */ } }
    }
  }

  function openConfirm(opts) {
    if (!els.confirmOverlay) return;
    state.confirmAction = typeof opts.onConfirm === 'function' ? opts.onConfirm : null;
    els.confirmTitle.textContent = opts.title || T('请确认');
    els.confirmText.textContent = opts.text || '';
    els.confirmOkBtn.textContent = opts.okLabel || T('确定');
    els.confirmOverlay.hidden = false;
    state.overlays.confirm = true;
    setTimeout(() => { try { els.confirmOkBtn.focus(); } catch (e) { /* ignore */ } }, 30);
  }

  function closeConfirm() {
    els.confirmOverlay.hidden = true;
    state.overlays.confirm = false;
    state.confirmAction = null;
  }

  // ---------------------------------------------------------------------------
  // Native bridge calls
  // ---------------------------------------------------------------------------

  function bridgeCall(method) {
    const args = Array.prototype.slice.call(arguments, 1);
    if (!NATIVE || !window.Android || typeof window.Android[method] !== 'function') return undefined;
    try {
      return window.Android[method].apply(window.Android, args);
    } catch (err) {
      console.warn('bridge call failed: ' + method, err);
      return undefined;
    }
  }

  function requestPickFile() {
    if (NATIVE) {
      state.pendingOpenReturn = 'home';
      bridgeCall('pickFile');
      return;
    }
    openBrowserFilePicker();
  }

  function requestPickFolder() {
    if (state.view === 'folder') state.pickFolderReturn = 'folder';
    else state.pickFolderReturn = 'home';
    state.matchName = '';
    if (!NATIVE) {
      toast(T('浏览器预览暂不支持读取文件夹，请在Quilldove App 中使用。'));
      return;
    }
    bridgeCall('pickFolder', '');
  }

  function requestOpenFolder(folderId) {
    if (!folderId) return;
    const folder = state.folders.find((f) => f.id === folderId);
    closeDrawer();
    if (!NATIVE) { toast(T('请在Quilldove App 中打开本地文件夹。')); return; }
    showLoading(T('正在打开文件夹'), folder ? folder.name : '');
    bridgeCall('openFolder', folderId);
  }

  function requestOpenRecent(key) {
    if (!key) return;
    closeDrawer();
    if (!NATIVE) { toast(T('请在Quilldove App 中使用。')); return; }
    state.pendingOpenReturn = 'home';
    showLoading(T('正在打开文档'), T('正在从本地读取…'));
    bridgeCall('openRecent', key);
  }

  function requestOpenLibraryDoc(folderId, relativePath, title) {
    if (!folderId || !relativePath) return;
    if (!NATIVE) { toast(T('请在Quilldove App 中使用。')); return; }
    state.pendingOpenReturn = 'folder';
    showLoading(T('正在打开文档'), title || relativePath);
    bridgeCall('openLibraryDoc', folderId, relativePath);
  }

  function askRemoveFolder(folderId) {
    const folder = state.folders.find((f) => f.id === folderId);
    if (!folder) return;
    openConfirm({
      title: T('移除“{name}”？', { name: folder.name }),
      text: T('只会从Quilldove的书架中移除这个文件夹，不会删除设备上的任何文件。'),
      okLabel: T('移除'),
      onConfirm: function () {
        showLoading(T('正在移除文件夹'), folder.name);
        state.pendingBootstrapToast = T('已从书架移除文件夹。');
        bridgeCall('removeFolder', folder.id);
      }
    });
  }

  function askClearRecents() {
    if (!state.recents.length) return;
    openConfirm({
      title: T('清空阅读记录？'),
      text: T('最近阅读列表会被清空，本机上的文档、文件夹和阅读设置都不会受到影响。'),
      okLabel: T('清空'),
      onConfirm: function () {
        showLoading(T('正在清空阅读记录'), '');
        state.pendingBootstrapToast = T('阅读记录已清空。');
        bridgeCall('clearRecents');
      }
    });
  }

  function hideLoadingAfterEvent() {
    hideLoading();
  }

  function sanitizeFolders(list) {
    if (!Array.isArray(list)) return [];
    const out = [];
    list.forEach((f) => {
      if (!f || typeof f !== 'object' || typeof f.id !== 'string' || !f.id) return;
      out.push({
        id: f.id,
        name: String(f.name || T('未命名文件夹')),
        count: Math.max(0, Number(f.count) || 0)
      });
    });
    return out;
  }

  function sanitizeRecents(list) {
    if (!Array.isArray(list)) return [];
    const out = [];
    list.forEach((r) => {
      if (!r || typeof r !== 'object' || typeof r.key !== 'string' || !r.key) return;
      out.push({
        key: r.key,
        title: String(r.title || stripExt(r.name) || T('未命名文档')),
        name: String(r.name || ''),
        source: ['library', 'file', 'share'].indexOf(r.source) >= 0 ? r.source : 'file',
        folderId: typeof r.folderId === 'string' ? r.folderId : null,
        folderName: typeof r.folderName === 'string' ? r.folderName : '',
        relativePath: typeof r.relativePath === 'string' ? r.relativePath : null,
        pathLabel: String(r.pathLabel || ''),
        size: Number(r.size) || 0,
        modified: Number(r.modified) || 0,
        openedAt: Number(r.openedAt) || 0
      });
    });
    return out;
  }

  function applyBootstrapData(data) {
    if (!data || typeof data !== 'object') return;
    if (typeof data.autoCheck === 'boolean') state.autoCheck = data.autoCheck;
    if (data.settings && typeof data.settings === 'object') applyServerSettings(data.settings);
    if (Array.isArray(data.folders)) state.folders = sanitizeFolders(data.folders);
    if (Array.isArray(data.recents)) state.recents = sanitizeRecents(data.recents);
    if (state.activeFolder) {
      const fresh = state.folders.find((f) => f.id === state.activeFolder.id);
      if (fresh) state.activeFolder = fresh;
      else {
        state.activeFolder = null;
        state.activeFolderDocs = [];
      }
    }
    renderHome();
    renderSidebar();
    if (state.view === 'folder') {
      if (state.activeFolder) renderFolder();
      else switchView('home', { resetScroll: false });
    }
    if (window.QuilldoveUpdater && typeof window.QuilldoveUpdater.onBootstrap === 'function') {
      try { window.QuilldoveUpdater.onBootstrap(); } catch (err) { /* optional module */ }
    }
  }

  // ---------------------------------------------------------------------------
  // Sidebar / home / folder views
  // ---------------------------------------------------------------------------

  function sideEmpty(text) {
    return el('div', 'side-empty', text);
  }

  function shortPathLabel(r) {
    if (r.pathLabel) return localizeStoredLabel(r.pathLabel);
    if (r.folderName) return r.folderName;
    return sourceLabel(r.source);
  }

  function recentMeta(r) {
    const day = formatDay(r.modified || r.openedAt);
    return sourceLabel(r.source) + (day ? ' · ' + day : '');
  }

  function renderSidebar() {
    if (!els.sideRecents || !els.sideFolders) return;
    const currentDoc = state.currentDoc;
    const activeFolderId = state.view === 'folder' && state.activeFolder ? state.activeFolder.id
      : (state.view === 'reader' && currentDoc && currentDoc.folderId ? currentDoc.folderId : null);
    els.sideRecents.replaceChildren();
    if (!state.recents.length) {
      els.sideRecents.appendChild(sideEmpty(T('还没有阅读记录')));
    } else {
      state.recents.slice(0, 6).forEach((r) => {
        const btn = el('button', 'side-item');
        btn.type = 'button';
        btn.dataset.action = 'open-recent';
        btn.dataset.key = r.key;
        btn.title = shortPathLabel(r);
        const active = state.view === 'reader' && currentDoc && currentDoc.key && currentDoc.key === r.key;
        if (active) btn.classList.add('active');
        btn.appendChild(iconSvg('i-file-text'));
        const text = el('span', 'side-item-text');
        text.appendChild(el('span', 'side-item-title', r.title || stripExt(r.name) || T('未命名文档')));
        text.appendChild(el('span', 'side-item-sub', shortPathLabel(r)));
        btn.appendChild(text);
        els.sideRecents.appendChild(btn);
      });
    }
    els.sideFolders.replaceChildren();
    if (!state.folders.length) {
      els.sideFolders.appendChild(sideEmpty(T('还没有添加文件夹')));
    } else {
      state.folders.forEach((f) => {
        const btn = el('button', 'side-item');
        btn.type = 'button';
        btn.dataset.action = 'open-folder';
        btn.dataset.folder = f.id;
        btn.title = f.name;
        if (activeFolderId && f.id === activeFolderId) btn.classList.add('active');
        btn.appendChild(iconSvg('i-folder'));
        const text = el('span', 'side-item-text');
        text.appendChild(el('span', 'side-item-title', f.name));
        text.appendChild(el('span', 'side-item-sub', T('{n} 篇文档', { n: f.count || 0 })));
        btn.appendChild(text);
        els.sideFolders.appendChild(btn);
      });
    }
    if (window.QuilldoveProfile && typeof window.QuilldoveProfile.refresh === 'function') {
      try { window.QuilldoveProfile.refresh(); } catch (err) { console.error('profile refresh failed', err); }
    }
  }

  function updateWelcomeText(hasData) {
    const welcome = els.welcomeCard;
    if (!welcome) return;
    const heading = welcome.querySelector('.welcome-head h2');
    if (!heading) return;
    let seen = false;
    try { seen = localStorage.getItem(WELCOME_STORAGE) === '1'; } catch (e) { seen = true; }
    if (!seen && !hasData) {
      heading.textContent = T('欢迎使用Quilldove。');
      try { localStorage.setItem(WELCOME_STORAGE, '1'); } catch (e) { /* ignore */ }
    } else {
      heading.textContent = T('该有的都有，其余的都没有。');
    }
  }

  function renderHome() {
    if (!els.homeView) return;
    const recents = state.recents;
    const folders = state.folders;
    const hasData = recents.length > 0 || folders.length > 0;
    els.recentsSection.hidden = recents.length === 0;
    els.foldersSection.hidden = folders.length === 0;
    els.welcomeCard.hidden = hasData;
    els.folderCount.textContent = folders.length ? T('{n} 个文件夹', { n: folders.length }) : '';
    els.recentList.replaceChildren();
    recents.forEach((r) => {
      const btn = el('button', 'recent-item');
      btn.type = 'button';
      btn.dataset.action = 'open-recent';
      btn.dataset.key = r.key;
      btn.title = shortPathLabel(r);
      const icon = el('span', 'recent-icon');
      icon.appendChild(iconSvg(r.source === 'library' ? 'i-book-open' : 'i-file-text'));
      btn.appendChild(icon);
      const info = el('span', 'recent-info');
      info.appendChild(el('span', 'recent-title', r.title || stripExt(r.name) || T('未命名文档')));
      info.appendChild(el('span', 'recent-meta', recentMeta(r)));
      btn.appendChild(info);
      btn.appendChild(iconSvg('i-chevron-right', 'recent-chevron'));
      els.recentList.appendChild(btn);
    });
    els.folderList.replaceChildren();
    folders.forEach((f) => {
      const card = el('div', 'folder-card');
      const open = el('button', 'folder-open');
      open.type = 'button';
      open.dataset.action = 'open-folder';
      open.dataset.folder = f.id;
      const icon = el('span', 'folder-icon');
      icon.appendChild(iconSvg('i-folder'));
      open.appendChild(icon);
      const info = el('span', 'folder-info');
      info.appendChild(el('span', 'folder-name', f.name));
      info.appendChild(el('span', 'folder-sub', f.count > 0 ? T('{n} 篇文档', { n: f.count }) : T('空文件夹')));
      open.appendChild(info);
      card.appendChild(open);
      const remove = el('button', 'folder-remove');
      remove.type = 'button';
      remove.dataset.action = 'remove-folder';
      remove.dataset.folder = f.id;
      remove.setAttribute('aria-label', T('移除文件夹 {name}', { name: f.name }));
      remove.title = T('移除文件夹');
      remove.appendChild(iconSvg('i-trash'));
      card.appendChild(remove);
      els.folderList.appendChild(card);
    });
    if (els.welcomeCard && !els.welcomeCard.hidden) updateWelcomeText(false);
  }

  function renderFolder() {
    if (!els.folderView) return;
    const folder = state.activeFolder;
    if (!folder) return;
    els.folderTitle.textContent = folder.name || T('未命名文件夹');
    const docs = state.activeFolderDocs || [];
    const hasSubdirs = docs.some((d) => d && d.dir);
    if (!docs.length) els.folderSub.textContent = T('仅显示 Markdown 文件 · 可通过右上角添加其他文件夹');
    else els.folderSub.textContent = T('{n} 篇文档', { n: docs.length }) + (hasSubdirs ? ' · ' + T('包含子文件夹') : '');
    els.folderDocList.replaceChildren();
    if (!docs.length) {
      const empty = el('div', 'doc-empty');
      empty.appendChild(el('strong', '', T('这里还没有 Markdown 文档')));
      empty.appendChild(document.createTextNode(T('点击右上角“添加文件夹”，选择包含 .md 文件的文件夹。')));
      els.folderDocList.appendChild(empty);
      return;
    }
    docs.forEach((d, index) => {
      const rel = d.relativePath || d.name || '';
      const title = d.title || stripExt(d.name) || rel;
      const row = el('button', 'doc-row');
      row.type = 'button';
      row.dataset.action = 'open-library-doc';
      row.dataset.folder = folder.id;
      row.dataset.rel = rel;
      row.dataset.title = title;
      row.appendChild(el('span', 'doc-index', pad2(index + 1)));
      const main = el('span', 'doc-row-main');
      main.appendChild(el('span', 'doc-row-title', title));
      const metaParts = [];
      if (d.dir) metaParts.push(d.dir);
      if (d.size !== undefined) metaParts.push(formatBytes(d.size));
      const day = formatDay(d.modified);
      if (day) metaParts.push(day);
      main.appendChild(el('span', 'doc-row-meta', metaParts.join(' · ') || rel));
      row.appendChild(main);
      row.appendChild(iconSvg('i-chevron-right', 'doc-row-chevron'));
      els.folderDocList.appendChild(row);
    });
  }

  // ---------------------------------------------------------------------------
  // Markdown rendering
  // ---------------------------------------------------------------------------

  function initMarkdown() {
    markdownEngine = window.QuilldoveRenderCore.createMarkdownEngine({ taskCheckIcon: function () { return iconSvg('i-check'); } });
    md = markdownEngine.md;
    purify = markdownEngine.purify;
  }

  function preprocessMarkdown(raw) {
    return markdownEngine.preprocessMarkdown(raw);
  }

  function sanitizeMarkdownHtml(html) {
    return markdownEngine.sanitizeMarkdownHtml(html);
  }

  function cleanStylesAndAttributes(root) {
    markdownEngine.cleanStylesAndAttributes(root);
  }

  function makeMermaidBlock(source) {
    const block = el('div', 'mermaid-block');
    block.dataset.diagramId = String(++mermaidSeq);
    block.dataset.state = 'loading';
    const head = el('div', 'mermaid-head');
    head.appendChild(el('span', 'mermaid-lang', 'MERMAID'));
    const openBtn = el('button', 'mermaid-open');
    openBtn.type = 'button';
    openBtn.dataset.action = 'open-diagram';
    openBtn.dataset.diagramId = block.dataset.diagramId;
    openBtn.hidden = true;
    openBtn.appendChild(iconSvg('i-maximize'));
    openBtn.appendChild(el('span', '', T('全屏')));
    head.appendChild(openBtn);
    block.appendChild(head);
    const canvas = el('div', 'mermaid-canvas');
    const loading = el('div', 'mermaid-loading');
    loading.appendChild(el('span', 'spinner small'));
    loading.appendChild(el('span', '', T('正在绘制图表…')));
    canvas.appendChild(loading);
    block.appendChild(canvas);
    block.__mermaidSource = source;
    block.__mermaidJob = 0;
    return block;
  }

  function enhanceContent(root, doc, runId) {
    cleanStylesAndAttributes(root);

    // 1) Mermaid blocks and syntax-highlighted code blocks.
    Array.from(root.querySelectorAll('pre')).forEach((pre) => {
      if (pre.closest('.mermaid-error')) return;
      const code = pre.querySelector('code');
      const isMermaid = pre.classList.contains('md-mermaid-pre') ||
        (pre.children.length <= 1 && code && /(?:^|\s)language-mermaid(?:\s|$)/.test(code.className));
      if (isMermaid) {
        const source = pre.textContent.replace(/\n$/, '');
        const block = makeMermaidBlock(source);
        pre.replaceWith(block);
        state.mermaidBlocks.push(block);
        return;
      }
      const wrapper = el('div', 'code-block');
      const head = el('div', 'code-block-head');
      const lang = pre.dataset.lang || 'TEXT';
      head.appendChild(el('span', 'code-lang', lang));
      const copyBtn = el('button', 'code-copy');
      copyBtn.type = 'button';
      copyBtn.dataset.action = 'copy-code';
      copyBtn.setAttribute('aria-label', T('复制代码'));
      copyBtn.appendChild(iconSvg('i-copy'));
      copyBtn.appendChild(el('span', '', T('复制')));
      head.appendChild(copyBtn);
      wrapper.appendChild(head);
      pre.replaceWith(wrapper);
      wrapper.appendChild(pre);
    });

    // 2) Tables scroll horizontally on narrow screens.
    Array.from(root.querySelectorAll('table')).forEach((table) => {
      if (table.parentElement && table.parentElement.classList.contains('table-wrap')) return;
      const wrap = el('div', 'table-wrap');
      table.replaceWith(wrap);
      wrap.appendChild(table);
    });

    // 3) Heading anchors and outline.
    const usedIds = new Set();
    document.querySelectorAll('[id]').forEach((node) => {
      if (!root.contains(node)) usedIds.add(node.id);
    });
    const outline = [];
    root.querySelectorAll('h1, h2, h3, h4, h5, h6').forEach((heading, index) => {
      let id = heading.id && !usedIds.has(heading.id) ? heading.id : '';
      if (!id) {
        let base = slugifyHeading(heading.textContent) || 'section';
        id = base;
        let n = 2;
        while (usedIds.has(id)) id = base + '-' + (n++);
      }
      heading.id = id;
      usedIds.add(id);
      const text = (heading.textContent || '').replace(/\s+/g, ' ').trim();
      if (text) outline.push({ id: id, text: text, level: Number(heading.tagName.charAt(1)) || 1 });
    });

    // 4) Images: classify block/inline and resolve local sources.
    const ctx = { doc: doc, runId: runId, root: root };
    const images = Array.from(root.querySelectorAll('img'));
    images.forEach((img) => {
      if (isSoleImageInParagraph(img)) {
        img.classList.add('md-image-block');
        const p = img.parentElement;
        if (p && p.tagName === 'P') p.classList.add('md-image-paragraph');
        const a = img.parentElement && img.parentElement.tagName === 'A' ? img.parentElement : null;
        if (a) a.classList.add('md-image-link');
      }
    });
    images.forEach((img) => setupImage(img, ctx));

    return outline;
  }

  function slugifyHeading(text) {
    let s = String(text || '').toLowerCase().trim();
    try { s = s.normalize('NFKC'); } catch (e) { /* ignore */ }
    s = s.replace(/[^\p{L}\p{N}\s_-]/gu, '').trim().replace(/\s+/g, '-');
    return s.slice(0, 64);
  }

  function isSoleImageInParagraph(img) {
    const p = img.parentElement;
    if (!p || p.tagName !== 'P') return false;
    const nodes = Array.from(p.childNodes);
    for (const node of nodes) {
      if (node.nodeType === Node.TEXT_NODE) {
        if (node.nodeValue.trim()) return false;
      } else if (node === img) {
        continue;
      } else if (node.nodeType === Node.ELEMENT_NODE && node.tagName === 'A' && node.children.length === 1 && node.firstElementChild === img) {
        let textOk = true;
        for (const child of Array.from(node.childNodes)) {
          if (child.nodeType === Node.TEXT_NODE && child.nodeValue.trim()) { textOk = false; break; }
        }
        if (!textOk) return false;
      } else {
        return false;
      }
    }
    return true;
  }

  function addImageIssue(kind, ctx) {
    if (state.docRunId !== ctx.runId) return;
    if (kind === IMAGE_MISSING_EXTERNAL) {
      state.imageIssues.external += 1;
      setNotice('external-images', {
        warn: true,
        title: T('在线图片未加载'),
        text: T('{n} 张在线图片不会加载，阅读过程保持完全离线。', { n: state.imageIssues.external })
      });
    } else {
      state.imageIssues.local += 1;
      setNotice('local-images', {
        warn: true,
        title: T('部分图片未能显示'),
        text: T('{n} 张图片无法读取，请确认图片位于已打开的文件夹中。', { n: state.imageIssues.local })
      });
    }
  }

  function replaceImageWithPlaceholder(img, reason, inline, ctx) {
    // During renderReader() the document is enhanced inside an inert
    // <template> fragment (not connected yet). Once it is attached, the
    // fragment has been emptied and isConnected becomes the right check.
    if ((!img.isConnected && !ctx.root.contains(img)) || state.docRunId !== ctx.runId) return;
    const holder = el(inline ? 'span' : 'div', 'image-missing' + (inline ? ' inline' : ''));
    if (inline) {
      holder.appendChild(el('span', '', T('图片不可用')));
      holder.title = reason;
    } else {
      holder.appendChild(iconSvg('i-image'));
      holder.appendChild(el('strong', '', T('图片未能显示')));
      holder.appendChild(el('span', '', reason));
    }
    img.replaceWith(holder);
  }

  function setupImage(img, ctx) {
    const rawSrc = (img.getAttribute('src') || '').trim();
    const inline = !img.classList.contains('md-image-block');
    const originalSrc = rawSrc;
    const finishMissing = function (reason, kind) {
      addImageIssue(kind, ctx);
      replaceImageWithPlaceholder(img, reason, inline, ctx);
    };
    if (!rawSrc) {
      finishMissing(T('图片地址为空'), IMAGE_MISSING_LOCAL);
      return;
    }
    if (/^https?:/i.test(rawSrc) || rawSrc.startsWith('//')) {
      finishMissing(T('在线图片不会加载（应用保持离线）'), IMAGE_MISSING_EXTERNAL);
      return;
    }
    if (/^data:/i.test(rawSrc)) {
      if (!/^data:image\/(png|jpe?g|gif|webp|bmp|avif);/i.test(rawSrc)) {
        finishMissing(T('不支持这种内嵌图片格式'), IMAGE_MISSING_LOCAL);
        return;
      }
      bindImageSource(img, rawSrc, originalSrc, finishMissing, ctx);
      return;
    }
    if (/^[a-z][a-z0-9+.-]*:/i.test(rawSrc)) {
      finishMissing(T('不支持直接读取此图片地址'), IMAGE_MISSING_LOCAL);
      return;
    }
    const doc = ctx.doc;
    const desktopStandalone = NATIVE && document.documentElement.getAttribute('data-desktop') === 'true';
    if (!doc || (!doc.folderId && !desktopStandalone)) {
      finishMissing(T('从文件夹打开文档后才能显示本地图片'), IMAGE_MISSING_LOCAL);
      return;
    }
    let cleanSrc = rawSrc;
    const hashIdx = cleanSrc.indexOf('#');
    if (hashIdx >= 0) cleanSrc = cleanSrc.slice(0, hashIdx);
    const qIdx = cleanSrc.indexOf('?');
    if (qIdx >= 0) cleanSrc = cleanSrc.slice(0, qIdx);
    const decoded = safeDecode(cleanSrc).replace(/\\/g, '/');
    const rel = resolveRelativePath(dirnameOf(doc.relativePath || ''), decoded);
    if (!rel) {
      finishMissing(T('图片路径超出了已打开的文件夹'), IMAGE_MISSING_LOCAL);
      return;
    }
    let dataUrl = '';
    if (NATIVE) dataUrl = String(bridgeCall('loadImageData', doc.folderId || null, rel) || '');
    if (!dataUrl || !/^data:image\//i.test(dataUrl)) {
      finishMissing(T('未找到图片，或无法读取：{path}', { path: rel }), IMAGE_MISSING_LOCAL);
      return;
    }
    bindImageSource(img, dataUrl, originalSrc, finishMissing, ctx);
  }

  function bindImageSource(img, dataUrl, originalSrc, finishMissing, ctx) {
    let settled = false;
    const fail = function () {
      if (settled) return;
      settled = true;
      finishMissing(T('图片内容无法解码或已损坏'), IMAGE_MISSING_LOCAL);
    };
    img.addEventListener('load', function () {
      if (settled) return;
      settled = true;
      img.dataset.loaded = '1';
    }, { once: true });
    img.addEventListener('error', function () {
      fail();
    }, { once: true });
    img.dataset.originalSrc = originalSrc;
    img.setAttribute('src', dataUrl);
    if (img.complete) {
      if (img.naturalWidth > 0) {
        settled = true;
        img.dataset.loaded = '1';
      } else if (img.naturalWidth === 0) {
        // A data URL may still be decoding; load/error will settle it. Zero-size placeholder
        // images with no source are treated as failures too.
        setTimeout(function () { if (!settled && img.isConnected && img.complete && img.naturalWidth === 0) fail(); }, 0);
      }
    }
  }

  function setNotice(key, notice) {
    state.notices.set(key, notice);
    renderNotices();
  }

  function renderNotices() {
    if (!els.docNotices) return;
    els.docNotices.replaceChildren();
    state.notices.forEach((notice) => {
      const row = el('div', 'doc-notice' + (notice.warn ? ' warn' : ''));
      row.appendChild(iconSvg(notice.warn ? 'i-alert' : 'i-info'));
      const copy = el('span');
      copy.appendChild(el('strong', '', notice.title || ''));
      if (notice.text) {
        if (notice.title) copy.appendChild(document.createTextNode(' '));
        copy.appendChild(document.createTextNode(notice.text));
      }
      row.appendChild(copy);
      els.docNotices.appendChild(row);
    });
  }

  function readingUnits(root) {
    let text = '';
    try {
      const clone = root.cloneNode(true);
      clone.querySelectorAll('.katex, .mermaid-block, .image-missing, .task-checkbox, [hidden], button, script, style, .code-block-head, .mermaid-head').forEach((n) => n.remove());
      text = (clone.textContent || '').replace(/\s+/g, ' ').trim();
    } catch (e) { text = ''; }
    const cjkMatch = text.match(/[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uac00-\ud7af\uf900-\ufaff]/g);
    const cjk = cjkMatch ? cjkMatch.length : 0;
    const rest = text.replace(/[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uac00-\ud7af\uf900-\ufaff]/g, ' ');
    const words = rest.match(/[A-Za-z0-9_]+(?:['’.@\-][A-Za-z0-9_]+)*/g);
    return { units: cjk + (words ? words.length : 0), cjk: cjk, words: words ? words.length : 0 };
  }

  function renderDocMeta(doc, stats) {
    if (!els.docMeta) return;
    els.docMeta.replaceChildren();
    const parts = [
      T('约 {n} 字', { n: formatNumber(stats.units) }),
      T('约 {n} 分钟', { n: Math.max(1, Math.ceil(stats.units / 350)) })
    ];
    const day = formatDay(doc.modified);
    if (day) parts.push(day);
    const pathLabel = localizeStoredLabel(doc.pathLabel) || doc.folderName || sourceLabel(doc.source);
    if (pathLabel) parts.push(pathLabel);
    parts.forEach((part, index) => {
      if (index) {
        const dot = el('i', 'meta-dot');
        dot.setAttribute('aria-hidden', 'true');
        els.docMeta.appendChild(dot);
      }
      els.docMeta.appendChild(el('span', '', part));
    });
  }

  function renderOutline() {
    if (!els.outlineList) return;
    els.outlineList.replaceChildren();
    if (!state.outline.length) {
      els.outlineList.appendChild(el('div', 'outline-empty', T('这篇文档没有标题。')));
      return;
    }
    state.outline.forEach((entry) => {
      const btn = el('button', 'outline-item level-' + entry.level);
      btn.type = 'button';
      btn.dataset.action = 'scroll-to-heading';
      btn.dataset.headingId = entry.id;
      btn.textContent = entry.text;
      btn.title = entry.text;
      if (entry.id === state.headingsActive) btn.classList.add('active');
      els.outlineList.appendChild(btn);
    });
  }

  function updateOutlineActive() {
    if (!els.outlineList) return;
    els.outlineList.querySelectorAll('.outline-item').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.headingId === state.headingsActive);
    });
  }

  function renderReader(doc) {
    state.notices = new Map();
    state.imageIssues = { external: 0, local: 0 };
    state.mermaidBlocks = [];
    state.mermaidErrors = 0;
    state.outline = [];
    state.headingsActive = null;
    els.readerView.scrollTop = 0;
    els.readerContent.replaceChildren();
    els.docNotices.replaceChildren();
    els.docTitle.textContent = displayTitle(doc);
    els.docPath.textContent = localizeStoredLabel(doc.pathLabel) || doc.folderName || sourceLabel(doc.source);
    els.docEnd.hidden = false;
    els.backToTop.hidden = true;
    if (els.progressFill) els.progressFill.style.transform = 'scaleX(0)';
    renderOutline();

    const runId = state.docRunId;
    const raw = String(doc.markdown || '');
    const text = preprocessMarkdown(raw);
    let rendered = '';
    let renderFailed = false;
    try {
      rendered = md.render(text);
    } catch (err) {
      console.error('markdown render failed', err);
      renderFailed = true;
    }
    let clean = '';
    if (!renderFailed) {
      try { clean = sanitizeMarkdownHtml(rendered); }
      catch (err) {
        console.error('markdown sanitize failed', err);
        renderFailed = true;
      }
    }
    if (renderFailed) {
      clean = '<pre class="md-code-pre" data-lang="MARKDOWN"><code class="hljs">' + escapeHtml(text) + '</code></pre>';
      setNotice('render-failed', { warn: true, title: T('渲染遇到问题'), text: T('已改用纯文本方式显示这篇文档。') });
    }
    try {
      // Build and hydrate the document in an inert <template> first. Attaching
      // raw HTML directly would make the WebView fetch remote/relative image
      // URLs before setupImage() can replace them with offline placeholders.
      const template = document.createElement('template');
      template.innerHTML = clean;
      state.outline = enhanceContent(template.content, doc, runId);
      els.readerContent.replaceChildren(template.content);
    } catch (err) {
      console.error('content enhancement failed', err);
      state.outline = [];
      state.mermaidBlocks = [];
      els.readerContent.innerHTML = '<pre class="md-code-pre" data-lang="MARKDOWN"><code class="hljs">' + escapeHtml(text) + '</code></pre>';
      setNotice('render-failed', { warn: true, title: T('渲染遇到问题'), text: T('部分内容无法排版，已改用纯文本方式显示。') });
    }
    if (runId !== state.docRunId) return;
    if (!text.trim()) {
      setNotice('empty-doc', { warn: false, title: T('文档为空'), text: T('这篇 Markdown 文档还没有正文内容。') });
    }
    const stats = readingUnits(els.readerContent);
    renderDocMeta(doc, stats);
    renderNotices();
    renderOutline();
    const blocks = state.mermaidBlocks.slice();
    if (blocks.length) {
      blocks.forEach((block) => renderMermaidBlock(block, runId, false));
    }
    updateReaderScrollUI();
  }

  // ---------------------------------------------------------------------------
  // Document opening, library bookkeeping
  // ---------------------------------------------------------------------------

  function upsertRecentLocal(doc) {
    if (!doc || !doc.key) return;
    const entry = {
      key: doc.key,
      title: displayTitle(doc),
      name: doc.name || '',
      source: doc.source || 'file',
      folderId: doc.folderId || null,
      folderName: doc.folderName || '',
      relativePath: doc.relativePath || null,
      pathLabel: doc.pathLabel || '',
      size: Number(doc.size) || 0,
      modified: Number(doc.modified) || 0,
      openedAt: Date.now()
    };
    state.recents = [entry].concat(state.recents.filter((r) => r.key !== entry.key)).slice(0, 20);
  }

  // Called by the editor before its full-screen surface is shown, so every
  // transient reader/shelf overlay is safely out of the way and the user's
  // return target is remembered.
  function prepareForEditor() {
    if (state.overlays.confirm) closeConfirm();
    if (state.overlays.lightbox) closeLightbox();
    if (state.overlays.diagram) closeDiagram();
    if (state.overlays.sheet) closeAppearance();
    if (state.overlays.outline) closeOutline();
    if (state.overlays.drawer) closeDrawer();
    if (state.search.open) closeSearch();
    state.editorReturnView = state.view === 'folder' ? 'folder'
      : (state.view === 'reader' ? state.readerReturnView : 'home');
  }

  function syncLibraryAfterSave(doc, isNew) {
    if (!doc || !doc.folderId || !doc.relativePath) return;
    const folder = state.folders.find((f) => f.id === doc.folderId);
    const rel = String(doc.relativePath);
    const title = displayTitle(doc);
    const entry = {
      title: title,
      name: doc.name || rel.split('/').pop() || title + '.md',
      relativePath: rel,
      dir: dirnameOf(rel),
      size: Number(doc.size) || 0,
      modified: Number(doc.modified) || 0
    };
    if (!state.activeFolder || state.activeFolder.id !== doc.folderId) return;
    const existing = state.activeFolderDocs.find((d) => d && d.relativePath === rel);
    if (existing) Object.assign(existing, entry);
    else if (isNew) state.activeFolderDocs.push(entry);
    if (folder && isNew && !existing) folder.count = (folder.count || 0) + 1;
  }

  // Called by the editor after a native save/create result. Existing documents
  // saved in place keep their reader scroll position; new identities become the
  // visible reader document, leaving any previous folder in a coherent state.
  function applySavedDocument(doc, isNew) {
    if (!doc || typeof doc !== 'object' || typeof doc.markdown !== 'string') return;
    const sameIdentity = !isNew && state.currentDoc && doc.key && state.currentDoc.key === doc.key;
    if (doc.key) upsertRecentLocal(doc);
    if (sameIdentity) {
      const keepTop = state.view === 'reader' ? els.readerView.scrollTop : 0;
      state.currentDoc = doc;
      if (state.view === 'reader') {
        renderReader(doc);
        els.readerView.scrollTop = keepTop;
        updateReaderScrollUI();
      }
      syncLibraryAfterSave(doc, false);
      renderHome();
      renderSidebar();
      updateTopbar();
      return;
    }
    syncLibraryAfterSave(doc, true);
    const returnView = state.editorReturnView === 'folder' ? 'folder' : 'home';
    openDocument(doc, { returnView: returnView });
  }

  function openDocument(doc, opts) {
    if (!doc || typeof doc !== 'object' || typeof doc.markdown !== 'string') {
      toast(T('这篇文档暂时无法打开。'));
      return;
    }
    opts = opts || {};
    state.docRunId += 1;
    if (opts.returnView === 'folder' || opts.returnView === 'home') state.readerReturnView = opts.returnView;
    if (state.readerReturnView !== 'folder') state.readerReturnView = 'home';
    state.currentDoc = doc;
    if (doc.key) upsertRecentLocal(doc);
    closeSearch();
    closeLightbox();
    closeDiagram();
    closeOutline();
    closeDrawer();
    renderReader(doc);
    renderHome();
    switchView('reader');
    // Re-assert the top position after the reader view becomes visible: a
    // hidden element can retain its previous scroll offset, which would make
    // the next document open halfway down until the browser restores layout.
    els.readerView.scrollTop = 0;
    updateReaderScrollUI();
    renderSidebar();
    if (opts.returnView === 'folder' && state.activeFolder && doc.folderId && doc.folderId !== state.activeFolder.id) {
      // A linked document from another folder should still return to the folder view we came from.
      state.readerReturnView = 'folder';
    }
    const fragment = doc.fragment ? String(doc.fragment) : '';
    if (fragment) {
      requestAnimationFrame(function () { scrollToAnchor(fragment, { smooth: false }); });
    }
    hideLoading();
  }

  function goBackFromReader() {
    const target = state.readerReturnView === 'folder' && state.activeFolder ? 'folder' : 'home';
    switchView(target);
  }

  function saveCurrentScroll() {
    if (state.view === 'home') state.scroll.home = els.homeView.scrollTop;
    else if (state.view === 'folder') state.scroll.folder = els.folderView.scrollTop;
  }

  function switchView(next, opts) {
    opts = opts || {};
    if (next !== 'home' && next !== 'folder' && next !== 'reader') next = 'home';
    const prev = state.view;
    if (prev !== next) saveCurrentScroll();
    if (prev === 'reader' && next !== 'reader') closeSearch();
    ['home', 'folder', 'reader'].forEach((name) => {
      const view = $(name + 'View');
      if (!view) return;
      view.hidden = name !== next;
      view.classList.remove('view-enter');
    });
    state.view = next;
    document.body.dataset.view = next;
    const activeView = $(next + 'View');
    if (activeView && !opts.initial) {
      void activeView.offsetWidth;
      activeView.classList.add('view-enter');
    }
    if (next === 'home') els.homeView.scrollTop = state.scroll.home || 0;
    else if (next === 'folder') els.folderView.scrollTop = (opts.resetScroll || prev !== 'folder') ? (state.scroll.folder || 0) : els.folderView.scrollTop;
    if (next === 'reader') {
      // individual opening code controls readerView.scrollTop
      updateReaderScrollUI();
    }
    closeReaderMore();
    closeDrawer();
    updateTopbar();
    renderSidebar();
  }

  function updateTopbar() {
    if (!els.topbarTitle) return;
    let eyebrow = T('本地优先');
    let title = T('我的书架');
    if (state.view === 'folder') {
      eyebrow = T('我的文件夹');
      title = (state.activeFolder && state.activeFolder.name) || T('文件夹');
    } else if (state.view === 'reader') {
      const doc = state.currentDoc;
      if (doc) {
        eyebrow = doc.folderName || sourceLabel(doc.source);
        title = displayTitle(doc);
      } else {
        eyebrow = T('阅读');
        title = T('未命名文档');
      }
    }
    els.topbarEyebrow.textContent = eyebrow;
    els.topbarTitle.textContent = title;
    document.title = state.view === 'reader' && state.currentDoc ? (displayTitle(state.currentDoc) + ' · ' + APP_TITLE) : APP_TITLE;
  }

  function updateReaderScrollUI() {
    if (!els.readerView) return;
    const rv = els.readerView;
    const max = Math.max(0, rv.scrollHeight - rv.clientHeight);
    const p = max > 0 ? clamp(rv.scrollTop / max, 0, 1) : 0;
    if (els.progressFill) els.progressFill.style.transform = 'scaleX(' + p.toFixed(4) + ')';
    if (els.backToTop) els.backToTop.hidden = rv.scrollTop < 360;
    updateActiveHeading();
  }

  function scheduleReaderScrollUpdate() {
    if (scrollRaf) return;
    scrollRaf = requestAnimationFrame(function () {
      scrollRaf = 0;
      updateReaderScrollUI();
    });
  }

  function updateActiveHeading() {
    if (state.view !== 'reader' || !state.outline.length) { state.headingsActive = null; return; }
    const rvTop = els.readerView.getBoundingClientRect().top;
    let active = state.outline[0].id;
    for (const entry of state.outline) {
      const node = document.getElementById(entry.id);
      if (!node) continue;
      if (node.getBoundingClientRect().top - rvTop <= 96) active = entry.id;
      else break;
    }
    if (active !== state.headingsActive) {
      state.headingsActive = active;
      updateOutlineActive();
    }
  }

  function scrollReaderTo(top, smooth) {
    const rv = els.readerView;
    const y = Math.max(0, top);
    try {
      if (typeof rv.scrollTo === 'function') rv.scrollTo({ top: y, behavior: smooth ? 'smooth' : 'auto' });
      else rv.scrollTop = y;
    } catch (err) { rv.scrollTop = y; }
  }

  function scrollToAnchor(rawId, opts) {
    opts = opts || {};
    if (!rawId) return;
    let id = String(rawId);
    if (id.charAt(0) === '#') id = id.slice(1);
    id = safeDecode(id);
    if (!id) return;
    let target = null;
    els.readerContent.querySelectorAll('[id]').forEach((node) => { if (!target && node.id === id) target = node; });
    if (!target) {
      const escaped = (window.CSS && CSS.escape) ? CSS.escape(id) : id.replace(/["\\]/g, '\\$&');
      try { target = els.readerContent.querySelector('[name="' + escaped + '"]'); } catch (e) { target = null; }
    }
    if (!target) return;
    let p = target.parentElement;
    while (p && p !== els.readerContent) {
      if (p.tagName === 'DETAILS') p.open = true;
      p = p.parentElement;
    }
    const top = target.getBoundingClientRect().top - els.readerView.getBoundingClientRect().top + els.readerView.scrollTop - 22;
    scrollReaderTo(top, opts.smooth !== false);
  }

  // ---------------------------------------------------------------------------
  // Mermaid rendering
  // ---------------------------------------------------------------------------

  function loadMermaid() {
    if (window.mermaid) return Promise.resolve(window.mermaid);
    if (mermaidPromise) return mermaidPromise;
    mermaidPromise = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'js/mermaid.min.js';
      script.async = true;
      script.onload = function () {
        if (window.mermaid) resolve(window.mermaid);
        else { mermaidPromise = null; reject(new Error(T('Mermaid 未能初始化'))); }
      };
      script.onerror = function () {
        script.remove();
        mermaidPromise = null;
        reject(new Error(T('无法加载 Mermaid 渲染器')));
      };
      document.head.appendChild(script);
    });
    return mermaidPromise;
  }

  function mermaidThemeConfig() {
    const actual = effectiveTheme();
    const tokens = actual === 'dark' ? DARK_TOKENS : LIGHT_TOKENS;
    const dark = actual === 'dark';
    const accent = settings.accent;
    const surface = tokens['--surface'];
    const text = tokens['--text'];
    const primary = dark ? mixHex(surface, accent, 0.30) : mixHex('#FFFFFF', accent, 0.16);
    const secondary = dark ? mixHex(surface, accent, 0.16) : mixHex('#FFFFFF', accent, 0.08);
    const noteBg = dark ? mixHex(surface, accent, 0.21) : mixHex('#FFF7E2', accent, 0.08);
    return {
      startOnLoad: false,
      securityLevel: 'strict',
      // Mermaid 11 otherwise keeps the default HTML-label mode even when
      // flowchart.htmlLabels is false; disabling it here keeps labels as
      // native SVG text so our strict sanitizer never has to keep foreignObject.
      htmlLabels: false,
      suppressErrorRendering: true,
      theme: 'base',
      fontFamily: '"Noto Sans SC", "Noto Sans CJK SC", "PingFang SC", "Microsoft YaHei", sans-serif',
      themeVariables: {
        darkMode: dark,
        background: surface,
        fontFamily: '"Noto Sans SC", "Noto Sans CJK SC", "PingFang SC", "Microsoft YaHei", sans-serif',
        primaryColor: primary,
        primaryTextColor: text,
        primaryBorderColor: accent,
        secondaryColor: secondary,
        secondaryTextColor: text,
        secondaryBorderColor: tokens['--border-strong'],
        tertiaryColor: tokens['--surface-raised'],
        tertiaryTextColor: text,
        tertiaryBorderColor: tokens['--border'],
        mainBkg: primary,
        nodeBorder: accent,
        nodeTextColor: text,
        lineColor: tokens['--text-soft'],
        textColor: text,
        edgeLabelBackground: surface,
        clusterBkg: tokens['--surface-muted'],
        clusterBorder: tokens['--border-strong'],
        titleColor: text,
        actorBkg: tokens['--surface-raised'],
        actorBorder: accent,
        actorTextColor: text,
        actorLineColor: tokens['--border-strong'],
        signalColor: tokens['--text-soft'],
        signalTextColor: text,
        labelBoxBkgColor: tokens['--surface-raised'],
        labelBoxBorderColor: tokens['--border-strong'],
        labelTextColor: text,
        loopTextColor: text,
        noteBkgColor: noteBg,
        noteBorderColor: accent,
        noteTextColor: text,
        activationBkgColor: dark ? mixHex(surface, accent, 0.25) : mixHex('#FFFFFF', accent, 0.15),
        activationBorderColor: accent,
        sequenceNumberColor: contrastText(primary),
        pie1: accent,
        pie2: mixHex(accent, '#D6A24A', 0.55),
        pie3: mixHex(accent, '#5C9387', 0.55),
        pie4: mixHex(accent, '#B78AA0', 0.55),
        pie5: mixHex(accent, '#6D86B8', 0.55),
        pie6: mixHex(accent, '#B0A16B', 0.55)
      },
      flowchart: { htmlLabels: false, useMaxWidth: true },
      sequence: { useMaxWidth: true },
      gantt: { useMaxWidth: true },
      journey: { useMaxWidth: true },
      class: { useMaxWidth: true },
      state: { useMaxWidth: true },
      er: { useMaxWidth: true },
      pie: { useMaxWidth: true },
      gitGraph: { useMaxWidth: true }
    };
  }

  function isBlockCurrent(block, runId) {
    return runId === state.docRunId && block && block.isConnected && els.readerContent.contains(block);
  }

  function sanitizeMermaidSvg(svgString) {
    let clean = svgString;
    if (purify && typeof purify.sanitize === 'function') {
      clean = purify.sanitize(svgString, {
        USE_PROFILES: { svg: true, svgFilters: true },
        FORBID_TAGS: ['script', 'foreignObject', 'iframe', 'object', 'embed', 'audio', 'video'],
        FORBID_ATTR: ['srcset', 'sizes'],
        ALLOW_UNKNOWN_PROTOCOLS: false
      });
    }
    const tpl = document.createElement('template');
    tpl.innerHTML = clean;
    const svg = tpl.content.querySelector('svg');
    if (!svg) return null;
    svg.querySelectorAll('*').forEach((node) => {
      Array.from(node.attributes).forEach((attr) => {
        if (/^on/i.test(attr.name)) node.removeAttribute(attr.name);
        if ((attr.name === 'href' || attr.name === 'xlink:href') && /^\s*(javascript|data|vbscript):/i.test(attr.value)) node.removeAttribute(attr.name);
      });
      if (node.tagName.toLowerCase() === 'script') node.remove();
    });
    return svg;
  }

  function svgNaturalWidth(svg) {
    if (!svg) return 600;
    const vb = svg.getAttribute('viewBox');
    if (vb) {
      const nums = vb.trim().split(/[\s,]+/).map(Number);
      if (nums.length === 4 && isFinite(nums[2]) && nums[2] > 0) return nums[2];
    }
    let w = parseFloat(svg.getAttribute('width')) || 0;
    if (!w) {
      try { w = svg.getBBox().width; } catch (e) { w = 0; }
    }
    return w > 0 ? w : 600;
  }

  function markMermaidError(block, runId, err, source) {
    if (!isBlockCurrent(block, runId)) return;
    block.dataset.state = 'error';
    const canvas = block.querySelector('.mermaid-canvas');
    const openBtn = block.querySelector('.mermaid-open');
    if (openBtn) openBtn.hidden = true;
    if (canvas) {
      canvas.replaceChildren();
      const wrap = el('div', 'mermaid-error');
      const note = el('div', 'mermaid-error-note');
      note.appendChild(iconSvg('i-alert'));
      note.appendChild(el('span', '', T('图表未能渲染，已显示原始代码。')));
      wrap.appendChild(note);
      const pre = el('pre', 'mermaid-source');
      pre.appendChild(el('code', '', source));
      wrap.appendChild(pre);
      canvas.appendChild(wrap);
    }
    console.warn('mermaid render failed:', err);
    state.mermaidErrors += 1;
    setNotice('mermaid-error', {
      warn: true,
      title: T('Mermaid 图表渲染失败'),
      text: T('{n} 个图表无法渲染，已显示原始代码。', { n: state.mermaidErrors })
    });
  }

  function renderMermaidBlock(block, runId, refresh) {
    if (!isBlockCurrent(block, runId)) return;
    const source = String(block.__mermaidSource || '');
    const jobId = (block.__mermaidJob || 0) + 1;
    block.__mermaidJob = jobId;
    if (!refresh && block.dataset.state !== 'ok') block.dataset.state = 'loading';
    const job = mermaidQueue.then(async function () {
      if (!isBlockCurrent(block, runId) || block.__mermaidJob !== jobId) return;
      const mermaid = await loadMermaid();
      if (!isBlockCurrent(block, runId) || block.__mermaidJob !== jobId) return;
      mermaid.initialize(mermaidThemeConfig());
      const renderId = 'quilldove-mermaid-' + (++diagramSeq);
      let result;
      try {
        result = await mermaid.render(renderId, source);
      } finally {
        ['d' + renderId, renderId].forEach((id) => {
          const temp = document.getElementById(id);
          if (temp && !block.contains(temp)) temp.remove();
        });
      }
      if (!isBlockCurrent(block, runId) || block.__mermaidJob !== jobId) return;
      const svgString = result && result.svg ? result.svg : '';
      if (!svgString) throw new Error(T('Mermaid 返回了空的图表'));
      const svg = sanitizeMermaidSvg(svgString);
      if (!svg) throw new Error(T('图表 SVG 无法解析'));
      const natural = svgNaturalWidth(svg);
      const wide = natural > 680;
      svg.style.maxWidth = wide ? 'none' : Math.ceil(natural) + 'px';
      svg.style.width = wide ? Math.ceil(natural) + 'px' : '100%';
      svg.style.height = 'auto';
      svg.setAttribute('role', 'img');
      const existingTitle = svg.querySelector('title');
      if (!existingTitle) {
        const titleEl = document.createElementNS('http://www.w3.org/2000/svg', 'title');
        titleEl.textContent = T('Mermaid 图表');
        svg.insertBefore(titleEl, svg.firstChild);
      }
      const canvas = block.querySelector('.mermaid-canvas');
      if (!canvas) return;
      canvas.replaceChildren(svg);
      block.classList.toggle('is-wide', wide);
      block.dataset.state = 'ok';
      const openBtn = block.querySelector('.mermaid-open');
      if (openBtn) {
        openBtn.hidden = false;
        openBtn.dataset.diagramId = block.dataset.diagramId;
      }
    }).catch(function (err) {
      if (!isBlockCurrent(block, runId) || block.__mermaidJob !== jobId) return;
      markMermaidError(block, runId, err, source);
    });
    mermaidQueue = job.catch(function () { /* chain stays alive */ });
  }

  function scheduleMermaidThemeRefresh() {
    if (mermaidRefreshTimer) clearTimeout(mermaidRefreshTimer);
    mermaidRefreshTimer = setTimeout(function () {
      mermaidRefreshTimer = 0;
      if (state.view !== 'reader' || !state.mermaidBlocks.length) return;
      const runId = state.docRunId;
      state.mermaidBlocks.forEach((block) => {
        if (block && block.isConnected && block.dataset.state === 'ok') renderMermaidBlock(block, runId, true);
      });
    }, 200);
  }

  // ---------------------------------------------------------------------------
  // Diagram fullscreen & image lightbox
  // ---------------------------------------------------------------------------

  function openLightbox(src, alt) {
    if (!src || !els.lightbox) return;
    els.lightboxBody.replaceChildren();
    const img = el('img');
    img.src = src;
    img.alt = alt || T('图片预览');
    els.lightboxBody.appendChild(img);
    els.lightboxCaption.textContent = alt || '';
    els.lightbox.hidden = false;
    state.overlays.lightbox = true;
    try { document.querySelector('.lightbox-close').focus(); } catch (e) { /* ignore */ }
  }

  function closeLightbox() {
    if (!els.lightbox) return;
    els.lightbox.hidden = true;
    els.lightboxBody.replaceChildren();
    els.lightboxCaption.textContent = '';
    state.overlays.lightbox = false;
  }

  function currentDiagramSvg(diagramId) {
    if (!diagramId) return null;
    const block = els.readerContent.querySelector('.mermaid-block[data-diagram-id="' + String(diagramId).replace(/"/g, '\\"') + '"]');
    if (!block) return null;
    return block.querySelector('.mermaid-canvas svg');
  }

  function openDiagram(diagramId) {
    const original = currentDiagramSvg(diagramId);
    if (!original) { toast(T('图表还未准备好，请稍候。')); return; }
    const svg = original.cloneNode(true);
    svg.removeAttribute('style');
    // Preserve a natural display size; sizing is controlled by the stage width.
    const natural = svgNaturalWidth(svg);
    els.diagramStage.replaceChildren(svg);
    els.diagramOverlay.hidden = false;
    state.overlays.diagram = true;
    const viewport = els.diagramViewport;
    const available = Math.max(260, (viewport.clientWidth || window.innerWidth || 720) - 36 - 46);
    state.diagram = { open: true, zoom: 1, baseWidth: Math.min(natural, available), svg: svg, naturalWidth: natural };
    applyDiagramZoom(false);
    viewport.scrollTop = 0;
    viewport.scrollLeft = 0;
    try { document.querySelector('#diagramOverlay .icon-btn').focus(); } catch (e) { /* ignore */ }
  }

  function applyDiagramZoom(keepCenter) {
    if (!state.overlays.diagram) return;
    const d = state.diagram;
    const stage = els.diagramStage;
    const svg = d.svg;
    if (!svg) return;
    const viewport = els.diagramViewport;
    let cx = 0.5, cy = 0.5;
    if (keepCenter) {
      cx = (viewport.scrollLeft + viewport.clientWidth / 2) / Math.max(1, viewport.scrollWidth);
      cy = (viewport.scrollTop + viewport.clientHeight / 2) / Math.max(1, viewport.scrollHeight);
    }
    stage.style.width = Math.max(120, Math.round(d.baseWidth * d.zoom + 46)) + 'px';
    if (els.diagramZoomLabel) els.diagramZoomLabel.textContent = Math.round(d.zoom * 100) + '%';
    if (keepCenter) {
      const apply = function () {
        viewport.scrollLeft = Math.max(0, cx * viewport.scrollWidth - viewport.clientWidth / 2);
        viewport.scrollTop = Math.max(0, cy * viewport.scrollHeight - viewport.clientHeight / 2);
      };
      apply();
      requestAnimationFrame(apply);
    }
  }

  function zoomDiagram(factor) {
    if (!state.overlays.diagram) return;
    state.diagram.zoom = clamp(state.diagram.zoom * factor, 0.5, 4);
    applyDiagramZoom(true);
  }

  function resetDiagramZoom() {
    if (!state.overlays.diagram) return;
    state.diagram.zoom = 1;
    applyDiagramZoom(true);
  }

  function closeDiagram() {
    if (!els.diagramOverlay) return;
    els.diagramOverlay.hidden = true;
    els.diagramStage.replaceChildren();
    state.overlays.diagram = false;
    state.diagram = { open: false, zoom: 1, baseWidth: 360, svg: null, originalWidth: 0 };
  }

  // ---------------------------------------------------------------------------
  // Outline, appearance, full text search
  // ---------------------------------------------------------------------------

  function openOutline() {
    if (state.view !== 'reader') return;
    renderOutline();
    els.outlineOverlay.hidden = false;
    state.overlays.outline = true;
  }

  function closeOutline() {
    if (!els.outlineOverlay) return;
    els.outlineOverlay.hidden = true;
    state.overlays.outline = false;
  }

  function openAppearance() {
    setCustomPanel(!isPresetAccent(settings.accent));
    syncAppearanceUI();
    els.appearanceOverlay.hidden = false;
    state.overlays.sheet = true;
  }

  function closeAppearance() {
    if (!els.appearanceOverlay) return;
    els.appearanceOverlay.hidden = true;
    state.overlays.sheet = false;
    persistSettingsNow();
  }

  function searchableTextNodes(root, queryLower) {
    const nodes = [];
    if (!queryLower) return nodes;
    const skipSelector = 'button, script, style, .mermaid-block, .katex, .image-missing, .code-block-head, .md-search-hit, .mermaid-source, .mermaid-error';
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      acceptNode: function (node) {
        const parent = node.parentElement;
        if (!parent || !node.nodeValue || !node.nodeValue.trim()) return NodeFilter.FILTER_REJECT;
        if (parent.closest(skipSelector)) return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
      }
    });
    let n;
    while ((n = walker.nextNode())) {
      if (n.nodeValue.toLowerCase().indexOf(queryLower) >= 0) nodes.push(n);
    }
    return nodes;
  }

  function clearSearchMarks() {
    if (!els.readerContent) return;
    const marks = Array.from(els.readerContent.querySelectorAll('mark.md-search-hit'));
    if (!marks.length) return;
    const parents = new Set();
    marks.forEach((mark) => {
      const parent = mark.parentNode;
      if (!parent) return;
      parents.add(parent);
      const text = document.createTextNode(mark.textContent || '');
      parent.replaceChild(text, mark);
      parent.normalize();
    });
    state.search.matches = [];
    state.search.current = -1;
    state.search.total = 0;
  }

  function updateSearchButtons() {
    const total = state.search.total;
    const disabled = total <= 0;
    if (els.searchPrev) els.searchPrev.disabled = disabled;
    if (els.searchNext) els.searchNext.disabled = disabled;
    if (els.searchCount) {
      if (!state.search.query) els.searchCount.textContent = '';
      else if (!total) els.searchCount.textContent = '0/0';
      else els.searchCount.textContent = (state.search.current + 1) + '/' + total;
    }
  }

  function scrollMarkIntoView(mark) {
    const rv = els.readerView;
    const top = mark.getBoundingClientRect().top - rv.getBoundingClientRect().top + rv.scrollTop - rv.clientHeight * 0.4;
    scrollReaderTo(top, false);
  }

  function setCurrentSearchMatch(index, scroll) {
    const matches = state.search.matches;
    if (!matches.length) { updateSearchButtons(); return; }
    state.search.current = (index % matches.length + matches.length) % matches.length;
    matches.forEach((m, i) => m.classList.toggle('current', i === state.search.current));
    if (scroll) scrollMarkIntoView(matches[state.search.current]);
    updateSearchButtons();
  }

  function runSearch(rawQuery) {
    clearSearchMarks();
    const query = String(rawQuery || '').trim();
    state.search.query = query;
    if (!query) {
      state.search.total = 0;
      state.search.current = -1;
      updateSearchButtons();
      return;
    }
    const lower = query.toLowerCase();
    const textNodes = searchableTextNodes(els.readerContent, lower);
    const matches = [];
    for (const node of textNodes) {
      if (matches.length >= MAX_SEARCH_MATCHES) break;
      const text = node.nodeValue;
      const haystack = text.toLowerCase();
      // Guard against rare case-folding length changes by falling back to a direct scan.
      if (haystack.length !== text.length) {
        let idx = 0;
        while (matches.length < MAX_SEARCH_MATCHES) {
          const found = text.indexOf(query, idx);
          if (found < 0) break;
          matches.push({ node: node, start: found, end: found + query.length });
          idx = found + Math.max(1, query.length);
        }
        continue;
      }
      let from = 0;
      while (matches.length < MAX_SEARCH_MATCHES) {
        const found = haystack.indexOf(lower, from);
        if (found < 0) break;
        matches.push({ node: node, start: found, end: found + lower.length });
        from = found + Math.max(1, lower.length);
      }
    }
    // Group matches by text node, then wrap from the end so offsets stay valid.
    const byNode = new Map();
    matches.forEach((m) => {
      if (!byNode.has(m.node)) byNode.set(m.node, []);
      byNode.get(m.node).push(m);
    });
    const markElements = [];
    byNode.forEach((list, node) => {
      const text = node.nodeValue;
      const frag = document.createDocumentFragment();
      let cursor = 0;
      list.forEach((m) => {
        if (m.start > cursor) frag.appendChild(document.createTextNode(text.slice(cursor, m.start)));
        const mark = el('mark', 'md-search-hit', text.slice(m.start, m.end));
        frag.appendChild(mark);
        markElements.push(mark);
        cursor = m.end;
      });
      if (cursor < text.length) frag.appendChild(document.createTextNode(text.slice(cursor)));
      if (node.parentNode) node.parentNode.replaceChild(frag, node);
    });
    state.search.total = markElements.length;
    state.search.matches = markElements;
    if (markElements.length) setCurrentSearchMatch(0, true);
    else updateSearchButtons();
  }

  function openSearch() {
    if (state.view !== 'reader') return;
    if (state.overlays.confirm || state.overlays.diagram || state.overlays.sheet || state.overlays.outline || state.overlays.lightbox) return;
    state.search.open = true;
    document.body.classList.add('search-open');
    els.searchBar.hidden = false;
    els.searchInput.value = '';
    updateSearchButtons();
    try { els.searchInput.focus(); els.searchInput.select(); } catch (e) { /* ignore */ }
  }

  function closeSearch(keepFocus) {
    if (searchTimer) { clearTimeout(searchTimer); searchTimer = 0; }
    const wasOpen = state.search.open || (els.searchBar && !els.searchBar.hidden);
    if (wasOpen) clearSearchMarks();
    state.search.open = false;
    state.search.query = '';
    state.search.matches = [];
    state.search.current = -1;
    state.search.total = 0;
    document.body.classList.remove('search-open');
    if (els.searchBar) els.searchBar.hidden = true;
    if (els.searchCount) els.searchCount.textContent = '';
    if (els.searchPrev) els.searchPrev.disabled = true;
    if (els.searchNext) els.searchNext.disabled = true;
    if (wasOpen && !keepFocus) { try { els.searchInput.blur(); } catch (e) { /* ignore */ } }
  }

  function stepSearch(delta) {
    if (!state.search.matches.length) return;
    setCurrentSearchMatch(state.search.current + delta, true);
  }

  // ---------------------------------------------------------------------------
  // Clipboard, links, code blocks
  // ---------------------------------------------------------------------------

  function legacyCopy(text) {
    try {
      const area = document.createElement('textarea');
      area.value = text;
      area.setAttribute('readonly', '');
      area.style.position = 'fixed';
      area.style.top = '-1000px';
      area.style.opacity = '0';
      document.body.appendChild(area);
      area.focus();
      area.select();
      const ok = typeof document.execCommand === 'function' && document.execCommand('copy');
      area.remove();
      return !!ok;
    } catch (e) { return false; }
  }

  function copyText(text) {
    if (NATIVE) {
      try {
        if (typeof window.Android.copyText === 'function') {
          window.Android.copyText(text);
          return Promise.resolve(true);
        }
      } catch (err) {
        return Promise.resolve(false);
      }
    }
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        return navigator.clipboard.writeText(text).then(function () { return true; }, function () { return legacyCopy(text); });
      }
    } catch (e) { /* fall through */ }
    return Promise.resolve(legacyCopy(text));
  }

  function onCopyCode(btn) {
    const wrapper = btn.closest('.code-block');
    const code = wrapper ? wrapper.querySelector('pre code, pre') : null;
    if (!code) return;
    copyText(code.textContent || '').then(function (ok) {
      if (!ok) { toast(T('复制失败，请长按代码手动复制。')); return; }
      btn.classList.add('copied');
      const use = btn.querySelector('use');
      if (use) use.setAttribute('href', '#i-check');
      const label = btn.querySelector('span');
      if (label) label.textContent = T('已复制');
      setTimeout(function () {
        if (!btn.isConnected) return;
        btn.classList.remove('copied');
        const oldUse = btn.querySelector('use');
        if (oldUse) oldUse.setAttribute('href', '#i-copy');
        const oldLabel = btn.querySelector('span');
        if (oldLabel) oldLabel.textContent = T('复制');
      }, 1600);
    });
  }

  function isImagePath(p) {
    return /\.(png|jpe?g|gif|webp|bmp|avif)$/i.test(p);
  }

  function mimeForPath(p) {
    const ext = (String(p).split('.').pop() || '').toLowerCase();
    const map = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', bmp: 'image/bmp', avif: 'image/avif', pdf: 'application/pdf', txt: 'text/plain', md: 'text/markdown', json: 'application/json', zip: 'application/zip', mp4: 'video/mp4', mp3: 'audio/mpeg' };
    return map[ext] || 'application/octet-stream';
  }

  function handleLinkClick(e, anchor) {
    const rawHref = anchor.getAttribute('href') || '';
    if (!rawHref) { e.preventDefault(); return; }
    e.preventDefault();
    if (rawHref.charAt(0) === '#') {
      scrollToAnchor(rawHref.slice(1), { smooth: true });
      return;
    }
    if (/^(https?:)?\/\//i.test(rawHref) || /^(mailto:|tel:)/i.test(rawHref)) {
      copyText(rawHref).then(function (ok) {
        if (ok) toast(T('外部链接已复制，可到浏览器中打开。'), 2800);
        else toast(T('离线模式不会直接打开外部链接。'), 2800);
      });
      return;
    }
    if (/^[a-z][a-z0-9+.-]*:/i.test(rawHref)) {
      if (/^javascript:/i.test(rawHref)) return;
      toast(T('离线阅读器不会直接打开这种链接。'));
      return;
    }
    const doc = state.currentDoc;
    let hashIdx = rawHref.indexOf('#');
    let pathPart = hashIdx >= 0 ? rawHref.slice(0, hashIdx) : rawHref;
    const fragment = hashIdx >= 0 ? rawHref.slice(hashIdx + 1) : '';
    const qIdx = pathPart.indexOf('?');
    if (qIdx >= 0) pathPart = pathPart.slice(0, qIdx);
    if (!pathPart) {
      if (fragment) scrollToAnchor(fragment, { smooth: true });
      return;
    }
    const desktopStandalone = NATIVE && document.documentElement.getAttribute('data-desktop') === 'true';
    if (!doc || (!doc.folderId && !desktopStandalone)) {
      toast(T('这个链接指向其他文件，请先从文件夹中打开当前文档。'));
      return;
    }
    if (/\/$/.test(pathPart)) {
      toast(T('不能直接打开文件夹链接。'));
      return;
    }
    const decoded = safeDecode(pathPart).replace(/\\/g, '/');
    const rel = resolveRelativePath(dirnameOf(doc.relativePath || ''), decoded);
    if (!rel) {
      toast(T('无法打开这个链接：路径超出了已打开的文件夹。'));
      return;
    }
    if (!NATIVE) {
      toast(T('请在Quilldove App 中打开同文件夹内的链接。'));
      return;
    }
    if (isImagePath(rel)) {
      const ok = bridgeCall('openRelativeAsset', rel, mimeForPath(rel));
      if (ok === false) toast(T('无法用其他应用打开这张图片。'));
      return;
    }
    if (isMarkdownName(rel)) {
      const result = bridgeCall('openRelativeDoc', rel, fragment);
      let linked = null;
      try { linked = typeof result === 'string' ? JSON.parse(result) : result; } catch (err) { linked = null; }
      if (!linked || typeof linked !== 'object') { toast(T('无法读取链接指向的文档。')); return; }
      if (linked.error) { toast(String(linked.error)); return; }
      if (typeof linked.markdown !== 'string') { toast(T('链接指向的内容不是可读取的文档。')); return; }
      openDocument(linked, { returnView: state.readerReturnView });
      return;
    }
    const ok = bridgeCall('openRelativeAsset', rel, mimeForPath(rel));
    if (ok === false) toast(T('无法用其他应用打开这个文件。'));
  }

  // ---------------------------------------------------------------------------
  // Event handling
  // ---------------------------------------------------------------------------

  function onReaderScroll() {
    scheduleReaderScrollUpdate();
  }

  function handleBack() {
    if (window.QuilldoveProfile && typeof window.QuilldoveProfile.handleBack === 'function') {
      try { if (window.QuilldoveProfile.handleBack() === true) return 'handled'; } catch (err) { console.error('profile back failed', err); }
    }
    if (window.QuilldoveEditor && typeof window.QuilldoveEditor.handleBack === 'function') {
      try { if (window.QuilldoveEditor.handleBack() === true) return 'handled'; } catch (err) { console.error('editor back failed', err); }
    }
    if (window.QuilldoveUpdater && typeof window.QuilldoveUpdater.handleBack === 'function') {
      try { if (window.QuilldoveUpdater.handleBack() === true) return 'handled'; } catch (err) { console.error('updater back failed', err); }
    }
    if (window.QuilldoveExportUI && typeof window.QuilldoveExportUI.handleBack === 'function') {
      try { if (window.QuilldoveExportUI.handleBack() === true) return 'handled'; } catch (err) { console.error('export back failed', err); }
    }
    if (state.moreOpen) { closeReaderMore(); return 'handled'; }
    if (state.overlays.confirm) { closeConfirm(); return 'handled'; }
    if (state.overlays.lightbox) { closeLightbox(); return 'handled'; }
    if (state.overlays.diagram) { closeDiagram(); return 'handled'; }
    if (state.overlays.sheet) { closeAppearance(); return 'handled'; }
    if (state.overlays.outline) { closeOutline(); return 'handled'; }
    if (state.overlays.drawer) { closeDrawer(); return 'handled'; }
    if (state.search.open) { closeSearch(); return 'handled'; }
    if (state.view === 'reader') { goBackFromReader(); return 'handled'; }
    if (state.view === 'folder') { switchView('home'); return 'handled'; }
    return 'exit';
  }

  function handleAction(actionEl) {
    const action = actionEl.dataset.action;
    if (!action) return;
    switch (action) {
      case 'new-document':
        if (window.QuilldoveEditor && typeof window.QuilldoveEditor.openNew === 'function') window.QuilldoveEditor.openNew();
        break;
      case 'edit-document':
        if (window.QuilldoveEditor && typeof window.QuilldoveEditor.openCurrent === 'function') window.QuilldoveEditor.openCurrent();
        break;
      case 'open-update':
        if (window.QuilldoveUpdater && typeof window.QuilldoveUpdater.open === 'function') window.QuilldoveUpdater.open();
        break;
      case 'pick-file':
        requestPickFile();
        break;
      case 'pick-folder':
        requestPickFolder();
        break;
      case 'open-drawer':
        openDrawer();
        break;
      case 'close-drawer':
        closeDrawer();
        break;
      case 'open-folder':
        requestOpenFolder(actionEl.dataset.folder);
        break;
      case 'remove-folder':
        askRemoveFolder(actionEl.dataset.folder);
        break;
      case 'open-recent':
        requestOpenRecent(actionEl.dataset.key);
        break;
      case 'open-library-doc':
        requestOpenLibraryDoc(actionEl.dataset.folder, actionEl.dataset.rel, actionEl.dataset.title || '');
        break;
      case 'clear-recents':
        askClearRecents();
        break;
      case 'back':
        handleBack();
        break;
      case 'toggle-theme': {
        const next = effectiveTheme() === 'dark' ? 'light' : 'dark';
        applySettingsPatch({ theme: next }, { persist: 'now' });
        break;
      }
      case 'open-appearance':
        openAppearance();
        break;
      case 'set-language': {
        const language = actionEl.dataset.language === 'en' ? 'en' : 'zh-CN';
        if (language !== settings.language) applySettingsPatch({ language: language }, { persist: 'now' });
        break;
      }
      case 'toggle-reader-more':
        toggleReaderMore();
        break;
      case 'open-export':
        closeReaderMore();
        if (window.QuilldoveExportUI && typeof window.QuilldoveExportUI.open === 'function') window.QuilldoveExportUI.open();
        break;
      case 'close-sheet':
        closeAppearance();
        break;
      case 'set-theme': {
        const theme = actionEl.dataset.theme;
        if (theme === 'system') systemDark = readNativeSystemTheme();
        if (theme === 'light' || theme === 'dark' || theme === 'system') applySettingsPatch({ theme: theme }, { persist: 'now' });
        break;
      }
      case 'select-accent':
        chooseAccent(actionEl.dataset.accent, { persist: true, closeCustom: true });
        break;
      case 'toggle-custom-color': {
        setCustomPanel(!state.customOpen);
        if (state.customOpen) syncAppearanceUI();
        else syncAppearanceUI({ sliders: false });
        break;
      }
      case 'font-dec':
        adjustFontSize(-1, true);
        break;
      case 'font-inc':
        adjustFontSize(1, true);
        break;
      case 'set-font-family': {
        const family = actionEl.dataset.family === 'sans' ? 'sans' : 'serif';
        if (family !== settings.fontFamily) applySettingsPatch({ fontFamily: family }, { persist: 'now' });
        break;
      }
      case 'open-outline':
        openOutline();
        break;
      case 'close-outline':
        closeOutline();
        break;
      case 'scroll-to-heading':
        closeOutline();
        scrollToAnchor(actionEl.dataset.headingId, { smooth: true });
        break;
      case 'open-search':
        openSearch();
        break;
      case 'close-search':
        closeSearch();
        break;
      case 'search-prev':
        stepSearch(-1);
        break;
      case 'search-next':
        stepSearch(1);
        break;
      case 'back-to-top':
        scrollReaderTo(0, true);
        break;
      case 'close-lightbox':
        closeLightbox();
        break;
      case 'open-diagram':
        openDiagram(actionEl.dataset.diagramId);
        break;
      case 'close-diagram':
        closeDiagram();
        break;
      case 'diagram-zoom-in':
        zoomDiagram(1.25);
        break;
      case 'diagram-zoom-out':
        zoomDiagram(0.8);
        break;
      case 'diagram-reset':
        resetDiagramZoom();
        break;
      case 'copy-code':
        onCopyCode(actionEl);
        break;
      case 'confirm-cancel':
        closeConfirm();
        break;
      case 'confirm-ok': {
        const callback = state.confirmAction;
        closeConfirm();
        if (typeof callback === 'function') callback();
        break;
      }
      default:
        break;
    }
  }

  function installBridge() {
    window.__bridge = {
      receive: function (event) {
        handleNativeEvent(event);
      },
      handleBack: function () {
        return handleBack();
      }
    };
  }

  function handleNativeEvent(evt) {
    if (typeof evt === 'string') {
      try { evt = JSON.parse(evt); } catch (e) { return; }
    }
    if (!evt || typeof evt !== 'object') return;
    try {
      if (evt.type === 'update') {
        if (window.QuilldoveUpdater && typeof window.QuilldoveUpdater.onNativeEvent === 'function') window.QuilldoveUpdater.onNativeEvent(evt);
        return;
      }
      if (evt.type === 'systemTheme') {
        applySystemThemeValue(evt.dark !== undefined ? evt.dark : (evt.theme !== undefined ? evt.theme : evt.value));
        return;
      }
      if (evt.type === 'editDocument' || evt.type === 'saveResult' || evt.type === 'pickerCancelled') {
        if (window.QuilldoveEditor && typeof window.QuilldoveEditor.onNativeEvent === 'function') window.QuilldoveEditor.onNativeEvent(evt);
        return;
      }
      if (evt.type === 'exportResult') {
        if (window.QuilldoveExportUI && typeof window.QuilldoveExportUI.onNativeEvent === 'function') window.QuilldoveExportUI.onNativeEvent(evt);
        return;
      }
      if (evt.type === 'document') {
        hideLoadingAfterEvent();
        const returnView = state.pendingOpenReturn === 'folder' ? 'folder' : 'home';
        state.pendingOpenReturn = 'home';
        openDocument(evt.doc, { returnView: returnView });
        return;
      }
      if (evt.type === 'error') {
        hideLoadingAfterEvent();
        state.pendingOpenReturn = 'home';
        toast(evt.message || T('操作没有完成，请重试。'), 3000);
        return;
      }
      if (evt.type === 'folder') {
        hideLoadingAfterEvent();
        state.pendingOpenReturn = 'home';
        state.activeFolder = evt.folder || null;
        state.activeFolderDocs = Array.isArray(evt.docs) ? evt.docs.filter((d) => d && typeof d === 'object') : [];
        applyBootstrapData(evt.bootstrap || {});
        renderFolder();
        state.scroll.folder = 0;
        switchView('folder', { initial: false });
        return;
      }
      if (evt.type === 'folderPicked') {
        hideLoadingAfterEvent();
        state.activeFolderDocs = Array.isArray(evt.docs) ? evt.docs.filter((d) => d && typeof d === 'object') : [];
        if (evt.matchedDoc) {
          const returnView = state.pickFolderReturn === 'folder' ? 'folder' : 'home';
          state.pickFolderReturn = 'home';
          state.matchName = '';
          state.pendingOpenReturn = 'home';
          applyBootstrapData(evt.bootstrap || {});
          if (evt.folder) state.activeFolder = evt.folder;
          openDocument(evt.matchedDoc, { returnView: returnView });
          return;
        }
        state.activeFolder = evt.folder || null;
        applyBootstrapData(evt.bootstrap || {});
        renderFolder();
        state.scroll.folder = 0;
        switchView('folder', { initial: false });
        if (evt.matchRequested) toast(T('没有找到同名文档，已打开文件夹，请手动选择。'), 3000);
        state.matchName = '';
        state.pickFolderReturn = 'home';
        return;
      }
      if (evt.type === 'bootstrap' || (Array.isArray(evt.folders) || Array.isArray(evt.recents))) {
        hideLoadingAfterEvent();
        state.pendingOpenReturn = 'home';
        applyBootstrapData(evt);
        if (state.pendingBootstrapToast) {
          toast(state.pendingBootstrapToast);
          state.pendingBootstrapToast = '';
        }
        return;
      }
      if (evt.type) console.warn('unknown native event', evt.type);
    } catch (err) {
      hideLoadingAfterEvent();
      console.error('failed to handle native event', err);
      toast(T('操作没有完成，请重试。'));
    }
  }

  function bindEvents() {
    document.addEventListener('click', function (event) {
      if (state.moreOpen && !(event.target.closest && (event.target.closest('#readerMoreMenu') || event.target.closest('#moreBtn')))) {
        closeReaderMore();
      }
      const actionEl = event.target.closest ? event.target.closest('[data-action]') : null;
      if (!actionEl) return;
      handleAction(actionEl);
    });

    els.drawerScrim.addEventListener('click', function () { closeDrawer(); });
    els.readerView.addEventListener('scroll', onReaderScroll, { passive: true });

    els.readerContent.addEventListener('click', function (event) {
      const img = event.target.closest ? event.target.closest('img') : null;
      if (img && els.readerContent.contains(img)) {
        const src = img.currentSrc || img.src;
        if (img.dataset.loaded === '1' || src) {
          event.preventDefault();
          openLightbox(src, img.getAttribute('alt') || '');
        }
        return;
      }
      const anchor = event.target.closest ? event.target.closest('a') : null;
      if (anchor && els.readerContent.contains(anchor)) handleLinkClick(event, anchor);
    });

    els.lightbox.addEventListener('click', function (event) {
      if (event.target.closest && (event.target.closest('.lightbox-close') || event.target.closest('img'))) return;
      closeLightbox();
    });

    els.hueRange.addEventListener('input', onColorSliderInput);
    els.satRange.addEventListener('input', onColorSliderInput);
    els.lightRange.addEventListener('input', onColorSliderInput);
    [els.hueRange, els.satRange, els.lightRange].forEach(function (input) {
      input.addEventListener('change', function () { persistSettingsNow(); });
    });
    els.hexInput.addEventListener('input', function () { applyHexInput(false); });
    els.hexInput.addEventListener('change', function () { applyHexInput(true); });
    els.hexInput.addEventListener('blur', function () {
      if (els.hexInput.classList.contains('invalid')) applyHexInput(true);
    });

    els.fontSizeRange.addEventListener('input', function () {
      adjustFontSize(Number(els.fontSizeRange.value) - settings.fontSize, false);
    });
    els.fontSizeRange.addEventListener('change', function () { persistSettingsNow(); });

    els.searchInput.addEventListener('input', function () {
      if (searchTimer) clearTimeout(searchTimer);
      searchTimer = setTimeout(function () {
        searchTimer = 0;
        runSearch(els.searchInput.value);
      }, 120);
    });
    els.searchInput.addEventListener('keydown', function (event) {
      if (event.key === 'Enter') {
        event.preventDefault();
        if (searchTimer) { clearTimeout(searchTimer); searchTimer = 0; runSearch(els.searchInput.value); }
        if (event.shiftKey) stepSearch(-1); else stepSearch(1);
      } else if (event.key === 'Escape') {
        event.preventDefault();
        closeSearch();
      }
    });

    document.addEventListener('keydown', function (event) {
      if (event.key === 'Escape') {
        if (state.overlays.confirm || state.overlays.lightbox || state.overlays.diagram || state.overlays.sheet || state.overlays.outline || state.overlays.drawer || state.search.open) {
          event.preventDefault();
          handleBack();
        }
        return;
      }
      const modifier = event.ctrlKey || event.metaKey;
      if (modifier && !event.altKey && (event.key === 'f' || event.key === 'F')) {
        if (state.view === 'reader' && !state.overlays.confirm && !state.overlays.lightbox && !state.overlays.diagram && !state.overlays.sheet && !state.overlays.outline) {
          event.preventDefault();
          openSearch();
        }
      }
    });

    window.addEventListener('resize', function () {
      if (state.overlays.diagram) {
        const d = state.diagram;
        const viewport = els.diagramViewport;
        d.baseWidth = Math.min(d.naturalWidth, Math.max(260, (viewport.clientWidth || window.innerWidth || 720) - 36 - 46));
        applyDiagramZoom(false);
      }
    });

    if (window.matchMedia) {
      mediaDark = window.matchMedia('(prefers-color-scheme: dark)');
      if (typeof mediaDark.addEventListener === 'function') mediaDark.addEventListener('change', onSystemThemeChange);
      else if (typeof mediaDark.addListener === 'function') mediaDark.addListener(onSystemThemeChange);
    }
  }

  // ---------------------------------------------------------------------------
  // Browser preview helpers (the real app always runs through the Android bridge)
  // ---------------------------------------------------------------------------

  function openBrowserFilePicker() {
    const input = el('input');
    input.type = 'file';
    input.accept = '.md,.markdown,.mdown,.mkd,.txt,text/markdown,text/plain';
    input.style.display = 'none';
    document.body.appendChild(input);
    const clean = function () { if (input.parentNode) input.parentNode.removeChild(input); };
    input.addEventListener('change', function () {
      const file = input.files && input.files[0];
      if (!file) { clean(); return; }
      if (file.size > MAX_DOC_SIZE) { toast(T('文件超过 8 MB，无法在浏览器预览中打开。')); clean(); return; }
      file.text().then(function (text) {
        clean();
        openDocument({
          title: stripExt(file.name || T('未命名文档')), name: file.name || T('未命名文档'), markdown: text,
          folderId: null, folderName: null, relativePath: null, pathLabel: T('本地文件'), source: 'file',
          key: null, uriString: '', fragment: '', size: file.size || 0, modified: file.lastModified || 0
        }, { returnView: 'home' });
      }).catch(function () { clean(); toast(T('无法读取这个文件，请重试。')); });
    });
    input.addEventListener('cancel', clean);
    input.click();
  }

  // ---------------------------------------------------------------------------
  // Initialization
  // ---------------------------------------------------------------------------

  function cacheEls() {
    els = {
      sidebar: $('sidebar'), drawerScrim: $('drawerScrim'), topbarTitle: $('topbarTitle'), topbarEyebrow: $('topbarEyebrow'),
      menuBtn: $('menuBtn'), backBtn: $('backBtn'), themeBtn: $('themeBtn'), appearanceBtn: $('appearanceBtn'),
      moreBtn: $('moreBtn'), readerMoreMenu: $('readerMoreMenu'),
      outlineBtn: $('outlineBtn'), searchBtn: $('searchBtn'), progressTrack: $('progressTrack'), progressFill: $('progressFill'),
      homeView: $('homeView'), folderView: $('folderView'), readerView: $('readerView'),
      recentsSection: $('recentsSection'), foldersSection: $('foldersSection'), welcomeCard: $('welcomeCard'),
      recentList: $('recentList'), folderList: $('folderList'), folderCount: $('folderCount'),
      sideRecents: $('sideRecents'), sideFolders: $('sideFolders'),
      folderTitle: $('folderTitle'), folderSub: $('folderSub'), folderDocList: $('folderDocList'),
      docPath: $('docPath'), docTitle: $('docTitle'), docMeta: $('docMeta'), docNotices: $('docNotices'),
      readerContent: $('readerContent'), docEnd: $('docEnd'), backToTop: $('backToTop'),
      searchBar: $('searchBar'), searchInput: $('searchInput'), searchCount: $('searchCount'), searchPrev: $('searchPrev'), searchNext: $('searchNext'),
      loadingOverlay: $('loadingOverlay'), loadingTitle: $('loadingTitle'), loadingDetail: $('loadingDetail'),
      outlineOverlay: $('outlineOverlay'), outlineList: $('outlineList'),
      appearanceOverlay: $('appearanceOverlay'), accentSwatches: $('accentSwatches'),
      customColorToggle: $('customColorToggle'), customColorPanel: $('customColorPanel'), customChip: $('customChip'),
      customColorHex: $('customColorHex'), hueRange: $('hueRange'), satRange: $('satRange'), lightRange: $('lightRange'),
      hueValue: $('hueValue'), satValue: $('satValue'), lightValue: $('lightValue'),
      hexInput: $('hexInput'), hexPreview: $('hexPreview'),
      fontSizeValue: $('fontSizeValue'), fontSizeRange: $('fontSizeRange'), fontDec: document.querySelector('[data-action="font-dec"]'), fontInc: document.querySelector('[data-action="font-inc"]'),
      confirmOverlay: $('confirmOverlay'), confirmTitle: $('confirmTitle'), confirmText: $('confirmText'), confirmOkBtn: $('confirmOkBtn'),
      lightbox: $('lightbox'), lightboxBody: $('lightboxBody'), lightboxCaption: $('lightboxCaption'),
      diagramOverlay: $('diagramOverlay'), diagramViewport: $('diagramViewport'), diagramStage: $('diagramStage'), diagramZoomLabel: $('diagramZoomLabel'),
      toast: $('toast')
    };
  }

  function readInitialLanguage() {
    if (NATIVE) return normalizedLanguage(bridgeCall('getLanguage'));
    try {
      const saved = JSON.parse(localStorage.getItem(THEME_STORAGE) || 'null');
      return normalizedLanguage(saved && saved.language);
    } catch (err) {
      return 'zh-CN';
    }
  }

  function init() {
    cacheEls();
    installBridge();
    settings = normalizeSettings(Object.assign({}, settings, { language: readInitialLanguage() }));
    if (I18N) I18N.init(settings.language);
    buildSwatches();
    initMarkdown();
    bindEvents();
    if (window.QuilldoveProfile && typeof window.QuilldoveProfile.init === 'function') {
      try {
        window.QuilldoveProfile.init({
          getProfile: function () { return settings.profile; },
          saveProfile: function (profile) {
            applySettingsPatch({ profile: window.QuilldoveProfile.normalizeProfile(profile) }, { persist: 'now' });
          },
          closeDrawer: closeDrawer,
          toast: toast
        });
      } catch (err) { console.error('profile init failed', err); }
    }
    systemDark = readNativeSystemTheme();
    applyVisualSettings();
    syncAppearanceUI();
    renderHome();
    renderSidebar();
    switchView('home', { initial: true });

    let bootstrap = null;
    if (NATIVE) {
      try {
        const raw = bridgeCall('getBootstrap');
        bootstrap = typeof raw === 'string' ? JSON.parse(raw) : raw;
      } catch (err) {
        console.error('bootstrap failed', err);
        bootstrap = null;
      }
    } else {
      try {
        const saved = localStorage.getItem(THEME_STORAGE);
        if (saved) applyServerSettings(JSON.parse(saved));
      } catch (err) { /* ignore preview storage errors */ }
    }
    if (bootstrap && typeof bootstrap === 'object') {
      applyBootstrapData(bootstrap);
      state.pendingOpenReturn = 'home';
      switchView('home', { initial: true });
    }
    if (NATIVE) {
      try { bridgeCall('onPageReady'); } catch (err) { console.error('onPageReady failed', err); }
      if (state.autoCheck) {
        try {
          if (typeof window.Android.checkForUpdatesAuto === 'function') window.Android.checkForUpdatesAuto();
        } catch (err) { console.error('auto update check failed', err); }
      }
    }
    window.__quilldove = {
      state: state,
      version: APP_VERSION,
      getSettings: function () { return Object.assign({}, settings); },
      openDocument: openDocument,
      receive: handleNativeEvent,
      handleBack: handleBack,
      themeKey: themeKey,
      systemThemeState: function () {
        return { source: typeof systemDark === 'boolean' ? 'native' : 'media', dark: systemThemeDark() };
      },
      readingUnits: readingUnits,
      toast: toast,
      escapeHtml: escapeHtml,
      resolveRelativePath: resolveRelativePath,
      dirnameOf: dirnameOf,
      formatBytes: formatBytes,
      displayTitle: displayTitle,
      stripExt: stripExt,
      isMarkdownName: isMarkdownName,
      prepareForEditor: prepareForEditor,
      applySavedDocument: applySavedDocument,
      setAutoCheck: function (enabled) { state.autoCheck = !!enabled; }
    };
    if (window.QuilldoveExportUI && typeof window.QuilldoveExportUI.init === 'function') {
      try { window.QuilldoveExportUI.init(window.__quilldove); } catch (err) { console.error('export ui init failed', err); }
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
