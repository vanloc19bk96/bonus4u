/*
 * node tests/run.js [engine|layout|perpage|book]
 * Without a name the four parts run side by side, each in its own process.
 * engine:  every grid size, level and start: made, well formed, one answer only (by brute force)
 * layout:  every trim x text size x grid size against the KDP margins and minimums
 * perpage: puzzles a page and solutions a page
 * book:    the plan, project files, the checklist, every cover template, real PDFs
 */
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn, spawnSync } = require('child_process');
const PARTS = ['engine', 'layout', 'perpage', 'book'];
const part = process.argv[2];

if (!part) {
  const t0 = Date.now();
  Promise.all(PARTS.map((name) => new Promise((done) => {
    const c = spawn(process.execPath, [__filename, name]);
    let out = '';
    c.stdout.on('data', (d) => { out += d; });
    c.stderr.on('data', (d) => { out += d; });
    c.on('close', (code) => { console.log('== ' + name + '\n' + out.trim() + '\n'); done(code); });
  }))).then((codes) => {
    console.log(codes.every((c) => c === 0) ? 'ALL PARTS PASSED in ' + Math.round((Date.now() - t0) / 1000) + ' s' : 'SOME PARTS FAILED');
    process.exit(codes.every((c) => c === 0) ? 0 : 1);
  });
} else {
const CX = require('./node-env.js').loadAll();
const P = CX.plan, X = CX.fill;

let failed = 0, passed = 0;
function test(name, fn) {
  return Promise.resolve().then(fn).then(() => { passed++; console.log('ok   ' + name); }, (e) => { failed++; console.log('FAIL ' + name + '\n     ' + (e && e.stack || e)); });
}
function eq(a, b, msg) { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error((msg || 'not equal') + ': ' + JSON.stringify(a) + ' !== ' + JSON.stringify(b)); }
function ok(v, msg) { if (!v) throw new Error(msg || 'expected true'); }

// Projects with their puzzles made, one per grid size (made once, reused).
const made = {};
function project(size, mut) {
  if (!made[size]) {
    const p = P.newProject();
    p.seed = 'test-' + size; p.book.author = 'Number Nook Press'; p.plan.size = size; p.plan.count = 12;
    P.puzzles(p).forEach((x) => ok(P.makeOne(p, x), 'puzzle ' + x.no + ' of size ' + size + ' was not made'));
    made[size] = p;
  }
  const p = CX.util.clone(made[size]);
  if (mut) mut(p);
  return p;
}
const trims = CX.kdp.TRIMS.map((t) => t.id);
const strs = (pg) => pg.items.filter((i) => i.t === 'text').map((i) => i.str);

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


const tests = {
  engine: async () => {
    await test('every grid size, level and start: made, well formed, one answer only by brute force, its level measured', () => {
      X.SIZES.forEach((sz) => X.LEVELS.forEach((lv) => ['number', 'none'].forEach((start) => {
        for (let i = 0; i < 8; i++) {
          const pz = X.puzzle({ n: sz.n, level: lv.id, start, seed: 'e' + i, stage: i / 7 }), what = [sz.n, lv.id, start, i].join(' ');
          ok(pz, 'not made: ' + what);
          eq(X.check(pz), [], what);
          eq(X.countAnswers(pz, 2), 1, 'answers of ' + what);
          eq(pz.start.length, start === 'number' ? 1 : 0, 'starter numbers of ' + what);
          const bd = X.band(lv, sz.n, start);
          ok(pz.cross >= bd[0] && pz.cross <= bd[1], what + ': ' + pz.cross + ' cross-checks');
          ok(X.entries(pz).length <= sz.most, what + ': too many numbers');
        }
      })));
    });
    await test('the levels never overlap', () => {
      X.SIZES.forEach((sz) => ['number', 'none'].forEach((st) => {
        const b = X.LEVELS.map((l) => X.band(l, sz.n, st));
        ok(b[0][1] < b[1][0] && b[1][1] < b[2][0], JSON.stringify(b));
      }));
    });
    await test('grids: half-turn symmetry, connected, every white square in two numbers, 3 to 9 digits, none twice, none starting with 0', () => {
      X.SIZES.forEach((sz) => { for (let i = 0; i < 15; i++) {
        const pz = X.puzzle({ n: sz.n, level: 'medium', start: 'number', seed: 'g' + i }), n = sz.n, g = pz.grid, es = X.entries(pz), seen = {};
        eq(g.replace(/\d/g, '.'), g.replace(/\d/g, '.').split('').reverse().join(''), 'symmetry');
        X.slots(pz).forEach((s) => s.cells.forEach((c) => { seen[c] = (seen[c] || 0) + 1; }));
        for (let c = 0; c < n * n; c++) eq(seen[c] || 0, g[c] === '#' ? 0 : 2, 'square ' + c);
        const first = g.search(/\d/), reach = new Set([first]), todo = [first];
        while (todo.length) { const c = todo.pop(); [[c - 1, c % n > 0], [c + 1, c % n < n - 1], [c - n, c >= n], [c + n, c < n * n - n]].forEach(([d, can]) => { if (can && g[d] !== '#' && !reach.has(d)) { reach.add(d); todo.push(d); } }); }
        eq(reach.size, g.replace(/#/g, '').length, 'connected');
        eq(new Set(es.map((e) => e.word)).size, es.length, 'a number twice');
        es.forEach((e) => ok(/^[1-9]\d{2,8}$/.test(e.word) && !/^(\d)\1+$/.test(e.word), 'number ' + e.word));
      } });
    });
    await test('the list: every number once, grouped by length, in order, the starter marked', () => {
      const pz = X.puzzle({ n: 13, level: 'hard', start: 'number', seed: 'list' }), ls = X.lists(pz);
      eq(ls.reduce((a, g) => a.concat(g.items.map((i) => i.word)), []).sort(), X.entries(pz).map((e) => e.word).sort());
      ls.forEach((g, i) => { ok(!i || ls[i - 1].len < g.len); eq(g.items.map((x) => x.word), g.items.map((x) => x.word).sort()); g.items.forEach((x) => eq(x.word.length, g.len)); });
      eq(ls.reduce((a, g) => a + g.items.filter((x) => x.start).length, 0), 1);
    });
    await test('the check catches what is wrong: a digit changed, a black square moved, ambiguous puzzles', () => {
      const pz = X.puzzle({ n: 11, level: 'medium', start: 'number', seed: 'bad' }), c = (f) => { const q = CX.util.clone(pz); f(q); return X.check(q).length > 0; };
      ok(c((q) => { q.grid = q.grid.slice(1); })); ok(c((q) => { q.grid = q.grid.replace(/\d/, '#'); })); ok(c((q) => { q.grid = q.grid.replace(/\d/, '0'); })); ok(c((q) => { q.start = [999]; }));
      ok(X.check(null).length > 0); ok(X.check({ n: 11, grid: 5 }).length > 0);
      // two numbers that can trade places: more than one answer, and the solver must not claim it solved
      let ambiguous = 0;
      for (let i = 0; i < 400 && ambiguous < 3; i++) {
        const q = X.puzzle({ n: 9, level: 'hard', start: 'none', seed: 'amb' + i });
        const d = q.grid.split('').map((ch) => ch === '#' ? ch : String(1 + (+ch % 2))).join(''), r = { n: 9, grid: d, start: [] };
        if (X.countAnswers(r, 2, 20000) > 1) { ambiguous++; ok(X.check(r).length > 0, 'an ambiguous puzzle passed'); }
      }
      ok(ambiguous, 'no ambiguous puzzle to try');
    });
    await test('the same seed makes the same puzzle; two projects never share puzzles', () => {
      const sp = { n: 13, level: 'medium', start: 'number', seed: 'same' };
      eq(X.puzzle(sp), X.puzzle(sp));
      const p1 = P.newProject(), p2 = P.newProject(), fps = new Set();
      ok(p1.seed !== p2.seed);
      [p1, p2].forEach((p) => { p.plan.count = 40; P.puzzles(p).forEach((x) => fps.add(P.makeOne(p, x).fp)); });
      eq(fps.size, 80);
    });
    await test('in order: after arranging, every level runs from the shortest solve to the longest; nothing lost; the book says so only then', () => {
      const how = (p) => CX.layout.layoutBook(p, {}).pages.filter((g) => g.kind === 'how').map((g) => strs(g).join(' ')).join(' ');
      ['mixed', 'hard'].forEach((level) => {
        const p = P.newProject(); p.seed = 'order' + level; p.plan.level = level; p.plan.count = 40;
        P.puzzles(p).forEach((x) => P.makeOne(p, x));
        const before = Object.values(p.puzzles).map((d) => d.fp).sort();
        P.arrange(p);
        eq(Object.values(p.puzzles).map((d) => d.fp).sort(), before, 'the same puzzles'); eq(P.todo(p).length, 0);
        P.printed(p).forEach((x, i, a) => { if (i && a[i - 1].data.level === x.data.level) ok(X.effort(a[i - 1].data) <= X.effort(x.data), 'puzzle ' + x.no); });
        ok(P.ordered(p) && /get a little harder as you go/.test(how(p)));
        // a new version keeps its place
        [3, 17, 35].forEach((i) => { const x = P.puzzles(p)[i], e = X.effort(p.puzzles[x.id]); ok(P.makeOne(p, x, 1, e)); ok(Math.abs(X.effort(p.puzzles[x.id]) - e) <= 4, level + ' new version ' + e + ' -> ' + X.effort(p.puzzles[x.id])); });
        P.arrange(p);
        const ids = P.puzzles(p).map((x) => x.id).slice(level === 'mixed' ? 28 : 0), a = ids[0], b = ids[ids.length - 1], t = p.puzzles[a]; p.puzzles[a] = p.puzzles[b]; p.puzzles[b] = t;
        ok(!P.ordered(p) && !/harder as you go/.test(how(p)), 'out of order: the promise goes');
      });
    });
    await test('within a level the puzzles get longer through the book', () => {
      X.LEVELS.forEach((lv) => {
        const p = P.newProject(); p.seed = 'ramp'; p.plan.level = lv.id; p.plan.count = 30;
        P.puzzles(p).forEach((x) => P.makeOne(p, x));
        const st = P.printed(p).map((x) => X.effort(x.data)), avg = (a) => a.reduce((s, v) => s + v, 0) / a.length;
        ok(avg(st.slice(-10)) > avg(st.slice(0, 10)), lv.id + ': ' + st.join(','));
      });
    });
  },

  layout: async () => {
    for (const size of [9, 11, 13, 15]) await test('layout ' + size + ' x ' + size + ': every trim, text size and start inside the margins, no text on text', () => {
      trims.forEach((trim) => ['regular', 'large'].forEach((print) => {
        const p = project(size, (q) => { q.book.trim = trim; q.book.print = print; });
        const book = CX.layout.layoutBook(p, {}), what = [size, trim, print].join(' ');
        // a grid or list too small for its page is flagged before download
        const it = CX.checklist.run(p, book).find((i) => i.label === (print === 'large' ? 'Large print' : 'Squares and lists'));
        const fits = book.G.cell >= book.minCell - 0.01 && book.G.f >= book.minList - 0.01;
        eq(it.ok, fits, 'size check ' + what + ': ' + it.detail);
        book.pages.forEach((pg) => {
          if (!fits && pg.kind === 'puzzle') return;
          checkPage(pg);
          const c = clash(pg);
          ok(!c, c + ' on page ' + pg.num + ' (' + pg.label + ', ' + what + ')');
        });
        eq(book.pages.filter((pg) => pg.kind === 'puzzle').length, 12, 'puzzle pages');
        // no page of the front matter is almost empty
        const how = book.pages.filter((pg) => pg.kind === 'how'), last = how[how.length - 1];
        ok(strs(last).length >= 4, 'the last how to play page is almost empty: ' + what);
        const pz = book.pages.find((pg) => pg.kind === 'puzzle'), sol = book.refs.sol[pz.meta.puzzle];
        ok(book.pages[sol - 1].kind === 'solutions' && strs(pz).indexOf('Solution: page ' + sol) >= 0, 'solution page');
      }));
    });
    await test('what must fit, fits: regular books on every trim at 11 x 11, the classic 13 x 13 from 6 x 9, large print on 8.5 x 11 up to 13 x 13', () => {
      const good = (size, trim, print) => { const p = project(size, (q) => { q.book.trim = trim; q.book.print = print; }); const b = CX.layout.layoutBook(p, {}); return b.G.cell >= b.minCell - 0.01 && b.G.f >= b.minList - 0.01; };
      trims.forEach((t) => ok(good(9, t, 'regular') && good(11, t, 'regular'), t));
      ['6x9', '7x10', '8x10', '8.5x11'].forEach((t) => ok(good(13, t, 'regular'), '13 ' + t));
      ['8x10', '8.5x11'].forEach((t) => ok(good(15, t, 'regular'), '15 ' + t));
      [9, 11, 13].forEach((n) => ok(good(n, '8.5x11', 'large'), 'large ' + n));
    });
    await test('the puzzle page: the whole list once, only the starter digits in the grid, nothing of the answer', () => {
      const p = project(13), book = CX.layout.layoutBook(p, {});
      P.printed(p).forEach((x) => {
        const d = x.data, pg = book.pages[book.refs.pages[x.id] - 1], t = strs(pg).filter((s) => /^\d{3,9}$/.test(s)), grid = strs(pg).filter((s) => /^\d$/.test(s));
        const want = X.entries(d).map((e) => e.word).sort(), fol = String(pg.num);
        if (fol.length === 3) t.splice(t.lastIndexOf(fol), 1); else if (fol.length === 1) grid.splice(grid.lastIndexOf(fol), 1);
        eq(t.sort(), want, 'list of puzzle ' + x.no);
        eq(grid.join(''), X.entries(d).find((e) => e.start).word, 'grid digits of puzzle ' + x.no);
        const lens = X.lists(d).map((g) => g.len + ' digits'); lens.forEach((l) => ok(strs(pg).indexOf(l) >= 0, l));
      });
    });
    await test('large print on 8.5 x 11: every word and digit of a puzzle page is 16 pt or more', () => {
      [9, 11, 13].forEach((size) => {
        const p = project(size, (q) => { q.book.print = 'large'; }), book = CX.layout.layoutBook(p, {});
        ok(CX.checklist.run(p, book).find((i) => i.label === 'Large print').ok);
        book.pages.filter((pg) => pg.kind === 'puzzle').forEach((pg) => pg.items.forEach((it) => { if (it.t === 'text') ok(it.size >= 15.99, it.str + ' ' + it.size); }));
      });
    });
    await test('no starter: the rules say so, nothing in the grid', () => {
      const p = P.newProject(); p.seed = 'ns'; p.plan.start = 'none'; p.plan.count = 10; p.book.author = 'X';
      P.puzzles(p).forEach((x) => ok(P.makeOne(p, x)));
      const book = CX.layout.layoutBook(p, {}), how = book.pages.filter((g) => g.kind === 'how').map((g) => strs(g).join(' ')).join(' ');
      ok(how.indexOf('472') >= 0);
      ok(/Nothing is filled in/.test(how) && !/gray squares/.test(how));
      ok(/No Starter Numbers/.test(P.subtitleIdea(p)) && !/a Starter Number/.test(P.subtitleIdea(p)));
      const back = CX.cover.build(p, 60).items.filter((i) => i.t === 'text').map((i) => i.str).join(' ');
      ok(/No starter numbers/.test(back) && !/A starter number/.test(back));
    });
    await test('draft preview: a box for every puzzle still to make; print leaves them out; mixed levels have dividers', () => {
      const p = project(13); delete p.puzzles.p5;
      eq(CX.layout.layoutBook(p, { draft: true }).pages.filter((pg) => pg.kind === 'puzzle').length, 12);
      eq(CX.layout.layoutBook(p, {}).pages.filter((pg) => pg.kind === 'puzzle').length, 11);
      eq(CX.layout.layoutBook(project(11), {}).pages.filter((pg) => pg.kind === 'level').map((pg) => pg.label), X.LEVELS.map((l) => l.section));
      const none = P.newProject(); ok(CX.layout.layoutBook(none, { draft: true }).pages.length > 100);
    });
  },

  perpage: async () => {
    const most = {};
    for (const size of [9, 11, 13, 15]) await test('puzzles a page, ' + size + ' x ' + size + ': inside the margins, no text on text, no puzzle on another, references right', () => {
      trims.forEach((trim) => ['regular', 'large'].forEach((print) => {
        const base = CX.layout.layoutBook(project(size, (q) => { q.book.trim = trim; q.book.print = print; }), {});
        most[[size, trim, print].join(' ')] = base.options[base.options.length - 1].per;
        for (let per = 2; per <= CX.layout.MAX_PER; per++) {
          const p = project(size, (q) => { q.book.trim = trim; q.book.print = print; q.book.perPage = per; }), book = CX.layout.layoutBook(p, {});
          eq(book.per, Math.max(...base.options.map((o) => o.per).filter((n) => n <= per)), 'count used');
          const flag = CX.checklist.run(p, book).find((i) => i.label === 'Puzzles a page');
          eq(flag.ok, book.per === per, 'the checklist says when the count does not fit');
          if (book.per !== per) continue;
          ok(book.G.cell >= book.minCell - 0.01 && book.G.f >= book.minList - 0.01, 'sizes');
          book.pages.filter((pg) => pg.kind === 'puzzle').forEach((pg) => {
            checkPage(pg);
            const c = clash(pg); ok(!c, c + ' on page ' + pg.num + ' (' + [per, size, trim, print].join(' ') + ')');
            eq(new Set(pg.meta.puzzles.map((id) => p.puzzles[id].level)).size, 1, 'one level a page');
            pg.meta.puzzles.forEach((id) => { eq(book.refs.pages[id], pg.num); ok(strs(pg).indexOf('Solution: page ' + book.refs.sol[id]) >= 0); });
            const cl = pg.meta.clips;
            for (let i = 0; i < cl.length; i++) for (let j = i + 1; j < cl.length; j++) ok(Math.min(cl[i].x + cl[i].w, cl[j].x + cl[j].w) - Math.max(cl[i].x, cl[j].x) <= 0.5 || Math.min(cl[i].y + cl[i].h, cl[j].y + cl[j].h) - Math.max(cl[i].y, cl[j].y) <= 0.5, 'puzzles overlap');
          });
        }
      }));
    });
    await test('two a page on 8.5 x 11 for 9, 11 and 13; three for 9', () => {
      ok(most['9 8.5x11 regular'] >= 3 && most['11 8.5x11 regular'] >= 2 && most['13 8.5x11 regular'] >= 2, JSON.stringify(most));
    });
    await test('solutions a page: the choice is kept, a choice too big falls back to what fits', () => {
      const auto = CX.layout.layoutBook(project(13), {});
      ok(auto.sol.options[0] === 1 && auto.sol.per === auto.sol.most);
      [1, 2, 4].forEach((n) => {
        const b = CX.layout.layoutBook(project(13, (q) => { q.book.solPer = n; }), {}), sp = b.pages.filter((pg) => pg.kind === 'solutions');
        eq(b.sol.per, n); eq(sp.length, Math.ceil(12 / n));
        sp.forEach((pg) => { checkPage(pg); ok(!clash(pg), clash(pg)); });
      });
      eq(CX.layout.layoutBook(project(13, (q) => { q.book.solPer = 20; }), {}).sol.per, auto.sol.most);
      ok([4, 6, 9].every((n) => auto.sol.options.indexOf(n) >= 0), '4, 6 and 9 a page for 13 x 13: ' + auto.sol.options);
      auto.sol.options.forEach((n, i, a) => {
        if (i) ok(auto.sol.digits[n] < auto.sol.digits[a[i - 1]], 'fewer a page must print bigger');
        const b = CX.layout.layoutBook(project(13, (q) => { q.book.solPer = n; }), {}), d = b.pages.find((g) => g.kind === 'solutions').items.find((x) => x.t === 'text' && /^\d$/.test(x.str));
        ok(Math.abs(d.size - auto.sol.digits[n]) < 0.06, 'the size shown is the size printed');
      });
    });
    await test('the solutions print every digit of every grid', () => {
      const p = project(13, (q) => { q.book.solPer = 1; }), b = CX.layout.layoutBook(p, {});
      P.printed(p).forEach((x) => {
        const d = strs(b.pages[b.refs.sol[x.id] - 1]).filter((t) => /^\d$/.test(t)).join('');
        ok(d.startsWith(x.data.grid.replace(/#/g, '')), 'solution ' + x.no);
      });
    });
    await test('pictures of single puzzles: one box for each puzzle and each solution, inside its page', () => {
      [1, 2, 3].forEach((per) => {
        const book = CX.layout.layoutBook(project(9, (q) => { q.book.perPage = per; }), {}), clips = [];
        book.pages.forEach((pg) => (pg.meta.clips || []).forEach((c) => { clips.push(c.kind + c.no); ok(c.x >= pg.x0 - 0.6 && c.x + c.w <= pg.x1 + 0.6 && c.y >= pg.y0 - 0.6 && c.y + c.h <= pg.y1 + 0.6, 'clip outside page ' + pg.num); }));
        eq(new Set(clips).size, 24);
      });
    });
    await test('a 500-puzzle large print book keeps 16 pt; the page limit is flagged', () => {
      const p = P.newProject(); p.seed = 'big'; p.plan.count = 500; p.book.print = 'large'; p.book.author = 'X';
      const pool = project(13).puzzles, ids = Object.keys(pool);
      P.puzzles(p).forEach((x, i) => { p.puzzles[x.id] = Object.assign({}, pool[ids[i % ids.length]], { level: P.levelOf(p, x), spec: P.specKey(P.spec(p, x)) }); });
      const b = CX.layout.layoutBook(p, {}), cl = CX.checklist.run(p, b);
      ok(cl.find((i) => i.label === 'Large print').ok, 'large print');
      eq(cl.find((i) => i.label === 'Page count').ok, b.pages.length <= 590);
    });
  },

  book: async () => {
    await test('plan: status follows the settings; printed puzzles are renumbered; the title counts them', () => {
      const p = project(11);
      eq(P.todo(p).length, 0);
      p.plan.level = 'hard'; ok(P.todo(p).length > 0, 'level');
      p.plan.level = 'mixed'; p.plan.start = 'none'; eq(P.todo(p).length, 12, 'start');
      const q = project(11); delete q.puzzles.p3;
      const pr = P.printed(q);
      eq(pr.length, 11); eq(pr[2].id, 'p4'); eq(pr[2].no, 3);
      eq(P.subtitleIdea(q), '11 Puzzles, Easy to Hard, with a Starter Number in Every Puzzle and Full Solutions');
      q.plan.level = 'easy'; q.book.print = 'large'; ok(/^\d+ Large Print Easy Puzzles with/.test(P.subtitleIdea(q)), P.subtitleIdea(q));
      q.book.subtitle = '12 Brain Puzzles'; q.plan.level = 'mixed'; eq(P.bookSubtitle(q), '11 Brain Puzzles');
    });
    await test('plan: no puzzle twice in a book; new versions differ', () => {
      const p = project(9), fps = Object.values(p.puzzles).map((d) => d.fp), before = p.puzzles.p1.fp;
      eq(new Set(fps).size, fps.length);
      P.makeOne(p, P.puzzles(p)[0], 1); ok(p.puzzles.p1.fp !== before);
    });
    await test('project file: saved and opened again, damaged puzzles dropped', () => {
      const p = project(9), back = P.normalize(JSON.parse(JSON.stringify(p)));
      eq(back.puzzles, p.puzzles); eq(back.plan, p.plan);
      const bad = JSON.parse(JSON.stringify(p));
      bad.puzzles.p1.grid = bad.puzzles.p1.grid.replace(/\d/, '#'); bad.puzzles.p2.grid = 'x'; bad.puzzles.p4.start = 'x'; bad.puzzles.zz = {};
      const n = P.normalize(bad);
      ok(!n.puzzles.p1 && !n.puzzles.p2 && !n.puzzles.p4 && !n.puzzles.zz && n.puzzles.p3);
      eq(P.normalize(null).plan.size, 13); eq(P.normalize({ plan: { start: 'x' } }).plan.start, 'number');
      eq(P.normalize({ book: { perPage: 40 } }).book.perPage, 4); eq(P.normalize({ book: { perPage: 'x' } }).book.perPage, 1);
    });
    await test('checklist: ready when everything is in', () => {
      const p = project(9, (q) => { q.plan.count = 20; });
      P.todo(p).forEach((x) => P.makeOne(p, x));
      const items = CX.checklist.run(p, CX.layout.layoutBook(p, {}));
      ok(CX.checklist.ready(items), items.filter((i) => !i.ok).map((i) => i.label + ': ' + i.detail).join('; '));
      p.book.author = ''; ok(!CX.checklist.ready(CX.checklist.run(p, CX.layout.layoutBook(p, {}))));
    });
    await test('every cover template, color and title: inside the sheet, front words inside the safe box, barcode clear', () => {
      ['8.5x11', '5x8'].forEach((trim) => ['', 'Large Print Number Fill-In Puzzles for Adults', 'Logic Grids'].forEach((title) => {
        const p = project(13, (q) => { q.book.trim = trim; q.book.title = title; });
        [24, 400].forEach((pages) => CX.cover.DESIGNS.forEach((d) => ['', 'noir', 'sunny'].forEach((pal) => {
          p.cover.design = d.id; p.cover.palette = pal;
          const cv = CX.cover.build(p, pages), g = cv.guides, f0 = g.spineX1 + 0.375 * 72 - 1, f1 = cv.W - g.bleed - 0.375 * 72 + 1, bc = g.barcode, what = [d.id, trim, title].join(' ');
          ok(!cv.overlapsBarcode, 'back text over the barcode in ' + what);
          cv.items.forEach((it) => {
            if (it.t === 'rect' && it.mode === 'stroke' && it.x < g.spineX0) ok(it.x + it.w <= bc.x || it.y + it.h <= bc.y, 'back picture over the barcode in ' + what);
            if (it.t !== 'text' || it.angle) return;
            if (it.x >= g.spineX1) ok(it.x >= f0 && it.x + textWidth(it) <= f1, 'front text outside the safe box in ' + what + ': ' + it.str);
            ok(it.size >= 6.99, 'cover text under 7 pt in ' + what + ': ' + it.str);
          });
        })));
      }));
    });
    await test('PDF: the book and the cover at the exact sizes, fonts embedded, text real', async () => {
      const p = project(13), book = CX.layout.layoutBook(p, {}), cv = CX.cover.build(p, book.pages.length);
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fillin-')), a = path.join(dir, 'book.pdf'), b = path.join(dir, 'cover.pdf');
      fs.writeFileSync(a, await CX.pdf.build(book, { fileId: '0123456789abcdef0123456789abcdef' }));
      fs.writeFileSync(b, await CX.pdf.buildCover(cv, { fileId: 'fedcba9876543210fedcba9876543210' }));
      ok(!/\/Producer \(/.test(fs.readFileSync(a, 'latin1')), 'metadata not blanked');
      const r = spawnSync('python', [path.join(__dirname, 'verify-pdf.py'), a, '612', '792', String(book.pages.length), b, String(cv.W), String(cv.H)], { encoding: 'utf8' });
      if (r.error) console.log('     (python not found: the deep PDF check was skipped)');
      else ok(/^OK/.test(r.stdout), r.stdout + r.stderr);
      const pptx = Buffer.from(await CX.pptx.build(book)).toString('latin1');
      eq(new Set(pptx.match(/ppt\/slides\/slide\d+\.xml/g)).size, book.pages.length, 'one slide per page');
      ok((await CX.pptx.buildCover(cv)).length > 1000);
    });
  }
};

(async () => {
  if (!tests[part]) { console.log('no such part: ' + part); process.exit(1); }
  await tests[part]();
  console.log(passed + ' passed, ' + failed + ' failed');
  process.exit(failed ? 1 : 0);
})();
}
