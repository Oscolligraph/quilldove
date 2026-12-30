/* Quilldove · offline PNG long-image layout page */
(function () {
  'use strict';

  const WIDTH = 1080;
  const MAX_HEIGHT = 30000;
  const MAX_PAGES = 20;
  const CONTENT_WIDTH = 952;
  const RASTER_TILE_HEIGHT = 2048;

  let engine = null;
  let mermaidQueue = Promise.resolve();

  const I18N = window.QI18n || null;

  function normalizeLanguage(value) {
    if (I18N && typeof I18N.normalizeLanguage === 'function') return I18N.normalizeLanguage(value);
    const rendererI18n = window.QI18nExportRender;
    if (rendererI18n && typeof rendererI18n.normalizeLanguage === 'function') return rendererI18n.normalizeLanguage(value);
    return 'zh-CN';
  }

  function queryLanguage() {
    if (!I18N || typeof I18N.setLanguageFromQuery !== 'function') return null;
    return I18N.setLanguageFromQuery();
  }

  function setWorkerLanguage(code) {
    const language = normalizeLanguage(code || 'zh-CN');
    if (I18N && typeof I18N.setLanguage === 'function') I18N.setLanguage(language);
    return language;
  }

  function languageForPayload(payload) {
    const raw = payload && typeof payload === 'object' && typeof payload.language === 'string' ? payload.language : '';
    if (raw.trim()) return normalizeLanguage(raw);
    return queryLanguage() || 'zh-CN';
  }

  function substituteText(text, vars) {
    if (!vars) return String(text);
    return String(text).replace(/\{([A-Za-z0-9_]+)\}/g, function (all, name) {
      return Object.prototype.hasOwnProperty.call(vars, name) ? String(vars[name]) : all;
    });
  }

  function createRenderText(language) {
    const code = normalizeLanguage(language);
    const rendererI18n = window.QI18nExportRender;
    if (rendererI18n && typeof rendererI18n.t === 'function') {
      return function (source, vars) { return rendererI18n.t(code, source, vars); };
    }
    return function (source, vars) {
      if (code === 'en' && I18N && typeof I18N.t === 'function' && typeof I18N.getLanguage === 'function' && I18N.getLanguage() === 'en') {
        return I18N.t(source, vars);
      }
      return substituteText(source, vars);
    };
  }

  setWorkerLanguage(queryLanguage() || 'zh-CN');

  function $(id) { return document.getElementById(id); }

  function fail(code, message) {
    const err = new Error(message);
    err.exportCode = code;
    err.userMessage = message;
    return err;
  }

  function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }

  function hexToRgb(hex) {
    let raw = String(hex || '').trim().replace(/^#/, '');
    if (raw.length === 3) raw = raw.split('').map((c) => c + c).join('');
    if (!/^[0-9a-f]{6}$/i.test(raw)) return { r: 180, g: 75, b: 54 };
    return { r: parseInt(raw.slice(0, 2), 16), g: parseInt(raw.slice(2, 4), 16), b: parseInt(raw.slice(4, 6), 16) };
  }

  function rgbToHex(rgb) {
    const c = (v) => clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0').toUpperCase();
    return '#' + c(rgb.r) + c(rgb.g) + c(rgb.b);
  }

  function mixRgb(a, b, t) {
    return { r: a.r + (b.r - a.r) * t, g: a.g + (b.g - a.g) * t, b: a.b + (b.b - a.b) * t };
  }

  function mixHex(a, b, t) { return rgbToHex(mixRgb(hexToRgb(a), hexToRgb(b), t)); }

  function relativeLuminance(rgb) {
    const f = (v) => {
      const c = v / 255;
      return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
    };
    return 0.2126 * f(rgb.r) + 0.7152 * f(rgb.g) + 0.0722 * f(rgb.b);
  }

  function contrastRatio(a, b) {
    const la = relativeLuminance(a), lb = relativeLuminance(b);
    return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
  }

  function contrastText(hex) {
    const bg = hexToRgb(hex);
    return contrastRatio(bg, { r: 255, g: 255, b: 255 }) >= contrastRatio(bg, { r: 24, g: 22, b: 19 }) ? '#FFFFFF' : '#181613';
  }

  function readableAccent(rawHex, surfaceHex, dark) {
    const surface = hexToRgb(surfaceHex);
    const current = hexToRgb(rawHex);
    if (contrastRatio(current, surface) >= 4.6) return rgbToHex(current);
    const target = dark ? { r: 255, g: 250, b: 242 } : { r: 24, g: 18, b: 13 };
    for (let i = 1; i <= 40; i++) {
      const mixed = mixRgb(current, target, i / 40);
      if (contrastRatio(mixed, surface) >= 4.6) return rgbToHex(mixed);
    }
    return rgbToHex(target);
  }

  function applyTheme(payload) {
    const root = document.documentElement;
    const style = payload.style === 'current' && payload.tokens ? 'current' : 'paper';
    const settings = payload.settings || {};
    const accent = /^#[0-9a-f]{6}$/i.test(settings.accent || '') ? settings.accent : '#B44B36';
    const fontFamily = settings.fontFamily === 'sans' ? 'sans' : 'serif';
    document.body.dataset.font = fontFamily;
    document.body.dataset.theme = 'light';
    root.dataset.palette = style;
    root.style.colorScheme = 'light';
    if (style === 'current') {
      const tokens = payload.tokens || {};
      Object.keys(tokens).forEach((key) => {
        if (key.indexOf('--') === 0) root.style.setProperty(key, String(tokens[key]));
      });
      const dark = payload.effectiveTheme === 'dark';
      document.body.dataset.theme = dark ? 'dark' : 'light';
      root.style.colorScheme = dark ? 'dark' : 'light';
      return;
    }
    const surface = '#FAF6ED';
    const rgb = hexToRgb(accent);
    root.style.setProperty('--accent', accent);
    root.style.setProperty('--accent-fg', contrastText(accent));
    root.style.setProperty('--accent-text', readableAccent(accent, surface, false));
    root.style.setProperty('--accent-soft', 'rgba(' + rgb.r + ',' + rgb.g + ',' + rgb.b + ', 0.10)');
    root.style.setProperty('--accent-soft-strong', 'rgba(' + rgb.r + ',' + rgb.g + ',' + rgb.b + ', 0.20)');
    root.style.setProperty('--accent-line', 'rgba(' + rgb.r + ',' + rgb.g + ',' + rgb.b + ', 0.46)');
  }

  function normalizedText(text) {
    return String(text || '').replace(/\s+/g, ' ').trim();
  }

  function safeDecode(value) {
    try { return decodeURIComponent(value); } catch (err) { return value; }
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
      for (const seg of String(baseDir || '').split('/')) if (seg) parts.push(seg);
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

  function makeImageIcon() {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('class', 'image-missing-icon');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '1.8');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    const rect = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
    rect.setAttribute('x', '3'); rect.setAttribute('y', '4'); rect.setAttribute('width', '18'); rect.setAttribute('height', '16'); rect.setAttribute('rx', '3');
    const circle = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    circle.setAttribute('cx', '8.5'); circle.setAttribute('cy', '9.5'); circle.setAttribute('r', '1.6');
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', 'M21 15l-4.5-4.5L7 20');
    svg.appendChild(rect); svg.appendChild(circle); svg.appendChild(path);
    return svg;
  }

  function imagePlaceholder(inline, reason, t) {
    const holder = document.createElement(inline ? 'span' : 'div');
    holder.className = 'image-missing' + (inline ? ' inline' : '');
    if (inline) {
      const text = document.createElement('span');
      text.textContent = t('图片不可用');
      holder.appendChild(text);
    } else {
      holder.appendChild(makeImageIcon());
      const strong = document.createElement('strong');
      strong.textContent = t('图片未能显示');
      const detail = document.createElement('span');
      detail.textContent = reason;
      holder.appendChild(strong);
      holder.appendChild(detail);
    }
    holder.title = reason;
    return holder;
  }

  function isSoleImageInParagraph(img) {
    const p = img.parentElement;
    if (!p || p.tagName !== 'P') return false;
    for (const node of Array.from(p.childNodes)) {
      if (node.nodeType === Node.TEXT_NODE) {
        if (node.nodeValue.trim()) return false;
      } else if (node === img) {
        continue;
      } else if (node.nodeType === Node.ELEMENT_NODE && node.tagName === 'A' && node.children.length === 1 && node.firstElementChild === img) {
        for (const child of Array.from(node.childNodes)) {
          if (child.nodeType === Node.TEXT_NODE && child.nodeValue.trim()) return false;
        }
      } else {
        return false;
      }
    }
    return true;
  }

  function isMermaidPre(pre) {
    const code = pre.querySelector('code');
    return pre.classList.contains('md-mermaid-pre') ||
      (pre.children.length <= 1 && code && /(?:^|\s)language-mermaid(?:\s|$)/.test(code.className));
  }

  function prepareDom(payload, title, t) {
    engine = engine || window.QuilldoveRenderCore.createMarkdownEngine();
    const text = engine.preprocessMarkdown(payload.markdown || '');
    let rendered, clean;
    try {
      rendered = engine.md.render(text);
      clean = engine.sanitizeMarkdownHtml(rendered);
    } catch (err) {
      throw fail('render', t('这篇文档无法完成 Markdown 渲染，请检查内容后重试。'));
    }
    const template = document.createElement('template');
    template.innerHTML = clean;
    const fragment = template.content;
    engine.cleanStylesAndAttributes(fragment);
    fragment.querySelectorAll('details').forEach((node) => { node.open = true; });

    // A repeated leading H1 becomes the single export title.
    const first = fragment.firstElementChild;
    if (first && first.tagName === 'H1' && normalizedText(first.textContent).toLocaleLowerCase() === title.toLocaleLowerCase()) {
      first.remove();
    }

    const mermaidBlocks = [];
    Array.from(fragment.querySelectorAll('pre')).forEach((pre) => {
      if (pre.closest('.mermaid-error')) return;
      if (isMermaidPre(pre)) {
        const source = String(pre.textContent || '').replace(/\n$/, '');
        const block = document.createElement('div');
        block.className = 'mermaid-block';
        block.dataset.state = 'loading';
        const canvas = document.createElement('div');
        canvas.className = 'mermaid-canvas';
        block.appendChild(canvas);
        pre.replaceWith(block);
        mermaidBlocks.push({ block: block, source: source });
        return;
      }
      const wrapper = document.createElement('div');
      wrapper.className = 'code-block';
      const head = document.createElement('div');
      head.className = 'code-block-head';
      const lang = document.createElement('span');
      lang.className = 'code-lang';
      lang.textContent = pre.dataset.lang || 'TEXT';
      head.appendChild(lang);
      wrapper.appendChild(head);
      pre.replaceWith(wrapper);
      wrapper.appendChild(pre);
    });

    Array.from(fragment.querySelectorAll('table')).forEach((table) => {
      if (table.parentElement && table.parentElement.classList.contains('table-wrap')) return;
      const wrap = document.createElement('div');
      wrap.className = 'table-wrap';
      table.replaceWith(wrap);
      wrap.appendChild(table);
    });

    const imagesToLoad = [];
    Array.from(fragment.querySelectorAll('img')).forEach((img) => {
      if (isSoleImageInParagraph(img)) {
        img.classList.add('md-image-block');
        const p = img.parentElement;
        if (p && p.tagName === 'P') p.classList.add('md-image-paragraph');
        const a = p && p.tagName === 'A' ? p : null;
        if (a) a.classList.add('md-image-link');
      }
      const rawSrc = String(img.getAttribute('src') || '').trim();
      const originalSrc = rawSrc;
      const inline = !img.classList.contains('md-image-block');
      const finishMissing = function (reason) {
        img.replaceWith(imagePlaceholder(inline, reason, t));
      };
      if (!rawSrc) {
        finishMissing(t('图片地址为空'));
        return;
      }
      if (/^https?:/i.test(rawSrc) || rawSrc.startsWith('//')) {
        finishMissing(t('在线图片不会加载（应用保持离线）'));
        return;
      }
      if (/^[a-z][a-z0-9+.-]*:/i.test(rawSrc) && !/^data:/i.test(rawSrc)) {
        finishMissing(t('不支持直接读取此图片地址'));
        return;
      }
      if (/^data:/i.test(rawSrc)) {
        if (!/^data:image\/(png|jpe?g|gif|webp|bmp|avif);/i.test(rawSrc)) {
          finishMissing(t('不支持这种内嵌图片格式'));
          return;
        }
      }
      // Never let the WebView initiate a fetch for an unapproved source. The
      // source is assigned only after it has passed the same checks as reader.
      img.removeAttribute('src');
      img.dataset.originalSrc = originalSrc;
      imagesToLoad.push({ img: img, rawSrc: rawSrc, inline: inline });
    });

    const holder = $('exportBody');
    holder.replaceChildren(fragment);
    if (!normalizedText(holder.textContent) && !holder.querySelector('img, .mermaid-block, .katex-display, table, hr, .image-missing')) {
      throw fail('empty', t('这篇文档没有可导出的正文内容。'));
    }
    return { imagesToLoad: imagesToLoad, mermaidBlocks: mermaidBlocks };
  }

  function waitForImage(img) {
    return new Promise((resolve) => {
      let done = false;
      let timer = 0;
      function finish(ok) {
        if (done) return;
        done = true;
        clearTimeout(timer);
        if (ok) {
          img.dataset.loaded = '1';
          resolve(true);
        } else {
          resolve(false);
        }
      }
      img.addEventListener('load', function () { finish(img.naturalWidth > 0); }, { once: true });
      img.addEventListener('error', function () { finish(false); }, { once: true });
      timer = setTimeout(function () { finish(false); }, 20000);
    });
  }

  async function resolveImages(records, payload, t) {
    const folderId = payload.folderId || '';
    const relativePath = payload.relativePath || '';
    const desktopStandalone = document.documentElement.getAttribute('data-desktop') === 'true';
    await Promise.all(records.map(async function (rec) {
      const img = rec.img;
      let dataUrl = '';
      let reason = '';
      if (/^data:/i.test(rec.rawSrc)) {
        dataUrl = rec.rawSrc;
      } else {
        if (!folderId && !desktopStandalone) {
          reason = t('从文件夹打开文档后才能显示本地图片');
        } else {
          let cleanSrc = rec.rawSrc;
          const hashIdx = cleanSrc.indexOf('#');
          if (hashIdx >= 0) cleanSrc = cleanSrc.slice(0, hashIdx);
          const qIdx = cleanSrc.indexOf('?');
          if (qIdx >= 0) cleanSrc = cleanSrc.slice(0, qIdx);
          const decoded = safeDecode(cleanSrc).replace(/\\/g, '/');
          const rel = resolveRelativePath(dirnameOf(relativePath), decoded);
          if (!rel) {
            reason = t('图片路径超出了已打开的文件夹');
          } else {
            try {
              if (window.AndroidExport && typeof window.AndroidExport.loadImageData === 'function') {
                dataUrl = String(window.AndroidExport.loadImageData(folderId, rel) || '');
              }
            } catch (err) {
              dataUrl = '';
            }
            if (!dataUrl || !/^data:image\//i.test(dataUrl)) {
              reason = t('未找到图片，或无法读取：{path}', { path: rel });
            }
          }
        }
      }
      if (!dataUrl) {
        img.replaceWith(imagePlaceholder(rec.inline, reason || t('图片不可用'), t));
        return;
      }
      const okPromise = waitForImage(img);
      img.setAttribute('src', dataUrl);
      if (img.complete) {
        if (img.naturalWidth > 0) {
          // The load event may already have been skipped for a cached bitmap.
          img.dispatchEvent(new Event('load'));
        }
      }
      const ok = await okPromise;
      if (!ok && img.isConnected) img.replaceWith(imagePlaceholder(rec.inline, t('图片内容无法解码或已损坏'), t));
    }));
  }

  function cssVar(name) {
    return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  }

  function mermaidThemeConfig() {
    const dark = document.body.dataset.theme === 'dark';
    const font = '"Noto Sans SC", "Noto Sans CJK SC", "PingFang SC", "Microsoft YaHei", sans-serif';
    const accent = cssVar('--accent') || '#B44B36';
    const surface = cssVar('--surface') || '#FFFDF8';
    const text = cssVar('--text') || '#211E1A';
    const border = cssVar('--border') || '#D3C9B9';
    const borderStrong = cssVar('--border-strong') || '#B9AB97';
    const surfaceRaised = cssVar('--surface-raised') || '#FFFFFF';
    const surfaceMuted = cssVar('--surface-muted') || '#EFE8DB';
    const textSoft = cssVar('--text-soft') || '#514A42';
    const primary = dark ? mixHex(surface, accent, 0.30) : mixHex('#FFFFFF', accent, 0.16);
    const secondary = dark ? mixHex(surface, accent, 0.16) : mixHex('#FFFFFF', accent, 0.08);
    const noteBg = dark ? mixHex(surface, accent, 0.21) : mixHex('#FFF7E2', accent, 0.08);
    return {
      startOnLoad: false,
      securityLevel: 'strict',
      htmlLabels: false,
      suppressErrorRendering: true,
      theme: 'base',
      fontFamily: font,
      themeVariables: {
        darkMode: dark,
        fontSize: '26px',
        background: surface,
        fontFamily: font,
        primaryColor: primary,
        primaryTextColor: text,
        primaryBorderColor: accent,
        secondaryColor: secondary,
        secondaryTextColor: text,
        secondaryBorderColor: borderStrong,
        tertiaryColor: surfaceRaised,
        tertiaryTextColor: text,
        tertiaryBorderColor: border,
        mainBkg: primary,
        nodeBorder: accent,
        nodeTextColor: text,
        lineColor: textSoft,
        textColor: text,
        edgeLabelBackground: surface,
        clusterBkg: surfaceMuted,
        clusterBorder: borderStrong,
        titleColor: text,
        actorBkg: surfaceRaised,
        actorBorder: accent,
        actorTextColor: text,
        actorLineColor: borderStrong,
        signalColor: textSoft,
        signalTextColor: text,
        labelBoxBkgColor: surfaceRaised,
        labelBoxBorderColor: borderStrong,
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
      flowchart: { htmlLabels: false, useMaxWidth: false, wrappingWidth: 240, padding: 18, nodeSpacing: 36, rankSpacing: 44 },
      sequence: { useMaxWidth: false, wrap: true, width: 180, actorMargin: 48, messageMargin: 38 },
      gantt: { useMaxWidth: false },
      journey: { useMaxWidth: false },
      class: { useMaxWidth: false },
      state: { useMaxWidth: false },
      er: { useMaxWidth: false },
      pie: { useMaxWidth: false },
      gitGraph: { useMaxWidth: false }
    };
  }

  function sanitizeMermaidSvg(svgString) {
    let clean = svgString;
    if (window.DOMPurify && typeof window.DOMPurify.sanitize === 'function') {
      clean = window.DOMPurify.sanitize(svgString, {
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

  function svgNaturalSize(svg) {
    const vb = svg.getAttribute('viewBox');
    if (vb) {
      const nums = vb.trim().split(/[\s,]+/).map(Number);
      if (nums.length === 4 && isFinite(nums[2]) && isFinite(nums[3]) && nums[2] > 0 && nums[3] > 0) {
        return { width: nums[2], height: nums[3] };
      }
    }
    const w = parseFloat(svg.getAttribute('width')) || 0;
    const h = parseFloat(svg.getAttribute('height')) || 0;
    return { width: w > 0 ? w : 600, height: h > 0 ? h : 300 };
  }

  function markMermaidFallback(block, source, t) {
    const wrap = document.createElement('div');
    wrap.className = 'mermaid-error';
    const note = document.createElement('div');
    note.className = 'mermaid-error-note';
    note.textContent = t('图表未能渲染，已显示原始代码。');
    wrap.appendChild(note);
    const pre = document.createElement('pre');
    pre.className = 'mermaid-source';
    const code = document.createElement('code');
    code.textContent = String(source || '');
    pre.appendChild(code);
    wrap.appendChild(pre);
    const canvas = block.querySelector('.mermaid-canvas');
    if (canvas) canvas.replaceChildren(wrap);
    block.dataset.state = 'error';
  }

  function mermaidExcerpt(source) {
    const first = String(source || '').split(/\r?\n/).map(function (line) { return line.trim(); }).filter(Boolean)[0] || '';
    return first.length > 32 ? first.slice(0, 32) + '…' : first;
  }

  async function renderMermaids(blocks, allowFallback, t) {
    if (!blocks.length) return;
    if (!window.mermaid) throw fail('mermaid', t('无法加载 Mermaid 渲染器，已停止导出。'));
    let index = 0;
    for (const item of blocks) {
      index += 1;
      const job = mermaidQueue.then(async function () {
        window.mermaid.initialize(mermaidThemeConfig());
        const renderId = 'quilldove-export-mermaid-' + index + '-' + Date.now();
        let result;
        try {
          result = await window.mermaid.render(renderId, item.source);
        } catch (err) {
          if (allowFallback) {
            markMermaidFallback(item.block, item.source, t);
            return;
          }
          throw fail('mermaid', t('第 {index} 个 Mermaid 图表未能渲染，已停止导出。请先在阅读页确认它能正常显示。', { index: index }));
        } finally {
          ['d' + renderId, renderId].forEach((id) => {
            const temp = document.getElementById(id);
            if (temp && !item.block.contains(temp)) temp.remove();
          });
        }
        const svg = sanitizeMermaidSvg(result && result.svg ? result.svg : '');
        if (!svg) throw fail('mermaid', t('第 {index} 个 Mermaid 图表未能生成可用的图形。', { index: index }));
        const size = svgNaturalSize(svg);
        const maxDiagramWidth = CONTENT_WIDTH - 48; // .mermaid-canvas horizontal padding
        if (size.width > maxDiagramWidth + 0.5) {
          const excerpt = mermaidExcerpt(item.source);
          const vars = { index: index, width: Math.ceil(size.width), limit: maxDiagramWidth, excerpt: excerpt };
          const message = excerpt
            ? t('第 {index} 个 Mermaid 图表（{excerpt}）约 {width} px 宽，超过可读版心 {limit} px。为避免缩小文字或裁切图表，已停止导出；请简化图表后重试。', vars)
            : t('第 {index} 个 Mermaid 图表约 {width} px 宽，超过可读版心 {limit} px。为避免缩小文字或裁切图表，已停止导出；请简化图表后重试。', vars);
          throw fail('diagram_wide', message);
        }
        svg.style.width = Math.ceil(size.width) + 'px';
        svg.style.maxWidth = 'none';
        svg.style.height = 'auto';
        svg.style.display = 'block';
        svg.setAttribute('role', 'img');
        const canvas = item.block.querySelector('.mermaid-canvas');
        canvas.replaceChildren(svg);
        item.block.dataset.state = 'ok';
      });
      mermaidQueue = job.catch(function () { /* keep the queue alive for the next diagram */ });
      await job;
    }
  }

  async function nextPaint() {
    await new Promise((resolve) => requestAnimationFrame(function () { resolve(); }));
    await new Promise((resolve) => requestAnimationFrame(function () { resolve(); }));
  }

  async function settleFontsAndImages() {
    if (document.fonts && document.fonts.ready) {
      try { await document.fonts.ready; } catch (err) { /* ignore */ }
    }
    await nextPaint();
    if (document.fonts && document.fonts.ready) {
      try { await document.fonts.ready; } catch (err) { /* ignore */ }
    }
    await nextPaint();
  }

  function blockLabel(node, t) {
    const body = $('exportBody');
    const rules = [
      ['.katex-display', '公式'],
      ['.table-wrap', '表格'],
      ['.code-block', '代码块'],
      ['.mermaid-block', 'Mermaid 图表'],
      ['img', '图片'],
      ['.image-missing', '图片占位'],
      ['blockquote', '引用块'],
      ['h1, h2, h3, h4, h5, h6', '标题'],
      ['pre', '代码块'],
      ['li', '列表项'],
      ['p', '段落'],
      ['hr', '分隔线']
    ];
    for (const pair of rules) {
      const selector = pair[0];
      const hit = node.closest(selector);
      if (hit && body.contains(hit)) {
        const list = Array.from(body.querySelectorAll(selector));
        const idx = list.indexOf(hit);
        return t('{label}（第 {index} 个）', { label: t(pair[1]), index: idx >= 0 ? idx + 1 : 1 });
      }
    }
    return t('正文内容');
  }

  function markLongInlineCode() {
    const body = $('exportBody');
    let wrapped = 0;
    body.querySelectorAll('code.export-code-wrap').forEach((node) => node.classList.remove('export-code-wrap'));
    const codes = Array.from(body.querySelectorAll('code')).filter((code) =>
      !code.closest('pre') && !code.closest('.mermaid-block') && code.getClientRects().length);
    codes.forEach((code) => {
      const parent = code.parentNode;
      if (!parent) return;
      let block = code.parentElement;
      while (block && block !== body) {
        const display = getComputedStyle(block).display;
        if (display && display !== 'inline' && display !== 'contents') break;
        block = block.parentElement;
      }
      if (!block) return;
      const bs = getComputedStyle(block);
      const available = block.clientWidth - (parseFloat(bs.paddingLeft) || 0) - (parseFloat(bs.paddingRight) || 0);
      if (!(available > 0)) return;
      // Measure the natural, single-line width in the same inline context. The
      // probe is removed synchronously and never reaches a paint or audit.
      const probe = code.cloneNode(true);
      probe.classList.remove('export-code-wrap');
      probe.classList.add('export-code-measure');
      probe.setAttribute('aria-hidden', 'true');
      parent.insertBefore(probe, code.nextSibling);
      const natural = probe.getBoundingClientRect().width;
      probe.remove();
      if (natural > available + 0.5) {
        // Only an inline code span longer than its whole containing line gets
        // the atomic wrapped presentation. Ordinary short spans keep the
        // original per-line pill style untouched.
        code.classList.add('export-code-wrap');
        wrapped += 1;
      }
    });
    return wrapped;
  }

  function collectForbiddenCuts(pageTop, height) {
    const root = $('exportPage');
    const blocked = [];
    function blockRect(rect) {
      if (!rect) return;
      const top = rect.top - pageTop;
      const bottom = rect.bottom - pageTop;
      if (bottom <= 0 || top >= height || rect.width < 0.5 || rect.height < 0.5) return;
      // A cut at integer y splits rows [0, y) and [y, height). Android WebView
      // reports text line rects slightly shorter than the painted glyphs
      // (descenders can extend several design pixels below the rect), so keep
      // a wider safety margin around every text line and atomic element.
      const lo = Math.max(1, Math.floor(top - 8) + 1);
      const hi = Math.min(height - 1, Math.ceil(bottom + 8) - 1);
      if (lo <= hi) blocked.push([lo, hi]);
    }
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        const parent = node.parentElement;
        if (!parent) return NodeFilter.FILTER_REJECT;
        if (parent.closest('.katex, .mermaid-block, [aria-hidden="true"]')) return NodeFilter.FILTER_REJECT;
        return node.nodeValue && node.nodeValue.trim() ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT;
      }
    });
    let textNode;
    while ((textNode = walker.nextNode())) {
      const style = getComputedStyle(textNode.parentElement);
      if (style.display === 'none' || style.visibility === 'hidden') continue;
      const range = document.createRange();
      range.selectNodeContents(textNode);
      const rects = range.getClientRects();
      for (let i = 0; i < rects.length; i += 1) blockRect(rects[i]);
    }
    root.querySelectorAll('#exportHead, .katex, img, svg, canvas, .task-checkbox, .image-missing, hr, tr, .mermaid-block').forEach((element) => {
      const style = getComputedStyle(element);
      if (style.display === 'none' || style.visibility === 'hidden') return;
      blockRect(element.getBoundingClientRect());
    });
    blocked.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const merged = [];
    blocked.forEach((span) => {
      const last = merged[merged.length - 1];
      if (last && span[0] <= last[1] + 1) {
        if (span[1] > last[1]) last[1] = span[1];
      } else {
        merged.push([span[0], span[1]]);
      }
    });
    return merged;
  }

  function allowedCutRanges(blocked, height) {
    const allowed = [];
    let cursor = 1;
    blocked.forEach((span) => {
      if (span[1] < cursor) return;
      if (span[0] > cursor) allowed.push([cursor, Math.min(height - 1, span[0] - 1)]);
      cursor = Math.max(cursor, span[1] + 1);
    });
    if (cursor <= height - 1) allowed.push([cursor, height - 1]);
    return allowed;
  }

  function nearestAllowedCut(target, low, high, allowed) {
    let best = -1;
    let bestDistance = Infinity;
    allowed.forEach((span) => {
      const left = Math.max(low, span[0]);
      const right = Math.min(high, span[1]);
      if (left > right) return;
      const point = Math.max(left, Math.min(right, target));
      const distance = Math.abs(point - target);
      if (distance < bestDistance) {
        bestDistance = distance;
        best = point;
      }
    });
    return best;
  }

  function tryPlanPages(height, count, allowed) {
    const pages = [];
    let start = 0;
    for (let index = 0; index < count - 1; index += 1) {
      const pagesLeft = count - index;
      const low = Math.max(start + 1, height - (pagesLeft - 1) * MAX_HEIGHT);
      const high = Math.min(height - 1, start + MAX_HEIGHT);
      if (low > high) return null;
      const target = Math.max(low, Math.min(high, start + Math.round((height - start) / pagesLeft)));
      const cut = nearestAllowedCut(target, low, high, allowed);
      if (cut < 0) return null;
      pages.push({ start: start, end: cut, height: cut - start });
      start = cut;
    }
    if (height - start < 1 || height - start > MAX_HEIGHT) return null;
    pages.push({ start: start, end: height, height: height - start });
    return pages;
  }

  function planPages(height, blocked, t) {
    const minimum = Math.max(1, Math.ceil(height / MAX_HEIGHT));
    if (minimum <= 1) return [{ start: 0, end: height, height: height }];
    if (minimum > MAX_PAGES) {
      throw fail('too_many_pages', t('这篇文档排成长图约 1080 × {height} px，至少需要 {minimum} 张图片，超过一次最多导出 {maxPages} 张的上限。请拆分为较短的文章后重试。', { height: height, minimum: minimum, maxPages: MAX_PAGES }));
    }
    const allowed = allowedCutRanges(blocked, height);
    for (let count = minimum; count <= MAX_PAGES; count += 1) {
      const pages = tryPlanPages(height, count, allowed);
      if (pages) return pages;
    }
    throw fail('unsplittable', t('这篇文档中有无法在安全位置断开的大块内容（单块超过单张 {maxHeight} px 上限）。为避免把文字或图表拦腰切断，已停止导出；请拆短该段落或内容块后重试。', { maxHeight: MAX_HEIGHT }));
  }

  function auditOverflow(t) {
    const page = $('exportPage').getBoundingClientRect();
    const left = page.left + 64 - 0.8;
    const right = page.right - 64 + 0.8;
    const body = $('exportBody');
    const bad = [];
    const seen = new Set();
    function flag(node) {
      if (!node || seen.has(node)) return;
      seen.add(node);
      bad.push(node);
    }
    const title = $('exportTitle');
    if (title.getBoundingClientRect().right > right && title.getBoundingClientRect().left < left) flag(title);
    if (title.scrollWidth > title.clientWidth + 2) flag(title);
    body.querySelectorAll('*').forEach((node) => {
      const tag = node.tagName.toLowerCase();
      const cls = node.classList;
      const primary = /^(p|li|h[1-6]|pre|table|blockquote|dt|dd|figure|figcaption)$/.test(tag) ||
        cls.contains('katex-display') || cls.contains('katex') || cls.contains('mermaid-block') ||
        cls.contains('mermaid-canvas') || cls.contains('table-wrap') || cls.contains('code-block') ||
        cls.contains('footnotes') || cls.contains('image-missing');
      if (!primary) return;
      const cs = getComputedStyle(node);
      if (cs.display === 'none' || cs.visibility === 'hidden') return;
      const r = node.getBoundingClientRect();
      if ((r.width === 0 && r.height === 0) || r.right < left || r.left > right) return;
      const isInlineKatex = cls.contains('katex') && !cls.contains('katex-display') && node.closest('.katex-display, p, li, td, th');
      if (isInlineKatex) return; // the containing block catches an over-wide formula
      if (r.left < left || r.right > right) {
        flag(node.closest('.katex-display, .table-wrap, .code-block, .mermaid-block, img, p, li, h1, h2, h3, h4, h5, h6, table, blockquote, figure') || node);
      } else if (node.scrollWidth > node.clientWidth + 2 && !cls.contains('table-wrap')) {
        flag(node.closest('.katex-display, .code-block, .mermaid-block, p, li, h1, h2, h3, h4, h5, h6, table, blockquote') || node);
      }
    });
    if (!bad.length) {
      const docWidth = Math.max(document.documentElement.scrollWidth, document.body.scrollWidth);
      if (docWidth > WIDTH + 1) {
        throw fail('overflow', t('版面出现横向溢出（{width} px）。为避免裁切或缩小文字，已停止导出。', { width: docWidth }));
      }
      return;
    }
    const labels = [];
    bad.forEach((node) => {
      const label = blockLabel(node, t);
      if (labels.indexOf(label) < 0) labels.push(label);
    });
    throw fail('overflow', t('有 {count} 处内容超出可读版心：{labels}。为避免裁切或把文字缩小，已停止导出。', { count: bad.length, labels: labels.slice(0, 3).join(t('、')) }));
  }

  async function renderDocument(payload) {
    const language = setWorkerLanguage(languageForPayload(payload));
    const t = createRenderText(language);
    if (!payload || typeof payload !== 'object') throw fail('payload', t('导出数据不完整，请重试。'));
    applyTheme(payload);
    // Android WebView 的软件绘制以设备像素为单位输出。先把 1080 px 的版心
    // 按 devicePixelRatio 缩到视口内，再由软件绘制还原成 1080 张物理像素，
    // 这样既保持 38 px 正文字号，也不受屏幕物理宽度影响。
    document.documentElement.style.removeProperty('zoom');
    const title = normalizedText(payload.title) || t('未命名文档');
    $('exportTitle').textContent = title;
    $('exportBody').replaceChildren();
    document.documentElement.style.removeProperty('min-height');
    window.scrollTo(0, 0);
    const prepared = prepareDom(payload, title, t);
    await settleFontsAndImages();
    await Promise.all([
      resolveImages(prepared.imagesToLoad, payload, t),
      renderMermaids(prepared.mermaidBlocks, payload.allowMermaidFallback === true, t)
    ]);
    await settleFontsAndImages();
    const wrappedInlineCodeCount = markLongInlineCode();
    auditOverflow(t);
    const dpr = window.devicePixelRatio || 1;
    // 在缩放前量版心高度：此时 1 CSS px 就是最终的 1 个设计像素。Android
    // WebView 与桌面 Chromium 对 CSS zoom 后的矩形高度口径不同，缩放后
    // 量高度会把短文档算长（甚至被视口最小高度撑大），造成底部空白或重复。
    const designRect = $('exportPage').getBoundingClientRect();
    const designHeight = designRect.height;
    const height = Math.max(1, Math.ceil(designHeight - 0.001));
    // Split before applying CSS zoom: rect coordinates are then in the same
    // 1080 px design space the native rasterizer captures.
    const pages = planPages(height, collectForbiddenCuts(designRect.top, height), t);
    document.documentElement.style.zoom = String(1 / dpr);
    await nextPaint();
    // documentElement 的滚动宽度会随 CSS zoom 缩放；body.scrollWidth 在部分
    // Chromium 版本里仍报告未缩放的布局宽度，不能拿来做溢出判据。
    const width = document.documentElement.scrollWidth * dpr;
    if (width > WIDTH + 1.5) {
      throw fail('overflow', t('版面出现横向溢出（{width} px）。为避免裁切或缩小文字，已停止导出。', { width: Math.ceil(width) }));
    }
    const report = {
      width: WIDTH,
      height: height,
      pageCount: pages.length,
      pages: pages,
      rasterZoom: 1 / dpr,
      tileHeight: RASTER_TILE_HEIGHT,
      viewportWidth: window.innerWidth,
      devicePixelRatio: window.devicePixelRatio,
      style: document.documentElement.dataset.palette,
      theme: document.body.dataset.theme,
      imageCount: $('exportBody').querySelectorAll('img').length,
      mermaidCount: prepared.mermaidBlocks.length,
      wrappedInlineCodeCount: wrappedInlineCodeCount
    };
    window.__lastExportReport = report;
    window.scrollTo(0, 0);
    return report;
  }

  window.__exportPreview = async function (payload) {
    try {
      return Object.assign({ ok: true }, await renderDocument(payload));
    } catch (err) {
      return { ok: false, code: err.exportCode || 'render', message: err.userMessage || String(err && err.message || err) };
    }
  };

  async function bootNative() {
    if (!window.AndroidExport || typeof window.AndroidExport.getPayload !== 'function') return;
    let t = createRenderText(languageForPayload(null));
    try {
      const raw = window.AndroidExport.getPayload();
      const payload = JSON.parse(String(raw || '{}'));
      t = createRenderText(languageForPayload(payload));
      const report = await renderDocument(payload);
      window.AndroidExport.ready(report.width, report.height, JSON.stringify(report.pages));
    } catch (err) {
      try {
        window.AndroidExport.fail(err.exportCode || 'render', err.userMessage || t('长图排版失败，请重试。'));
      } catch (ignored) { /* bridge unavailable */ }
    }
  }

  if (window.AndroidExport && typeof window.AndroidExport.getPayload === 'function') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bootNative);
    else bootNative();
  }
})();
