/* Quilldove · English strings for the document export panel. */
(function (global) {
  'use strict';

  var i18n = global.QI18n;
  if (!i18n) return;

  function one(vars) {
    return Number(vars && vars.count) === 1;
  }

  i18n.add('en', {
    /* Override the shared label with shorter copy that fits the 320 px style tab. */
    '沿用当前外观': 'Current look',

    /* Word export configuration. */
    '整篇文档 · A4 纵向 · 可编辑 Word 文档 · 不含顶栏、目录和操作按钮': 'Full document · A4 portrait · Editable Word document · No top bar, table of contents, or action buttons',
    '默认存入 下载/Quilldove；A4 白底黑字的 Word 文档，不受当前深浅色影响，不会修改原 Markdown。': 'Saved to Downloads/Quilldove by default. A4 Word document with black text on white, unaffected by the current light or dark theme. The original Markdown is never changed.',
    '这些问题会按占位、源码或原始文本导出。你可以先修正，或仍然导出 Word 文档。': 'These items will be exported as placeholders, source code, or original text. Fix them first, or export the Word document anyway.',
    '导出 Word 文档': 'Export Word document',
    '重试导出 Word 文档': 'Retry Word export',
    '仍然导出 Word 文档': 'Export Word anyway',
    '正在生成 Word 文档…': 'Generating Word document…',
    '请先写一点内容并保存，再回来导出 Word 文档。': 'Write something and save it first, then come back to export a Word document.',

    /* PDF export configuration. */
    '整篇文档 · A4 纵向 · 嵌入字体 PDF · 不含顶栏、目录和操作按钮': 'Full document · A4 portrait · PDF with embedded fonts · No top bar, table of contents, or action buttons',
    'PDF 呈现': 'PDF rendering',
    '内嵌字体 · 可选可搜': 'Embedded fonts · Selectable and searchable',
    '默认存入 下载/Quilldove；A4 白底黑字的 PDF，不受当前深浅色影响，不会修改原 Markdown。': 'Saved to Downloads/Quilldove by default. A4 PDF with black text on white, unaffected by the current light or dark theme. The original Markdown is never changed.',
    '这些问题会按占位、源码或原始文本导出。你可以先修正，或仍然导出 PDF 文档。': 'These items will be exported as placeholders, source code, or original text. Fix them first, or export the PDF document anyway.',
    '导出 PDF 文档': 'Export PDF document',
    '重试导出 PDF 文档': 'Retry PDF export',
    '仍然导出 PDF 文档': 'Export PDF anyway',
    '正在生成 PDF 文档…': 'Generating PDF document…',
    '请先写一点内容并保存，再回来导出 PDF 文档。': 'Write something and save it first, then come back to export a PDF document.',

    /* PNG export configuration. */
    '重试生成并存入相册': 'Retry gallery export',
    '仍然生成并存入相册': 'Generate & save anyway',
    '正在生成…': 'Generating…',
    '请先写一点内容并保存，再回来生成 PNG 长图。': 'Write something and save it first, then come back to generate a long PNG image.',

    /* Panel dynamics and preflight hints. */
    '《{title}》': '{title}',
    '请先打开一篇文档，再导出文档。': 'Open a document before exporting.',
    '请在 Quilldove App 中导出文档。': 'Export documents from the Quilldove app.',
    '沿用当前的{dark}配色、{font}与主题强调色。': '{dark} appearance is kept, along with {font} and the theme accent.',
    '暖白纸面、深色文字，保留{font}与主题强调色。': 'Warm white paper and dark text, keeping {font} and the theme accent.',
    '黑体': 'Heiti',
    '宋体': 'Songti',
    '完成': 'Done',

    /* Preflight issue list (English plurals are handled per count). */
    '{count} 张在线图片不会加载，将按阅读页的占位导出。': function (vars) {
      return one(vars)
        ? String(vars.count) + ' online image will not load; the placeholder shown in the reader will be exported instead.'
        : String(vars.count) + ' online images will not load; the placeholders shown in the reader will be exported instead.';
    },
    '{count} 张本地图片无法读取，将按阅读页的占位导出。': function (vars) {
      return one(vars)
        ? String(vars.count) + ' local image cannot be read; the placeholder shown in the reader will be exported instead.'
        : String(vars.count) + ' local images cannot be read; the placeholders shown in the reader will be exported instead.';
    },
    '{count} 张图片未能显示，将按阅读页的占位导出。': function (vars) {
      return one(vars)
        ? String(vars.count) + ' image failed to display; the placeholder shown in the reader will be exported instead.'
        : String(vars.count) + ' images failed to display; the placeholders shown in the reader will be exported instead.';
    },
    '{count} 个 Mermaid 图表在阅读页未能渲染，将以原始代码的形式导出。': function (vars) {
      return one(vars)
        ? String(vars.count) + ' Mermaid diagram could not be rendered in the reader; its raw code will be exported instead.'
        : String(vars.count) + ' Mermaid diagrams could not be rendered in the reader; their raw code will be exported instead.';
    },
    '{count} 处公式在阅读页未能渲染，将按原始文本导出。': function (vars) {
      return one(vars)
        ? String(vars.count) + ' formula could not be rendered in the reader; its original text will be exported instead.'
        : String(vars.count) + ' formulas could not be rendered in the reader; their original text will be exported instead.';
    },

    /* Validation and export-start errors. */
    '请先打开一篇文档。': 'Open a document first.',
    '导出不会修改原稿，回到阅读页后重试即可。': 'Exporting will not change the original. Go back to the reader and try again.',
    '没有可导出的正文。': 'There is no content to export.',
    '当前版本不支持导出 Word 文档。': 'This version cannot export Word documents.',
    '当前版本不支持导出 PDF 文档。': 'This version cannot export PDF documents.',
    '请更新到包含文档导出功能的最新版本后重试。': 'Update to the latest version with document export support, then try again.',
    '导出准备失败，请重试。': 'Could not prepare the export. Please try again.',
    '当前文档的内容未能整理成导出快照。': 'The current document could not be assembled into an export snapshot.',
    '无法开始导出，请重试。': 'Could not start the export. Please try again.',
    '导出服务没有响应，文档和当前设置都没有受到影响。': 'The export service did not respond. Your document and current settings were not affected.',

    /* PNG results and native fallback messages. */
    '已存入相册 Pictures/Quilldove': 'Saved to gallery Pictures/Quilldove',
    '已保存到你选择的位置': 'Saved to your chosen location',
    '共 {count} 张 · 每张宽 {width} px · 合计 {size} · {location}': '{count} images · {width} px wide each · {size} total · {location}',
    '已保存 {count} 张 PNG 长图': 'Saved {count} long PNG images',
    '已保存 PNG 长图': 'PNG long image saved',
    '已取消导出，未保存图片。': 'Export cancelled; no image was saved.',
    '原 Markdown 没有任何改动。': 'The original Markdown was not changed.',
    '导出没有完成，请重试。': 'Export did not complete. Please try again.',
    '没有写入不完整的图片，原 Markdown 没有任何改动。': 'No partial image was written, and the original Markdown was not changed.',

    /* Word/PDF results and native fallback messages. */
    '已存入 下载/Quilldove': 'Saved to Downloads/Quilldove',
    '{count} 页': function (vars) {
      return String(vars.count) + (one(vars) ? ' page' : ' pages');
    },
    '已保存 Word 文档': 'Word document saved',
    '已保存 PDF 文档': 'PDF document saved',
    '已取消导出，未保存文件。': 'Export cancelled; no file was saved.',
    'Word 导出没有完成，请重试。': 'Word export did not complete. Please try again.',
    'PDF 导出没有完成，请重试。': 'PDF export did not complete. Please try again.',
    '没有写入不完整的文件，原 Markdown 没有任何改动。': 'No partial file was written, and the original Markdown was not changed.'
  });
})(typeof window !== 'undefined' ? window : this);
