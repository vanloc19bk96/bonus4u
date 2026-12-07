'use strict';

const {
  PT,
  OUTSIDE_IN,
  TOP_IN,
  BOTTOM_IN,
  BLEED_IN,
  CONTENT_INSET_IN,
  PAGE_NUM_BAND_IN,
  DEFAULT_TITLE_FORMAT,
  gutterForPageCount,
  pageSizePts,
} = require('./constants');
const { layoutClues } = require('./typeset');

/**
 * Heading for a puzzle. Tokens: {n} = number, {title} = puzzle title.
 * When the puzzle has no title, {title} is dropped together with the
 * separator next to it ("Puzzle {n}: {title}" → "Puzzle 3").
 */
function puzzleTitle(settings, puzzle, index) {
  const n = String(index + 1);
  const title = String((puzzle && puzzle.title) || '').trim();
  let fmt = String(settings.puzzleTitleFormat || DEFAULT_TITLE_FORMAT);
  if (!title) {
    fmt = fmt
      .replace(/\s*[-–—:·|,]\s*\{title\}/g, '')
      .replace(/\{title\}\s*[-–—:·|,]\s*/g, '')
      .replace(/\{title\}/g, '');
  }
  const out = fmt.replace(/\{n\}/g, n).replace(/\{title\}/g, title).replace(/\s+/g, ' ').trim();
  return out || `Puzzle ${n}`;
}

/**
 * Boxes for a 1-based page index with mirrored margins.
 * - safe: KDP margin boundary (red dashed overlay)
 * - x/y/w/h: drawable content, inset from safe + page-number band
 * - pageNumY: baseline inside safe area (above bottom safe edge)
 */
function contentBox(pageIndex, opts) {
  const { pageW, pageH, gutter, outside, top, bottom, bleed } = opts;
  const isRecto = pageIndex % 2 === 1;
  let left = (isRecto ? gutter : outside) * PT;
  let right = (isRecto ? outside : gutter) * PT;
  let topPt = top * PT;
  const bottomPt = bottom * PT;

  // With bleed: shift content inward from outer/top bleed edges
  if (bleed) {
    const bleedPt = BLEED_IN * PT;
    topPt += bleedPt;
    if (isRecto) right += bleedPt;
    else left += bleedPt;
  }

  const safe = {
    x: left,
    y: topPt,
    w: pageW - left - right,
    h: pageH - topPt - bottomPt - (bleed ? BLEED_IN * PT : 0),
  };

  const inset = CONTENT_INSET_IN * PT;
  const pageNumBand = PAGE_NUM_BAND_IN * PT;
  const pageNumY = safe.y + safe.h - pageNumBand * 0.35;

  return {
    x: safe.x + inset,
    y: safe.y + inset,
    w: safe.w - inset * 2,
    h: safe.h - inset * 2 - pageNumBand,
    safe,
    pageNumY,
    isRecto,
  };
}

// Vertical rhythm of a puzzle page — shared with both renderers.
const PUZZLE_TITLE_SIZE = 18;
const PUZZLE_TITLE_MIN = 12;
const PUZZLE_TITLE_BAND = 36; // title baseline at +18, grid starts at +36
const PUZZLE_GAP_AFTER_GRID = 18;
const PUZZLE_CLUE_BOTTOM_PAD = 6;
const CLUES_PAGE_TOP = 36; // clue block starts here on a separate clues page
const MIN_CELL_IN = 0.28;
const LARGE_PRINT_CLUE_FONT = 13;
const STANDARD_CLUE_FONT = 11.5;
const MIN_CLUE_FONT = 11;

function clueColumns(settings) {
  return settings.cluesColumns === 1 ? 1 : 2;
}

function cluesHeight(result, settings, box, font) {
  return layoutClues(result, 0, 0, box.w, clueColumns(settings), font).height;
}

function fontSteps(from, to) {
  const out = [];
  for (let f = from; f >= to - 1e-6; f -= 0.5) out.push(Math.round(f * 2) / 2);
  return out;
}

/**
 * Largest odd grid that fits preferred cellSize inside KDP content/safe width.
 */
function measureBox(settings, opts) {
  const pageCount = (opts && opts.pageCount) || 24;
  const gutter = opts && opts.gutter != null ? opts.gutter : gutterForPageCount(pageCount);
  const { pageW, pageH } = pageSizePts(settings.trim, settings.bleed);
  return contentBox(1, {
    pageW,
    pageH,
    gutter,
    outside: OUTSIDE_IN,
    top: TOP_IN,
    bottom: BOTTOM_IN,
    bleed: !!settings.bleed,
  });
}

function computeMaxGrid(settings, opts) {
  const box = measureBox(settings, opts);
  const cellIn = Math.max(MIN_CELL_IN, Number(settings.cellSize) || 0.45);
  let n = Math.floor(box.w / PT / cellIn);
  if (n % 2 === 0) n -= 1;
  return Math.max(9, Math.min(19, n));
}

/**
 * Board for one puzzle: full width, but only as many rows as leave room for
 * its clues at the large-print size, so grid + clues share one page without
 * shrinking anything. Very long lists get a square board (facing-page clues).
 */
function boardForPuzzle(settings, entries, opts) {
  const cols = computeMaxGrid(settings, opts);
  const list = (entries || []).filter((e) => e && e.clue);
  if (list.length < 3) return { rows: cols, cols };
  const box = measureBox(settings, opts);
  const cellIn = Math.max(MIN_CELL_IN, Number(settings.cellSize) || 0.45);
  const font = cellIn >= 0.45 ? LARGE_PRINT_CLUE_FONT : STANDARD_CLUE_FONT;
  // The busier clue column usually holds ~55% of the answers.
  const heavy = list
    .map((e) => e.clue)
    .sort((a, b) => b.length - a.length)
    .slice(0, Math.ceil(list.length * 0.55))
    .map((clue, i) => ({ number: list.length - i, clue }));
  const cluesH = layoutClues({ across: heavy, down: [] }, 0, 0, box.w, clueColumns(settings), font).height;
  const avail = box.h - PUZZLE_TITLE_BAND - PUZZLE_GAP_AFTER_GRID - PUZZLE_CLUE_BOTTOM_PAD - cluesH;
  const rows = Math.floor(avail / (cellIn * PT));
  if (rows < 7) return { rows: cols, cols };
  return { rows: Math.min(cols, rows), cols };
}

/**
 * Decide how a puzzle is laid out:
 *  1) grid + clues on one page at the large-print cell size, shrinking the
 *     clue font (13 → 11 pt) first;
 *  2) then shrinking the cell a little (never below 85% of large print);
 *  3) otherwise clues go on the facing page (mode 'next').
 */
function measurePuzzlePage(puzzle, settings, box, cellSizeIn) {
  const result = puzzle.result;
  if (!result) return { fits: false, cellSize: cellSizeIn, mode: 'same', overflow: true };

  const maxCellByWidth = box.w / result.cols / PT;
  const maxCellByHeight = (box.h - PUZZLE_TITLE_BAND) / result.rows / PT;
  const baseCell = Math.min(cellSizeIn, maxCellByWidth, maxCellByHeight);
  const widthReduced = cellSizeIn > baseCell + 0.001;
  const preferredFont = cellSizeIn >= 0.45 ? LARGE_PRINT_CLUE_FONT : STANDARD_CLUE_FONT;
  const minCell = Math.max(MIN_CELL_IN, cellSizeIn * 0.85);
  const fixed = PUZZLE_TITLE_BAND + PUZZLE_GAP_AFTER_GRID + PUZZLE_CLUE_BOTTOM_PAD;

  function nextPage() {
    const avail = box.h - CLUES_PAGE_TOP;
    // A whole page for clues: go bigger than on shared pages (up to 16 pt)
    for (const font of fontSteps(preferredFont + 3, MIN_CLUE_FONT)) {
      const cluesH = cluesHeight(result, settings, box, font);
      if (cluesH <= avail + 0.01) {
        return { fits: true, cellSize: baseCell, mode: 'next', pages: 2, overflow: false, clueFont: font, cluesH, widthReduced };
      }
    }
    const cluesH = cluesHeight(result, settings, box, MIN_CLUE_FONT);
    return {
      fits: false,
      cellSize: baseCell,
      mode: 'next',
      pages: 2,
      overflow: true,
      warning: 'Too many clues — they run past the bottom margin. Remove a few words.',
      clueFont: MIN_CLUE_FONT,
      cluesH,
      widthReduced,
    };
  }

  if ((settings.cluesPlacement || 'same') === 'next') return nextPage();

  // 1) Keep the large-print cell; shrink clue font
  const availAtBase = box.h - fixed - result.rows * baseCell * PT;
  for (const font of fontSteps(preferredFont, MIN_CLUE_FONT)) {
    const cluesH = cluesHeight(result, settings, box, font);
    if (cluesH <= availAtBase + 0.01) {
      return { fits: true, cellSize: baseCell, mode: 'same', pages: 1, overflow: false, clueFont: font, cluesH, widthReduced };
    }
  }

  // 2) Smallest clue font; shrink cell slightly
  {
    const cluesH = cluesHeight(result, settings, box, MIN_CLUE_FONT);
    const cellForClues = (box.h - fixed - cluesH) / result.rows / PT;
    if (cellForClues >= minCell) {
      const cell = Math.min(baseCell, cellForClues);
      return {
        fits: true,
        cellSize: cell,
        mode: 'same',
        pages: 1,
        overflow: false,
        clueFont: MIN_CLUE_FONT,
        cluesH,
        widthReduced,
        cellReducedForClues: cell + 0.001 < baseCell,
      };
    }
  }

  // 3) Clues on the facing page
  return nextPage();
}

function buildPagePlan(state) {
  const settings = state.settings;
  const { pageW, pageH } = pageSizePts(settings.trim, settings.bleed);
  const outside = OUTSIDE_IN;
  const top = TOP_IN;
  const bottom = BOTTOM_IN;

  let gutter = gutterForPageCount(24);
  let pages = [];
  let warnings = [];
  let spreadBlanks = 0;

  function layoutOnce(gutterIn) {
    const localPages = [];
    const localWarnings = [];
    let blanks = 0;
    const measureBox = contentBox(1, { pageW, pageH, gutter: gutterIn, outside, top, bottom, bleed: settings.bleed });

    if (settings.titlePage) localPages.push({ type: 'title' });

    for (let i = 0; i < state.puzzles.length; i++) {
      const puzzle = state.puzzles[i];
      if (!puzzle.result || !puzzle.result.placed.length) continue;
      const measure = measurePuzzlePage(puzzle, settings, measureBox, settings.cellSize);
      puzzle.layoutMode = measure.mode;
      if (measure.warning) {
        localWarnings.push({ level: 'warn', puzzleIndex: i, msg: `Puzzle ${i + 1}: ${measure.warning}` });
      }

      const title = puzzleTitle(settings, puzzle, i);
      const base = { puzzleIndex: i, title, cellSize: measure.cellSize, clueFont: measure.clueFont, measure };
      if (measure.mode === 'same') {
        localPages.push({ type: 'puzzle', includeClues: true, ...base });
      } else {
        // Grid on a left (even) page, clues on the right page: one open spread.
        if (localPages.length % 2 === 0) {
          localPages.push({ type: 'blank' });
          blanks++;
        }
        localPages.push({ type: 'puzzle', includeClues: false, ...base });
        localPages.push({ type: 'clues', ...base });
      }
    }

    if (settings.answerKey) {
      const per = settings.answersPerPage || 4;
      const withResults = state.puzzles
        .map((p, idx) => ({ p, idx }))
        .filter((x) => x.p.result && x.p.result.placed.length);
      for (let i = 0; i < withResults.length; i += per) {
        const chunk = withResults.slice(i, i + per);
        localPages.push({
          type: 'answers',
          isFirstAnswers: i === 0,
          items: chunk.map((x) => ({ puzzleIndex: x.idx, title: puzzleTitle(settings, x.p, x.idx) })),
          perPage: per,
        });
      }
    }

    // KDP needs an even page count — pad with one blank at the end if needed.
    if (localPages.length % 2 === 1) localPages.push({ type: 'blank' });

    return { pages: localPages, warnings: localWarnings, blanks };
  }

  for (let iter = 0; iter < 3; iter++) {
    const laid = layoutOnce(gutter);
    pages = laid.pages;
    warnings = laid.warnings;
    spreadBlanks = laid.blanks;
    const newGutter = gutterForPageCount(pages.length);
    if (newGutter <= gutter) break;
    gutter = newGutter;
    if (iter === 2) {
      const finalLaid = layoutOnce(gutter);
      pages = finalLaid.pages;
      warnings = finalLaid.warnings;
      spreadBlanks = finalLaid.blanks;
    }
  }

  const boxOpts = { pageW, pageH, gutter, outside, top, bottom, bleed: settings.bleed };

  return {
    pages,
    pageCount: pages.length,
    gutter,
    outside,
    top,
    bottom,
    pageW,
    pageH,
    boxOpts,
    warnings,
    spreadBlanks,
    pageNumY: contentBox(1, boxOpts).pageNumY,
  };
}

/** Human label for a page, used by the preview toolbar. */
function describePage(page, state) {
  if (!page) return '';
  const n = page.puzzleIndex != null ? page.puzzleIndex + 1 : null;
  switch (page.type) {
    case 'title':
      return 'Title page';
    case 'puzzle':
      return page.includeClues ? `Puzzle ${n} · grid & clues` : `Puzzle ${n} · grid`;
    case 'clues':
      return `Puzzle ${n} · clues`;
    case 'answers': {
      const nums = page.items.map((it) => it.puzzleIndex + 1);
      return nums.length > 1
        ? `Answers · puzzles ${nums[0]}–${nums[nums.length - 1]}`
        : `Answers · puzzle ${nums[0]}`;
    }
    default:
      return 'Blank page';
  }
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    contentBox,
    buildPagePlan,
    puzzleTitle,
    describePage,
    measurePuzzlePage,
    computeMaxGrid,
    boardForPuzzle,
    PUZZLE_TITLE_SIZE,
    PUZZLE_TITLE_MIN,
    PUZZLE_TITLE_BAND,
    PUZZLE_GAP_AFTER_GRID,
    CLUES_PAGE_TOP,
  };
}
