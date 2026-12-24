/* Quilldove · shared Markdown rendering rules (reader + PNG export) */
(function () {
  'use strict';

  function escapeHtml(value) {
    return String(value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function preprocessMarkdown(raw) {
    let text = String(raw || '');
    if (text.charCodeAt(0) === 0xFEFF) text = text.slice(1);
    text = text.replace(/\r\n?/g, '\n');
    // YAML front matter is metadata, not reading content.
    const m = text.match(/^---[ \t]*\n([\s\S]*?)\n(?:---|\.\.\.)[ \t]*(?:\n|$)/);
    if (m) {
      // Only treat a leading block as front matter when it looks like key/value metadata.
      const firstLines = m[1].split('\n').slice(0, 5);
      if (firstLines.some((line) => /^[A-Za-z0-9_.-]+\s*:/.test(line))) {
        text = text.slice(m[0].length);
      }
    }
    return text;
  }

  function createMarkdownEngine(options) {
    options = options || {};
    if (!window.markdownit) throw new Error('Markdown engine is missing');
    const purify = window.DOMPurify || null;
    const md = window.markdownit({ html: true, linkify: true, breaks: false, typographer: false });
    if (typeof window.markdownitFootnote === 'function') md.use(window.markdownitFootnote);
    if (typeof window.markdownitTaskLists === 'function') md.use(window.markdownitTaskLists, { enabled: false, label: false, labelAfter: false });
    if (typeof window.markdownitEmojiFull === 'function') md.use(window.markdownitEmojiFull);
    if (typeof window.markdownitKatex === 'function') {
      md.use(window.markdownitKatex, { blockClass: 'math-block', throwOnError: false, strict: 'ignore', errorColor: '#c84b31' });
    }

    md.renderer.rules.fence = function (tokens, idx) {
      const token = tokens[idx];
      const info = String(token.info || '').trim();
      const lang = info.split(/\s+/)[0] || '';
      const raw = String(token.content || '').replace(/\n$/, '');
      if (lang.toLowerCase() === 'mermaid') {
        return '<pre class="md-mermaid-pre"><code>' + escapeHtml(raw) + '</code></pre>\n';
      }
      let highlighted;
      let known = false;
      if (lang && window.hljs && window.hljs.getLanguage && window.hljs.getLanguage(lang)) {
        try {
          highlighted = window.hljs.highlight(raw, { language: lang, ignoreIllegals: true }).value;
          known = true;
        } catch (err) {
          highlighted = escapeHtml(raw);
        }
      } else {
        highlighted = escapeHtml(raw);
      }
      const label = escapeHtml(lang || 'TEXT');
      const langAttr = escapeHtml(lang.toLowerCase());
      return '<pre class="md-code-pre" data-lang="' + label + '"><code class="hljs' +
        (known ? ' language-' + langAttr : '') + '">' + highlighted + '</code></pre>\n';
    };

    md.renderer.rules.code_block = function (tokens, idx) {
      const raw = String(tokens[idx].content || '').replace(/\n$/, '');
      return '<pre class="md-code-pre" data-lang="TEXT"><code class="hljs">' + escapeHtml(raw) + '</code></pre>\n';
    };

    function sanitizeMarkdownHtml(html) {
      if (!purify || typeof purify.sanitize !== 'function') return html;
      return purify.sanitize(html, {
        USE_PROFILES: { html: true, mathMl: true },
        FORBID_TAGS: ['style', 'script', 'iframe', 'frame', 'frameset', 'object', 'embed', 'applet', 'form', 'textarea', 'select', 'option', 'optgroup', 'button', 'link', 'meta', 'base', 'template', 'dialog', 'video', 'audio', 'source', 'track', 'canvas', 'svg', 'foreignObject', 'marquee', 'portal'],
        FORBID_ATTR: ['srcdoc', 'formaction', 'action', 'background', 'srcset', 'sizes'],
        ALLOW_DATA_ATTR: true,
        ALLOW_UNKNOWN_PROTOCOLS: false
      });
    }

    function cleanStylesAndAttributes(root) {
      root.querySelectorAll('[style]').forEach((node) => {
        const keep = !!node.closest('.katex, .katex-display');
        const value = node.getAttribute('style') || '';
        if (!keep || /url\s*\(|@import|expression\s*\(|behavior\s*:/i.test(value)) node.removeAttribute('style');
      });
      root.querySelectorAll('[srcset], [sizes]').forEach((node) => {
        node.removeAttribute('srcset');
        node.removeAttribute('sizes');
      });
      root.querySelectorAll('input').forEach((input) => {
        const taskItem = input.closest('li.task-list-item');
        if (!taskItem || input.type !== 'checkbox') { input.remove(); return; }
        const box = document.createElement('span');
        box.className = 'task-checkbox' + (input.checked ? ' checked' : '');
        box.setAttribute('aria-hidden', 'true');
        if (typeof options.taskCheckIcon === 'function') {
          const icon = options.taskCheckIcon(input.checked);
          if (icon) box.appendChild(icon);
        } else if (input.checked) {
          box.textContent = '✓';
        }
        input.replaceWith(box);
      });
    }

    return {
      md: md,
      purify: purify,
      preprocessMarkdown: preprocessMarkdown,
      sanitizeMarkdownHtml: sanitizeMarkdownHtml,
      cleanStylesAndAttributes: cleanStylesAndAttributes
    };
  }

  window.QuilldoveRenderCore = { createMarkdownEngine: createMarkdownEngine };
})();
