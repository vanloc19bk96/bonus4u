/*
 * One puzzle from start to finish: a pattern, the words, a number for every letter, and the
 * starter letters for its level, proved solvable by CX.solve. Everything comes from the seed, so
 * the same seed and settings always give the same puzzle.
 *
 * A puzzle: { n, rows: 'LID##TASK#...' (n x n, '#' black), key: 'QWE...' (key[i] is the letter
 * of number i + 1), given: [numbers shown at the start], level, hardest, steps, theme: [words] }.
 */
(function (root) {
  'use strict';
  var CX = root.CX = root.CX || {};

  /*
   * given: starter letters. min: at every step of the solve there is a certain word with at least
   * this share of its letters showing. max: at some step the best certain word shows less than
   * this (hard puzzles need one real leap). score: which acceptable set of starters to keep.
   */
  var LEVELS = [
    { id: 'easy', label: 'Easy', stars: 1, given: 4, min: 0.6, max: 1.01, opening: 2, score: function (r) { return -r.hardest - r.opening * 0.02; },
      section: 'Warm Up', help: 'Four starter letters, and there is always a word that is mostly filled in.' },
    { id: 'medium', label: 'Medium', stars: 2, given: 3, min: 0.4, max: 1.01, opening: 1, score: function (r) { return Math.abs(r.hardest - 0.5); },
      section: 'Getting Warmer', help: 'Three starter letters, and now and then a word to work out from a few letters.' },
    { id: 'hard', label: 'Hard', stars: 3, given: 2, min: 0.2, max: 0.5, opening: 1, score: function (r) { return r.hardest; },
      section: 'Master Codebreaker', help: 'Two starter letters, and longer leaps from a word with only a few letters showing.' }
  ];
  function level(id) { return LEVELS.filter(function (l) { return l.id === id; })[0] || LEVELS[1]; }

  // Grid sizes: the longest word each allows and the share of black squares.
  var SIZES = [
    { n: 9, label: '9 × 9', hint: 'Small and quick', maxRun: 6, black: [0.16, 0.24] },
    { n: 11, label: '11 × 11', hint: 'Big squares, good for large print', maxRun: 7, black: [0.16, 0.24] },
    { n: 13, label: '13 × 13', hint: 'The classic codeword', maxRun: 7, black: [0.16, 0.24] },
    { n: 15, label: '15 × 15', hint: 'Big and long, for keen solvers', maxRun: 7, black: [0.17, 0.25] }
  ];
  function size(n) { return SIZES.filter(function (s) { return s.n === +n; })[0] || SIZES[2]; }

  /*
   * spec: { n, level, spelling, own: [theme words], seed }. Returns a puzzle or null (rare: the
   * caller tries again with another seed).
   */
  function puzzle(spec) {
    var sz = size(spec.n), lv = level(spec.level), rng = CX.util.makeRng(spec.seed);
    var lex = CX.words.withOwn(CX.words.lexicon(spec.spelling), spec.own);
    for (var attempt = 0; attempt < 40; attempt++) {
      var b = CX.grid.pattern(sz.n, rng, { maxRun: sz.maxRun, black: sz.black });
      if (!b) continue;
      // a few theme words per grid, a different few each time
      var seedWords = spec.own && spec.own.length ? rng.shuffle(spec.own.filter(function (w) { return w.length >= 3 && w.length <= sz.maxRun; }).slice()).slice(0, 4) : [];
      var f = CX.grid.fill(b, sz.n, lex, rng, { nodes: 4000, seedWords: seedWords });
      if (!f) continue;
      var used = {};
      for (var i = 0; i < f.letters.length; i++) if (f.letters[i] !== '#') used[f.letters[i]] = 1;
      var key = rng.shuffle(Object.keys(used)).join('');
      var pz = { n: sz.n, rows: f.letters, key: key };
      var prep = CX.solve.prepare(pz, lex);
      var pick = CX.solve.chooseGiven(prep, key, lv.given, rng, function (r) {
        if (r.hardest < lv.min - 1e-9 || r.hardest >= lv.max || r.opening < lv.opening) return 1e9;
        return lv.score(r);
      }, 16);
      if (!pick) continue;
      return {
        n: sz.n, rows: f.letters, key: key, given: pick.given, level: lv.id,
        hardest: Math.round(pick.hardest * 100) / 100, steps: pick.steps, theme: f.theme || []
      };
    }
    return null;
  }

  /*
   * Checks a stored puzzle (from a project file): the grid shape, every word in the lists, the
   * key, and that it still solves from its starters. Returns a list of problems (empty: fine).
   */
  function check(pz, spelling, own) {
    var out = [];
    if (!pz || typeof pz.rows !== 'string' || !pz.n || pz.rows.length !== pz.n * pz.n) return ['the grid is damaged'];
    if (!/^[A-Z#]+$/.test(pz.rows)) return ['the grid has a sign that is not a letter'];
    var lex = CX.words.withOwn(CX.words.lexicon(spelling), own);
    var letters = {};
    for (var i = 0; i < pz.rows.length; i++) if (pz.rows[i] !== '#') letters[pz.rows[i]] = 1;
    var key = String(pz.key || '');
    if (key.length !== Object.keys(letters).length || key.split('').some(function (c, j) { return !letters[c] || key.indexOf(c) !== j; })) return ['the number key does not match the grid'];
    var bad = CX.grid.wordsOf(pz.rows, pz.n).filter(function (w) { return w.word.length < 3 || !lex.known[w.word]; }).map(function (w) { return w.word; });
    if (bad.length) out.push('not in the word list: ' + bad.slice(0, 4).join(', '));
    if (!out.length) {
      var r = CX.solve.solve(CX.solve.prepare(pz, lex), pz.given || [], key);
      if (!r.solved) out.push('it cannot be solved from its starter letters');
    }
    return out;
  }

  CX.make = { LEVELS: LEVELS, SIZES: SIZES, level: level, size: size, puzzle: puzzle, check: check };
})(typeof window !== 'undefined' ? window : globalThis);
