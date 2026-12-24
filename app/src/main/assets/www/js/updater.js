/* Quilldove · 应用内更新
 * 原生 UpdateManager 负责访问 GitHub Releases、下载与验签；
 * 这里只负责把事件呈现成简洁的更新面板，并转发用户动作。
 */
(function () {
  'use strict';

  var DEFAULT_REPO = 'Oscolligraph/quilldove';
  var mounted = false;
  var initialized = false;
  var bootstrapped = false;
  var panelOpen = false;
  var autoTimer = null;
  var autoCheckScheduled = false;
  var lastFocused = null;
  var els = {};
  var notesMd = null;

  var state = {
    stage: 'idle',
    version: '',
    repo: DEFAULT_REPO,
    userInitiated: false,
    latestVersion: '',
    tag: '',
    notes: '',
    notesHtml: '',
    assetName: '',
    assetSize: 0,
    publishedAt: '',
    progress: 0,
    downloaded: 0,
    total: 0,
    size: 0,
    versionCode: 0,
    message: '',
    errorAction: 'check',
    hasUpdate: false,
    cancelling: false,
    autoCheck: true,
    notifiedVersion: '',
    downloadedToastVersion: ''
  };

  function ui() {
    return window.__quilldove || null;
  }

  function appVersion() {
    var api = ui();
    return (api && api.version) || '2.0.0';
  }

  function repoName() {
    return state.repo || DEFAULT_REPO;
  }

  function nativeAvailable() {
    return !!(window.Android && typeof window.Android.checkForUpdates === 'function');
  }

  function notice(text) {
    if (!text) return;
    var api = ui();
    if (api && typeof api.toast === 'function') {
      try { api.toast(text); return; } catch (err) { /* fall through to a small fallback */ }
    }
    // 浏览器预览或极早调用时的最小兜底；原生内始终走 app.js 的 toast。
    var node = document.createElement('div');
    node.className = 'toast';
    node.setAttribute('role', 'status');
    node.textContent = text;
    document.body.appendChild(node);
    window.setTimeout(function () { if (node.parentNode) node.parentNode.removeChild(node); }, 2400);
  }

  function formatBytes(bytes) {
    var n = Number(bytes) || 0;
    if (n <= 0) return '0 B';
    var units = ['B', 'KB', 'MB', 'GB'];
    var i = Math.min(units.length - 1, Math.floor(Math.log(n) / Math.log(1024)));
    var value = n / Math.pow(1024, i);
    return (i === 0 ? Math.round(value) : value.toFixed(value >= 100 ? 0 : value >= 10 ? 1 : 2)) + ' ' + units[i];
  }

  function formatBytesSafe(bytes) {
    var api = ui();
    if (api && typeof api.formatBytes === 'function') {
      try { return api.formatBytes(Number(bytes) || 0); } catch (err) { /* use local */ }
    }
    return formatBytes(bytes);
  }

  function escapeHtml(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function setHidden(node, hidden) {
    if (node) node.hidden = !!hidden;
  }

  function renderNotes(markdown) {
    var source = String(markdown || '').trim();
    if (!source) return '';
    try {
      if (!notesMd && window.markdownit) {
        notesMd = window.markdownit({ html: false, linkify: true, breaks: true, typographer: false });
      }
      var dirty = notesMd ? notesMd.render(source) : '<p>' + escapeHtml(source).replace(/\n/g, '<br>') + '</p>';
      if (window.DOMPurify && typeof window.DOMPurify.sanitize === 'function') {
        return window.DOMPurify.sanitize(dirty, {
          USE_PROFILES: { html: true },
          FORBID_TAGS: ['style', 'form', 'input', 'button', 'textarea', 'select', 'option', 'iframe', 'frame', 'object', 'embed', 'img', 'picture', 'svg', 'math', 'video', 'audio', 'source'],
          FORBID_ATTR: ['style', 'srcset', 'formaction']
        });
      }
      return '<p>' + escapeHtml(source).replace(/\n/g, '<br>') + '</p>';
    } catch (err) {
      return '<p>' + escapeHtml(source).replace(/\n/g, '<br>') + '</p>';
    }
  }

  // ---------------------------------------------------------------------------
  // Markup
  // ---------------------------------------------------------------------------
  function ensureMounted() {
    if (mounted) return true;
    var root = document.getElementById('updaterRoot');
    if (!root) return false;
    root.innerHTML = [
      '<div class="up-overlay" id="upOverlay" role="dialog" aria-modal="true" aria-labelledby="upTitle" hidden>',
      '  <section class="up-sheet" id="upSheet" tabindex="-1" aria-describedby="upLead">',
      '    <header class="up-head">',
      '      <div>',
      '        <div class="up-eyebrow">SOFTWARE UPDATE</div>',
      '        <h2 id="upTitle">检查更新</h2>',
      '      </div>',
      '      <button type="button" class="icon-btn up-close" id="upClose" aria-label="关闭更新面板" title="关闭">',
      '        <svg class="icon" aria-hidden="true"><use href="#i-x"></use></svg>',
      '      </button>',
      '    </header>',
      '    <div class="up-body">',
      '      <div class="up-version-line">',
      '        <span class="up-version-pill" id="upCurrentVersion">当前 v2.0.0</span>',
      '        <span class="up-repo" id="upRepo">Oscolligraph/quilldove</span>',
      '      </div>',
      '      <p class="up-lead" id="upLead">从 GitHub Releases 获取官方版本。安装包会校验应用归属与签名，更新不会丢失本地文档和文件夹授权。</p>',
      '      <section class="up-status-card" id="upStatusCard" aria-live="polite" aria-atomic="true">',
      '        <h3 class="up-status-title" id="upStatusTitle"></h3>',
      '        <p class="up-status-text" id="upStatusText"></p>',
      '        <div class="up-meta" id="upMeta" hidden></div>',
      '        <div class="up-progress" id="upProgress" role="progressbar" aria-label="更新下载进度" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0" hidden>',
      '          <div class="up-progress-fill" id="upProgressFill"></div>',
      '        </div>',
      '        <div class="up-notes" id="upNotes" hidden></div>',
      '      </section>',
      '      <div class="up-auto-row">',
      '        <div class="up-auto-copy">',
      '          <div class="up-auto-title">启动时自动检查更新</div>',
      '          <div class="up-auto-note">只访问 GitHub Releases 检查版本；不会上传任何阅读内容。</div>',
      '        </div>',
      '        <input class="up-switch" id="upAutoSwitch" type="checkbox" role="switch" aria-label="启动时自动检查更新">',
      '      </div>',
      '    </div>',
      '    <footer class="up-actions">',
      '      <button type="button" class="btn btn-secondary" id="upCancelDownloadBtn" hidden>取消下载</button>',
      '      <button type="button" class="btn btn-primary" id="upPrimaryBtn">检查更新</button>',
      '    </footer>',
      '  </section>',
      '</div>'
    ].join('\n');
    els = {
      overlay: document.getElementById('upOverlay'),
      sheet: document.getElementById('upSheet'),
      close: document.getElementById('upClose'),
      versionPill: document.getElementById('upCurrentVersion'),
      repo: document.getElementById('upRepo'),
      card: document.getElementById('upStatusCard'),
      title: document.getElementById('upStatusTitle'),
      text: document.getElementById('upStatusText'),
      meta: document.getElementById('upMeta'),
      progress: document.getElementById('upProgress'),
      progressFill: document.getElementById('upProgressFill'),
      notes: document.getElementById('upNotes'),
      autoSwitch: document.getElementById('upAutoSwitch'),
      cancelBtn: document.getElementById('upCancelDownloadBtn'),
      primaryBtn: document.getElementById('upPrimaryBtn')
    };
    bindDom();
    mounted = true;
    return true;
  }

  function bindDom() {
    if (els.close) els.close.addEventListener('click', closePanel);
    if (els.overlay) {
      els.overlay.addEventListener('click', function (event) {
        if (event.target === els.overlay) closePanel();
      });
    }
    if (els.primaryBtn) els.primaryBtn.addEventListener('click', onPrimaryClick);
    if (els.cancelBtn) {
      els.cancelBtn.addEventListener('click', function () {
        if (state.stage !== 'downloading' || state.cancelling) return;
        state.cancelling = true;
        try {
          if (window.Android && typeof window.Android.cancelUpdateDownload === 'function') {
            window.Android.cancelUpdateDownload();
          }
        } catch (err) {
          state.cancelling = false;
          notice('暂时无法取消下载，请稍候重试。');
        }
        render();
      });
    }
    if (els.autoSwitch) {
      els.autoSwitch.addEventListener('change', function () {
        var enabled = !!els.autoSwitch.checked;
        state.autoCheck = enabled;
        try {
          if (window.Android && typeof window.Android.setAutoCheck === 'function') {
            window.Android.setAutoCheck(enabled);
          }
        } catch (err) { /* 偏好仍会在本次会话中生效 */ }
        var api = ui();
        if (api && typeof api.setAutoCheck === 'function') {
          try { api.setAutoCheck(enabled); } catch (err) { /* optional */ }
        }
        notice(enabled ? '已开启启动时自动检查更新。' : '已关闭启动时自动检查更新。');
      });
    }
    if (els.notes) {
      els.notes.addEventListener('click', function (event) {
        var anchor = event.target && event.target.closest ? event.target.closest('a') : null;
        if (!anchor) return;
        event.preventDefault();
        var href = anchor.getAttribute('href') || '';
        if (!/^(https?:\/\/|mailto:)/i.test(href)) return;
        try { if (window.Android && typeof window.Android.copyText === 'function') window.Android.copyText(href); } catch (err) { /* optional */ }
        if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function' && !nativeAvailable()) {
          try { navigator.clipboard.writeText(href).catch(function () {}); } catch (err) { /* optional */ }
        }
        notice('外部链接已复制，可到浏览器中打开。');
      });
    }
    document.addEventListener('keydown', function (event) {
      if (event.key === 'Escape' && panelOpen) {
        event.preventDefault();
        handleBack();
      }
    });
  }

  // ---------------------------------------------------------------------------
  // State transitions
  // ---------------------------------------------------------------------------
  function syncFromUi() {
    var api = ui();
    state.version = appVersion();
    if (api && api.state && typeof api.state.autoCheck === 'boolean') {
      state.autoCheck = api.state.autoCheck;
    }
  }

  function bumpVersionDisplay() {
    if (els.versionPill) els.versionPill.textContent = '当前 v' + (state.version || appVersion());
    if (els.repo) els.repo.textContent = repoName();
  }

  function syncAutoSwitch() {
    if (!els.autoSwitch) return;
    if (document.activeElement === els.autoSwitch) {
      // 用户正在拨动时不要打断；下一次打开面板会重新同步。
      els.autoSwitch.checked = !!state.autoCheck;
      return;
    }
    els.autoSwitch.checked = !!state.autoCheck;
  }

  function updateBadge() {
    var badge = document.getElementById('updateBadge');
    if (badge) badge.hidden = !state.hasUpdate;
    var entry = document.getElementById('updateEntryBtn');
    if (entry) {
      if (state.hasUpdate && state.latestVersion) entry.setAttribute('aria-label', '检查更新，发现新版本 v' + state.latestVersion);
      else entry.setAttribute('aria-label', '检查更新');
    }
  }

  function resetRelease() {
    state.latestVersion = '';
    state.tag = '';
    state.notes = '';
    state.notesHtml = '';
    state.assetName = '';
    state.assetSize = 0;
    state.publishedAt = '';
    state.size = 0;
    state.versionCode = 0;
  }

  function handleNativeEvent(evt) {
    if (!evt || (evt.type && evt.type !== 'update')) return;
    var stage = String(evt.stage || '');
    if (!stage) return;
    if (evt.version) state.version = String(evt.version);
    if (evt.repo) state.repo = String(evt.repo);
    var previous = state.stage;

    if (stage === 'checking') {
      state.stage = 'checking';
      state.userInitiated = !!evt.userInitiated;
      state.message = '';
      state.cancelling = false;
      state.progress = 0;
      state.downloaded = 0;
      state.total = 0;
    } else if (stage === 'none') {
      resetRelease();
      state.stage = 'none';
      state.userInitiated = !!evt.userInitiated;
      state.latestVersion = String(evt.latestVersion || '');
      state.hasUpdate = false;
      state.message = '';
      state.cancelling = false;
      state.progress = 0;
    } else if (stage === 'available') {
      state.stage = 'available';
      state.userInitiated = !!evt.userInitiated;
      state.latestVersion = String(evt.latestVersion || '');
      state.tag = String(evt.tag || '');
      state.notes = String(evt.notes || '');
      state.notesHtml = renderNotes(state.notes);
      state.assetName = String(evt.assetName || '');
      state.assetSize = Number(evt.assetSize) || 0;
      state.publishedAt = String(evt.publishedAt || '');
      state.progress = 0;
      state.downloaded = 0;
      state.total = 0;
      state.size = 0;
      state.versionCode = 0;
      state.message = '';
      state.cancelling = false;
      state.hasUpdate = true;
      if (!panelOpen && state.latestVersion && state.notifiedVersion !== state.latestVersion) {
        state.notifiedVersion = state.latestVersion;
        notice('发现新版本 v' + state.latestVersion + '，可在“检查更新”中查看。');
      }
    } else if (stage === 'downloading') {
      state.stage = 'downloading';
      state.progress = Math.max(0, Math.min(100, Number(evt.progress) || 0));
      state.downloaded = Math.max(0, Number(evt.downloaded) || 0);
      state.total = Math.max(0, Number(evt.total) || 0);
      state.cancelling = false;
      state.message = '';
    } else if (stage === 'downloaded') {
      state.stage = 'downloaded';
      state.latestVersion = String(evt.latestVersion || state.latestVersion);
      state.versionCode = Number(evt.versionCode) || state.versionCode;
      state.size = Number(evt.size) || state.size;
      state.progress = 100;
      state.hasUpdate = true;
      state.cancelling = false;
      state.message = '';
      if (!panelOpen && state.latestVersion && state.downloadedToastVersion !== state.latestVersion) {
        state.downloadedToastVersion = state.latestVersion;
        notice('更新已下载，可在“检查更新”中安装。');
      }
    } else if (stage === 'installPermission') {
      state.stage = 'installPermission';
      state.message = String(evt.message || '请允许Quilldove安装未知应用。授权后返回Quilldove，将自动继续安装。');
      state.cancelling = false;
    } else if (stage === 'installing') {
      state.stage = 'installing';
      state.latestVersion = String(evt.latestVersion || state.latestVersion);
      state.message = '';
      state.cancelling = false;
    } else if (stage === 'error') {
      var message = String(evt.message || '发生未知错误，请稍后重试。');
      var cancelled = previous === 'downloading' && /取消/.test(message);
      if (cancelled) {
        state.stage = state.latestVersion ? 'available' : 'error';
        state.errorAction = state.latestVersion ? 'check' : 'check';
        state.message = '';
        state.progress = 0;
        state.downloaded = 0;
        state.total = 0;
        state.cancelling = false;
        notice('已取消更新下载。');
      } else {
        state.stage = 'error';
        state.errorAction = previous === 'downloading' ? 'download' : 'check';
        state.message = message;
        state.cancelling = false;
        if (!state.errorAction || state.errorAction === 'check') state.hasUpdate = false;
        if (evt.userInitiated !== false && !panelOpen) notice('更新失败：' + message);
      }
    } else {
      return;
    }
    render();
    updateBadge();
  }

  // ---------------------------------------------------------------------------
  // Rendering
  // ---------------------------------------------------------------------------
  function primaryAction() {
    if (!nativeAvailable()) {
      state.stage = 'error';
      state.errorAction = 'check';
      state.userInitiated = true;
      state.message = '更新功能需要在 Android 应用中使用。';
      render();
      return;
    }
    try {
      window.Android.checkForUpdates();
    } catch (err) {
      state.stage = 'error';
      state.errorAction = 'check';
      state.message = '无法启动更新检查，请重新打开Quilldove后再试。';
      render();
    }
  }

  function startDownload() {
    if (!nativeAvailable()) {
      primaryAction();
      return;
    }
    state.stage = 'downloading';
    state.progress = 0;
    state.downloaded = 0;
    state.total = state.assetSize || 0;
    state.cancelling = false;
    state.message = '';
    render();
    try {
      window.Android.downloadUpdate();
    } catch (err) {
      state.stage = state.latestVersion ? 'available' : 'error';
      state.message = '无法开始下载更新，请稍后重试。';
      if (state.stage === 'error') state.errorAction = 'download';
      render();
      notice(state.message);
    }
  }

  function startInstall() {
    if (!nativeAvailable()) return;
    try {
      window.Android.installUpdate();
    } catch (err) {
      state.stage = 'error';
      state.errorAction = 'download';
      state.message = '无法打开系统安装器，请稍后重试。';
      render();
    }
  }

  function onPrimaryClick() {
    if (!nativeAvailable()) {
      primaryAction();
      return;
    }
    if (state.stage === 'available') {
      startDownload();
    } else if (state.stage === 'downloaded') {
      startInstall();
    } else if (state.stage === 'error') {
      if (state.errorAction === 'download') startDownload();
      else primaryAction();
    } else if (state.stage === 'idle' || state.stage === 'none') {
      primaryAction();
    }
  }

  function appendMeta(parts) {
    if (!els.meta) return;
    els.meta.innerHTML = '';
    parts = parts.filter(function (part) { return !!part; });
    if (!parts.length) {
      els.meta.hidden = true;
      return;
    }
    parts.forEach(function (part) {
      var chip = document.createElement('span');
      chip.className = 'up-meta-item';
      chip.textContent = part;
      els.meta.appendChild(chip);
    });
    els.meta.hidden = false;
  }

  function releaseMeta() {
    var parts = [];
    if (state.latestVersion) parts.push('新版本 v' + state.latestVersion);
    if (state.assetSize > 0) parts.push('安装包 ' + formatBytesSafe(state.assetSize));
    else if (state.size > 0) parts.push('安装包 ' + formatBytesSafe(state.size));
    if (state.publishedAt) parts.push(String(state.publishedAt).slice(0, 10));
    return parts;
  }

  function render() {
    if (!mounted) return;
    bumpVersionDisplay();
    syncAutoSwitch();
    var stage = state.stage;
    var titleText = '';
    var bodyText = '';
    var spinner = false;
    var primaryText = '';
    var showPrimary = true;
    var primaryDisabled = false;
    var showCancel = false;
    var showProgress = false;
    var progress = Math.max(0, Math.min(100, Number(state.progress) || 0));
    var indeterminate = false;
    var showNotes = false;
    var metaParts = [];
    var cardClass = 'up-status-card';

    if (stage === 'idle') {
      titleText = '保持最新，安心阅读。';
      bodyText = '点击“检查更新”，从 GitHub Releases 获取Quilldove的最新版本。';
      primaryText = '检查更新';
    } else if (stage === 'checking') {
      titleText = '正在检查更新…';
      bodyText = '正在连接 GitHub Releases…';
      spinner = true;
      showPrimary = false;
    } else if (stage === 'none') {
      titleText = '已是最新版本';
      bodyText = '当前版本 v' + (state.version || appVersion()) + ' 已是最新，无需更新。';
      primaryText = '再次检查';
    } else if (stage === 'available') {
      cardClass += ' is-available';
      titleText = '发现新版本 v' + (state.latestVersion || '');
      bodyText = '新版本已发布，可以下载官方安装包。下载完成后会校验应用归属与签名。';
      primaryText = '下载更新';
      metaParts = releaseMeta();
      showNotes = !!state.notesHtml;
    } else if (stage === 'downloading') {
      cardClass += ' is-available';
      titleText = '正在下载更新…';
      if (state.total > 0) {
        bodyText = progress + '% · ' + formatBytesSafe(state.downloaded) + ' / ' + formatBytesSafe(state.total);
      } else {
        bodyText = state.downloaded > 0 ? ('已下载 ' + formatBytesSafe(state.downloaded)) : '正在获取安装包…';
      }
      showProgress = true;
      indeterminate = progress <= 0;
      primaryDisabled = true;
      showPrimary = false;
      showCancel = true;
      metaParts = releaseMeta();
      showNotes = !!state.notesHtml;
    } else if (stage === 'downloaded') {
      cardClass += ' is-available';
      titleText = '更新已准备就绪';
      bodyText = 'v' + (state.latestVersion || '') + ' 已下载并通过签名校验，可以安装。';
      progress = 100;
      showProgress = true;
      primaryText = '安装更新';
      metaParts = releaseMeta();
      showNotes = !!state.notesHtml;
    } else if (stage === 'installPermission') {
      cardClass += ' is-available';
      titleText = '需要安装权限';
      bodyText = state.message || '请允许Quilldove安装未知应用。授权后返回Quilldove，将自动继续安装。';
      showPrimary = false;
      metaParts = releaseMeta();
    } else if (stage === 'installing') {
      cardClass += ' is-available';
      titleText = '正在打开系统安装器…';
      bodyText = '按系统提示确认安装。完成后重新打开Quilldove即可使用新版本。';
      showPrimary = false;
    } else if (stage === 'error') {
      cardClass += ' is-error';
      titleText = state.errorAction === 'download' ? '下载更新失败' : '检查更新失败';
      bodyText = state.message || '请检查网络连接后重试。';
      primaryText = state.errorAction === 'download' ? '重试下载' : '重新检查';
      metaParts = state.errorAction === 'download' ? releaseMeta() : [];
      showNotes = state.errorAction === 'download' && !!state.notesHtml;
    } else {
      titleText = '保持最新，安心阅读。';
      bodyText = '点击“检查更新”，从 GitHub Releases 获取Quilldove的最新版本。';
      primaryText = '检查更新';
    }

    if (els.card) els.card.className = cardClass;
    if (els.title) {
      els.title.innerHTML = '';
      if (spinner) {
        var spin = document.createElement('span');
        spin.className = 'up-spinner';
        spin.setAttribute('aria-hidden', 'true');
        els.title.appendChild(spin);
      }
      els.title.appendChild(document.createTextNode(titleText));
    }
    if (els.text) els.text.textContent = bodyText;
    appendMeta(metaParts);
    setHidden(els.progress, !showProgress);
    if (els.progress) {
      els.progress.classList.toggle('is-indeterminate', indeterminate);
      els.progress.setAttribute('aria-valuenow', String(Math.round(progress)));
    }
    if (els.progressFill) els.progressFill.style.width = indeterminate ? '36%' : progress + '%';
    if (els.notes) {
      if (showNotes) {
        if (els.notes.getAttribute('data-html-for') !== state.notesHtml) {
          els.notes.innerHTML = state.notesHtml;
          els.notes.setAttribute('data-html-for', state.notesHtml);
        }
        els.notes.hidden = false;
      } else {
        els.notes.hidden = true;
      }
    }
    setHidden(els.primaryBtn, !showPrimary);
    if (els.primaryBtn) {
      els.primaryBtn.textContent = primaryText;
      els.primaryBtn.disabled = !!primaryDisabled;
    }
    setHidden(els.cancelBtn, !showCancel);
    if (els.cancelBtn) {
      els.cancelBtn.disabled = !!state.cancelling;
      els.cancelBtn.textContent = state.cancelling ? '正在取消…' : '取消下载';
    }
    if (els.overlay) els.overlay.hidden = !panelOpen;
  }

  // ---------------------------------------------------------------------------
  // Panel / lifecycle
  // ---------------------------------------------------------------------------
  function openPanel() {
    if (!ensureMounted()) return;
    syncFromUi();
    if (!panelOpen) lastFocused = document.activeElement;
    panelOpen = true;
    render();
    updateBadge();
    if (els.close) {
      try { els.close.focus({ preventScroll: true }); } catch (err) { /* optional */ }
    }
    if (state.stage === 'idle' && nativeAvailable()) {
      primaryAction();
    }
  }

  function closePanel() {
    if (!mounted) return;
    panelOpen = false;
    if (els.overlay) els.overlay.hidden = true;
    if (lastFocused && typeof lastFocused.focus === 'function' && document.contains(lastFocused)) {
      try { lastFocused.focus({ preventScroll: true }); } catch (err) { /* optional */ }
    }
    lastFocused = null;
  }

  function handleBack() {
    if (!panelOpen) return false;
    closePanel();
    return true;
  }

  // ---------------------------------------------------------------------------
  // Bootstrap + auto check
  // ---------------------------------------------------------------------------
  function maybeScheduleAuto() {
    if (autoCheckScheduled || !initialized || !bootstrapped) return;
    // 等待应用完成首屏初始化，尽可能不打扰启动。
    if (!state.autoCheck || !nativeAvailable()) return;
    autoCheckScheduled = true;
    autoTimer = window.setTimeout(function () {
      autoTimer = null;
      if (!state.autoCheck || !nativeAvailable()) return;
      if (state.stage !== 'idle') return;
      try { window.Android.checkForUpdatesAuto(); } catch (err) { /* 自动检查失败不打扰阅读 */ }
    }, 1500);
  }

  function onBootstrap() {
    bootstrapped = true;
    syncFromUi();
    if (initialized) {
      syncAutoSwitch();
      bumpVersionDisplay();
      updateBadge();
    }
    maybeScheduleAuto();
  }

  function init() {
    if (initialized) return;
    initialized = true;
    ensureMounted();
    syncFromUi();
    bumpVersionDisplay();
    syncAutoSwitch();
    updateBadge();
    render();
    // 兼容 app.js 的启动顺序：通常 onBootstrap 已在 app init 中调用，
    // 若先于脚本就绪，则在此主动取一次。
    if (!bootstrapped && ui()) onBootstrap();
    maybeScheduleAuto();
  }

  window.QuilldoveUpdater = {
    open: openPanel,
    close: closePanel,
    onNativeEvent: handleNativeEvent,
    onBootstrap: onBootstrap,
    handleBack: handleBack,
    isOpen: function () { return panelOpen; },
    _test: {
      applyEvent: handleNativeEvent,
      getState: function () { return JSON.parse(JSON.stringify(state)); },
      open: openPanel,
      close: closePanel,
      render: render
    }
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
