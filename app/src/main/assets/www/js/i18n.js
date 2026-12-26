/* Quilldove · tiny dependency-free UI localisation layer.
 *
 * Source UI messages are Simplified Chinese. English entries are registered by
 * the feature dictionaries (i18n-*.js) and always fall back to the Chinese
 * source message if an entry is missing. User-authored document content is
 * never registered or touched by bindTree().
 */
(function (global) {
  'use strict';

  var DEFAULT_LANGUAGE = 'zh-CN';
  var SUPPORTED = ['zh-CN', 'en'];
  var ATTRIBUTES = ['aria-label', 'title', 'placeholder', 'alt'];
  var catalog = Object.create(null);
  catalog.en = Object.create(null);
  var current = DEFAULT_LANGUAGE;
  var records = [];
  var boundTextNodes = new WeakSet();
  var boundAttributes = new WeakMap();
  var missing = Object.create(null);
  var hasDocument = typeof document !== 'undefined';

  function normalizeLanguage(value) {
    if (typeof value !== 'string') return DEFAULT_LANGUAGE;
    var v = value.trim().toLowerCase().replace(/_/g, '-');
    if (v === 'en' || v.indexOf('en-') === 0) return 'en';
    if (v === 'zh' || v.indexOf('zh-') === 0) return 'zh-CN';
    return DEFAULT_LANGUAGE;
  }

  function locale() {
    return current === 'en' ? 'en-US' : 'zh-CN';
  }

  function substitute(text, vars) {
    if (!vars) return text;
    return String(text).replace(/\{([A-Za-z0-9_]+)\}/g, function (all, name) {
      return Object.prototype.hasOwnProperty.call(vars, name) ? String(vars[name]) : all;
    });
  }

  function hasEnglish(source) {
    return !!catalog.en && Object.prototype.hasOwnProperty.call(catalog.en, source);
  }

  function lookup(source, vars) {
    if (current !== 'en') return substitute(source, vars);
    if (!hasEnglish(source)) {
      if (source && /[\u3400-\u9fff]/.test(source)) missing[source] = true;
      return substitute(source, vars);
    }
    var entry = catalog.en[source];
    if (typeof entry === 'function') return String(entry(vars || {}));
    return substitute(entry, vars);
  }

  /** Translate a UI message. In Chinese mode the source itself is returned. */
  function t(source, vars) {
    return lookup(String(source), vars);
  }

  function add(lang, messages) {
    var code = normalizeLanguage(lang);
    if (code !== 'en') return;
    if (!catalog.en) catalog.en = Object.create(null);
    Object.keys(messages || {}).forEach(function (key) {
      catalog.en[key] = messages[key];
    });
  }

  function isSkippedTextNode(node) {
    var p = node.parentElement;
    while (p) {
      if (p.hasAttribute && p.hasAttribute('data-i18n-skip')) return true;
      if (p.isContentEditable) return true;
      var tag = p.tagName;
      if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'NOSCRIPT' || tag === 'TEXTAREA') return true;
      var id = p.id;
      if (id === 'readerContent' || id === 'edWysiwyg' || id === 'edSource' || id === 'docBody' || id === 'exportBody') return true;
      p = p.parentElement;
    }
    return false;
  }

  function markTextRecord(node) {
    if (boundTextNodes.has(node) || isSkippedTextNode(node)) return;
    var raw = node.nodeValue || '';
    var match = /^(\s*)([\s\S]*?)(\s*)$/.exec(raw);
    if (!match || !match[2] || !hasEnglish(match[2])) return;
    boundTextNodes.add(node);
    var rec = { kind: 'text', node: node, prefix: match[1], suffix: match[3], source: match[2] };
    records.push(rec);
    if (current === 'en') node.nodeValue = rec.prefix + lookup(rec.source) + rec.suffix;
  }

  function markAttributeRecord(el, name) {
    var value = el.getAttribute(name);
    if (!value || !hasEnglish(value)) return;
    var seen = boundAttributes.get(el);
    if (!seen) { seen = Object.create(null); boundAttributes.set(el, seen); }
    if (seen[name]) return;
    seen[name] = true;
    var rec = { kind: 'attr', el: el, name: name, source: value };
    records.push(rec);
    if (current === 'en') el.setAttribute(name, lookup(value));
  }

  /** Register static UI text and a small closed set of accessible strings. */
  function bindTree(root) {
    if (!hasDocument || !root) return;
    var walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, null);
    var textNode;
    while ((textNode = walker.nextNode())) markTextRecord(textNode);
    var elements = [];
    if (root.nodeType === 1) elements.push(root);
    if (root.querySelectorAll) {
      Array.prototype.push.apply(elements, root.querySelectorAll('[aria-label], [title], [placeholder], [alt]'));
    }
    elements.forEach(function (el) {
      ATTRIBUTES.forEach(function (name) {
        if (el.hasAttribute(name)) markAttributeRecord(el, name);
      });
    });
  }

  function refreshRecords() {
    for (var i = 0; i < records.length; i++) {
      var rec = records[i];
      if (rec.kind === 'text') {
        if (!rec.node.isConnected) continue;
        rec.node.nodeValue = rec.prefix + lookup(rec.source) + rec.suffix;
      } else if (rec.el.isConnected) {
        rec.el.setAttribute(rec.name, lookup(rec.source));
      }
    }
  }

  function setLanguage(value) {
    current = normalizeLanguage(value);
    if (hasDocument) {
      document.documentElement.lang = current;
      refreshRecords();
    }
    return current;
  }

  /** Called once after the dictionaries have loaded, before the first render. */
  function init(value) {
    current = normalizeLanguage(value);
    if (hasDocument) {
      document.documentElement.lang = current;
      bindTree(document.documentElement);
      refreshRecords();
    }
    return current;
  }

  function getMissing() {
    return Object.keys(missing);
  }

  function resetMissing() {
    missing = Object.create(null);
  }

  function setLanguageFromQuery(search) {
    var query = typeof search === 'string' ? search : (hasDocument && global.location ? global.location.search : '');
    var match = /[?&]lang=([^&]+)/.exec(query || '');
    if (!match) return null;
    try { return normalizeLanguage(decodeURIComponent(match[1])); } catch (err) { return null; }
  }

  global.QI18n = {
    DEFAULT_LANGUAGE: DEFAULT_LANGUAGE,
    SUPPORTED: SUPPORTED,
    normalizeLanguage: normalizeLanguage,
    t: t,
    add: add,
    init: init,
    bindTree: bindTree,
    setLanguage: setLanguage,
    getLanguage: function () { return current; },
    locale: locale,
    getMissing: getMissing,
    resetMissing: resetMissing,
    setLanguageFromQuery: setLanguageFromQuery
  };
})(typeof window !== 'undefined' ? window : this);
