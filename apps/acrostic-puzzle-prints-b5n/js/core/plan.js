/*
 * The book plan: how many puzzles, the theme of the quotes, the levels and the extra pages, and
 * where each puzzle stands.
 *
 * A puzzle's id never changes ('p1', 'p2'...). Each puzzle has a quote (project.quotes, from the
 * library, an AI chat or typed in), the answers the app made for it (project.puzzles) and a clue
 * for every answer word (project.clues, by word, so a word keeps its clue in every puzzle).
 *
 * A puzzle is made for one quote at one level; when the quote, its level or the room on the page
 * changes, it shows as made for other settings and is made again. Every project starts from its own
 * random seed, so two books never get the same answers.
 */
(function (root) {
  'use strict';
  var CX = root.CX = root.CX || {};
  var X = CX.acrostic;

  var COUNTS = [50, 75, 100, 150], MIN_COUNT = 10, MAX_COUNT = 300;
  var EXTRAS = ['owner', 'contents', 'hints', 'log', 'stars'];   // the pages and marks that can be left out

  /*
   * The themes for the quotes an AI chat writes. lib: the library themes that suit it (the quick
   * start fills from those). by: what AUTHOR holds ('person' or 'ref' for a Bible reference).
   */
  var THEMES = [
    { id: 'classic', title: 'Famous quotes', sub: 'Classic writers, poets and leaders', lib: ['literature', 'poetry', 'shakespeare', 'wisdom', 'inspiring', 'history', 'children'], by: 'person',
      guide: 'famous quotes by classic writers, poets, thinkers and leaders', topics: 'wisdom, kindness, courage, friendship, work, nature, home, books, happiness and hope' },
    { id: 'inspiring', title: 'Inspiring quotes', sub: 'Hope, courage and kindness', lib: ['inspiring', 'wisdom'], by: 'person',
      guide: 'uplifting, inspiring quotes by famous people of the past', topics: 'hope, courage, kindness, gratitude, friendship, perseverance, joy and peace' },
    { id: 'literature', title: 'Great books and poems', sub: 'Novels, poems and plays', lib: ['literature', 'poetry', 'shakespeare', 'children'], by: 'person',
      guide: 'famous lines from classic novels, poems and plays', topics: 'novels, poems, plays and children\'s classics' },
    { id: 'history', title: 'American history', sub: 'Presidents, speeches and songs', lib: ['history'], by: 'person',
      guide: 'famous lines from American history: presidents, founders, speeches, documents and patriotic songs', topics: 'the founders, presidents, great speeches, documents and patriotic songs' },
    { id: 'faith', title: 'Bible verses', sub: 'King James Version', lib: ['faith'], by: 'ref',
      guide: 'verses from the King James Bible', topics: 'Psalms, Proverbs, the Gospels and the letters: faith, hope, love, comfort and praise' },
    { id: 'christmas', title: 'Christmas', sub: 'Carols, stories and verses', lib: ['christmas'], by: 'person',
      guide: 'Christmas lines from classic carols, poems, stories and the Christmas story in the King James Bible', topics: 'carols, Christmas poems and stories, and the Christmas story' },
    { id: 'custom', title: 'Your own theme', sub: 'Type it below', lib: [], by: 'person', guide: '', topics: '' }
  ];
  function theme(id) { return THEMES.filter(function (t) { return t.id === id; })[0] || THEMES[0]; }

  // ---------- levels ----------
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
  function levels(project) { return levelCounts(project).map(function (x) { return x.id; }); }
  function levelOf(project, pz) {
    var list = levelCounts(project), at = 0;
    for (var i = 0; i < list.length; i++) { at += list[i].n; if (pz.index < at) return list[i].id; }
    return list[list.length - 1].id;
  }
  // 'Easy to Hard', 'Medium'.
  function levelText(project) {
    var l = levels(project), a = X.level(l[0]).label, b = X.level(l[l.length - 1]).label;
    return a === b ? a : a + ' to ' + b;
  }

  // ---------- the puzzles ----------
  // The puzzles of the book: [{ id, no (1-based), index (0-based) }].
  function puzzles(project) {
    var out = [];
    for (var i = 1; i <= project.plan.count; i++) out.push({ id: 'p' + i, no: i, index: i - 1 });
    return out;
  }

  // The room a puzzle has on the page: { letters, clues, clueChars } (from the layout).
  function room(project) { return CX.layout.room(project); }

  function quoteOf(project, x) { var q = project.quotes[x.id]; return q && q.text && q.text.trim() ? q : null; }
  function quoteKey(q) { return X.letters(q.text) + '|' + X.clean(q.by).toLowerCase() + '|' + X.clean(q.work || '').toLowerCase(); }

  // What a puzzle is made with; a made puzzle with another spec is out of date.
  function spec(project, x) { var q = quoteOf(project, x); return q ? X.hash(quoteKey(q)).toString(36) + '|' + levelOf(project, x) : ''; }

  /*
   * Where a puzzle stands:
   *   'empty'  no quote yet
   *   'misfit' the quote makes no puzzle (why: the reason, for the user)
   *   'todo'   the quote is fine, the answers are still to make
   *   'old'    made for another quote, level or page size
   *   'clues'  made; some answers still need a clue (missing: the words)
   *   'ok'     ready for print
   * Returns { state, why?, missing?, d? }.
   */
  var fitCache = {};
  function fit(project, x) {
    var q = quoteOf(project, x), r = room(project), lvl = levelOf(project, x);
    var k = quoteKey(q) + '|' + lvl + '|' + r.letters + '|' + r.clues;
    if (!fitCache[k]) fitCache[k] = X.chooseKey(q.text, q.by, q.work, lvl, r);
    return fitCache[k];
  }
  function status(project, x) {
    var q = quoteOf(project, x);
    if (!q) return { state: 'empty' };
    var d = project.puzzles[x.id], r = room(project);
    if (d && d.spec === spec(project, x) && d.words.length <= r.clues && X.letters(d.text).length <= r.letters) {
      var missing = d.words.filter(function (w) { return !clueOf(project, w); });
      return missing.length ? { state: 'clues', missing: missing, d: d } : { state: 'ok', d: d };
    }
    var k = fit(project, x);
    if (k.fail) return { state: 'misfit', why: k.why };
    return { state: d && d.words ? 'old' : 'todo' };
  }
  function clueOf(project, w) { var c = project.clues[w]; return typeof c === 'string' && c.trim() ? c.trim() : ''; }

  // The puzzles that are ready for print, renumbered: [{ id, no, index, data }].
  function printed(project) {
    var out = [];
    puzzles(project).forEach(function (x) {
      if (status(project, x).state === 'ok') out.push({ id: x.id, no: out.length + 1, index: x.index, data: project.puzzles[x.id] });
    });
    return out;
  }
  // The puzzles whose answers are still to make (their quote fits): [{ id, no, index }].
  function todo(project) { return puzzles(project).filter(function (x) { var s = status(project, x).state; return s === 'todo' || s === 'old'; }); }
  function made(project) { return puzzles(project).filter(function (x) { var s = status(project, x).state; return s === 'ok' || s === 'clues'; }); }
  function counts(project) {
    var c = { empty: 0, misfit: 0, todo: 0, old: 0, clues: 0, ok: 0 };
    puzzles(project).forEach(function (x) { c[status(project, x).state]++; });
    return c;
  }

  /*
   * A puzzle is made in two parts, so the work can run in the background: job says what to make
   * (for CX.acrostic.puzzle), keep puts the result in the project. ver: the version (a new version
   * is other answers for the same quote); again: another go after a try that found nothing.
   */
  function seedOf(project, x, ver) { return project.seed + '|' + x.id + '|' + (ver || 0); }
  function job(project, x, ver, again) {
    var q = quoteOf(project, x);
    return { text: q.text, by: q.by, work: q.work || '', level: levelOf(project, x), seed: seedOf(project, x, (ver || 0) + (again ? '.' + again : '')), room: room(project) };
  }
  // Returns the puzzle, or null when nothing was found or the quote changed meanwhile.
  function keep(project, x, pz, ver, sp) {
    if (!pz || pz.fail || X.check(pz).length) return null;
    if (sp != null && sp !== spec(project, x)) return null;
    var out = { text: pz.text, by: pz.by, work: pz.work, level: pz.level, key: pz.key, keyText: pz.keyText, keyKind: pz.keyKind, words: pz.words, map: pz.map, spec: spec(project, x), ver: ver || 0 };
    out.fp = X.fingerprint(out);
    project.puzzles[x.id] = out;
    if (project.fails) delete project.fails[x.id];
    return out;
  }
  /*
   * A puzzle that was not made: the next time, the app tries other seeds (TRIES a round), so
   * "click again" really tries other words, and the same project still makes the same book.
   */
  var TRIES = 4;
  function firstTry(project, x) { return ((project.fails && project.fails[x.id]) || 0) * TRIES; }
  function failed(project, x) { project.fails = project.fails || {}; project.fails[x.id] = (project.fails[x.id] || 0) + 1; }
  /*
   * Variety: an answer already in another puzzle of the book. Puzzle by puzzle, in book order, one
   * that shares a word with another is made again avoiding every answer of the others; it keeps the
   * new answers only when they repeat fewer words. In order, one at a time, so the same project
   * still makes the same book.
   */
  var VARIETY_PASSES = 2;
  function otherWords(project, x) {
    var out = {};
    puzzles(project).forEach(function (y) { var pz = project.puzzles[y.id]; if (y.id !== x.id && pz && pz.words) pz.words.forEach(function (w) { out[w] = 1; }); });
    return out;
  }
  function crowded(project, xs) {
    return xs.filter(function (x) {
      var pz = project.puzzles[x.id], other = otherWords(project, x);
      return pz && pz.words && pz.words.some(function (w) { return other[w]; });
    });
  }
  function varietyJob(project, x) {
    var pz = project.puzzles[x.id], j = job(project, x, (pz.ver || 0) + 1, 'v');
    j.avoid = Object.keys(otherWords(project, x)).sort();
    return j;
  }
  function keepVariety(project, x, made) {
    var old = project.puzzles[x.id];
    if (!made || made.fail || !old) return null;
    var other = otherWords(project, x), n = function (ws) { return ws.filter(function (w) { return other[w]; }).length; };
    if (n(made.words) >= n(old.words)) return null;
    return keep(project, x, made, (old.ver || 0) + 1);
  }
  // The same, at once (Node and the tests; the page runs it in a worker, one puzzle at a time).
  function makeVariety(project, xs) {
    var changed = [];
    for (var pass = 0; pass < VARIETY_PASSES; pass++) {
      xs.forEach(function (x) {
        if (crowded(project, [x]).length && keepVariety(project, x, X.puzzle(varietyJob(project, x))) && changed.indexOf(x) < 0) changed.push(x);
      });
    }
    return changed;
  }
  function repeatedWords(project) {
    var n = {};
    puzzles(project).forEach(function (x) { var pz = project.puzzles[x.id]; if (pz && pz.words) pz.words.forEach(function (w) { n[w] = (n[w] || 0) + 1; }); });
    return Object.keys(n).filter(function (w) { return n[w] > 1; });
  }
  function makeOne(project, x, ver) {
    var at = firstTry(project, x);
    for (var t = 0; t < TRIES; t++) { var pz = keep(project, x, X.puzzle(job(project, x, ver, at + t)), ver); if (pz) return pz; }
    failed(project, x);
    return null;
  }

  // ---------- words for the book ----------
  function largePrint(project) { return project.book.print === 'large'; }

  function titleIdeas(project) {
    var large = largePrint(project), t = theme(project.plan.theme);
    var ideas = [(large ? 'Large Print ' : '') + 'Acrostic Puzzle Book for Adults', 'Quote Acrostics: Word Puzzles That Reveal Famous Quotes', 'The Big Book of Acrostic Puzzles'];
    if (t.id === 'faith') ideas.unshift((large ? 'Large Print ' : '') + 'Bible Acrostic Puzzles');
    else if (t.id === 'christmas') ideas.unshift('Christmas Acrostic Puzzles');
    else if (t.id === 'history') ideas.unshift('American History Acrostic Puzzles');
    else if (t.id === 'inspiring') ideas.unshift((large ? 'Large Print ' : '') + 'Inspiring Quote Acrostics');
    return ideas;
  }

  function bookCount(project, planned) { return (!planned && printed(project).length) || project.plan.count; }

  // A text that promises "100 puzzles" says what the PDF prints when some are not ready yet.
  function countText(project, s, planned) {
    var from = project.plan.count, to = bookCount(project, planned);
    if (from === to) return s;
    return String(s).replace(new RegExp('\\b' + from + '\\b(?=(?:[\\s-]+[A-Za-z]+){0,4}[\\s-]+(?:puzzles?|acrostics?|quotes?|verses?)\\b)', 'gi'), String(to));
  }

  function subtitleIdea(project, planned) {
    var n = bookCount(project, planned), t = theme(project.plan.theme), one = levels(project).length === 1;
    var what = t.id === 'faith' ? 'Bible Verse Puzzles' : t.id === 'christmas' ? 'Christmas Quote Puzzles' : t.id === 'history' ? 'Puzzles That Reveal Famous American Quotes' : 'Word Puzzles That Reveal Famous Quotes';
    return n + ' ' + (largePrint(project) ? 'Large Print ' : '') + (one ? levelText(project) + ' ' : '') + what + (one ? '' : ', ' + levelText(project) + ',') +
      ' with ' + (project.plan.hints ? 'Two-Level Hints and ' : '') + 'Full Solutions';
  }
  function bookTitle(project, planned) { return countText(project, (project.book.title || '').trim() || titleIdeas(project)[0], planned); }
  function bookSubtitle(project, planned) {
    var own = (project.book.subtitle || '').trim();
    return own ? countText(project, own, planned) : subtitleIdea(project, planned);
  }

  var WELCOME = [
    'An acrostic is a crossword and a quote in one. Each puzzle hides a famous line in its grid. Solve the clues, copy the letters into the grid, and the words appear one by one.',
    'Every clue helps the grid and the grid helps every clue, so you can always find a way in. Keep a pencil and an eraser handy, take your time, and enjoy.'
  ];
  var CLOSING = ['Thank you for spending your puzzle time with this book. We hope its quotes made you smile, think and remember, and that your pencil had a wonderful time.'];
  var BLURB = 'Solve the clues, copy each letter into its numbered square, and watch a famous quote appear in the grid. As the quote fills in, it hands you letters for the harder clues. And the first letters of the answers spell out who said it.';

  function newProject() {
    return {
      v: 1,
      seed: CX.util.randomSeed(),
      book: { title: '', subtitle: '', author: '', trim: '8.5x11', paper: 'white', print: 'regular' },
      plan: { count: 100, theme: 'classic', customTheme: '', level: 'mixed', mix: { easy: 30, medium: 40, hard: 30 }, owner: true, contents: true, hints: true, log: true, stars: true },
      quotes: {},           // id -> { text, by, work, src: 'library' | 'ai' | 'own' }
      puzzles: {},          // id -> { text, by, work, level, key, keyText, keyKind, words, map, spec, ver, fp }
      fails: {},            // id -> rounds of tries that made no puzzle (the next round tries other seeds)
      clues: {},            // WORD -> clue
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
    pl.theme = theme(pl.theme).id;
    if (typeof pl.customTheme !== 'string') pl.customTheme = '';
    if (pl.level !== 'mixed') pl.level = X.level(pl.level).id;
    pl.mix = {};
    X.LEVELS.forEach(function (l) { pl.mix[l.id] = Math.max(0, Math.min(100, Math.round(+mix[l.id]) || 0)); });
    if (!X.LEVELS.some(function (l) { return pl.mix[l.id]; })) pl.mix = d.plan.mix;
    EXTRAS.forEach(function (k) { pl[k] = !!pl[k]; });
    if (!CX.kdp.TRIMS.some(function (t) { return t.id === b.trim; })) b.trim = d.book.trim;
    if (!CX.kdp.PAPERS.some(function (t) { return t.id === b.paper; })) b.paper = d.book.paper;
    if (b.print !== 'large') b.print = 'regular';
    ['title', 'subtitle', 'author'].forEach(function (k) { if (typeof b[k] !== 'string') b[k] = ''; });
    ['welcome', 'closing'].forEach(function (k) { if (!Array.isArray(out.text[k])) out.text[k] = d.text[k].slice(); out.text[k] = out.text[k].filter(function (x) { return typeof x === 'string'; }); });
    if (typeof out.text.blurb !== 'string') out.text.blurb = d.text.blurb;
    out.fails = {};
    if (p.fails && typeof p.fails === 'object') Object.keys(p.fails).forEach(function (id) { var n = Math.floor(+p.fails[id]); if (n > 0 && n < 1e4) out.fails[id] = n; });
    out.quotes = {};
    if (p.quotes && typeof p.quotes === 'object') {
      Object.keys(p.quotes).forEach(function (id) {
        var q = p.quotes[id];
        if (!/^p\d{1,3}$/.test(id) || !q || typeof q.text !== 'string') return;
        out.quotes[id] = { text: q.text, by: typeof q.by === 'string' ? q.by : '', work: typeof q.work === 'string' ? q.work : '', tr: typeof q.tr === 'string' ? q.tr : '', src: ['library', 'ai', 'own'].indexOf(q.src) >= 0 ? q.src : 'own' };
      });
    }
    out.puzzles = {};
    if (p.puzzles && typeof p.puzzles === 'object') {
      Object.keys(p.puzzles).forEach(function (id) {
        var s = p.puzzles[id];
        if (!/^p\d{1,3}$/.test(id) || !s || typeof s !== 'object') return;
        var pz = { text: String(s.text || ''), by: String(s.by || ''), work: String(s.work || ''), level: X.level(s.level).id, key: String(s.key || ''), keyText: String(s.keyText || ''), keyKind: String(s.keyKind || ''),
          words: s.words, map: s.map, spec: typeof s.spec === 'string' ? s.spec : '', ver: +s.ver || 0 };
        if (X.check(pz).length) return;
        pz.fp = X.fingerprint(pz);
        out.puzzles[id] = pz;
      });
    }
    out.clues = {};
    if (p.clues && typeof p.clues === 'object') {
      // (an older version took the dot off "e.g." and one dot off "...": put them back)
      Object.keys(p.clues).forEach(function (w) {
        if (/^[A-Z]{2,20}$/.test(w) && typeof p.clues[w] === 'string' && p.clues[w].trim()) out.clues[w] = p.clues[w].trim().replace(/\b(e\.g|i\.e)$/, '$1.').replace(/([^.])\.\.$/, '$1...');
      });
    }
    return out;
  }

  CX.plan = {
    COUNTS: COUNTS, MIN_COUNT: MIN_COUNT, MAX_COUNT: MAX_COUNT, THEMES: THEMES, WELCOME: WELCOME, CLOSING: CLOSING, BLURB: BLURB,
    theme: theme, levelCounts: levelCounts, levels: levels, levelOf: levelOf, levelText: levelText,
    puzzles: puzzles, room: room, quoteOf: quoteOf, quoteKey: quoteKey, spec: spec, fit: fit, status: status, clueOf: clueOf,
    printed: printed, todo: todo, made: made, counts: counts, seedOf: seedOf, job: job, keep: keep, makeOne: makeOne, crowded: crowded, varietyJob: varietyJob, keepVariety: keepVariety, makeVariety: makeVariety, VARIETY_PASSES: VARIETY_PASSES, otherWords: otherWords, repeatedWords: repeatedWords, TRIES: TRIES, firstTry: firstTry, failed: failed,
    largePrint: largePrint, titleIdeas: titleIdeas, subtitleIdea: subtitleIdea, bookTitle: bookTitle, bookSubtitle: bookSubtitle, bookCount: bookCount, countText: countText,
    newProject: newProject, normalize: normalize, validCount: validCount
  };
})(typeof window !== 'undefined' ? window : globalThis);
