/*
 * The book plan: how many puzzles, the board size, the level and the extras.
 * A puzzle's id never changes ('p1', 'p2'...). The puzzles are made by the app (CX.fill) and kept
 * in the project with the settings they were made for, so a change of settings shows which
 * puzzles must be made again, and the rest stay as they are.
 *
 * Every project starts from its own random seed, so two books (and two buyers of this app) never
 * get the same puzzles, and no puzzle appears twice in one book.
 */
(function (root) {
  'use strict';
  var CX = root.CX = root.CX || {};
  var X = CX.fill;

  var COUNTS = [50, 100, 150, 200, 300], MIN_COUNT = 10, MAX_COUNT = 500, MAX_PER = 4;

  // A puzzle's level: the book's one, or in a mixed book the first 30% easy, the last 30% hard.
  function levelOf(project, pz) {
    var l = project.plan.level;
    if (l !== 'mixed') return X.level(l).id;
    var part = pz.index / Math.max(1, project.plan.count);
    return part < 0.3 ? 'easy' : part < 0.7 ? 'medium' : 'hard';
  }

  /*
   * Where a puzzle stands among the puzzles of its level, 0 (first) to 1 (last): the puzzles of a
   * level go from the easy end of the level's band to the hard end as the book goes on. Not part
   * of the spec: a change of count keeps the puzzles already made.
   */
  function stageOf(project, pz) {
    var lv = levelOf(project, pz), same = puzzles(project).filter(function (x) { return levelOf(project, x) === lv; });
    var at = same.map(function (x) { return x.id; }).indexOf(pz.id);
    return same.length > 1 ? at / (same.length - 1) : 0.5;
  }

  // What a puzzle must be made with; a stored puzzle with another spec is out of date.
  function spec(project, pz) { return { n: project.plan.size, level: levelOf(project, pz), start: project.plan.start }; }
  function specKey(sp) { return [sp.n, sp.level, sp.start].join('|'); }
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
   * Makes puzzle x for the current settings and keeps it in the project. ver: its version (a new
   * version is another puzzle for the same settings). A puzzle the book already has is never
   * kept twice. near: the effort to come close to (a new version keeps the place in the book).
   * Returns the puzzle, or null.
   */
  function makeOne(project, x, ver, near) {
    var sp = spec(project, x), pz = null, taken = {}, stage = stageOf(project, x);
    Object.keys(project.puzzles).forEach(function (id) { if (id !== x.id && project.puzzles[id].fp) taken[project.puzzles[id].fp] = 1; });
    ver = ver || 0;
    for (var t = 0; t < 6 && !pz; t++) {
      pz = X.puzzle(Object.assign({ seed: seedOf(project, x, ver + (t ? '.' + t : '')), stage: stage, near: near }, sp));
      if (pz && taken[X.fingerprint(pz)]) pz = null;
    }
    if (!pz) return null;
    pz.spec = specKey(sp);
    pz.ver = ver;
    pz.fp = X.fingerprint(pz);
    project.puzzles[x.id] = pz;
    return pz;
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
      ds.sort(function (a, b) { return X.effort(a) - X.effort(b) || a.cross - b.cross || (a.fp < b.fp ? -1 : 1); });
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
  function levelText(project) {
    var l = project.plan.level;
    return l === 'mixed' ? 'Easy to Hard' : X.level(l).label;
  }

  // What the level text of a subtitle or a listing says: 'Easy to Hard', 'Easy'.
  function startText(project) { return project.plan.start === 'number' ? 'a Starter Number in Every Puzzle' : 'No Starter Numbers'; }

  function titleIdeas(project) {
    var large = largePrint(project), lv = project.plan.level;
    var ideas = [
      (large ? 'Large Print ' : '') + 'Number Fill-In Puzzles for Adults',
      'Number Fill-In Puzzle Book for Adults and Seniors',
      'The Big Book of Number Fill-Ins'
    ];
    if (lv === 'easy') ideas.unshift('Easy Number Fill-In Puzzles');
    if (lv === 'hard') ideas.unshift('Hard Number Fill-In Puzzles');
    return ideas.slice(0, 4);
  }

  function bookCount(project, planned) { return (!planned && printed(project).length) || project.plan.count; }

  // A text that promises "100 puzzles" says what the PDF prints when some are not made yet.
  function countText(project, s, planned) {
    var from = project.plan.count, to = bookCount(project, planned);
    if (from === to) return s;
    return String(s).replace(new RegExp('\\b' + from + '\\b(?=(?:[\\s-]+[A-Za-z]+){0,4}[\\s-]+(?:puzzles?|crosswords?|grids?)\\b)', 'gi'), String(to));
  }

  function subtitleIdea(project, planned) {
    var n = bookCount(project, planned), large = largePrint(project);
    return n + ' ' + (large ? 'Large Print ' : '') + (project.plan.level === 'mixed' ? 'Puzzles, ' + levelText(project) + ',' : levelText(project) + ' Puzzles') + ' with ' + startText(project) + ' and Full Solutions';
  }
  function bookTitle(project, planned) { return countText(project, (project.book.title || '').trim() || titleIdeas(project)[0], planned); }
  function bookSubtitle(project, planned) {
    var own = (project.book.subtitle || '').trim();
    return own ? countText(project, own, planned) : subtitleIdea(project, planned);
  }

  var WELCOME = [
    'A number fill-in is a crossword without clues. Every answer is a number, and every number is printed right there in the list. Your job is to find where each one goes.',
    'There is no math in it, only a sharp eye and a little logic. No guessing is needed: every puzzle can be solved one sure step at a time. Keep a pencil handy and enjoy.'
  ];
  var CLOSING = ['Every number found its place! Thank you for spending your puzzle time with this book. We hope it kept your mind sharp and your pencil busy.'];
  var BLURB = 'A number fill-in is a crossword without clues. All the answers are numbers, and all of them are listed for you. Count the squares, match the digits that cross, and fit every number into the grid. No math needed: just logic, a pencil and a quiet moment.';

  function newProject() {
    return {
      v: 1,
      seed: CX.util.randomSeed(),
      book: { title: '', subtitle: '', author: '', trim: '8.5x11', paper: 'white', print: 'regular', perPage: 1, solPer: 0 },
      plan: { count: 100, size: 13, level: 'mixed', start: 'number', log: true, stars: true },
      puzzles: {},          // id -> { n, grid, start, level, rounds, cross, spec, ver, fp }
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
    var pl = out.plan, b = out.book;
    pl.count = validCount(pl.count) || 100;
    pl.size = X.size(pl.size).n;
    if (pl.level !== 'mixed') pl.level = X.level(pl.level).id;
    if (pl.start !== 'none') pl.start = 'number';
    ['log', 'stars'].forEach(function (k) { pl[k] = !!pl[k]; });
    if (!CX.kdp.TRIMS.some(function (t) { return t.id === b.trim; })) b.trim = d.book.trim;
    if (b.print !== 'large') b.print = 'regular';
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
        var pz = {
          n: +s.n, grid: s.grid, start: s.start, level: X.level(s.level).id,
          rounds: +s.rounds || 0, cross: +s.cross || 0, spec: typeof s.spec === 'string' ? s.spec : '', ver: +s.ver || 0
        };
        if (X.check(pz).length) return;
        pz.fp = X.fingerprint(pz);
        out.puzzles[id] = pz;
      });
    }
    return out;
  }

  CX.plan = {
    COUNTS: COUNTS, MIN_COUNT: MIN_COUNT, MAX_COUNT: MAX_COUNT, WELCOME: WELCOME, CLOSING: CLOSING, BLURB: BLURB,
    levelOf: levelOf, stageOf: stageOf, spec: spec, specKey: specKey, seedOf: seedOf,
    puzzles: puzzles, status: status, printed: printed, todo: todo, makeOne: makeOne, arrange: arrange, ordered: ordered, largePrint: largePrint, sizeText: sizeText, levelText: levelText,
    startText: startText, titleIdeas: titleIdeas, subtitleIdea: subtitleIdea, bookTitle: bookTitle, bookSubtitle: bookSubtitle, bookCount: bookCount, countText: countText,
    newProject: newProject, normalize: normalize, validCount: validCount
  };
})(typeof window !== 'undefined' ? window : globalThis);
