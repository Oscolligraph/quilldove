/*!
 * Quilldove · docx-writer.js
 * Turn the rendered & sanitised article DOM into a valid WordprocessingML (.docx) package.
 * Pure browser JavaScript, no dependencies (IIFE).  ZIP entries are STORED (method 0, CRC-32).
 *
 *   window.QuilldoveDocx = { build };
 *   const res = await window.QuilldoveDocx.build(article, { title: '...', date: new Date() });
 *   // res = { bytes: Uint8Array, blocks: number, warnings: string[] }
 *
 * Layout: A4 11906 x 16838 twips, margins top/bottom 1440, left/right 1803, content width 8300 twips.
 * Body 10.5pt (宋体 / Times New Roman), 1.5 line spacing, black.  See report.md for the full contract.
 */
(function (global) {
  'use strict';

  if (!global) return;

  /* Application-generated copy (placeholders, warnings, build errors) only.
   * User content is never passed here.  The shared dictionary is read at call
   * time, so the language snapshot of the current export applies to every
   * generated run and warning.  Without the shared i18n layer the Chinese
   * source text is returned with its {placeholders} substituted. */
  function i18nText(source, vars) {
    var i18n = global.QI18n;
    if (i18n && typeof i18n.t === 'function') return i18n.t(source, vars);
    if (!vars) return source;
    return String(source).replace(/\{([A-Za-z0-9_]+)\}/g, function (all, name) {
      return Object.prototype.hasOwnProperty.call(vars, name) ? String(vars[name]) : all;
    });
  }

  /* ================================================================== *
   * 1. Namespaces, constants
   * ================================================================== */

  var NS = {
    w: 'http://schemas.openxmlformats.org/wordprocessingml/2006/main',
    r: 'http://schemas.openxmlformats.org/officeDocument/2006/relationships',
    m: 'http://schemas.openxmlformats.org/officeDocument/2006/math',
    wp: 'http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing',
    a: 'http://schemas.openxmlformats.org/drawingml/2006/main',
    pic: 'http://schemas.openxmlformats.org/drawingml/2006/picture'
  };

  var REL = {
    officeDocument: 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument',
    styles: 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles',
    numbering: 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/numbering',
    settings: 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/settings',
    image: 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/image',
    hyperlink: 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink',
    extended: 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties',
    core: 'http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties',
    docPropsVTypes: 'http://schemas.openxmlformats.org/officeDocument/2006/docPropsVTypes'
  };

  var CT = {
    rels: 'application/vnd.openxmlformats-package.relationships+xml',
    xml: 'application/xml',
    document: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml',
    styles: 'application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml',
    numbering: 'application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml',
    settings: 'application/vnd.openxmlformats-officedocument.wordprocessingml.settings+xml',
    core: 'application/vnd.openxmlformats-package.core-properties+xml',
    extended: 'application/vnd.openxmlformats-officedocument.extended-properties+xml'
  };

  var PAGE = {
    width: 11906,
    height: 16838,
    marginTop: 1440,
    marginBottom: 1440,
    marginLeft: 1803,
    marginRight: 1803,
    contentWidth: 8300,
    maxImageHeight: 12000
  };
  var EMU_PER_TWIP = 635;
  var EMU_PER_PX = 9525;
  var MAX_IMAGE_W_EMU = PAGE.contentWidth * EMU_PER_TWIP;      // 5,270,500 EMU
  var MAX_IMAGE_H_EMU = PAGE.maxImageHeight * EMU_PER_TWIP;    // 7,620,000 EMU

  var HEADING_SIZES = [36, 32, 28, 24, 22, 21];   // half-points: 18 / 16 / 14 / 12 / 11 / 10.5 pt
  var HEADING_BEFORE = [360, 320, 280, 240, 200, 200];
  var HEADING_AFTER = [180, 160, 140, 120, 100, 100];

  var INLINE_TAGS = {
    SPAN: 1, A: 1, STRONG: 1, B: 1, EM: 1, I: 1, DEL: 1, S: 1, STRIKE: 1, U: 1, CODE: 1,
    SUP: 1, SUB: 1, MARK: 1, BR: 1, IMG: 1, SMALL: 1, KBD: 1, SAMP: 1, VAR: 1, CITE: 1,
    ABBR: 1, TIME: 1, Q: 1, FONT: 1, BD: 1, BIG: 1, TT: 1, WBR: 1, BDI: 1, BDO: 1, INS: 1,
    DATA: 1, DFN: 1, LABEL: 1, NOBR: 1
  };

  var BLOCK_TAGS = {
    P: 1, DIV: 1, SECTION: 1, ARTICLE: 1, HEADER: 1, FOOTER: 1, ASIDE: 1, MAIN: 1, NAV: 1,
    H1: 1, H2: 1, H3: 1, H4: 1, H5: 1, H6: 1, UL: 1, OL: 1, LI: 1, BLOCKQUOTE: 1,
    PRE: 1, TABLE: 1, HR: 1, FIGURE: 1, FIGCAPTION: 1, DETAILS: 1, SUMMARY: 1, DL: 1, DT: 1,
    DD: 1, ADDRESS: 1, CENTER: 1, FORM: 1, FIELDSET: 1, LEGEND: 1, HGROUP: 1, MENU: 1,
    DIR: 1
  };

  var SKIP_TAGS = {
    SCRIPT: 1, STYLE: 1, NOSCRIPT: 1, TEMPLATE: 1, SVG: 1, CANVAS: 1, BUTTON: 1, INPUT: 1,
    TEXTAREA: 1, SELECT: 1, META: 1, LINK: 1, OBJECT: 1, EMBED: 1, VIDEO: 1, AUDIO: 1,
    IFRAME: 1, TITLE: 1, HEAD: 1
  };

  /* ================================================================== *
   * 2. Generic helpers
   * ================================================================== */

  function nowDate(value) {
    if (value instanceof Date && !isNaN(value.getTime())) return value;
    return new Date();
  }

  function isoUtc(d) {
    try { return d.toISOString(); } catch (e) { return '2000-01-01T00:00:00Z'; }
  }

  function isoW3cdtf(d) {
    var s = isoUtc(d);
    return s.replace(/\.\d{3}Z$/, 'Z');
  }

  function pad2(n) { return (n < 10 ? '0' : '') + n; }

  function addWarning(state, message) {
    if (!state || !message) return;
    if (!state.warnSet) state.warnSet = Object.create(null);
    if (state.warnSet[message]) return;
    state.warnSet[message] = true;
    state.warnings.push(message);
  }

  /** Remove characters that are illegal in XML 1.0, then escape text. */
  function cleanXmlChars(value) {
    var s = value == null ? '' : String(value);
    return s
      .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '')
      .replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(^|[^\uD800-\uDBFF])[\uDC00-\uDFFF]/g, '$1')
      .replace(/\uFFFE|\uFFFF/g, '');
  }

  function escXml(value) {
    return cleanXmlChars(value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  function escText(value) {
    return escXml(value).replace(/"/g, '&quot;');
  }

  function escAttr(value) {
    return escXml(value)
      .replace(/&/g, '&amp;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&apos;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/\n/g, '&#10;')
      .replace(/\r/g, '&#13;')
      .replace(/\t/g, '&#9;');
  }

  function utf8Bytes(str) {
    var s = cleanXmlChars(str);
    if (typeof TextEncoder !== 'undefined') {
      try { return new TextEncoder().encode(s); } catch (e) { /* fall through */ }
    }
    var out = [];
    for (var i = 0; i < s.length; i++) {
      var c = s.charCodeAt(i);
      if (c < 0x80) out.push(c);
      else if (c < 0x800) out.push(0xC0 | (c >> 6), 0x80 | (c & 63));
      else if (c >= 0xD800 && c <= 0xDBFF && i + 1 < s.length) {
        var c2 = s.charCodeAt(++i);
        var cp = 0x10000 + ((c - 0xD800) << 10) + (c2 - 0xDC00);
        out.push(0xF0 | (cp >> 18), 0x80 | ((cp >> 12) & 63), 0x80 | ((cp >> 6) & 63), 0x80 | (cp & 63));
      } else out.push(0xE0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    }
    return new Uint8Array(out);
  }

  function xmlBytes(str) { return utf8Bytes(str); }

  function concatBytes(chunks) {
    var total = 0, i;
    for (i = 0; i < chunks.length; i++) total += chunks[i].length;
    var out = new Uint8Array(total);
    var pos = 0;
    for (i = 0; i < chunks.length; i++) { out.set(chunks[i], pos); pos += chunks[i].length; }
    return out;
  }

  /* ================================================================== *
   * 3. CRC-32 + STORED ZIP writer
   * ================================================================== */

  var CRC_TABLE = null;

  function crc32(bytes) {
    var table = CRC_TABLE;
    if (!table) {
      table = CRC_TABLE = new Uint32Array(256);
      for (var n = 0; n < 256; n++) {
        var c = n;
        for (var k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
        table[n] = c >>> 0;
      }
    }
    var crc = 0xFFFFFFFF;
    for (var i = 0; i < bytes.length; i++) crc = (crc >>> 8) ^ table[(crc ^ bytes[i]) & 0xFF];
    return (crc ^ 0xFFFFFFFF) >>> 0;
  }

  /**
   * Build a STORED ZIP archive.  `files` = [{ name: 'word/document.xml', data: Uint8Array }, ...].
   * All sizes are written as uint32; the central directory and EOCD handle archives created here.
   */
  function zipStore(files, when) {
    var d = when || new Date();
    var year = Math.max(1980, Math.min(2107, d.getFullYear()));
    var dosTime = ((d.getHours() & 31) << 11) | ((d.getMinutes() & 63) << 5) | (Math.floor(d.getSeconds() / 2) & 31);
    var dosDate = (((year - 1980) & 127) << 9) | (((d.getMonth() + 1) & 15) << 5) | (d.getDate() & 31);
    if (files.length > 0xFFFF) throw new Error('docx has too many parts');
    var parts = [], centrals = [];
    var offset = 0;
    for (var i = 0; i < files.length; i++) {
      var f = files[i];
      var name = utf8Bytes(String(f.name));
      var data = f.data;
      if (!(data instanceof Uint8Array)) throw new Error('zip part data must be Uint8Array');
      if (name.length > 0xFFFF || data.length > 0xFFFFFFFF) throw new Error('docx part too large');
      var crc = crc32(data);
      var lh = new Uint8Array(30 + name.length);
      var dv = new DataView(lh.buffer);
      dv.setUint32(0, 0x04034b50, true);
      dv.setUint16(4, 20, true);          // version needed: 2.0
      dv.setUint16(6, 0x0800, true);      // UTF-8 file name flag
      dv.setUint16(8, 0, true);           // STORED
      dv.setUint16(10, dosTime, true);
      dv.setUint16(12, dosDate, true);
      dv.setUint32(14, crc, true);
      dv.setUint32(18, data.length, true);
      dv.setUint32(22, data.length, true);
      dv.setUint16(26, name.length, true);
      dv.setUint16(28, 0, true);          // extra length
      lh.set(name, 30);
      parts.push(lh);
      if (data.length) parts.push(data);
      var cd = new Uint8Array(46 + name.length);
      var cdv = new DataView(cd.buffer);
      cdv.setUint32(0, 0x02014b50, true);
      cdv.setUint16(4, 20, true);         // version made by
      cdv.setUint16(6, 20, true);         // version needed
      cdv.setUint16(8, 0x0800, true);
      cdv.setUint16(10, 0, true);
      cdv.setUint16(12, dosTime, true);
      cdv.setUint16(14, dosDate, true);
      cdv.setUint32(16, crc, true);
      cdv.setUint32(20, data.length, true);
      cdv.setUint32(24, data.length, true);
      cdv.setUint16(28, name.length, true);
      cdv.setUint16(30, 0, true);         // extra len
      cdv.setUint16(32, 0, true);         // comment len
      cdv.setUint16(34, 0, true);         // disk number start
      cdv.setUint16(36, 0, true);         // internal attrs
      cdv.setUint32(38, 0, true);         // external attrs
      cdv.setUint32(42, offset, true);    // relative offset of local header
      cd.set(name, 46);
      centrals.push(cd);
      offset += lh.length + data.length;
    }
    var cdSize = 0;
    for (var j = 0; j < centrals.length; j++) cdSize += centrals[j].length;
    if (offset > 0xFFFFFFFF || cdSize > 0xFFFFFFFF) throw new Error('docx archive too large');
    var eocd = new Uint8Array(22);
    var edv = new DataView(eocd.buffer);
    edv.setUint32(0, 0x06054b50, true);
    edv.setUint16(4, 0, true);
    edv.setUint16(6, 0, true);
    edv.setUint16(8, files.length, true);
    edv.setUint16(10, files.length, true);
    edv.setUint32(12, cdSize, true);
    edv.setUint32(16, offset, true);
    edv.setUint16(20, 0, true);
    return concatBytes(parts.concat(centrals, [eocd]));
  }

  /* ================================================================== *
   * 4. Run formatting
   * ================================================================== */

  function fmtCopy(fmt) {
    var out = {};
    if (fmt) for (var k in fmt) if (Object.prototype.hasOwnProperty.call(fmt, k)) out[k] = fmt[k];
    return out;
  }

  /** Build <w:rPr> for inline text formatting. */
  function rPrXml(fmt) {
    if (!fmt) return '';
    var s = '';
    if (fmt.code || fmt.codeBlock) {
      s += '<w:rFonts w:ascii="Consolas" w:hAnsi="Consolas" w:eastAsia="宋体" w:cs="Consolas"/>';
    }
    if (fmt.b) s += '<w:b/><w:bCs/>';
    if (fmt.i) s += '<w:i/><w:iCs/>';
    if (fmt.strike) s += '<w:strike/>';
    if (fmt.link || fmt.linkColor) s += '<w:color w:val="0563C1"/>';
    else if (fmt.code || fmt.color) s += '<w:color w:val="' + (fmt.code ? '000000' : fmt.color) + '"/>';
    else if (fmt.black) s += '<w:color w:val="000000"/>';
    var sz = 0;
    if (fmt.sz) sz = fmt.sz;
    else if (fmt.code && !fmt.codeBlock) sz = 20;
    else if (fmt.small) sz = 18;
    if (sz) s += '<w:sz w:val="' + sz + '"/><w:szCs w:val="' + sz + '"/>';
    if (fmt.mark) s += '<w:highlight w:val="yellow"/>';
    if (fmt.link || fmt.u) s += '<w:u w:val="single"/>';
    if (fmt.code && !fmt.codeBlock) s += '<w:shd w:val="clear" w:color="auto" w:fill="F2F2F2"/>';
    if (fmt.sup) s += '<w:vertAlign w:val="superscript"/>';
    else if (fmt.sub) s += '<w:vertAlign w:val="subscript"/>';
    return s ? '<w:rPr>' + s + '</w:rPr>' : '';
  }

  function runXml(text, fmt) {
    if (text == null || text === '') return '';
    return '<w:r>' + rPrXml(fmt) + '<w:t xml:space="preserve">' + escText(text) + '</w:t></w:r>';
  }

  /** Code block run: Consolas 9.5pt, black, independent of inline formatting. */
  function codeRunXml(text, isBlock) {
    if (text == null || text === '') return '';
    var sz = isBlock ? 19 : 20;
    return '<w:r><w:rPr><w:rFonts w:ascii="Consolas" w:hAnsi="Consolas" w:eastAsia="宋体" w:cs="Consolas"/><w:color w:val="000000"/><w:sz w:val="' + sz + '"/><w:szCs w:val="' + sz + '"/></w:rPr><w:t xml:space="preserve">' + escText(text) + '</w:t></w:r>';
  }

  /**
   * Inline builder for a single paragraph / list item / table cell.
   * Collapses HTML whitespace, keeps code literal, trims block edges and keeps one space around
   * inline objects (images, math, sub-builders) where the DOM had whitespace.
   */
  function InlineBuilder(ctx) {
    this.ctx = ctx;
    this.parts = [];
    this.hasContent = false;
    this.pendingSpace = false;
    this.imageCount = 0;
    this.mathCount = 0;
    this.breakCount = 0;
    this.textLen = 0;
  }

  InlineBuilder.prototype.text = function (raw, fmt) {
    var s = String(raw == null ? '' : raw).replace(/[ \t\r\n\f]+/g, ' ');
    if (!s) return;
    // HTML collapses whitespace across inline-element boundaries too: a space that ends one
    // text node and a space that starts the next one are ONE gap, not two.  pendingSpace holds
    // the gap until the next non-space content arrives.
    var lead = s.charAt(0) === ' ';
    var trail = s.charAt(s.length - 1) === ' ';
    var core = s;
    if (lead) core = core.slice(1);
    if (trail && core) core = core.slice(0, -1);
    if (lead && this.hasContent) this.pendingSpace = true;
    if (!core) return;
    if (this.pendingSpace && this.hasContent) { this.parts.push(runXml(' ', fmt)); this.textLen++; }
    this.pendingSpace = false;
    this.parts.push(runXml(core, fmt));
    this.hasContent = true;
    this.textLen += core.length;
    if (trail) this.pendingSpace = true;
  };

  /**
   * Inline code text: HTML collapses source whitespace everywhere except inside <code>, so
   * consecutive spaces there are significant and must be kept.  Only source newlines/tabs
   * (invalid inside an HTML text node's rendered code span) are folded to one space.
   */
  InlineBuilder.prototype.codeText = function (raw, fmt) {
    var s = String(raw == null ? '' : raw).replace(/\u00a0/g, ' ').replace(/[\r\n\t\f]+/g, ' ');
    if (!s) return;
    if (!this.hasContent) s = s.replace(/^ +/, '');
    if (!s) return;
    if (this.pendingSpace && this.hasContent && s.charAt(0) !== ' ') { this.parts.push(runXml(' ', fmt)); this.textLen++; }
    this.pendingSpace = false;
    this.parts.push(runXml(s, fmt));
    this.hasContent = true;
    this.textLen += s.length;
  };

  /**
   * Literal inline text with preserved spaces (raw text nodes in <code>, math fallbacks, etc.).
   * Newlines/tabs become spaces; leading/trailing runs are trimmed because some consumers ignore
   * the leading whitespace of a run.
   */
  InlineBuilder.prototype.literal = function (raw, fmt, variant) {
    var s = String(raw == null ? '' : raw).replace(/\u00a0/g, ' ').replace(/[\r\n\t\f]+/g, ' ');
    if (!s) return;
    var lead = /^ +/.exec(s);
    var trail = / +$/.exec(s);
    if (lead && lead[0].length === s.length) { this.pendingSpace = true; return; }
    var leadSp = lead ? lead[0] : '';
    var trailSp = trail ? trail[0] : '';
    var core = s.slice(leadSp.length, s.length - trailSp.length);
    var useLead = false;
    if (leadSp) {
      if (!this.hasContent) { /* block-start whitespace is dropped */ }
      else if (this.pendingSpace || trailSp) useLead = true; // gap or double space: preserve at least one leading space
      else useLead = leadSp.length >= 2;                     // significant indentation immediately after text
    } else if (this.pendingSpace && this.hasContent) {
      // the gap comes from preceding whitespace, but this literal has no leading space of its own
      this.parts.push(variant === 'code' ? codeRunXml(' ', false) : runXml(' ', fmt));
    }
    if (useLead) { this.parts.push(variant === 'code' ? codeRunXml(leadSp, false) : runXml(leadSp, fmt)); }
    this.pendingSpace = false;
    this.parts.push(variant === 'code' ? codeRunXml(core, false) : runXml(core, fmt));
    this.hasContent = true;
    this.textLen += leadSp.length + core.length;
    if (trailSp) this.pendingSpace = true;
  };

  InlineBuilder.prototype.code = function (raw, fmt) { this.literal(raw, fmt, 'code'); };
  InlineBuilder.prototype.rawText = function (raw, fmt) { this.literal(raw, fmt, 'raw'); };

  /** Append a raw XML object (image drawing, inline math) inside the run sequence. */
  InlineBuilder.prototype.object = function (xml, kind) {
    if (!xml) return;
    if (this.pendingSpace && this.hasContent) { this.parts.push(runXml(' ', {})); }
    this.pendingSpace = false;
    this.parts.push(xml);
    this.hasContent = true;
    if (kind === 'image') this.imageCount++;
    else if (kind === 'math') this.mathCount++;
  };

  InlineBuilder.prototype.br = function () {
    this.pendingSpace = false;
    this.parts.push('<w:r><w:br/></w:r>');
    this.hasContent = true;
    this.breakCount++;
  };

  InlineBuilder.prototype.isEmpty = function () {
    return !this.hasContent && this.parts.length === 0;
  };

  InlineBuilder.prototype.out = function () { return this.parts.join(''); };


  /* ================================================================== *
   * 5. Image preparation (data URLs, rasterisation, relationships, sizing)
   * ================================================================== */

  var DIRECT_MIME = { 'image/png': 'png', 'image/jpeg': 'jpeg', 'image/jpg': 'jpeg', 'image/gif': 'gif', 'image/pjpeg': 'jpeg' };

  function normalizeMime(m) {
    m = String(m || '').toLowerCase().split(';')[0].trim();
    if (m === 'image/jpg' || m === 'image/pjpeg') m = 'image/jpeg';
    return m;
  }

  function addRel(state, type, target, external) {
    var id = 'rId' + state.nextRelId++;
    state.rels.push({ id: id, type: type, target: target, external: !!external });
    return id;
  }

  function parseDataUrl(src) {
    var m = /^data:([^,]*),([\s\S]*)$/i.exec(src);
    if (!m) return null;
    var meta = m[1] || '';
    var isB64 = /;base64\s*$/i.test(meta);
    var mime = normalizeMime(meta.split(';')[0]) || 'text/plain';
    try {
      var bytes;
      if (isB64) {
        var bin = global.atob(m[2]);
        bytes = new Uint8Array(bin.length);
        for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      } else {
        bytes = utf8Bytes(decodeURIComponent(m[2]));
      }
      return { mime: mime, bytes: bytes };
    } catch (err) { return null; }
  }

  /** Dimensions from raw PNG/GIF/JPEG headers (no decoding needed). */
  function imageDimsFromBytes(bytes, mime) {
    try {
      if (mime === 'image/png') {
        if (bytes.length >= 24 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4E && bytes[3] === 0x47) {
          var dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
          var w = dv.getUint32(16, false), h = dv.getUint32(20, false);
          if (w > 0 && h > 0) return { width: w, height: h };
        }
      } else if (mime === 'image/gif') {
        if (bytes.length >= 10 && bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46) {
          var gw = bytes[6] | (bytes[7] << 8), gh = bytes[8] | (bytes[9] << 8);
          if (gw > 0 && gh > 0) return { width: gw, height: gh };
        }
      } else if (mime === 'image/jpeg') {
        var i = 2;
        while (i + 9 < bytes.length) {
          if (bytes[i] !== 0xFF) { i++; continue; }
          var marker = bytes[i + 1];
          if (marker === 0xFF) { i++; continue; }
          if (marker === 0xD8 || marker === 0x01 || (marker >= 0xD0 && marker <= 0xD7)) { i += 2; continue; }
          if (marker === 0xD9 || marker === 0xDA) break;
          var len = (bytes[i + 2] << 8) | bytes[i + 3];
          if (len < 2) break;
          if ((marker >= 0xC0 && marker <= 0xC3) || (marker >= 0xC5 && marker <= 0xC7) || (marker >= 0xC9 && marker <= 0xCB) || (marker >= 0xCD && marker <= 0xCF)) {
            var jh = (bytes[i + 5] << 8) | bytes[i + 6];
            var jw = (bytes[i + 7] << 8) | bytes[i + 8];
            if (jw > 0 && jh > 0) return { width: jw, height: jh };
          }
          i += 2 + len;
        }
      }
    } catch (err) { /* ignore malformed headers */ }
    return null;
  }

  function sniffImage(bytes) {
    if (!bytes || bytes.length < 8) return null;
    var png = imageDimsFromBytes(bytes, 'image/png');
    if (png) return { mime: 'image/png', ext: 'png', width: png.width, height: png.height };
    var gif = imageDimsFromBytes(bytes, 'image/gif');
    if (gif) return { mime: 'image/gif', ext: 'gif', width: gif.width, height: gif.height };
    var jpg = imageDimsFromBytes(bytes, 'image/jpeg');
    if (jpg) return { mime: 'image/jpeg', ext: 'jpeg', width: jpg.width, height: jpg.height };
    return null;
  }

  function domImageDims(img) {
    try {
      if (img && img.complete && img.naturalWidth > 0 && img.naturalHeight > 0) {
        return { width: img.naturalWidth, height: img.naturalHeight };
      }
    } catch (err) { /* ignore */ }
    return null;
  }

  function loadImageElement(src) {
    return new Promise(function (resolve, reject) {
      var img = new global.Image();
      var settled = false;
      var timer = global.setTimeout(function () {
        if (settled) return;
        settled = true;
        reject(new Error('image load timeout'));
      }, 15000);
      img.onload = function () {
        if (settled) return;
        settled = true;
        global.clearTimeout(timer);
        resolve({ img: img, width: img.naturalWidth || img.width || 0, height: img.naturalHeight || img.height || 0 });
      };
      img.onerror = function () {
        if (settled) return;
        settled = true;
        global.clearTimeout(timer);
        reject(new Error('image load failed'));
      };
      img.src = src;
    });
  }

  /** Draw any image the browser can decode into a PNG data URL (webp, bmp, avif, svg, blob, http...). */
  async function rasteriseToPng(src, knownDims) {
    var loaded = await loadImageElement(src);
    var w = loaded.width || (knownDims && knownDims.width) || 0;
    var h = loaded.height || (knownDims && knownDims.height) || 0;
    if (!(w > 0) || !(h > 0)) throw new Error('image has no dimensions');
    var scale = Math.min(1, 2400 / w, 8000 / h);
    var cw = Math.max(1, Math.round(w * scale));
    var ch = Math.max(1, Math.round(h * scale));
    var canvas = global.document.createElement('canvas');
    canvas.width = cw;
    canvas.height = ch;
    var c2d = canvas.getContext('2d');
    if (!c2d) throw new Error('canvas unavailable');
    c2d.drawImage(loaded.img, 0, 0, cw, ch);
    var dataUrl = canvas.toDataURL('image/png');
    var parsed = parseDataUrl(dataUrl);
    if (!parsed || !parsed.bytes.length) throw new Error('canvas export failed');
    return { mime: 'image/png', ext: 'png', bytes: parsed.bytes, width: w, height: h, key: dataUrl };
  }

  async function fetchBytes(url) {
    var resp = await global.fetch(url);
    if (!resp || !resp.ok) throw new Error('fetch failed');
    return new Uint8Array(await resp.arrayBuffer());
  }

  function fitImageEmu(widthPx, heightPx) {
    var w = Math.max(1, Number(widthPx) || 1);
    var h = Math.max(1, Number(heightPx) || 1);
    var cx = w * EMU_PER_PX;
    var cy = h * EMU_PER_PX;
    var scale = Math.min(1, MAX_IMAGE_W_EMU / cx, MAX_IMAGE_H_EMU / cy);
    cx = Math.max(1, Math.round(cx * scale));
    cy = Math.max(1, Math.round(cy * scale));
    return { cx: cx, cy: cy };
  }

  /**
   * Resolve one <img>: the bytes are embedded as-is for PNG/JPEG/GIF data URLs; everything else is
   * rasterised through a canvas to PNG.  Failures become the placeholder text at render time.
   */
  async function prepareImage(img, state) {
    try {
      var src = (img.getAttribute('src') || '').trim();
      if (!src) {
        state.imageInfo.set(img, { kind: 'placeholder' });
        addWarning(state, i18nText('有图片缺少地址，已输出“{placeholder}”占位文本', { placeholder: i18nText('[图片无法显示]') }));
        return;
      }
      if (state.mediaBySrc.has(src)) {
        state.imageInfo.set(img, state.mediaBySrc.get(src));
        return;
      }
      var info = null;
      if (/^data:/i.test(src)) {
        var parsed = parseDataUrl(src);
        if (!parsed || !parsed.bytes.length) throw new Error('data url decode failed');
        var ext = DIRECT_MIME[parsed.mime];
        if (ext) {
          var dims = imageDimsFromBytes(parsed.bytes, parsed.mime) || domImageDims(img);
          if (!dims) {
            try {
              var ld = await loadImageElement(src);
              dims = { width: ld.width, height: ld.height };
            } catch (e) { dims = null; }
          }
          if (!dims || !(dims.width > 0) || !(dims.height > 0)) throw new Error('image has no dimensions');
          info = { mime: parsed.mime, ext: ext, bytes: parsed.bytes, width: dims.width, height: dims.height, key: src };
        } else {
          var ras = await rasteriseToPng(src, domImageDims(img));
          info = { mime: ras.mime, ext: ras.ext, bytes: ras.bytes, width: ras.width, height: ras.height, key: ras.key, dedupeOriginal: src };
        }
      } else if (/^blob:/i.test(src)) {
        var bbytes = await fetchBytes(src);
        var sniff = sniffImage(bbytes);
        if (sniff) info = { mime: sniff.mime, ext: sniff.ext, bytes: bbytes, width: sniff.width, height: sniff.height, key: src };
        else info = await rasteriseToPng(src, domImageDims(img));
      } else {
        // http(s)/relative URLs are normally removed by the host before build(); rasterise if still reachable.
        var ras2 = await rasteriseToPng(src, domImageDims(img));
        info = { mime: ras2.mime, ext: ras2.ext, bytes: ras2.bytes, width: ras2.width, height: ras2.height, key: ras2.key, dedupeOriginal: src };
      }
      if (!info || !info.bytes || !info.bytes.length) throw new Error('empty image');
      var dedupeKey = info.dedupeOriginal || info.key || src;
      if (state.mediaByKey.has(dedupeKey)) {
        var reuse = state.mediaByKey.get(dedupeKey);
        state.imageInfo.set(img, reuse);
        state.mediaBySrc.set(src, reuse);
        return;
      }
      if (info.key && info.key !== dedupeKey && state.mediaByKey.has(info.key)) {
        var reuse2 = state.mediaByKey.get(info.key);
        state.imageInfo.set(img, reuse2);
        state.mediaBySrc.set(src, reuse2);
        return;
      }
      var filename = 'image' + (state.media.length + 1) + '.' + info.ext;
      var rId = addRel(state, REL.image, 'media/' + filename, false);
      var fitted = fitImageEmu(info.width, info.height);
      var media = {
        name: filename, mime: info.mime, ext: info.ext, bytes: info.bytes, rId: rId,
        width: info.width, height: info.height, cx: fitted.cx, cy: fitted.cy
      };
      state.media.push(media);
      state.mediaByKey.set(dedupeKey, media);
      if (info.key) state.mediaByKey.set(info.key, media);
      state.imageInfo.set(img, media);
      state.mediaBySrc.set(src, media);
    } catch (err) {
      addWarning(state, i18nText('有图片无法读取或解码，已输出“{placeholder}”占位文本', { placeholder: i18nText('[图片无法显示]') }));
      state.imageInfo.set(img, { kind: 'placeholder' });
    }
  }

  /** True when the element itself or one of its ancestors (down to the article) must be skipped. */
  function isSkippedForPrepass(el, stopAt) {
    var node = el;
    while (node && node.nodeType === 1) {
      if (shouldSkipElement(node)) return true;
      if (node === stopAt) break;
      node = node.parentElement;
    }
    return false;
  }

  async function prepareImages(article, state) {
    var all;
    try { all = article.querySelectorAll('img'); } catch (e) { return; }
    var pending = [];
    for (var i = 0; i < all.length; i++) {
      var img = all[i];
      if (img.classList && img.classList.contains('image-placeholder')) {
        state.imageInfo.set(img, { kind: 'placeholder' });
        continue;
      }
      if (isSkippedForPrepass(img, article)) continue;
      if (img.closest && img.closest('.katex-html, .katex-mathml')) continue;
      pending.push(img);
    }
    var pos = 0;
    async function worker() {
      while (pos < pending.length) {
        var cur = pending[pos++];
        await prepareImage(cur, state);
      }
    }
    var workers = [];
    var n = Math.min(4, pending.length);
    for (var k = 0; k < n; k++) workers.push(worker());
    await Promise.all(workers);
  }

  /** <w:drawing> run (inline picture).  `media` comes from prepareImage, alt is a plain string. */
  function drawingRunXml(state, media, alt, fmt) {
    var docId = state.nextDocPrId++;
    var name = 'Picture ' + docId;
    var descr = escAttr(alt || media.name);
    return '<w:r>' + (fmt && fmt.link ? '<w:rPr><w:rStyle w:val="Hyperlink"/></w:rPr>' : '') +
      '<w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0">' +
      '<wp:extent cx="' + media.cx + '" cy="' + media.cy + '"/>' +
      '<wp:effectExtent l="0" t="0" r="0" b="0"/>' +
      '<wp:docPr id="' + docId + '" name="' + name + '" descr="' + descr + '"/>' +
      '<wp:cNvGraphicFramePr><a:graphicFrameLocks xmlns:a="' + NS.a + '" noChangeAspect="1"/></wp:cNvGraphicFramePr>' +
      '<a:graphic xmlns:a="' + NS.a + '"><a:graphicData uri="' + NS.pic + '">' +
      '<pic:pic xmlns:pic="' + NS.pic + '">' +
      '<pic:nvPicPr><pic:cNvPr id="' + docId + '" name="' + escAttr(media.name) + '"/><pic:cNvPicPr/></pic:nvPicPr>' +
      '<pic:blipFill><a:blip r:embed="' + media.rId + '"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>' +
      '<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="' + media.cx + '" cy="' + media.cy + '"/></a:xfrm>' +
      '<a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr>' +
      '</pic:pic></a:graphicData></a:graphic>' +
      '</wp:inline></w:drawing></w:r>';
  }

  /* ================================================================== *
   * 6. Math (KaTeX MathML -> OMML via window.QuilldoveMathOmml)
   * ================================================================== */

  /** Defensive validation: accept only a lone <m:oMath> / <m:oMathPara> element (namespace m = OMML). */
  function validateOmml(raw) {
    if (typeof raw !== 'string') return null;
    var s = raw.trim();
    if (!s || s.length > 2000000) return null;
    if (!/^<(?:m:)?oMath(?:Para)?[\s>]/.test(s)) return null;
    if (/script|javascript:|<!DOCTYPE|<!ENTITY/i.test(s)) return null;
    var doc = null;
    try {
      doc = new global.DOMParser().parseFromString(
        '<q:root xmlns:q="urn:quilldove:omml-check" xmlns:m="' + NS.m + '" xmlns:w="' + NS.w + '">' + s + '</q:root>',
        'application/xml'
      );
    } catch (e) { return null; }
    if (!doc || doc.getElementsByTagName('parsererror').length > 0) return null;
    var root = doc.documentElement;
    if (!root || root.localName !== 'root') return null;
    var kids = [];
    for (var i = 0; i < root.childNodes.length; i++) {
      var n = root.childNodes[i];
      if (n.nodeType === 1) kids.push(n);
      else if (n.nodeType === 3 && /\S/.test(n.nodeValue || '')) return null;
    }
    if (kids.length !== 1) return null;
    var el = kids[0];
    if (el.namespaceURI !== NS.m) return null;
    if ((el.localName !== 'oMath' && el.localName !== 'oMathPara') || el.prefix !== 'm') return null;
    if (el.getElementsByTagNameNS('*', 'script').length > 0) return null;
    return s;
  }

  function mathToOmml(host) {
    var mathEl = null;
    if (host) {
      if (host.tagName === 'MATH') mathEl = host;
      else if (host.querySelector) mathEl = host.querySelector('.katex-mathml math') || host.querySelector('math');
    }
    var tex = '';
    if (mathEl) {
      var ann = null;
      try { ann = mathEl.querySelector('annotation[encoding="application/x-tex"]'); } catch (e) { ann = null; }
      if (!ann) {
        try {
          var all = mathEl.getElementsByTagName('annotation');
          for (var i = 0; i < all.length; i++) {
            if (/tex/i.test(all[i].getAttribute('encoding') || '')) { ann = all[i]; break; }
          }
        } catch (e2) { ann = null; }
      }
      if (ann) tex = String(ann.textContent || '');
      if (!tex && host && host.querySelector) {
        var a2 = host.querySelector('annotation[encoding="application/x-tex"]');
        if (a2) tex = String(a2.textContent || '');
      }
      var api = global.QuilldoveMathOmml;
      if (api && typeof api.mathmlToOmmlString === 'function') {
        try {
          var raw = api.mathmlToOmmlString(mathEl);
          var clean = validateOmml(raw);
          if (clean) return { omml: clean, tex: tex };
        } catch (err) { /* fall back to TeX text */ }
      }
      return { tex: String(tex || '').replace(/\s+/g, ' ').trim() };
    }
    if (host && host.textContent) tex = String(host.textContent || '');
    return { tex: String(tex || '').replace(/\s+/g, ' ').trim() };
  }


  /* ================================================================== *
   * 7. Inline walking
   * ================================================================== */

  function shouldSkipElement(el) {
    if (!el || el.nodeType !== 1) return false;
    var tag = el.tagName;
    if (SKIP_TAGS[tag]) return true;
    if (el.hidden) return true;
    if (el.getAttribute && el.getAttribute('aria-hidden') === 'true') return true;
    var st = el.style;
    if (st && (st.display === 'none' || st.visibility === 'hidden')) return true;
    var cls = el.classList;
    if (!cls) return false;
    if (cls.contains('katex-html')) return true;
    if (cls.contains('code-block-head')) return true;
    return false;
  }

  function hasClass(el, name) {
    return !!(el && el.classList && el.classList.contains(name));
  }

  function isDisplayMathEl(el) {
    return !!(el && (hasClass(el, 'katex-display') || hasClass(el, 'math-block')));
  }

  function isKatexInline(el) {
    return !!(el && (hasClass(el, 'katex') || hasClass(el, 'katex-error')));
  }

  function isMathContainer(el) {
    if (!el || el.nodeType !== 1) return false;
    return isDisplayMathEl(el) || isKatexInline(el) || el.tagName === 'MATH';
  }

  function ensureInlineMath(omml) {
    if (typeof omml !== 'string') return '';
    if (/^<m:oMath[\s>]/.test(omml)) return omml;
    var m = /^<m:oMathPara[^>]*>([\s\S]*)<\/m:oMathPara>$/.exec(omml);
    if (m && /^<m:oMath[\s>]/.test(m[1])) return m[1];
    return '';
  }

  function emitMathInline(el, b, ctx, fmt) {
    var st = ctx.state;
    var r = mathToOmml(el);
    var inline = r.omml ? ensureInlineMath(r.omml) : '';
    if (inline) {
      b.object(inline, 'math');
      st.stats.inlineMath++;
      return;
    }
    st.stats.mathFallback++;
    var tex = r.tex || '';
    if (tex) b.rawText('$' + tex + '$', fmt);
    else b.rawText(i18nText('[公式]'), fmt);
  }

  function placeholderStyle(fmt) {
    var pf = fmtCopy(fmt);
    pf.i = true;
    pf.color = '808080';
    pf.link = false;
    pf.linkColor = false;
    pf.u = false;
    pf.code = false;
    pf.codeBlock = false;
    pf.mark = false;
    return pf;
  }

  function emitInlineImage(el, b, ctx, fmt) {
    var st = ctx.state;
    var info = st.imageInfo.get(el);
    if (!info || info.kind === 'placeholder' || !info.rId) {
      st.stats.placeholders++;
      b.rawText(i18nText('[图片无法显示]'), placeholderStyle(fmt));
      return;
    }
    var alt = el.getAttribute('alt') || '';
    var linkStyle = fmt && fmt.link ? { link: true } : null;
    b.object(drawingRunXml(st, info, alt, linkStyle), 'image');
    st.stats.images++;
  }

  /**
   * <a>: external http/https/mailto links become w:hyperlink with a relationship; anchors,
   * javascript:, file:, footnote refs/backrefs etc. degrade to plain formatted text.
   */
  function walkAnchor(el, b, ctx, fmt) {
    var st = ctx.state;
    var href = (el.getAttribute('href') || '').trim();
    var nf = fmtCopy(fmt);
    nf.link = true;
    nf.u = true;

    // Link whose only content is an image: the drawing run itself carries the hyperlink style.
    var realKids = [];
    for (var i = 0; i < el.childNodes.length; i++) {
      var k = el.childNodes[i];
      if (k.nodeType === 3 && !/\S/.test(k.nodeValue || '')) continue;
      if (k.nodeType === 1 && shouldSkipElement(k)) continue;
      realKids.push(k);
    }
    var imageOnly = realKids.length === 1 && realKids[0].nodeType === 1 && realKids[0].tagName === 'IMG';

    var kind = 'none';
    var url = '';
    if (/^https?:\/\//i.test(href)) { kind = 'external'; url = href; }
    else if (/^mailto:/i.test(href)) { kind = 'external'; url = href; }
    else if (/^#/.test(href) || /^javascript:/i.test(href) || href === '') { kind = 'anchor'; }
    else { kind = 'other'; }

    if (kind === 'external') {
      var target = url.replace(/[\u0000-\u001F\u007F]/g, '').trim();
      if (!target) { kind = 'anchor'; }
      else {
        var rId = addRel(st, REL.hyperlink, target, true);
        var saved = { link: fmt.link, u: fmt.u, linkColor: fmt.linkColor };
        fmt.link = true; fmt.u = true; fmt.linkColor = true;
        if (imageOnly) {
          // Image-only link: wrap the drawing run(s) in the hyperlink element.
          var imgSub = new InlineBuilder(ctx);
          walkInlineNode(realKids[0], imgSub, ctx, fmt);
          if (imgSub.hasContent) {
            b.object('<w:hyperlink r:id="' + rId + '" w:history="1">' + imgSub.out() + '</w:hyperlink>', 'image');
            st.stats.hyperlinks++;
          }
        } else {
          var sub = new InlineBuilder(ctx);
          walkInline(el.childNodes, sub, ctx, fmt);
          if (sub.hasContent) {
            if (b.pendingSpace && b.hasContent) { b.parts.push(runXml(' ', fmt)); b.textLen++; }
            b.pendingSpace = false;
            b.parts.push('<w:hyperlink r:id="' + rId + '" w:history="1">' + sub.out() + '</w:hyperlink>');
            b.hasContent = true;
            b.pendingSpace = sub.pendingSpace;
            b.textLen += sub.textLen;
            b.imageCount += sub.imageCount;
            b.mathCount += sub.mathCount;
            b.breakCount += sub.breakCount;
            st.stats.hyperlinks++;
          }
        }
        fmt.link = saved.link; fmt.u = saved.u; fmt.linkColor = saved.linkColor;
        return;
      }
    }
    // Degraded link: formatted text only, no relationship.
    if (kind === 'anchor' || kind === 'other') st.stats.skippedLinks++;
    var sub2 = new InlineBuilder(ctx);
    walkInline(el.childNodes, sub2, ctx, fmt);
    if (sub2.hasContent) {
      if (b.pendingSpace && b.hasContent) { b.parts.push(runXml(' ', fmt)); b.textLen++; }
      b.pendingSpace = false;
      b.parts.push(sub2.out());
      b.hasContent = true;
      b.pendingSpace = sub2.pendingSpace;
      b.textLen += sub2.textLen;
      b.imageCount += sub2.imageCount;
      b.mathCount += sub2.mathCount;
      b.breakCount += sub2.breakCount;
    }
  }

  function walkInline(nodes, b, ctx, fmt) {
    if (!nodes) return;
    for (var i = 0; i < nodes.length; i++) walkInlineNode(nodes[i], b, ctx, fmt);
  }

  function walkInlineNode(node, b, ctx, fmt) {
    if (!node) return;
    if (node.nodeType === 3) {
      b.text(node.nodeValue, fmt);
      return;
    }
    if (node.nodeType !== 1) return;
    var el = node;
    if (shouldSkipElement(el)) return;
    var cls = el.classList;
    var tag = el.tagName;

    if (fmt.skipTaskGlyph && cls && (cls.contains('doc-task-glyph') || cls.contains('task-checkbox'))) return;

    if (tag === 'BR') { b.br(); return; }

    if (tag === 'IMG') { emitInlineImage(el, b, ctx, fmt); return; }

    if (cls && cls.contains('image-missing')) {
      ctx.state.stats.placeholders++;
      b.rawText(i18nText('[图片无法显示]'), placeholderStyle(fmt));
      return;
    }

    if (tag === 'MATH') {
      emitMathInline(el, b, ctx, fmt);
      return;
    }

    if (isDisplayMathEl(el)) {
      // A display formula encountered inside an inline flow: render it as its own block.
      emitDisplayMathBlock(el, ctx);
      return;
    }

    if (cls && cls.contains('katex-error')) {
      b.rawText(el.textContent || '', fmt);
      return;
    }

    if (cls && cls.contains('katex')) {
      emitMathInline(el, b, ctx, fmt);
      return;
    }

    if (cls && (cls.contains('doc-task-glyph') || cls.contains('task-checkbox'))) return;

    if (tag === 'A') { walkAnchor(el, b, ctx, fmt); return; }

    if (tag === 'CODE') {
      var cf = fmtCopy(fmt);
      cf.code = true;
      cf.sz = 20;
      cf.codeBlock = false;
      // An inline <code> keeps its internal runs of spaces (HTML whitespace collapsing does not
      // apply inside it).  Syntax-highlight spans do not occur here; if any wrapper exists its
      // textContent is still the exact literal code the reader sees.
      b.codeText(el.textContent || '', cf);
      return;
    }
    if (tag === 'KBD' || tag === 'SAMP' || tag === 'TT') {
      var kf = fmtCopy(fmt);
      kf.code = true;
      kf.sz = 20;
      walkInline(el.childNodes, b, ctx, kf);
      return;
    }

    var nf = fmtCopy(fmt);
    if (tag === 'STRONG' || tag === 'B' || tag === 'BD') nf.b = true;
    else if (tag === 'EM' || tag === 'I' || tag === 'CITE' || tag === 'VAR' || tag === 'DFN') nf.i = true;
    else if (tag === 'DEL' || tag === 'S' || tag === 'STRIKE') nf.strike = true;
    else if (tag === 'U' || tag === 'INS') nf.u = true;
    else if (tag === 'SUP') nf.sup = true;
    else if (tag === 'SUB') nf.sub = true;
    else if (tag === 'MARK') nf.mark = true;
    else if (tag === 'SMALL') nf.small = true;

    walkInline(el.childNodes, b, ctx, nf);
  }

  /* ---------------- inline-only detection / plain-text helpers ---------------- */

  /** True if `el` has no block-level descendants (ignoring svg/script/etc.). */
  function hasBlockDescendant(el, ctx) {
    var stack = [];
    for (var i = el.childNodes.length - 1; i >= 0; i--) stack.push(el.childNodes[i]);
    while (stack.length) {
      var n = stack.pop();
      if (n.nodeType !== 1) continue;
      if (shouldSkipElement(n)) continue;
      if (hasClass(n, 'image-missing')) continue;
      if (isDisplayMathEl(n)) return true;
      if (isBlockElement(n, ctx)) return true;
      for (var j = n.childNodes.length - 1; j >= 0; j--) stack.push(n.childNodes[j]);
    }
    return false;
  }

  function isBlockElement(el, ctx) {
    if (!el || el.nodeType !== 1) return false;
    if (shouldSkipElement(el)) return false;
    if (hasClass(el, 'image-missing')) return true;
    if (isDisplayMathEl(el)) return true;
    if (el.tagName === 'PRE' || el.tagName === 'TABLE' || el.tagName === 'HR' || el.tagName === 'UL' || el.tagName === 'OL' || el.tagName === 'BLOCKQUOTE' || el.tagName === 'FIGURE' || el.tagName === 'DETAILS' || el.tagName === 'DL') return true;
    return !!BLOCK_TAGS[el.tagName];
  }

  function isInlineOnly(el, ctx) {
    if (el.tagName === 'A' || el.tagName === 'IMG' || el.tagName === 'BR' || el.tagName === 'CODE') return true;
    if (hasClass(el, 'image-missing')) return false; // block placeholder by default
    if (el.tagName === 'P') return !hasBlockDescendant(el, ctx);
    if (el.tagName === 'H1' || el.tagName === 'H2' || el.tagName === 'H3' || el.tagName === 'H4' || el.tagName === 'H5' || el.tagName === 'H6') return !hasBlockDescendant(el, ctx);
    return !hasBlockDescendant(el, ctx);
  }

  /** Collect visible text incl. math TeX / image alt for accessibility-like labels. */
  function visibleText(el, ctx) {
    if (!el) return '';
    if (el.nodeType === 3) return el.nodeValue || '';
    if (el.nodeType !== 1) return '';
    if (shouldSkipElement(el)) return '';
    if (el.tagName === 'IMG') return el.getAttribute('alt') || '';
    if (hasClass(el, 'katex') || el.tagName === 'MATH') {
      var r = mathToOmml(el);
      return r.tex ? '$' + r.tex + '$' : (el.textContent || '');
    }
    if (el.tagName === 'BR') return ' ';
    var out = '';
    for (var i = 0; i < el.childNodes.length; i++) out += visibleText(el.childNodes[i], ctx);
    return out;
  }

  function normLabel(s) {
    return String(s || '').replace(/\s+/g, ' ').trim().toLowerCase();
  }

  function isHeadingAlignedWithTitle(el, ctx) {
    if (!el || el.tagName !== 'H1') return false;
    var a = normLabel(visibleText(el, ctx));
    if (!a || !ctx.titleNorm) return false;
    return a === ctx.titleNorm;
  }

  /** Direct / own (not inside nested ul/ol) descendant lookup. */
  function findOwnDescendant(li, predicate) {
    var stack = [];
    for (var i = li.childNodes.length - 1; i >= 0; i--) {
      var ch = li.childNodes[i];
      if (ch.nodeType === 1 && (ch.tagName === 'UL' || ch.tagName === 'OL')) continue;
      stack.push(ch);
    }
    while (stack.length) {
      var node = stack.pop();
      if (node.nodeType !== 1) continue;
      if (predicate(node)) return node;
      for (var j = node.childNodes.length - 1; j >= 0; j--) {
        var c = node.childNodes[j];
        if (c.nodeType === 1 && (c.tagName === 'UL' || c.tagName === 'OL')) continue;
        stack.push(c);
      }
    }
    return null;
  }

  function ownChildLists(li) {
    var lists = [];
    for (var i = 0; i < li.childNodes.length; i++) {
      var n = li.childNodes[i];
      if (n.nodeType === 1 && (n.tagName === 'UL' || n.tagName === 'OL')) lists.push(n);
    }
    return lists;
  }

  function firstOwnText(li) {
    // text before any nested list, in document order
    var stack = [];
    for (var i = li.childNodes.length - 1; i >= 0; i--) {
      var ch = li.childNodes[i];
      if (ch.nodeType === 1 && (ch.tagName === 'UL' || ch.tagName === 'OL')) continue;
      stack.push(ch);
    }
    var text = '';
    while (stack.length) {
      var n = stack.pop();
      if (n.nodeType === 3) { if (/\S/.test(n.nodeValue || '')) return text + n.nodeValue; text += n.nodeValue || ''; }
      else if (n.nodeType === 1 && !shouldSkipElement(n) && n.tagName !== 'IMG') {
        for (var j = n.childNodes.length - 1; j >= 0; j--) stack.push(n.childNodes[j]);
      }
    }
    return text;
  }

  var TASK_GLYPH_RE = /^\s*([☑☐✓✔√■☒])\s*/;

  function getTaskInfo(li) {
    var glyph = findOwnDescendant(li, function (el) { return hasClass(el, 'doc-task-glyph'); });
    if (glyph) {
      var gt = String(glyph.textContent || '');
      var checkedG = /[☑✓✔√■☒]/.test(gt);
      return { checked: checkedG, prefix: checkedG ? '☑ ' : '☐ ', skipGlyph: true };
    }
    var cb = findOwnDescendant(li, function (el) { return hasClass(el, 'task-checkbox'); });
    if (cb) {
      var ct = String(cb.textContent || '');
      var checkedC = hasClass(cb, 'checked') || /[☑✓✔√■☒]/.test(ct);
      return { checked: checkedC, prefix: checkedC ? '☑ ' : '☐ ', skipGlyph: true };
    }
    var txt = firstOwnText(li);
    var m = TASK_GLYPH_RE.exec(txt);
    if (m) {
      var checkedR = m[1] !== '☐';
      return { checked: checkedR, prefix: '', skipGlyph: false, alreadyText: true };
    }
    return null;
  }


  /* ================================================================== *
   * 8. Paragraph helpers & block walking
   * ================================================================== */

  function pPrXml(props) {
    if (!props) return '';
    var p = props;
    var s = '';
    if (p.style) s += '<w:pStyle w:val="' + p.style + '"/>';
    if (p.keepNext) s += '<w:keepNext/>';
    if (p.keepLines) s += '<w:keepLines/>';
    if (p.pageBreakBefore) s += '<w:pageBreakBefore/>';
    if (p.numPr) s += '<w:numPr><w:ilvl w:val="' + p.numPr.ilvl + '"/><w:numId w:val="' + p.numPr.numId + '"/></w:numPr>';
    if (p.border) s += p.border;
    if (p.shd) s += '<w:shd w:val="clear" w:color="auto" w:fill="' + p.shd + '"/>';
    if (p.spacing) {
      var sp = p.spacing;
      var attrs = '';
      if (sp.before != null) attrs += ' w:before="' + sp.before + '"';
      if (sp.after != null) attrs += ' w:after="' + sp.after + '"';
      if (sp.line != null) attrs += ' w:line="' + sp.line + '" w:lineRule="' + (sp.lineRule || 'auto') + '"';
      if (attrs) s += '<w:spacing' + attrs + '/>';
    }
    if (p.ind) {
      var ind = p.ind, ia = '';
      if (ind.left != null) ia += ' w:left="' + ind.left + '"';
      if (ind.right != null) ia += ' w:right="' + ind.right + '"';
      if (ind.firstLine != null) ia += ' w:firstLine="' + ind.firstLine + '"';
      if (ind.hanging != null) ia += ' w:hanging="' + ind.hanging + '"';
      if (ia) s += '<w:ind' + ia + '/>';
    }
    if (p.align) s += '<w:jc w:val="' + p.align + '"/>';
    if (p.outlineLvl != null) s += '<w:outlineLvl w:val="' + p.outlineLvl + '"/>';
    return s ? '<w:pPr>' + s + '</w:pPr>' : '';
  }

  function emitP(innerXml, props, ctx) {
    ctx.out.push('<w:p>' + pPrXml(props) + (innerXml || '') + '</w:p>');
    ctx.state.stats.paragraphs++;
  }

  function emitHeading(el, ctx, level) {
    var lv = Math.max(1, Math.min(6, level || 1));
    var b = new InlineBuilder(ctx);
    walkInline(el.childNodes, b, ctx, {});
    if (b.isEmpty()) return;
    emitP(b.out(), {
      style: 'Heading' + lv,
      keepNext: true,
      spacing: { before: HEADING_BEFORE[lv - 1], after: HEADING_AFTER[lv - 1], line: 360 },
      outlineLvl: lv - 1
    }, ctx);
  }

  function emitHr(el, ctx) {
    emitP('', {
      spacing: { before: 160, after: 160, line: 240, lineRule: 'auto' },
      border: '<w:pBdr><w:bottom w:val="single" w:sz="6" w:space="1" w:color="BFBFBF"/></w:pBdr>'
    }, ctx);
  }

  function emitParagraphFromInline(el, ctx, opts) {
    opts = opts || {};
    var fmt = ctx.baseFmt ? fmtCopy(ctx.baseFmt) : {};
    var b = new InlineBuilder(ctx);
    if (opts.prefix) b.rawText(opts.prefix, fmtCopy(fmt));
    walkInline(el.childNodes, b, ctx, fmt);
    if (!b.hasContent && b.parts.length === 0) return;
    if (!b.hasContent) return;
    var props = ctx.inCell
      ? { spacing: { before: 20, after: 20, line: 300, lineRule: 'auto' } }
      : { spacing: { before: 0, after: 120 } };
    emitP(b.out(), props, ctx);
  }

  function emitPlaceholderBlock(el, ctx) {
    var st = ctx.state;
    st.stats.placeholders++;
    var b = new InlineBuilder(ctx);
    var pstyle = { i: true, color: '808080' };
    b.rawText(i18nText('[图片无法显示]'), pstyle);
    emitP(b.out(), { align: 'center', spacing: { before: 120, after: 120 } }, ctx);
  }

  function emitDisplayMathBlock(el, ctx) {
    var st = ctx.state;
    var r = mathToOmml(el);
    if (r.omml) {
      var mathXml;
      if (/^<m:oMath[\s>]/.test(r.omml)) {
        mathXml = '<m:oMathPara><m:oMathParaPr><m:jc m:val="center"/></m:oMathParaPr>' + r.omml + '</m:oMathPara>';
      } else {
        mathXml = r.omml;
      }
      emitP(mathXml, { spacing: { before: 120, after: 120, line: 360 }, align: 'center', keepLines: true }, ctx);
      st.stats.displayMath++;
      return;
    }
    st.stats.mathFallback++;
    var tex = r.tex || '';
    var b = new InlineBuilder(ctx);
    b.rawText(tex ? '$$' + tex + '$$' : i18nText('[公式]'), {});
    emitP(b.out(), { align: 'center', spacing: { before: 120, after: 120, line: 360 } }, ctx);
  }

  /* ---------------- figure / caption / summary ---------------- */

  function emitCaption(el, ctx) {
    var b = new InlineBuilder(ctx);
    walkInline(el.childNodes, b, ctx, { i: true, color: '595959' });
    if (b.isEmpty()) return;
    emitP(b.out(), { align: 'center', spacing: { before: 60, after: 180 } }, ctx);
  }

  function emitFigure(el, ctx) {
    var cap = null;
    var main = [];
    for (var i = 0; i < el.childNodes.length; i++) {
      var n = el.childNodes[i];
      if (n.nodeType === 1 && n.tagName === 'FIGCAPTION') { cap = n; continue; }
      main.push(n);
    }
    var onlyInline = true;
    for (var j = 0; j < main.length; j++) {
      var m = main[j];
      if (m.nodeType === 1 && !shouldSkipElement(m) && isBlockElement(m, ctx)) { onlyInline = false; break; }
    }
    if (onlyInline) {
      var b = new InlineBuilder(ctx);
      walkInline(main, b, ctx, ctx.baseFmt ? fmtCopy(ctx.baseFmt) : {});
      if (b.hasContent) emitP(b.out(), { align: 'center', spacing: { before: 120, after: 120 } }, ctx);
    } else {
      walkFlowNodes(main, ctx);
    }
    if (cap) emitCaption(cap, ctx);
  }

  function emitSummaryParagraph(el, ctx) {
    var b = new InlineBuilder(ctx);
    walkInline(el.childNodes, b, ctx, { b: true });
    if (b.isEmpty()) return;
    emitP(b.out(), { spacing: { before: 120, after: 80 }, keepNext: true }, ctx);
  }

  /* ---------------- blockquote ---------------- */

  function insertPPrBefore(inner, xml, names) {
    var re = new RegExp('<w:(?:' + names.join('|') + ')[ />]');
    var m = re.exec(inner);
    if (m) return inner.slice(0, m.index) + xml + inner.slice(m.index);
    return inner + xml;
  }

  var QUOTE_BORDER = '<w:pBdr><w:left w:val="single" w:sz="18" w:space="10" w:color="BFBFBF"/></w:pBdr>';

  function addQuoteStyle(pXml) {
    if (pXml.indexOf('<w:p>') !== 0) return pXml;
    var rest = pXml.slice('<w:p>'.length);
    var m = /^<w:pPr>([\s\S]*?)<\/w:pPr>/.exec(rest);
    var inner = m ? m[1] : '';
    var body = m ? rest.slice(m[0].length) : rest;
    if (!/<w:pStyle /.test(inner)) inner = '<w:pStyle w:val="Quote"/>' + inner;
    if (!/<w:pBdr>/.test(inner)) {
      inner = insertPPrBefore(inner, QUOTE_BORDER, ['shd', 'tabs', 'suppressAutoHyphens', 'kinsoku', 'wordWrap', 'overflowPunct', 'topLinePunct', 'autoSpaceDE', 'autoSpaceDN', 'bidi', 'adjustRightInd', 'snapToGrid', 'spacing', 'ind', 'jc', 'outlineLvl', 'rPr', 'sectPr']);
    }
    if (!/<w:ind /.test(inner)) {
      inner = insertPPrBefore(inner, '<w:ind w:left="300" w:right="160"/>', ['contextualSpacing', 'mirrorIndents', 'suppressOverlap', 'jc', 'textDirection', 'textAlignment', 'textboxTightWrap', 'outlineLvl', 'rPr', 'sectPr']);
    }
    if (!/<w:spacing /.test(inner)) {
      inner = insertPPrBefore(inner, '<w:spacing w:before="80" w:after="80" w:line="360" w:lineRule="auto"/>', ['ind', 'contextualSpacing', 'mirrorIndents', 'suppressOverlap', 'jc', 'textDirection', 'textAlignment', 'textboxTightWrap', 'outlineLvl', 'rPr', 'sectPr']);
    }
    return '<w:p><w:pPr>' + inner + '</w:pPr>' + body;
  }

  function emitBlockquote(el, ctx) {
    var qctx = { state: ctx.state, out: [], baseFmt: ctx.baseFmt ? fmtCopy(ctx.baseFmt) : {}, inCell: !!ctx.inCell };
    walkFlowNodes(el.childNodes, qctx);
    if (!qctx.out.length) return;
    for (var i = 0; i < qctx.out.length; i++) {
      var piece = qctx.out[i];
      if (piece.indexOf('<w:p>') === 0) piece = addQuoteStyle(piece);
      ctx.out.push(piece);
    }
    ctx.state.stats.blockquotes++;
  }

  /* ---------------- code blocks ---------------- */

  function emitPre(el, ctx) {
    var st = ctx.state;
    var codeEl = null;
    for (var i = 0; i < el.childNodes.length; i++) {
      var n = el.childNodes[i];
      if (n.nodeType === 1 && (n.tagName === 'CODE' || n.tagName === 'KBD' || n.tagName === 'SAMP')) { codeEl = n; break; }
      if (n.nodeType === 3 && /\S/.test(n.nodeValue || '')) { codeEl = null; break; }
    }
    var text = (codeEl || el).textContent || '';
    text = text.replace(/\r\n?/g, '\n').replace(/\u00A0/g, ' ').replace(/[\u200B-\u200D\uFEFF]/g, '');
    text = text.replace(/^\n+/, '').replace(/\s+$/, '');
    if (!text) return;
    st.stats.codeBlocks++;
    var lines = text.split('\n');
    var props = {
      shd: 'F2F2F2',
      border: '<w:pBdr><w:top w:val="single" w:sz="6" w:space="4" w:color="D9D9D9"/><w:left w:val="single" w:sz="6" w:space="4" w:color="D9D9D9"/><w:bottom w:val="single" w:sz="6" w:space="4" w:color="D9D9D9"/><w:right w:val="single" w:sz="6" w:space="4" w:color="D9D9D9"/></w:pBdr>',
      spacing: { before: 100, after: 160, line: 260, lineRule: 'auto' },
      ind: { left: 160, right: 160 }
    };
    var rPr = '<w:rPr><w:rFonts w:ascii="Consolas" w:hAnsi="Consolas" w:eastAsia="宋体" w:cs="Consolas"/><w:color w:val="000000"/><w:sz w:val="19"/><w:szCs w:val="19"/></w:rPr>';
    var out = '<w:p>' + pPrXml(props) + '<w:r>' + rPr;
    out += '<w:t xml:space="preserve">' + escText(lines[0]) + '</w:t>';
    for (var li = 1; li < lines.length; li++) {
      out += '<w:br/>';
      if (lines[li] !== '') out += '<w:t xml:space="preserve">' + escText(lines[li]) + '</w:t>';
    }
    out += '</w:r></w:p>';
    ctx.out.push(out);
    st.stats.paragraphs++;
  }

  /* ---------------- lists ---------------- */

  function emitLi(li, ctx, level, ordered, numId) {
    var task = getTaskInfo(li);
    var baseFmt = ctx.baseFmt ? fmtCopy(ctx.baseFmt) : {};
    if (task) baseFmt.skipTaskGlyph = true;
    var st = ctx.state;
    if (task) st.stats.taskItems++;

    function firstProps() {
      if (task) return { spacing: { before: 0, after: 40 }, ind: { left: 420 + level * 420 } };
      return { numPr: { ilvl: Math.min(level, 8), numId: numId }, spacing: { before: 0, after: 40 } };
    }
    function restProps() {
      var p = { spacing: { before: 0, after: 40 } };
      if (task) p.ind = { left: 420 + level * 420 };
      else p.ind = { left: 420 * (level + 1) };
      return p;
    }
    function inlineFmt() {
      var f = fmtCopy(baseFmt);
      if (task) f.skipTaskGlyph = true;
      return f;
    }

    var b = new InlineBuilder(ctx);
    var first = true;
    var bodyStarted = false;
    var emittedAny = false;
    if (task && task.prefix && !task.alreadyText) { b.rawText(task.prefix, inlineFmt()); }

    function flush() {
      if (!b.hasContent && b.parts.length === 0) return;
      if (!b.hasContent) { b = new InlineBuilder(ctx); bodyStarted = false; return; }
      emitP(b.out(), first ? firstProps() : restProps(), ctx);
      first = false;
      emittedAny = true;
      b = new InlineBuilder(ctx);
      bodyStarted = false;
    }

    for (var i = 0; i < li.childNodes.length; i++) {
      var node = li.childNodes[i];
      if (node.nodeType === 3) {
        if (/\S/.test(node.nodeValue || '')) bodyStarted = true;
        b.text(node.nodeValue, inlineFmt());
        continue;
      }
      if (node.nodeType !== 1) continue;
      var el = node;
      if (shouldSkipElement(el)) continue;
      if (hasClass(el, 'doc-task-glyph') || hasClass(el, 'task-checkbox')) continue;

      if (el.tagName === 'UL' || el.tagName === 'OL') {
        flush();
        emitList(el, ctx, level + 1, el.tagName === 'OL');
        continue;
      }
      if (el.tagName === 'P') {
        if (!bodyStarted) {
          walkInline(el.childNodes, b, ctx, inlineFmt());
          bodyStarted = true;
        } else {
          flush();
          walkInline(el.childNodes, b, ctx, inlineFmt());
          bodyStarted = true;
        }
        continue;
      }
      if (isBlockElement(el, ctx)) {
        flush();
        walkBlock(el, ctx, null);
        continue;
      }
      walkInlineNode(el, b, ctx, inlineFmt());
      if (el.tagName === 'IMG' || el.tagName === 'BR' || isMathContainer(el) || hasClass(el, 'image-missing')) bodyStarted = true;
      else if (/\S/.test(el.textContent || '')) bodyStarted = true;
      else if ((el.textContent || '') === '') bodyStarted = true;
    }
    flush();
    if (task && !emittedAny) {
      var b2 = new InlineBuilder(ctx);
      b2.rawText(task.prefix && !task.alreadyText ? task.prefix : '☐ ', {});
      emitP(b2.out(), firstProps(), ctx);
    }
  }

  function emitList(el, ctx, level, parentOrdered) {
    var ordered = el.tagName === 'OL';
    var start = 1;
    if (ordered) {
      var sa = parseInt(el.getAttribute('start') || '1', 10);
      if (!isNaN(sa) && sa >= 0 && sa < 100000) start = sa;
    }
    var numId;
    if (ordered) {
      numId = ctx.state.nextNumId++;
      ctx.state.orderedNums.push({ numId: numId, ilvl: Math.min(level, 8), start: start });
    } else {
      numId = 1;
    }
    var items = [];
    for (var i = 0; i < el.childNodes.length; i++) {
      var n = el.childNodes[i];
      if (n.nodeType === 1 && n.tagName === 'LI' && !shouldSkipElement(n)) items.push(n);
    }
    for (var j = 0; j < items.length; j++) emitLi(items[j], ctx, level, ordered, numId);
  }

  function emitLooseLi(li, ctx) {
    var info = getTaskInfo(li);
    var b = new InlineBuilder(ctx);
    if (info && info.prefix && !info.alreadyText) b.rawText(info.prefix, {});
    else if (!info) b.rawText('• ', {});
    var fmt = info ? { skipTaskGlyph: true } : {};
    var nested = [];
    for (var i = 0; i < li.childNodes.length; i++) {
      var n = li.childNodes[i];
      if (n.nodeType === 1 && (n.tagName === 'UL' || n.tagName === 'OL')) { nested.push(n); continue; }
      walkInlineNode(n, b, ctx, fmt);
    }
    if (b.hasContent) emitP(b.out(), { ind: { left: 420, hanging: 300 }, spacing: { before: 40, after: 40 } }, ctx);
    for (var j = 0; j < nested.length; j++) emitList(nested[j], ctx, 1, nested[j].tagName === 'OL');
  }

  /* ---------------- tables ---------------- */

  function collectRows(table) {
    var rows = [];
    for (var i = 0; i < table.childNodes.length; i++) {
      var c = table.childNodes[i];
      if (c.nodeType !== 1) continue;
      if (c.tagName === 'TR') rows.push({ tr: c, header: false });
      else if (c.tagName === 'THEAD' || c.tagName === 'TBODY' || c.tagName === 'TFOOT') {
        for (var j = 0; j < c.childNodes.length; j++) {
          var tr = c.childNodes[j];
          if (tr.nodeType === 1 && tr.tagName === 'TR') rows.push({ tr: tr, header: c.tagName === 'THEAD' });
        }
      }
    }
    return rows;
  }

  function directCells(tr) {
    var cells = [];
    for (var i = 0; i < tr.childNodes.length; i++) {
      var c = tr.childNodes[i];
      if (c.nodeType === 1 && (c.tagName === 'TH' || c.tagName === 'TD')) cells.push(c);
    }
    return cells;
  }

  function renderCell(td, cctx) {
    var inlineFmt = cctx.baseFmt || {};
    var pending = [];
    function flushInline() {
      if (!pending.length) return;
      var b = new InlineBuilder(cctx);
      walkInline(pending, b, cctx, inlineFmt);
      pending = [];
      if (!b.hasContent) return;
      emitP(b.out(), { spacing: { before: 20, after: 20, line: 300, lineRule: 'auto' } }, cctx);
    }
    for (var i = 0; i < td.childNodes.length; i++) {
      var n = td.childNodes[i];
      if (n.nodeType === 3) {
        if (/\S/.test(n.nodeValue || '')) pending.push(n);
        continue;
      }
      if (n.nodeType !== 1) continue;
      if (shouldSkipElement(n)) continue;
      if (isBlockElement(n, cctx)) {
        flushInline();
        walkBlock(n, cctx, null);
      } else {
        pending.push(n);
      }
    }
    flushInline();
  }

  function emitTable(table, ctx) {
    var st = ctx.state;
    // caption (rare in markdown-it output)
    for (var ci = 0; ci < table.childNodes.length; ci++) {
      var capEl = table.childNodes[ci];
      if (capEl.nodeType === 1 && capEl.tagName === 'CAPTION') emitCaption(capEl, ctx);
    }
    var rows = collectRows(table);
    if (!rows.length) return;
    var grid = [];
    var maxCols = 1;
    for (var ri = 0; ri < rows.length; ri++) {
      var cells = directCells(rows[ri].tr);
      var cols = 0;
      for (var cj = 0; cj < cells.length; cj++) {
        var cs = parseInt(cells[cj].getAttribute('colspan') || '1', 10);
        if (isNaN(cs) || cs < 1) cs = 1;
        cols += cs;
      }
      if (cols > maxCols) maxCols = cols;
      grid.push({ cells: cells, cols: cols });
    }
    if (maxCols > 63) maxCols = 63;
    var colW = Math.max(200, Math.floor(PAGE.contentWidth / maxCols));
    var borderDefs = '<w:top w:val="single" w:sz="4" w:space="0" w:color="BFBFBF"/><w:left w:val="single" w:sz="4" w:space="0" w:color="BFBFBF"/><w:bottom w:val="single" w:sz="4" w:space="0" w:color="BFBFBF"/><w:right w:val="single" w:sz="4" w:space="0" w:color="BFBFBF"/><w:insideH w:val="single" w:sz="4" w:space="0" w:color="BFBFBF"/><w:insideV w:val="single" w:sz="4" w:space="0" w:color="BFBFBF"/>';
    var out = '<w:tbl><w:tblPr><w:tblW w:w="5000" w:type="pct"/><w:jc w:val="center"/><w:tblBorders>' + borderDefs + '</w:tblBorders><w:tblLayout w:type="autofit"/><w:tblCellMar><w:top w:w="60" w:type="dxa"/><w:left w:w="100" w:type="dxa"/><w:bottom w:w="60" w:type="dxa"/><w:right w:w="100" w:type="dxa"/></w:tblCellMar><w:tblLook w:val="04A0" w:firstRow="1" w:lastRow="0" w:firstColumn="0" w:lastColumn="0" w:noHBand="0" w:noVBand="1"/></w:tblPr><w:tblGrid>';
    for (var g = 0; g < maxCols; g++) out += '<w:gridCol w:w="' + colW + '"/>';
    out += '</w:tblGrid>';

    for (var r = 0; r < rows.length; r++) {
      var row = rows[r];
      var rCells = grid[r].cells;
      var isHeader = row.header || (r === 0 && rCells.length > 0 && rCells[0].tagName === 'TH');
      var trXml = '<w:tr><w:trPr><w:cantSplit/>' + (isHeader ? '<w:tblHeader/>' : '') + '</w:trPr>';
      if (!rCells.length) {
        trXml += '<w:tc><w:tcPr><w:tcW w:w="' + colW + '" w:type="dxa"/><w:shd w:val="clear" w:color="auto" w:fill="FFFFFF"/></w:tcPr><w:p/></w:tc>';
      }
      for (var c = 0; c < rCells.length; c++) {
        var cell = rCells[c];
        var headerCell = isHeader || cell.tagName === 'TH';
        var span = parseInt(cell.getAttribute('colspan') || '1', 10);
        if (isNaN(span) || span < 1) span = 1;
        if (span > maxCols) span = maxCols;
        var tcPr = '<w:tcW w:w="' + (colW * span) + '" w:type="dxa"/>';
        if (span > 1) tcPr += '<w:gridSpan w:val="' + span + '"/>';
        tcPr += '<w:shd w:val="clear" w:color="auto" w:fill="' + (headerCell ? 'F2F2F2' : 'FFFFFF') + '"/>';
        tcPr += '<w:vAlign w:val="center"/>';
        var cctx = { state: st, out: [], baseFmt: headerCell ? { b: true } : {}, inCell: true };
        renderCell(cell, cctx);
        var cellParas = cctx.out.length ? cctx.out.join('') : '<w:p/>';
        trXml += '<w:tc><w:tcPr>' + tcPr + '</w:tcPr>' + cellParas + '</w:tc>';
      }
      trXml += '</w:tr>';
      out += trXml;
    }
    out += '</w:tbl>';
    ctx.out.push(out);
    st.stats.tables++;
    // keep a following paragraph inside the body even when markdown ends right after the table
    emitP('', { spacing: { before: 0, after: 80, line: 240, lineRule: 'auto' } }, ctx);
  }

  /* ---------------- flow / block dispatch ---------------- */

  function isImageLikeNode(node, ctx) {
    if (node.nodeType === 3) return /\S/.test(node.nodeValue || '') ? 'text' : 'empty';
    if (node.nodeType !== 1) return 'empty';
    if (shouldSkipElement(node)) return 'empty';
    if (node.tagName === 'BR') return 'empty';
    if (node.tagName === 'IMG') {
      var info = ctx.state.imageInfo.get(node);
      return (info && info.rId) ? 'image' : 'text';
    }
    if (node.tagName === 'A' || node.tagName === 'STRONG' || node.tagName === 'EM' || node.tagName === 'SPAN' || node.tagName === 'PICTURE') {
      var has = false;
      for (var i = 0; i < node.childNodes.length; i++) {
        var k = isImageLikeNode(node.childNodes[i], ctx);
        if (k === 'text') return 'text';
        if (k === 'image') has = true;
      }
      return has ? 'image' : 'empty';
    }
    return 'text';
  }

  function elementHasImageOnly(el, ctx) {
    if (!el || (el.tagName !== 'P' && el.tagName !== 'DIV')) return false;
    var hasImage = false;
    for (var i = 0; i < el.childNodes.length; i++) {
      var k = isImageLikeNode(el.childNodes[i], ctx);
      if (k === 'text') return false;
      if (k === 'image') hasImage = true;
    }
    return hasImage;
  }

  function emitImageOnlyParagraph(el, ctx) {
    var b = new InlineBuilder(ctx);
    var fmt = ctx.baseFmt ? fmtCopy(ctx.baseFmt) : {};
    walkInline(el.childNodes, b, ctx, fmt);
    if (!b.hasContent) return;
    emitP(b.out(), { align: 'center', spacing: { before: 120, after: 120 } }, ctx);
  }

  /** A block-level <img> (our variant, without a wrapping <p>): centred image paragraph. */
  function emitBlockImage(el, ctx) {
    var b = new InlineBuilder(ctx);
    var fmt = ctx.baseFmt ? fmtCopy(ctx.baseFmt) : {};
    walkInlineNode(el, b, ctx, fmt);
    if (!b.hasContent) return;
    emitP(b.out(), { align: 'center', spacing: { before: 120, after: 120 } }, ctx);
  }

  /**
   * Render a block element.  `walkFlowNodes` handles wrappers and top-level flow; walkBlock is for a
   * single element that is known to begin a block.
   */
  function walkBlock(el, ctx, opts) {
    if (!el || el.nodeType !== 1) return;
    if (shouldSkipElement(el)) return;
    var tag = el.tagName;
    if (tag === 'H1' && isHeadingAlignedWithTitle(el, ctx)) {
      ctx.state.stats.dedupTitleHeadings = (ctx.state.stats.dedupTitleHeadings || 0) + 1;
      return;
    }
    if (tag === 'H1' || tag === 'H2' || tag === 'H3' || tag === 'H4' || tag === 'H5' || tag === 'H6') {
      emitHeading(el, ctx, parseInt(tag.charAt(1), 10) || 1);
      return;
    }
    if (tag === 'P') {
      if (elementHasImageOnly(el, ctx)) { emitImageOnlyParagraph(el, ctx); return; }
      if (hasBlockDescendant(el, ctx)) { walkFlowNodes(el.childNodes, ctx); return; }
      emitParagraphFromInline(el, ctx, null);
      return;
    }
    if (tag === 'UL' || tag === 'OL') { emitList(el, ctx, 0); return; }
    if (tag === 'LI') { emitLooseLi(el, ctx); return; }
    if (tag === 'BLOCKQUOTE') { emitBlockquote(el, ctx); return; }
    if (tag === 'PRE') { emitPre(el, ctx); return; }
    if (tag === 'TABLE') { emitTable(el, ctx); return; }
    if (tag === 'HR') { emitHr(el, ctx); return; }
    if (tag === 'DETAILS') { walkFlowNodes(el.childNodes, ctx); return; }
    if (tag === 'SUMMARY') { emitSummaryParagraph(el, ctx); return; }
    if (tag === 'FIGURE') { emitFigure(el, ctx); return; }
    if (tag === 'FIGCAPTION') { emitCaption(el, ctx); return; }
    if (isDisplayMathEl(el)) { emitDisplayMathBlock(el, ctx); return; }
    if (tag === 'IMG') { emitBlockImage(el, ctx); return; }
    // Mermaid is rendered as <div class="mermaid-block"><div class="mermaid-canvas"><img …>.
    // Embed that PNG centred (same geometry as a block image); on fallback there is no
    // <img>, so recurse into the error note + source code instead of dropping content.
    if (hasClass(el, 'mermaid-block') || hasClass(el, 'mermaid-canvas')) {
      var merImg = el.querySelector ? el.querySelector('img') : null;
      if (merImg) emitImageOnlyParagraph(el, ctx);
      else walkFlowNodes(el.childNodes, ctx);
      return;
    }
    if (hasClass(el, 'image-missing')) { emitPlaceholderBlock(el, ctx); return; }
    if (hasBlockDescendant(el, ctx)) { walkFlowNodes(el.childNodes, ctx); return; }
    // Inline-only unknown container: emit as a paragraph, then any nested lists if any slipped through.
    var before = ctx.out.length;
    emitParagraphFromInline(el, ctx, null);
    if (ctx.out.length === before) {
      for (var i = 0; i < el.childNodes.length; i++) {
        var n = el.childNodes[i];
        if (n.nodeType === 1 && (n.tagName === 'UL' || n.tagName === 'OL')) emitList(n, ctx, 0);
      }
    }
  }

  function walkFlowNodes(nodes, ctx) {
    if (!nodes) return;
    for (var i = 0; i < nodes.length; i++) {
      var node = nodes[i];
      if (node.nodeType === 3) {
        if (/\S/.test(node.nodeValue || '')) {
          var b = new InlineBuilder(ctx);
          b.text(node.nodeValue, ctx.baseFmt ? fmtCopy(ctx.baseFmt) : {});
          if (b.hasContent) emitP(b.out(), { spacing: { before: 0, after: 120 } }, ctx);
        }
        continue;
      }
      if (node.nodeType !== 1) continue;
      if (shouldSkipElement(node)) continue;
      if (hasClass(node, 'doc-task-glyph') || hasClass(node, 'task-checkbox')) continue;
      walkBlock(node, ctx, null);
    }
  }


  /* ================================================================== *
   * 9. Static package parts (styles, numbering, settings, properties, rels)
   * ================================================================== */

  var XML_DECL = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';

  function headingStyleXml(lv) {
    var sz = HEADING_SIZES[lv - 1];
    var before = HEADING_BEFORE[lv - 1];
    var after = HEADING_AFTER[lv - 1];
    return '<w:style w:type="paragraph" w:styleId="Heading' + lv + '"><w:name w:val="heading ' + lv + '"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:uiPriority w:val="9"/><w:qFormat/>' +
      '<w:pPr><w:keepNext/><w:keepLines/><w:spacing w:before="' + before + '" w:after="' + after + '" w:line="360" w:lineRule="auto"/><w:outlineLvl w:val="' + (lv - 1) + '"/></w:pPr>' +
      '<w:rPr><w:rFonts w:ascii="黑体" w:hAnsi="黑体" w:eastAsia="黑体" w:cs="黑体"/><w:b/><w:bCs/><w:color w:val="000000"/><w:sz w:val="' + sz + '"/><w:szCs w:val="' + sz + '"/></w:rPr></w:style>';
  }

  function stylesXml() {
    var s = XML_DECL + '<w:styles xmlns:w="' + NS.w + '">';
    s += '<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:eastAsia="宋体" w:cs="Times New Roman"/><w:color w:val="000000"/><w:sz w:val="21"/><w:szCs w:val="21"/><w:lang w:val="en-US" w:eastAsia="zh-CN" w:bidi="ar-SA"/></w:rPr></w:rPrDefault>' +
      '<w:pPrDefault><w:pPr><w:snapToGrid w:val="0"/><w:spacing w:before="0" w:after="120" w:line="360" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>';
    s += '<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/><w:pPr><w:widowControl w:val="0"/><w:snapToGrid w:val="0"/><w:spacing w:before="0" w:after="120" w:line="360" w:lineRule="auto"/><w:jc w:val="both"/></w:pPr><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:eastAsia="宋体" w:cs="Times New Roman"/><w:color w:val="000000"/><w:sz w:val="21"/><w:szCs w:val="21"/></w:rPr></w:style>';
    s += '<w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:uiPriority w:val="10"/><w:qFormat/><w:pPr><w:spacing w:before="0" w:after="360" w:line="360" w:lineRule="auto"/><w:jc w:val="center"/></w:pPr><w:rPr><w:rFonts w:ascii="黑体" w:hAnsi="黑体" w:eastAsia="黑体" w:cs="黑体"/><w:b/><w:bCs/><w:color w:val="000000"/><w:sz w:val="44"/><w:szCs w:val="44"/></w:rPr></w:style>';
    for (var lv = 1; lv <= 6; lv++) s += headingStyleXml(lv);
    s += '<w:style w:type="paragraph" w:styleId="Quote"><w:name w:val="Quote"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:uiPriority w:val="29"/><w:qFormat/><w:pPr><w:pBdr><w:left w:val="single" w:sz="18" w:space="10" w:color="BFBFBF"/></w:pBdr><w:spacing w:before="80" w:after="80" w:line="360" w:lineRule="auto"/><w:ind w:left="300" w:right="160"/><w:jc w:val="left"/></w:pPr><w:rPr><w:color w:val="000000"/></w:rPr></w:style>';
    s += '<w:style w:type="character" w:default="1" w:styleId="DefaultParagraphFont"><w:name w:val="Default Paragraph Font"/><w:uiPriority w:val="1"/><w:semiHidden/><w:unhideWhenUsed/></w:style>';
    s += '<w:style w:type="character" w:styleId="Hyperlink"><w:name w:val="Hyperlink"/><w:basedOn w:val="DefaultParagraphFont"/><w:uiPriority w:val="99"/><w:unhideWhenUsed/><w:rPr><w:color w:val="0563C1"/><w:u w:val="single"/></w:rPr></w:style>';
    s += '<w:style w:type="table" w:default="1" w:styleId="TableNormal"><w:name w:val="Normal Table"/><w:uiPriority w:val="99"/><w:semiHidden/><w:unhideWhenUsed/><w:tblPr><w:tblInd w:w="0" w:type="dxa"/><w:tblCellMar><w:top w:w="0" w:type="dxa"/><w:left w:w="108" w:type="dxa"/><w:bottom w:w="0" w:type="dxa"/><w:right w:w="108" w:type="dxa"/></w:tblCellMar></w:tblPr></w:style>';
    s += '<w:style w:type="numbering" w:default="1" w:styleId="NoList"><w:name w:val="No List"/><w:uiPriority w:val="99"/><w:semiHidden/><w:unhideWhenUsed/></w:style>';
    s += '</w:styles>';
    return s;
  }

  function numberingXml(state) {
    var s = XML_DECL + '<w:numbering xmlns:w="' + NS.w + '">';
    var bullets = ['•', '◦', '▪', '•', '◦', '▪', '•', '◦', '▪'];
    s += '<w:abstractNum w:abstractNumId="0"><w:multiLevelType w:val="hybridMultilevel"/>';
    for (var i = 0; i < 9; i++) {
      s += '<w:lvl w:ilvl="' + i + '"><w:start w:val="1"/><w:numFmt w:val="bullet"/><w:lvlText w:val="' + bullets[i] + '"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="' + (420 * (i + 1)) + '" w:hanging="300"/></w:pPr></w:lvl>';
    }
    s += '</w:abstractNum>';
    s += '<w:abstractNum w:abstractNumId="1"><w:multiLevelType w:val="hybridMultilevel"/>';
    for (var j = 0; j < 9; j++) {
      s += '<w:lvl w:ilvl="' + j + '"><w:start w:val="1"/><w:numFmt w:val="decimal"/><w:lvlText w:val="%' + (j + 1) + '."/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="' + (420 * (j + 1)) + '" w:hanging="300"/></w:pPr></w:lvl>';
    }
    s += '</w:abstractNum>';
    s += '<w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num>';
    for (var k = 0; k < state.orderedNums.length; k++) {
      var n = state.orderedNums[k];
      s += '<w:num w:numId="' + n.numId + '"><w:abstractNumId w:val="1"/><w:lvlOverride w:ilvl="' + n.ilvl + '"><w:startOverride w:val="' + n.start + '"/></w:lvlOverride></w:num>';
    }
    s += '</w:numbering>';
    return s;
  }

  function settingsXml() {
    return XML_DECL + '<w:settings xmlns:w="' + NS.w + '"><w:zoom w:percent="100"/><w:defaultTabStop w:val="420"/><w:characterSpacingControl w:val="compressPunctuation"/><w:compat><w:compatSetting w:name="compatibilityMode" w:uri="http://schemas.microsoft.com/office/word" w:val="15"/></w:compat><w:themeFontLang w:val="en-US" w:eastAsia="zh-CN"/><w:decimalSymbol w:val="."/><w:listSeparator w:val=","/></w:settings>';
  }

  function coreXml(title, date) {
    var ts = isoW3cdtf(date);
    return XML_DECL + '<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:dcmitype="http://purl.org/dc/dcmitype/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">' +
      (title ? '<dc:title>' + escXml(title) + '</dc:title>' : '') +
      '<dc:creator>Quilldove</dc:creator><cp:lastModifiedBy>Quilldove</cp:lastModifiedBy>' +
      '<dcterms:created xsi:type="dcterms:W3CDTF">' + ts + '</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">' + ts + '</dcterms:modified>' +
      '</cp:coreProperties>';
  }

  function appXml(title) {
    var t = title || 'Quilldove Document';
    return XML_DECL + '<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties" xmlns:vt="' + REL.docPropsVTypes + '"><Application>Quilldove</Application><DocSecurity>0</DocSecurity><ScaleCrop>false</ScaleCrop><HeadingPairs><vt:vector size="2" baseType="variant"><vt:variant><vt:lpstr>Title</vt:lpstr></vt:variant><vt:variant><vt:i4>1</vt:i4></vt:variant></vt:vector></HeadingPairs><TitlesOfParts><vt:vector size="1" baseType="lpstr"><vt:lpstr>' + escXml(t) + '</vt:lpstr></vt:vector></TitlesOfParts><Company></Company><LinksUpToDate>false</LinksUpToDate><SharedDoc>false</SharedDoc><HyperlinksChanged>false</HyperlinksChanged><AppVersion>16.0000</AppVersion></Properties>';
  }

  function rootRelsXml() {
    return XML_DECL + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Type="' + REL.officeDocument + '" Target="word/document.xml"/>' +
      '<Relationship Id="rId2" Type="' + REL.core + '" Target="docProps/core.xml"/>' +
      '<Relationship Id="rId3" Type="' + REL.extended + '" Target="docProps/app.xml"/>' +
      '</Relationships>';
  }

  function documentRelsXml(state) {
    var s = XML_DECL + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">';
    for (var i = 0; i < state.rels.length; i++) {
      var r = state.rels[i];
      s += '<Relationship Id="' + r.id + '" Type="' + r.type + '" Target="' + escAttr(r.target) + '"' + (r.external ? ' TargetMode="External"' : '') + '/>';
    }
    s += '</Relationships>';
    return s;
  }

  function contentTypesXml(state) {
    var exts = { png: 'image/png', jpeg: 'image/jpeg', jpg: 'image/jpeg', gif: 'image/gif' };
    for (var i = 0; i < state.media.length; i++) {
      var m = state.media[i];
      if (!exts[m.ext]) exts[m.ext] = m.mime || 'application/octet-stream';
    }
    var s = XML_DECL + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
      '<Default Extension="rels" ContentType="' + CT.rels + '"/><Default Extension="xml" ContentType="' + CT.xml + '"/>';
    for (var ext in exts) {
      if (Object.prototype.hasOwnProperty.call(exts, ext)) s += '<Default Extension="' + ext + '" ContentType="' + exts[ext] + '"/>';
    }
    s += '<Override PartName="/word/document.xml" ContentType="' + CT.document + '"/>' +
      '<Override PartName="/word/styles.xml" ContentType="' + CT.styles + '"/>' +
      '<Override PartName="/word/numbering.xml" ContentType="' + CT.numbering + '"/>' +
      '<Override PartName="/word/settings.xml" ContentType="' + CT.settings + '"/>' +
      '<Override PartName="/docProps/core.xml" ContentType="' + CT.core + '"/>' +
      '<Override PartName="/docProps/app.xml" ContentType="' + CT.extended + '"/>' +
      '</Types>';
    return s;
  }

  function documentXml(state, body, blocksCount) {
    return XML_DECL + '<w:document xmlns:w="' + NS.w + '" xmlns:r="' + NS.r + '" xmlns:m="' + NS.m + '" xmlns:wp="' + NS.wp + '" xmlns:a="' + NS.a + '" xmlns:pic="' + NS.pic + '"><w:body>' +
      body +
      '<w:sectPr><w:pgSz w:w="' + PAGE.width + '" w:h="' + PAGE.height + '"/><w:pgMar w:top="' + PAGE.marginTop + '" w:right="' + PAGE.marginRight + '" w:bottom="' + PAGE.marginBottom + '" w:left="' + PAGE.marginLeft + '" w:header="720" w:footer="720" w:gutter="0"/><w:cols w:space="720"/><w:docGrid w:type="lines" w:linePitch="312"/></w:sectPr>' +
      '</w:body></w:document>';
  }

  /* ================================================================== *
   * 10. Public API: build(article, options) -> Promise<result>
   * ================================================================== */

  async function build(article, options) {
    options = options || {};
    if (!article || article.nodeType !== 1) throw new Error(i18nText('QuilldoveDocx.build: 需要传入文章容器元素'));
    var title = options.title == null ? '' : String(options.title).replace(/\s+/g, ' ').trim();
    var date = nowDate(options.date);

    var state = {
      warnings: [],
      warnSet: Object.create(null),
      rels: [
        { id: 'rId1', type: REL.styles, target: 'styles.xml' },
        { id: 'rId2', type: REL.numbering, target: 'numbering.xml' },
        { id: 'rId3', type: REL.settings, target: 'settings.xml' }
      ],
      nextRelId: 4,
      nextNumId: 2,
      nextDocPrId: 1,
      orderedNums: [],
      media: [],
      mediaBySrc: new Map(),
      mediaByKey: new Map(),
      imageInfo: new Map(),
      body: [],
      stats: {
        paragraphs: 0, tables: 0, inlineMath: 0, displayMath: 0, mathFallback: 0,
        images: 0, placeholders: 0, codeBlocks: 0, blockquotes: 0, taskItems: 0,
        hyperlinks: 0, skippedLinks: 0, dedupTitleHeadings: 0
      }
    };

    var ctx = { state: state, out: state.body, baseFmt: {}, titleNorm: normLabel(title) };

    await prepareImages(article, state);
    walkFlowNodes(article.childNodes, ctx);

    if (state.stats.mathFallback > 0) {
      addWarning(state, i18nText('公式降级：共 {count} 处公式未能转换为 Word 公式，已按 TeX 文本输出', { count: state.stats.mathFallback }));
    }
    if (state.stats.placeholders > 0) {
      addWarning(state, i18nText('图片缺失：有 {count} 处图片无法显示，已输出“{placeholder}”占位文本', { count: state.stats.placeholders, placeholder: i18nText('[图片无法显示]') }));
    }

    var titlePara = '';
    if (title) {
      titlePara = '<w:p><w:pPr><w:pStyle w:val="Title"/><w:jc w:val="center"/></w:pPr><w:r><w:t xml:space="preserve">' + escText(title) + '</w:t></w:r></w:p>';
    }
    var body = state.body.join('');
    if (!/<w:p[ >\/]/.test(body)) body = '<w:p/>' + body;
    body = titlePara + body;

    var blockMatches = body.match(/<w:p>|<w:p\/>|<w:tbl>/g);
    var blocks = blockMatches ? blockMatches.length : 0;

    var files = [
      { name: '[Content_Types].xml', data: xmlBytes(contentTypesXml(state)) },
      { name: '_rels/.rels', data: xmlBytes(rootRelsXml()) },
      { name: 'docProps/core.xml', data: xmlBytes(coreXml(title, date)) },
      { name: 'docProps/app.xml', data: xmlBytes(appXml(title)) },
      { name: 'word/document.xml', data: xmlBytes(documentXml(state, body, blocks)) },
      { name: 'word/styles.xml', data: xmlBytes(stylesXml()) },
      { name: 'word/numbering.xml', data: xmlBytes(numberingXml(state)) },
      { name: 'word/settings.xml', data: xmlBytes(settingsXml()) },
      { name: 'word/_rels/document.xml.rels', data: xmlBytes(documentRelsXml(state)) }
    ];
    for (var mi = 0; mi < state.media.length; mi++) {
      var md = state.media[mi];
      files.push({ name: 'word/media/' + md.name, data: md.bytes });
    }

    var bytes = zipStore(files, date);

    return {
      bytes: bytes,
      blocks: blocks,
      warnings: state.warnings.slice(),
      stats: state.stats,
      title: title,
      date: isoUtc(date)
    };
  }

  global.QuilldoveDocx = { build: build, version: '1.0.0' };

})(typeof window !== 'undefined' ? window : this);
