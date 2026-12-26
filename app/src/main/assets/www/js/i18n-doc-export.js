/* Quilldove · English dictionary for the hidden document export page (Word / PDF).
 *
 * Load after i18n.js and before docx-writer.js / doc-export.js.  Only
 * application-generated copy lives here: export errors, warnings, generated
 * placeholders and generated labels.  User titles, body text, code and
 * formula/diagram sources are never dictionary keys.
 */
(function (global) {
  'use strict';

  var i18n = global && global.QI18n;
  if (!i18n || typeof i18n.add !== 'function') return;

  i18n.add('en', {
    /* doc-export.js — page placeholders, export errors and export labels */
    '未命名文档': 'Untitled document',
    '图片不可用': 'Image unavailable',
    '图片未能显示': 'Image not displayed',
    '这篇文档无法完成 Markdown 渲染，请检查内容后重试。': 'Could not render the Markdown in this document. Check the content and try again.',
    '图片地址为空': 'Image address is empty',
    '在线图片不会加载（应用保持离线）': 'Online images are not loaded (the app stays offline)',
    '不支持直接读取此图片地址': 'This image address cannot be read directly',
    '不支持这种内嵌图片格式': 'This embedded image format is not supported',
    '这篇文档没有可导出的正文内容。': 'This document has no content to export.',
    '从文件夹打开文档后才能显示本地图片': 'Open the document from a folder to show local images',
    '图片路径超出了已打开的文件夹': 'The image path is outside the opened folder',
    '未找到图片，或无法读取：{path}': 'Image not found or could not be read: {path}',
    '图片内容无法解码或已损坏': 'The image is damaged or could not be decoded',
    '图表未能渲染，已显示原始代码。': 'Could not render this diagram. Showing its source code.',
    '无法加载 Mermaid 渲染器，已停止导出。': 'Could not load the Mermaid renderer. Export stopped.',
    '第 {index} 个 Mermaid 图表未能渲染，已停止导出。请先在阅读页确认它能正常显示。': 'Could not render Mermaid diagram {index}. Export stopped. First check that it displays correctly in the reader.',
    '第 {index} 个 Mermaid 图表未能生成可用的图形。': 'Mermaid diagram {index} did not produce a usable graphic.',
    '第 {index} 个 Mermaid 图表无法转换为 Word 图片，请简化图表后重试。': 'Could not convert Mermaid diagram {index} to a Word image. Simplify the diagram and try again.',
    'Mermaid 图表 {index}': 'Mermaid diagram {index}',
    '文档过长（约 {pages} 页，超过 {max} 页的上限）。为避免生成失败或内容被截断，已停止导出；请拆分文档后重试。': 'The document is too long (about {pages} pages; the limit is {max}). Export stopped to avoid failure or truncation. Split the document and try again.',
    'Word 文档生成器未能加载，请重试或改用 PDF。': 'The Word generator did not load. Try again or export as PDF.',
    '文档过大，无法生成 Word 文档。': 'The document is too large to build a Word document.',
    '生成 Word 文档时出错：{detail}': 'Could not build the Word document: {detail}',
    '未知错误': 'Unknown error',
    '生成的 Word 文档数据无效，请重试。': 'The generated Word document data is invalid. Try again.',
    '生成的 Word 文档超过大小上限，请拆分文档或减少图片后重试。': 'The generated Word document exceeds the size limit. Split the document or reduce images and try again.',
    '无法连接保存服务，请重试。': 'Could not connect to the save service. Try again.',
    '写入临时文件失败（存储空间不足或导出已取消）。': 'Could not write the temporary file (storage may be full or the export was cancelled).',
    '导出数据不完整，请重试。': 'Export data is incomplete. Try again.',
    '不支持的导出格式，请重新选择。': 'Unsupported export format. Please choose again.',
    '保存 Word 文档失败，请重试。': 'Could not save the Word document. Try again.',
    '启动 PDF 生成失败，请重试。': 'Could not start PDF generation. Try again.',
    '文档生成失败，请重试。': 'Document generation failed. Try again.',

    /* docx-writer.js — placeholder runs and build warnings */
    '[图片无法显示]': '[Image unavailable]',
    '[公式]': '[Equation]',
    '有图片缺少地址，已输出“{placeholder}”占位文本': 'An image has no address; "{placeholder}" was used as placeholder text',
    '有图片无法读取或解码，已输出“{placeholder}”占位文本': 'An image could not be read or decoded; "{placeholder}" was used as placeholder text',
    '公式降级：共 {count} 处公式未能转换为 Word 公式，已按 TeX 文本输出': 'Formula fallback: {count} formula(s) could not be converted to Word equations and were exported as TeX text',
    '图片缺失：有 {count} 处图片无法显示，已输出“{placeholder}”占位文本': 'Missing images: {count} image(s) could not be displayed; "{placeholder}" was used as placeholder text',
    'QuilldoveDocx.build: 需要传入文章容器元素': 'QuilldoveDocx.build: an article container element is required'
  });
})(typeof window !== 'undefined' ? window : this);
