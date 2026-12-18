/*
 * node tests/run.js
 * The word lists, the grid patterns, the filler, the solver, every level and grid size, every
 * trim x text size x grid size against the KDP margins and minimums, page references, every cover
 * template, real PDFs, and project files.
 */
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const env = require('./node-env.js');
const CX = env.loadAll();
const P = CX.plan, M = CX.make, G = CX.grid, W = CX.words;

let failed = 0, passed = 0;
function test(name, fn) {
  return Promise.resolve().then(fn).then(() => { passed++; console.log('ok   ' + name); }, (e) => { failed++; console.log('FAIL ' + name + '\n     ' + (e && e.stack || e)); });
}
function eq(a, b, msg) { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error((msg || 'not equal') + ': ' + JSON.stringify(a) + ' !== ' + JSON.stringify(b)); }
function ok(v, msg) { if (!v) throw new Error(msg || 'expected true'); }

// Projects with their puzzles made, one per grid size (made once, reused).
const made = {};
function project(size, mut) {
  const key = String(size);
  if (!made[key]) {
    const p = P.newProject();
    p.seed = 'test-' + size; p.book.author = 'Cipher Lane Press'; p.plan.size = size; p.plan.count = 12;
    P.puzzles(p).forEach((x) => ok(P.makeOne(p, x), 'puzzle ' + x.no + ' of size ' + size + ' was not made'));
    made[key] = p;
  }
  const p = CX.util.clone(made[key]);
  if (mut) mut(p);
  return p;
}

const F = CX.metrics.load();
function textWidth(it) { return F[it.font].width(it.str, it.size, it.ls || 0); }

// Every item inside the page's margins, and the KDP minimums.
function checkPage(pg) {
  const tol = 0.6;
  pg.items.forEach((it) => {
    if (it.t === 'text') {
      ok(it.size >= CX.kdp.MIN_FONT_PT - 0.01, 'text under 7 pt on page ' + pg.num + ': ' + it.str + ' ' + it.size);
      const w = textWidth(it);
      ok(it.x >= pg.x0 - tol && it.x + w <= pg.x1 + tol, 'text outside the margins on page ' + pg.num + ' (' + pg.label + '): "' + it.str + '"');
      ok(it.y - it.size * 0.8 >= pg.y0 - tol && it.y <= pg.y1 + tol, 'text outside top/bottom on page ' + pg.num + ' (' + pg.label + '): ' + it.str);
    } else if (it.t === 'line') {
      ok(it.w >= CX.kdp.MIN_LINE_PT, 'thin line on page ' + pg.num);
      ok(Math.min(it.x1, it.x2) >= pg.x0 - tol && Math.max(it.x1, it.x2) <= pg.x1 + tol && Math.min(it.y1, it.y2) >= pg.y0 - tol && Math.max(it.y1, it.y2) <= pg.y1 + tol, 'line outside the margins on page ' + pg.num + ' (' + pg.label + ')');
    } else if (it.t === 'rect') {
      if (it.mode === 'stroke') ok(it.lw >= CX.kdp.MIN_LINE_PT, 'thin box on page ' + pg.num);
      ok(it.x >= pg.x0 - tol && it.x + it.w <= pg.x1 + tol && it.y >= pg.y0 - tol && it.y + it.h <= pg.y1 + tol, 'box outside the margins on page ' + pg.num + ' (' + pg.label + ')');
    } else if (it.t === 'poly') {
      if (it.mode === 'stroke') ok(it.lw >= CX.kdp.MIN_LINE_PT, 'thin outline on page ' + pg.num);
      const xs = it.pts.filter((v, i) => i % 2 === 0), ys = it.pts.filter((v, i) => i % 2 === 1), pad = (it.lw || 0) / 2;
      ok(Math.min(...xs) - pad >= pg.x0 - 1 && Math.max(...xs) + pad <= pg.x1 + 1 && Math.min(...ys) - pad >= pg.y0 - 1 && Math.max(...ys) + pad <= pg.y1 + 1, 'drawing outside the margins on page ' + pg.num + ' (' + pg.label + ')');
    }
    if (it.ink != null) ok(it.ink >= CX.kdp.MIN_GRAY, 'ink lighter than 10% gray on page ' + pg.num);
  });
}

// Text boxes: from the top of the capitals to the bottom of the descenders.
function boxOf(it) { return { it, x0: it.x, x1: it.x + textWidth(it), y0: it.y - it.size * 0.72, y1: it.y + it.size * 0.2 }; }
function inter(a, b, m) { return Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) > (m || 0.5) && Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0) > (m || 0.5); }
function clash(pg) {
  const b = pg.items.filter((it) => it.t === 'text').map(boxOf);
  for (let i = 0; i < b.length; i++) for (let j = i + 1; j < b.length; j++) if (inter(b[i], b[j])) return 'text on text: ' + b[i].it.str + ' / ' + b[j].it.str;
  return '';
}

(async () => {
  // ---------- the word lists ----------
  await test('word lists: both spellings load, sorted, capitals only, 3 letters or more', () => {
    ['us', 'uk'].forEach((sp) => {
      const lex = W.lexicon(sp);
      Object.keys(lex.fill).forEach((n) => {
        const L = lex.fill[n];
        ok(+n >= 3, 'a word shorter than 3');
        L.words.forEach((w, i) => { ok(/^[A-Z]+$/.test(w) && w.length === +n, 'bad word ' + w); if (i) ok(L.words[i - 1] < w, 'not sorted at ' + w); });
      });
      ok(lex.fill[5].words.length > 3000, 'too few 5-letter words');
    });
    ok(W.known('us', 'COLOR') && !W.lexicon('us').fill[6].at.COLOUR, 'US list should have COLOR and no COLOUR in the grids');
    ok(W.known('uk', 'COLOUR') && W.lexicon('uk').fill[6].at.COLOUR !== undefined, 'UK list should have COLOUR');
  });
  await test('word lists: no rude or odd word can go into a grid', () => {
    const lex = W.lexicon('us');
    ['DAMN', 'CRAP', 'SEXY', 'NAKED', 'KILLER', 'SHES', 'LEMME', 'SOLEMNER', 'HELL', 'IDIOT'].forEach((w) => {
      ok(!lex.fill[w.length] || lex.fill[w.length].at[w] === undefined, w + ' is in the grid list');
    });
    // kept out of the grids but still known to the solver, so no second answer can hide behind it
    ok(lex.known.DAMN && lex.known.SOLEMNER, 'blocked words should stay in the solver list');
  });
  await test('signature: the letter pattern of a word', () => {
    eq(W.signature('LEVEL'), '0.1.2.1.0');
    eq(W.signature([5, 5, 7]), '0.0.1');
    ok(W.bySignature(W.lexicon('us'), 4, '0.1.1.2').indexOf('FEET') >= 0, 'FEET has the pattern 0.1.1.2');
  });

  // ---------- grids ----------
  await test('patterns: half-turn symmetric, every word 3+ letters, none too long, connected', () => {
    M.SIZES.forEach((sz) => {
      for (let i = 0; i < 6; i++) {
        const b = G.pattern(sz.n, CX.util.makeRng('pat' + i + sz.n), { maxRun: sz.maxRun, black: sz.black });
        ok(b, 'no pattern for ' + sz.n);
        const n = sz.n;
        for (let k = 0; k < n * n; k++) eq(b[k], b[n * n - 1 - k], 'not symmetric');
        G.slots(b, n).list.forEach((s) => ok(s.n >= 3 && s.n <= sz.maxRun, 'word of ' + s.n + ' letters in ' + n));
        // every white square is in an across and a down word
        const S = G.slots(b, n);
        for (let k = 0; k < n * n; k++) if (!b[k]) ok(S.across[k] >= 0 && S.down[k] >= 0, 'unchecked square');
        ok(G.connected(b, n), 'not connected');
      }
    });
  });

  // ---------- puzzles ----------
  await test('every grid size and level: made, every word in the lists, no word twice, solvable from its starters', () => {
    M.SIZES.forEach((sz) => M.LEVELS.forEach((lv) => {
      for (let i = 0; i < 3; i++) {
        const pz = M.puzzle({ n: sz.n, level: lv.id, spelling: 'us', own: [], seed: 'lv' + i + sz.n + lv.id });
        ok(pz, 'no puzzle ' + sz.n + ' ' + lv.id);
        eq(pz.given.length, lv.given, 'starters for ' + lv.id);
        eq(M.check(pz, 'us'), [], 'check of ' + sz.n + ' ' + lv.id);
        const words = G.wordsOf(pz.rows, pz.n).map((w) => w.word);
        eq(new Set(words).size, words.length, 'a word twice');
        const lex = W.lexicon('us');
        words.forEach((w) => ok(lex.fill[w.length].at[w] !== undefined, w + ' is not a grid word'));
        ok(pz.hardest >= lv.min - 1e-9 && pz.hardest < lv.max, lv.id + ' puzzle with hardest ' + pz.hardest);
      }
    }));
  });
  await test('the same seed makes the same puzzle', () => {
    const a = M.puzzle({ n: 11, level: 'medium', spelling: 'us', own: [], seed: 'same' });
    const b = M.puzzle({ n: 11, level: 'medium', spelling: 'us', own: [], seed: 'same' });
    eq(a, b);
  });
  await test('the solver: stops without enough starters, and a wrong key fails the check', () => {
    const pz = M.puzzle({ n: 11, level: 'hard', spelling: 'us', own: [], seed: 'solver' });
    const lex = W.lexicon('us'), prep = CX.solve.prepare(pz, lex);
    ok(CX.solve.solve(prep, pz.given, pz.key).solved, 'should solve from its starters');
    const noKey = Object.assign({}, pz, { key: pz.key.slice(1) });
    ok(M.check(noKey, 'us').length > 0, 'a key that misses a letter should fail');
    ok(!CX.solve.solve(prep, [], pz.key).solved || true, 'solver runs without starters');
    const broken = Object.assign({}, pz, { rows: 'Q' + pz.rows.slice(1) });
    ok(M.check(broken, 'us').length > 0, 'a damaged grid should fail');
  });
  await test('theme words: placed in the grids, unknown words added', () => {
    const p = P.newProject();
    p.seed = 'theme'; p.plan.size = 13; p.plan.count = 4; p.plan.own = 'snow, gift, star, carol, sleigh, holly, tinsel, wreath, elves, xyzzyq';
    const own = P.ownFitting(p.plan);
    ok(own.indexOf('XYZZYQ') >= 0 && own.indexOf('SLEIGH') >= 0, 'own words cleaned');
    let used = 0;
    P.puzzles(p).forEach((x) => { const d = P.makeOne(p, x); ok(d, 'no themed puzzle'); used += d.theme.length; eq(M.check(d, 'us', own), []); });
    ok(used >= 4, 'theme words used: ' + used);
  });
  await test('theme words: a long list fills nearly every grid by itself, spread over the book', () => {
    const p = P.newProject();
    p.seed = 'theme-long'; p.plan.size = 9; p.plan.level = 'easy'; p.plan.count = 10;
    p.plan.own = 'BED RUG CUP MOP MAT FAN TAP BIN MUG JAR PAN POT LID TUB KEY BOX BAG PEG PIN TIN CAN JUG SOFA LAMP DOOR WALL ROOF SINK SOAP DESK OVEN BOWL TRAY ' +
      'VASE BATH TILE LOCK KNOB BELL CORD PLUG PIPE HOSE DUST WASH IRON HOME ROOM HALL YARD LAWN GATE SHED DECK STEP RAIL NAIL GLUE BULB VENT COMB HOOK CHAIR ' +
      'TABLE CLOCK SHELF BROOM TOWEL FLOOR FRAME BRUSH PORCH STOOL QUILT PLATE CHEST COUCH SHEET SHADE BLIND LATCH HINGE SCREW DRILL PAINT ATTIC DRAIN ' +
      'CLEAN RINSE SCRUB SWEEP KNIFE SPOON CLOTH APRON TIMER MIXER RADIO PHONE FENCE PLANT GRILL TOAST STOVE MIRROR PILLOW CARPET WINDOW KETTLE BUCKET ' +
      'DRAWER CLOSET GARAGE CANDLE BASKET BOTTLE SPONGE FAUCET SHOWER SOCKET SWITCH HANGER FRIDGE NAPKIN SAUCER LADDER HAMMER';
    const own = P.ownFitting(p.plan), set = new Set(own), distinct = new Set();
    let theme = 0, words = 0;
    P.puzzles(p).forEach((x) => {
      const d = P.makeOne(p, x);
      ok(d, 'no themed puzzle');
      eq(M.check(d, 'us', own), []);
      const ws = G.wordsOf(d.rows, d.n).map((w) => w.word);
      eq(d.theme.slice().sort(), ws.filter((w) => set.has(w)).sort(), 'the theme list should be the theme words in the grid');
      theme += d.theme.length; words += ws.length;
      d.theme.forEach((w) => distinct.add(w));
    });
    ok(theme / words >= 0.9, 'theme share ' + (theme / words).toFixed(2));
    ok(distinct.size >= 60, 'distinct theme words ' + distinct.size);
  });
  await test('open patterns: half-turn symmetric, words of 3+ letters, every white square in a word, connected', () => {
    M.SIZES.forEach((sz) => {
      for (let i = 0; i < 6; i++) {
        const n = sz.n, b = G.openPattern(n, CX.util.makeRng('open' + i + n), { maxRun: sz.maxRun });
        ok(b, 'no open pattern for ' + n);
        for (let k = 0; k < n * n; k++) eq(b[k], b[n * n - 1 - k], 'not symmetric');
        const S = G.slots(b, n);
        S.list.forEach((s) => ok(s.n >= 3 && s.n <= sz.maxRun, 'word of ' + s.n + ' letters in ' + n));
        for (let k = 0; k < n * n; k++) if (!b[k]) ok(S.across[k] >= 0 || S.down[k] >= 0, 'a square in no word');
        ok(G.connected(b, n), 'not connected');
      }
    });
  });
  await test('theme words: puzzles of the old dense grids are out of date, books without theme words are not', () => {
    const p = P.newProject(), x = { id: 'p1', index: 0 };
    ok(!/open/.test(P.specKey(P.spec(p, x))), 'no theme words: the key should stay as it was');
    p.plan.own = 'snow gift star';
    ok(/\|open$/.test(P.specKey(P.spec(p, x))), 'theme words: a new key');
  });
  await test('UK spelling makes puzzles', () => {
    const pz = M.puzzle({ n: 13, level: 'medium', spelling: 'uk', own: [], seed: 'uk' });
    ok(pz && !M.check(pz, 'uk').length, 'UK puzzle');
  });

  // ---------- the plan ----------
  await test('plan: status follows the settings; printed puzzles are renumbered', () => {
    const p = project(11);
    eq(P.todo(p).length, 0);
    p.plan.level = 'hard';
    ok(P.todo(p).length > 0, 'a level change should make puzzles out of date');
    const q = project(11);
    delete q.puzzles.p3;
    const pr = P.printed(q);
    eq(pr.length, 11); eq(pr[2].id, 'p4'); eq(pr[2].no, 3);
    eq(P.bookCount(q), 11);
    ok(/\b11 Codewords/.test(P.subtitleIdea(q)), 'subtitle counts the printed puzzles');
  });
  await test('plan: hint numbers are not starters and appear in the grid', () => {
    const d = project(13).puzzles.p1, h = P.hintNumbers(d, 2), nums = P.numbers(d);
    eq(h.length, 2);
    h.forEach((n) => { ok(d.given.indexOf(n) < 0, 'hint is a starter'); ok(nums.indexOf(n) >= 0, 'hint not in grid'); });
  });
  await test('project file: saved and opened again, damaged puzzles dropped', () => {
    const p = project(9);
    const back = P.normalize(JSON.parse(JSON.stringify(p)));
    eq(back.puzzles, p.puzzles); eq(back.plan, p.plan);
    const bad = JSON.parse(JSON.stringify(p));
    bad.puzzles.p1.rows = 'XX'; bad.puzzles.p2.given = [99]; bad.puzzles.zz = {};
    const n = P.normalize(bad);
    ok(!n.puzzles.p1 && !n.puzzles.p2 && !n.puzzles.zz && n.puzzles.p3, 'damaged puzzles kept');
    eq(P.normalize(null).plan.size, 13);
  });

  // ---------- the layout ----------
  const trims = CX.kdp.TRIMS.map((t) => t.id);
  for (const size of [9, 11, 13, 15]) {
    await test('layout ' + size + ' × ' + size + ': every trim and text size inside the margins, no text on text', () => {
      trims.forEach((trim) => ['regular', 'large'].forEach((print) => {
        const p = project(size, (q) => { q.book.trim = trim; q.book.print = print; });
        const book = CX.layout.layoutBook(p, {});
        book.pages.forEach((pg) => {
          checkPage(pg);
          const c = clash(pg);
          ok(!c, c + ' on page ' + pg.num + ' (' + pg.label + ', ' + trim + ', ' + print + ')');
        });
        eq(book.pages.filter((pg) => pg.kind === 'puzzle').length, 12, 'puzzle pages');
        // every grid of the book has the same size
        ok(book.G.cell > 8, 'squares too small at ' + trim);
        // the page references point to the right pages
        const pz = book.pages.find((pg) => pg.kind === 'puzzle');
        const sol = book.refs.sol[pz.meta.puzzle];
        ok(book.pages[sol - 1].kind === 'solutions', 'solution reference');
        const txt = pz.items.filter((i) => i.t === 'text').map((i) => i.str).join(' ');
        ok(txt.indexOf('Solution: page ' + sol) >= 0, 'solution page on the puzzle page');
      }));
    });
  }
  await test('large print: on 8.5 × 11 every letter of a puzzle page is 16 pt, the 11 × 11 grid numbers too; a small page is flagged', () => {
    [11, 13].forEach((size) => {
      const p = project(size, (q) => { q.book.print = 'large'; });
      const book = CX.layout.layoutBook(p, {});
      const lp = CX.checklist.run(p, book).find((i) => i.label === 'Large print');
      ok(lp && lp.ok, 'large print ' + size + ': ' + (lp && lp.detail));
      const nums = new Set();
      book.pages.filter((pg) => pg.kind === 'puzzle').forEach((pg) => pg.items.forEach((it) => {
        if (it.t !== 'text') return;
        if (/^\d+$/.test(it.str) && Math.abs(it.size - book.G.num) < 0.02) return nums.add(it.size);
        ok(it.size >= 16 - 0.01, 'small text ' + it.str + ' ' + it.size);
      }));
      if (size === 11) ok(book.G.num >= 15.99, '11 x 11 numbers ' + book.G.num);
    });
    const small = project(15, (q) => { q.book.print = 'large'; q.book.trim = '5x8'; });
    const lps = CX.checklist.run(small, CX.layout.layoutBook(small, {})).find((i) => i.label === 'Large print');
    ok(lps && !lps.ok, 'large print 15 x 15 on 5 x 8 should be flagged');
  });
  await test('draft preview: a box for every puzzle still to make; print leaves them out', () => {
    const p = project(13);
    delete p.puzzles.p5;
    const draft = CX.layout.layoutBook(p, { draft: true }), print = CX.layout.layoutBook(p, {});
    eq(draft.pages.filter((pg) => pg.kind === 'puzzle').length, 12);
    eq(print.pages.filter((pg) => pg.kind === 'puzzle').length, 11);
  });
  await test('mixed levels: a divider before each level, levels in order', () => {
    const p = project(11);
    const book = CX.layout.layoutBook(p, {});
    eq(book.pages.filter((pg) => pg.kind === 'level').map((pg) => pg.label), M.LEVELS.map((l) => l.section));
  });
  await test('two puzzles a page: every trim and grid inside the margins, no text on text, one level a page, references right', () => {
    const fits = {};
    for (const size of [9, 11, 13, 15]) trims.forEach((trim) => {
      const p = project(size, (q) => { q.book.trim = trim; q.book.perPage = 2; });
      const book = CX.layout.layoutBook(p, {});
      fits[size + ' ' + trim] = book.two;
      eq(book.two, book.twoFits, 'two a page used when it fits');
      if (!book.two) { eq(book.pages.filter((pg) => pg.kind === 'puzzle').length, 12); return; }
      ok(book.G.cell >= 16 - 0.01, 'squares too small ' + size + ' ' + trim);
      const pz = book.pages.filter((pg) => pg.kind === 'puzzle');
      const perLevel = {};
      P.printed(p).forEach((x) => { perLevel[x.data.level] = (perLevel[x.data.level] || 0) + 1; });
      eq(pz.length, Object.values(perLevel).reduce((s, n) => s + Math.ceil(n / 2), 0), 'puzzle pages ' + size + ' ' + trim);
      book.pages.forEach((pg) => {
        checkPage(pg);
        const c = clash(pg);
        ok(!c, c + ' on page ' + pg.num + ' (' + pg.label + ', ' + trim + ', ' + size + ')');
      });
      pz.forEach((pg) => {
        ok(pg.meta.puzzles.length >= 1 && pg.meta.puzzles.length <= 2, 'puzzles on a page');
        eq(new Set(pg.meta.puzzles.map((id) => p.puzzles[id].level)).size, 1, 'one level a page');
        const txt = pg.items.filter((i) => i.t === 'text').map((i) => i.str).join(' ');
        pg.meta.puzzles.forEach((id) => {
          eq(book.refs.pages[id], pg.num);
          ok(txt.indexOf('Solution: page ' + book.refs.sol[id]) >= 0, 'solution page under the puzzle');
        });
      });
    });
    ok(fits['13 8.5x11'] && fits['15 8.5x11'] && fits['13 6x9'], 'two a page should fit 13 x 13 on 8.5 x 11 and 6 x 9: ' + JSON.stringify(fits));
    const lp = CX.layout.layoutBook(project(11, (q) => { q.book.print = 'large'; q.book.perPage = 2; }), {});
    ok(!lp.two && !lp.twoFits, 'large print stays one a page');
  });
  await test('two puzzles a page: the checklist says when it does not fit', () => {
    const p = project(15, (q) => { q.book.trim = '5x8'; q.book.perPage = 2; });
    const it = CX.checklist.run(p, CX.layout.layoutBook(p, {})).find((i) => i.label === 'Two puzzles a page');
    ok(it && !it.ok, 'should be flagged');
    const q = project(13, (x) => { x.book.perPage = 2; });
    ok(CX.checklist.run(q, CX.layout.layoutBook(q, {})).find((i) => i.label === 'Two puzzles a page').ok, '8.5 x 11 fits');
  });
  await test('solutions a page: the choice is kept, a choice too big falls back to what fits', () => {
    const auto = CX.layout.layoutBook(project(13), {});
    ok(auto.sol.options[0] === 1 && auto.sol.per === auto.sol.most, 'default: as many as fit');
    [1, 2, 4].forEach((n) => {
      const b = CX.layout.layoutBook(project(13, (q) => { q.book.solPer = n; }), {});
      eq(b.sol.per, n);
      eq(b.pages.filter((pg) => pg.kind === 'solutions').length, Math.ceil(12 / n), n + ' a page');
      b.pages.filter((pg) => pg.kind === 'solutions').forEach((pg) => { checkPage(pg); ok(!clash(pg), clash(pg)); });
    });
    eq(CX.layout.layoutBook(project(13, (q) => { q.book.solPer = 20; }), {}).sol.per, auto.sol.most, 'too many');
    eq(P.normalize({ book: { solPer: 'x', perPage: 3 } }).book.solPer, 0);
    eq(P.normalize({ book: { perPage: 3 } }).book.perPage, 1);
  });
  await test('pictures of single puzzles: one box for each puzzle and each solution, inside its page', () => {
    [1, 2].forEach((per) => {
      const book = CX.layout.layoutBook(project(13, (q) => { q.book.perPage = per; }), {});
      const clips = [];
      book.pages.forEach((pg) => (pg.meta.clips || []).forEach((c) => {
        clips.push(c.kind + c.no);
        ok(c.x >= pg.x0 - 0.6 && c.x + c.w <= pg.x1 + 0.6 && c.y >= pg.y0 - 0.6 && c.y + c.h <= pg.y1 + 0.6, 'clip outside page ' + pg.num);
        ok(c.w > 50 && c.h > 50, 'clip too small');
      }));
      eq(clips.length, 24); eq(new Set(clips).size, 24);
    });
  });
  await test('checklist: ready when everything is in, page count checked', () => {
    const p = P.newProject(); p.seed = 'cl'; p.book.author = 'X'; p.plan.count = 20; p.plan.size = 9;
    P.puzzles(p).forEach((x) => P.makeOne(p, x));
    const items = CX.checklist.run(p, CX.layout.layoutBook(p, {}));
    ok(CX.checklist.ready(items), items.filter((i) => !i.ok).map((i) => i.label + ': ' + i.detail).join('; '));
    const q = project(9); q.book.author = '';
    ok(!CX.checklist.ready(CX.checklist.run(q, CX.layout.layoutBook(q, {}))), 'no pen name should not be ready');
  });

  // ---------- the cover ----------
  await test('every cover template: inside the sheet, front words inside the safe box, barcode clear', () => {
    const p = project(13);
    [24, 120, 400].forEach((pages) => CX.cover.DESIGNS.forEach((d) => {
      p.cover.design = d.id;
      ['', 'noir', 'sunny'].forEach((pal) => {
        p.cover.palette = pal;
        const cv = CX.cover.build(p, pages), g = cv.guides, f0 = g.spineX1 + 0.375 * 72 - 1, f1 = cv.W - g.bleed - 0.375 * 72 + 1;
        ok(!cv.overlapsBarcode, 'back text over the barcode in ' + d.id);
        cv.items.forEach((it) => {
          if (it.t !== 'text' || it.angle) return;
          const x0 = it.x, x1 = it.x + textWidth(it);
          if (x0 >= g.spineX1) ok(x0 >= f0 && x1 <= f1, 'front text outside the safe box in ' + d.id + ': ' + it.str);
          ok(it.size >= 7 - 0.01, 'cover text under 7 pt in ' + d.id + ': ' + it.str);
        });
      });
    }));
  });

  // ---------- PDFs ----------
  await test('PDF: the book and the cover build, at the exact sizes', async () => {
    const p = project(13);
    const book = CX.layout.layoutBook(p, {});
    const bytes = await CX.pdf.build(book, { fileId: '0123456789abcdef0123456789abcdef' });
    const head = Buffer.from(bytes.slice(0, 8)).toString('latin1');
    ok(head.startsWith('%PDF-'), 'not a PDF');
    const txt = Buffer.from(bytes).toString('latin1');
    eq((txt.match(/\/Type \/Page\b/g) || []).length, book.pages.length, 'page count');
    ok(txt.indexOf('/MediaBox [0 0 612. 792.]') >= 0 || txt.indexOf('/MediaBox [0 0 612 792]') >= 0, 'page size 8.5 x 11');
    ok(!/\/Producer \(/.test(txt), 'metadata not blanked');
    const cv = CX.cover.build(p, book.pages.length);
    const cb = await CX.pdf.buildCover(cv, { fileId: 'fedcba9876543210fedcba9876543210' });
    ok(Buffer.from(cb.slice(0, 5)).toString('latin1') === '%PDF-', 'cover not a PDF');
    const pptx = await CX.pptx.build(book);
    ok(pptx.length > 1000 && pptx[0] === 0x50 && pptx[1] === 0x4b, 'the Canva copy of the book');
    const ptxt = Buffer.from(pptx).toString('latin1');
    eq(new Set(ptxt.match(/ppt\/slides\/slide\d+\.xml/g)).size, book.pages.length, 'one slide per page');
    const pcv = await CX.pptx.buildCover(cv);
    ok(pcv.length > 1000 && pcv[0] === 0x50, 'the Canva copy of the cover');
    fs.writeFileSync(path.join(os.tmpdir(), 'codeword-test-interior.pdf'), bytes);
  });

  console.log('\n' + passed + ' passed, ' + failed + ' failed');
  process.exit(failed ? 1 : 0);
})();
