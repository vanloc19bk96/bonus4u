'use strict';

const { PT } = require('./constants');
const { composePage } = require('./compose');

// "CW Sans" is the embedded PDF font, registered as @font-face by the UI so
// the preview uses the very same glyphs and metrics as the exported PDF.
const FONT_STACK = 'CW Sans, Source Sans Pro, Segoe UI, Arial, sans-serif';
const ANCHOR = { left: 'start', center: 'middle', right: 'end' };

function esc(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function r2(n) {
  return Math.round(n * 100) / 100;
}

function opsToSvg(ops) {
  const out = [];
  for (const op of ops) {
    if (op.t === 'rect') {
      const stroke = op.sw ? ` stroke="#000" stroke-width="${op.sw}"` : '';
      out.push(
        `<rect x="${r2(op.x)}" y="${r2(op.y)}" width="${r2(op.w)}" height="${r2(op.h)}" fill="${op.fill || 'none'}"${stroke}/>`
      );
    } else if (op.t === 'line') {
      out.push(
        `<line x1="${r2(op.x1)}" y1="${r2(op.y1)}" x2="${r2(op.x2)}" y2="${r2(op.y2)}" stroke="#000" stroke-width="${op.w}"/>`
      );
    } else if (op.t === 'text') {
      const weight = op.bold ? ' font-weight="700"' : '';
      out.push(
        `<text x="${r2(op.x)}" y="${r2(op.y)}" font-size="${op.size}"${weight} text-anchor="${ANCHOR[op.align] || 'start'}">${esc(op.s)}</text>`
      );
    }
  }
  return out.join('');
}

function renderPageSvg(page, pageIndex, plan, state, opts) {
  const settings = state.settings;
  const { pageW, pageH } = plan;
  const { ops, box } = composePage(page, pageIndex, plan, state);
  const parts = [];

  parts.push(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${pageW} ${pageH}" role="img" aria-label="Page ${pageIndex}" font-family="${FONT_STACK}" preserveAspectRatio="xMidYMid meet">`
  );
  parts.push(`<rect x="0" y="0" width="${pageW}" height="${pageH}" fill="#fff"/>`);

  if (opts && opts.showMargins) {
    const safe = box.safe || box;
    if (settings.bleed) {
      const tw = settings.trim.w * PT;
      const th = settings.trim.h * PT;
      const ox = box.isRecto ? 0 : pageW - tw;
      parts.push(
        `<rect x="${ox}" y="${(pageH - th) / 2}" width="${tw}" height="${th}" fill="none" stroke="#1f7ad1" stroke-width="1"/>`
      );
    }
    // Inside (gutter) margin, tinted like the other Bonus4U makers
    const gx = box.isRecto ? 0 : safe.x + safe.w;
    const gw = box.isRecto ? safe.x : pageW - (safe.x + safe.w);
    parts.push(`<rect x="${gx}" y="0" width="${gw}" height="${pageH}" fill="rgba(31,122,209,.08)"/>`);
    parts.push(
      `<rect x="${safe.x}" y="${safe.y}" width="${safe.w}" height="${safe.h}" fill="none" stroke="#1f7ad1" stroke-width="0.8" stroke-dasharray="4 3"/>`
    );
  }

  parts.push(opsToSvg(ops));

  if (page.type === 'blank' && opts && opts.markBlank !== false) {
    // Preview-only hint; nothing is printed on blank pages.
    parts.push(
      `<text x="${pageW / 2}" y="${pageH / 2}" font-size="11" text-anchor="middle" fill="#b9b2a5">This page stays blank</text>`
    );
  }

  parts.push('</svg>');
  return parts.join('');
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { renderPageSvg, opsToSvg };
}
