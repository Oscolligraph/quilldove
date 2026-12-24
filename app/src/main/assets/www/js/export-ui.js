/* Quilldove · PNG long-image export panel (main WebView) */
(function () {
  'use strict';

  const TOKEN_KEYS = [
    '--bg', '--surface', '--surface-raised', '--surface-muted', '--code-bg',
    '--text', '--text-soft', '--text-faint', '--border', '--border-soft', '--border-strong',
    '--shadow-rgb', '--scrim', '--danger', '--accent', '--accent-fg', '--accent-text',
    '--accent-soft', '--accent-soft-strong', '--accent-line', '--reader-font-size', '--reader-line-height'
  ];

  let ctx = null;
  let dom = null;
  let isOpen = false;
  let phase = 'idle';             // idle | rendering | done
  let styleChoice = 'paper';      // paper | current
  let issuesAcknowledged = false;
  let retryLabel = false;

  function $(id) { return document.getElementById(id); }

  function icon(name) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('class', 'icon');
    svg.setAttribute('aria-hidden', 'true');
    const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
    use.setAttribute('href', '#' + name);
    svg.appendChild(use);
    return svg;
  }

  function nativeBridgeReady() {
    return !!(window.Android && typeof window.Android.startExport === 'function');
  }

  function init(api) {
    ctx = api;
    dom = {
      overlay: $('exportOverlay'),
      docTitle: $('exportDocTitle'),
      styleButtons: Array.prototype.slice.call(document.querySelectorAll('[data-export-style]')),
      styleHint: $('exportStyleHint'),
      issues: $('exportIssues'),
      issuesList: $('exportIssuesList'),
      status: $('exportStatus'),
      generateBtn: $('exportGenerateBtn'),
      generateLabel: $('exportGenerateLabel'),
      closeBtn: $('exportCloseBtn')
    };
    if (!dom.overlay || !dom.generateBtn) return;
    dom.overlay.addEventListener('click', function (event) {
      const styleBtn = event.target.closest ? event.target.closest('[data-export-style]') : null;
      if (styleBtn) {
        chooseStyle(styleBtn.getAttribute('data-export-style'));
        return;
      }
      if (event.target.closest && event.target.closest('[data-export-close]')) {
        close();
        return;
      }
      if (event.target.closest && event.target.closest('[data-export-action="generate"]')) {
        generate();
      }
    });
  }

  function open() {
    if (!ctx || !dom) return false;
    if (!ctx.state || ctx.state.view !== 'reader' || !ctx.state.currentDoc) {
      ctx.toast('请先打开一篇文档，再导出长图。');
      return false;
    }
    if (!nativeBridgeReady()) {
      ctx.toast('请在 Quilldove App 中导出清晰长图。');
      return false;
    }
    phase = 'idle';
    styleChoice = 'paper';
    issuesAcknowledged = false;
    retryLabel = false;
    hideIssues();
    clearStatus();
    updateDocInfo();
    syncStyle();
    syncControls();
    dom.overlay.hidden = false;
    isOpen = true;
    setTimeout(function () {
      try { dom.closeBtn.focus(); } catch (err) { /* ignore */ }
    }, 30);
    return true;
  }

  function close() {
    if (!isOpen) return;
    if (phase === 'rendering') return;
    isOpen = false;
    dom.overlay.hidden = true;
  }

  function handleBack() {
    if (!isOpen) return false;
    if (phase === 'rendering') return true;
    close();
    return true;
  }

  function updateDocInfo() {
    const doc = ctx.state.currentDoc;
    dom.docTitle.textContent = '《' + ctx.displayTitle(doc) + '》';
  }

  function chooseStyle(next) {
    if (phase !== 'idle') return;
    const value = next === 'current' ? 'current' : 'paper';
    if (value === styleChoice) return;
    styleChoice = value;
    issuesAcknowledged = false;
    retryLabel = false;
    hideIssues();
    clearStatus();
    syncStyle();
    syncControls();
  }

  function syncStyle() {
    if (!dom) return;
    dom.styleButtons.forEach(function (button) {
      const selected = button.getAttribute('data-export-style') === styleChoice;
      button.classList.toggle('selected', selected);
      button.setAttribute('aria-pressed', selected ? 'true' : 'false');
    });
    const settings = ctx.getSettings ? ctx.getSettings() : {};
    const font = settings.fontFamily === 'sans' ? '黑体' : '宋体';
    const dark = document.body.dataset.theme === 'dark';
    dom.styleHint.textContent = styleChoice === 'current'
      ? '沿用当前的' + (dark ? '深色' : '浅色') + '配色、' + font + '与主题强调色。'
      : '暖白纸面、深色文字，保留' + font + '与主题强调色。';
  }

  function syncControls() {
    if (!dom) return;
    const locked = phase === 'rendering' || phase === 'done';
    dom.styleButtons.forEach(function (button) { button.disabled = locked; });
    dom.generateBtn.disabled = phase === 'rendering';
    dom.closeBtn.disabled = phase === 'rendering';
    let label;
    if (phase === 'rendering') label = '正在生成…';
    else if (phase === 'done') label = '完成';
    else if (retryLabel) label = '重试生成并存入相册';
    else if (issuesAcknowledged) label = '仍然生成并存入相册';
    else label = '生成并存入相册';
    dom.generateLabel.textContent = label;
  }

  function collectIssues() {
    const st = ctx.state || {};
    const issues = [];
    const img = st.imageIssues || { external: 0, local: 0 };
    const external = Math.max(0, Number(img.external) || 0);
    const local = Math.max(0, Number(img.local) || 0);
    if (external > 0) issues.push(external + ' 张在线图片不会加载，将按阅读页的占位导出。');
    if (local > 0) issues.push(local + ' 张本地图片无法读取，将按阅读页的占位导出。');
    const content = document.getElementById('readerContent');
    if (content) {
      const placeholders = content.querySelectorAll('.image-missing').length;
      if (placeholders > external + local) {
        issues.push((placeholders - external - local) + ' 张图片未能显示，将按阅读页的占位导出。');
      }
      const mermaidFailed = Math.max(Number(st.mermaidErrors) || 0, content.querySelectorAll('.mermaid-error').length);
      if (mermaidFailed > 0) {
        issues.push(mermaidFailed + ' 个 Mermaid 图表在阅读页未能渲染，将以原始代码的形式导出。');
      }
    } else if (Number(st.mermaidErrors) > 0) {
      issues.push(Number(st.mermaidErrors) + ' 个 Mermaid 图表在阅读页未能渲染，将以原始代码的形式导出。');
    }
    return issues;
  }

  function showIssues(issues) {
    if (!dom.issuesList || !dom.issues) return;
    dom.issuesList.replaceChildren();
    issues.forEach(function (text) {
      const li = document.createElement('li');
      li.textContent = text;
      dom.issuesList.appendChild(li);
    });
    dom.issues.hidden = false;
  }

  function hideIssues() {
    if (!dom || !dom.issues) return;
    dom.issues.hidden = true;
    if (dom.issuesList) dom.issuesList.replaceChildren();
  }

  function clearStatus() {
    if (!dom || !dom.status) return;
    dom.status.hidden = true;
    dom.status.className = 'export-status';
    dom.status.setAttribute('role', 'status');
    dom.status.replaceChildren();
  }

  function setStatus(kind, title, detail) {
    if (!dom || !dom.status) return;
    dom.status.replaceChildren();
    dom.status.className = 'export-status is-' + kind;
    dom.status.hidden = false;
    dom.status.setAttribute('role', kind === 'error' ? 'alert' : 'status');
    const badge = document.createElement('span');
    badge.className = 'export-status-icon';
    badge.appendChild(icon(kind === 'success' ? 'i-check' : kind === 'error' ? 'i-alert' : 'i-info'));
    const body = document.createElement('div');
    body.className = 'export-status-body';
    const heading = document.createElement('div');
    heading.className = 'export-status-title';
    heading.textContent = title || '';
    body.appendChild(heading);
    if (detail) {
      const desc = document.createElement('div');
      desc.className = 'export-status-detail';
      desc.textContent = detail;
      body.appendChild(desc);
    }
    dom.status.appendChild(badge);
    dom.status.appendChild(body);
  }

  function collectTokens() {
    const result = {};
    const cs = window.getComputedStyle(document.documentElement);
    TOKEN_KEYS.forEach(function (key) {
      const value = cs.getPropertyValue(key).trim();
      if (value) result[key] = value;
    });
    return result;
  }

  function buildPayload() {
    const doc = ctx.state.currentDoc;
    const settings = ctx.getSettings();
    const title = ctx.displayTitle(doc);
    const payload = {
      version: 1,
      title: title,
      suggestedName: title + '-长图.png',
      markdown: String(doc.markdown || ''),
      folderId: doc.folderId || null,
      relativePath: doc.relativePath || '',
      style: styleChoice,
      effectiveTheme: document.body.dataset.theme === 'dark' ? 'dark' : 'light',
      tokenSet: styleChoice === 'current' ? collectTokens() : {},
      allowMermaidFallback: issuesAcknowledged === true,
      settings: {
        fontFamily: settings.fontFamily === 'sans' ? 'sans' : 'serif',
        fontSize: settings.fontSize,
        accent: settings.accent
      }
    };
    payload.tokens = payload.tokenSet;
    delete payload.tokenSet;
    return payload;
  }

  function generate() {
    if (phase === 'done') { close(); return; }
    if (phase === 'rendering') return;
    const st = ctx.state || {};
    const doc = st.currentDoc;
    if (st.view !== 'reader' || !doc) {
      setStatus('error', '请先打开一篇文档。', '导出不会修改原稿，回到阅读页后重试即可。');
      return;
    }
    if (!String(doc.markdown || '').trim()) {
      setStatus('error', '没有可导出的正文。', '请先写一点内容并保存，再回来生成 PNG 长图。');
      return;
    }
    let issues = [];
    try { issues = collectIssues(); } catch (err) { issues = []; }
    if (issues.length && !issuesAcknowledged) {
      issuesAcknowledged = true;
      retryLabel = false;
      showIssues(issues);
      clearStatus();
      syncControls();
      return;
    }
    let json;
    try {
      json = JSON.stringify(buildPayload());
    } catch (err) {
      setStatus('error', '导出准备失败，请重试。', '当前文档的内容未能整理成导出快照。');
      return;
    }
    clearStatus();
    hideIssues();
    phase = 'rendering';
    retryLabel = false;
    syncControls();
    try {
      window.Android.startExport(json);
    } catch (err) {
      phase = 'idle';
      retryLabel = true;
      setStatus('error', '无法开始导出，请重试。', '导出服务没有响应，文档和当前设置都没有受到影响。');
      syncControls();
    }
  }

  function onNativeEvent(evt) {
    if (!isOpen || !evt || evt.type !== 'exportResult') return;
    if (evt.ok) {
      phase = 'done';
      issuesAcknowledged = false;
      retryLabel = false;
      hideIssues();
      const w = Number(evt.width) || 0;
      const h = Number(evt.height) || 0;
      const bytes = Number(evt.bytes) || 0;
      const pageCount = Math.max(1, Number(evt.pageCount) || 1);
      const toGallery = evt.savedToGallery === true;
      const location = toGallery ? '已存入相册 Pictures/Quilldove' : '已保存到你选择的位置';
      if (pageCount > 1) {
        const detail = '共 ' + pageCount + ' 张 · 每张宽 ' + w + ' px · 合计 ' + ctx.formatBytes(bytes) + ' · ' + location;
        setStatus('success', '已保存 ' + pageCount + ' 张 PNG 长图', detail);
      } else {
        const detail = w + ' × ' + h + ' px · ' + ctx.formatBytes(bytes) + ' · ' + location;
        setStatus('success', '已保存 PNG 长图', detail);
      }
      syncControls();
      return;
    }
    phase = 'idle';
    issuesAcknowledged = false;
    if (evt.cancelled) {
      retryLabel = false;
      setStatus('info', evt.message || '已取消导出，未保存图片。', '原 Markdown 没有任何改动。');
    } else {
      retryLabel = true;
      setStatus('error', evt.message || '导出没有完成，请重试。', '没有写入不完整的图片，原 Markdown 没有任何改动。');
    }
    syncControls();
  }

  window.QuilldoveExportUI = {
    init: init,
    open: open,
    close: close,
    handleBack: handleBack,
    onNativeEvent: onNativeEvent
  };
})();
