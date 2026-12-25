/*!
 * Quilldove · MathML -> OMML converter
 * ---------------------------------------------------------------------------
 * Converts the MathML that KaTeX emits (`.katex-mathml math`) into Word
 * Office Math Markup Language (OMML, `m:` prefix) for the Word document export.
 *
 * Public API (also attached to window.QuilldoveMathOmml):
 *   QuilldoveMathOmml.mathmlToOmmlString(mathOrString)
 *       -> '<m:oMath>...</m:oMath>' (no xmlns declarations, no newlines)
 *   QuilldoveMathOmml.mathmlToOmmlInner(mathOrString)
 *       -> inner XML of <m:oMath> (same content, without the wrapper)
 *
 * - Pure browser / Android WebView (Chromium) compatible, no dependencies.
 * - Classic script (IIFE), ES5 syntax only. Also exports via module.exports
 *   for a plain Node require() sanity check (the DOM path is browser-only;
 *   without a DOM, string input degrades to a plain-text run).
 * - Never throws to the caller: any failure degrades to a text run built
 *   from the input's visible text.
 *
 * Element coverage:
 *   math, semantics, annotation(-xml), mrow, mstyle, mpadded, mphantom,
 *   menclose (box / diagonal strike -> m:borderBox), maction, merror,
 *   mi, mn, mo, mtext, ms, mspace, none, mglyph,
 *   mfrac (line thickness 0 -> noBar), msqrt, mroot,
 *   msup, msub, mmsubsup,
 *   munder, mover, munderover, msubsup/msub/msup on n-ary operators
 *     (sum, product, integral, union, ...) -> m:nary,
 *   mfenced -> m:d, stretchy \left...\right fences and matrix/cases fences
 *     (mo[fence=true] ... mo[fence=true]) -> m:d,
 *   mtable / mtr / mtd -> m:m / m:mr / m:e,
 *   mmultiscripts -> m:sPre / m:sSubSup / m:sSub / m:sSup,
 *   mover/munder accents -> m:acc, overline/underline -> m:bar,
 *   overbrace/underbrace -> m:groupChr, other limits -> m:limUpp / m:limLow.
 */
(function (global) {
  'use strict';

  /* ------------------------------------------------------------------ */
  /* Small XML/DOM helpers                                               */
  /* ------------------------------------------------------------------ */

  var XML_SPACE = ' xml:space="preserve"';

  function escText(s) {
    return String(s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  function escAttr(s) {
    return escText(s)
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&apos;');
  }

  // Strip XML-invalid control characters; newlines/tabs become spaces so the
  // returned OMML string is guaranteed to be a single line.
  function sanitizeText(s) {
    return String(s === null || s === undefined ? '' : s)
      .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
      .replace(/[\r\n\t\u2028\u2029]+/g, ' ');
  }

  function localName(node) {
    if (!node) return '';
    var n = node.localName || node.nodeName || '';
    n = String(n);
    var i = n.indexOf(':');
    if (i >= 0) n = n.slice(i + 1);
    return n.toLowerCase();
  }

  function childElements(node) {
    var out = [];
    if (!node || !node.childNodes) return out;
    var kids = node.childNodes;
    for (var i = 0; i < kids.length; i++) {
      if (kids[i] && kids[i].nodeType === 1) out.push(kids[i]);
    }
    return out;
  }

  function attr(node, name) {
    if (!node || typeof node.getAttribute !== 'function') return null;
    var v = null;
    try { v = node.getAttribute(name); } catch (e) { v = null; }
    if (v === null || v === undefined) {
      try { v = node.getAttributeNS ? node.getAttributeNS(null, name) : null; } catch (e2) { v = null; }
    }
    if (v === null || v === undefined) return null;
    return String(v);
  }

  function isOnAttr(node, name) {
    var v = attr(node, name);
    if (v === null) return false;
    v = String(v).replace(/^\s+|\s+$/g, '').toLowerCase();
    return v === 'true' || v === '1' || v === 'on' || v === 'yes';
  }

  function hasOwn(obj, key) {
    return Object.prototype.hasOwnProperty.call(obj, key);
  }

  function textOf(node) {
    if (!node) return '';
    return node.textContent === null || node.textContent === undefined ? '' : String(node.textContent);
  }

  function codePointLength(s) {
    return String(s).replace(/[\uD800-\uDBFF][\uDC00-\uDFFF]/g, '_').length;
  }

  /* ------------------------------------------------------------------ */
  /* Run / wrapper builders                                              */
  /* ------------------------------------------------------------------ */

  function run(text, sty, scr, nor) {
    if (text === null || text === undefined) return '';
    text = sanitizeText(text);
    if (!text) return '';
    var pr = '';
    if (nor) {
      pr += '<m:nor/>';
    } else {
      if (scr) pr += '<m:scr m:val="' + escAttr(scr) + '"/>';
      if (sty) pr += '<m:sty m:val="' + escAttr(sty) + '"/>';
    }
    return '<m:r>' + (pr ? '<m:rPr>' + pr + '</m:rPr>' : '') + '<m:t' + XML_SPACE + '>' + escText(text) + '</m:t></m:r>';
  }

  // Empty content is emitted as <m:tag/> (Word accepts empty m:e / m:deg / m:sub).
  function wrapEl(tag, inner) {
    return inner ? '<m:' + tag + '>' + inner + '</m:' + tag + '>' : '<m:' + tag + '/>';
  }

  /* ------------------------------------------------------------------ */
  /* Text style helpers                                                  */
  /* ------------------------------------------------------------------ */

  // MathML mathvariant -> OMML m:scr / m:sty.
  function variantStyle(v, fallbackSty) {
    if (v === null || v === undefined || v === '') {
      return { sty: fallbackSty || 'p', scr: null };
    }
    v = String(v).replace(/^\s+|\s+$/g, '').toLowerCase();
    switch (v) {
      case 'normal': return { sty: 'p', scr: null };
      case 'bold': return { sty: 'b', scr: null };
      case 'italic': return { sty: 'i', scr: null };
      case 'bold-italic': return { sty: 'bi', scr: null };
      case 'double-struck': return { sty: 'p', scr: 'double-struck' };
      case 'script': return { sty: 'p', scr: 'script' };
      case 'bold-script': return { sty: 'b', scr: 'script' };
      case 'fraktur': return { sty: 'p', scr: 'fraktur' };
      case 'bold-fraktur': return { sty: 'b', scr: 'fraktur' };
      case 'sans-serif': return { sty: 'p', scr: 'sans-serif' };
      case 'bold-sans-serif': return { sty: 'b', scr: 'sans-serif' };
      case 'sans-serif-italic': return { sty: 'i', scr: 'sans-serif' };
      case 'sans-serif-bold-italic': return { sty: 'bi', scr: 'sans-serif' };
      case 'monospace': return { sty: 'p', scr: 'monospace' };
      default: return { sty: fallbackSty || 'p', scr: null };
    }
  }

  /* ------------------------------------------------------------------ */
  /* N-ary operators                                                     */
  /* ------------------------------------------------------------------ */

  // Big operators that Word models with m:nary. All are BMP characters.
  var NARY_OPS = '\u2211\u220F\u2210\u222B\u222C\u222D\u222E\u222F\u2230\u22C0\u22C1\u22C2\u22C3\u2A00\u2A01\u2A02\u2A03\u2A04\u2A05\u2A06\u2A07\u2A08\u2A09\u2A0A\u2A0B\u2A0C\u2A0D\u2A0E\u2A0F\u2A10\u2A11\u2A12\u2A13\u2A14\u2A15\u2A16\u2A17\u2A18\u2A19\u2A1A\u2A1B\u2A1C';

  // Returns the operator character if `base` is a lone n-ary operator.
  function naryOperatorChar(base) {
    if (!base || base.nodeType !== 1) return null;
    var name = localName(base);
    if (name === 'mo') {
      var t = textOf(base).replace(/[\u2061-\u2064\s]/g, '');
      if (t.length === 1 && NARY_OPS.indexOf(t) >= 0) return t;
      return null;
    }
    if (name === 'mrow' || name === 'mstyle' || name === 'mpadded' || name === 'semantics') {
      var kids = childElements(base);
      var real = [];
      for (var i = 0; i < kids.length; i++) {
        var kn = localName(kids[i]);
        if (kn !== 'annotation' && kn !== 'annotation-xml') real.push(kids[i]);
      }
      if (real.length === 1) return naryOperatorChar(real[0]);
    }
    return null;
  }

  function isNoneNode(node) {
    if (!node) return true;
    var n = localName(node);
    return n === 'none' || n === 'mprescripts';
  }

  // Recognize munderover/munder/mover/msubsup/msub/msup whose base is an
  // n-ary operator. Returns { chr, sub, sup, limits } or null.
  function getNarySpec(node) {
    if (!node || node.nodeType !== 1) return null;
    var name = localName(node);
    var kids = childElements(node);
    if (!kids.length) return null;
    var spec;
    if (name === 'munderover') spec = { sub: kids[1] || null, sup: kids[2] || null, limits: true };
    else if (name === 'munder') spec = { sub: kids[1] || null, sup: null, limits: true };
    else if (name === 'mover') spec = { sub: null, sup: kids[1] || null, limits: true };
    else if (name === 'msubsup') spec = { sub: kids[1] || null, sup: kids[2] || null, limits: false };
    else if (name === 'msub') spec = { sub: kids[1] || null, sup: null, limits: false };
    else if (name === 'msup') spec = { sub: null, sup: kids[1] || null, limits: false };
    else return null;
    var chr = naryOperatorChar(kids[0]);
    if (!chr) return null;
    if (spec.sub && isNoneNode(spec.sub)) spec.sub = null;
    if (spec.sup && isNoneNode(spec.sup)) spec.sup = null;
    spec.chr = chr;
    return spec;
  }

  // An n-ary operator owns the expression that follows it in the same
  // container (MathML's mrow, mstyle, an mtd cell, ...). In OMML that
  // expression becomes <m:e> of the m:nary.
  function buildNary(spec, restNodes, state) {
    var subXml = spec.sub ? safeConvert(spec.sub, state) : '';
    var supXml = spec.sup ? safeConvert(spec.sup, state) : '';
    var eXml = restNodes && restNodes.length ? convertChildren(restNodes, state) : '';
    var limLoc = (spec.limits && state && state.display) ? 'undOvr' : 'subSup';
    var pr = '<m:naryPr>'
      + '<m:chr m:val="' + escAttr(spec.chr) + '"/>'
      + '<m:limLoc m:val="' + limLoc + '"/>'
      + '<m:subHide m:val="' + (subXml ? '0' : '1') + '"/>'
      + '<m:supHide m:val="' + (supXml ? '0' : '1') + '"/>'
      + '</m:naryPr>';
    return '<m:nary>' + pr
      + wrapEl('sub', subXml) + wrapEl('sup', supXml) + wrapEl('e', eXml)
      + '</m:nary>';
  }

  /* ------------------------------------------------------------------ */
  /* Delimiter grouping (stretchy fences around matrices etc.)           */
  /* ------------------------------------------------------------------ */

  var OPEN_FENCES = { '(': ')', '[': ']', '{': '}', '\u27E8': '\u27E9', '\u2308': '\u2309', '\u230A': '\u230B', '\u27E6': '\u27E7', '\u27EA': '\u27EB', '\u2983': '\u2984', '\u2987': '\u2988' };
  var CLOSE_FENCES = { ')': 1, ']': 1, '}': 1, '\u27E9': 1, '\u2309': 1, '\u230B': 1, '\u27E7': 1, '\u27EB': 1, '\u2984': 1, '\u2988': 1 };

  function fenceTextOf(node) {
    if (!node || node.nodeType !== 1 || localName(node) !== 'mo') return '';
    if (!isOnAttr(node, 'fence')) return '';
    return sanitizeText(textOf(node)).replace(/[\u2061-\u2064]/g, '').replace(/^\s+|\s+$/g, '');
  }

  // Look at children[i]; if it is a stretchy opening fence, pair it with the
  // matching closing fence and emit m:d. KaTeX renders \left..\right,
  // pmatrix/bmatrix/binom and \left(...\matrix...\right) as plain mo fences
  // next to their content, so this restores a stretchy Word delimiter.
  // Returns { xml, next } where next is the last consumed index, or null.
  function tryFenceGroup(children, i, state) {
    var opener = fenceTextOf(children[i]);
    if (!opener || !hasOwn(OPEN_FENCES, opener)) return null;
    var depth = 0;
    var closeIdx = -1;
    var j;
    for (j = i + 1; j < children.length; j++) {
      var t = fenceTextOf(children[j]);
      if (!t) continue;
      if (hasOwn(OPEN_FENCES, t)) { depth++; continue; }
      if (hasOwn(CLOSE_FENCES, t)) {
        if (depth === 0) { closeIdx = j; break; }
        depth--;
      }
    }
    if (closeIdx >= 0) {
      var closer = fenceTextOf(children[closeIdx]);
      var inner = convertChildren(children.slice(i + 1, closeIdx), state);
      var xml = '<m:d><m:dPr><m:begChr m:val="' + escAttr(opener) + '"/>'
        + '<m:endChr m:val="' + escAttr(closer) + '"/></m:dPr>'
        + wrapEl('e', inner) + '</m:d>';
      return { xml: xml, next: closeIdx };
    }
    // Unclosed opening fence immediately before an mtable: KaTeX's
    // \begin{cases} emits only the opening brace. Stretch it over the table.
    if (i + 1 < children.length && localName(children[i + 1]) === 'mtable') {
      var tableXml = safeConvert(children[i + 1], state);
      var xml2 = '<m:d><m:dPr><m:begChr m:val="' + escAttr(opener) + '"/>'
        + '<m:endChr m:val=""/></m:dPr>'
        + wrapEl('e', tableXml) + '</m:d>';
      return { xml: xml2, next: i + 1 };
    }
    return null;
  }

  /* ------------------------------------------------------------------ */
  /* Accents, bars, braces                                               */
  /* ------------------------------------------------------------------ */

  // KaTeX over/under-script marks -> Word combining accent characters.
  var ACCENTS = {
    '^': '\u0302', '\u02C6': '\u0302', '\u0302': '\u0302',
    '~': '\u0303', '\u02DC': '\u0303', '\u0303': '\u0303',
    '\u02C9': '\u0304', '\u00AF': '\u0304', '\u0304': '\u0304', '\u203E': '\u0304',
    '\u02D9': '\u0307', '\u0307': '\u0307',
    '\u00A8': '\u0308', '\u0308': '\u0308',
    '\u02D8': '\u0306', '\u0306': '\u0306',
    '\u02C7': '\u030C', '\u030C': '\u030C',
    '\u02CA': '\u0301', '\u00B4': '\u0301', '\u0301': '\u0301',
    '\u02CB': '\u0300', '`': '\u0300', '\u0300': '\u0300',
    '\u20D7': '\u20D7', '\u2192': '\u20D7', '\u27F6': '\u20D7',
    '\u20D6': '\u20D6', '\u2190': '\u20D6', '\u27F5': '\u20D6',
    '\u20E1': '\u20E1', '\u2194': '\u20E1', '\u27F7': '\u20E1',
    '\u20DB': '\u20DB', '\u20DC': '\u20DC',
    '\u20D0': '\u20D0', '\u20D1': '\u20D1', '\u20D2': '\u20D2', '\u20D3': '\u20D3'
  };

  function accentTextOf(node) {
    if (!node) return '';
    var name = localName(node);
    if (name === 'annotation' || name === 'annotation-xml') return '';
    var kids = childElements(node);
    if (kids.length === 1) return accentTextOf(kids[0]);
    return sanitizeText(textOf(node)).replace(/[\u2061-\u2064]/g, '').replace(/^\s+|\s+$/g, '');
  }

  function accXml(chr, e) {
    return '<m:acc><m:accPr><m:chr m:val="' + escAttr(chr) + '"/></m:accPr>' + wrapEl('e', e) + '</m:acc>';
  }

  function barXml(pos, e) {
    return '<m:bar><m:barPr><m:pos m:val="' + pos + '"/></m:barPr>' + wrapEl('e', e) + '</m:bar>';
  }

  function groupChrXml(chr, pos, e) {
    var vertJc = pos === 'top' ? 'bot' : 'top';
    return '<m:groupChr><m:groupChrPr><m:chr m:val="' + escAttr(chr) + '"/>'
      + '<m:pos m:val="' + pos + '"/><m:vertJc m:val="' + vertJc + '"/></m:groupChrPr>'
      + wrapEl('e', e) + '</m:groupChr>';
  }

  function limUppXml(e, lim) {
    return '<m:limUpp>' + wrapEl('e', e) + wrapEl('lim', lim) + '</m:limUpp>';
  }

  function limLowXml(e, lim) {
    return '<m:limLow>' + wrapEl('e', e) + wrapEl('lim', lim) + '</m:limLow>';
  }

  // Operator names that TeX/Word typeset with limits stacked under the name.
  // KaTeX uses <munder> in display mode but <msub> in inline mode, so both
  // spellings are normalized to m:limLow (Word's limit-lower construct).
  var LIMIT_FUNCTIONS = {
    lim: 1, limsup: 1, liminf: 1, max: 1, min: 1, sup: 1, inf: 1, det: 1,
    gcd: 1, Pr: 1, injlim: 1, projlim: 1, colim: 1
  };

  function limitFunctionName(node) {
    var t = '';
    try { t = visibleText(node); } catch (e) { t = textOf(node); }
    t = String(t).replace(/[\u2061-\u2064\s]/g, '');
    return hasOwn(LIMIT_FUNCTIONS, t) ? t : null;
  }

  // munder / mover / munderover that is NOT an n-ary operator.
  function convertUnderOver(node, state) {
    var name = localName(node);
    var kids = childElements(node);
    if (!kids.length) return '';
    var base = kids[0];
    var under = null;
    var over = null;
    if (name === 'munderover') { under = kids[1] || null; over = kids[2] || null; }
    else if (name === 'munder') { under = kids[1] || null; }
    else { over = kids[1] || null; }

    var xml = safeConvert(base, state);

    if (over) {
      var ot = accentTextOf(over);
      if (ot === '\u203E' || ot === '\u0305' || ot === '\u2015' || ot === '\u2500') {
        xml = barXml('top', xml);
      } else if (ot === '\u23DE' || ot === '\u23B4') {
        xml = groupChrXml(ot, 'top', xml);
      } else if (hasOwn(ACCENTS, ot)) {
        xml = accXml(ACCENTS[ot], xml);
      } else {
        xml = limUppXml(xml, safeConvert(over, state));
      }
    }
    if (under) {
      var ut = accentTextOf(under);
      if (ut === '\u203E' || ut === '\u0332' || ut === '_' || ut === '\u2015' || ut === '\u2500') {
        xml = barXml('bot', xml);
      } else if (ut === '\u23DF' || ut === '\u23B5') {
        xml = groupChrXml(ut, 'bot', xml);
      } else {
        xml = limLowXml(xml, safeConvert(under, state));
      }
    }
    return xml;
  }

  /* ------------------------------------------------------------------ */
  /* mtable                                                              */
  /* ------------------------------------------------------------------ */

  function normAlign(a) {
    a = String(a || '').toLowerCase();
    if (a === 'left' || a === 'right' || a === 'center') return a;
    return 'center';
  }

  function convertMtable(node, state) {
    var kids = childElements(node);
    var rowNodes = [];
    var loose = [];
    var i;
    for (i = 0; i < kids.length; i++) {
      var n = localName(kids[i]);
      if (n === 'mtr' || n === 'mlabeledtr') rowNodes.push(kids[i]);
      else loose.push(kids[i]);
    }
    if (!rowNodes.length) {
      if (!loose.length) return '';
      var cellsLoose = [];
      for (i = 0; i < loose.length; i++) cellsLoose.push(wrapEl('e', safeConvert(loose[i], state)));
      return '<m:m><m:mPr><m:mcs><m:mc><m:mcPr><m:count m:val="' + loose.length
        + '"/><m:mcJc m:val="center"/></m:mcPr></m:mc></m:mcs></m:mPr><m:mr>'
        + cellsLoose.join('') + '</m:mr></m:m>';
    }

    var rowCells = [];
    var colCount = 0;
    for (i = 0; i < rowNodes.length; i++) {
      var rk = childElements(rowNodes[i]);
      var cellNodes = [];
      var c;
      for (c = 0; c < rk.length; c++) {
        if (localName(rk[c]) === 'mtd') cellNodes.push(rk[c]);
      }
      var xmls = [];
      if (cellNodes.length) {
        for (c = 0; c < cellNodes.length; c++) xmls.push(convertInner(cellNodes[c], state));
      } else {
        xmls.push('');
      }
      rowCells.push(xmls);
      if (xmls.length > colCount) colCount = xmls.length;
    }
    if (colCount === 0) return '';

    var aligns = [];
    var ca = attr(node, 'columnalign');
    if (ca) {
      var parts = String(ca).replace(/^\s+|\s+$/g, '').split(/\s+/);
      for (i = 0; i < parts.length; i++) aligns.push(normAlign(parts[i]));
    }
    while (aligns.length < colCount) aligns.push(aligns.length ? aligns[aligns.length - 1] : 'center');

    // Group consecutive equal alignments into m:mc entries. m:count max is 64.
    var mcs = '';
    var gi = 0;
    while (gi < colCount) {
      var al = aligns[gi] || 'center';
      var gj = gi;
      while (gj < colCount && aligns[gj] === al && (gj - gi) < 64) gj++;
      mcs += '<m:mc><m:mcPr><m:count m:val="' + (gj - gi) + '"/><m:mcJc m:val="' + al + '"/></m:mcPr></m:mc>';
      gi = gj;
    }

    var rowsXml = '';
    for (i = 0; i < rowCells.length; i++) {
      var rowXml = '';
      for (var cc = 0; cc < colCount; cc++) rowXml += wrapEl('e', rowCells[i][cc] || '');
      rowsXml += '<m:mr>' + rowXml + '</m:mr>';
    }
    return '<m:m><m:mPr><m:mcs>' + mcs + '</m:mcs></m:mPr>' + rowsXml + '</m:m>';
  }

  /* ------------------------------------------------------------------ */
  /* mmultiscripts                                                       */
  /* ------------------------------------------------------------------ */

  function convertMultiscripts(node, state) {
    var kids = childElements(node);
    if (!kids.length) return '';
    var baseXml = safeConvert(kids[0], state);
    var i = 1;
    var postSub = null;
    var postSup = null;
    var preSub = null;
    var preSup = null;
    var seenPrescripts = false;
    while (i < kids.length) {
      if (localName(kids[i]) === 'mprescripts') {
        seenPrescripts = true;
        i++;
        break;
      }
      if (postSub === null && postSup === null) {
        postSub = isNoneNode(kids[i]) ? null : kids[i];
        postSup = (i + 1 < kids.length && !isNoneNode(kids[i + 1])) ? kids[i + 1] : null;
      }
      i += 2;
    }
    if (seenPrescripts && i < kids.length) {
      preSub = isNoneNode(kids[i]) ? null : kids[i];
      preSup = (i + 1 < kids.length && !isNoneNode(kids[i + 1])) ? kids[i + 1] : null;
    }
    var postSubXml = postSub ? safeConvert(postSub, state) : '';
    var postSupXml = postSup ? safeConvert(postSup, state) : '';
    var xml = baseXml;
    if (postSubXml && postSupXml) {
      xml = '<m:sSubSup>' + wrapEl('e', xml) + wrapEl('sub', postSubXml) + wrapEl('sup', postSupXml) + '</m:sSubSup>';
    } else if (postSubXml) {
      xml = '<m:sSub>' + wrapEl('e', xml) + wrapEl('sub', postSubXml) + '</m:sSub>';
    } else if (postSupXml) {
      xml = '<m:sSup>' + wrapEl('e', xml) + wrapEl('sup', postSupXml) + '</m:sSup>';
    }
    var preSubXml = preSub ? safeConvert(preSub, state) : '';
    var preSupXml = preSup ? safeConvert(preSup, state) : '';
    if (preSubXml || preSupXml) {
      xml = '<m:sPre>' + wrapEl('sub', preSubXml) + wrapEl('sup', preSupXml) + wrapEl('e', xml) + '</m:sPre>';
    }
    return xml;
  }

  /* ------------------------------------------------------------------ */
  /* mfenced -> m:d                                                      */
  /* ------------------------------------------------------------------ */

  function convertMfenced(node, state) {
    var openChr = attr(node, 'open');
    if (openChr === null) openChr = '(';
    var closeChr = attr(node, 'close');
    if (closeChr === null) closeChr = ')';
    var seps = attr(node, 'separators');
    if (seps === null) seps = ',';
    var sepChr = seps ? String(seps).charAt(0) : '';
    var kids = childElements(node);
    var es = '';
    if (kids.length) {
      for (var i = 0; i < kids.length; i++) es += wrapEl('e', safeConvert(kids[i], state));
    } else {
      es = '<m:e/>';
    }
    var dPr = '<m:dPr><m:begChr m:val="' + escAttr(openChr) + '"/>'
      + (sepChr ? '<m:sepChr m:val="' + escAttr(sepChr) + '"/>' : '')
      + '<m:endChr m:val="' + escAttr(closeChr) + '"/></m:dPr>';
    return '<m:d>' + dPr + es + '</m:d>';
  }

  /* ------------------------------------------------------------------ */
  /* mspace                                                              */
  /* ------------------------------------------------------------------ */

  function mspaceText(width) {
    if (width === null || width === undefined) return '';
    var m = /^\s*([+-]?(?:\d+\.?\d*|\.\d+))\s*(em|ex|px|pt|pc|mu|%)?\s*$/i.exec(String(width));
    if (!m) return '';
    var val = parseFloat(m[1]);
    var unit = (m[2] || 'em').toLowerCase();
    var em;
    if (unit === 'em') em = val;
    else if (unit === 'ex') em = val * 0.5;
    else if (unit === 'px') em = val / 16;
    else if (unit === 'pt') em = val / 12;
    else if (unit === 'pc') em = val; // 1pc = 12pt = 1em
    else if (unit === 'mu') em = val / 18;
    else if (unit === '%') em = val / 100;
    else em = val;
    if (!(em > 0)) return '';
    if (em >= 0.75) {
      var n = Math.round(em);
      if (n < 1) n = 1;
      if (n > 12) n = 12;
      var s = '';
      for (var i = 0; i < n; i++) s += '\u2003';
      return s;
    }
    if (em >= 0.4) return '\u2004';
    if (em >= 0.15) return '\u2005';
    return '\u2009';
  }

  /* ------------------------------------------------------------------ */
  /* Node dispatch                                                       */
  /* ------------------------------------------------------------------ */

  function convertInner(node, state) {
    if (!node) return '';
    var kids = childElements(node);
    if (kids.length) return convertChildren(kids, state);
    var txt = sanitizeText(textOf(node));
    // Whitespace-only containers (e.g. <math>   </math>) carry no content.
    if (!txt || !txt.replace(/[\s\u200B]+/g, '')) return '';
    return run(txt, 'p', null, false);
  }

  function convertLeaf(node, name, state) {
    var kids = childElements(node);
    if (kids.length) return convertChildren(kids, state);

    var text = sanitizeText(textOf(node));

    if (name === 'mo') {
      text = text.replace(/[\u2061-\u2064]/g, '');
      if (!text) return '';
      var mv = variantStyle(attr(node, 'mathvariant'), 'p');
      return run(text, mv.sty, mv.scr, false);
    }
    if (name === 'mtext' || name === 'ms') {
      if (!text) return '';
      return run(text, null, null, true); // <m:nor/>: upright normal text (CJK etc.)
    }
    if (name === 'mn') {
      if (!text) return '';
      var nv = variantStyle(attr(node, 'mathvariant'), 'p');
      return run(text, nv.sty, nv.scr, false);
    }
    if (name === 'mglyph') {
      var alt = attr(node, 'alt');
      return alt ? run(alt, 'p', null, false) : '';
    }
    // mi
    if (!text) return '';
    var va = attr(node, 'mathvariant');
    var st;
    if (va !== null && va !== '') {
      st = variantStyle(va, 'i');
    } else {
      // Single letters are italic in math; multi-letter names (sin, cos, lim,
      // operatorname, ...) are upright function names.
      st = { sty: codePointLength(text.replace(/^\s+|\s+$/g, '')) <= 1 ? 'i' : 'p', scr: null };
    }
    return run(text, st.sty, st.scr, false);
  }

  function convertNode(node, state) {
    if (!node) return '';
    if (node.nodeType === 3 || node.nodeType === 4) {
      var tv = sanitizeText(node.nodeValue || '');
      return tv ? run(tv, 'p', null, false) : '';
    }
    if (node.nodeType === 9 || node.nodeType === 11) {
      return convertInner(node, state);
    }
    if (node.nodeType !== 1) return '';

    state = state || { display: false };
    var name = localName(node);
    var i;

    switch (name) {
      case 'math': {
        var st = (attr(node, 'display') === 'block') ? { display: true } : state;
        return convertInner(node, st);
      }
      case 'semantics': {
        var sk = childElements(node);
        for (i = 0; i < sk.length; i++) {
          var sn = localName(sk[i]);
          if (sn !== 'annotation' && sn !== 'annotation-xml') return safeConvert(sk[i], state);
        }
        return '';
      }
      case 'annotation':
      case 'annotation-xml':
        return '';

      case 'mrow':
      case 'mpadded':
      case 'mphantom':
      case 'maction':
      case 'merror':
      case 'mtd':
      case 'mlabeledtr':
        return convertInner(node, state);

      case 'mstyle': {
        var ds = attr(node, 'displaystyle');
        var st2 = state;
        if (ds === 'true' || ds === '1') st2 = { display: true };
        else if (ds === 'false' || ds === '0') st2 = { display: false };
        return convertInner(node, st2);
      }

      case 'menclose': {
        var notation = String(attr(node, 'notation') || '').toLowerCase();
        var inner = convertInner(node, state);
        if (!inner) return '';
        var bpr = '';
        if (notation.indexOf('horizontalstrike') >= 0) bpr += '<m:strikeH m:val="1"/>';
        if (notation.indexOf('verticalstrike') >= 0) bpr += '<m:strikeV m:val="1"/>';
        if (notation.indexOf('updiagonalstrike') >= 0) bpr += '<m:strikeBLTR m:val="1"/>';
        if (notation.indexOf('downdiagonalstrike') >= 0) bpr += '<m:strikeTLBR m:val="1"/>';
        var boxed = notation.indexOf('box') >= 0 || bpr !== '';
        if (!boxed) return inner;
        return '<m:borderBox>' + (bpr ? '<m:borderBoxPr>' + bpr + '</m:borderBoxPr>' : '')
          + wrapEl('e', inner) + '</m:borderBox>';
      }

      case 'mi':
      case 'mn':
      case 'mo':
      case 'mtext':
      case 'ms':
      case 'mglyph':
        return convertLeaf(node, name, state);

      case 'mspace': {
        var sp = mspaceText(attr(node, 'width'));
        return sp ? run(sp, 'p', null, false) : '';
      }
      case 'none':
      case 'mprescripts':
        return '';

      case 'mfrac': {
        var fk = childElements(node);
        if (!fk.length) return '';
        var numXml = safeConvert(fk[0], state);
        var denXml = fk.length > 1 ? safeConvert(fk[1], state) : '';
        var lt = attr(node, 'linethickness');
        var zero = false;
        if (lt !== null) {
          var lm = /^\s*([+-]?(?:\d+\.?\d*|\.\d+))\s*(?:[a-z%]+)?\s*$/i.exec(String(lt));
          if (lm && parseFloat(lm[1]) === 0) zero = true;
        }
        var fpr = zero ? '<m:fPr><m:type m:val="noBar"/></m:fPr>' : '';
        return '<m:f>' + fpr + wrapEl('num', numXml) + wrapEl('den', denXml) + '</m:f>';
      }

      case 'msqrt': {
        var sq = convertInner(node, state);
        return '<m:rad><m:radPr><m:degHide m:val="1"/></m:radPr><m:deg/>' + wrapEl('e', sq) + '</m:rad>';
      }

      case 'mroot': {
        var rk = childElements(node);
        if (!rk.length) return '';
        var re = safeConvert(rk[0], state);
        var rd = rk.length > 1 ? safeConvert(rk[1], state) : '';
        return '<m:rad><m:radPr><m:degHide m:val="0"/></m:radPr>' + wrapEl('deg', rd) + wrapEl('e', re) + '</m:rad>';
      }

      case 'msup':
      case 'msub':
      case 'msubsup': {
        // Normally handled by convertChildren (which can attach following
        // siblings as the n-ary operand); this direct path is for isolated
        // nodes passed as an argument or at the root.
        var ns = getNarySpec(node);
        if (ns) return buildNary(ns, [], state);
        var ss = childElements(node);
        if (!ss.length) return '';
        var se = safeConvert(ss[0], state);
        var ssub = (name === 'msub' || name === 'msubsup') && ss.length > 1 ? safeConvert(ss[1], state) : '';
        var ssup = name === 'msup' ? (ss.length > 1 ? safeConvert(ss[1], state) : '')
          : (name === 'msubsup' && ss.length > 2 ? safeConvert(ss[2], state) : '');
        // Inline limits: \lim_{x\to0} etc. arrive as msub(mrow[lim,], lim)
        // (see LIMIT_FUNCTIONS). Display mode arrives as munder and is handled
        // in convertUnderOver; normalize both to m:limLow / m:limUpp.
        if (name === 'msub' && ssub && limitFunctionName(ss[0])) {
          return limLowXml(se, ssub);
        }
        if (name === 'msubsup' && ssub && limitFunctionName(ss[0])) {
          return limUppXml(limLowXml(se, ssub), ssup);
        }
        if (name === 'msup') return '<m:sSup>' + wrapEl('e', se) + wrapEl('sup', ssup) + '</m:sSup>';
        if (name === 'msub') return '<m:sSub>' + wrapEl('e', se) + wrapEl('sub', ssub) + '</m:sSub>';
        return '<m:sSubSup>' + wrapEl('e', se) + wrapEl('sub', ssub) + wrapEl('sup', ssup) + '</m:sSubSup>';
      }

      case 'munder':
      case 'mover':
      case 'munderover':
        return convertUnderOver(node, state);

      case 'mfenced':
        return convertMfenced(node, state);

      case 'mtable':
        return convertMtable(node, state);

      case 'mmultiscripts':
        return convertMultiscripts(node, state);

      default: {
        // Unknown MathML element: recurse into children; otherwise keep text.
        var uk = childElements(node);
        if (uk.length) return convertChildren(uk, state);
        var ut = sanitizeText(textOf(node));
        return ut ? run(ut, 'p', null, false) : '';
      }
    }
  }

  // Recursion guard: a single bad child must not lose its siblings.
  function safeConvert(node, state) {
    try {
      return convertNode(node, state);
    } catch (e) {
      return fallbackRunForNode(node);
    }
  }

  function convertChildren(children, state) {
    if (!children || !children.length) return '';
    state = state || { display: false };
    var out = '';
    for (var i = 0; i < children.length; i++) {
      var ch = children[i];
      var nary = getNarySpec(ch);
      if (nary) {
        out += buildNary(nary, children.slice(i + 1), state);
        break;
      }
      if (ch && ch.nodeType === 1) {
        var grp = tryFenceGroup(children, i, state);
        if (grp) {
          out += grp.xml;
          i = grp.next;
          continue;
        }
      }
      out += safeConvert(ch, state);
    }
    return out;
  }

  /* ------------------------------------------------------------------ */
  /* Input handling + text fallback                                      */
  /* ------------------------------------------------------------------ */

  // Visible text of a MathML node with annotations excluded (used only for
  // fallback / degraded output).
  function visibleText(node) {
    if (!node) return '';
    var t = node.nodeType;
    if (t === 3 || t === 4) return node.nodeValue || '';
    if (t === 9 || t === 11) {
      var s = '';
      var cc = node.childNodes || [];
      for (var i = 0; i < cc.length; i++) s += visibleText(cc[i]);
      return s;
    }
    if (t !== 1) return '';
    var name = localName(node);
    if (name === 'annotation' || name === 'annotation-xml') return '';
    if (name === 'mspace') return ' ';
    var kids = node.childNodes || [];
    var out = '';
    for (var j = 0; j < kids.length; j++) out += visibleText(kids[j]);
    return out;
  }

  function fallbackTextClean(s) {
    return sanitizeText(String(s === null || s === undefined ? '' : s))
      .replace(/[\u2061-\u2064]/g, '')
      .replace(/^\s+|\s+$/g, '');
  }

  function fallbackRunForNode(node) {
    try {
      var txt = fallbackTextClean(visibleText(node));
      if (!txt) return '';
      return run(txt, 'p', null, false);
    } catch (e) {
      return '';
    }
  }

  function decodeBasicEntities(s) {
    return String(s)
      .replace(/&#x([0-9a-f]+);/gi, function (_, h) {
        var cp = parseInt(h, 16);
        if (!isFinite(cp) || cp < 0 || cp > 0x10FFFF) return '';
        if (cp <= 0xFFFF) return String.fromCharCode(cp);
        cp -= 0x10000;
        return String.fromCharCode(0xD800 + (cp >> 10), 0xDC00 + (cp & 0x3FF));
      })
      .replace(/&#(\d+);/g, function (_, d) {
        var cp = parseInt(d, 10);
        if (!isFinite(cp) || cp < 0 || cp > 0x10FFFF) return '';
        if (cp <= 0xFFFF) return String.fromCharCode(cp);
        cp -= 0x10000;
        return String.fromCharCode(0xD800 + (cp >> 10), 0xDC00 + (cp & 0x3FF));
      })
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&apos;/g, "'")
      .replace(/&nbsp;/g, '\u00A0')
      .replace(/&amp;/g, '&');
  }

  function stripMathmlString(str) {
    var s = String(str);
    s = s.replace(/<annotation(?:-xml)?\b[\s\S]*?<\/annotation(?:-xml)?\s*>/gi, '');
    s = s.replace(/<[^>]*>/g, '');
    s = decodeBasicEntities(s);
    return fallbackTextClean(s).replace(/\s+/g, ' ').replace(/^\s+|\s+$/g, '');
  }

  function hasParserError(doc) {
    try {
      if (!doc || !doc.documentElement) return true;
      if (localName(doc.documentElement) === 'parsererror') return true;
      var list = doc.getElementsByTagName ? doc.getElementsByTagName('parsererror') : null;
      if (list && list.length) return true;
      var list2 = doc.getElementsByTagNameNS ? doc.getElementsByTagNameNS('*', 'parsererror') : null;
      if (list2 && list2.length) return true;
    } catch (e) { /* ignore */ }
    return false;
  }

  function parseMathString(str) {
    var s = String(str);
    if (typeof DOMParser !== 'undefined') {
      try {
        var doc = new DOMParser().parseFromString(s, 'application/xml');
        if (doc && !hasParserError(doc) && doc.documentElement) return doc.documentElement;
      } catch (e) { /* fall through */ }
    }
    // Tolerant HTML parse fallback (handles fragments / HTML entities).
    if (typeof document !== 'undefined' && document && typeof document.createElement === 'function') {
      try {
        var div = document.createElement('div');
        div.innerHTML = s;
        var m = div.querySelector ? div.querySelector('math') : null;
        if (m) return m;
        if (div.firstElementChild) return div.firstElementChild;
      } catch (e2) { /* ignore */ }
    }
    return null;
  }

  function resolveInput(input) {
    if (input && typeof input === 'object') {
      var t = input.nodeType;
      if (t === 9) return input.documentElement || null;
      if (t === 1 || t === 11) return input;
      return null;
    }
    if (input === null || input === undefined) return null;
    return parseMathString(String(input));
  }

  function fallbackTextForInput(input) {
    try {
      if (input && typeof input === 'object') {
        var t = input.nodeType;
        if (t === 1 || t === 9 || t === 11) return fallbackTextClean(visibleText(input));
        if (t === 3 || t === 4) return fallbackTextClean(input.nodeValue || '');
        return '';
      }
      if (input === null || input === undefined) return '';
      return stripMathmlString(String(input));
    } catch (e) {
      return '';
    }
  }

  /* ------------------------------------------------------------------ */
  /* Public API                                                          */
  /* ------------------------------------------------------------------ */

  function mathmlToOmmlInner(mathOrString) {
    var inner = '';
    try {
      var node = resolveInput(mathOrString);
      if (node) inner = convertNode(node, { display: false });
    } catch (e) {
      inner = '';
    }
    if (!inner) {
      var ft = fallbackTextForInput(mathOrString);
      if (ft) inner = run(ft, 'p', null, false);
    }
    return inner || '';
  }

  function mathmlToOmmlString(mathOrString) {
    var inner = '';
    try {
      inner = mathmlToOmmlInner(mathOrString);
    } catch (e) {
      inner = '';
      try {
        var ft = fallbackTextForInput(mathOrString);
        if (ft) inner = run(ft, 'p', null, false);
      } catch (e2) { inner = ''; }
    }
    return '<m:oMath>' + inner + '</m:oMath>';
  }

  var api = {
    mathmlToOmmlString: mathmlToOmmlString,
    mathmlToOmmlInner: mathmlToOmmlInner
  };

  if (typeof window !== 'undefined') {
    window.QuilldoveMathOmml = api;
  }
  if (global && typeof global === 'object' && !global.QuilldoveMathOmml) {
    try { global.QuilldoveMathOmml = api; } catch (e) { /* ignore */ }
  }
  if (typeof module !== 'undefined' && module && module.exports) {
    module.exports = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : (typeof window !== 'undefined' ? window : this));
