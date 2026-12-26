/* Quilldove · document export panel (PNG long image / Word / PDF) */
(function () {
  'use strict';

  function T(source, vars) {
    return window.QI18n.t(source, vars);
  }

  function localeNumber(value) {
    const number = Number(value) || 0;
    if (window.QI18n.getLanguage() !== 'en') return String(number);
    try {
      return new Intl.NumberFormat(window.QI18n.locale()).format(number);
    } catch (err) {
      return String(number);
    }
  }

  function localeBytes(bytes) {
    const formatted = ctx.formatBytes(bytes);
    if (window.QI18n.getLanguage() !== 'en') return formatted;
    const match = /^(\d+)(?:\.(\d+))?(.*)$/.exec(String(formatted).trim());
    if (!match) return formatted;
    const fractionDigits = match[2] ? match[2].length : 0;
    try {
      const number = new Intl.NumberFormat(window.QI18n.locale(), {
        minimumFractionDigits: fractionDigits,
        maximumFractionDigits: Math.max(fractionDigits, 3)
      }).format(Number(match[1] + (match[2] ? '.' + match[2] : '')));
      return number + match[3];
    } catch (err) {
      return formatted;
    }
  }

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
  let formatChoice = 'png';       // png | word | pdf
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

  function nativeBridgeReady(format) {
    const method = format === 'word' || format === 'pdf' ? 'startDocumentExport' : 'startExport';
    return !!(window.Android && typeof window.Android[method] === 'function');
  }

  function formatConfig() {
    if (formatChoice === 'word') {
      return {
        eyebrow: T('WORD DOCUMENT'),
        meta: T('整篇文档 · A4 纵向 · 可编辑 Word 文档 · 不含顶栏、目录和操作按钮'),
        featureLabel: T('Word 可编辑'),
        featureValue: T('标题带大纲级别'),
        footnote: T('默认存入 下载/Quilldove；A4 白底黑字的 Word 文档，不受当前深浅色影响，不会修改原 Markdown。'),
        issuesNote: T('这些问题会按占位、源码或原始文本导出。你可以先修正，或仍然导出 Word 文档。'),
        idleLabel: T('导出 Word 文档'),
        retryLabel: T('重试导出 Word 文档'),
        ackLabel: T('仍然导出 Word 文档'),
        renderingLabel: T('正在生成 Word 文档…'),
        emptyDetail: T('请先写一点内容并保存，再回来导出 Word 文档。'),
        icon: 'i-file-text'
      };
    }
    if (formatChoice === 'pdf') {
      return {
        eyebrow: T('PDF DOCUMENT'),
        meta: T('整篇文档 · A4 纵向 · 嵌入字体 PDF · 不含顶栏、目录和操作按钮'),
        featureLabel: T('PDF 呈现'),
        featureValue: T('内嵌字体 · 可选可搜'),
        footnote: T('默认存入 下载/Quilldove；A4 白底黑字的 PDF，不受当前深浅色影响，不会修改原 Markdown。'),
        issuesNote: T('这些问题会按占位、源码或原始文本导出。你可以先修正，或仍然导出 PDF 文档。'),
        idleLabel: T('导出 PDF 文档'),
        retryLabel: T('重试导出 PDF 文档'),
        ackLabel: T('仍然导出 PDF 文档'),
        renderingLabel: T('正在生成 PDF 文档…'),
        emptyDetail: T('请先写一点内容并保存，再回来导出 PDF 文档。'),
        icon: 'i-file-text'
      };
    }
    return {
      eyebrow: T('PNG LONG IMAGE'),
      meta: T('整篇文档 · 超长自动分成多张 PNG · 不含顶栏、目录和操作按钮'),
      featureLabel: '',
      featureValue: '',
      footnote: T('默认存入相册 Pictures/Quilldove；超长自动分成多张，不会修改原 Markdown。'),
      issuesNote: T('这些问题会按阅读页的占位或源码导出。你可以先修正，或仍然生成。'),
      idleLabel: T('生成并存入相册'),
      retryLabel: T('重试生成并存入相册'),
      ackLabel: T('仍然生成并存入相册'),
      renderingLabel: T('正在生成…'),
      emptyDetail: T('请先写一点内容并保存，再回来生成 PNG 长图。'),
      icon: 'i-image'
    };
  }

  function init(api) {
    ctx = api;
    dom = {
      overlay: $('exportOverlay'),
      eyebrow: $('exportEyebrow'),
      docTitle: $('exportDocTitle'),
      docMeta: $('exportDocMeta'),
      formatButtons: Array.prototype.slice.call(document.querySelectorAll('[data-export-format]')),
      styleButtons: Array.prototype.slice.call(document.querySelectorAll('[data-export-style]')),
      styleHint: $('exportStyleHint'),
      pngOptions: $('exportPngOptions'),
      docSpec: $('exportDocSpec'),
      docFeatureLabel: $('exportDocFeatureLabel'),
      docFeatureValue: $('exportDocFeatureValue'),
      issues: $('exportIssues'),
      issuesList: $('exportIssuesList'),
      issuesNote: $('exportIssuesNote'),
      footnote: $('exportFootnote'),
      status: $('exportStatus'),
      generateBtn: $('exportGenerateBtn'),
      generateLabel: $('exportGenerateLabel'),
      generateIconUse: document.querySelector('#exportGenerateBtn use'),
      closeBtn: $('exportCloseBtn')
    };
    if (!dom.overlay || !dom.generateBtn) return;
    dom.overlay.addEventListener('click', function (event) {
      const formatBtn = event.target.closest ? event.target.closest('[data-export-format]') : null;
      if (formatBtn) {
        chooseFormat(formatBtn.getAttribute('data-export-format'));
        return;
      }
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
      ctx.toast(T('请先打开一篇文档，再导出文档。'));
      return false;
    }
    if (!nativeBridgeReady('png')) {
      ctx.toast(T('请在 Quilldove App 中导出文档。'));
      return false;
    }
    phase = 'idle';
    formatChoice = 'png';
    styleChoice = 'paper';
    issuesAcknowledged = false;
    retryLabel = false;
    hideIssues();
    clearStatus();
    updateDocInfo();
    syncFormat();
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
    dom.docTitle.textContent = T('《{title}》', { title: ctx.displayTitle(doc) });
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

  function chooseFormat(next) {
    if (phase !== 'idle') return;
    const value = next === 'word' || next === 'pdf' ? next : 'png';
    if (value === formatChoice) return;
    formatChoice = value;
    issuesAcknowledged = false;
    retryLabel = false;
    hideIssues();
    clearStatus();
    syncFormat();
    syncStyle();
    syncControls();
  }

  function syncFormat() {
    if (!dom) return;
    const cfg = formatConfig();
    const isPng = formatChoice === 'png';
    dom.formatButtons.forEach(function (button) {
      const selected = button.getAttribute('data-export-format') === formatChoice;
      button.classList.toggle('selected', selected);
      button.setAttribute('aria-pressed', selected ? 'true' : 'false');
    });
    if (dom.eyebrow) dom.eyebrow.textContent = cfg.eyebrow;
    if (dom.docMeta) dom.docMeta.textContent = cfg.meta;
    if (dom.pngOptions) dom.pngOptions.hidden = !isPng;
    if (dom.docSpec) dom.docSpec.hidden = isPng;
    if (dom.docFeatureLabel) dom.docFeatureLabel.textContent = cfg.featureLabel;
    if (dom.docFeatureValue) dom.docFeatureValue.textContent = cfg.featureValue;
    if (dom.footnote) dom.footnote.textContent = cfg.footnote;
    if (dom.issuesNote) dom.issuesNote.textContent = cfg.issuesNote;
    if (dom.generateIconUse) dom.generateIconUse.setAttribute('href', '#' + cfg.icon);
  }

  function syncStyle() {
    if (!dom) return;
    dom.styleButtons.forEach(function (button) {
      const selected = button.getAttribute('data-export-style') === styleChoice;
      button.classList.toggle('selected', selected);
      button.setAttribute('aria-pressed', selected ? 'true' : 'false');
    });
    const settings = ctx.getSettings ? ctx.getSettings() : {};
    const font = T(settings.fontFamily === 'sans' ? '黑体' : '宋体');
    const dark = document.body.dataset.theme === 'dark';
    dom.styleHint.textContent = styleChoice === 'current'
      ? T('沿用当前的{dark}配色、{font}与主题强调色。', { dark: T(dark ? '深色' : '浅色'), font: font })
      : T('暖白纸面、深色文字，保留{font}与主题强调色。', { font: font });
  }

  function syncControls() {
    if (!dom) return;
    const locked = phase === 'rendering' || phase === 'done';
    const cfg = formatConfig();
    dom.formatButtons.forEach(function (button) { button.disabled = locked; });
    dom.styleButtons.forEach(function (button) { button.disabled = locked; });
    dom.generateBtn.disabled = phase === 'rendering';
    dom.closeBtn.disabled = phase === 'rendering';
    let label;
    if (phase === 'rendering') label = cfg.renderingLabel;
    else if (phase === 'done') label = T('完成');
    else if (retryLabel) label = cfg.retryLabel;
    else if (issuesAcknowledged) label = cfg.ackLabel;
    else label = cfg.idleLabel;
    dom.generateLabel.textContent = label;
  }

  function collectIssues() {
    const st = ctx.state || {};
    const issues = [];
    const img = st.imageIssues || { external: 0, local: 0 };
    const external = Math.max(0, Number(img.external) || 0);
    const local = Math.max(0, Number(img.local) || 0);
    if (external > 0) {
      issues.push(T('{count} 张在线图片不会加载，将按阅读页的占位导出。', { count: localeNumber(external) }));
    }
    if (local > 0) {
      issues.push(T('{count} 张本地图片无法读取，将按阅读页的占位导出。', { count: localeNumber(local) }));
    }
    const content = document.getElementById('readerContent');
    if (content) {
      const placeholders = content.querySelectorAll('.image-missing').length;
      if (placeholders > external + local) {
        issues.push(T('{count} 张图片未能显示，将按阅读页的占位导出。', { count: localeNumber(placeholders - external - local) }));
      }
      const mermaidFailed = Math.max(Number(st.mermaidErrors) || 0, content.querySelectorAll('.mermaid-error').length);
      if (mermaidFailed > 0) {
        issues.push(T('{count} 个 Mermaid 图表在阅读页未能渲染，将以原始代码的形式导出。', { count: localeNumber(mermaidFailed) }));
      }
      if (formatChoice === 'word' || formatChoice === 'pdf') {
        const formulaErrors = content.querySelectorAll('.katex-error').length;
        if (formulaErrors > 0) {
          issues.push(T('{count} 处公式在阅读页未能渲染，将按原始文本导出。', { count: localeNumber(formulaErrors) }));
        }
      }
    } else if (Number(st.mermaidErrors) > 0) {
      issues.push(T('{count} 个 Mermaid 图表在阅读页未能渲染，将以原始代码的形式导出。', { count: localeNumber(Number(st.mermaidErrors)) }));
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
    const language = window.QI18n.getLanguage();
    const settingsSnapshot = {
      fontFamily: settings.fontFamily === 'sans' ? 'sans' : 'serif',
      fontSize: settings.fontSize,
      accent: settings.accent
    };
    if (formatChoice === 'word' || formatChoice === 'pdf') {
      return {
        version: 1,
        format: formatChoice,
        title: title,
        suggestedName: title + (formatChoice === 'word' ? '.docx' : '.pdf'),
        markdown: String(doc.markdown || ''),
        folderId: doc.folderId || null,
        relativePath: doc.relativePath || '',
        allowMermaidFallback: issuesAcknowledged === true,
        language: language,
        settings: settingsSnapshot
      };
    }
    const payload = {
      version: 1,
      title: title,
      suggestedName: title + (language === 'en' ? '-long-image.png' : '-长图.png'),
      markdown: String(doc.markdown || ''),
      folderId: doc.folderId || null,
      relativePath: doc.relativePath || '',
      style: styleChoice,
      effectiveTheme: document.body.dataset.theme === 'dark' ? 'dark' : 'light',
      tokenSet: styleChoice === 'current' ? collectTokens() : {},
      allowMermaidFallback: issuesAcknowledged === true,
      language: language,
      settings: settingsSnapshot
    };
    payload.tokens = payload.tokenSet;
    delete payload.tokenSet;
    return payload;
  }

  function generate() {
    if (phase === 'done') { close(); return; }
    if (phase === 'rendering') return;
    const cfg = formatConfig();
    const st = ctx.state || {};
    const doc = st.currentDoc;
    if (st.view !== 'reader' || !doc) {
      setStatus('error', T('请先打开一篇文档。'), T('导出不会修改原稿，回到阅读页后重试即可。'));
      return;
    }
    if (!String(doc.markdown || '').trim()) {
      setStatus('error', T('没有可导出的正文。'), cfg.emptyDetail);
      return;
    }
    if (!nativeBridgeReady(formatChoice)) {
      setStatus(
        'error',
        T(formatChoice === 'word' ? '当前版本不支持导出 Word 文档。' : '当前版本不支持导出 PDF 文档。'),
        T('请更新到包含文档导出功能的最新版本后重试。')
      );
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
      setStatus('error', T('导出准备失败，请重试。'), T('当前文档的内容未能整理成导出快照。'));
      return;
    }
    clearStatus();
    hideIssues();
    phase = 'rendering';
    retryLabel = false;
    syncControls();
    try {
      if (formatChoice === 'word' || formatChoice === 'pdf') window.Android.startDocumentExport(json);
      else window.Android.startExport(json);
    } catch (err) {
      phase = 'idle';
      retryLabel = true;
      setStatus('error', T('无法开始导出，请重试。'), T('导出服务没有响应，文档和当前设置都没有受到影响。'));
      syncControls();
    }
  }

  function onNativeEvent(evt) {
    if (!isOpen || !evt || evt.type !== 'exportResult') return;
    if (evt.format === 'word' || evt.format === 'pdf') {
      onDocumentResult(evt, evt.format);
      return;
    }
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
      const location = T(toGallery ? '已存入相册 Pictures/Quilldove' : '已保存到你选择的位置');
      if (pageCount > 1) {
        const count = localeNumber(pageCount);
        const detail = T('共 {count} 张 · 每张宽 {width} px · 合计 {size} · {location}', {
          count: count,
          width: localeNumber(w),
          size: localeBytes(bytes),
          location: location
        });
        setStatus('success', T('已保存 {count} 张 PNG 长图', { count: count }), detail);
      } else {
        const detail = T('{width} × {height} px · {size} · {location}', {
          width: localeNumber(w),
          height: localeNumber(h),
          size: localeBytes(bytes),
          location: location
        });
        setStatus('success', T('已保存 PNG 长图'), detail);
      }
      syncControls();
      return;
    }
    phase = 'idle';
    issuesAcknowledged = false;
    if (evt.cancelled) {
      retryLabel = false;
      setStatus('info', evt.message || T('已取消导出，未保存图片。'), T('原 Markdown 没有任何改动。'));
    } else {
      retryLabel = true;
      setStatus('error', evt.message || T('导出没有完成，请重试。'), T('没有写入不完整的图片，原 Markdown 没有任何改动。'));
    }
    syncControls();
  }

  function onDocumentResult(evt, format) {
    const isWord = format === 'word';
    if (evt.ok) {
      phase = 'done';
      issuesAcknowledged = false;
      retryLabel = false;
      hideIssues();
      const bytes = Number(evt.bytes) || 0;
      const fileName = String(evt.fileName || '');
      const toDownloads = evt.savedToDownloads === true;
      const location = T(toDownloads ? '已存入 下载/Quilldove' : '已保存到你选择的位置');
      const parts = [];
      if (fileName) parts.push(fileName);
      if (!isWord) {
        const pdfPages = Math.max(0, Number(evt.pageCount) || 0);
        if (pdfPages > 0) parts.push(T('{count} 页', { count: localeNumber(pdfPages) }));
      }
      parts.push(localeBytes(bytes));
      parts.push(location);
      setStatus('success', T(isWord ? '已保存 Word 文档' : '已保存 PDF 文档'), parts.join(' · '));
      syncControls();
      return;
    }
    phase = 'idle';
    issuesAcknowledged = false;
    if (evt.cancelled) {
      retryLabel = false;
      setStatus('info', evt.message || T('已取消导出，未保存文件。'), T('原 Markdown 没有任何改动。'));
    } else {
      retryLabel = true;
      setStatus('error', evt.message || T(isWord ? 'Word 导出没有完成，请重试。' : 'PDF 导出没有完成，请重试。'), T('没有写入不完整的文件，原 Markdown 没有任何改动。'));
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
