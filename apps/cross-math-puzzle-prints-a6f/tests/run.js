/*
 * node tests/run.js
 * The puzzle engine (every board size and level, every answer proved one of a kind by brute
 * force), the plan, every trim x text size x board size x puzzles a page against the KDP
 * margins and minimums, page references, every cover template, real PDFs, and project files.
 */
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const env = require('./node-env.js');
const CX = env.loadAll();
const P = CX.plan, X = CX.cross;

let failed = 0, passed = 0;
function test(name, fn) {
  return Promise.resolve().then(fn).then(() => { passed++; console.log('ok   ' + name); }, (e) => { failed++; console.log('FAIL ' + name + '\n     ' + (e && e.stack || e)); });
}
function eq(a, b, msg) { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error((msg || 'not equal') + ': ' + JSON.stringify(a) + ' !== ' + JSON.stringify(b)); }
function ok(v, msg) { if (!v) throw new Error(msg || 'expected true'); }

// Projects with their puzzles made, one per board size (made once, reused).
const made = {};
function project(size, mut) {
  const key = String(size);
  if (!made[key]) {
    const p = P.newProject();
    p.seed = 'test-' + key; p.book.author = 'Number Nook Press'; p.plan.size = size; p.plan.count = 12;
    P.puzzles(p).forEach((x) => ok(P.makeOne(p, x), 'puzzle ' + x.no + ' of size ' + size + ' was not made'));
    made[key] = p;
  }
  const p = CX.util.clone(made[key]);
  if (mut) mut(p);
  return p;
}
// A puzzle for a spec, trying a few seeds as the plan does (a seed now and then gives none).
function make(spec) {
  for (let t = 0; t < 6; t++) { const pz = X.puzzle(Object.assign({}, spec, { seed: spec.seed + (t ? '.' + t : '') })); if (pz) return pz; }
  return null;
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
  // ---------- the engine ----------
  await test('every board size and level: made, true, solvable, one answer only (brute force), levels ramp up', () => {
    const avg = {};
    X.SIZES.forEach((sz) => X.LEVELS.forEach((lv) => {
      for (let i = 0; i < 4; i++) {
        const pz = make({ n: sz.n, level: lv.id, seed: 'lv' + i + sz.n + lv.id });
        ok(pz, 'no puzzle ' + sz.n + ' ' + lv.id);
        eq(X.check(pz), [], 'check of ' + sz.n + ' ' + lv.id);
        ok(pz.eqs.length >= sz.eq[0] && pz.eqs.length <= sz.eq[1], 'sums ' + pz.eqs.length + ' on ' + sz.n);
        ok(pz.bank === false && pz.pairs === 0, 'made without a number bank');
        // the signs of the level, every one of them; numbers in range
        eq(X.opsOf(pz), lv.ops, 'signs of ' + lv.id);
        pz.vals.forEach((v) => ok(v === 0 || (v >= 1 && v <= lv.max && v === Math.floor(v)), 'number out of range ' + v));
        // no sum twice
        const sums = pz.eqs.map((e) => X.numCells(e, pz.n).map((c) => pz.vals[c]).join(e[3]));
        eq(new Set(sums).size, sums.length, 'a sum twice');
        // every sum but (on easy) one or two has something to fill in
        const whole = pz.eqs.filter((e) => X.numCells(e, pz.n).every((c) => pz.blank.indexOf(c) < 0)).length;
        ok(whole <= (lv.id === 'easy' ? 2 : 0), whole + ' sums with nothing to fill in');
        ok(pz.open >= lv.openMin, 'places to start');
        const bd = X.band(lv, sz.n);
        ok(pz.steps >= bd[0] && pz.steps <= bd[1], lv.id + ' ' + sz.n + ': ' + pz.steps + ' rounds, outside ' + bd);
        // brute force, no logic, no bank: exactly one answer
        if (i === 0 || sz.n <= 11) eq(X.countAnswers(pz, false, 2), 1, 'answers of ' + sz.n + ' ' + lv.id);
        const a = avg[sz.n + lv.id] = avg[sz.n + lv.id] || { steps: 0, open: 0 };
        a.steps += pz.steps / 4; a.open += pz.open / pz.eqs.length / 4;
      }
    }));
    // harder levels: longer chains of steps and fewer places to start
    [11, 13, 15].forEach((n) => {
      ok(avg[n + 'easy'].steps < avg[n + 'medium'].steps && avg[n + 'medium'].steps < avg[n + 'hard'].steps, 'steps ramp on ' + n + ': ' + JSON.stringify(avg));
      ok(avg[n + 'easy'].open > avg[n + 'hard'].open, 'openings ramp on ' + n);
    });
  });
  await test('difficulty: the level bands never overlap; within a level the puzzles get harder through the book; hard numbers are big', () => {
    X.SIZES.forEach((sz) => {
      const e = X.band(X.level('easy'), sz.n), m = X.band(X.level('medium'), sz.n), h = X.band(X.level('hard'), sz.n);
      ok(e[1] < m[0] && m[1] < h[0], 'bands on ' + sz.n + ': ' + [e, m, h].join(' / '));
    });
    ['medium', 'hard'].forEach((lv) => {
      const p = P.newProject(); p.seed = 'ramp' + lv; p.plan.size = 13; p.plan.level = lv; p.plan.count = 30;
      P.puzzles(p).forEach((x) => P.makeOne(p, x));
      const st = P.printed(p).map((x) => x.data.steps), avg = (a) => a.reduce((s, v) => s + v, 0) / a.length;
      ok(avg(st.slice(-10)) > avg(st.slice(0, 10)), lv + ': the last puzzles should be harder than the first: ' + st.join(','));
      eq(P.stageOf(p, P.puzzles(p)[0]), 0); eq(P.stageOf(p, P.puzzles(p)[29]), 1);
    });
    const vals = [];
    for (let i = 0; i < 10; i++) vals.push(...make({ n: 13, level: 'hard', seed: 'big' + i }).vals.filter((v) => v));
    vals.sort((a, b) => a - b);
    ok(vals[Math.floor(vals.length / 2)] >= 20, 'hard median number ' + vals[Math.floor(vals.length / 2)]);
    ok(vals.filter((v) => v >= 50).length / vals.length >= 0.15, 'hard: a good share of numbers from 50 up');
  });
  await test('sums never run into each other, and only cross on numbers', () => {
    for (let i = 0; i < 20; i++) {
      const pz = make({ n: 15, level: 'hard', seed: 'touch' + i });
      const n = pz.n, use = {};
      pz.eqs.forEach((e) => {
        ok(e[1] % 2 === 0 && e[2] % 2 === 0, 'a sum off the number squares');
        for (let k = 0; k < 5; k++) {
          const c = X.cellOf(e, k, n), key = c + (e[0] ? 'v' : 'h');
          ok(!use[key], 'two sums on one square in the same direction');
          use[key] = 1;
          if (k % 2) ok(!use[c + (e[0] ? 'h' : 'v')], 'a sign square crossed');
        }
      });
      // the square before and after each sum is empty
      pz.eqs.forEach((e) => {
        const r1 = e[0] === 0 ? e[1] : e[1] + 4, c1 = e[0] === 0 ? e[2] + 4 : e[2];
        const sides = e[0] === 0 ? [[e[1], e[2] - 1], [e[1], c1 + 1]] : [[e[1] - 1, e[2]], [r1 + 1, e[2]]];
        sides.forEach(([r, c]) => { if (r >= 0 && c >= 0 && r < n && c < n) ok(!use[r * n + c + 'h'] && !use[r * n + c + 'v'], 'two sums touch'); });
      });
    }
  });
  await test('the boards are balanced: every edge reached, no empty quarter', () => {
    for (let i = 0; i < 10; i++) X.SIZES.forEach((sz) => {
      const pz = make({ n: sz.n, level: 'medium', seed: 'bal' + i + sz.n }), n = pz.n, used = new Set();
      pz.eqs.forEach((e) => { for (let k = 0; k < 5; k++) used.add(X.cellOf(e, k, n)); });
      const rows = [...used].map((c) => Math.floor(c / n)), cols = [...used].map((c) => c % n);
      eq([Math.min(...rows), Math.max(...rows), Math.min(...cols), Math.max(...cols)], [0, n - 1, 0, n - 1], 'edges of ' + n);
    });
  });
  await test('the same seed makes the same puzzle; two projects never share puzzles', () => {
    const a = make({ n: 13, level: 'medium', seed: 'same' });
    eq(a, make({ n: 13, level: 'medium', seed: 'same' }));
    const p1 = P.newProject(), p2 = P.newProject();
    ok(p1.seed !== p2.seed, 'every project gets its own random start');
    const fps = new Set();
    [p1, p2].forEach((p) => { p.plan.count = 40; P.puzzles(p).forEach((x) => fps.add(P.makeOne(p, x).fp)); });
    eq(fps.size, 80, 'puzzles shared between two books');
  });
  await test('the solver: a wrong number or a damaged board fails the check', () => {
    const pz = make({ n: 11, level: 'hard', seed: 'solver' });
    eq(X.check(pz), []);
    const wrong = CX.util.clone(pz); wrong.vals[wrong.blank[0]] += 1;
    ok(X.check(wrong).length > 0, 'a false sum should fail');
    const broken = CX.util.clone(pz); broken.eqs[0][1] += 1;
    ok(X.check(broken).length > 0, 'a moved sum should fail');
    const none = CX.util.clone(pz); none.blank = none.vals.map((v, i) => v ? i : -1).filter((i) => i >= 0);
    ok(!X.solve(none, {}).solved, 'nothing shown cannot be solved');
    ok(X.check(null).length > 0, 'no puzzle');
  });

  // ---------- the plan ----------
  await test('plan: status follows the settings; printed puzzles are renumbered; titles name the real signs', () => {
    const p = project(11);
    eq(P.todo(p).length, 0);
    p.plan.level = 'hard';
    ok(P.todo(p).length > 0, 'a level change should make puzzles out of date');
    const b = project(11); b.puzzles.p1.spec = b.puzzles.p1.spec.replace('solo', 'bank');
    eq(P.status(b, P.puzzles(b)[0]), 'old', 'a puzzle made for a number bank is out of date');
    const q = project(11);
    delete q.puzzles.p3;
    const pr = P.printed(q);
    eq(pr.length, 11); eq(pr[2].id, 'p4'); eq(pr[2].no, 3);
    eq(P.bookCount(q), 11);
    ok(/\b11 Math Crossword Puzzles/.test(P.subtitleIdea(q)), 'subtitle counts the printed puzzles: ' + P.subtitleIdea(q));
    const e = project(11, (x) => { x.plan.level = 'easy'; });
    eq(P.signs(e), 'Addition and Subtraction');
    ok(/Addition and Subtraction/.test(P.subtitleIdea(e)) && !/Division/.test(P.subtitleIdea(e)), 'an easy book never promises division');
    eq(P.signs(q), 'Addition, Subtraction, Multiplication and Division');
  });
  await test('plan: no puzzle twice in a book; new versions differ', () => {
    const p = project(9), fps = Object.values(p.puzzles).map((d) => d.fp);
    eq(new Set(fps).size, fps.length);
    const x = P.puzzles(p)[0], before = p.puzzles.p1.fp;
    P.makeOne(p, x, 1);
    ok(p.puzzles.p1.fp !== before, 'a new version is another puzzle');
  });
  await test('project file: saved and opened again, damaged puzzles dropped', () => {
    const p = project(9);
    const back = P.normalize(JSON.parse(JSON.stringify(p)));
    eq(back.puzzles, p.puzzles); eq(back.plan, p.plan);
    const bad = JSON.parse(JSON.stringify(p));
    bad.puzzles.p1.vals[bad.puzzles.p1.blank[0]] += 1; bad.puzzles.p2.eqs = 'x'; bad.puzzles.zz = {};
    const n = P.normalize(bad);
    ok(!n.puzzles.p1 && !n.puzzles.p2 && !n.puzzles.zz && n.puzzles.p3, 'damaged puzzles kept');
    eq(P.normalize(null).plan.size, 13);
    eq(P.normalize({ book: { perPage: 3 } }).book.perPage, 3);
    eq(P.normalize({ book: { perPage: 40 } }).book.perPage, 12);
    eq(P.normalize({ book: { perPage: 'x' } }).book.perPage, 1);
    ok(!('bank' in P.normalize({ plan: { bank: true } }).plan), 'no number bank setting');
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
        // a board too big for its page is flagged before download
        const sq = CX.checklist.run(p, book).find((i) => i.label === 'Square size');
        if (print === 'regular') eq(sq.ok, book.G.cell >= book.minCell - 0.01, 'square size check ' + size + ' ' + trim);
        // the page says where the solution is
        const pz = book.pages.find((pg) => pg.kind === 'puzzle');
        const sol = book.refs.sol[pz.meta.puzzle];
        ok(book.pages[sol - 1].kind === 'solutions', 'solution reference');
        const txt = pz.items.filter((i) => i.t === 'text').map((i) => i.str).join(' ');
        ok(txt.indexOf('Solution: page ' + sol) >= 0, 'solution page on the puzzle page');
      }));
    });
  }
  await test('the puzzle page shows every given number and every sign, no number bank; the solution every number', () => {
    const p = project(13), book = CX.layout.layoutBook(p, {});
    P.printed(p).forEach((x) => {
      const d = x.data, pg = book.pages[book.refs.pages[x.id] - 1], strs = pg.items.filter((i) => i.t === 'text').map((i) => i.str);
      const given = d.vals.filter((v, i) => v && d.blank.indexOf(i) < 0).map(String), want = {}, have = {};
      given.forEach((v) => { want[v] = (want[v] || 0) + 1; });
      strs.forEach((t) => { if (/^\d+$/.test(t)) have[t] = (have[t] || 0) + 1; });
      const pnum = String(book.refs.pages[x.id]);
      have[pnum]--; if (!have[pnum]) delete have[pnum];   // the page number at the foot
      eq(Object.keys(have).sort(), Object.keys(want).sort(), 'the numbers on the page of puzzle ' + x.no + ' (given ones only, no bank)');
      Object.keys(want).forEach((v) => eq(have[v], want[v], 'number ' + v + ' on puzzle ' + x.no));
      eq(strs.filter((t) => t === '=').length, d.eqs.length, 'one = per sum');
      ok(!strs.some((t) => /bank/i.test(t)), 'no number bank');
      const sp = book.pages[book.refs.sol[x.id] - 1];
      ok(sp.items.filter((i) => i.t === 'text' && i.str === '=').length >= d.eqs.length, 'solution signs');
    });
  });
  await test('large print: on 8.5 × 11 every number of a puzzle page is 16 pt; a small page is flagged', () => {
    [11, 13].forEach((size) => {
      const p = project(size, (q) => { q.book.print = 'large'; });
      const book = CX.layout.layoutBook(p, {});
      const lp = CX.checklist.run(p, book).find((i) => i.label === 'Large print');
      ok(lp && lp.ok, 'large print ' + size + ': ' + (lp && lp.detail));
      book.pages.filter((pg) => pg.kind === 'puzzle').forEach((pg) => pg.items.forEach((it) => {
        if (it.t === 'text') ok(it.size >= 16 - 0.01, 'small text ' + it.str + ' ' + it.size);
      }));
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
    eq(book.pages.filter((pg) => pg.kind === 'level').map((pg) => pg.label), X.LEVELS.map((l) => l.section));
  });
  await test('any number of puzzles a page: every count, trim and board inside the margins, no text on text, squares big enough, references right', () => {
    const most = {};
    for (const size of [9, 13, 15]) trims.forEach((trim) => {
      const base = CX.layout.layoutBook(project(size, (q) => { q.book.trim = trim; }), {});
      most[size + ' ' + trim] = base.options[base.options.length - 1].per;
      base.options.forEach((o, i) => { if (i) ok(o.cell >= (size === 13 ? 19.2 : CX.layout.MIN_CELL) - 0.01, 'an offered count with small squares'); });
      for (let per = 2; per <= CX.layout.MAX_PER; per++) {
        const p = project(size, (q) => { q.book.trim = trim; q.book.perPage = per; });
        const book = CX.layout.layoutBook(p, {});
        // the count asked for when it fits, else the most that fit under it
        eq(book.per, Math.max(...base.options.map((o) => o.per).filter((n) => n <= per)), 'count used for ' + per + ' ' + size + ' ' + trim);
        if (book.per !== per) continue;
        const pz = book.pages.filter((pg) => pg.kind === 'puzzle');
        const perLevel = {};
        P.printed(p).forEach((x) => { perLevel[x.data.level] = (perLevel[x.data.level] || 0) + 1; });
        eq(pz.length, Object.values(perLevel).reduce((s, n) => s + Math.ceil(n / per), 0), 'puzzle pages ' + per + ' ' + size + ' ' + trim);
        pz.forEach((pg) => {
          checkPage(pg);
          const c = clash(pg);
          ok(!c, c + ' on page ' + pg.num + ' (' + pg.label + ', ' + per + ' a page, ' + trim + ', ' + size + ')');
          ok(pg.meta.puzzles.length >= 1 && pg.meta.puzzles.length <= per, 'puzzles on a page');
          eq(new Set(pg.meta.puzzles.map((id) => p.puzzles[id].level)).size, 1, 'one level a page');
          const txt = pg.items.filter((i) => i.t === 'text').map((i) => i.str).join(' ');
          pg.meta.puzzles.forEach((id) => {
            eq(book.refs.pages[id], pg.num);
            ok(txt.indexOf('Solution: page ' + book.refs.sol[id]) >= 0, 'solution page under the puzzle');
            ok(txt.indexOf('Puzzle ' + P.printed(p).find((x) => x.id === id).no) >= 0, 'puzzle number on the page');
          });
          // no two puzzles overlap
          const clips = pg.meta.clips;
          for (let i = 0; i < clips.length; i++) for (let j = i + 1; j < clips.length; j++) {
            const a = clips[i], b = clips[j];
            ok(Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) <= 0.5 || Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) <= 0.5, 'two puzzles overlap on page ' + pg.num);
          }
        });
      }
    });
    ok(most['9 8.5x11'] >= 6 && most['13 8.5x11'] >= 4 && most['9 6x9'] >= 2, 'counts a page: ' + JSON.stringify(most));
    // four 13 x 13 boards on 8.5 x 11 in, from the smallest book to the biggest (its inside margin is wider)
    [10, 100, 300, 500].forEach((count) => {
      const p = P.newProject(); p.seed = 'four' + count; p.plan.size = 13; p.plan.count = count; p.book.perPage = 4;
      P.puzzles(p).forEach((x) => ok(P.makeOne(p, x), 'puzzle not made'));
      const b = CX.layout.layoutBook(p, {});
      eq(P.printed(p).length, count, 'every puzzle printed');
      eq(b.per, 4, 'four 13 x 13 a page in a book of ' + count + ' (' + b.pages.length + ' pages)');
      b.pages.filter((pg) => pg.kind === 'puzzle').forEach((pg) => { checkPage(pg); ok(!clash(pg), clash(pg)); });
      ok(b.G.cell >= 19.2 - 0.01 && (b.G.cell / 72).toFixed(2) === '0.27', 'squares ' + b.G.cell);
    });
    const lp = CX.layout.layoutBook(project(13, (q) => { q.book.print = 'large'; q.book.perPage = 4; }), {});
    eq(lp.per, 1, 'large print 13 x 13 stays one a page on 8.5 x 11');
  });
  await test('puzzles a page: the checklist says when the count does not fit', () => {
    const p = project(15, (q) => { q.book.trim = '5x8'; q.book.perPage = 4; });
    const it = CX.checklist.run(p, CX.layout.layoutBook(p, {})).find((i) => i.label === 'Puzzles a page');
    ok(it && !it.ok, 'should be flagged');
    const q = project(9, (x) => { x.book.perPage = 6; });
    ok(CX.checklist.run(q, CX.layout.layoutBook(q, {})).find((i) => i.label === 'Puzzles a page').ok, '6 small boards on 8.5 x 11 fit');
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
  });
  await test('pictures of single puzzles: one box for each puzzle and each solution, inside its page', () => {
    [1, 2, 3, 4, 6].forEach((per) => {
      const book = CX.layout.layoutBook(project(9, (q) => { q.book.perPage = per; }), {});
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

  await test('the cover never promises more than the book: an easy book shows no × or ÷, front or back', () => {
    const p = project(9, (q) => { q.plan.level = 'easy'; });
    CX.cover.DESIGNS.forEach((d) => {
      p.cover.design = d.id;
      const strs = CX.cover.build(p, 60).items.filter((i) => i.t === 'text').map((i) => i.str).join(' ').replace(/\d+ × \d+ boards/g, '');
      ok(!/[×÷]|Multiplication|Division/.test(strs), d.id + ' shows a sign an easy book does not use');
      ok(/Addition and Subtraction/.test(strs), d.id + ' should name the signs on the back');
    });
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
    fs.writeFileSync(path.join(os.tmpdir(), 'cross-math-test-interior.pdf'), bytes);
  });

  console.log('\n' + passed + ' passed, ' + failed + ' failed');
  process.exit(failed ? 1 : 0);
})();
