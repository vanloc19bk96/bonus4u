/*
 * The book plan: how many puzzles, the grid size, the levels and the extra pages.
 * A puzzle's id never changes ('p1', 'p2'...). The puzzles are made by the app (CX.kakuro) and kept
 * in the project with the settings they were made for, so a change of settings shows which
 * puzzles must be made again, and the rest stay as they are.
 *
 * Every project starts from its own random seed, so two books (and two buyers of this app) never
 * get the same puzzles, and no puzzle appears twice in one book.
 */
(function (root) {
  'use strict';
  var CX = root.CX = root.CX || {};
  var X = CX.kakuro;

  var COUNTS = [50, 100, 150, 200, 300], MIN_COUNT = 10, MAX_COUNT = 500, MAX_PER = 4;
  var CLUES = ['black', 'gray', 'white'];                      // how the clue squares are printed
  var EXTRAS = ['owner', 'contents', 'chart', 'log', 'stars']; // the pages and marks that can be left out

  // How many puzzles of each level the book has: [{ id, n }], easiest first, only the ones it has.
  function levelCounts(project) {
    var pl = project.plan, count = pl.count;
    if (pl.level !== 'mixed') return [{ id: X.level(pl.level).id, n: count }];
    var mix = pl.mix || {}, total = X.LEVELS.reduce(function (s, l) { return s + (mix[l.id] || 0); }, 0), at = 0, sum = 0;
    return X.LEVELS.map(function (l) {
      sum += total ? (mix[l.id] || 0) / total : 1 / X.LEVELS.length;
      var to = Math.round(sum * count), n = to - at;
      at = to;
      return { id: l.id, n: n };
    }).filter(function (x) { return x.n > 0; });
  }
  // The levels that are in the book, easiest first.
  function levels(project) { return levelCounts(project).map(function (x) { return x.id; }); }
  function levelOf(project, pz) {
    var list = levelCounts(project), at = 0;
    for (var i = 0; i < list.length; i++) { at += list[i].n; if (pz.index < at) return list[i].id; }
    return list[list.length - 1].id;
  }

  // What a puzzle must be made with; a stored puzzle with another spec is out of date.
  function spec(project, pz) { return { n: project.plan.size, level: levelOf(project, pz) }; }
  function specKey(sp) { return [sp.n, sp.level].join('|'); }
  function seedOf(project, pz, ver) { return project.seed + '|' + pz.id + '|' + (ver || 0); }

  // The puzzles of the book: [{ id, no (1-based), index (0-based) }].
  function puzzles(project) {
    var out = [];
    for (var i = 1; i <= project.plan.count; i++) out.push({ id: 'p' + i, no: i, index: i - 1 });
    return out;
  }

  // 'ok' (made for these settings), 'old' (made for other settings) or 'empty'.
  function status(project, pz) {
    var d = project.puzzles[pz.id];
    if (!d || !d.grid) return 'empty';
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
   * A puzzle is made in two parts, so the work can run in the background: job says what to make
   * (for CX.kakuro.puzzle), keep puts the result in the project. ver: the version (a new version is
   * another puzzle for the same settings); near: the effort to come close to, so a new version
   * keeps its place in the book; again: another go after a puzzle the book already has.
   */
  function job(project, x, ver, near, again) {
    var sp = spec(project, x);
    return { n: sp.n, level: sp.level, seed: seedOf(project, x, (ver || 0) + (again ? '.' + again : '')), near: near };
  }
  // Returns the puzzle, or null when there is none or the book has it already.
  function keep(project, x, pz, ver) {
    if (!pz) return null;
    var fp = X.fingerprint(pz);
    if (Object.keys(project.puzzles).some(function (id) { return id !== x.id && project.puzzles[id].fp === fp; })) return null;
    var out = Object.assign({}, pz, { spec: specKey({ n: pz.n, level: pz.level }), ver: ver || 0, fp: fp });
    project.puzzles[x.id] = out;
    return out;
  }
  // Both parts at once.
  function makeOne(project, x, ver, near) {
    for (var t = 0; t < 4; t++) { var pz = keep(project, x, X.puzzle(job(project, x, ver, near, t)), ver); if (pz) return pz; }
    return null;
  }

  /*
   * Puts the finished puzzles of each level in order, the shortest solve first, so a level really
   * does get harder from page to page. Puzzles still to make keep their places.
   */
  function arrange(project) {
    var by = {};
    puzzles(project).forEach(function (x) { if (status(project, x) === 'ok') { var l = levelOf(project, x); (by[l] = by[l] || []).push(x.id); } });
    Object.keys(by).forEach(function (l) {
      var ds = by[l].map(function (id) { return project.puzzles[id]; });
      ds.sort(function (a, b) { return X.effort(a) - X.effort(b) || (a.fp < b.fp ? -1 : 1); });
      by[l].forEach(function (id, i) { project.puzzles[id] = ds[i]; });
    });
  }
  // Do the puzzles of every level stand in that order (give or take 2, for swapped ones)? Only then
  // may the book say that they get harder.
  function ordered(project) {
    var top = {};
    return printed(project).every(function (x) {
      var l = x.data.level, e = X.effort(x.data), ok = top[l] == null || e >= top[l] - 2;
      top[l] = Math.max(top[l] || 0, e);
      return ok;
    });
  }

  function largePrint(project) { return project.book.print === 'large'; }
  function sizeText(project) { var n = project.plan.size; return n + ' × ' + n; }
  // 'Easy to Expert', 'Hard'.
  function levelText(project) {
    var l = levels(project), a = X.level(l[0]).label, b = X.level(l[l.length - 1]).label;
    return a === b ? a : a + ' to ' + b;
  }

  function titleIdeas(project) {
    var large = largePrint(project), l = levels(project), one = l.length === 1 ? X.level(l[0]).label : '';
    var ideas = [(large ? 'Large Print ' : '') + 'Kakuro Puzzle Book for Adults', 'The Big Book of Kakuro', 'Kakuro Cross Sums for Adults and Seniors'];
    if (one) ideas.unshift(one + ' Kakuro Puzzles for Adults');
    return ideas;
  }

  function bookCount(project, planned) { return (!planned && printed(project).length) || project.plan.count; }

  // A text that promises "100 puzzles" says what the PDF prints when some are not made yet.
  function countText(project, s, planned) {
    var from = project.plan.count, to = bookCount(project, planned);
    if (from === to) return s;
    return String(s).replace(new RegExp('\\b' + from + '\\b(?=(?:[\\s-]+[A-Za-z]+){0,4}[\\s-]+(?:puzzles?|kakuros?|grids?)\\b)', 'gi'), String(to));
  }

  function subtitleIdea(project, planned) {
    var n = bookCount(project, planned), one = levels(project).length === 1;
    return n + ' ' + (largePrint(project) ? 'Large Print ' : '') + (one ? levelText(project) + ' Cross Sums Puzzles' : 'Cross Sums Puzzles, ' + levelText(project) + ',') +
      ' with ' + (project.plan.chart ? 'Combination Tables and ' : '') + 'Full Solutions';
  }
  function bookTitle(project, planned) { return countText(project, (project.book.title || '').trim() || titleIdeas(project)[0], planned); }
  function bookSubtitle(project, planned) {
    var own = (project.book.subtitle || '').trim();
    return own ? countText(project, own, planned) : subtitleIdea(project, planned);
  }

  var WELCOME = [
    'Kakuro, also called cross sums, is a crossword with numbers. Instead of words you write digits, and instead of a definition every clue is a sum.',
    'All you need is easy adding and a little logic. Every puzzle in this book has one answer only. Keep a pencil and an eraser handy, take your time, and enjoy.'
  ];
  var CLOSING = ['Every sum adds up! Thank you for spending your puzzle time with this book. We hope it kept your mind sharp and your pencil busy.'];
  var BLURB = 'Kakuro is a crossword made of numbers. Every clue is a sum: fill the squares with the digits 1 to 9 so each row and column adds up, and never use a digit twice in the same sum. Easy adding, pure logic, and that quiet click when the last digit falls into place.';

  function newProject() {
    return {
      v: 1,
      seed: CX.util.randomSeed(),
      book: { title: '', subtitle: '', author: '', trim: '8.5x11', paper: 'white', print: 'regular', perPage: 1, solPer: 4, clue: 'black' },
      plan: { count: 100, size: 11, level: 'mixed', mix: { easy: 25, medium: 25, hard: 25, expert: 25 }, owner: true, contents: true, chart: true, log: true, stars: true },
      puzzles: {},          // id -> { n, grid, level, rounds, tries, spec, ver, fp }
      text: { welcome: WELCOME.slice(), closing: CLOSING.slice(), blurb: BLURB },
      cover: { design: 'grid-sky', palette: '' }
    };
  }

  function validCount(n) { n = Math.round(+n); return n >= MIN_COUNT && n <= MAX_COUNT ? n : 0; }

  // Fills in anything an older or hand-edited project file is missing; drops damaged puzzles.
  function normalize(p) {
    var d = newProject();
    p = p && typeof p === 'object' ? p : {};
    var out = { v: 1, seed: typeof p.seed === 'string' && p.seed ? p.seed : d.seed };
    ['book', 'plan', 'text', 'cover'].forEach(function (k) {
      out[k] = Object.assign({}, d[k], p[k] && typeof p[k] === 'object' ? p[k] : {});
    });
    var pl = out.plan, b = out.book, mix = pl.mix && typeof pl.mix === 'object' ? pl.mix : d.plan.mix;
    pl.count = validCount(pl.count) || 100;
    pl.size = X.size(pl.size).n;
    if (pl.level !== 'mixed') pl.level = X.level(pl.level).id;
    pl.mix = {};
    X.LEVELS.forEach(function (l) { pl.mix[l.id] = Math.max(0, Math.min(100, Math.round(+mix[l.id]) || 0)); });
    if (!X.LEVELS.some(function (l) { return pl.mix[l.id]; })) pl.mix = d.plan.mix;
    EXTRAS.forEach(function (k) { pl[k] = !!pl[k]; });
    if (!CX.kdp.TRIMS.some(function (t) { return t.id === b.trim; })) b.trim = d.book.trim;
    if (!CX.kdp.PAPERS.some(function (t) { return t.id === b.paper; })) b.paper = d.book.paper;
    if (b.print !== 'large') b.print = 'regular';
    if (CLUES.indexOf(b.clue) < 0) b.clue = 'black';
    b.perPage = Math.max(1, Math.min(MAX_PER, Math.round(+b.perPage) || 1));   // puzzles a page (the most that fit up to it)
    b.solPer = Math.max(0, Math.min(20, Math.round(+b.solPer) || 0));       // solutions a page (0: as many as fit)
    ['title', 'subtitle', 'author'].forEach(function (k) { if (typeof b[k] !== 'string') b[k] = ''; });
    ['welcome', 'closing'].forEach(function (k) { if (!Array.isArray(out.text[k])) out.text[k] = d.text[k].slice(); out.text[k] = out.text[k].filter(function (x) { return typeof x === 'string'; }); });
    if (typeof out.text.blurb !== 'string') out.text.blurb = d.text.blurb;
    out.puzzles = {};
    if (p.puzzles && typeof p.puzzles === 'object') {
      Object.keys(p.puzzles).forEach(function (id) {
        if (!/^p\d{1,3}$/.test(id)) return;
        var s = p.puzzles[id];
        if (!s || typeof s !== 'object') return;
        var pz = { n: +s.n, grid: s.grid, level: X.level(s.level).id, rounds: +s.rounds || 0, tries: +s.tries || 0, spec: typeof s.spec === 'string' ? s.spec : '', ver: +s.ver || 0 };
        if (X.check(pz).length) return;
        pz.fp = X.fingerprint(pz);
        out.puzzles[id] = pz;
      });
    }
    return out;
  }

  CX.plan = {
    COUNTS: COUNTS, MIN_COUNT: MIN_COUNT, MAX_COUNT: MAX_COUNT, CLUES: CLUES, WELCOME: WELCOME, CLOSING: CLOSING, BLURB: BLURB,
    levelCounts: levelCounts, levels: levels, levelOf: levelOf, spec: spec, specKey: specKey, seedOf: seedOf, job: job, keep: keep,
    puzzles: puzzles, status: status, printed: printed, todo: todo, makeOne: makeOne, arrange: arrange, ordered: ordered, largePrint: largePrint, sizeText: sizeText, levelText: levelText,
    titleIdeas: titleIdeas, subtitleIdea: subtitleIdea, bookTitle: bookTitle, bookSubtitle: bookSubtitle, bookCount: bookCount, countText: countText,
    newProject: newProject, normalize: normalize, validCount: validCount
  };
})(typeof window !== 'undefined' ? window : globalThis);
