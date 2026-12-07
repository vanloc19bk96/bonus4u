'use strict';

/**
 * Compose one book page into a renderer-agnostic display list.
 * The SVG preview and the PDF export both draw these ops, so the preview is
 * an exact proof of the printed page.
 *
 *   { t: 'rect', x, y, w, h, fill: '#fff'|'#000'|null, sw }   (sw = stroke width, 0 = none)
 *   { t: 'line', x1, y1, x2, y2, w }
 *   { t: 'text', x, y, s, size, bold, align }
 */

const { MIN_LINE_PT } = require('./constants');
const {
  contentBox,
  PUZZLE_TITLE_SIZE,
  PUZZLE_TITLE_MIN,
  PUZZLE_TITLE_BAND,
  PUZZLE_GAP_AFTER_GRID,
  CLUES_PAGE_TOP,
} = require('./layout');
const { layoutClues, fitText, wrapText } = require('./typeset');

function startNumber(result, r, c) {
  const key = `${r},${c}`;
  return result.starts instanceof Map ? result.starts.get(key) : result.starts && result.starts[key];
}

function gridOps(result, x, y, cellPt, showLetters, filledBlocks, ops) {
  const numSize = Math.max(5.5, cellPt * 0.24);
  const letterSize = cellPt * 0.56;
  for (let r = 0; r < result.rows; r++) {
    for (let c = 0; c < result.cols; c++) {
      const ch = result.grid[r][c];
      const cx = x + c * cellPt;
      const cy = y + r * cellPt;
      if (ch == null) {
        if (filledBlocks) ops.push({ t: 'rect', x: cx, y: cy, w: cellPt, h: cellPt, fill: '#000', sw: 0 });
        continue;
      }
      ops.push({ t: 'rect', x: cx, y: cy, w: cellPt, h: cellPt, fill: '#fff', sw: MIN_LINE_PT });
      if (showLetters) {
        ops.push({
          t: 'text',
          x: cx + cellPt / 2,
          y: cy + cellPt / 2 + letterSize * 0.35,
          s: ch,
          size: letterSize,
          bold: true,
          align: 'center',
        });
      } else {
        const num = startNumber(result, r, c);
        if (num) {
          ops.push({
            t: 'text',
            x: cx + Math.max(1.5, cellPt * 0.07),
            y: cy + numSize * 0.92 + 1,
            s: String(num),
            size: numSize,
            bold: false,
            align: 'left',
          });
        }
      }
    }
  }
}

function headingOp(text, box, y, maxSize, minSize, ops) {
  const fit = fitText(text, box.w, maxSize, minSize, true);
  ops.push({ t: 'text', x: box.x + box.w / 2, y, s: fit.text, size: fit.size, bold: true, align: 'center' });
}

function composePage(page, pageIndex, plan, state) {
  const settings = state.settings;
  const box = contentBox(pageIndex, plan.boxOpts);
  const ops = [];
  const columns = settings.cluesColumns === 1 ? 1 : 2;

  if (page.type === 'title') {
    const title = (settings.bookTitle || '').trim() || 'Crossword Puzzles';
    let size = 34;
    let lines = wrapText(title, box.w * 0.9, size, true);
    while (lines.length > 3 && size > 20) {
      size -= 2;
      lines = wrapText(title, box.w * 0.9, size, true);
    }
    // Balance the lines (no lone last word): narrowest width with the same line count
    if (lines.length > 1) {
      let w = box.w * 0.9;
      while (w > 60 && wrapText(title, w - 6, size, true).length === lines.length) w -= 6;
      lines = wrapText(title, w, size, true);
    }
    let y = box.y + box.h * 0.32;
    for (const line of lines) {
      ops.push({ t: 'text', x: box.x + box.w / 2, y, s: line, size, bold: true, align: 'center' });
      y += size * 1.2;
    }
    const ruleY = y - size * 0.4 + 14;
    ops.push({ t: 'line', x1: box.x + box.w / 2 - 48, y1: ruleY, x2: box.x + box.w / 2 + 48, y2: ruleY, w: 1.5 });
  } else if (page.type === 'puzzle') {
    const result = state.puzzles[page.puzzleIndex].result;
    headingOp(page.title, box, box.y + PUZZLE_TITLE_SIZE, PUZZLE_TITLE_SIZE, PUZZLE_TITLE_MIN, ops);
    const cellPt = page.cellSize * 72;
    const gridW = result.cols * cellPt;
    const gridH = result.rows * cellPt;
    const gx = box.x + (box.w - gridW) / 2;
    const gy = box.y + PUZZLE_TITLE_BAND;
    gridOps(result, gx, gy, cellPt, false, settings.filledBlocks, ops);
    if (page.includeClues) {
      const block = layoutClues(result, box.x, gy + gridH + PUZZLE_GAP_AFTER_GRID, box.w, columns, page.clueFont || 12);
      ops.push(...block.ops);
    }
  } else if (page.type === 'clues') {
    const result = state.puzzles[page.puzzleIndex].result;
    headingOp(`${page.title} — Clues`, box, box.y + PUZZLE_TITLE_SIZE, PUZZLE_TITLE_SIZE, PUZZLE_TITLE_MIN, ops);
    const block = layoutClues(result, box.x, box.y + CLUES_PAGE_TOP, box.w, columns, page.clueFont || 12);
    ops.push(...block.ops);
  } else if (page.type === 'answers') {
    if (page.isFirstAnswers) headingOp('ANSWERS', box, box.y + 16, 16, 16, ops);
    const per = page.perPage || 4;
    const cols = per === 4 ? 2 : 1;
    const rows = per === 1 ? 1 : 2;
    const headerOffset = page.isFirstAnswers ? 28 : 8;
    const cellW = box.w / cols;
    const cellH = (box.h - headerOffset) / rows;

    page.items.forEach((item, idx) => {
      const result = state.puzzles[item.puzzleIndex].result;
      const ox = box.x + (idx % cols) * cellW;
      const oy = box.y + headerOffset + Math.floor(idx / cols) * cellH;
      const pad = 8;
      const label = fitText(item.title, cellW - pad * 2, 11, 7.5, true);
      ops.push({ t: 'text', x: ox + cellW / 2, y: oy + 12, s: label.text, size: label.size, bold: true, align: 'center' });
      const cellPt = Math.min((cellW - pad * 2) / result.cols, (cellH - 28) / result.rows);
      const gw = result.cols * cellPt;
      gridOps(result, ox + (cellW - gw) / 2, oy + 18, cellPt, true, settings.filledBlocks, ops);
    });
  }

  if (settings.pageNumbers && page.type !== 'title' && page.type !== 'blank') {
    const safe = box.safe || box;
    ops.push({
      t: 'text',
      x: safe.x + safe.w / 2,
      y: box.pageNumY != null ? box.pageNumY : plan.pageNumY,
      s: String(pageIndex),
      size: 10,
      bold: false,
      align: 'center',
    });
  }

  return { ops, box };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { composePage, gridOps };
}
