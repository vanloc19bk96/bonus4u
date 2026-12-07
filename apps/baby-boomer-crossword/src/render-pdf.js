'use strict';

const { composePage } = require('./compose');
const { FONT_NAME, getJsPDF, registerFonts } = require('./typeset');

function drawOps(doc, ops) {
  let curFont = '';
  let curSize = 0;
  doc.setDrawColor(0, 0, 0);
  doc.setTextColor(0, 0, 0);
  for (const op of ops) {
    if (op.t === 'rect') {
      if (op.fill === '#000') doc.setFillColor(0, 0, 0);
      else doc.setFillColor(255, 255, 255);
      if (op.sw) doc.setLineWidth(op.sw);
      const style = op.fill && op.sw ? 'FD' : op.fill ? 'F' : 'S';
      doc.rect(op.x, op.y, op.w, op.h, style);
    } else if (op.t === 'line') {
      doc.setLineWidth(op.w);
      doc.line(op.x1, op.y1, op.x2, op.y2);
    } else if (op.t === 'text') {
      const style = op.bold ? 'bold' : 'normal';
      if (style !== curFont) {
        doc.setFont(FONT_NAME, style);
        curFont = style;
      }
      if (op.size !== curSize) {
        doc.setFontSize(op.size);
        curSize = op.size;
      }
      doc.text(op.s, op.x, op.y, { align: op.align || 'left' });
    }
  }
}

function fileBaseName(state) {
  const raw = (state.settings.bookTitle || '').trim() || 'crossword';
  return raw.replace(/[^\w\-]+/g, '_').replace(/^_+|_+$/g, '') || 'crossword';
}

/**
 * Build and save the interior PDF. `onProgress(done, total)` is called as
 * pages are drawn; the work yields to the browser so the page stays responsive.
 */
async function exportPdf(state, plan, onProgress) {
  const jsPDF = getJsPDF();
  if (!jsPDF) throw new Error('jsPDF not loaded');
  const doc = new jsPDF({
    unit: 'pt',
    format: [plan.pageW, plan.pageH],
    orientation: 'portrait',
    compress: true,
  });
  registerFonts(doc);
  doc.setProperties({
    title: state.settings.bookTitle || 'Crossword interior',
    creator: '',
  });

  for (let i = 0; i < plan.pages.length; i++) {
    if (i > 0) doc.addPage([plan.pageW, plan.pageH], 'portrait');
    const { ops } = composePage(plan.pages[i], i + 1, plan, state);
    drawOps(doc, ops);
    if (onProgress && (i % 4 === 3 || i === plan.pages.length - 1)) {
      onProgress(i + 1, plan.pages.length);
      await new Promise((r) => setTimeout(r, 0));
    }
  }

  const name = `${fileBaseName(state)}-interior.pdf`;
  doc.save(name);
  return { pageCount: plan.pages.length, name };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { exportPdf, drawOps, fileBaseName };
}
