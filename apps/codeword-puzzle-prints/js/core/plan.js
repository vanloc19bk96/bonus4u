/*
 * The book plan: how many codewords, the grid size, the level, the spelling and the extras.
 * A puzzle's id never changes ('p1', 'p2'...). The puzzles are made by the app (CX.make) and kept
 * in the project with the settings they were made for, so a change of settings shows which
 * puzzles must be made again, and the rest stay as they are.
 */
(function (root) {
  'use strict';
  var CX = root.CX = root.CX || {};
  var M = CX.make;

  var COUNTS = [50, 100, 150, 200, 300], MIN_COUNT = 10, MAX_COUNT = 500;
  var MAX_OWN = 400;   // theme words

  // A puzzle's level: the book's one, or in a mixed book the first 30% easy, the last 30% hard.
  function levelOf(project, pz) {
    var l = project.plan.level;
    if (l !== 'mixed') return M.level(l).id;
    var part = pz.index / Math.max(1, project.plan.count);
    return part < 0.3 ? 'easy' : part < 0.7 ? 'medium' : 'hard';
  }

  // The buyer's theme words: capitals, 3 letters or more, no repeats, at most MAX_OWN.
  function ownWords(plan) {
    var seen = {}, out = [];
    String(plan.own || '').split(/[\s,;]+/).forEach(function (w) {
      w = CX.words.clean(w);
      if (w.length < 3 || w.length > 15 || seen[w]) return;
      seen[w] = 1; out.push(w);
    });
    return out.slice(0, MAX_OWN);
  }
  // Theme words that fit the grid: no longer than its longest word.
  function ownFitting(plan) { var max = M.size(plan.size).maxRun; return ownWords(plan).filter(function (w) { return w.length <= max; }); }

  // What a puzzle must be made with; a stored puzzle with another spec is out of date.
  function spec(project, pz) {
    var pl = project.plan, own = ownFitting(pl);
    return { n: pl.size, level: levelOf(project, pz), spelling: pl.spelling, own: own };
  }
  // (themed puzzles of the old dense grids, few theme words in each, count as out of date)
  function specKey(sp) { return [sp.n, sp.level, sp.spelling, CX.util.hashString(sp.own.join(','))].concat(sp.own.length ? ['open'] : []).join('|'); }
  function seedOf(project, pz, ver) { return project.seed + '|' + pz.id + '|' + (ver || 0); }

  // The puzzles of the book in order: [{ id, no (1-based), index (0-based) }].
  function puzzles(project) {
    var out = [];
    for (var i = 1; i <= project.plan.count; i++) out.push({ id: 'p' + i, no: i, index: i - 1 });
    return out;
  }

  // 'ok' (made for these settings), 'old' (made for other settings) or 'empty'.
  function status(project, pz) {
    var d = project.puzzles[pz.id];
    if (!d || !d.rows) return 'empty';
    return d.spec === specKey(spec(project, pz)) ? 'ok' : 'old';
  }
  // The puzzles that are ready for print, renumbered: [{ id, no, index, data }].
  function printed(project) {
    var out = [];
    puzzles(project).forEach(function (x) {
      if (status(project, x) === 'ok') out.push({ id: x.id, no: out.length + 1, index: x.index, data: project.puzzles[x.id] });
    });
    return out;
  }
  // [{ id, no, index }] still to make (missing or out of date).
  function todo(project) { return puzzles(project).filter(function (x) { return status(project, x) !== 'ok'; }); }

  /*
   * Makes puzzle x for the current settings and keeps it in the project. ver: its version (a new
   * version is another puzzle for the same settings). Returns the puzzle, or null.
   */
  function makeOne(project, x, ver) {
    var sp = spec(project, x), pz = null, avoid = [];
    ver = ver || 0;
    // theme words already in the book's other puzzles: this one favours the rest
    if (sp.own.length) Object.keys(project.puzzles).forEach(function (id) { if (id !== x.id) avoid = avoid.concat(project.puzzles[id].theme || []); });
    for (var t = 0; t < 4 && !pz; t++) pz = M.puzzle(Object.assign({ seed: seedOf(project, x, ver + (t ? '.' + t : '')), avoid: avoid }, sp));
    if (!pz) return null;
    pz.spec = specKey(sp);
    pz.ver = ver;
    project.puzzles[x.id] = pz;
    return pz;
  }

  /*
   * The extra letters the hints section gives for a puzzle: the two most frequent numbers that are
   * not starters (the biggest push). Returns [numbers].
   */
  function hintNumbers(d, count) {
    var freq = {}, num = {};
    for (var i = 0; i < d.key.length; i++) num[d.key[i]] = i + 1;
    for (var k = 0; k < d.rows.length; k++) if (d.rows[k] !== '#') freq[num[d.rows[k]]] = (freq[num[d.rows[k]]] || 0) + 1;
    return Object.keys(freq).map(Number).filter(function (x) { return d.given.indexOf(x) < 0; })
      .sort(function (a, b) { return freq[b] - freq[a] || a - b; }).slice(0, count || 2).sort(function (a, b) { return a - b; });
  }

  // The number in each square of a puzzle: [0 for black, else 1..K].
  function numbers(d) {
    var num = {}, out = [];
    for (var i = 0; i < d.key.length; i++) num[d.key[i]] = i + 1;
    for (var k = 0; k < d.rows.length; k++) out.push(d.rows[k] === '#' ? 0 : num[d.rows[k]]);
    return out;
  }

  function largePrint(project) { return project.book.print === 'large'; }

  function sizeText(project) { var n = project.plan.size; return n + ' × ' + n; }

  function titleIdeas(project) {
    var large = largePrint(project), lv = project.plan.level;
    var ideas = [
      (large ? 'Large Print ' : '') + 'Codeword Puzzles for Adults',
      'Code Breaker Puzzles: Crack the Code',
      'The Big Book of Codewords'
    ];
    if (lv === 'easy') ideas.unshift('Easy Codeword Puzzles');
    if (lv === 'hard') ideas.unshift('Hard Codeword Puzzles for Experts');
    return ideas.slice(0, 4);
  }

  function bookCount(project, planned) { return (!planned && printed(project).length) || project.plan.count; }

  // A text that promises "100 puzzles" says what the PDF prints when some are not made yet.
  function countText(project, s, planned) {
    var from = project.plan.count, to = bookCount(project, planned);
    if (from === to) return s;
    return String(s).replace(new RegExp('\\b' + from + '\\b(?=(?:[\\s-]+[A-Za-z]+){0,4}[\\s-]+(?:puzzles?|codewords?|grids?)\\b)', 'gi'), String(to));
  }

  function levelText(project) {
    var l = project.plan.level;
    return l === 'mixed' ? 'Easy to Hard' : M.level(l).label;
  }
  function subtitleIdea(project, planned) {
    var n = bookCount(project, planned), large = largePrint(project);
    return n + ' ' + (large ? 'Large Print ' : '') + 'Codewords (' + levelText(project) + '): Crack the Code and Fill the Grid, with Solutions';
  }
  function bookTitle(project, planned) { return countText(project, (project.book.title || '').trim() || titleIdeas(project)[0], planned); }
  function bookSubtitle(project, planned) {
    var own = (project.book.subtitle || '').trim();
    return own ? countText(project, own, planned) : subtitleIdea(project, planned);
  }

  var WELCOME = [
    'Every puzzle in this book is a crossword with a secret: there are no clues. Each letter has been swapped for a number, and the same number is the same letter all through the grid.',
    'A few letters are given to start you off. Find a word you can guess, and every letter you crack helps with the words around it. Take your time, keep a pencil handy, and enjoy the moment the code gives way.'
  ];
  var CLOSING = ['Every code cracked! Thank you for spending your puzzle time with this book. We hope you enjoyed it as much as we enjoyed making it.'];
  var BLURB = 'Codewords are crosswords with no clues. Every letter is hidden behind a number, and the same number is always the same letter. Start from the letters given, spot a word you know, and watch the whole grid open up.';

  function newProject() {
    return {
      v: 1,
      seed: CX.util.randomSeed(),
      book: { title: '', subtitle: '', author: '', trim: '8.5x11', paper: 'white', print: 'regular', perPage: 1, solPer: 0 },
      plan: { count: 100, size: 13, level: 'mixed', spelling: 'us', show: true, hints: true, log: true, stars: true, own: '' },
      puzzles: {},          // id -> { n, rows, key, given, level, hardest, steps, theme, spec, ver }
      text: { welcome: WELCOME.slice(), closing: CLOSING.slice(), blurb: BLURB },
      cover: { design: 'grid-sky', palette: '' }
    };
  }

  function validCount(n) { n = Math.round(+n); return n >= MIN_COUNT && n <= MAX_COUNT ? n : 0; }

  // Fills in anything an older or hand-edited project file is missing.
  function normalize(p) {
    var d = newProject();
    p = p && typeof p === 'object' ? p : {};
    var out = { v: 1, seed: typeof p.seed === 'string' && p.seed ? p.seed : d.seed };
    ['book', 'plan', 'text', 'cover'].forEach(function (k) {
      out[k] = Object.assign({}, d[k], p[k] && typeof p[k] === 'object' ? p[k] : {});
    });
    var pl = out.plan, b = out.book;
    pl.count = validCount(pl.count) || 100;
    pl.size = M.size(pl.size).n;
    if (pl.level !== 'mixed') pl.level = M.level(pl.level).id;
    pl.spelling = pl.spelling === 'uk' ? 'uk' : 'us';
    ['show', 'hints', 'log', 'stars'].forEach(function (k) { pl[k] = !!pl[k]; });
    pl.own = typeof pl.own === 'string' ? pl.own.slice(0, 8000) : '';
    if (!CX.kdp.TRIMS.some(function (t) { return t.id === b.trim; })) b.trim = d.book.trim;
    if (b.print !== 'large') b.print = 'regular';
    b.perPage = +b.perPage === 2 ? 2 : 1;                                   // puzzles a page
    b.solPer = Math.max(0, Math.min(20, Math.round(+b.solPer) || 0));      // solutions a page (0: as many as fit)
    ['title', 'subtitle', 'author'].forEach(function (k) { if (typeof b[k] !== 'string') b[k] = ''; });
    ['welcome', 'closing'].forEach(function (k) { if (!Array.isArray(out.text[k])) out.text[k] = d.text[k].slice(); out.text[k] = out.text[k].filter(function (x) { return typeof x === 'string'; }); });
    if (typeof out.text.blurb !== 'string') out.text.blurb = d.text.blurb;
    out.puzzles = {};
    if (p.puzzles && typeof p.puzzles === 'object') {
      Object.keys(p.puzzles).forEach(function (id) {
        if (!/^p\d{1,3}$/.test(id)) return;
        var s = p.puzzles[id];
        if (!s || typeof s.rows !== 'string' || typeof s.key !== 'string' || !Array.isArray(s.given)) return;
        var n = +s.n;
        if (!(n >= 5 && n <= 21) || s.rows.length !== n * n || !/^[A-Z#]+$/.test(s.rows) || !/^[A-Z]+$/.test(s.key)) return;
        if (!s.given.every(function (g) { return g >= 1 && g <= s.key.length; })) return;
        out.puzzles[id] = {
          n: n, rows: s.rows, key: s.key, given: s.given.map(Number), level: M.level(s.level).id,
          hardest: +s.hardest || 0, steps: +s.steps || 0, theme: Array.isArray(s.theme) ? s.theme.filter(function (w) { return typeof w === 'string'; }) : [],
          spec: typeof s.spec === 'string' ? s.spec : '', ver: +s.ver || 0
        };
      });
    }
    return out;
  }

  CX.plan = {
    COUNTS: COUNTS, MIN_COUNT: MIN_COUNT, MAX_COUNT: MAX_COUNT, MAX_OWN: MAX_OWN, WELCOME: WELCOME, CLOSING: CLOSING, BLURB: BLURB,
    levelOf: levelOf, ownWords: ownWords, ownFitting: ownFitting, spec: spec, specKey: specKey, seedOf: seedOf,
    puzzles: puzzles, status: status, printed: printed, todo: todo, makeOne: makeOne, hintNumbers: hintNumbers, numbers: numbers, largePrint: largePrint, sizeText: sizeText, levelText: levelText,
    titleIdeas: titleIdeas, subtitleIdea: subtitleIdea, bookTitle: bookTitle, bookSubtitle: bookSubtitle, bookCount: bookCount, countText: countText,
    newProject: newProject, normalize: normalize, validCount: validCount
  };
})(typeof window !== 'undefined' ? window : globalThis);
