/*
 * node tests/run.js
 * The reader, the word picker and the grid engine (every word exactly once, all 8 directions, no
 * blocked word in the filler), the decade x theme plan, prompts, every trim x text size x grid
 * size against the KDP margins and minimums, the solutions, every cover layout x palette x trim,
 * odd words, and real PDFs.
 */
'use strict';
const fs = require('fs');
const env = require('./node-env.js');
const S = require('./sample-replies.js');
const CX = env.loadAll();

let failed = 0, passed = 0;
function test(name, fn) {
  return Promise.resolve().then(fn).then(() => { passed++; console.log('ok   ' + name); }, (e) => { failed++; console.log('FAIL ' + name + '\n     ' + (e && e.stack || e)); });
}
function eq(a, b, msg) { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error((msg || 'not equal') + ': ' + JSON.stringify(a) + ' !== ' + JSON.stringify(b)); }
function ok(v, msg) { if (!v) throw new Error(msg || 'expected true'); }

// A project with every puzzle, the decade pages and the extras in.
function fullProject(mut) {
  const p = CX.plan.newProject();
  p.book.author = 'Memory Lane Press';
  if (mut) mut(p);
  CX.plan.applyTarget(p);
  CX.prompts.list(p).filter((x) => x.kind === 'puzzles').forEach((pr, i) => {
    CX.puzzles.addReply(p, CX.reader.readPuzzles(S.fakeReply(pr.slots, p.plan.words, i)), pr.slots);
  });
  CX.puzzles.addEras(p, CX.reader.readEras(S.fakeEras(p.plan.decades)));
  CX.puzzles.addExtras(p, CX.reader.readExtras(S.EXTRAS));
  return p;
}
const SMALL = (p) => { p.plan.decades = ['1950s', '1960s']; p.plan.themes = ['music', 'movies', 'toys']; p.plan.target = 0; p.plan.perTheme = 2; };

const F = CX.metrics.load();
function textWidth(it) { return F[it.font].width(it.str, it.size, it.ls || 0); }

// Every item inside the page's safe area, and the KDP minimums.
function checkPage(pg) {
  const tol = 0.6;
  pg.items.forEach((it) => {
    if (it.t === 'text') {
      ok(it.size >= CX.kdp.MIN_FONT_PT, 'text under 7 pt on page ' + pg.num + ': ' + it.str);
      const w = textWidth(it);
      ok(it.x >= pg.x0 - tol && it.x + w <= pg.x1 + tol, 'text outside the margins on page ' + pg.num + ' (' + pg.label + '): "' + it.str + '"');
      ok(it.y - it.size * 0.8 >= pg.y0 - tol && it.y <= pg.y1 + tol, 'text outside top/bottom on page ' + pg.num + ' (' + pg.label + '): ' + it.str);
    } else if (it.t === 'line') {
      ok(it.w >= CX.kdp.MIN_LINE_PT, 'thin line on page ' + pg.num);
      ok(Math.min(it.x1, it.x2) >= pg.x0 - tol && Math.max(it.x1, it.x2) <= pg.x1 + tol && Math.min(it.y1, it.y2) >= pg.y0 - tol && Math.max(it.y1, it.y2) <= pg.y1 + tol, 'line outside the margins on page ' + pg.num);
    } else if (it.t === 'rect') {
      if (it.mode === 'stroke') ok(it.lw >= CX.kdp.MIN_LINE_PT, 'thin box on page ' + pg.num);
      ok(it.x >= pg.x0 - tol && it.x + it.w <= pg.x1 + tol && it.y >= pg.y0 - tol && it.y + it.h <= pg.y1 + tol, 'box outside the margins on page ' + pg.num + ' (' + pg.label + ')');
    } else if (it.t === 'ellipse') {
      ok(it.cx - it.rx >= pg.x0 - tol && it.cx + it.rx <= pg.x1 + tol && it.cy - it.ry >= pg.y0 - tol && it.cy + it.ry <= pg.y1 + tol, 'ring outside the margins on page ' + pg.num);
    } else if (it.t === 'poly') {
      if (it.mode === 'stroke') ok(it.lw >= CX.kdp.MIN_LINE_PT, 'thin outline on page ' + pg.num);
      for (let i = 0; i < it.pts.length; i += 2) ok(it.pts[i] >= pg.x0 - tol && it.pts[i] <= pg.x1 + tol && it.pts[i + 1] >= pg.y0 - tol && it.pts[i + 1] <= pg.y1 + tol, 'shape outside the margins on page ' + pg.num + ' (' + pg.label + ')');
    }
    if (it.ink != null) ok(it.ink >= CX.kdp.MIN_GRAY, 'ink lighter than 10% gray on page ' + pg.num);
  });
}

// Text items that overlap on one page (two blocks drawn on top of each other).
function overlaps(pg) {
  const boxes = pg.items.filter((it) => it.t === 'text').map((it) => ({ s: it.str, x0: it.x, x1: it.x + textWidth(it), y0: it.y - it.size * 0.7, y1: it.y }));
  const bad = [];
  for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
    const a = boxes[i], b = boxes[j];
    if (a.x0 < b.x1 - 0.5 && b.x0 < a.x1 - 0.5 && a.y0 < b.y1 - 0.5 && b.y0 < a.y1 - 0.5) bad.push(a.s + ' / ' + b.s);
  }
  return bad;
}

(async function main() {
  // ---------- reader ----------
  await test('reader: the asked-for format with chat text around it, and a numbered word list', () => {
    const r = CX.reader.readPuzzles(S.CLEAN);
    eq(r.puzzles.map((z) => [z.head, z.title, z.words.length]), [['1950s – Music & Dance', 'Sock Hop Saturday', 20], ['1950s – At the Movies', 'Saturday at the Drive-In', 20]]);
    ok(/^Remember when the gym/.test(r.puzzles[0].memo), r.puzzles[0].memo);
    eq(r.puzzles[1].words.slice(0, 3), ['Drive In', 'Popcorn', 'Matinee']);
    eq(CX.reader.kind(S.CLEAN), 'puzzles');
  });

  await test('reader: drifted replies: no PUZZLE line, unlabeled memory, notes in brackets, semicolons, a puzzle without words', () => {
    const t = '**Title:** Kings of the Radio\nRemember when the radio was the heart of the living room?\nWords: Crooner (singer); Radio; Elvis • Buddy Holly | Doo-Wop, Rock ’n’ Roll\n\nTITLE: Empty One\nREMEMBER: Remember when.';
    const r = CX.reader.readPuzzles(t);
    eq(r.puzzles.length, 1);
    eq(r.puzzles[0].title, 'Kings of the Radio');
    ok(/^Remember when the radio/.test(r.puzzles[0].memo), 'memo: ' + r.puzzles[0].memo);
    eq(r.puzzles[0].words, ['Crooner', 'Radio', 'Elvis', 'Buddy Holly', 'Doo-Wop', "Rock 'n' Roll"]);
    eq(r.skipped.map((s) => s.why), ['it had no WORDS']);
  });

  await test('reader: decade pages and extras are told apart from puzzles', () => {
    eq(CX.reader.kind(S.fakeEras(['1950s', '1960s'])), 'eras');
    eq(Object.keys(CX.reader.readEras(S.fakeEras(['1950s', '1960s']))), ['1950s', '1960s']);
    eq(CX.reader.kind(S.EXTRAS), 'extras');
    const x = CX.reader.readExtras(S.EXTRAS);
    eq(x.welcome.length, 3);
    ok(/memory lane/.test(x.blurb));
    eq(CX.reader.kind('Hello, how can I help?'), 'unknown');
  });

  // ---------- words and grids ----------
  await test('words: letters only, length, numbers, palindromes and blocked words', () => {
    const G = CX.grid;
    eq(G.letters("Rock 'n' Roll"), 'ROCKNROLL');
    eq(G.letters('Café Olé'), 'CAFEOLE');
    eq(G.problem('7 Up', 15), 'has a number');
    eq(G.problem('TV', 15), 'too short');
    eq(G.problem('EVERLY BROTHERS', 13), 'longer than the grid');
    eq(G.problem('KAYAK', 15), 'reads the same backward');
    eq(G.problem('Hula Hoop', 15), '');
  });

  await test('words: the picker leaves out repeats, words inside others and reversed words, in the AI\'s order', () => {
    const r = CX.grid.pick(['CAR', 'Carhop', 'STAR', 'RATS', 'Jukebox', 'jukebox', 'HOP', 'Malt', 'Diner', 'Pie'], 4, 15);
    eq(r.use, ['CAR', 'STAR', 'JUKEBOX', 'HOP']);
    eq(r.dropped.map((d) => d.w + ':' + d.why.split(' ')[0]), ['CARHOP:overlaps', 'RATS:overlaps', 'JUKEBOX:listed']);
    eq(r.spare, ['MALT', 'DINER', 'PIE']);
  });

  await test('grids: every level and size, each word exactly once in all 8 directions, placed the way the level allows', () => {
    const allowed = { easy: [0, 1], medium: [0, 1, 2, 3], hard: [0, 1, 2, 3, 4, 5, 6, 7] };
    let n = 0;
    Object.keys(allowed).forEach((level) => {
      CX.plan.SIZES.forEach((size) => {
        for (let i = 0; i < 6; i++) {
          const words = CX.grid.pick(S.words(i * 13 + size, 30), Math.min(size + 2, 18), size).use;
          const b = CX.grid.build({ words, size, level, seed: 'test|' + level + '|' + size + '|' + i });
          ok(b.ok, level + ' ' + size + ': ' + b.reason);
          eq(b.rows.length, size);
          ok(b.rows.every((r) => r.length === size && /^[A-Z]+$/.test(r)), 'letters only');
          ok(b.places.every((pl) => allowed[level].indexOf(pl.d) !== -1), level + ': direction');
          const c = CX.grid.check(b);
          ok(c.ok, c.problems.join('; '));
          eq(b.places.map((pl) => pl.word).sort(), words.slice().sort());
          n++;
        }
      });
    });
    ok(n === 3 * CX.plan.SIZES.length * 6);
  });

  await test('grids: the checker catches a word found twice or missing, and a damaged grid', () => {
    const words = CX.grid.pick(S.words(3, 20), 12, 13).use;
    const b = CX.grid.build({ words, size: 13, level: 'hard', seed: 'x' });
    ok(b.ok);
    const twice = JSON.parse(JSON.stringify(b));
    const w = CX.grid.letters(twice.places[0].word);
    // write the first word again across a row it does not use
    for (let r = 0; r < 13; r++) {
      if (twice.places.some((pl) => CX.grid.cells(pl, 13).some((ci) => Math.floor(ci / 13) === r))) continue;
      twice.rows[r] = w + twice.rows[r].slice(w.length);
      break;
    }
    ok(!CX.grid.check(twice).ok || twice.rows.join('') === b.rows.join(''), 'a repeat is caught');
    const gone = JSON.parse(JSON.stringify(b));
    const pl = gone.places[0], first = CX.grid.cells(pl, 13)[0];
    const row = Math.floor(first / 13), col = first % 13;
    gone.rows[row] = gone.rows[row].slice(0, col) + (gone.rows[row][col] === 'Q' ? 'X' : 'Q') + gone.rows[row].slice(col + 1);
    ok(!CX.grid.check(gone).ok, 'a missing word is caught');
    ok(!CX.grid.check(Object.assign({}, b, { rows: b.rows.slice(1) })).ok, 'a damaged grid is caught');
  });

  await test('grids: the same project always gives the same grid; New grid gives another', () => {
    const p = fullProject(SMALL), s = CX.plan.slots(p)[0];
    const a = CX.puzzles.grid(p, s).built.rows.join('');
    const q = CX.plan.normalize(JSON.parse(JSON.stringify(p)));
    eq(CX.puzzles.grid(q, s).built.rows.join(''), a);
    CX.puzzles.shuffle(q, s.id);
    ok(CX.puzzles.grid(q, s).built.rows.join('') !== a, 'a new grid');
  });

  await test('grids: words too long for a small grid are swapped for spares; too few words are reported', () => {
    const p = CX.plan.newProject();
    p.plan.size = 12; p.plan.words = 12;
    const s = CX.plan.slots(p)[0];
    p.puzzles[s.id] = { t: 'Test', m: '', w: ['EVERLY BROTHERS', 'LITTLE RICHARD'].concat(S.words(5, 16)), x: 0 };
    const g = CX.puzzles.grid(p, s);
    ok(g.ok, g.reason);
    ok(g.words.indexOf('EVERLY BROTHERS') === -1, 'too long for 12');
    p.plan.words = 24;
    ok(!CX.puzzles.isFull(p, s), 'not enough words for 24');
    eq(CX.puzzles.short(p).map((x) => x.id), [s.id]);
  });

  // ---------- plan, prompts, replies ----------
  await test('plan: decades x themes x puzzles make the slots; ids stay put; a total sets the puzzles per theme', () => {
    const p = CX.plan.newProject();
    eq(CX.plan.slots(p).length, 100);
    eq(CX.plan.slots(p)[0].id, '1950s-music-1');
    eq(CX.plan.slots(p)[5].id, '1950s-movies-2');
    p.plan.themes.push('cars'); CX.plan.applyTarget(p);
    eq(p.plan.perTheme, 4);
    eq(CX.plan.puzzleCount(p), 120);
    p.plan.target = 50; CX.plan.applyTarget(p);
    eq(p.plan.perTheme, 2);
    p.plan.target = 0; p.plan.perTheme = 3; CX.plan.applyTarget(p);
    eq(CX.plan.puzzleCount(p), 90);
  });

  await test('plan: titles, subtitle count, the big word and project files', () => {
    const p = CX.plan.newProject();
    eq(CX.plan.bookTitle(p), 'Large Print Nostalgia Word Search for Seniors');
    ok(/^100 Fun Large-Print Puzzles from the 1950s to the 1990s/.test(CX.plan.bookSubtitle(p)), CX.plan.bookSubtitle(p));
    eq(CX.plan.hero(p), 'NOSTALGIA');
    p.plan.decades = ['1980s'];
    eq(CX.plan.hero(p), '1980s');
    const full = fullProject(SMALL);
    const back = CX.plan.normalize(JSON.parse(JSON.stringify(full)));
    eq(back.puzzles, full.puzzles);
    eq(back.plan, full.plan);
    const odd = CX.plan.normalize({ plan: { size: 99, words: 3, level: 'x', perTheme: 40, target: 0 }, puzzles: { 'bad-id': {}, '1950s-music-1': { t: 'A', w: ['X', 5] } } });
    eq([odd.plan.size, odd.plan.words, odd.plan.level, odd.plan.perTheme], [15, 15, 'medium', 8]);
    eq(odd.puzzles, { '1950s-music-1': { t: 'A', m: '', w: ['X'], x: 0 } });
  });

  await test('prompts: one decade at a time, at most 8 puzzles, the words asked with spares, decade pages and extras last', () => {
    const p = CX.plan.newProject();
    const l = CX.prompts.list(p);
    eq(l.length, 5 * 3 + 2);
    ok(l.every((x) => x.kind !== 'puzzles' || (x.slots.length <= 8 && x.slots.every((s) => s.decade.id === x.decade.id))));
    eq(l[l.length - 2].kind, 'eras'); eq(l[l.length - 1].kind, 'extras');
    const t = CX.prompts.text(p, l[0]);
    ok(/exactly 20 words/.test(t), 'spares');
    ok(/PUZZLE: 1950s – Music & Dance — 4 puzzles/.test(t), t.slice(0, 900));
    ok(!/trivia|question/i.test(t.replace(/questions that invite/g, '')), 'no trivia words');
    p.extras.eras = false; p.extras.memories = false;
    eq(CX.prompts.list(p).filter((x) => x.kind === 'eras').length, 0);
  });

  await test('replies: puzzles go to their theme; repeats, extras and lists with too few words are left out', () => {
    const p = CX.plan.newProject(), l = CX.prompts.list(p);
    let r = CX.puzzles.addReply(p, CX.reader.readPuzzles(S.CLEAN), l[0].slots);
    eq(r.added.map((s) => s.id), ['1950s-music-1', '1950s-movies-1']);
    r = CX.puzzles.addReply(p, CX.reader.readPuzzles(S.CLEAN), l[0].slots);
    eq(r.repeats, 2);
    const few = 'PUZZLE: 1950s – TV & Radio\nTITLE: Tiny\nWORDS: RADIO, TELEVISION, ANTENNA';
    r = CX.puzzles.addReply(p, CX.reader.readPuzzles(few), l[0].slots);
    eq(r.few.map((f) => f.n), [3]);
    // a theme not in this decade's prompt still finds its slot by name; a fifth music puzzle is extra
    const five = S.fakeReply(CX.plan.slots(p).filter((s) => s.decade.id === '1950s' && s.theme.id === 'music').concat(CX.plan.slots(p)[0]), 15, 9);
    r = CX.puzzles.addReply(p, CX.reader.readPuzzles(five), []);
    eq([r.added.length, r.extra], [3, 2]);
    // headings in other shapes
    eq(CX.puzzles.matchHead("'60s TV Shows", p).theme.id, 'tv');
    eq(CX.puzzles.matchHead('Fifties – Toys and Games 3', p).decade, '1950s');
    eq(CX.puzzles.matchHead('Totally unrelated', p).theme, null);
  });

  await test('replies: a full book has every prompt done and passes the checklist', () => {
    const p = fullProject();
    ok(CX.prompts.list(p).every((x) => x.done));
    const book = CX.layout.layoutBook(p, {});
    const bad = CX.checklist.run(p, book).filter((i) => !i.ok);
    eq(bad.map((i) => i.label + ': ' + i.detail), []);
  });

  // ---------- layout ----------
  await test('layout: every trim x text size inside the KDP margins, one page per puzzle, grids big enough', () => {
    CX.kdp.TRIMS.forEach((t) => Object.keys(CX.layout.PRINT).forEach((pr) => {
      const p = fullProject((p) => { SMALL(p); p.book.trim = t.id; p.book.print = pr; });
      const book = CX.layout.layoutBook(p, {});
      book.pages.forEach(checkPage);
      const pz = book.pages.filter((pg) => pg.kind === 'puzzle');
      eq(pz.length, 12, t.id + '/' + pr);
      pz.forEach((pg) => {
        ok(pg.meta.puzzle.cell >= 12, t.id + '/' + pr + ': cell ' + pg.meta.puzzle.cell.toFixed(1));
        const o = overlaps(pg);
        ok(!o.length, t.id + '/' + pr + ' page ' + pg.num + ' overlaps: ' + o.slice(0, 3).join(', '));
      });
    }));
  });

  await test('layout: every grid size x word count on the default page', () => {
    CX.plan.SIZES.forEach((size) => [12, 18, 24].forEach((words) => {
      const p = fullProject((p) => { SMALL(p); p.plan.size = size; p.plan.words = words; p.plan.themes = ['music']; p.plan.perTheme = 1; });
      const book = CX.layout.layoutBook(p, {});
      book.pages.forEach(checkPage);
      book.pages.filter((pg) => pg.kind === 'puzzle' || pg.kind === 'solutions').forEach((pg) => { const o = overlaps(pg); ok(!o.length, size + '/' + words + ': ' + o.slice(0, 2).join(', ')); });
    }));
  });

  await test('layout: the default book (100 puzzles, 8.5 x 11, 16 pt) fits KDP; draft and print have the same page count', () => {
    const p = fullProject();
    const book = CX.layout.layoutBook(p, {}), draft = CX.layout.layoutBook(p, { draft: true });
    eq(book.pages.length, draft.pages.length);
    ok(book.pages.length >= 120 && book.pages.length <= 170, 'pages ' + book.pages.length);
    eq(book.pages.filter((pg) => pg.kind === 'puzzle').length, 100);
    const sol = book.pages.filter((pg) => pg.kind === 'solutions');
    ok(sol.length <= 20, 'solutions pages ' + sol.length);
    // an empty project shows a page for every puzzle in the preview, so the estimate is right
    const empty = CX.plan.newProject();
    eq(CX.layout.layoutBook(empty, { draft: true }).pages.filter((pg) => pg.kind === 'puzzle').length, 100);
    eq(CX.layout.layoutBook(empty, {}).pages.filter((pg) => pg.kind === 'puzzle').length, 0);
  });

  await test('layout: each puzzle page shows its grid, its words and its memory; the solutions outline every word', () => {
    const p = fullProject(SMALL), book = CX.layout.layoutBook(p, {});
    const slots = CX.plan.slots(p);
    book.pages.filter((pg) => pg.kind === 'puzzle').forEach((pg, i) => {
      const g = CX.puzzles.grid(p, slots[i]), strs = pg.items.filter((it) => it.t === 'text').map((it) => it.str);
      eq(pg.meta.puzzle.no, i + 1);
      g.words.forEach((w) => ok(strs.indexOf(w) !== -1, 'word in list: ' + w));
      eq(strs.filter((s) => /^[A-Z]$/.test(s)).length, p.plan.size * p.plan.size);
      ok(strs.some((s) => /^Remember when/.test(s)), 'memory');
      eq(pg.items.filter((it) => it.t === 'rect' && it.mode === 'stroke' && Math.abs(it.w - it.h) < 0.01 && it.w > 100).length, 1, 'grid frame');
    });
    const caps = book.pages.filter((pg) => pg.kind === 'solutions').reduce((n, pg) => n + pg.items.filter((it) => it.t === 'poly' && it.mode === 'stroke').length, 0);
    eq(caps, slots.length * p.plan.words);
  });

  await test('layout: contents page numbers point at their parts, puzzles listed under their decade', () => {
    const p = fullProject(SMALL), book = CX.layout.layoutBook(p, {});
    book.sections.forEach((s) => eq(book.pages[s.page - 1].label, s.title, 'contents entry ' + s.title));
    ok(book.sections.some((s) => s.title === 'Solutions'));
  });

  // ---------- cover ----------
  function checkCover(cv, name) {
    const g = cv.guides, B = g.bleed;
    ok(!cv.overlapsBarcode, name + ': back text runs into the barcode box');
    cv.items.forEach((it) => {
      if (it.t === 'line') ok(it.w >= CX.kdp.MIN_LINE_PT, name + ': thin line');
      if (it.mode === 'stroke') ok(it.lw >= CX.kdp.MIN_LINE_PT, name + ': thin outline');
      ['x', 'y', 'w', 'h', 'cx', 'cy', 'rx', 'ry', 'x1', 'y1', 'x2', 'y2', 'size'].forEach((k) => { if (k in it) ok(isFinite(it[k]), name + ': ' + k + ' is not a number'); });
      if (it.pts) ok(it.pts.every(isFinite), name + ': shape point is not a number');
      if (it.t !== 'text') return;
      ok(it.size >= CX.kdp.MIN_FONT_PT, name + ': "' + it.str + '" under 7 pt');
      if (it.angle) { ok(it.x < g.spineX1, name + ': slanted text on the front'); return; }
      const w = textWidth(it), front = it.x >= g.spineX1;
      const x0 = front ? g.spineX1 + 0.125 * 72 : B + 0.125 * 72, x1 = front ? cv.W - B - 0.125 * 72 : g.spineX0 - 0.125 * 72;
      ok(it.x >= x0 - 0.5 && it.x + w <= x1 + 0.5, name + ': "' + it.str + '" outside the safe area');
      ok(it.y - it.size * 0.75 >= B + 0.125 * 72 - 0.5 && it.y <= cv.H - B - 0.125 * 72 + 0.5, name + ': "' + it.str + '" too close to top/bottom');
    });
  }
  function frontText(cv) { return cv.items.filter((it) => it.t === 'text' && it.x >= cv.guides.spineX1).map((it) => it.str).join(''); }

  await test('cover: 46 templates, no trivia words, the letter grid hides the big word', () => {
    const D = CX.cover.DESIGNS;
    eq(D.length, 46);
    eq(new Set(D.map((d) => d.id)).size, 46);
    const p = fullProject(SMALL), pages = CX.layout.layoutBook(p, {}).pages.length;
    D.forEach((d) => {
      p.cover.design = d.id;
      const cv = CX.cover.build(p, pages), all = cv.items.filter((it) => it.t === 'text').map((it) => it.str).join(' ');
      ok(!/TRIVIA|QUESTION|QUIZ/i.test(all), d.id + ': ' + all.slice(0, 200));
      ok(/NOSTALGIA/.test(frontText(cv)), d.id + ': the big word is on the front');
    });
    eq(CX.plan.newProject().cover.design, 'lettergrid');
  });

  await test('cover: every template x trim, sized by KDP and inside the safe areas', () => {
    CX.kdp.TRIMS.forEach((t) => {
      const p = fullProject((p) => { SMALL(p); p.book.trim = t.id; });
      const pages = CX.layout.layoutBook(p, {}).pages.length, dims = CX.kdp.cover(t.id, pages, 'white');
      CX.cover.DESIGNS.forEach((d) => {
        p.cover.design = d.id; p.cover.palette = '';
        const cv = CX.cover.build(p, pages);
        ok(Math.abs(cv.W - dims.width * 72) < 0.01 && Math.abs(cv.H - dims.height * 72) < 0.01, 'cover size');
        checkCover(cv, d.id + '/' + t.id);
      });
    });
  });

  await test('cover: palettes and odd words on every template', () => {
    const p = fullProject(SMALL), pages = CX.layout.layoutBook(p, {}).pages.length;
    CX.cover.DESIGNS.forEach((d, i) => CX.cover.PALETTES.forEach((pl, j) => {
      if ((i + j) % 5) return;
      p.cover.design = d.id; p.cover.palette = pl.id;
      checkCover(CX.cover.build(p, pages), d.id + '/' + pl.id);
    }));
    const cases = [
      (p) => { p.plan.decades = ['1980s']; },
      (p) => { p.book.hero = "'50s–'90s"; p.book.title = 'The Big Book of Nostalgia Word Search from the Fifties, Sixties, Seventies, Eighties and Nineties for Seniors'; },
      (p) => { p.book.title = 'Back in the Day'; p.book.author = ''; p.book.subtitle = ' '; },
      (p) => { p.book.trim = '5.5x8.5'; p.book.hero = 'REMEMBER WHEN'; },
      (p) => { p.book.hero = 'SUPERCALIFRAGILISTIC'; p.book.trim = '5.5x8.5'; }
    ];
    cases.forEach((mut, ci) => {
      const q = fullProject((q) => { SMALL(q); mut(q); });
      const n = CX.layout.layoutBook(q, {}).pages.length;
      CX.cover.DESIGNS.forEach((d) => { q.cover.design = d.id; q.cover.palette = ''; checkCover(CX.cover.build(q, n), 'case ' + ci + '/' + d.id); });
    });
  });

  await test('svg: the preview renders every page and the cover without bad numbers', () => {
    const p = fullProject(SMALL), book = CX.layout.layoutBook(p, { draft: true });
    book.pages.forEach((pg) => { const s = CX.svg.render(pg, { margins: true }); ok(s.indexOf('NaN') === -1 && s.indexOf('undefined') === -1, 'page ' + pg.num); });
    CX.cover.DESIGNS.forEach((d) => {
      p.cover.design = d.id;
      const s = CX.svg.renderCover(CX.cover.build(p, book.pages.length), {});
      ok(s.indexOf('NaN') === -1 && s.indexOf('undefined') === -1, d.id);
    });
  });

  // ---------- PDF ----------
  await test('pdf: interior and cover', async () => {
    const p = fullProject(), book = CX.layout.layoutBook(p, {});
    const bytes = await CX.pdf.build(book, { fileId: CX.util.hashHex('a') + CX.util.hashHex('b') });
    const cv = CX.cover.build(p, book.pages.length);
    const cbytes = await CX.pdf.buildCover(cv, { fileId: CX.util.hashHex('c') + CX.util.hashHex('d') });
    if (process.env.KEEP_PDF) { fs.writeFileSync(process.env.KEEP_PDF + '-interior.pdf', bytes); fs.writeFileSync(process.env.KEEP_PDF + '-cover.pdf', cbytes); }
    eq(Buffer.from(bytes.slice(0, 5)).toString(), '%PDF-');
    const s = Buffer.from(bytes).toString('latin1');
    ok(!/\/Producer \(jsPDF/.test(s), 'metadata blanked');
    eq((s.match(/\/Type \/Page\b/g) || []).length, book.pages.length);
    eq(Buffer.from(cbytes.slice(0, 5)).toString(), '%PDF-');
  });

  console.log('\n' + passed + ' passed, ' + failed + ' failed');
  process.exit(failed ? 1 : 0);
})();
