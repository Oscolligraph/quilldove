/* Quilldove · English strings for the offline PNG export worker only. */
(function (global) {
  'use strict';

  var EN = {
    '图片不可用': 'Image unavailable',
    '图片未能显示': 'Image could not be displayed',
    '这篇文档无法完成 Markdown 渲染，请检查内容后重试。': 'This document\'s Markdown could not be rendered. Check the content and try again.',
    '图片地址为空': 'Image address is empty',
    '在线图片不会加载（应用保持离线）': 'Online images are not loaded (the app stays offline)',
    '不支持直接读取此图片地址': 'This image address is not supported directly',
    '不支持这种内嵌图片格式': 'This embedded image format is not supported',
    '这篇文档没有可导出的正文内容。': 'This document has no content to export.',
    '从文件夹打开文档后才能显示本地图片': 'Open this document from a folder to show local images',
    '图片路径超出了已打开的文件夹': 'The image path is outside the opened folder',
    '未找到图片，或无法读取：{path}': 'Image not found or could not be read: {path}',
    '图片内容无法解码或已损坏': 'The image could not be decoded or is damaged',
    '图表未能渲染，已显示原始代码。': 'Diagram rendering failed. Showing source code instead.',
    '无法加载 Mermaid 渲染器，已停止导出。': 'Could not load the Mermaid renderer. Export stopped.',
    '第 {index} 个 Mermaid 图表未能渲染，已停止导出。请先在阅读页确认它能正常显示。': 'Mermaid diagram {index} could not be rendered, so export stopped. Confirm that it displays correctly in the reader first.',
    '第 {index} 个 Mermaid 图表未能生成可用的图形。': 'Mermaid diagram {index} did not produce a usable graphic.',
    '第 {index} 个 Mermaid 图表（{excerpt}）约 {width} px 宽，超过可读版心 {limit} px。为避免缩小文字或裁切图表，已停止导出；请简化图表后重试。': 'Mermaid diagram {index} ({excerpt}) is about {width} px wide, exceeding the readable content width of {limit} px. Export stopped to avoid shrinking text or clipping the diagram. Simplify the diagram and try again.',
    '第 {index} 个 Mermaid 图表约 {width} px 宽，超过可读版心 {limit} px。为避免缩小文字或裁切图表，已停止导出；请简化图表后重试。': 'Mermaid diagram {index} is about {width} px wide, exceeding the readable content width of {limit} px. Export stopped to avoid shrinking text or clipping the diagram. Simplify the diagram and try again.',
    '公式': 'Formula',
    '表格': 'Table',
    '代码块': 'Code block',
    'Mermaid 图表': 'Mermaid diagram',
    '图片': 'Image',
    '图片占位': 'Image placeholder',
    '引用块': 'Quote block',
    '标题': 'Heading',
    '列表项': 'List item',
    '段落': 'Paragraph',
    '分隔线': 'Divider',
    '{label}（第 {index} 个）': '{label} (item {index})',
    '正文内容': 'Body content',
    '、': ', ',
    '这篇文档排成长图约 1080 × {height} px，至少需要 {minimum} 张图片，超过一次最多导出 {maxPages} 张的上限。请拆分为较短的文章后重试。': 'At 1080 × {height} px, this document needs at least {minimum} images, exceeding the limit of {maxPages} images per export. Split it into shorter documents and try again.',
    '这篇文档中有无法在安全位置断开的大块内容（单块超过单张 {maxHeight} px 上限）。为避免把文字或图表拦腰切断，已停止导出；请拆短该段落或内容块后重试。': 'This document contains a large block that cannot be split safely (it exceeds the {maxHeight} px limit for one image). Export stopped to avoid cutting text or diagrams in half. Shorten that paragraph or block and try again.',
    '版面出现横向溢出（{width} px）。为避免裁切或缩小文字，已停止导出。': 'The layout overflows horizontally ({width} px). Export stopped to avoid clipping or shrinking text.',
    '有 {count} 处内容超出可读版心：{labels}。为避免裁切或把文字缩小，已停止导出。': function (vars) {
      var count = Number(vars && vars.count);
      var labels = String(vars && vars.labels || '');
      if (count === 1) return '1 place has content beyond the readable content width: ' + labels + '. Export stopped to avoid clipping or shrinking text.';
      return (Number.isFinite(count) ? count : String(vars && vars.count)) + ' places have content beyond the readable content width: ' + labels + '. Export stopped to avoid clipping or shrinking text.';
    },
    '导出数据不完整，请重试。': 'Export data is incomplete. Please try again.',
    '未命名文档': 'Untitled document',
    '长图排版失败，请重试。': 'Long-image layout failed. Please try again.'
  };

  var hasOwn = Object.prototype.hasOwnProperty;

  function normalizeLanguage(value) {
    var i18n = global.QI18n;
    if (i18n && typeof i18n.normalizeLanguage === 'function') return i18n.normalizeLanguage(value);
    if (typeof value !== 'string') return 'zh-CN';
    var v = value.trim().toLowerCase().replace(/_/g, '-');
    if (v === 'en' || v.indexOf('en-') === 0) return 'en';
    if (v === 'zh' || v.indexOf('zh-') === 0) return 'zh-CN';
    return 'zh-CN';
  }

  function substitute(text, vars) {
    if (!vars) return String(text);
    return String(text).replace(/\{([A-Za-z0-9_]+)\}/g, function (all, name) {
      return hasOwn.call(vars, name) ? String(vars[name]) : all;
    });
  }

  function localLookup(language, source, vars) {
    var text = String(source);
    if (language !== 'en') return substitute(text, vars);
    if (!hasOwn.call(EN, text)) return substitute(text, vars);
    var entry = EN[text];
    if (typeof entry === 'function') return String(entry(vars || {}));
    return substitute(String(entry), vars);
  }

  /**
   * Translate against an immutable language snapshot. QI18n.t is used while
   * its active language still matches; if runtime code changes it mid-export,
   * the frozen dictionary lookup keeps the snapshot's language.
   */
  function translate(language, source, vars) {
    var code = normalizeLanguage(language);
    var i18n = global.QI18n;
    if (i18n && typeof i18n.t === 'function' && typeof i18n.getLanguage === 'function' && i18n.getLanguage() === code) {
      return i18n.t(source, vars);
    }
    return localLookup(code, source, vars);
  }

  function hasEnglish(source) {
    return hasOwn.call(EN, String(source));
  }

  global.QI18nExportRender = {
    t: translate,
    hasEnglish: hasEnglish,
    normalizeLanguage: normalizeLanguage
  };

  if (global.QI18n && typeof global.QI18n.add === 'function') {
    global.QI18n.add('en', EN);
  }
})(typeof window !== 'undefined' ? window : this);
