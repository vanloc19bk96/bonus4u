/*
 * node tests/run.js [part]
 * Without a name the parts run side by side, each in its own process.
 * engine-9 ... engine-15-expert: puzzles of that size (and level): made, well formed, the level measured,
 *                         one answer only (by a solver of its own, written here)
 * rules:   combinations, the check of damaged puzzles, seeds, the order in the book
 * layout-9-regular ... layout-15-large: every trim x text size x puzzles a page against the KDP margins and minimums
 * pages:   the pages of the book, what they say and the page numbers they point to
 * book:    the plan, project files, the checklist, real PDFs
 * cover:   every cover template
 */
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn, spawnSync } = require('child_process');
const SIZES = [9, 11, 13, 15];
const PARTS = ['engine-9', 'engine-11', ...[13, 15].flatMap((n) => ['easy', 'medium', 'hard', 'expert'].map((l) => 'engine-' + n + '-' + l)), 'rules', ...SIZES.flatMap((n) => ['layout-' + n + '-regular', 'layout-' + n + '-large']), 'pages', 'book', 'cover'];
// the longest parts first, so none is left to run alone at the end
const SLOW = /^layout|^engine-1[35]/;
const part = process.argv[2];

if (!part) {
  // as many at a time as the computer has room for
  const t0 = Date.now(), todo = PARTS.filter((p) => SLOW.test(p)).concat(PARTS.filter((p) => !SLOW.test(p))), codes = [];
  const next = () => new Promise((done) => {
    const name = todo.shift();
    if (!name) { done(); return; }
    const t1 = Date.now(), c = spawn(process.execPath, [__filename, name]);
    let out = '';
    c.stdout.on('data', (d) => { out += d; });
    c.stderr.on('data', (d) => { out += d; });
    c.on('close', (code) => { console.log('== ' + name + ' (' + ((Date.now() - t1) / 1000).toFixed(1) + ' s)\n' + out.trim() + '\n'); codes.push(code); next().then(done); });
  });
  Promise.all(Array.from({ length: Math.max(1, Math.min(6, os.cpus().length - 2)) }, next)).then(() => {
    const good = codes.length === PARTS.length && codes.every((c) => c === 0);
    console.log(good ? 'ALL ' + PARTS.length + ' PARTS PASSED in ' + Math.round((Date.now() - t0) / 1000) + ' s' : 'SOME PARTS FAILED');
    process.exit(good ? 0 : 1);
  });
} else {
const CX = require('./node-env.js').loadAll();
const P = CX.plan, X = CX.kakuro;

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
    P.arrange(p);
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
    // white only on black squares: the sums, the diagonals and the thin frames
    if (it.ink != null) ok(it.ink >= CX.kdp.MIN_GRAY || (it.ink === 0 && (it.t === 'line' || (it.font === 'sansBold' && /^\d+$/.test(it.str)))), 'ink lighter than 10% gray on page ' + pg.num);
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



/*
 * A solver of its own, sharing nothing with the app: reads the runs off the grid, adds them up, and
 * counts the fillings that give the same sums, up to limit.
 */
function answers(n, grid, limit) {
  const runs = [], of = {};
  const read = (cells) => { if (cells.length) { const r = { left: cells.length, sum: cells.reduce((a, c) => a + +grid[c], 0), used: 0 }; runs.push(r); cells.forEach((c) => (of[c] = of[c] || []).push(r)); } };
  for (let a = 0; a < n; a++) for (const at of [(b) => a * n + b, (b) => b * n + a]) { let run = []; for (let b = 0; b < n; b++) { if (grid[at(b)] === '#') { read(run); run = []; } else run.push(at(b)); } read(run); }
  const memo = new Map();
  function can(used, left, sum) {   // can left more digits, none used, add up to sum?
    if (!left) return sum === 0;
    if (sum <= 0) return false;
    const k = used * 10000 + left * 100 + sum;
    if (memo.has(k)) return memo.get(k);
    let y = false;
    for (let d = 1; d <= 9 && !y; d++) if (!(used >> d & 1)) y = can(used | 1 << d, left - 1, sum - d);
    memo.set(k, y);
    return y;
  }
  const open = new Set(Object.keys(of).map(Number));
  let found = 0, nodes = 0;
  (function go() {
    if (found >= limit) return;
    if (!open.size) { found++; return; }
    if (++nodes > 3e6) throw new Error('too long');
    let best = null, at = -1;
    for (const c of open) {
      const [a, b] = of[c], list = [];
      for (let d = 1; d <= 9; d++) if (!((a.used | b.used) >> d & 1) && can(a.used | 1 << d, a.left - 1, a.sum - d) && can(b.used | 1 << d, b.left - 1, b.sum - d)) list.push(d);
      if (!best || list.length < best.length) { best = list; at = c; if (list.length < 2) break; }
    }
    if (!best.length) return;
    open.delete(at);
    for (const d of best) { for (const r of of[at]) { r.used |= 1 << d; r.left--; r.sum -= d; } go(); for (const r of of[at]) { r.used &= ~(1 << d); r.left++; r.sum += d; } }
    open.add(at);
  })();
  return found;
}

/*
 * Solved without a try, by everything each run can say? A digit stays in a square only when some full
 * filling of a run has it there. Shares nothing with the app, like answers().
 */
function noTry(n, grid) {
  const runs = [], cand = {};
  for (let a = 0; a < n; a++) for (const at of [(b) => a * n + b, (b) => b * n + a]) {
    let run = [];
    for (let b = 0; b <= n; b++) {
      const c = b < n ? at(b) : -1;
      if (c >= 0 && grid[c] !== '#') { run.push(c); cand[c] = [1, 2, 3, 4, 5, 6, 7, 8, 9]; continue; }
      if (run.length) runs.push({ cells: run, sum: run.reduce((t, q) => t + +grid[q], 0) });
      run = [];
    }
  }
  for (let again = true; again;) {
    again = false;
    runs.forEach(({ cells, sum }) => {
      const memo = new Map(), keep = cells.map(() => new Set());
      const go = (i, used, left) => {
        if (i === cells.length) return left === 0;
        const k = i * 1e5 + used;
        if (memo.has(k)) return memo.get(k);
        let y = false;
        cand[cells[i]].forEach((d) => { if (!(used >> d & 1) && d <= left && go(i + 1, used | 1 << d, left - d)) { keep[i].add(d); y = true; } });
        memo.set(k, y);
        return y;
      };
      go(0, 0, sum);
      cells.forEach((c, i) => { if (keep[i].size < cand[c].length) { cand[c] = [...keep[i]]; again = true; } });
    });
  }
  return Object.values(cand).every((l) => l.length === 1);
}

const tests = {
  engine: async (size, only) => {
    for (const lv of X.LEVELS.filter((l) => !only || l.id === only)) await test(size + ' x ' + size + ' ' + lv.id + ': made, well formed, the right level, one answer only', () => {
      const seen = new Set();
      for (let i = 0; i < 12; i++) {
        const pz = X.puzzle({ n: size, level: lv.id, seed: 'e' + i }), what = [size, lv.id, i].join(' '), n = size, g = pz && pz.grid;
        ok(pz, 'not made: ' + what);
        eq(X.check(pz), [], what);
        eq(answers(n, g, 2), 1, 'answers of ' + what);
        ok(lv.id === 'expert' ? pz.tries > 0 && pz.tries <= 8 : pz.tries === 0, what + ': ' + pz.tries + ' tries');
        eq(noTry(n, g), lv.id !== 'expert', 'solved without a try: ' + what);
        // half-turn symmetry inside the border, all white squares connected
        for (let r = 1; r < n; r++) for (let c = 1; c < n; c++) eq(g[r * n + c] === '#', g[(n - r) * n + n - c] === '#', 'symmetry ' + what);
        const first = g.search(/\d/), reach = new Set([first]), todo = [first];
        while (todo.length) { const c = todo.pop(); [[c - 1, c % n > 0], [c + 1, c % n < n - 1], [c - n, c >= n], [c + n, c < n * n - n]].forEach(([d, can]) => { if (can && g[d] !== '#' && !reach.has(d)) { reach.add(d); todo.push(d); } }); }
        eq(reach.size, g.replace(/#/g, '').length, 'connected ' + what);
        seen.add(X.fingerprint(pz));
      }
      eq(seen.size, 12, 'all different');
    });
  },

  rules: async () => {
    await test('combinations: right sums, no digit twice, all 502 of 2 to 9 squares', () => {
      let all = 0;
      for (let len = 2; len <= 9; len++) for (let s = 3; s <= 45; s++) X.combos(len, s).forEach((c) => { all++; eq(c.length, len); eq(new Set(c).size, len); eq(c.split('').reduce((a, d) => a + +d, 0), s); });
      eq(all, 502);
      eq(X.combos(2, 3), ['12']); eq(X.combos(2, 4), ['13']); eq(X.combos(2, 16), ['79']); eq(X.combos(2, 17), ['89']); eq(X.combos(3, 7), ['124']);
    });
    await test('the worked example has one answer, found without guessing, and its steps fill it in', () => {
      const ex = CX.layout.EXAMPLE, r = X.rate(X.modelOf(ex));
      eq(answers(4, ex.grid, 2), 1); ok(r.tech < 4);
      eq(ex.stages[3].slice().sort((a, b) => a - b), ex.grid.split('').map((c, i) => c === '#' ? -1 : i).filter((i) => i >= 0));
      const c = X.clues(ex);
      eq([c[4].across, c[8].across, c[13].across, c[1].down, c[2].down, c[7].down], [3, 6, 9, 4, 7, 7]);
    });
    await test('the check catches what is wrong', () => {
      const pz = X.puzzle({ n: 11, level: 'medium', seed: 'bad' }), bad = (f) => { const q = CX.util.clone(pz); f(q); return X.check(q).length > 0; };
      ok(bad((q) => { q.grid = q.grid.slice(1); })); ok(bad((q) => { q.grid = q.grid.replace(/\d/, '0'); })); ok(bad((q) => { q.level = 'easy'; })); ok(bad((q) => { q.n = 12; }));
      ok(bad((q) => { q.grid = '1' + q.grid.slice(1); })); ok(bad((q) => { q.grid = '#'.repeat(121); }));
      ok(X.check(null).length > 0); ok(X.check({ n: 11, grid: 5 }).length > 0);
      // a puzzle with more than one answer never passes
      let many = 0;
      for (let i = 0; i < 300 && many < 5; i++) {
        const q = X.puzzle({ n: 9, level: 'expert', seed: 'm' + i }), k = q.grid.split(''), at = k.findIndex((c, j) => c !== '#' && j > 30), d = String(1 + (+k[at] % 9));
        k[at] = d; const r = { n: 9, grid: k.join(''), level: 'expert' };
        let a = 0; try { a = answers(9, r.grid, 2); } catch (e) { a = 0; }
        if (a > 1) { many++; ok(X.check(r).length > 0, 'a puzzle with two answers passed'); }
      }
      ok(many, 'no such puzzle to try');
    });
    await test('the same seed makes the same puzzle; two projects never share puzzles', () => {
      const sp = { n: 11, level: 'hard', seed: 'same' };
      eq(X.puzzle(sp), X.puzzle(sp));
      const p1 = P.newProject(), p2 = P.newProject(), fps = new Set();
      ok(p1.seed !== p2.seed);
      [p1, p2].forEach((p) => { p.plan.count = 30; p.plan.size = 9; P.puzzles(p).forEach((x) => fps.add(P.makeOne(p, x).fp)); });
      eq(fps.size, 60);
    });
    await test('the engine runs from its own source alone, as in a worker', () => {
      const K = new Function('return (' + CX.KakuroEngine.toString() + ')();')(), sp = { n: 9, level: 'expert', seed: 'w' };
      eq(K.puzzle(sp), X.puzzle(sp));
    });
    await test('in order: every level runs from the shortest solve to the longest; the book says so only then', () => {
      const how = (p) => CX.layout.layoutBook(p, {}).pages.filter((g) => g.kind === 'how').map((g) => strs(g).join(' ')).join(' ');
      const p = P.newProject(); p.seed = 'order'; p.plan.count = 40; p.plan.size = 9;
      P.puzzles(p).forEach((x) => P.makeOne(p, x));
      const before = Object.values(p.puzzles).map((d) => d.fp).sort();
      P.arrange(p);
      eq(Object.values(p.puzzles).map((d) => d.fp).sort(), before, 'the same puzzles'); eq(P.todo(p).length, 0);
      P.printed(p).forEach((x, i, a) => { if (i && a[i - 1].data.level === x.data.level) ok(X.effort(a[i - 1].data) <= X.effort(x.data), 'puzzle ' + x.no); });
      ok(P.ordered(p) && /get a little harder as you go/.test(how(p)));
      [3, 17, 35].forEach((i) => { const x = P.puzzles(p)[i], e = X.effort(p.puzzles[x.id]); ok(P.makeOne(p, x, 1, e)); ok(Math.abs(X.effort(p.puzzles[x.id]) - e) <= 6, 'new version ' + e + ' -> ' + X.effort(p.puzzles[x.id])); });
      P.arrange(p);
      const t = p.puzzles.p1; p.puzzles.p1 = p.puzzles.p10; p.puzzles.p10 = t;
      ok(!P.ordered(p) && !/harder as you go/.test(how(p)), 'out of order: the promise goes');
    });
  },

  layout: async (size, print) => {
    const most = {};
    await test(size + ' x ' + size + ' ' + print + ': every trim, count a page and clue style inside the margins, no text on text, references right', () => {
      trims.forEach((trim, ti) => {
        const base = CX.layout.layoutBook(project(size, (q) => { q.book.trim = trim; q.book.print = print; }), {});
        most[trim + ' ' + print] = base.options[base.options.length - 1].per;
        for (let per = 1; per <= CX.layout.MAX_PER; per++) {
          const p = project(size, (q) => { q.book.trim = trim; q.book.print = print; q.book.perPage = per; q.book.clue = P.CLUES[(ti + per) % 3]; });
          const book = CX.layout.layoutBook(p, {}), what = [size, trim, print, per].join(' '), list = CX.checklist.run(p, book);
          eq(book.per, Math.max(...base.options.map((o) => o.per).filter((k) => k <= per)), 'count used ' + what);
          const fits = book.G.cell >= book.minCell - 0.01;
          eq(list.find((i) => i.label === (print === 'large' ? 'Large print' : 'Squares')).ok, fits, 'size check ' + what);
          if (per > 1) eq(list.find((i) => i.label === 'Puzzles a page').ok, book.per === per, 'count check ' + what);
          if (per > 1 && book.per !== per) continue;
          book.pages.forEach((pg) => {
            if (pg.kind !== 'puzzle' || fits) { checkPage(pg); const c = clash(pg); ok(!c, c + ' on page ' + pg.num + ' (' + pg.label + ', ' + what + ')'); }
            if (pg.kind !== 'puzzle') return;
            eq(new Set(pg.meta.puzzles.map((id) => p.puzzles[id].level)).size, 1, 'one level a page');
            pg.meta.puzzles.forEach((id) => { eq(book.refs.pages[id], pg.num); ok(strs(pg).indexOf('Solution: page ' + book.refs.sol[id]) >= 0); eq(book.pages[book.refs.sol[id] - 1].kind, 'solutions'); });
          });
          book.pages.filter((pg) => ['how', 'chart'].includes(pg.kind)).forEach((pg) => { const l = pg.items.filter((i) => i.t === 'text' && i.str !== String(pg.num)).pop(); ok(!(l.font === 'sansBold' && /^[A-Z0-9 ,]*[A-Z]{3}/.test(l.str)), 'a heading alone at the foot of page ' + pg.num + ' (' + what + '): ' + l.str); });
          ['how', 'chart'].forEach((k) => { const l = book.pages.filter((pg) => pg.kind === k).pop(); ok(strs(l).length >= 4, 'the last ' + k + ' page is almost empty: ' + what); });
        }
      });
    });
    await test(size + ' x ' + size + ' ' + print + ': what must fit, fits', () => {
      const good = (trim, print) => { const b = CX.layout.layoutBook(project(size, (q) => { q.book.trim = trim; q.book.print = print; }), {}); return b.G.cell >= b.minCell - 0.01; };
      if (print === 'large') { if (size <= 13) ok(good('8.5x11', 'large'), 'large print'); return; }
      if (size <= 11) trims.forEach((t) => ok(good(t, 'regular'), t));
      ['6x9', '7x10', '8.5x11'].forEach((t) => ok(good(t, 'regular'), t));
      if (size === 9) ok(most['8.5x11 regular'] >= 2, 'two a page');
    });
  },

  pages: async () => {
    await test('the book in order: every page kind, contents point to the right pages', () => {
      const p = project(11), b = CX.layout.layoutBook(p, {}), kinds = b.pages.map((g) => g.kind).filter((k, i, a) => k !== a[i - 1]);
      eq(kinds, ['title', 'copyright', 'owner', 'contents', 'how', 'chart', 'log', 'level', 'puzzle', 'level', 'puzzle', 'level', 'puzzle', 'level', 'puzzle', 'part', 'solutions', 'closing']);
      const c = strs(b.pages.find((g) => g.kind === 'contents'));
      eq(b.sections.map((s) => s.title), ['How to Play', 'Combination Tables', 'Puzzle Log', 'Easy Puzzles', 'Medium Puzzles', 'Hard Puzzles', 'Expert Puzzles', 'Solutions', 'Well Done']);
      b.sections.forEach((s) => { ok(c[c.indexOf(s.title) + 1] === String(s.page), s.title + ' in the contents'); });
      const want = { 'How to Play': 'how', 'Combination Tables': 'chart', 'Puzzle Log': 'log', Solutions: 'part', 'Well Done': 'closing' };
      b.sections.forEach((s) => eq(b.pages[s.page - 1].kind, want[s.title] || 'level', s.title));
    });
    await test('pages left out are gone, and nothing points to them', () => {
      const p = project(11, (q) => { ['owner', 'contents', 'chart', 'log', 'stars'].forEach((k) => { q.plan[k] = false; }); }), b = CX.layout.layoutBook(p, {}), all = b.pages.map((g) => strs(g).join(' ')).join(' ');
      eq(b.pages.filter((g) => ['owner', 'contents', 'chart', 'log'].includes(g.kind)).length, 0);
      ok(!/The others are on page/.test(all) && !/Combination Tables/.test(all)); ok(!/Combination/.test(P.subtitleIdea(p)));
      ok(!/Combination tables/.test(CX.cover.build(p, 60).items.map((i) => i.str || '').join(' ')));
    });
    await test('a one-level book: no opening page, no word of other levels', () => {
      const p = project(9, (q) => { q.plan.level = 'hard'; }); P.todo(p).forEach((x) => P.makeOne(p, x));
      const b = CX.layout.layoutBook(p, {}), how = b.pages.filter((g) => g.kind === 'how').map((g) => strs(g).join(' ')).join(' ');
      eq(b.pages.filter((g) => g.kind === 'level').length, 0); ok(!/expert/i.test(how) && !/LEVELS/.test(how)); ok(b.sections.some((s) => s.title === 'The Puzzles'));
    });
    await test('the combination tables: every combination of 2 to 7 squares, once', () => {
      ['regular', 'large'].forEach((print) => ['5x8', '8.5x11'].forEach((trim) => {
        const b = CX.layout.layoutBook(project(9, (q) => { q.book.print = print; q.book.trim = trim; }), {}), got = [];
        b.pages.filter((g) => g.kind === 'chart').forEach((g) => g.items.forEach((i) => { if (i.t === 'text' && i.font === 'sans' && /^[1-9]{2,7}$/.test(i.str)) got.push(i.str); }));
        const want = []; for (let len = 2; len <= 7; len++) for (let s = 3; s <= 45; s++) want.push(...X.combos(len, s));
        eq(got.sort(), want.sort(), print + ' ' + trim);
      }));
    });
    await test('the combination tables: every sum once, with all its digits under it in one column on one page', () => {
      let pairs = 0; for (let len = 2; len <= 7; len++) for (let s = 3; s <= 45; s++) if (X.combos(len, s).length) pairs++;
      ['regular', 'large'].forEach((print) => trims.forEach((trim) => {
        const b = CX.layout.layoutBook(project(9, (q) => { q.book.print = print; q.book.trim = trim; }), {});
        let sums = 0;
        b.pages.filter((g) => g.kind === 'chart').forEach((g) => {
          const t = g.items.filter((i) => i.t === 'text'), heads = t.filter((i) => i.font === 'sansBold' && /^\d{1,2}$/.test(i.str));
          sums += heads.length;
          t.filter((i) => i.font === 'sans' && /^[1-9]{2,7}$/.test(i.str) && i.align !== 'center').forEach((i) => {
            // the table it is in starts at the last title above it; its column at the nearest sum to the left
            const top = Math.max(...t.filter((q) => /SQUARES/.test(q.str) && q.y < i.y).map((q) => q.y)), right = (q) => q.x + textWidth(q);
            const left = heads.filter((q) => q.y > top && q.y <= i.y + 0.01 && right(q) < i.x), col = Math.max(...left.map(right));
            const own = left.filter((q) => Math.abs(right(q) - col) < 1).sort((x, y) => y.y - x.y)[0];
            eq(+own.str, i.str.split('').reduce((a, d) => a + +d, 0), [print, trim, 'page ' + g.num, i.str].join(' '));
          });
        });
        eq(sums, pairs, print + ' ' + trim);
      }));
    });
    await test('a last page that is not full prints its puzzles bigger', () => {
      const p = project(11, (q) => { q.book.perPage = 4; q.plan.count = 20; }); P.todo(p).forEach((x) => P.makeOne(p, x));
      const b = CX.layout.layoutBook(p, {}), pz = b.pages.filter((g) => g.kind === 'puzzle'), full = pz.filter((g) => g.meta.puzzles.length === 4), one = pz.filter((g) => g.meta.puzzles.length === 1);
      eq([full.length, one.length], [4, 4]);
      ok(one.every((g) => g.meta.gridNum > full[0].meta.gridNum * 1.7), full[0].meta.gridNum + ' -> ' + one[0].meta.gridNum);
      pz.forEach((g) => { checkPage(g); ok(!clash(g), clash(g)); });
    });
    await test('a puzzle page shows every sum and nothing of the answer; its solution shows every digit', () => {
      const p = project(13, (q) => { q.book.solPer = 1; }), b = CX.layout.layoutBook(p, {});
      P.printed(p).forEach((x) => {
        const c = X.clues(x.data), want = []; Object.values(c).forEach((q) => { if (q.across) want.push(String(q.across)); if (q.down) want.push(String(q.down)); });
        const pg = b.pages[b.refs.pages[x.id] - 1], got = pg.items.filter((i) => i.t === 'text' && i.font === 'sansBold' && /^\d+$/.test(i.str)).map((i) => i.str);
        eq(got.sort(), want.sort(), 'sums of puzzle ' + x.no);
        eq(pg.items.filter((i) => i.t === 'text' && i.font === 'sans' && /^\d$/.test(i.str)).length, 0, 'answers on puzzle ' + x.no);
        eq(b.pages[b.refs.sol[x.id] - 1].items.filter((i) => i.t === 'text' && i.font === 'sans' && /^\d$/.test(i.str)).map((i) => i.str).join(''), x.data.grid.replace(/#/g, ''), 'solution ' + x.no);
      });
    });
    await test('large print on 8.5 x 11: every word and sum outside the solutions is 16 pt or more', () => {
      SIZES.slice(0, 3).forEach((size) => CX.layout.layoutBook(project(size, (q) => { q.book.print = 'large'; }), {}).pages.filter((pg) => pg.kind !== 'solutions').forEach((pg) => {
        // the digits in the little ornament are decoration
        pg.items.forEach((it) => { if (it.t === 'text' && it.ink !== 0.85) ok(it.size >= 15.99, size + ': ' + it.str + ' ' + it.size + ' on page ' + pg.num); });
      }));
    });
    await test('a sum in the text never breaks over two lines', () => {
      trims.forEach((trim) => CX.layout.layoutBook(project(9, (q) => { q.book.trim = trim; }), {}).pages.filter((g) => g.kind === 'how').forEach((g) => strs(g).forEach((s) => ok(!/[+=]$/.test(s.trim()) && !/^[+=]/.test(s.trim()), trim + ': ' + s))));
    });
    await test('solutions a page: the choice is kept, too many falls back to what fits, sums only from 7 pt', () => {
      const auto = CX.layout.layoutBook(project(13, (q) => { q.book.solPer = 0; }), {});
      eq(auto.sol.per, auto.sol.most);
      auto.sol.options.forEach((n) => {
        const b = CX.layout.layoutBook(project(13, (q) => { q.book.solPer = n; }), {}), sp = b.pages.filter((pg) => pg.kind === 'solutions');
        eq(b.sol.per, n); eq(sp.length, Math.ceil(12 / n));
        sp.forEach((pg) => { checkPage(pg); ok(!clash(pg), clash(pg)); });
        eq(sp[0].items.some((i) => i.ink === 0 && i.t === 'text'), b.sol.sums[n], 'sums at ' + n);
      });
      eq(CX.layout.layoutBook(project(13, (q) => { q.book.solPer = 20; }), {}).sol.per, auto.sol.most);
    });
    await test('pictures of single puzzles: one box for each puzzle and each solution, inside its page', () => {
      [1, 2].forEach((per) => {
        const book = CX.layout.layoutBook(project(9, (q) => { q.book.perPage = per; }), {}), clips = [];
        book.pages.forEach((pg) => (pg.meta.clips || []).forEach((c) => { clips.push(c.kind + c.no); ok(c.x >= pg.x0 - 0.6 && c.x + c.w <= pg.x1 + 0.6 && c.y >= pg.y0 - 0.6 && c.y + c.h <= pg.y1 + 0.6, 'clip outside page ' + pg.num); }));
        eq(new Set(clips).size, 24);
      });
    });
    await test('draft preview: a box for every puzzle still to make; print leaves them out', () => {
      const p = project(13); delete p.puzzles.p5;
      const all = (o) => CX.layout.layoutBook(p, o).pages.filter((pg) => pg.kind === 'puzzle').length;
      eq(all({ draft: true }), 12); eq(all({}), 11);
      const none = P.newProject(), b = CX.layout.layoutBook(none, { draft: true }); ok(b.pages.length > 100); b.pages.forEach(checkPage);
      ok(CX.layout.layoutBook(none, {}).pages.length < 24);
    });
    await test('a 500-puzzle large print book: laid out, the page limit flagged', () => {
      const p = P.newProject(); p.seed = 'big'; p.plan.count = 500; p.book.print = 'large'; p.book.author = 'X';
      const pool = project(11).puzzles, ids = Object.keys(pool);
      P.puzzles(p).forEach((x, i) => { p.puzzles[x.id] = Object.assign({}, pool[ids[i % ids.length]], { level: P.levelOf(p, x), spec: P.specKey(P.spec(p, x)) }); });
      const b = CX.layout.layoutBook(p, {}), it = CX.checklist.run(p, b).find((i) => i.label === 'Page count');
      eq(it.ok, b.pages.length <= 590); eq(b.refs.sol.p500, b.pages.length - 1);
    });
  },

  book: async () => {
    await test('plan: the share of each level; status follows the settings; printed puzzles are renumbered', () => {
      const p = project(11);
      eq(P.todo(p).length, 0); eq(P.levelCounts(p).map((x) => x.n), [3, 3, 3, 3]);
      p.plan.mix = { easy: 50, medium: 0, hard: 25, expert: 25 }; eq(P.levelCounts(p), [{ id: 'easy', n: 6 }, { id: 'hard', n: 3 }, { id: 'expert', n: 3 }]);
      eq(P.todo(p).map((x) => x.no), [4, 5, 6]);
      for (let c = 10; c < 60; c++) { p.plan.count = c; eq(P.levelCounts(p).reduce((s, x) => s + x.n, 0), c); }
      p.plan.count = 12; p.plan.level = 'hard'; eq(P.todo(p).length, 9); p.plan.size = 13; eq(P.todo(p).length, 12);
      const q = project(11); delete q.puzzles.p3;
      const pr = P.printed(q);
      eq(pr.length, 11); eq(pr[2].id, 'p4'); eq(pr[2].no, 3);
      eq(P.subtitleIdea(q), '11 Cross Sums Puzzles, Easy to Expert, with Combination Tables and Full Solutions');
      q.book.subtitle = '12 Brain Puzzles'; eq(P.bookSubtitle(q), '11 Brain Puzzles');
    });
    await test('plan: no puzzle twice in a book; new versions differ', () => {
      const p = project(9), fps = Object.values(p.puzzles).map((d) => d.fp), before = p.puzzles.p1.fp;
      eq(new Set(fps).size, fps.length); eq(P.keep(p, { id: 'p2' }, p.puzzles.p1, 0), null);
      P.makeOne(p, P.puzzles(p)[0], 1); ok(p.puzzles.p1.fp !== before);
    });
    await test('project file: saved and opened again, damaged puzzles dropped', () => {
      const p = project(9), back = P.normalize(JSON.parse(JSON.stringify(p)));
      eq(back.puzzles, p.puzzles); eq(back.plan, p.plan); eq(back.book, p.book);
      const bad = JSON.parse(JSON.stringify(p));
      bad.puzzles.p1.grid = bad.puzzles.p1.grid.replace(/\d/, '#'); bad.puzzles.p2.grid = 'x'; bad.puzzles.p4.level = 'expert'; bad.puzzles.zz = {};
      const n = P.normalize(bad);
      ok(!n.puzzles.p1 && !n.puzzles.p2 && !n.puzzles.p4 && !n.puzzles.zz && n.puzzles.p3);
      eq(P.normalize(null).plan.size, 11); eq(P.normalize({ book: { perPage: 40, clue: 'x', trim: 'x' } }).book, Object.assign(P.newProject().book, { perPage: 4 }));
      eq(P.normalize({ plan: { mix: { easy: 'x' } } }).plan.mix, P.newProject().plan.mix);
    });
    await test('page limits: KDP numbers per trim and paper', () => {
      eq([['8.5x11', 'white'], ['8.5x11', 'cream'], ['6x9', 'cream'], ['6x9', 'white'], ['8.25x8.25', 'white']].map((a) => CX.kdp.maxPages(a[0], a[1])), [590, 550, 776, 828, 800]);
    });
    await test('checklist: ready when everything is in', () => {
      const p = project(9, (q) => { q.plan.count = 20; });
      P.todo(p).forEach((x) => P.makeOne(p, x));
      const items = CX.checklist.run(p, CX.layout.layoutBook(p, {}));
      ok(CX.checklist.ready(items), items.filter((i) => !i.ok).map((i) => i.label + ': ' + i.detail).join('; '));
      p.book.author = ''; ok(!CX.checklist.ready(CX.checklist.run(p, CX.layout.layoutBook(p, {}))));
    });
    await test('PDF: the book and the cover at the exact sizes, fonts embedded, text real', async () => {
      const p = project(13), book = CX.layout.layoutBook(p, {}), cv = CX.cover.build(p, book.pages.length);
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kakuro-')), a = path.join(dir, 'book.pdf'), b = path.join(dir, 'cover.pdf');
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
  },

  cover: async () => {
    await test('every cover template, color and title: inside the sheet, front words inside the safe box, barcode clear', () => {
      ['8.5x11', '5x8'].forEach((trim) => ['', 'Large Print Kakuro Puzzles for Adults', 'Logic Grids'].forEach((title) => {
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
  }
};

(async () => {
  const [name, size, print] = part.split('-');
  if (!tests[name]) { console.log('no such part: ' + part); process.exit(1); }
  await tests[name](+size, print);
  console.log(passed + ' passed, ' + failed + ' failed');
  process.exit(failed ? 1 : 0);
})();
}
