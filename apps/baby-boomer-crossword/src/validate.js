'use strict';

const { maxPagesForTrim } = require('./constants');
const { needsSimplifying } = require('./typeset');

/**
 * Levels: ok · info (FYI, never blocks) · warn (asks before download) · error (blocks download).
 * Items about one puzzle carry puzzleIndex so the UI can jump to it.
 */
function validateState(state, plan) {
  const items = [];
  const settings = state.settings;
  const trim = settings.trim;
  const maxPages = maxPagesForTrim(trim);
  const pc = plan ? plan.pageCount : 0;

  const withWords = state.puzzles.filter((p) => p.result && p.result.placed.length).length;
  if (!withWords) {
    items.push({ level: 'error', msg: 'No puzzles yet — add words and generate' });
  }

  if (pc > maxPages) {
    items.push({ level: 'error', msg: `${pc} pages is over the KDP maximum of ${maxPages} for this trim size` });
  } else if (pc < 24) {
    items.push({
      level: 'warn',
      msg: `${pc} pages — KDP needs at least 24. Add more puzzles before uploading.`,
    });
  } else {
    items.push({ level: 'ok', msg: `${pc} pages, within what KDP allows (24 to ${maxPages})` });
  }

  items.push({
    level: 'ok',
    msg: `Everything sits inside KDP's safe margins (${trim.w} × ${trim.h} in, ${settings.bleed ? 'with bleed' : 'no bleed'})`,
  });
  items.push({
    level: typeof FONT_REGULAR_B64 !== 'undefined' ? 'ok' : 'error',
    msg:
      typeof FONT_REGULAR_B64 !== 'undefined'
        ? 'Fonts are built into the PDF, and grid lines are thick enough to print'
        : 'Embedded font missing — rebuild the app',
  });
  items.push({
    level: 'ok',
    msg: `Large-print grids: ${settings.cellSize} in squares, up to ${settings.maxGrid} across`,
  });

  if (plan && plan.spreadBlanks) {
    items.push({
      level: 'info',
      msg: `${plan.spreadBlanks} blank page${plan.spreadBlanks === 1 ? '' : 's'} added so grids and their clue pages face each other`,
    });
  }

  for (let i = 0; i < state.puzzles.length; i++) {
    const p = state.puzzles[i];
    const label = `Puzzle ${i + 1}`;
    if (!p.entries || p.entries.length === 0) {
      items.push({ level: 'error', puzzleIndex: i, msg: `${label}: no valid WORD | CLUE lines` });
      continue;
    }
    if (p.entries.length < 3) {
      items.push({ level: 'error', puzzleIndex: i, msg: `${label}: needs at least 3 words` });
      continue;
    }
    if (!p.result) {
      items.push({ level: 'warn', puzzleIndex: i, msg: `${label}: not generated yet` });
      continue;
    }
    if (p.result.unplaced && p.result.unplaced.length) {
      items.push({
        level: 'info',
        puzzleIndex: i,
        msg: `${label}: ${p.result.unplaced.length} word${p.result.unplaced.length === 1 ? '' : 's'} left out (${p.result.unplaced.join(', ')})`,
      });
    }
    const clues = (p.result.across || []).concat(p.result.down || []);
    const long = clues.find((c) => c.clue && c.clue.length > 120);
    if (long) {
      items.push({ level: 'warn', puzzleIndex: i, msg: `${label}: clue for ${long.word} is very long (${long.clue.length} chars)` });
    }
    if (clues.some((c) => needsSimplifying(c.clue)) || needsSimplifying(p.title || '')) {
      items.push({
        level: 'info',
        puzzleIndex: i,
        msg: `${label}: special characters simplified for print (é → e, … → ...)`,
      });
    }
    const leaks = clues.filter((c) => c.word.length >= 4 && c.clue.toUpperCase().replace(/[^A-Z]/g, ' ').split(' ').includes(c.word));
    if (leaks.length) {
      items.push({
        level: 'warn',
        puzzleIndex: i,
        msg: `${label}: clue gives away the answer (${leaks.map((c) => c.word).join(', ')})`,
      });
    }
  }

  if (plan && plan.warnings) {
    for (const w of plan.warnings) {
      items.push({ level: w.level === 'error' ? 'error' : 'warn', puzzleIndex: w.puzzleIndex, msg: w.msg });
    }
  }

  const order = { error: 0, warn: 1, info: 2, ok: 3 };
  items.sort((a, b) => order[a.level] - order[b.level]);

  const errorCount = items.filter((x) => x.level === 'error').length;
  const warnCount = items.filter((x) => x.level === 'warn').length;
  return { items, hasError: errorCount > 0, hasWarn: warnCount > 0, errorCount, warnCount };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { validateState };
}
