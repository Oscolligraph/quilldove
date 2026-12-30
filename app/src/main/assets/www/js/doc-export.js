/* Quilldove · A4 document export page (Word .docx / PDF)
 *
 * Native creates a hidden WebView on this page and hands over a JSON payload
 * through window.AndroidDocExport.getPayload(). The page renders the same
 * sanitised Markdown DOM used by reading and PNG export, then either:
 *   - Word: builds the OOXML package in-page and streams the bytes to native
 *     through writeChunk(base64), finishing with ready(metaJson); or
 *   - PDF: settles layout and calls ready(metaJson); native then prints this
 *     page through the system WebView print pipeline (A4 print CSS below).
 *
 * The document is always a plain white-page / black-text A4 document. It
 * never reads the app's paper tone, dark theme, accent colour or font setting.
 */
(function () {
  'use strict';

  // The hidden page may be opened with ?lang=xx; the export payload snapshot
  // is applied again as soon as it arrives. Never translate at module load.
  if (window.QI18n && typeof window.QI18n.setLanguageFromQuery === 'function' && typeof window.QI18n.setLanguage === 'function') {
    window.QI18n.setLanguage(window.QI18n.setLanguageFromQuery() || 'zh-CN');
  }

  /* Application-generated copy only (placeholders, errors, warnings, labels).
   * User content never passes through here. The shared dictionary is read at
   * call time so the current export language applies to every generated text. */
  function i18nText(source, vars) {
    const i18n = window.QI18n;
    if (i18n && typeof i18n.t === 'function') return i18n.t(source, vars);
    if (!vars) return source;
    return String(source).replace(/\{([A-Za-z0-9_]+)\}/g, function (all, name) {
      return Object.prototype.hasOwnProperty.call(vars, name) ? String(vars[name]) : all;
    });
  }

  // payload.language is the export-start snapshot from the UI. A language on
  // payload.settings is accepted as a compatibility fallback. Without either,
  // keep the language chosen when the page loaded.
  function applyPayloadLanguage(payload) {
    if (!payload || typeof payload !== 'object') return;
    const i18n = window.QI18n;
    if (!i18n || typeof i18n.setLanguage !== 'function') return;
    let language = '';
    if (typeof payload.language === 'string') language = payload.language;
    else if (payload.settings && typeof payload.settings.language === 'string') language = payload.settings.language;
    if (language) i18n.setLanguage(language);
  }

  const MAX_PAGES = 300;
  const MAX_WORD_BYTES = 80 * 1024 * 1024;
  const WORD_CHUNK_BYTES = 48 * 1024;
  // 210mm − 2 × 31.8mm = 146.4mm ≈ 553.3 CSS px at 96 dpi.
  const FALLBACK_CONTENT_WIDTH = 553.3;
  // 297mm − 2 × 25.4mm = 246.2mm ≈ 930.5 CSS px.
  const CONTENT_HEIGHT_PX = 930.5;
  let engine = null;
  let mermaidQueue = Promise.resolve();
  let lastReport = null;

  function $(id) { return document.getElementById(id); }

  function fail(code, message) {
    const err = new Error(message);
    err.exportCode = code;
    err.userMessage = message;
    return err;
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
    const p = String(rawPath || '').replace(/\\/g, '/');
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

  function contentWidthPx() {
    const body = $('docBody');
    if (body && body.clientWidth > 100) return body.clientWidth;
    return FALLBACK_CONTENT_WIDTH;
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

  function imagePlaceholder(inline, reason) {
    const holder = document.createElement(inline ? 'span' : 'div');
    holder.className = 'image-missing' + (inline ? ' inline' : '');
    if (inline) {
      const text = document.createElement('span');
      text.textContent = i18nText('图片不可用');
      holder.appendChild(text);
    } else {
      holder.appendChild(makeImageIcon());
      const strong = document.createElement('strong');
      strong.textContent = i18nText('图片未能显示');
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

  /* ------------------------------------------------------------------ *
   * Markdown → sanitised static DOM (same rendering core as the reader)
   * ------------------------------------------------------------------ */

  function prepareDom(payload, title) {
    engine = engine || window.QuilldoveRenderCore.createMarkdownEngine();
    const text = engine.preprocessMarkdown(payload.markdown || '');
    let rendered, clean;
    try {
      rendered = engine.md.render(text);
      clean = engine.sanitizeMarkdownHtml(rendered);
    } catch (err) {
      throw fail('render', i18nText('这篇文档无法完成 Markdown 渲染，请检查内容后重试。'));
    }
    const template = document.createElement('template');
    template.innerHTML = clean;
    const fragment = template.content;
    engine.cleanStylesAndAttributes(fragment);
    fragment.querySelectorAll('details').forEach((node) => { node.open = true; });

    // A repeated leading H1 becomes the single document title.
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
      }
    });

    const imagesToLoad = [];
    Array.from(fragment.querySelectorAll('img')).forEach((img) => {
      if (isSoleImageInParagraph(img)) {
        img.classList.add('md-image-block');
        const p = img.parentElement;
        if (p && p.tagName === 'P') p.classList.add('md-image-paragraph');
      }
      const rawSrc = String(img.getAttribute('src') || '').trim();
      const originalSrc = rawSrc;
      const inline = !img.classList.contains('md-image-block');
      const finishMissing = function (reason) {
        img.replaceWith(imagePlaceholder(inline, reason));
      };
      if (!rawSrc) {
        finishMissing(i18nText('图片地址为空'));
        return;
      }
      if (/^https?:/i.test(rawSrc) || rawSrc.startsWith('//')) {
        finishMissing(i18nText('在线图片不会加载（应用保持离线）'));
        return;
      }
      if (/^[a-z][a-z0-9+.-]*:/i.test(rawSrc) && !/^data:/i.test(rawSrc)) {
        finishMissing(i18nText('不支持直接读取此图片地址'));
        return;
      }
      if (/^data:/i.test(rawSrc)) {
        if (!/^data:image\/(png|jpe?g|gif|webp|bmp|avif);/i.test(rawSrc)) {
          finishMissing(i18nText('不支持这种内嵌图片格式'));
          return;
        }
      }
      // Never let the WebView initiate a fetch for an unapproved source.
      img.removeAttribute('src');
      img.dataset.originalSrc = originalSrc;
      imagesToLoad.push({ img: img, rawSrc: rawSrc, inline: inline });
    });

    const holder = $('docBody');
    holder.replaceChildren(fragment);
    if (!normalizedText(holder.textContent) && !holder.querySelector('img, .mermaid-block, .katex-display, table, hr, .image-missing')) {
      throw fail('empty', i18nText('这篇文档没有可导出的正文内容。'));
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

  async function resolveImages(records, payload) {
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
          reason = i18nText('从文件夹打开文档后才能显示本地图片');
        } else {
          let cleanSrc = rec.rawSrc;
          const hashIdx = cleanSrc.indexOf('#');
          if (hashIdx >= 0) cleanSrc = cleanSrc.slice(0, hashIdx);
          const qIdx = cleanSrc.indexOf('?');
          if (qIdx >= 0) cleanSrc = cleanSrc.slice(0, qIdx);
          const decoded = safeDecode(cleanSrc).replace(/\\/g, '/');
          const rel = resolveRelativePath(dirnameOf(relativePath), decoded);
          if (!rel) {
            reason = i18nText('图片路径超出了已打开的文件夹');
          } else {
            try {
              if (window.AndroidDocExport && typeof window.AndroidDocExport.loadImageData === 'function') {
                dataUrl = String(window.AndroidDocExport.loadImageData(folderId, rel) || '');
              }
            } catch (err) {
              dataUrl = '';
            }
            if (!dataUrl || !/^data:image\//i.test(dataUrl)) {
              reason = i18nText('未找到图片，或无法读取：{path}', { path: rel });
            }
          }
        }
      }
      if (!dataUrl) {
        img.replaceWith(imagePlaceholder(rec.inline, reason || i18nText('图片不可用')));
        return;
      }
      const okPromise = waitForImage(img);
      img.setAttribute('src', dataUrl);
      if (img.complete) {
        if (img.naturalWidth > 0) img.dispatchEvent(new Event('load'));
      }
      const ok = await okPromise;
      if (!ok && img.isConnected) img.replaceWith(imagePlaceholder(rec.inline, i18nText('图片内容无法解码或已损坏')));
    }));
  }

  /* ------------------------------------------------------------------ *
   * Mermaid: neutral monochrome diagram theme, rasterised for Word
   * ------------------------------------------------------------------ */

  function mermaidThemeConfig() {
    const font = '"Noto Serif SC Variable", "Songti SC", "SimSun", serif';
    return {
      startOnLoad: false,
      securityLevel: 'strict',
      htmlLabels: false,
      suppressErrorRendering: true,
      theme: 'base',
      fontFamily: font,
      themeVariables: {
        darkMode: false,
        fontSize: '16px',
        background: '#FFFFFF',
        fontFamily: font,
        primaryColor: '#F2F2F2',
        primaryTextColor: '#000000',
        primaryBorderColor: '#404040',
        secondaryColor: '#FAFAFA',
        secondaryTextColor: '#000000',
        secondaryBorderColor: '#808080',
        tertiaryColor: '#FFFFFF',
        tertiaryTextColor: '#000000',
        tertiaryBorderColor: '#BFBFBF',
        mainBkg: '#F2F2F2',
        nodeBorder: '#404040',
        nodeTextColor: '#000000',
        lineColor: '#404040',
        textColor: '#000000',
        edgeLabelBackground: '#FFFFFF',
        clusterBkg: '#F7F7F7',
        clusterBorder: '#BFBFBF',
        titleColor: '#000000',
        actorBkg: '#FFFFFF',
        actorBorder: '#404040',
        actorTextColor: '#000000',
        actorLineColor: '#808080',
        signalColor: '#404040',
        signalTextColor: '#000000',
        labelBoxBkgColor: '#FFFFFF',
        labelBoxBorderColor: '#808080',
        labelTextColor: '#000000',
        loopTextColor: '#000000',
        noteBkgColor: '#F7F7F7',
        noteBorderColor: '#808080',
        noteTextColor: '#000000',
        activationBkgColor: '#F2F2F2',
        activationBorderColor: '#808080',
        sequenceNumberColor: '#000000',
        pie1: '#404040',
        pie2: '#808080',
        pie3: '#BFBFBF',
        pie4: '#595959',
        pie5: '#A6A6A6',
        pie6: '#737373',
        pie7: '#D9D9D9',
        pie8: '#333333',
        pie9: '#8C8C8C',
        pie10: '#CCCCCC',
        pie11: '#262626',
        pie12: '#999999'
      },
      flowchart: { htmlLabels: false, useMaxWidth: false, wrappingWidth: 200, padding: 14, nodeSpacing: 28, rankSpacing: 36 },
      sequence: { useMaxWidth: false, wrap: true, width: 160, actorMargin: 36, messageMargin: 30 },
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

  function markMermaidFallback(block, source) {
    const wrap = document.createElement('div');
    wrap.className = 'mermaid-error';
    const note = document.createElement('div');
    note.className = 'mermaid-error-note';
    note.textContent = i18nText('图表未能渲染，已显示原始代码。');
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

  function svgToPngDataUrl(svg, natural, displayWidth) {
    return new Promise(function (resolve, reject) {
      try {
        // Rasterise at 3× the printed CSS width (capped for memory safety).
        let scale = 3;
        const maxDim = 3200;
        const rawW = Math.max(1, natural.width) * scale;
        const rawH = Math.max(1, natural.height) * scale;
        const rawDisplay = Math.max(1, displayWidth) * scale;
        const limit = Math.min(maxDim / rawDisplay, maxDim / rawH, maxDim / rawW);
        if (limit < 1) scale *= limit;
        const targetW = Math.max(1, Math.round(Math.max(1, displayWidth) * scale));
        const targetH = Math.max(1, Math.round(natural.height / natural.width * displayWidth * scale));

        const clone = svg.cloneNode(true);
        clone.removeAttribute('style');
        clone.setAttribute('width', String(Math.ceil(natural.width)));
        clone.setAttribute('height', String(Math.ceil(natural.height)));
        if (!clone.getAttribute('xmlns')) clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
        const xml = new XMLSerializer().serializeToString(clone);
        const url = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(xml);
        const image = new Image();
        image.onload = function () {
          try {
            const canvas = document.createElement('canvas');
            canvas.width = targetW;
            canvas.height = targetH;
            const ctx = canvas.getContext('2d');
            ctx.fillStyle = '#FFFFFF';
            ctx.fillRect(0, 0, targetW, targetH);
            ctx.drawImage(image, 0, 0, targetW, targetH);
            resolve({ dataUrl: canvas.toDataURL('image/png'), width: targetW, height: targetH });
          } catch (err) {
            reject(err);
          }
        };
        image.onerror = function () { reject(new Error('SVG rasterise failed')); };
        image.src = url;
      } catch (err) {
        reject(err);
      }
    });
  }

  async function renderMermaids(blocks, allowFallback, format) {
    if (!blocks.length) return;
    if (!window.mermaid) throw fail('mermaid', i18nText('无法加载 Mermaid 渲染器，已停止导出。'));
    let index = 0;
    for (const item of blocks) {
      index += 1;
      const job = mermaidQueue.then(async function () {
        window.mermaid.initialize(mermaidThemeConfig());
        const renderId = 'quilldove-doc-mermaid-' + index + '-' + Date.now();
        let result;
        try {
          result = await window.mermaid.render(renderId, item.source);
        } catch (err) {
          if (allowFallback) {
            markMermaidFallback(item.block, item.source);
            return;
          }
          throw fail('mermaid', i18nText('第 {index} 个 Mermaid 图表未能渲染，已停止导出。请先在阅读页确认它能正常显示。', { index: index }));
        } finally {
          ['d' + renderId, renderId].forEach((id) => {
            const temp = document.getElementById(id);
            if (temp && !item.block.contains(temp)) temp.remove();
          });
        }
        const svg = sanitizeMermaidSvg(result && result.svg ? result.svg : '');
        if (!svg) throw fail('mermaid', i18nText('第 {index} 个 Mermaid 图表未能生成可用的图形。', { index: index }));
        const size = svgNaturalSize(svg);
        const maxWidth = Math.max(200, contentWidthPx());
        const displayWidth = Math.min(size.width, maxWidth);
        const shownWidth = Math.floor(displayWidth);
        const canvas = item.block.querySelector('.mermaid-canvas');

        if (format === 'word') {
          let png;
          try {
            png = await svgToPngDataUrl(svg, size, displayedMermaidWidth(displayWidth));
          } catch (err) {
            throw fail('mermaid', i18nText('第 {index} 个 Mermaid 图表无法转换为 Word 图片，请简化图表后重试。', { index: index }));
          }
          const img = document.createElement('img');
          img.className = 'md-image-block doc-mermaid-img';
          img.alt = i18nText('Mermaid 图表 {index}', { index: index });
          img.width = png.width;
          img.height = png.height;
          img.setAttribute('src', png.dataUrl);
          img.style.width = shownWidth + 'px';
          img.style.maxWidth = '100%';
          img.style.height = 'auto';
          canvas.replaceChildren(img);
        } else {
          svg.style.width = shownWidth + 'px';
          svg.style.maxWidth = '100%';
          svg.style.height = 'auto';
          svg.style.display = 'block';
          svg.setAttribute('role', 'img');
          canvas.replaceChildren(svg);
        }
        item.block.dataset.state = 'ok';
      });
      mermaidQueue = job.catch(function () { /* keep the queue alive for the next diagram */ });
      await job;
    }
  }

  // Keep the rasterised image comfortably below the canvas byte budget while
  // preserving at least 2× resolution for the longest diagrams.
  function displayedMermaidWidth(displayWidth) {
    const limit = 1600;
    return Math.max(1, Math.min(displayWidth, limit));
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

  /* ------------------------------------------------------------------ *
   * Pagination heuristics (print CSS handles the real page breaks)
   * ------------------------------------------------------------------ */

  function applyKeepRules() {
    const body = $('docBody');
    if (!body) return;
    // Keep only blocks that fit comfortably on one page together; a block
    // taller than that is allowed to split so it never overflows a page.
    const limit = CONTENT_HEIGHT_PX * 0.72;
    body.querySelectorAll('pre, blockquote, .katex-display, .mermaid-block, figure, table').forEach(function (el) {
      if (el.closest('.mermaid-error')) return;
      const h = el.getBoundingClientRect().height;
      if (h > 0 && h <= limit) el.classList.add('doc-keep');
    });
  }

  function estimatePages() {
    const title = $('docTitle');
    const body = $('docBody');
    const titleStyle = getComputedStyle(title);
    const titleHeight = title.offsetHeight + (parseFloat(titleStyle.marginBottom) || 0);
    const bodyHeight = body ? body.getBoundingClientRect().height : 0;
    return Math.max(1, Math.ceil((titleHeight + bodyHeight) / CONTENT_HEIGHT_PX - 0.001));
  }

  function guardLength(pages) {
    if (pages > MAX_PAGES) {
      throw fail('too_long', i18nText('文档过长（约 {pages} 页，超过 {max} 页的上限）。为避免生成失败或内容被截断，已停止导出；请拆分文档后重试。', { pages: pages, max: MAX_PAGES }));
    }
  }

  /* ------------------------------------------------------------------ *
   * Word: build OOXML in-page, stream bytes to native in base64 chunks
   * ------------------------------------------------------------------ */

  function normalizeTaskBoxesForWord() {
    const body = $('docBody');
    body.querySelectorAll('.task-checkbox').forEach(function (box) {
      const glyph = document.createElement('span');
      glyph.className = 'doc-task-glyph';
      glyph.textContent = box.classList.contains('checked') ? '☑ ' : '☐ ';
      box.replaceWith(glyph);
    });
    body.querySelectorAll('li.task-list-item').forEach(function (li) {
      li.classList.remove('task-list-item');
      if (li.parentElement && li.parentElement.classList) li.parentElement.classList.remove('contains-task-list');
    });
  }

  function bytesToBase64(bytes, start, end) {
    let binary = '';
    const step = 0x8000;
    for (let i = start; i < end; i += step) {
      const slice = bytes.subarray(i, Math.min(end, i + step));
      binary += String.fromCharCode.apply(null, slice);
    }
    return btoa(binary);
  }

  async function buildWordBytes(info) {
    if (!window.QuilldoveDocx || typeof window.QuilldoveDocx.build !== 'function') {
      throw fail('word_engine', i18nText('Word 文档生成器未能加载，请重试或改用 PDF。'));
    }
    normalizeTaskBoxesForWord();
    let result;
    try {
      result = await window.QuilldoveDocx.build($('docBody'), { title: info.title });
    } catch (err) {
      const code = err && (err.code || err.exportCode);
      if (code === 'too_long' || code === 'too_large') {
        throw fail(code, (err && (err.userMessage || err.message)) || i18nText('文档过大，无法生成 Word 文档。'));
      }
      throw fail('word_build', i18nText('生成 Word 文档时出错：{detail}', { detail: ((err && (err.message || String(err))) || i18nText('未知错误')) }));
    }
    const bytes = result && result.bytes;
    if (!(bytes instanceof Uint8Array) || bytes.length < 4 || bytes[0] !== 0x50 || bytes[1] !== 0x4B) {
      throw fail('word_build', i18nText('生成的 Word 文档数据无效，请重试。'));
    }
    if (bytes.length > MAX_WORD_BYTES) {
      throw fail('too_large', i18nText('生成的 Word 文档超过大小上限，请拆分文档或减少图片后重试。'));
    }
    return { bytes: bytes, blocks: (result && result.blocks) || 0, warnings: (result && result.warnings) || [] };
  }

  async function streamWordBytes(bytes) {
    const bridge = window.AndroidDocExport;
    if (!bridge || typeof bridge.writeChunk !== 'function' || typeof bridge.ready !== 'function') {
      throw fail('bridge', i18nText('无法连接保存服务，请重试。'));
    }
    for (let offset = 0; offset < bytes.length; offset += WORD_CHUNK_BYTES) {
      const end = Math.min(bytes.length, offset + WORD_CHUNK_BYTES);
      let accepted = false;
      try {
        accepted = bridge.writeChunk(bytesToBase64(bytes, offset, end));
      } catch (err) {
        accepted = false;
      }
      if (accepted === false || accepted === 'false') {
        throw fail('io', i18nText('写入临时文件失败（存储空间不足或导出已取消）。'));
      }
      // Let native process its messages / the UI breathe between chunks.
      if (offset + WORD_CHUNK_BYTES < bytes.length) await new Promise((resolve) => setTimeout(resolve, 0));
    }
  }

  /* ------------------------------------------------------------------ *
   * Shared render pipeline
   * ------------------------------------------------------------------ */

  async function renderDocument(payload) {
    applyPayloadLanguage(payload);
    if (!payload || typeof payload !== 'object') throw fail('payload', i18nText('导出数据不完整，请重试。'));
    const format = payload.format === 'word' ? 'word' : payload.format === 'pdf' ? 'pdf' : null;
    if (!format) throw fail('payload', i18nText('不支持的导出格式，请重新选择。'));

    document.documentElement.dataset.docFormat = format;
    document.body.dataset.docFormat = format;

    const title = normalizedText(payload.title) || i18nText('未命名文档');
    document.title = title;
    $('docTitle').textContent = title;
    $('docBody').replaceChildren();
    window.scrollTo(0, 0);

    const prepared = prepareDom(payload, title);
    await settleFontsAndImages();
    await Promise.all([
      resolveImages(prepared.imagesToLoad, payload),
      renderMermaids(prepared.mermaidBlocks, payload.allowMermaidFallback === true, format)
    ]);
    await settleFontsAndImages();
    applyKeepRules();
    await settleFontsAndImages();

    const pages = estimatePages();
    guardLength(pages);

    const report = {
      format: format,
      title: title,
      estimatedPages: pages,
      imageCount: $('docBody').querySelectorAll('img').length,
      mermaidCount: prepared.mermaidBlocks.length,
      contentWidth: contentWidthPx(),
      documentHeight: document.documentElement.scrollHeight
    };
    lastReport = report;
    window.__docExportReport = report;
    return report;
  }

  async function exportNative(payload) {
    const info = await renderDocument(payload);
    const bridge = window.AndroidDocExport;
    if (info.format === 'word') {
      const built = await buildWordBytes(info);
      await streamWordBytes(built.bytes);
      const meta = {
        format: 'word',
        title: info.title,
        bytes: built.bytes.length,
        blocks: built.blocks,
        estimatedPages: info.estimatedPages,
        warnings: built.warnings.slice(0, 20)
      };
      let ok = false;
      try { ok = bridge.ready(JSON.stringify(meta)); } catch (err) { ok = false; }
      if (ok === false || ok === 'false') throw fail('save', i18nText('保存 Word 文档失败，请重试。'));
    } else {
      let ok = false;
      try {
        ok = bridge.ready(JSON.stringify({ format: 'pdf', title: info.title, estimatedPages: info.estimatedPages }));
      } catch (err) { ok = false; }
      if (ok === false || ok === 'false') throw fail('print', i18nText('启动 PDF 生成失败，请重试。'));
    }
    return info;
  }

  async function bootNative() {
    if (!window.AndroidDocExport || typeof window.AndroidDocExport.getPayload !== 'function') return;
    try {
      const raw = window.AndroidDocExport.getPayload();
      const payload = JSON.parse(String(raw || '{}'));
      applyPayloadLanguage(payload);
      await exportNative(payload);
    } catch (err) {
      const code = (err && (err.exportCode || err.code)) || 'render';
      const message = (err && (err.userMessage || err.message)) || i18nText('文档生成失败，请重试。');
      window.__docExportError = { code: code, message: message };
      try {
        if (window.AndroidDocExport && typeof window.AndroidDocExport.fail === 'function') {
          window.AndroidDocExport.fail(String(code), String(message));
        }
      } catch (ignored) { /* bridge unavailable */ }
    }
  }

  /* Browser/desktop QA hook (never used by native): renders the exact page
   * and optionally returns the generated .docx as base64 for file checks. */
  window.__docExportPreview = async function (payload, options) {
    options = options || {};
    try {
      if (payload && payload.format === 'word' && options.build === false) {
        const info = await renderDocument(payload);
        return { ok: true, format: 'word', report: info };
      }
      const info = await renderDocument(payload);
      if (info.format === 'word') {
        const built = await buildWordBytes(info);
        window.__lastDocxBytes = built.bytes;
        return {
          ok: true,
          format: 'word',
          report: info,
          bytes: built.bytes.length,
          blocks: built.blocks,
          warnings: built.warnings,
          base64: options.base64 === false ? undefined : bytesToBase64(built.bytes, 0, built.bytes.length)
        };
      }
      return { ok: true, format: 'pdf', report: info };
    } catch (err) {
      return {
        ok: false,
        code: (err && (err.exportCode || err.code)) || 'render',
        message: (err && (err.userMessage || err.message)) || String(err)
      };
    }
  };

  if (window.AndroidDocExport && typeof window.AndroidDocExport.getPayload === 'function') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bootNative);
    else bootNative();
  }
})();
