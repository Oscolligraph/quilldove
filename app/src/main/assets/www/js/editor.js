(function () {
  'use strict';

  const NATIVE = !!(window.Android && typeof window.Android.getBootstrap === 'function');
  const EDITOR_OVERLAY_HTML = [
    '<div class="editor-overlay" id="editorOverlay" hidden role="dialog" aria-modal="true" aria-label="文档编辑器">',
    '  <header class="ed-topbar">',
    '    <button type="button" class="icon-btn ed-close-btn" id="edClose" aria-label="关闭编辑器" title="关闭">',
    '      <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><use href="#i-x"></use></svg>',
    '    </button>',
    '    <div class="ed-heading">',
    '      <div class="ed-eyebrow" id="edEyebrow">新文档</div>',
    '      <div class="ed-title-row"><span class="ed-title" id="edTitle">未命名文档</span><span class="ed-dirty-dot" id="edDirtyDot" title="有未保存的更改" hidden></span></div>',
    '    </div>',
    '    <div class="ed-top-actions">',
    '      <div class="ed-mode" role="group" aria-label="编辑模式">',
    '        <button class="ed-mode-btn" type="button" data-ed-mode="wysiwyg" aria-pressed="true" title="所见即所得"><span class="ed-mode-full">所见即所得</span><span class="ed-mode-short">排版</span></button>',
    '        <button class="ed-mode-btn" type="button" data-ed-mode="source" aria-pressed="false" title="Markdown 源码"><span class="ed-mode-full">Markdown 源码</span><span class="ed-mode-short">源码</span></button>',
    '      </div>',
    '      <button type="button" class="icon-btn" id="edMoreBtn" aria-label="更多保存选项" aria-haspopup="menu" aria-expanded="false" title="更多保存选项">',
    '        <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><use href="#i-more"></use></svg>',
    '      </button>',
    '      <button type="button" class="ed-save-btn" id="edSaveBtn">保存</button>',
    '    </div>',
    '    <div class="ed-menu" id="edMenu" role="menu" hidden>',
    '      <button type="button" role="menuitem" data-ed-menu="saveAs">另存为 Markdown 文件…</button>',
    '      <button type="button" role="menuitem" data-ed-menu="folder">保存到已打开文件夹…</button>',
    '      <button type="button" role="menuitem" data-ed-menu="close">退出编辑</button>',
    '    </div>',
    '  </header>',
    '  <div class="ed-notice" id="edNotice" role="status" hidden></div>',
    '  <div class="ed-formatbar" id="edFormatbar" role="toolbar" aria-label="格式工具栏">',
    '    <select class="ed-block-select" id="edBlockSelect" aria-label="段落样式" title="段落样式">',
    '      <option value="p">正文</option><option value="h1">标题 1</option><option value="h2">标题 2</option><option value="h3">标题 3</option><option value="blockquote">引用</option><option value="pre">代码块</option>',
    '    </select>',
    '    <span class="ed-tool-sep" aria-hidden="true"></span>',
    '    <button type="button" class="ed-tool" data-ed-cmd="bold" aria-label="粗体" title="粗体 (Ctrl+B)"><span class="ed-tool-glyph">B</span></button>',
    '    <button type="button" class="ed-tool" data-ed-cmd="italic" aria-label="斜体" title="斜体 (Ctrl+I)"><span class="ed-tool-glyph glyph-i">I</span></button>',
    '    <button type="button" class="ed-tool" data-ed-cmd="strike" aria-label="删除线" title="删除线"><span class="ed-tool-glyph glyph-s">S</span></button>',
    '    <button type="button" class="ed-tool" data-ed-cmd="inlineCode" aria-label="行内代码" title="行内代码"><span class="ed-tool-glyph glyph-code">&lt;/&gt;</span></button>',
    '    <button type="button" class="ed-tool" data-ed-cmd="link" aria-label="链接" title="插入或编辑链接"><span class="ed-tool-glyph glyph-link">链</span></button>',
    '    <span class="ed-tool-sep" aria-hidden="true"></span>',
    '    <button type="button" class="ed-tool" data-ed-cmd="unorderedList" aria-label="无序列表" title="无序列表"><span class="ed-tool-glyph glyph-list">•≡</span></button>',
    '    <button type="button" class="ed-tool" data-ed-cmd="orderedList" aria-label="有序列表" title="有序列表"><span class="ed-tool-glyph glyph-list">1.</span></button>',
    '    <button type="button" class="ed-tool" data-ed-cmd="taskList" aria-label="任务清单" title="任务清单"><span class="ed-tool-glyph glyph-symbol">☑</span></button>',
    '    <button type="button" class="ed-tool" data-ed-cmd="table" aria-label="插入表格" title="插入表格"><span class="ed-tool-glyph glyph-symbol">田</span></button>',
    '    <button type="button" class="ed-tool" data-ed-cmd="hr" aria-label="分隔线" title="分隔线"><span class="ed-tool-glyph glyph-symbol">—</span></button>',
    '    <span class="ed-tool-sep" aria-hidden="true"></span>',
    '    <button type="button" class="ed-tool" data-ed-cmd="undo" aria-label="撤销" title="撤销"><span class="ed-tool-glyph glyph-symbol">↶</span></button>',
    '    <button type="button" class="ed-tool" data-ed-cmd="redo" aria-label="重做" title="重做"><span class="ed-tool-glyph glyph-symbol">↷</span></button>',
    '  </div>',
    '  <div class="ed-surface">',
    '    <div class="ed-wysiwyg" id="edWysiwyg" contenteditable="true" spellcheck="false" role="textbox" aria-multiline="true" aria-label="所见即所得编辑区" data-placeholder="开始书写你的 Markdown…"></div>',
    '    <textarea class="ed-source" id="edSource" hidden spellcheck="false" autocapitalize="off" autocomplete="off" aria-label="Markdown 源码" placeholder="# 开始书写你的 Markdown…"></textarea>',
    '  </div>',
    '  <footer class="ed-statusbar"><span class="ed-status-text" id="edStatusText">所见即所得</span><span class="ed-word-count" id="edWordCount"></span></footer>',
    '  <div class="ed-dialog-layer" id="edDialogLayer" hidden></div>',
    '</div>'
  ].join('\n');

  let els = {};
  let md = null;
  let editorOpen = false;
  let doc = null;
  let dirty = false;
  let saving = false;
  let pendingKind = '';
  let mode = 'wysiwyg';
  let frontMatter = '';
  let lastRange = null;
  let suppressDirty = false;
  let dialogState = null;
  let draftCount = 0;
  let richScrollTop = 0;
  let initialized = false;
  let composing = false;
  let lastSelectionCheck = 0;

  const BLOCK_TAGS = {
    P: 1, DIV: 1, H1: 1, H2: 1, H3: 1, H4: 1, H5: 1, H6: 1, UL: 1, OL: 1,
    BLOCKQUOTE: 1, PRE: 1, TABLE: 1, SECTION: 1, ARTICLE: 1, FIGURE: 1, FIGCAPTION: 1,
    MAIN: 1, HEADER: 1, FOOTER: 1, ASIDE: 1, NAV: 1, ADDRESS: 1, HR: 1, DL: 1, DT: 1, DD: 1
  };

  function $(id) { return document.getElementById(id); }

  function T(source, vars) {
    if (window.QI18n && typeof window.QI18n.t === 'function') return window.QI18n.t(source, vars);
    if (!vars) return source;
    return String(source).replace(/\{([A-Za-z0-9_]+)\}/g, function (all, name) {
      return Object.prototype.hasOwnProperty.call(vars, name) ? String(vars[name]) : all;
    });
  }

  function localeTag() {
    if (window.QI18n && typeof window.QI18n.getLanguage === 'function' && window.QI18n.getLanguage() === 'en') return 'en-US';
    return 'zh-CN';
  }

  function syncPlaceholder() {
    if (els.edWysiwyg) els.edWysiwyg.setAttribute('data-placeholder', T('开始书写你的 Markdown…'));
  }

  function ui() { return window.__quilldove || {}; }

  function notify(message) {
    try { if (ui().toast) ui().toast(message); } catch (e) {}
  }

  function escapeHtml(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function escapeAttr(value) { return escapeHtml(value); }

  function normalizeText(value) {
    return String(value == null ? '' : value).replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  }

  function stripZero(value) {
    return String(value == null ? '' : value).replace(/\u200B/g, '').replace(/\u00A0/g, ' ');
  }

  function safeDecode(value) {
    try { return decodeURIComponent(value); } catch (e) { return value; }
  }

  function encodeSource(raw) { return encodeURIComponent(String(raw == null ? '' : raw)); }

  function decodeSource(encoded) {
    if (!encoded) return '';
    try { return decodeURIComponent(encoded); } catch (e) { return ''; }
  }

  function splitFrontMatter(text) {
    const normalized = normalizeText(text);
    const match = normalized.match(/^---[ \t]*\n([\s\S]*?)\n(?:---|\.\.\.)[ \t]*(?:\n|$)/);
    if (match) {
      const firstLines = match[1].split('\n').slice(0, 5);
      if (firstLines.some(function (line) { return /^[A-Za-z0-9_.-]+\s*:/.test(line); })) {
        return { frontMatter: match[0], body: normalized.slice(match[0].length) };
      }
    }
    return { frontMatter: '', body: normalized };
  }

  function joinDocument(markdown) {
    const body = normalizeText(markdown).replace(/^\n+/, '').replace(/\n+$/, '');
    if (!frontMatter) return body;
    return frontMatter.replace(/\n*$/, '\n') + '\n' + body;
  }

  // ---------------------------------------------------------------------------
  // Markdown engine for the rich editor
  // ---------------------------------------------------------------------------

  function initMarkdownEngine() {
    if (!window.markdownit) return;
    md = window.markdownit({ html: true, linkify: true, breaks: false, typographer: false });
    if (typeof window.markdownitFootnote === 'function') md.use(window.markdownitFootnote);
    if (typeof window.markdownitTaskLists === 'function') md.use(window.markdownitTaskLists, { enabled: true, label: false, labelAfter: false });
    if (typeof window.markdownitEmojiFull === 'function') md.use(window.markdownitEmojiFull);
    if (typeof window.markdownitKatex === 'function') {
      md.use(window.markdownitKatex, { blockClass: 'math-block', throwOnError: false, strict: 'ignore', errorColor: '#c84b31' });
    }

    md.renderer.rules.fence = function (tokens, idx) {
      const token = tokens[idx];
      const info = String(token.info || '').trim();
      const first = info.split(/\s+/)[0] || '';
      const rest = info.slice(first.length).trim();
      const raw = String(token.content || '').replace(/\n$/, '');
      if (first.toLowerCase() === 'mermaid') return renderMermaidCard(raw) + '\n';
      const label = first || 'TEXT';
      return '<pre class="ed-code" contenteditable="true" spellcheck="false" data-rich-type="code" data-lang="' +
        escapeAttr(first) + '" data-lang-rest="' + escapeAttr(rest) + '" data-lang-label="' + escapeAttr(label) + '">\n' +
        escapeHtml(raw) + '</pre>\n';
    };

    md.renderer.rules.code_block = function (tokens, idx) {
      const raw = String(tokens[idx].content || '').replace(/\n$/, '');
      return '<pre class="ed-code" contenteditable="true" spellcheck="false" data-rich-type="code" data-lang="" data-lang-rest="" data-lang-label="TEXT">\n' +
        escapeHtml(raw) + '</pre>\n';
    };

    md.renderer.rules.html_block = function (tokens, idx) {
      const safe = sanitizeRawHtmlSource(String(tokens[idx].content || ''));
      return safe ? renderHtmlAtom(safe, true) + '\n' : '';
    };

    md.renderer.rules.html_inline = function (tokens, idx) {
      const raw = String(tokens[idx].content || '');
      // markdown-it-task-lists injects an <input> HTML token for every [ ] / [x].
      // Keep it editable as a real toggle instead of an opaque "HTML" atom.
      if (/^<input\b/i.test(raw) && /task-list-item-checkbox/i.test(raw)) {
        const checked = /\bchecked(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?/i.test(raw);
        return '<span class="ed-task-check" role="checkbox" aria-checked="' + (checked ? 'true' : 'false') +
          '" data-rich-type="task-box" data-checked="' + (checked ? 'true' : 'false') +
          '" contenteditable="false">\u2713</span>';
      }
      const safe = sanitizeRawHtmlSource(raw);
      return safe ? renderHtmlAtom(safe, false) : '';
    };
  }

  function texFromKatex(node) {
    if (!node || !node.querySelector) return '';
    const ann = node.querySelector('annotation[encoding="application/x-tex"]');
    if (ann && ann.textContent && ann.textContent.trim()) return ann.textContent.trim();
    const math = node.querySelector('.katex-mathml math');
    if (math) {
      const clone = math.cloneNode(true);
      Array.prototype.forEach.call(clone.querySelectorAll('*'), function (child) { child.remove(); });
      const trailing = (clone.textContent || '').trim();
      if (trailing) return trailing;
    }
    return (node.getAttribute('data-tex') || '').trim();
  }

  function toggleTaskBox(box) {
    const next = box.getAttribute('data-checked') !== 'true';
    box.setAttribute('data-checked', next ? 'true' : 'false');
    box.setAttribute('aria-checked', next ? 'true' : 'false');
    markDirty();
    updateCounts();
  }

  function renderMermaidCard(raw) {
    return '<div class="ed-card" contenteditable="false" data-rich-type="mermaid" data-rich-source="' +
      encodeSource(raw) + '"><div class="ed-card-head"><span class="ed-card-kicker">MERMAID</span>' +
      '<button type="button" class="ed-card-action" data-ed-action="edit-source">' + escapeHtml(T('编辑源码')) + '</button></div>' +
      '<pre class="ed-card-code">' + escapeHtml(raw) + '</pre></div>';
  }

  function renderHtmlAtom(raw, block) {
    if (block) {
      return '<div class="ed-atom ed-atom-blocked" contenteditable="false" data-rich-type="html" data-rich-source="' +
        encodeSource(raw) + '">' + escapeHtml(T('原始 HTML 片段（可在源码模式编辑）')) + '</div>';
    }
    return '<span class="ed-atom ed-atom-inline ed-atom-blocked" contenteditable="false" data-rich-type="html" data-rich-source="' +
      encodeSource(raw) + '">HTML</span>';
  }

  function sanitizeRawHtmlSource(raw) {
    if (!raw) return '';
    const template = document.createElement('template');
    template.innerHTML = raw;
    const blocked = 'script,style,iframe,frame,frameset,object,embed,applet,form,textarea,select,option,optgroup,button,link,meta,base,template,dialog,video,audio,source,track,canvas,svg,foreignObject,marquee,portal';
    template.content.querySelectorAll(blocked).forEach(function (node) { node.remove(); });
    template.content.querySelectorAll('*').forEach(function (node) {
      Array.prototype.slice.call(node.attributes || []).forEach(function (attr) {
        const name = String(attr.name || '').toLowerCase();
        const value = String(attr.value || '').trim();
        if (/^on/.test(name) || name === 'srcdoc' || name === 'formaction' || name === 'action' ||
            ((name === 'href' || name === 'src' || name === 'xlink:href') && /^(javascript|vbscript|data):/i.test(value))) {
          node.removeAttribute(attr.name);
        }
      });
    });
    return template.innerHTML.trim();
  }

  function sanitizeEditableHtml(html) {
    if (window.DOMPurify && typeof window.DOMPurify.sanitize === 'function') {
      return window.DOMPurify.sanitize(html, {
        USE_PROFILES: { html: true, mathMl: true },
        FORBID_TAGS: ['style', 'script', 'iframe', 'frame', 'frameset', 'object', 'embed', 'applet', 'form', 'textarea',
          'select', 'option', 'optgroup', 'button', 'link', 'meta', 'base', 'template', 'dialog', 'video', 'audio',
          'source', 'track', 'canvas', 'svg', 'foreignObject', 'marquee', 'portal'],
        FORBID_ATTR: ['srcdoc', 'formaction', 'action', 'background', 'srcset', 'sizes'],
        ALLOW_DATA_ATTR: true,
        ALLOW_UNKNOWN_PROTOCOLS: false
      });
    }
    return html;
  }

  function resolveEditorImage(source) {
    const raw = String(source || '').trim();
    if (!doc || !raw) return null;
    if (/^data:image\//i.test(raw)) return { dataUrl: raw, raw: raw };
    if (/^https?:|^\/\//i.test(raw)) return null;
    const desktopStandalone = NATIVE && document.documentElement.getAttribute('data-desktop') === 'true';
    if ((!doc.folderId && !desktopStandalone) || !NATIVE) return null;
    let clean = raw.split(/[?#]/)[0];
    clean = safeDecode(clean).replace(/\\/g, '/');
    let relative = clean;
    try {
      if (ui().resolveRelativePath && ui().dirnameOf) {
        relative = ui().resolveRelativePath(ui().dirnameOf(doc.relativePath || ''), clean);
      }
    } catch (e) {}
    let dataUrl = '';
    try { dataUrl = window.Android.loadImageData(doc.folderId || '', relative) || ''; } catch (e) { dataUrl = ''; }
    if (!dataUrl || !/^data:image\//i.test(dataUrl)) return null;
    return { dataUrl: dataUrl, raw: raw };
  }

  function enhanceEditable(container) {
    container.querySelectorAll('[style]').forEach(function (node) {
      if (node.closest('.katex, .katex-display')) {
        if (/url\s*\(|@import|expression\s*\(|behavior\s*:/i.test(node.getAttribute('style') || '')) node.removeAttribute('style');
        return;
      }
      if (node.tagName === 'TH' || node.tagName === 'TD') {
        const align = (node.style.textAlign || '').toLowerCase();
        if (align === 'left' || align === 'center' || align === 'right') node.setAttribute('data-ed-align', align);
      }
      node.removeAttribute('style');
    });

    container.querySelectorAll('.katex').forEach(function (node) {
      const tex = texFromKatex(node);
      node.setAttribute('data-tex', tex);
      node.setAttribute('data-rich-type', 'math');
      node.setAttribute('contenteditable', 'false');
    });
    container.querySelectorAll('.katex-display, .math-block').forEach(function (node) {
      const inner = node.querySelector('.katex');
      if (!inner) return;
      node.setAttribute('data-tex', inner.getAttribute('data-tex') || texFromKatex(inner));
      node.setAttribute('data-rich-type', 'math-block');
      node.setAttribute('contenteditable', 'false');
    });
    container.querySelectorAll('.ed-task-check').forEach(function (box) {
      box.setAttribute('contenteditable', 'false');
      box.setAttribute('role', 'checkbox');
      box.setAttribute('aria-checked', box.getAttribute('data-checked') === 'true' ? 'true' : 'false');
      box.textContent = '\u2713';
    });

    container.querySelectorAll('.ed-atom, .ed-card').forEach(function (node) {
      node.setAttribute('contenteditable', 'false');
    });
    container.querySelectorAll('input').forEach(function (input) {
      if (input.type !== 'checkbox' || !input.closest('li.task-list-item')) {
        input.remove();
        return;
      }
      input.removeAttribute('disabled');
      input.setAttribute('contenteditable', 'false');
      input.setAttribute('tabindex', '-1');
    });
    container.querySelectorAll('pre.ed-code').forEach(function (pre) {
      pre.setAttribute('contenteditable', 'true');
      pre.setAttribute('spellcheck', 'false');
    });

    container.querySelectorAll('img').forEach(function (img) {
      const raw = img.getAttribute('src') || '';
      img.setAttribute('data-ed-src', raw);
      img.removeAttribute('srcset');
      img.removeAttribute('sizes');
      const resolved = resolveEditorImage(raw);
      if (resolved) {
        img.setAttribute('src', resolved.dataUrl);
        img.classList.remove('ed-img-missing');
        img.removeAttribute('title');
      } else {
        img.removeAttribute('src');
        img.classList.add('ed-img-missing');
        img.setAttribute('title', T('无法显示图片：{name}', { name: raw }));
      }
    });

    container.querySelectorAll('a').forEach(function (a) {
      a.setAttribute('rel', 'noopener noreferrer');
    });
  }

  function renderEditableFromMarkdown(markdownText) {
    const parts = splitFrontMatter(markdownText);
    frontMatter = parts.frontMatter;
    suppressDirty = true;
    try {
      const html = md ? md.render(parts.body) : '<p>' + escapeHtml(parts.body) + '</p>';
      // Parse and resolve images in an inert <template>. Assigning sanitized markup
      // directly to a live DOM would let the WebView request remote/relative image
      // URLs before enhanceEditable has a chance to replace them with local data.
      const template = document.createElement('template');
      template.innerHTML = sanitizeEditableHtml(html);
      enhanceEditable(template.content);
      els.edWysiwyg.replaceChildren(template.content);
    } catch (err) {
      els.edWysiwyg.innerHTML = '<p>' + escapeHtml(parts.body) + '</p>';
    } finally {
      suppressDirty = false;
    }
  }

  // ---------------------------------------------------------------------------
  // Markdown serialization (rich DOM -> Markdown)
  // ---------------------------------------------------------------------------

  function escapeInlineText(text, inTable) {
    let out = stripZero(text);
    out = out.replace(/\\/g, '\\\\');
    out = out.replace(/([`*_\[\]<>])/g, '\\$1');
    out = out.replace(/~/g, '\\~');
    out = out.replace(/&(?=#?\w+;)/g, '\\&');
    if (inTable) out = out.replace(/\|/g, '\\|');
    return out;
  }

  function stabilizeParagraph(text) {
    return String(text || '').split('\n').map(function (line) {
      let out = line;
      if (/^\s{0,3}[-+](?=\s)/.test(out)) out = out.replace(/^(\s*)([-+])/, '$1\\$2');
      out = out.replace(/^(\s*)(\d+)([.)])(?=\s)/, '$1$2\\$3');
      out = out.replace(/^(\s*)(#{1,6})(?=\s|$)/, '$1\\$2');
      out = out.replace(/^(\s*)(=+|-+)\s*$/, '$1\\$2');
      return out;
    }).join('\n');
  }

  function wrapInline(open, close, inner) {
    if (!inner) return '';
    const match = inner.match(/^(\s*)([\s\S]*?)(\s*)$/);
    if (!match || !match[2]) return inner;
    return match[1] + open + match[2] + close + match[3];
  }

  function codeSpan(text) {
    const raw = stripZero(text);
    if (raw === '') return '``';
    let longest = 0;
    (raw.match(/`+/g) || []).forEach(function (run) { longest = Math.max(longest, run.length); });
    const fence = '`'.repeat(longest + 1);
    const needsPad = /^`|`$/.test(raw) || (/^ /.test(raw) && / $/.test(raw));
    const pad = needsPad ? ' ' : '';
    return fence + pad + raw + pad + fence;
  }

  function formatDestination(href) {
    const dest = String(href || '').trim();
    if (!dest) return '';
    if (/\s|[()<>]/.test(dest)) return '<' + dest.replace(/</g, '%3C').replace(/>/g, '%3E').replace(/\n/g, '%0A') + '>';
    return dest;
  }

  function imageMarkdown(img) {
    const alt = String(img.getAttribute('alt') || '').replace(/([\[\]\\])/g, '\\$1');
    const src = img.getAttribute('data-ed-src') || img.getAttribute('src') || '';
    return '![' + alt + '](' + formatDestination(src) + ')';
  }

  function mathSource(node) {
    if (!node) return '';
    if (node.getAttribute && node.getAttribute('data-tex')) return node.getAttribute('data-tex');
    const inner = node.querySelector ? node.querySelector('.katex') : null;
    if (inner && inner.getAttribute('data-tex')) return inner.getAttribute('data-tex');
    const tex = texFromKatex(node.classList && node.classList.contains('katex') ? node : (inner || node));
    if (tex) return tex;
    const ann = node.querySelector ? node.querySelector('annotation[encoding="application/x-tex"]') : null;
    return ann ? ann.textContent : '';
  }

  function footnoteLabel(node) {
    if (!node) return '';
    const a = node.tagName === 'A' ? node : node.querySelector('a');
    if (a) {
      const href = a.getAttribute('href') || '';
      if (href.indexOf('#fn') === 0) return safeDecode(href.slice(3));
      if (href.indexOf('#footnote') === 0) return safeDecode(href.slice(9));
      const id = a.getAttribute('id') || '';
      if (id.indexOf('fnref') === 0) return safeDecode(id.slice(5));
      const text = (a.textContent || '').replace(/[\[\]\s]/g, '');
      if (text) return text;
    }
    return (node.getAttribute && node.getAttribute('data-footnote')) || '';
  }

  function nodeChildrenToFragment(nodes) {
    const holder = document.createElement('span');
    nodes.forEach(function (node) { holder.appendChild(node.cloneNode(true)); });
    return holder;
  }

  function serializeInline(parent, ctx) {
    const options = ctx || {};
    const inTable = !!options.table;
    let out = '';
    if (parent.nodeType === 3) return escapeInlineText(parent.nodeValue || '', inTable);
    if (parent.nodeType !== 1 && parent.nodeType !== 11) return '';
    Array.prototype.forEach.call(parent.childNodes, function (node) {
      if (node.nodeType === 3) {
        out += escapeInlineText(node.nodeValue || '', inTable);
        return;
      }
      if (node.nodeType !== 1) return;
      const el = node;
      const tag = el.tagName;
      if (el.getAttribute('data-rich-type') === 'task-box') return;
      if (el.getAttribute('data-rich-type') === 'html') {
        out += decodeSource(el.getAttribute('data-rich-source') || '');
        return;
      }
      if (el.getAttribute('data-rich-type') === 'math-block' || el.classList.contains('katex-display') || el.classList.contains('math-block')) {
        const tex = mathSource(el).trim();
        if (!tex) return;
        if (inTable) out += '$' + tex.replace(/\n+/g, ' ') + '$';
        else out += '\n\n$$\n' + tex + '\n$$\n\n';
        return;
      }
      if (el.getAttribute('data-rich-type') === 'math' || el.classList.contains('katex')) {
        const tex = mathSource(el).trim();
        if (tex) out += '$' + tex + '$';
        return;
      }
      if (el.getAttribute('data-rich-type') === 'mermaid' || el.classList.contains('ed-card')) {
        const raw = decodeSource(el.getAttribute('data-rich-source') || '');
        out += '\n\n```mermaid\n' + raw + '\n```\n\n';
        return;
      }
      if (tag === 'INPUT') return;
      if (tag === 'BR') {
        out += inTable ? '<br>' : '  \n';
        return;
      }
      if (tag === 'IMG') {
        out += imageMarkdown(el);
        return;
      }
      if (tag === 'A') {
        if ((el.getAttribute('href') || '').indexOf('#fn') === 0 && el.closest('sup.footnote-ref, .footnote-ref')) {
          out += '[^' + footnoteLabel(el) + ']';
          return;
        }
        const href = el.getAttribute('href') || '';
        const label = serializeInline(el, options).trim();
        if (!href) { out += label; return; }
        out += '[' + (label || escapeInlineText(href, inTable)) + '](' + formatDestination(href) + ')';
        return;
      }
      if (tag === 'SUP' && el.classList.contains('footnote-ref')) {
        out += '[^' + footnoteLabel(el) + ']';
        return;
      }
      if (tag === 'STRONG' || tag === 'B') {
        out += wrapInline('**', '**', serializeInline(el, options));
        return;
      }
      if (tag === 'EM' || tag === 'I') {
        out += wrapInline('*', '*', serializeInline(el, options));
        return;
      }
      if (tag === 'DEL' || tag === 'S' || tag === 'STRIKE') {
        out += wrapInline('~~', '~~', serializeInline(el, options));
        return;
      }
      if (tag === 'CODE') {
        out += codeSpan(el.textContent || '');
        return;
      }
      if (BLOCK_TAGS[tag] || el.classList.contains('footnote-ref')) {
        const block = serializeBlockElement(el);
        if (block) out += '\n\n' + block + '\n\n';
        return;
      }
      out += serializeInline(el, options);
    });
    return out;
  }

  function textWithBreaks(node) {
    let out = '';
    Array.prototype.forEach.call(node.childNodes || [], function (child) {
      if (child.nodeType === 3) {
        out += child.nodeValue || '';
      } else if (child.nodeType === 1) {
        if (child.tagName === 'BR') out += '\n';
        else if (child.tagName === 'DIV' || child.tagName === 'P') {
          if (out && !/\n$/.test(out)) out += '\n';
          out += textWithBreaks(child);
          if (!/\n$/.test(out)) out += '\n';
        } else out += textWithBreaks(child);
      }
    });
    return out.replace(/\u200B/g, '').replace(/\u00A0/g, ' ');
  }

  function serializeCodeBlock(pre) {
    const first = pre.getAttribute('data-lang') || '';
    const rest = pre.getAttribute('data-lang-rest') || '';
    const raw = textWithBreaks(pre).replace(/\n$/, '');
    let longest = 0;
    (raw.match(/`+/g) || []).forEach(function (run) { longest = Math.max(longest, run.length); });
    const fence = '`'.repeat(Math.max(3, longest + 1));
    const info = first + (rest ? ' ' + rest : '');
    if (!raw) return fence + info + '\n' + fence;
    return fence + info + '\n' + raw + '\n' + fence;
  }

  function findTaskCheckbox(li) {
    const boxes = li.querySelectorAll('input[type="checkbox"], .ed-task-check[data-rich-type="task-box"]');
    for (let i = 0; i < boxes.length; i++) {
      if (boxes[i].closest('li') === li) return boxes[i];
    }
    return null;
  }

  function taskBoxChecked(box) {
    if (!box) return false;
    if (box.getAttribute('data-rich-type') === 'task-box') return box.getAttribute('data-checked') === 'true';
    return !!box.checked;
  }

  function serializeList(list, indent) {
    const ordered = list.tagName === 'OL';
    const start = parseInt(list.getAttribute('start'), 10) || 1;
    const lines = [];
    let index = 0;
    Array.prototype.forEach.call(list.children, function (li) {
      if (li.tagName !== 'LI') return;
      const marker = ordered ? (start + index) + '. ' : '- ';
      index += 1;
      const checkbox = findTaskCheckbox(li);
      const checkboxPrefix = checkbox ? (taskBoxChecked(checkbox) ? '[x] ' : '[ ] ') : '';
      let inlineNodes = [];
      const extras = [];
      const nestedLines = [];

      function flushInline() {
        if (!inlineNodes.length) return;
        const holder = nodeChildrenToFragment(inlineNodes);
        inlineNodes = [];
        const text = serializeInline(holder, {}).replace(/^\s+|\s+$/g, '');
        if (text) extras.push(text);
      }

      Array.prototype.forEach.call(li.childNodes, function (node) {
        if (node.nodeType === 1) {
          if (node.tagName === 'UL' || node.tagName === 'OL') {
            flushInline();
            const childIndent = indent + ' '.repeat(marker.length);
            nestedLines.push.apply(nestedLines, serializeList(node, childIndent));
            return;
          }
          if (node.tagName === 'INPUT' || node.getAttribute('data-rich-type') === 'task-box') return;
          if (BLOCK_TAGS[node.tagName] || node.tagName === 'SECTION') {
            flushInline();
            const block = serializeBlockElement(node);
            if (block) extras.push(block.trim());
            return;
          }
        }
        inlineNodes.push(node);
      });
      flushInline();

      const continuation = indent + ' '.repeat(marker.length);
      let first = extras.length ? extras.shift() : '';
      if (first) first = first.replace(/\n/g, '\n' + continuation);
      let firstLine;
      if (first || checkboxPrefix) firstLine = indent + marker + checkboxPrefix + first;
      else firstLine = (indent + marker).replace(/\s+$/, '');
      lines.push(firstLine);
      extras.forEach(function (extra) {
        const value = extra.replace(/\n/g, '\n' + continuation);
        lines.push('');
        lines.push(continuation + value);
      });
      nestedLines.forEach(function (line) { lines.push(line); });
    });
    return lines;
  }

  function serializeTable(table) {
    const rows = Array.prototype.slice.call(table.rows || []);
    if (!rows.length) return '';
    const grid = rows.map(function (row) {
      return Array.prototype.map.call(row.cells, function (cell) {
        let text = serializeInline(cell, { table: true }).replace(/\n+/g, '<br>').trim();
        return text;
      });
    });
    let cols = 1;
    grid.forEach(function (row) { cols = Math.max(cols, row.length); });
    function padded(row) {
      const copy = row.slice();
      while (copy.length < cols) copy.push('');
      return copy;
    }
    const header = padded(grid[0]);
    const separator = Array.prototype.map.call(rows[0].cells, function (cell) {
      let align = (cell.getAttribute('data-ed-align') || cell.style.textAlign || '').toLowerCase();
      if (align === 'center') return ':---:';
      if (align === 'right') return '---:';
      if (align === 'left') return ':---';
      return '---';
    });
    while (separator.length < cols) separator.push('---');
    const out = ['| ' + header.join(' | ') + ' |', '| ' + separator.slice(0, cols).join(' | ') + ' |'];
    for (let i = 1; i < grid.length; i++) out.push('| ' + padded(grid[i]).join(' | ') + ' |');
    return out.join('\n');
  }

  function serializeFootnoteSection(section) {
    const items = section.querySelectorAll('ol > li');
    const out = [];
    Array.prototype.forEach.call(items, function (li, index) {
      const id = li.id || '';
      let label = id.replace(/^fn/, '') || String(index + 1);
      label = safeDecode(label);
      const clone = li.cloneNode(true);
      clone.querySelectorAll('a.footnote-backref, a[href^="#fnref"], a[href^="#footnote-ref"]').forEach(function (a) { a.remove(); });
      Array.prototype.forEach.call(clone.querySelectorAll('.footnote-backref'), function (n) { n.remove(); });
      const text = serializeBlocks(clone).trim();
      const lines = text.split('\n');
      const first = ('[^' + label + ']: ' + (lines[0] || '')).replace(/\s+$/, '');
      const rest = lines.slice(1).map(function (line) { return line ? '    ' + line : ''; }).join('\n');
      out.push(rest ? first + '\n' + rest : first);
    });
    return out.join('\n\n');
  }

  function serializeBlocks(root) {
    const blocks = [];
    let inlineBuffer = [];

    function flushInline() {
      if (!inlineBuffer.length) return;
      const holder = nodeChildrenToFragment(inlineBuffer);
      inlineBuffer = [];
      const text = serializeInline(holder, {}).replace(/^\s+|\s+$/g, '');
      if (text.trim()) blocks.push(stabilizeParagraph(text).trim());
    }

    Array.prototype.forEach.call(root.childNodes, function (node) {
      if (node.nodeType === 3) {
        if (!inlineBuffer.length && !String(node.nodeValue || '').trim()) return;
        inlineBuffer.push(node);
        return;
      }
      if (node.nodeType !== 1) return;
      if (isBlockNode(node)) {
        flushInline();
        const block = serializeBlockElement(node);
        if (block != null && block.trim() !== '') blocks.push(block.trim());
      } else {
        inlineBuffer.push(node);
      }
    });
    flushInline();
    return blocks.join('\n\n');
  }

  function isBlockNode(el) {
    if (!el || el.nodeType !== 1) return false;
    if (el.getAttribute('data-rich-type') === 'math-block' || el.getAttribute('data-rich-type') === 'mermaid') return true;
    if (el.classList.contains('katex-display') || el.classList.contains('math-block')) return true;
    if (el.classList.contains('ed-card')) return true;
    return !!BLOCK_TAGS[el.tagName];
  }

  function serializeBlockElement(el) {
    const tag = el.tagName;
    const rich = el.getAttribute('data-rich-type') || '';
    if (rich === 'html') return decodeSource(el.getAttribute('data-rich-source') || '');
    if (rich === 'mermaid' || el.classList.contains('ed-card')) {
      const raw = decodeSource(el.getAttribute('data-rich-source') || '');
      let longest = 0;
      (raw.match(/`+/g) || []).forEach(function (run) { longest = Math.max(longest, run.length); });
      const fence = '`'.repeat(Math.max(3, longest + 1));
      return fence + 'mermaid\n' + raw + '\n' + fence;
    }
    if (rich === 'math-block' || el.classList.contains('katex-display') || el.classList.contains('math-block')) {
      const tex = mathSource(el).trim();
      return tex ? '$$\n' + tex + '\n$$' : '';
    }
    if (rich === 'math' || el.classList.contains('katex')) {
      const tex = mathSource(el).trim();
      return tex ? '$' + tex + '$' : '';
    }
    if (/^H[1-6]$/.test(tag)) {
      const inner = serializeInline(el, {}).replace(/\s*\n\s*/g, ' ').trim();
      return '#'.repeat(Number(tag.slice(1))) + (inner ? ' ' + inner : '');
    }
    if (tag === 'P') {
      const inner = serializeInline(el, {}).replace(/^\s+|\s+$/g, '');
      return inner ? stabilizeParagraph(inner) : '';
    }
    if (tag === 'PRE') return serializeCodeBlock(el);
    if (tag === 'BLOCKQUOTE') {
      const inner = serializeBlocks(el);
      if (!inner) return '>';
      return inner.split('\n').map(function (line) {
        return line.trim() === '' ? '>' : '> ' + line;
      }).join('\n');
    }
    if (tag === 'UL' || tag === 'OL') return serializeList(el, '').join('\n');
    if (tag === 'TABLE') return serializeTable(el);
    if (tag === 'HR') return '---';
    if (tag === 'IMG') return imageMarkdown(el);
    if (el.classList.contains('footnotes') || (tag === 'SECTION' && el.querySelector('li[id^="fn"]'))) {
      return serializeFootnoteSection(el);
    }
    if (tag === 'DIV' || tag === 'SECTION' || tag === 'ARTICLE' || tag === 'FIGURE' || tag === 'FIGCAPTION' ||
        tag === 'ASIDE' || tag === 'HEADER' || tag === 'FOOTER' || tag === 'MAIN' || tag === 'ADDRESS' ||
        tag === 'DL' || tag === 'DT' || tag === 'DD' || tag === 'NAV') {
      const hasBlock = Array.prototype.some.call(el.children, function (child) { return isBlockNode(child); });
      if (hasBlock || tag === 'SECTION') return serializeBlocks(el);
      const inner = serializeInline(el, {}).replace(/^\s+|\s+$/g, '');
      return inner ? stabilizeParagraph(inner) : '';
    }
    const inner = serializeInline(el, {}).replace(/^\s+|\s+$/g, '');
    return inner ? stabilizeParagraph(inner) : '';
  }

  function serializeRichDocument() {
    return joinDocument(serializeBlocks(els.edWysiwyg));
  }

  // ---------------------------------------------------------------------------
  // Editor chrome and state
  // ---------------------------------------------------------------------------

  function canSaveInPlace() {
    return !!(NATIVE && doc && doc.writable === true && doc.key);
  }

  function displayName() {
    if (!doc) return T('未命名文档');
    return doc.title || (doc.name ? String(doc.name).replace(/\.(md|markdown|mdown|mkd)$/i, '') : T('未命名文档'));
  }

  function updateChrome() {
    if (!els.overlay) return;
    els.edTitle.textContent = displayName();
    if (doc) {
      if (doc.isNewDraft) els.edEyebrow.textContent = T('新文档');
      else if (doc.folderName) els.edEyebrow.textContent = T('编辑 · {name}', { name: doc.folderName });
      else els.edEyebrow.textContent = T('编辑 · 本地文档');
    }
    els.edDirtyDot.hidden = !dirty;
    const saveLabel = saving ? (pendingKind === 'saveAs' ? T('选择位置…') : T('保存中…')) : T('保存');
    els.edSaveBtn.textContent = saveLabel;
    els.edSaveBtn.disabled = saving || !editorOpen;
    els.edSaveBtn.title = canSaveInPlace() ? T('保存到当前文件 (Ctrl+S)') : T('保存为 Markdown 文件 (Ctrl+S)');

    els.edWysiwyg.setAttribute('contenteditable', saving ? 'false' : 'true');
    els.edSource.readOnly = saving;
    els.edClose.disabled = saving;
    els.edMoreBtn.disabled = saving;

    els.overlay.querySelectorAll('.ed-mode-btn').forEach(function (btn) {
      btn.disabled = saving;
      btn.setAttribute('aria-pressed', String(btn.getAttribute('data-ed-mode') === mode));
    });
    els.blockSelect.disabled = saving;
    els.formatbar.querySelectorAll('.ed-tool').forEach(function (btn) { btn.disabled = saving; });
    els.menu.querySelectorAll('button').forEach(function (btn) { btn.disabled = saving; });
    updateMenuState();
    document.body.classList.toggle('editor-active', editorOpen);
  }

  function updateMenuState() {
    if (!els.menu) return;
    const folders = (ui().state && Array.isArray(ui().state.folders)) ? ui().state.folders : [];
    const folderItem = els.menu.querySelector('[data-ed-menu="folder"]');
    if (folderItem) folderItem.disabled = saving || folders.length === 0;
    const closeItem = els.menu.querySelector('[data-ed-menu="close"]');
    if (closeItem) closeItem.disabled = saving;
    const saveAsItem = els.menu.querySelector('[data-ed-menu="saveAs"]');
    if (saveAsItem) saveAsItem.disabled = saving;
  }

  function updateCounts() {
    if (!editorOpen || !doc) return;
    let text = '';
    if (mode === 'source') {
      const value = normalizeText(els.edSource.value || '');
      text = value;
      const lines = value ? value.split('\n').length : 0;
      els.edWordCount.textContent = T('{chars} 字符 · {lines} 行', {
        chars: value.length.toLocaleString(localeTag()), lines: lines, nChars: value.length, nLines: lines
      });
    } else {
      text = (els.edWysiwyg.innerText || '').replace(/\s+$/g, '');
      const lines = text ? text.split(/\n+/).filter(function (line) { return line.trim(); }).length : 0;
      els.edWordCount.textContent = T('{chars} 字符 · {lines} 行', {
        chars: text.length.toLocaleString(localeTag()), lines: lines, nChars: text.length, nLines: lines
      });
    }
    els.edStatusText.textContent = mode === 'source' ? T('Markdown 源码') : T('所见即所得');
  }

  function refreshLocalizedChrome() {
    syncPlaceholder();
    if (!editorOpen) return;
    if (els.edWysiwyg) {
      els.edWysiwyg.querySelectorAll('.ed-card-action[data-ed-action="edit-source"]').forEach(function (node) {
        node.textContent = T('编辑源码');
      });
      els.edWysiwyg.querySelectorAll('img.ed-img-missing').forEach(function (img) {
        img.setAttribute('title', T('无法显示图片：{name}', { name: img.getAttribute('data-ed-src') || '' }));
      });
      els.edWysiwyg.querySelectorAll('div.ed-atom[data-rich-type="html"]').forEach(function (node) {
        node.textContent = T('原始 HTML 片段（可在源码模式编辑）');
      });
    }
    updateChrome();
    updateCounts();
    updateToolbarState();
  }

  function markDirty() {
    if (!editorOpen || saving || suppressDirty) return;
    if (!dirty) {
      dirty = true;
      els.edDirtyDot.hidden = false;
    }
  }

  function currentMarkdownForSave() {
    if (!doc) return '';
    if (!dirty && !doc.isNewDraft && typeof doc.markdown === 'string') return normalizeText(doc.markdown);
    if (mode === 'source') return normalizeText(els.edSource.value || '');
    return serializeRichDocument();
  }

  function showError(message) {
    if (!els.notice) { notify(message); return; }
    els.notice.innerHTML = '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><use href="#i-alert"></use></svg><span>' +
      escapeHtml(message) + '</span>';
    els.notice.hidden = false;
  }

  function clearError() {
    if (!els.notice) return;
    els.notice.hidden = true;
    els.notice.textContent = '';
  }

  function closeMenu() {
    if (!els.menu) return;
    els.menu.hidden = true;
    els.edMoreBtn.setAttribute('aria-expanded', 'false');
  }

  function toggleMenu() {
    if (saving) return;
    const open = els.menu.hidden;
    els.menu.hidden = !open;
    els.edMoreBtn.setAttribute('aria-expanded', String(open));
    updateMenuState();
  }

  // ---------------------------------------------------------------------------
  // Dialogs
  // ---------------------------------------------------------------------------

  function dialogElement(id) { return els.dialogLayer.querySelector('#' + id); }

  function showDialog(options) {
    const actions = Array.isArray(options.actions) ? options.actions : [];
    els.dialogLayer.innerHTML = '<div class="ed-dialog" role="document">' +
      '<h2>' + escapeHtml(options.title || '') + '</h2>' +
      '<p class="ed-dialog-lead">' + escapeHtml(options.lead || '') + '</p>' +
      '<div class="ed-dialog-body">' + (options.bodyHtml || '') + '</div>' +
      '<p class="ed-dialog-error" id="edDialogError" role="alert" hidden></p>' +
      '<div class="ed-dialog-actions">' + actions.map(function (action, i) {
        return '<button type="button" class="btn ' + escapeAttr(action.className || 'btn-secondary') + '" data-dialog-action="' + i + '"' +
          (action.id ? ' id="' + escapeAttr(action.id) + '"' : '') + '>' + escapeHtml(action.label) + '</button>';
      }).join('') + '</div>' +
      '</div>';
    els.dialogLayer.hidden = false;
    dialogState = options;
    actions.forEach(function (action, i) {
      const button = els.dialogLayer.querySelector('[data-dialog-action="' + i + '"]');
      if (!button) return;
      button.addEventListener('click', function (event) {
        event.preventDefault();
        if (typeof action.onClick === 'function') action.onClick(button);
        else closeDialog();
      });
    });
    const inputs = els.dialogLayer.querySelectorAll('input, select, textarea');
    inputs.forEach(function (input) {
      input.addEventListener('keydown', function (event) {
        if (event.key === 'Enter' && input.tagName !== 'TEXTAREA') {
          event.preventDefault();
          const primary = els.dialogLayer.querySelector('.ed-dialog-actions .btn-primary');
          if (primary) primary.click();
        }
      });
    });
    const primary = els.dialogLayer.querySelector('.ed-dialog-actions .btn-primary');
    const focusTarget = options.focusId ? dialogElement(options.focusId) : (primary || inputs[0]);
    if (focusTarget && typeof focusTarget.focus === 'function') {
      setTimeout(function () { try { focusTarget.focus(); if (focusTarget.select && focusTarget.tagName === 'INPUT') focusTarget.select(); } catch (e) {} }, 30);
    }
  }

  function closeDialog() {
    dialogState = null;
    if (!els.dialogLayer) return;
    els.dialogLayer.hidden = true;
    els.dialogLayer.innerHTML = '';
  }

  function setDialogError(message) {
    const box = dialogElement('edDialogError');
    if (!box) { notify(message); return; }
    box.textContent = message;
    box.hidden = !message;
  }

  function openDiscardDialog() {
    showDialog({
      kind: 'discard',
      title: T('放弃未保存的更改？'),
      lead: T('当前修改还没有保存，关闭编辑器后这些内容将会丢失。'),
      bodyHtml: '',
      actions: [
        { label: T('放弃更改'), className: 'btn-danger', onClick: function () {
          closeDialog(); dirty = false; closeEditorInternal();
        } },
        { label: T('继续编辑'), className: 'btn-primary', onClick: function () { closeDialog(); } }
      ]
    });
  }

  function friendlyNameSuggested() {
    if (!doc) return T('未命名.md');
    let name = String(doc.name || '').trim();
    if (!name) name = displayName() + '.md';
    if (!/\.(md|markdown|mdown|mkd)$/i.test(name)) name += '.md';
    return name;
  }

  function openFolderDialog() {
    const folders = (ui().state && Array.isArray(ui().state.folders)) ? ui().state.folders : [];
    closeMenu();
    if (!folders.length) {
      showDialog({
        kind: 'folder',
        title: T('保存到已打开文件夹'),
        lead: T('还没有打开可写的文件夹。请先退出编辑器，在首页选择“打开文件夹”，然后就可以把文档直接保存到其中。'),
        bodyHtml: '',
        actions: [{ label: T('知道了'), className: 'btn-primary', onClick: closeDialog }]
      });
      return;
    }
    const body = '<div class="ed-field"><label for="edFolderSelect">' + escapeHtml(T('保存到')) + '</label><select id="edFolderSelect" class="ed-select">' +
      folders.map(function (folder) {
        return '<option value="' + escapeAttr(folder.id) + '">' + escapeHtml(T('{name} · {count} 篇', {
          name: folder.name || T('未命名文件夹'), count: folder.count == null ? 0 : folder.count
        })) + '</option>';
      }).join('') + '</select></div>' +
      '<div class="ed-field"><label for="edFolderFileName">' + escapeHtml(T('文件名')) + '</label><input id="edFolderFileName" class="ed-input" type="text" autocomplete="off" spellcheck="false" value="' +
      escapeAttr(friendlyNameSuggested()) + '"></div>' +
      '<div class="ed-dialog-hint">' + escapeHtml(T('文件会写入该文件夹的根目录，不会覆盖已有文件。')) + '</div>' +
      '<div class="ed-dialog-error" id="edDialogError" role="alert" hidden></div>';
    showDialog({
      kind: 'folder',
      title: T('保存到已打开文件夹'),
      lead: T('文档将直接保存到已授权的文件夹，下次打开应用后仍可继续编辑。'),
      bodyHtml: body,
      focusId: 'edFolderFileName',
      actions: [
        { label: T('取消'), className: 'btn-secondary', onClick: closeDialog },
        { label: T('保存到此文件夹'), className: 'btn-primary', onClick: function () {
          const folderSelect = dialogElement('edFolderSelect');
          const nameInput = dialogElement('edFolderFileName');
          const folderId = folderSelect ? folderSelect.value : '';
          let name = nameInput ? nameInput.value.trim() : '';
          if (!folderId) { setDialogError(T('请选择一个文件夹。')); return; }
          if (!name) { setDialogError(T('请输入文件名。')); return; }
          if (/[\\/]/.test(name) || name.indexOf('..') !== -1 || /[\x00-\x1f]/.test(name)) {
            setDialogError(T('文件名不能包含路径分隔符或 ..。')); return;
          }
          if (name.length > 120) { setDialogError(T('文件名过长，请控制在 120 个字符以内。')); return; }
          if (!/\.(md|markdown|mdown|mkd)$/i.test(name)) name += '.md';
          const mdText = currentMarkdownForSave();
          closeDialog();
          beginSaveToFolder(folderId, name, mdText);
        } }
      ]
    });
  }

  function openLinkDialog() {
    if (mode !== 'wysiwyg' || saving) return;
    captureRange();
    let range = lastRange ? lastRange.cloneRange() : null;
    let anchor = null;
    if (range) {
      let node = range.startContainer;
      if (node && node.nodeType === 3) node = node.parentElement;
      if (node && node.closest) anchor = node.closest('a');
      if (anchor && !els.edWysiwyg.contains(anchor)) anchor = null;
    }
    const chosen = range ? range.toString().trim() : '';
    const existingUrl = anchor ? (anchor.getAttribute('href') || '') : '';
    const existingText = anchor ? (anchor.textContent || '') : chosen;
    const body = '<div class="ed-field"><label for="edLinkUrl">' + escapeHtml(T('链接地址')) + '</label><input id="edLinkUrl" class="ed-input" type="text" inputmode="url" autocomplete="off" spellcheck="false" placeholder="https://example.com" value="' +
      escapeAttr(existingUrl) + '"></div>' +
      '<div class="ed-field"><label for="edLinkText">' + escapeHtml(T('显示文字')) + '</label><input id="edLinkText" class="ed-input" type="text" autocomplete="off" value="' +
      escapeAttr(existingText) + '" placeholder="' + escapeAttr(T('留空则显示链接地址')) + '"></div>' +
      '<div class="ed-dialog-hint">' + escapeHtml(T('支持 http(s)、mailto 与相对路径，页面内锚点也可以使用。')) + '</div>' +
      '<div class="ed-dialog-error" id="edDialogError" role="alert" hidden></div>';
    showDialog({
      kind: 'link',
      title: anchor ? T('编辑链接') : T('插入链接'),
      lead: anchor ? T('修改链接地址或显示文字。') : T('在选区外插入一个新链接。'),
      bodyHtml: body,
      focusId: 'edLinkUrl',
      linkAnchor: anchor,
      linkRange: range,
      actions: [
        { label: T('取消'), className: 'btn-secondary', onClick: closeDialog },
        { label: T('确定'), className: 'btn-primary', onClick: confirmLinkDialog }
      ]
    });
  }

  function normalizeUrl(url) {
    let value = String(url || '').trim();
    if (!value) return { error: T('请输入链接地址。') };
    if (/[\x00-\x1f\u007f]/.test(value)) return { error: T('链接地址包含无法使用的控制字符。') };
    const compact = value.replace(/[\s\u00a0]+/g, '').toLowerCase();
    if (/^(javascript|data|vbscript|file):/.test(compact)) return { error: T('不支持此链接协议，请使用 http(s)、mailto 或相对地址。') };
    const schemeMatch = value.match(/^([a-zA-Z][a-zA-Z0-9+.-]*):/);
    if (schemeMatch) {
      const scheme = schemeMatch[1].toLowerCase();
      if (['http', 'https', 'mailto'].indexOf(scheme) === -1 && value.charAt(0) !== '#') {
        if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(value)) return { error: T('无法识别这个链接地址。') };
      }
      if (scheme === 'http' || scheme === 'https') {
        const host = value.slice(schemeMatch[0].length).replace(/^\/\//, '');
        if (!host || /^\//.test(host) || /[\s]/.test(value)) return { error: T('请输入有效的 http(s) 链接。') };
      }
    } else if (/\s/.test(value)) {
      return { error: T('链接地址不能包含空格，请使用 %20 代替。') };
    }
    return { value: value };
  }

  function confirmLinkDialog() {
    const urlInput = dialogElement('edLinkUrl');
    const textInput = dialogElement('edLinkText');
    if (!urlInput) return;
    const checked = normalizeUrl(urlInput.value);
    if (checked.error) { setDialogError(checked.error); urlInput.focus(); return; }
    const href = checked.value;
    const label = (textInput ? textInput.value.trim() : '') || href;
    const anchor = dialogState && dialogState.linkAnchor;
    const storedRange = dialogState && dialogState.linkRange;
    closeDialog();
    if (!editorOpen || mode !== 'wysiwyg') return;
    restoreSelection(true);
    let used = false;
    if (anchor && anchor.isConnected && els.edWysiwyg.contains(anchor)) {
      anchor.setAttribute('href', href);
      if (label !== (anchor.textContent || '')) anchor.textContent = label;
      used = true;
    } else {
      let range = storedRange;
      if (!range || !els.edWysiwyg.contains(range.commonAncestorContainer)) {
        const sel = window.getSelection();
        range = sel && sel.rangeCount ? sel.getRangeAt(0) : null;
      }
      if (range && els.edWysiwyg.contains(range.commonAncestorContainer)) {
        try {
          range.deleteContents();
          const link = document.createElement('a');
          link.setAttribute('href', href);
          link.textContent = label;
          range.insertNode(link);
          const after = document.createRange();
          after.setStartAfter(link);
          after.collapse(true);
          const sel = window.getSelection();
          sel.removeAllRanges();
          sel.addRange(after);
          lastRange = after.cloneRange();
          used = true;
        } catch (e) { used = false; }
      }
      if (!used) {
        const link = document.createElement('a');
        link.setAttribute('href', href);
        link.textContent = label;
        els.edWysiwyg.appendChild(link);
      }
    }
    markDirty();
    updateCounts();
    captureRange();
    updateToolbarState();
  }

  function openTableDialog() {
    if (mode !== 'wysiwyg' || saving) return;
    captureRange();
    const body = '<div class="ed-field"><label for="edTableRows">' + escapeHtml(T('行数（含表头）')) + '</label><input id="edTableRows" class="ed-input" type="number" min="2" max="8" step="1" value="3"></div>' +
      '<div class="ed-field"><label for="edTableCols">' + escapeHtml(T('列数')) + '</label><input id="edTableCols" class="ed-input" type="number" min="2" max="8" step="1" value="3"></div>' +
      '<div class="ed-dialog-hint">' + escapeHtml(T('插入后可以直接点击单元格编辑；按 Tab 跳到下一格。')) + '</div>' +
      '<div class="ed-dialog-error" id="edDialogError" role="alert" hidden></div>';
    showDialog({
      kind: 'table',
      title: T('插入表格'),
      lead: T('选择表格大小，最多 8 行 8 列。'),
      bodyHtml: body,
      focusId: 'edTableRows',
      actions: [
        { label: T('取消'), className: 'btn-secondary', onClick: closeDialog },
        { label: T('插入表格'), className: 'btn-primary', onClick: function () {
          const rowInput = dialogElement('edTableRows');
          const colInput = dialogElement('edTableCols');
          let rows = parseInt(rowInput ? rowInput.value : '3', 10);
          let cols = parseInt(colInput ? colInput.value : '3', 10);
          if (!Number.isFinite(rows) || rows < 2 || rows > 8) { setDialogError(T('行数请填 2 到 8 之间的整数。')); return; }
          if (!Number.isFinite(cols) || cols < 2 || cols > 8) { setDialogError(T('列数请填 2 到 8 之间的整数。')); return; }
          closeDialog();
          insertTable(rows, cols);
        } }
      ]
    });
  }

  function insertTable(rows, cols) {
    if (!editorOpen || mode !== 'wysiwyg') return;
    restoreSelection(true);
    let html = '<table data-ed-new="1"><thead><tr>';
    for (let c = 0; c < cols; c++) html += '<th>' + escapeHtml(T('标题')) + '</th>';
    html += '</tr></thead><tbody>';
    for (let r = 1; r < rows; r++) {
      html += '<tr>';
      for (let c = 0; c < cols; c++) html += '<td>' + escapeHtml(T('内容')) + '</td>';
      html += '</tr>';
    }
    html += '</tbody></table><p><br></p>';

    const sel = window.getSelection();
    let range = sel && sel.rangeCount ? sel.getRangeAt(0) : null;
    if (range) {
      let start = range.startContainer;
      if (start && start.nodeType === 3) start = start.parentElement;
      const insideTable = start && start.closest ? start.closest('table') : null;
      if (insideTable && els.edWysiwyg.contains(insideTable)) {
        const after = document.createRange();
        after.setStartAfter(insideTable);
        after.collapse(true);
        sel.removeAllRanges();
        sel.addRange(after);
      }
    }
    try { document.execCommand('insertHTML', false, html); } catch (e) {}
    let table = els.edWysiwyg.querySelector('table[data-ed-new]');
    if (!table) {
      els.edWysiwyg.insertAdjacentHTML('beforeend', html);
      table = els.edWysiwyg.querySelector('table[data-ed-new]');
    }
    if (!table) { notify(T('未能插入表格，请重试。')); return; }
    table.removeAttribute('data-ed-new');
    const firstCell = table.querySelector('th, td');
    if (firstCell) {
      const next = document.createRange();
      next.selectNodeContents(firstCell);
      const active = window.getSelection();
      active.removeAllRanges();
      active.addRange(next);
      els.edWysiwyg.focus({ preventScroll: true });
    }
    captureRange();
    markDirty();
    updateCounts();
    updateToolbarState();
  }

  // ---------------------------------------------------------------------------
  // Rich editing operations
  // ---------------------------------------------------------------------------

  function isSelectionInEditor() {
    const sel = window.getSelection();
    if (!sel || !sel.rangeCount || !els.edWysiwyg) return false;
    return els.edWysiwyg.contains(sel.getRangeAt(0).commonAncestorContainer);
  }

  function captureRange() {
    if (!editorOpen || mode !== 'wysiwyg') return;
    const sel = window.getSelection();
    if (!sel || !sel.rangeCount) return;
    const range = sel.getRangeAt(0);
    if (els.edWysiwyg.contains(range.commonAncestorContainer)) lastRange = range.cloneRange();
  }

  function restoreSelection(focus) {
    if (mode !== 'wysiwyg') return false;
    if (focus) {
      try { els.edWysiwyg.focus({ preventScroll: true }); } catch (e) { els.edWysiwyg.focus(); }
    }
    const sel = window.getSelection();
    if (!sel) return false;
    if (lastRange && els.edWysiwyg.contains(lastRange.commonAncestorContainer)) {
      sel.removeAllRanges();
      sel.addRange(lastRange);
      return true;
    }
    const range = document.createRange();
    range.selectNodeContents(els.edWysiwyg);
    range.collapse(false);
    sel.removeAllRanges();
    sel.addRange(range);
    lastRange = range.cloneRange();
    return true;
  }

  function normalizeEditableAfterCommand() {
    els.edWysiwyg.querySelectorAll('pre:not(.ed-code)').forEach(function (pre) {
      pre.classList.add('ed-code');
      pre.setAttribute('data-rich-type', 'code');
      if (!pre.hasAttribute('data-lang')) pre.setAttribute('data-lang', '');
      if (!pre.hasAttribute('data-lang-rest')) pre.setAttribute('data-lang-rest', '');
      if (!pre.hasAttribute('data-lang-label')) pre.setAttribute('data-lang-label', pre.getAttribute('data-lang') || 'TEXT');
      pre.setAttribute('contenteditable', 'true');
      pre.setAttribute('spellcheck', 'false');
    });
    els.edWysiwyg.querySelectorAll('div').forEach(function (div) {
      if (div.querySelector('ul, ol, table, pre, blockquote, h1, h2, h3, h4, h5, h6, div, p')) return;
      if (!div.textContent && !div.querySelector('img, br')) return;
    });
  }

  function afterRichChange() {
    normalizeEditableAfterCommand();
    captureRange();
    markDirty();
    updateCounts();
    updateToolbarState();
  }

  function runRichCommand(cmd) {
    if (!editorOpen || saving || mode !== 'wysiwyg') return;
    restoreSelection(true);
    try { document.execCommand(cmd, false, null); } catch (e) {}
    afterRichChange();
  }

  function setBlockStyle(value) {
    if (!editorOpen || saving || mode !== 'wysiwyg') return;
    restoreSelection(true);
    let tag = value;
    if (['p', 'h1', 'h2', 'h3', 'blockquote', 'pre'].indexOf(value) === -1) tag = 'p';
    try { document.execCommand('formatBlock', false, tag); } catch (e) {}
    afterRichChange();
    els.edWysiwyg.focus({ preventScroll: true });
  }

  function toggleInlineCode() {
    if (!editorOpen || saving || mode !== 'wysiwyg') return;
    restoreSelection(true);
    const sel = window.getSelection();
    if (!sel || !sel.rangeCount) return;
    const range = sel.getRangeAt(0);
    let node = range.startContainer;
    if (node && node.nodeType === 3) node = node.parentElement;
    let code = node && node.closest ? node.closest('code') : null;
    if (code && !els.edWysiwyg.contains(code)) code = null;
    if (code && !code.closest('pre')) {
      const parent = code.parentNode;
      const text = document.createTextNode(code.textContent || '');
      parent.replaceChild(text, code);
      const after = document.createRange();
      after.setStart(text, text.nodeValue.length);
      after.collapse(true);
      sel.removeAllRanges();
      sel.addRange(after);
      afterRichChange();
      return;
    }
    if (range.collapsed) {
      const el = document.createElement('code');
      el.appendChild(document.createTextNode('\u200B'));
      range.insertNode(el);
      const inside = document.createRange();
      inside.setStart(el.firstChild, 0);
      inside.setEnd(el.firstChild, 0);
      sel.removeAllRanges();
      sel.addRange(inside);
      lastRange = inside.cloneRange();
    } else {
      const text = range.toString();
      const el = document.createElement('code');
      el.textContent = text.replace(/[\r\n]+/g, ' ');
      range.deleteContents();
      range.insertNode(el);
      const after = document.createRange();
      after.setStartAfter(el);
      after.collapse(true);
      sel.removeAllRanges();
      sel.addRange(after);
    }
    markDirty();
    updateCounts();
    captureRange();
  }

  function insertTaskList() {
    if (!editorOpen || saving || mode !== 'wysiwyg') return;
    restoreSelection(true);
    const html = '<ul><li class="task-list-item"><input type="checkbox" class="task-list-item-checkbox" contenteditable="false" tabindex="-1">' + escapeHtml(T('待办事项')) + '</li></ul>';
    const sel = window.getSelection();
    if (sel && sel.rangeCount) {
      const range = sel.getRangeAt(0);
      const start = range.startContainer.nodeType === 3 ? range.startContainer.parentElement : range.startContainer;
      const block = start && start.closest ? start.closest('p, h1, h2, h3, h4, h5, h6, blockquote, li, pre') : null;
      if (block && els.edWysiwyg.contains(block) && block.textContent.trim() === '' && !block.querySelector('ul,ol,table,img')) {
        block.remove();
        range.selectNodeContents(els.edWysiwyg);
        range.collapse(false);
        sel.removeAllRanges();
        sel.addRange(range);
      }
    }
    try { document.execCommand('insertHTML', false, html); } catch (e) {}
    if (!els.edWysiwyg.querySelector('li.task-list-item')) {
      els.edWysiwyg.insertAdjacentHTML('beforeend', html);
    }
    normalizeEditableAfterCommand();
    markDirty();
    updateCounts();
    captureRange();
    updateToolbarState();
  }

  function openMoreCommand(cmd) {
    restoreSelection(true);
    try { document.execCommand(cmd, false, null); } catch (e) {}
    afterRichChange();
  }

  function moveCaretToEndOf(node) {
    const range = document.createRange();
    range.selectNodeContents(node);
    range.collapse(false);
    const sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
    lastRange = range.cloneRange();
  }

  function updateToolbarState() {
    if (!editorOpen || mode !== 'wysiwyg' || !els.blockSelect) return;
    let block = 'p';
    if (lastRange) {
      let node = lastRange.startContainer;
      if (node && node.nodeType === 3) node = node.parentElement;
      if (node && els.edWysiwyg.contains(node) && node.closest) {
        const host = node.closest('h1,h2,h3,h4,h5,h6,p,blockquote,pre,li,td,th');
        if (host && els.edWysiwyg.contains(host)) {
          if (host.tagName === 'PRE') block = 'pre';
          else if (host.tagName === 'BLOCKQUOTE') block = 'blockquote';
          else if (/^H[1-6]$/.test(host.tagName)) block = host.tagName.toLowerCase() === 'h1' || host.tagName.toLowerCase() === 'h2' || host.tagName.toLowerCase() === 'h3' ? host.tagName.toLowerCase() : 'p';
          else if (host.tagName === 'LI') {
            const parentList = host.parentElement;
            block = parentList && parentList.tagName === 'OL' ? 'p' : 'p';
          }
        }
      }
    }
    els.blockSelect.value = block;
    const states = {
      bold: 'bold', italic: 'italic', strike: 'strikeThrough',
      unorderedList: 'insertUnorderedList', orderedList: 'insertOrderedList'
    };
    Object.keys(states).forEach(function (cmd) {
      const btn = els.formatbar.querySelector('[data-ed-cmd="' + cmd + '"]');
      if (!btn) return;
      let active = false;
      try { active = document.queryCommandState(states[cmd]); } catch (e) {}
      btn.classList.toggle('is-active', !!active);
    });
  }

  // ---------------------------------------------------------------------------
  // Save / close lifecycle
  // ---------------------------------------------------------------------------

  function beginSaveInPlace() {
    const markdown = currentMarkdownForSave();
    saving = true;
    pendingKind = 'save';
    clearError();
    updateChrome();
    try { window.Android.saveDocument(markdown); }
    catch (err) {
      saving = false; pendingKind = '';
      updateChrome();
      showError(T('无法启动保存：{error}', { error: err && err.message ? err.message : T('未知错误') }));
    }
  }

  function requestSaveAs() {
    if (!editorOpen || saving) return;
    closeMenu();
    const markdown = currentMarkdownForSave();
    if (!NATIVE) {
      const blob = new Blob([markdown], { type: 'text/markdown;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = friendlyNameSuggested();
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 2000);
      notify(T('已生成 Markdown 文件。'));
      return;
    }
    saving = true;
    pendingKind = 'saveAs';
    clearError();
    updateChrome();
    try { window.Android.saveDocumentAs(markdown); }
    catch (err) {
      saving = false; pendingKind = '';
      updateChrome();
      showError(T('无法打开保存位置选择器：{error}', { error: err && err.message ? err.message : T('未知错误') }));
    }
  }

  function beginSaveToFolder(folderId, name, markdown) {
    saving = true;
    pendingKind = 'folder';
    clearError();
    updateChrome();
    try { window.Android.createInFolder(folderId, name, markdown); }
    catch (err) {
      saving = false; pendingKind = '';
      updateChrome();
      showError(T('无法保存到文件夹：{error}', { error: err && err.message ? err.message : T('未知错误') }));
    }
  }

  function requestSave() {
    if (!editorOpen || saving) return;
    closeMenu();
    clearError();
    if (canSaveInPlace()) beginSaveInPlace();
    else requestSaveAs();
  }

  function requestClose() {
    if (!editorOpen) return;
    if (saving) { notify(T('正在保存，请稍候…')); return; }
    closeMenu();
    if (dirty) openDiscardDialog();
    else closeEditorInternal();
  }

  function closeEditorInternal() {
    closeDialog();
    closeMenu();
    editorOpen = false;
    saving = false;
    pendingKind = '';
    dirty = false;
    mode = 'wysiwyg';
    frontMatter = '';
    lastRange = null;
    richScrollTop = 0;
    doc = null;
    if (els.overlay) els.overlay.hidden = true;
    if (els.edWysiwyg) els.edWysiwyg.replaceChildren();
    if (els.edSource) els.edSource.value = '';
    document.body.classList.remove('editor-active');
  }

  function openEditorWith(nextDoc) {
    closeDialog();
    closeMenu();
    clearError();
    doc = Object.assign({
      title: T('未命名文档'), name: T('未命名.md'), markdown: '', folderId: null, folderName: '', relativePath: null,
      pathLabel: T('草稿'), source: 'file', key: null, uriString: '', fragment: '', size: 0, modified: 0,
      writable: false, isNewDraft: false
    }, nextDoc || {});
    doc.markdown = normalizeText(doc.markdown || '');
    dirty = false;
    saving = false;
    pendingKind = '';
    mode = 'wysiwyg';
    richScrollTop = 0;
    lastRange = null;
    editorOpen = true;
    els.overlay.hidden = false;
    els.edSource.hidden = true;
    els.edSource.value = '';
    els.edWysiwyg.hidden = false;
    els.edFormatbar.hidden = false;
    syncPlaceholder();
    renderEditableFromMarkdown(doc.markdown);
    els.edWysiwyg.scrollTop = 0;
    updateChrome();
    updateCounts();
    updateToolbarState();
    if (doc.isNewDraft) {
      requestAnimationFrame(function () {
        if (!editorOpen || mode !== 'wysiwyg' || saving) return;
        try { els.edWysiwyg.focus({ preventScroll: true }); } catch (e) {}
        moveCaretToEndOf(els.edWysiwyg);
      });
    }
  }

  function prepareHost() {
    if (ui().prepareForEditor) {
      try { ui().prepareForEditor(); } catch (e) {}
    }
  }

  function openNew() {
    if (editorOpen) return;
    prepareHost();
    draftCount += 1;
    const suffix = draftCount > 1 ? ' ' + draftCount : '';
    const title = T('未命名文档') + suffix;
    openEditorWith({
      title: title, name: title + '.md', markdown: '', folderId: null, folderName: '', relativePath: null,
      pathLabel: T('草稿'), source: 'file', key: null, writable: false, isNewDraft: true, modified: Date.now()
    });
  }

  function openCurrent() {
    if (editorOpen) return;
    const current = ui().state && ui().state.currentDoc;
    if (!current) { notify(T('当前没有可编辑的文档。')); return; }
    prepareHost();
    const clone = Object.assign({}, current);
    clone.markdown = normalizeText(clone.markdown || '');
    clone.isNewDraft = false;
    openEditorWith(clone);
  }

  function switchMode(nextMode) {
    if (!editorOpen || saving || nextMode === mode) return;
    if (nextMode !== 'wysiwyg' && nextMode !== 'source') return;
    closeMenu();
    clearError();
    if (nextMode === 'source') {
      captureRange();
      richScrollTop = els.edWysiwyg.scrollTop;
      let markdown;
      if (!dirty && doc && !doc.isNewDraft && typeof doc.markdown === 'string') markdown = normalizeText(doc.markdown);
      else markdown = serializeRichDocument();
      els.edSource.value = markdown;
      mode = 'source';
      els.edWysiwyg.hidden = true;
      els.edSource.hidden = false;
      els.edFormatbar.hidden = true;
      els.edSource.scrollTop = 0;
      try { els.edSource.focus({ preventScroll: true }); } catch (e) {}
    } else {
      const markdown = els.edSource.value;
      renderEditableFromMarkdown(markdown);
      mode = 'wysiwyg';
      els.edSource.hidden = true;
      els.edWysiwyg.hidden = false;
      els.edFormatbar.hidden = false;
      els.edWysiwyg.scrollTop = richScrollTop || 0;
      try { els.edWysiwyg.focus({ preventScroll: true }); } catch (e) {}
      moveCaretToEndOf(els.edWysiwyg);
    }
    updateChrome();
    updateCounts();
    updateToolbarState();
  }

  function handleTab(event) {
    if (event.key !== 'Tab' || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
    if (event.target === els.edSource && editorOpen && !saving) {
      event.preventDefault();
      const start = els.edSource.selectionStart || 0;
      const end = els.edSource.selectionEnd || 0;
      els.edSource.setRangeText('  ', start, end, 'end');
      els.edSource.dispatchEvent(new Event('input', { bubbles: true }));
      return;
    }
    if (mode !== 'wysiwyg' || !els.edWysiwyg.contains(event.target)) return;
    const target = event.target.nodeType === 3 ? event.target.parentElement : event.target;
    const cell = target && target.closest ? target.closest('th, td') : null;
    if (cell && els.edWysiwyg.contains(cell)) {
      event.preventDefault();
      const cells = Array.prototype.slice.call(cell.closest('table').querySelectorAll('th, td'));
      const index = cells.indexOf(cell);
      const next = cells[index + 1];
      if (next) {
        const range = document.createRange();
        range.selectNodeContents(next);
        range.collapse(false);
        const sel = window.getSelection();
        sel.removeAllRanges();
        sel.addRange(range);
        lastRange = range.cloneRange();
        next.scrollIntoView({ block: 'nearest' });
      }
      return;
    }
    const pre = target && target.closest ? target.closest('pre.ed-code') : null;
    if (pre && els.edWysiwyg.contains(pre)) {
      event.preventDefault();
      try { document.execCommand('insertText', false, '  '); } catch (e) {}
      afterRichChange();
    }
  }

  function handleEditorKeydown(event) {
    if (!editorOpen) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      if (dialogState) closeDialog();
      else if (!els.menu.hidden) closeMenu();
      else requestClose();
      return;
    }
    if ((event.ctrlKey || event.metaKey) && !event.altKey && (event.key || '').toLowerCase() === 's') {
      event.preventDefault();
      event.stopPropagation();
      requestSave();
      return;
    }
    if (mode === 'wysiwyg' && (event.ctrlKey || event.metaKey) && !event.altKey && (event.key || '').toLowerCase() === 'k') {
      event.preventDefault();
      event.stopPropagation();
      openLinkDialog();
      return;
    }
    if (event.key === 'Tab') handleTab(event);
  }

  // ---------------------------------------------------------------------------
  // Native events and public lifecycle
  // ---------------------------------------------------------------------------

  function onNativeEvent(evt) {
    if (!evt || typeof evt !== 'object') return;
    if (evt.type === 'editDocument') {
      if (!evt.doc) return;
      if (!editorOpen) {
        if (ui().applySavedDocument) ui().applySavedDocument(evt.doc, evt.isNew !== false);
        return;
      }
      if (!saving) return;
      const newDoc = Object.assign({}, evt.doc, { isNewDraft: false });
      saving = false;
      pendingKind = '';
      dirty = false;
      closeEditorInternal();
      if (ui().applySavedDocument) ui().applySavedDocument(newDoc, true);
      notify(T('已保存为新文档。'));
      return;
    }
    if (evt.type === 'pickerCancelled') {
      if (!editorOpen) return;
      if (saving && (pendingKind === 'saveAs' || pendingKind === 'folder')) {
        saving = false; pendingKind = '';
        updateChrome();
        notify(T('已取消保存。'));
      }
      return;
    }
    if (evt.type === 'saveResult') {
      if (!editorOpen) {
        if (evt.ok && evt.doc && ui().applySavedDocument) ui().applySavedDocument(evt.doc, true);
        return;
      }
      if (!saving) return;
      if (evt.ok && evt.doc) {
        const oldKey = doc ? doc.key : null;
        const kind = pendingKind;
        const isNew = kind !== 'save' || !(oldKey && evt.doc.key === oldKey) || evt.isNew === true;
        const newDoc = Object.assign({}, evt.doc, { isNewDraft: false });
        saving = false;
        pendingKind = '';
        dirty = false;
        closeEditorInternal();
        if (ui().applySavedDocument) ui().applySavedDocument(newDoc, isNew);
        notify(isNew ? T('已保存为新文档。') : T('已保存。'));
        return;
      }
      const wasCancelled = !!evt.cancelled;
      const kindFailed = pendingKind;
      saving = false;
      pendingKind = '';
      updateChrome();
      if (wasCancelled) notify(T('已取消保存。'));
      else showError(T(kindFailed === 'folder' ? '保存到文件夹失败：{error}' : '保存失败：{error}', { error: evt.message || T('未知错误') }));
    }
  }

  function handleBack() {
    if (!editorOpen) return false;
    if (dialogState) { closeDialog(); return true; }
    if (!els.menu.hidden) { closeMenu(); return true; }
    requestClose();
    return true;
  }

  // ---------------------------------------------------------------------------
  // Initialization
  // ---------------------------------------------------------------------------

  function bindEvents() {
    els.edWysiwyg.addEventListener('click', function (event) {
      const box = event.target && event.target.closest ? event.target.closest('.ed-task-check') : null;
      if (!box || !els.edWysiwyg.contains(box)) return;
      event.preventDefault();
      toggleTaskBox(box);
    });
    els.closeBtn.addEventListener('click', requestClose);
    els.saveBtn.addEventListener('click', requestSave);
    els.edMoreBtn.addEventListener('click', function (event) {
      event.preventDefault(); event.stopPropagation(); toggleMenu();
    });
    els.menu.addEventListener('click', function (event) {
      const btn = event.target.closest('[data-ed-menu]');
      if (!btn || btn.disabled) return;
      const cmd = btn.getAttribute('data-ed-menu');
      if (cmd === 'saveAs') { closeMenu(); requestSaveAs(); }
      else if (cmd === 'folder') { openFolderDialog(); }
      else if (cmd === 'close') { closeMenu(); requestClose(); }
    });
    els.overlay.querySelectorAll('.ed-mode-btn').forEach(function (btn) {
      btn.addEventListener('click', function () { switchMode(btn.getAttribute('data-ed-mode')); });
    });
    els.blockSelect.addEventListener('change', function () { setBlockStyle(els.blockSelect.value); });

    els.formatbar.querySelectorAll('.ed-tool').forEach(function (btn) {
      btn.addEventListener('mousedown', function (event) { event.preventDefault(); });
      btn.addEventListener('click', function (event) {
        event.preventDefault();
        const cmd = btn.getAttribute('data-ed-cmd');
        if (saving) return;
        if (cmd === 'bold' || cmd === 'italic' || cmd === 'strike' || cmd === 'unorderedList' || cmd === 'orderedList') {
          const map = { bold: 'bold', italic: 'italic', strike: 'strikeThrough', unorderedList: 'insertUnorderedList', orderedList: 'insertOrderedList' };
          runRichCommand(map[cmd]);
        } else if (cmd === 'inlineCode') toggleInlineCode();
        else if (cmd === 'link') openLinkDialog();
        else if (cmd === 'table') openTableDialog();
        else if (cmd === 'taskList') insertTaskList();
        else if (cmd === 'hr') openMoreCommand('insertHorizontalRule');
        else if (cmd === 'undo') openMoreCommand('undo');
        else if (cmd === 'redo') openMoreCommand('redo');
      });
    });

    els.edWysiwyg.addEventListener('input', function () {
      if (suppressDirty || saving) return;
      afterRichChange();
    });
    els.edWysiwyg.addEventListener('compositionstart', function () { composing = true; });
    els.edWysiwyg.addEventListener('compositionend', function () { composing = false; afterRichChange(); });
    els.edWysiwyg.addEventListener('change', function (event) {
      if (event.target && event.target.matches && event.target.matches('input[type="checkbox"]')) {
        markDirty(); updateCounts();
      }
    });
    els.edWysiwyg.addEventListener('click', function (event) {
      const cardAction = event.target.closest('[data-ed-action="edit-source"]');
      if (cardAction) {
        event.preventDefault();
        if (mode === 'wysiwyg' && !saving) switchMode('source');
        return;
      }
      const link = event.target.closest('a');
      if (link) {
        event.preventDefault();
        if (event.ctrlKey || event.metaKey || event.altKey) {
          captureRange();
          openLinkDialog();
        }
      }
    });
    els.edWysiwyg.addEventListener('paste', function (event) {
      if (!editorOpen || saving) { event.preventDefault(); return; }
      event.preventDefault();
      const clipboard = event.clipboardData || window.clipboardData;
      const plain = clipboard ? clipboard.getData('text/plain') : '';
      if (!plain) return;
      restoreSelection(true);
      try { document.execCommand('insertText', false, normalizeText(plain).replace(/\u0000/g, '')); }
      catch (e) {}
      afterRichChange();
    });
    els.edWysiwyg.addEventListener('dragover', function (event) { event.preventDefault(); });
    els.edWysiwyg.addEventListener('drop', function (event) { event.preventDefault(); });
    els.edWysiwyg.addEventListener('keyup', function () { captureRange(); updateToolbarState(); });
    els.edWysiwyg.addEventListener('mouseup', function () { captureRange(); updateToolbarState(); });

    els.edSource.addEventListener('input', function () {
      if (suppressDirty || saving) return;
      markDirty();
      updateCounts();
    });

    document.addEventListener('selectionchange', function () {
      if (!editorOpen || mode !== 'wysiwyg' || saving) return;
      const now = Date.now();
      if (now - lastSelectionCheck < 40) return;
      lastSelectionCheck = now;
      if (isSelectionInEditor()) {
        captureRange();
        updateToolbarState();
      }
    });
    document.addEventListener('pointerdown', function (event) {
      if (!editorOpen) return;
      if (!els.menu.hidden && !els.menu.contains(event.target) && !els.edMoreBtn.contains(event.target)) closeMenu();
    }, true);
    document.addEventListener('keydown', handleEditorKeydown, true);
  }

  function setup() {
    if (initialized) return;
    const root = $('editorRoot');
    if (!root) return;
    root.innerHTML = EDITOR_OVERLAY_HTML;
    if (window.QI18n && typeof window.QI18n.bindTree === 'function') window.QI18n.bindTree(root);
    els = {
      overlay: $('editorOverlay'), closeBtn: $('edClose'), title: $('edTitle'), eyebrow: $('edEyebrow'),
      dirtyDot: $('edDirtyDot'), edMoreBtn: $('edMoreBtn'), menu: $('edMenu'), saveBtn: $('edSaveBtn'),
      notice: $('edNotice'), formatbar: $('edFormatbar'), blockSelect: $('edBlockSelect'),
      edWysiwyg: $('edWysiwyg'), edSource: $('edSource'), statusText: $('edStatusText'), wordCount: $('edWordCount'),
      dialogLayer: $('edDialogLayer')
    };
    els.edClose = els.closeBtn;
    els.edTitle = els.title;
    els.edEyebrow = els.eyebrow;
    els.edDirtyDot = els.dirtyDot;
    els.edFormatbar = els.formatbar;
    els.edSaveBtn = els.saveBtn;
    els.edStatusText = els.statusText;
    els.edWordCount = els.wordCount;
    syncPlaceholder();
    initMarkdownEngine();
    bindEvents();
    initialized = true;
  }

  window.QuilldoveEditor = {
    openNew: openNew,
    openCurrent: openCurrent,
    onNativeEvent: onNativeEvent,
    handleBack: handleBack,
    isOpen: function () { return editorOpen; },
    onLanguageChange: function () { refreshLocalizedChrome(); },
    _test: {
      serializeRich: function () { return doc ? serializeRichDocument() : ''; },
      serializeSource: serializeRichDocument,
      switchMode: switchMode,
      toggleInlineCode: toggleInlineCode,
      parse: function (markdown) {
        renderEditableFromMarkdown(markdown);
        return serializeRichDocument();
      },
      getDirty: function () { return dirty; },
      setDirty: function (value) { dirty = !!value; if (els.overlay) updateChrome(); }
    }
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', setup);
  else setup();
})();
