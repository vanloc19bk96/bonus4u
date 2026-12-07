'use strict';

/**
 * Shared typesetting: font registration, text measurement, wrapping and the
 * clue-block layout. Layout (page planning), the SVG preview and the PDF all
 * use the same functions here, so what is measured is exactly what is drawn.
 *
 * Clue blocks are returned as a display list of draw ops:
 *   { t: 'text', x, y, s, size, bold, align: 'left'|'center'|'right' }
 *   { t: 'line', x1, y1, x2, y2, w }
 * (y of a text op is its baseline, in pt, top-left page origin)
 */

const FONT_NAME = 'SourceSans';

// Glyphs present in the embedded (subset) Source Sans beyond printable ASCII.
const EXTRA_GLYPHS = new Set(['—', '–', '‘', '’', '“', '”', '©']);
const CHAR_MAP = {
  '…': '...',
  '·': '-',
  '•': '-',
  ' ': ' ',
  '×': 'x',
  '′': "'",
  '″': '"',
  '½': '1/2',
  '¼': '1/4',
  '¾': '3/4',
  '°': ' deg',
};

/** Make text printable with the embedded font (é→e, …→..., drops unknown glyphs). */
function printable(text) {
  let s = String(text == null ? '' : text).replace(
    /[…·• ×′″½¼¾°]/g,
    (c) => CHAR_MAP[c]
  );
  s = s.normalize('NFKD').replace(/[̀-ͯ]/g, '');
  let out = '';
  for (const ch of s) {
    const code = ch.codePointAt(0);
    if ((code >= 0x20 && code <= 0x7e) || EXTRA_GLYPHS.has(ch)) out += ch;
    else if (/\s/.test(ch)) out += ' ';
  }
  return out.replace(/\s+/g, ' ').trim();
}

function needsSimplifying(text) {
  return printable(text) !== String(text == null ? '' : text).replace(/\s+/g, ' ').trim();
}

function getJsPDF() {
  if (typeof jspdf !== 'undefined' && jspdf.jsPDF) return jspdf.jsPDF;
  if (typeof window !== 'undefined' && window.jspdf && window.jspdf.jsPDF) {
    return window.jspdf.jsPDF;
  }
  return null;
}

function hasFonts() {
  return typeof FONT_REGULAR_B64 !== 'undefined' && typeof FONT_BOLD_B64 !== 'undefined';
}

function registerFonts(doc) {
  if (!hasFonts()) throw new Error('Embedded fonts missing');
  doc.addFileToVFS('SourceSans.ttf', FONT_REGULAR_B64);
  doc.addFont('SourceSans.ttf', FONT_NAME, 'normal');
  doc.addFileToVFS('SourceSans-Bold.ttf', FONT_BOLD_B64);
  doc.addFont('SourceSans-Bold.ttf', FONT_NAME, 'bold');
  doc.setFont(FONT_NAME, 'normal');
}

/* ---------- measurement ---------- */

let measureDoc; // undefined = not tried yet, null = unavailable (Node / no jsPDF)
function getMeasureDoc() {
  if (measureDoc !== undefined) return measureDoc;
  measureDoc = null;
  try {
    const J = getJsPDF();
    if (J && hasFonts()) {
      const d = new J({ unit: 'pt', format: [612, 792] });
      registerFonts(d);
      measureDoc = d;
    }
  } catch (e) {
    measureDoc = null;
  }
  return measureDoc;
}

// Conservative fallback (slightly wider than Source Sans) for Node tests.
function approxUnitWidth(str, bold) {
  let w = 0;
  for (const ch of str) {
    if (ch === ' ') w += 0.2;
    else if (/[MW]/.test(ch)) w += 0.8;
    else if (/[A-Z]/.test(ch)) w += 0.6;
    else if (/[mw]/.test(ch)) w += 0.76;
    else if (/[a-z0-9]/.test(ch)) w += 0.52;
    else w += 0.36;
  }
  return w * (bold ? 1.05 : 1);
}

const widthCache = new Map();
function unitWidth(str, bold) {
  const key = (bold ? 'b|' : 'r|') + str;
  let u = widthCache.get(key);
  if (u == null) {
    const doc = getMeasureDoc();
    if (doc) {
      doc.setFont(FONT_NAME, bold ? 'bold' : 'normal');
      u = doc.getStringUnitWidth(str);
    } else {
      u = approxUnitWidth(str, bold);
    }
    widthCache.set(key, u);
  }
  return u;
}

function textWidth(str, size, bold) {
  // Sum per word so the cache stays small; matches jsPDF (no kerning).
  const words = String(str).split(' ');
  let w = 0;
  for (let i = 0; i < words.length; i++) {
    if (words[i]) w += unitWidth(words[i], bold);
    if (i > 0) w += unitWidth(' ', bold);
  }
  return w * size;
}

/** Greedy word wrap to maxW (pt). A single over-long word gets its own line. */
function wrapText(text, maxW, size, bold) {
  const words = printable(text).split(' ').filter(Boolean);
  if (!words.length) return [''];
  const space = unitWidth(' ', bold) * size;
  const lines = [];
  let cur = '';
  let curW = 0;
  for (const word of words) {
    const ww = unitWidth(word, bold) * size;
    if (!cur) {
      cur = word;
      curW = ww;
    } else if (curW + space + ww <= maxW + 0.01) {
      cur += ' ' + word;
      curW += space + ww;
    } else {
      lines.push(cur);
      cur = word;
      curW = ww;
    }
  }
  if (cur) lines.push(cur);
  return lines;
}

function ellipsize(text, maxW, size, bold) {
  let s = printable(text);
  if (textWidth(s, size, bold) <= maxW) return s;
  while (s.length > 1 && textWidth(s + '...', size, bold) > maxW) {
    s = s.slice(0, -1).trimEnd();
  }
  return s + '...';
}

/** Largest size in [minSize, maxSize] (0.5pt steps) that fits one line; else ellipsize at minSize. */
function fitText(text, maxW, maxSize, minSize, bold) {
  const s = printable(text);
  for (let size = maxSize; size >= minSize - 0.001; size -= 0.5) {
    if (textWidth(s, size, bold) <= maxW) return { text: s, size };
  }
  return { text: ellipsize(s, maxW, minSize, bold), size: minSize };
}

/* ---------- clue block ---------- */

const CLUE_LEADING = 1.25; // line height / font size
const CLUE_SPACING = 0.3; // extra space between clues, × font size

function clueListOps(heading, list, x, y, colW, size, ops) {
  const headSize = size + 1;
  let top = y;
  ops.push({ t: 'text', x, y: top + headSize, s: heading, size: headSize, bold: true, align: 'left' });
  const ruleY = top + headSize * 1.3;
  ops.push({ t: 'line', x1: x, y1: ruleY, x2: x + colW, y2: ruleY, w: 0.75 });
  top = ruleY + size * 0.4;

  const numLabels = list.map((c) => `${c.number}.`);
  const numW = numLabels.reduce((m, s) => Math.max(m, textWidth(s, size, true)), 0);
  const numRight = x + numW;
  const textX = numRight + size * 0.4;
  const textW = Math.max(size * 4, x + colW - textX);
  const lineH = size * CLUE_LEADING;

  list.forEach((c, i) => {
    const lines = wrapText(c.clue, textW, size, false);
    lines.forEach((line, li) => {
      const base = top + size;
      if (li === 0) {
        ops.push({ t: 'text', x: numRight, y: base, s: numLabels[i], size, bold: true, align: 'right' });
      }
      ops.push({ t: 'text', x: textX, y: base, s: line, size, bold: false, align: 'left' });
      top += lineH;
    });
    if (i < list.length - 1) top += size * CLUE_SPACING;
  });
  // include descenders of the last line
  return top + size * 0.25 - y;
}

/**
 * Lay out ACROSS / DOWN clues inside width w starting at (x, y).
 * @returns {{ ops: Array, height: number }}
 */
function layoutClues(result, x, y, w, columns, size) {
  const ops = [];
  if (!result) return { ops, height: 0 };
  const across = result.across || [];
  const down = result.down || [];

  if (columns === 2) {
    const gap = Math.max(16, size * 1.4);
    const colW = (w - gap) / 2;
    const hA = across.length ? clueListOps('ACROSS', across, x, y, colW, size, ops) : 0;
    const hD = down.length ? clueListOps('DOWN', down, x + colW + gap, y, colW, size, ops) : 0;
    return { ops, height: Math.max(hA, hD) };
  }

  let h = 0;
  if (across.length) h += clueListOps('ACROSS', across, x, y, w, size, ops);
  if (across.length && down.length) h += size;
  if (down.length) h += clueListOps('DOWN', down, x, y + h, w, size, ops);
  return { ops, height: h };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    FONT_NAME,
    printable,
    needsSimplifying,
    getJsPDF,
    hasFonts,
    registerFonts,
    textWidth,
    wrapText,
    ellipsize,
    fitText,
    layoutClues,
  };
}
