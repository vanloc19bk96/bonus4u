/*
 * Number fill-in puzzles: a newspaper-style crossword grid whose answers are all numbers. Every
 * number is printed in a list under the grid, sorted by how many digits it has; the solver finds
 * where each one goes, across or down.
 *
 * A puzzle: {
 *   n, grid: n*n characters, a digit or '#' for a black square,
 *   start: [slot indexes already filled in], level,
 *   rounds (rounds of direct steps), cross (steps that needed a look at the crossing numbers)
 * }
 * Slots (the places for the numbers) and the list follow from the grid, so they are never stored.
 * Everything comes from the seed, so the same seed and settings always give the same puzzle.
 *
 * Rules every grid keeps: half-turn symmetry, all white squares connected, every white square in
 * one number across and one down, numbers of 3 to 9 digits, no number twice, none starting with 0.
 */
(function (root) {
  'use strict';
  var CX = root.CX = root.CX || {};
  var MIN_LEN = 3;

  // maxLen: the longest number; black: the share of black squares to aim for; most: the most
  // numbers in a puzzle (one very long list would make the print of the whole book smaller).
  var SIZES = [
    { n: 9, label: 'Small', most: 32, maxLen: 7, black: [0.14, 0.26], hint: 'Quick puzzles, good for two or three a page' },
    { n: 11, label: 'Medium', most: 46, maxLen: 7, black: [0.15, 0.26], hint: 'A short sitting, extra big squares' },
    { n: 13, label: 'Large', most: 62, maxLen: 8, black: [0.16, 0.26], hint: 'The classic size for one a page' },
    { n: 15, label: 'Extra large', most: 80, maxLen: 9, black: [0.17, 0.26], hint: 'A long sitting, the most numbers' }
  ];

  /*
   * The level is measured by solving the puzzle the way a person does (see rate).
   * cross: how many cross-checks the solve needs, [least, most] ([small boards], [the rest]).
   * compare: the most numbers a cross-check may have to weigh against each other.
   * digits: how many different digits carry most of the puzzle; fewer digits make the numbers
   * look more alike, so a known digit rules out less.
   */
  var LEVELS = [
    { id: 'easy', label: 'Easy', stars: 1, section: 'Easy Puzzles', digits: 10, small: [0, 0], cross: [0, 0], compare: 4,
      help: 'Follow the digits: each number you write leads straight to the next.' },
    { id: 'medium', label: 'Medium', stars: 2, section: 'Medium Puzzles', digits: 7, small: [1, 1], cross: [1, 2], compare: 5,
      help: 'The numbers look more alike. Now and then you have to check the numbers that cross.' },
    { id: 'hard', label: 'Hard', stars: 3, section: 'Hard Puzzles', digits: 5, small: [2, 9], cross: [3, 12], compare: 8,
      help: 'Many look-alike numbers. Check the crossing numbers again and again to find the next one.' }
  ];
  // The cross-checks a level allows. With no number filled in, the way in is a cross-check itself.
  function band(lv, n, start) {
    var b = n <= 9 ? lv.small : lv.cross, plus = start === 'none' ? 1 : 0;
    return [b[0] + plus, b[1] + plus];
  }

  function size(n) { return SIZES.filter(function (s) { return s.n === +n; })[0] || SIZES[2]; }
  function level(id) { return LEVELS.filter(function (l) { return l.id === id; })[0] || LEVELS[0]; }

  // ---------- the black squares ----------
  // The lengths of the white runs on both sides of cell (r, c), along the row and the column.
  function runsOk(b, n, i) {
    var r = Math.floor(i / n), c = i % n, k, a;
    function ok(len) { return len === 0 || len >= MIN_LEN; }
    for (a = 0, k = c - 1; k >= 0 && !b[r * n + k]; k--) a++;
    if (!ok(a)) return false;
    for (a = 0, k = c + 1; k < n && !b[r * n + k]; k++) a++;
    if (!ok(a)) return false;
    for (a = 0, k = r - 1; k >= 0 && !b[k * n + c]; k--) a++;
    if (!ok(a)) return false;
    for (a = 0, k = r + 1; k < n && !b[k * n + c]; k++) a++;
    return ok(a);
  }
  function slotsOf(black, n) {
    var out = [], d, r, c, s;
    for (d = 0; d < 2; d++) for (r = 0; r < n; r++) for (c = 0; c < n;) {
      var at = function (k) { return d ? k * n + r : r * n + k; };
      if (black[at(c)]) { c++; continue; }
      s = [];
      while (c < n && !black[at(c)]) { s.push(at(c)); c++; }
      out.push({ d: d, cells: s, len: s.length });
    }
    return out;
  }
  function connected(black, n) {
    var start = black.indexOf(0), seen = {}, stack = [start], count = 0, total = 0;
    black.forEach(function (v) { if (!v) total++; });
    seen[start] = 1;
    while (stack.length) {
      var i = stack.pop(), c = i % n;
      count++;
      [c > 0 ? i - 1 : -1, c < n - 1 ? i + 1 : -1, i - n, i + n].forEach(function (j) {
        if (j >= 0 && j < n * n && !black[j] && !seen[j]) { seen[j] = 1; stack.push(j); }
      });
    }
    return count === total;
  }

  /*
   * Black squares go in two at a time (a square and its half-turn partner), each time leaving
   * every run empty or at least 3 long, until no run is longer than the size allows.
   */
  function pattern(sz, rng) {
    var n = sz.n, N = n * n;
    for (var t = 0; t < 400; t++) {
      var b = [], i, count = 0, goal = N * (sz.black[0] + rng.next() * (sz.black[1] - sz.black[0]) * 0.6);
      for (i = 0; i < N; i++) b.push(0);
      var order = rng.shuffle(CX.util.range(0, N - 1));
      for (var pass = 0; pass < 3; pass++) for (var k = 0; k < N; k++) {
        i = order[k];
        var j = N - 1 - i;
        if (b[i]) continue;
        var r = Math.floor(i / n), c = i % n;
        if (count >= goal && !longRun(b, n, r, c, sz.maxLen)) continue;
        b[i] = b[j] = 1;
        if (runsOk(b, n, i) && runsOk(b, n, j) && !blob(b, n, i)) count += i === j ? 1 : 2; else b[i] = b[j] = 0;
      }
      if (count > N * sz.black[1]) continue;
      var slots = slotsOf(b, n);
      if (slots.length > sz.most || slots.some(function (s) { return s.len > sz.maxLen; }) || !connected(b, n) || mirrored(b, n)) continue;
      var lens = {};
      slots.forEach(function (s) { lens[s.len] = 1; });
      if (Object.keys(lens).length < 3) continue;
      return b;
    }
    return null;
  }
  // Is square (r, c) part of a run longer than max?
  function longRun(b, n, r, c, max) {
    var k, a = 1;
    for (k = c - 1; k >= 0 && !b[r * n + k]; k--) a++;
    for (k = c + 1; k < n && !b[r * n + k]; k++) a++;
    if (a > max) return true;
    for (a = 1, k = r - 1; k >= 0 && !b[k * n + c]; k--) a++;
    for (k = r + 1; k < n && !b[k * n + c]; k++) a++;
    return a > max;
  }
  // A solid 2 x 2 block of black squares around i looks like a hole in the page.
  function blob(b, n, i) {
    var r = Math.floor(i / n), c = i % n;
    for (var dr = -1; dr <= 0; dr++) for (var dc = -1; dc <= 0; dc++) {
      var r0 = r + dr, c0 = c + dc;
      if (r0 < 0 || c0 < 0 || r0 + 1 >= n || c0 + 1 >= n) continue;
      if (b[r0 * n + c0] && b[r0 * n + c0 + 1] && b[(r0 + 1) * n + c0] && b[(r0 + 1) * n + c0 + 1]) return true;
    }
    return false;
  }
  // The same pattern with rows and columns swapped would allow a second answer.
  function mirrored(b, n) {
    for (var r = 0; r < n; r++) for (var c = 0; c < r; c++) if (b[r * n + c] !== b[c * n + r]) return false;
    return true;
  }

  // ---------- the digits ----------
  var AVOID = { '666': 1, '1488': 1 };
  function fillDigits(black, slots, lv, rng) {
    var bag = [], ds = rng.shuffle([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]), first = {}, g, t;
    ds.forEach(function (d, i) { var w = i < lv.digits ? 6 : 1; while (w--) bag.push(d); });
    slots.forEach(function (s) { first[s.cells[0]] = 1; });
    function draw(i) { var d; do d = rng.pick(bag); while (first[i] && !d); return String(d); }
    g = black.map(function (b, i) { return b ? '#' : draw(i); });
    // numbers that come twice, or are one digit over and over, get other digits
    for (t = 0; t < 200; t++) {
      var seen = {}, bad = slots.filter(function (s) {
        var w = word(g, s), twice = seen[w] || AVOID[w] || /^(\d)\1+$/.test(w);
        seen[w] = 1;
        return twice;
      });
      if (!bad.length) return g.join('');
      bad.forEach(function (s) { var i = rng.pick(s.cells); g[i] = draw(i); });
    }
    return null;
  }
  function word(g, s) { var w = ''; for (var k = 0; k < s.cells.length; k++) w += g[s.cells[k]]; return w; }

  // ---------- the parts of a finished puzzle ----------
  function slots(pz) { return slotsOf(String(pz.grid).split('').map(function (c) { return c === '#' ? 1 : 0; }), pz.n); }
  // [{ word, slot (its index), len, start (already in the grid) }] in slot order
  function entries(pz) {
    return slots(pz).map(function (s, i) { return { word: word(pz.grid, s), slot: i, len: s.len, start: pz.start.indexOf(i) >= 0 }; });
  }
  // The list as printed: [{ len, items: [{ word, start }] }], short numbers first, each group in order.
  function lists(pz) {
    var by = {};
    entries(pz).forEach(function (e) { (by[e.len] = by[e.len] || []).push(e); });
    return Object.keys(by).map(Number).sort(function (a, b) { return a - b; }).map(function (len) {
      return { len: len, items: by[len].sort(function (a, b) { return a.word < b.word ? -1 : 1; }) };
    });
  }
  // The squares already filled in at the start.
  function startCells(pz) {
    var ss = slots(pz), out = {};
    pz.start.forEach(function (i) { ss[i].cells.forEach(function (c) { out[c] = 1; }); });
    return out;
  }

  // ---------- solving it the way a person does ----------
  /*
   * Direct step: an empty place that only one unused number still fits, or an unused number that
   * fits only one place. Cross-check: among the few numbers that fit a place, all but one clash
   * with every number that could go across it. Both are certain, so a puzzle solved by them alone
   * has one answer only. Each round does every direct step in sight; a cross-check is made one at
   * a time, the easiest first, and only when no direct step is left.
   * Returns { solved, rounds, cross, hardest (most numbers compared in one cross-check) }.
   */
  function rate(ss, words, crossOf, start, o) {
    var S = ss.length, known = {}, done = [], used = [], by = {}, left = S, rounds = 0, cross = 0, hardest = 0, i;
    for (i = 0; i < S; i++) { done.push(false); used.push(false); (by[ss[i].len] = by[ss[i].len] || []).push(i); }
    function put(s, w) {
      done[s] = true; used[w] = true; left--;
      for (var k = 0; k < ss[s].len; k++) known[ss[s].cells[k]] = words[w].charCodeAt(k);
    }
    start.forEach(function (s) { put(s, s); });
    var cand = [];
    function candidates() {
      for (var s = 0; s < S; s++) {
        if (done[s]) { cand[s] = null; continue; }
        var cs = ss[s].cells, out = [], list = by[ss[s].len];
        next: for (var j = 0; j < list.length; j++) {
          var w = list[j];
          if (used[w]) continue;
          for (var k = 0; k < cs.length; k++) { var d = known[cs[k]]; if (d && d !== words[w].charCodeAt(k)) continue next; }
          out.push(w);
        }
        cand[s] = out;
      }
    }
    function direct(list) {
      var put1 = [], fits = {}, s, j;
      for (s = 0; s < S; s++) if (list[s]) {
        if (!list[s].length) return null;
        if (list[s].length === 1) put1.push([s, list[s][0]]);
        for (j = 0; j < list[s].length; j++) fits[list[s][j]] = fits[list[s][j]] == null ? s : -1;
      }
      Object.keys(fits).forEach(function (w) { if (fits[w] >= 0 && list[fits[w]].length > 1) put1.push([fits[w], +w]); });
      return put1;
    }
    while (left) {
      candidates();
      var now = direct(cand);
      if (!now) return { solved: false, rounds: rounds, cross: cross, hardest: hardest, left: left };
      if (now.length) {
        rounds++;
        now.forEach(function (x) { if (!done[x[0]] && !used[x[1]]) put(x[0], x[1]); });
        continue;
      }
      if (cross >= o.maxCross) break;
      // the digits each open place could have in each of its squares
      var can = cand.map(function (list, s) {
        if (!list) return null;
        return ss[s].cells.map(function (c, k) { var m = 0; for (var j = 0; j < list.length; j++) m |= 1 << (words[list[j]].charCodeAt(k) - 48); return m; });
      });
      var best = null;
      for (var s = 0; s < S; s++) {
        var list = cand[s];
        if (!list || list.length > o.maxCompare || (best && list.length >= best.n)) continue;
        var ok = list.filter(function (w) {
          for (var k = 0; k < ss[s].len; k++) {
            var x = crossOf[ss[s].cells[k]][1 - ss[s].d];
            if (can[x[0]] && !(can[x[0]][x[1]] & (1 << (words[w].charCodeAt(k) - 48)))) return false;
          }
          return true;
        });
        if (!ok.length) return { solved: false, rounds: rounds, cross: cross, hardest: hardest, left: left };
        if (ok.length === 1) best = { s: s, w: ok[0], n: list.length };
      }
      if (!best) break;
      cross++; hardest = Math.max(hardest, best.n);
      put(best.s, best.w);
    }
    return { solved: !left, rounds: rounds, cross: cross, hardest: hardest, left: left };
  }
  // For every white square: [[slot across, position], [slot down, position]].
  function crossings(ss) {
    var out = {};
    ss.forEach(function (s, i) { s.cells.forEach(function (c, k) { (out[c] = out[c] || [])[s.d] = [i, k]; }); });
    return out;
  }

  // ---------- making one ----------
  var WANT = 5;        // puzzles of the right level to choose from
  /*
   * spec: { n, level, start ('number': one number filled in | 'none'), seed, stage (0 to 1: where
   * in its level the puzzle should stand), near (instead of stage: the effort to come close to) }. Grids are made until a few have the right level; the
   * one whose solve is as long as the stage asks for is kept. Returns the puzzle, or null.
   */
  function puzzle(spec) {
    var sz = size(spec.n), lv = level(spec.level), n = sz.n, rng = CX.util.makeRng('fill|' + spec.seed + '|' + n + '|' + lv.id + '|' + spec.start);
    var bd = band(lv, n, spec.start), found = [], want = spec.near == null ? WANT : WANT * 3;
    for (var t = 0; t < 160 && found.length < want; t++) {
      if (found.length && t > 90) break;
      var b = pattern(sz, rng);
      if (!b) continue;
      var ss = slotsOf(b, n), g = fillDigits(b, ss, lv, rng);
      if (!g) continue;
      var words = ss.map(function (s) { return word(g, s); }), co = crossings(ss), best = null;
      var starts = spec.start === 'none' ? [[]] : rng.shuffle(CX.util.range(0, ss.length - 1)).slice(0, 14).map(function (i) { return [i]; });
      for (var k = 0; k < starts.length && !best; k++) {
        var r = rate(ss, words, co, starts[k], { maxCross: bd[1], maxCompare: lv.compare });
        if (r.solved && r.cross >= bd[0]) best = { n: n, grid: g, start: starts[k], level: lv.id, rounds: r.rounds, cross: r.cross };
      }
      if (best) found.push(best);
    }
    if (!found.length) return null;
    if (spec.near != null) return found.sort(function (x, y) { return Math.abs(effort(x) - spec.near) - Math.abs(effort(y) - spec.near); })[0];
    found.sort(function (x, y) { return effort(x) - effort(y); });
    return found[Math.round((spec.stage == null ? 0.5 : spec.stage) * (found.length - 1))];
  }
  // How long the solve is: the number the puzzles of a level are put in order by.
  function effort(pz) { return pz.rounds + pz.cross * 4; }

  // What is wrong with a puzzle (from a file, or fresh): [] when everything holds.
  function check(pz) {
    if (!pz || typeof pz !== 'object') return ['no puzzle'];
    var n = pz.n, g = pz.grid, bad = [];
    if (!SIZES.some(function (s) { return s.n === n; }) || typeof g !== 'string' || g.length !== n * n || !/^[0-9#]+$/.test(g)) return ['no grid'];
    if (!Array.isArray(pz.start)) return ['no start'];
    var ss = slots(pz), words = ss.map(function (s) { return word(g, s); }), seen = {};
    if (!ss.length || pz.start.some(function (i) { return !(i >= 0 && i < ss.length && i === Math.floor(i)); })) return ['a start that is not in the grid'];
    for (var i = 0; i < g.length; i++) if ((g[i] === '#') !== (g[g.length - 1 - i] === '#')) { bad.push('not symmetrical'); break; }
    ss.forEach(function (s, k) {
      if (s.len < MIN_LEN || s.len > 9) bad.push('a number of ' + s.len + ' digits');
      if (words[k][0] === '0') bad.push('a number that starts with 0');
      if (seen[words[k]]) bad.push('the number ' + words[k] + ' twice');
      seen[words[k]] = 1;
    });
    if (bad.length) return bad;
    if (!rate(ss, words, crossings(ss), pz.start, { maxCross: 99, maxCompare: 12 }).solved) bad.push('needs guessing');
    return bad;
  }
  // The same grid, or the same grid turned around its diagonal, is the same puzzle.
  function fingerprint(pz) {
    var n = pz.n, t = '';
    for (var r = 0; r < n; r++) for (var c = 0; c < n; c++) t += pz.grid[c * n + r];
    return CX.util.hashHex(n + '|' + (t < pz.grid ? t : pz.grid));
  }

  /*
   * Counts the answers by trying everything (up to limit), with none of the solving steps above:
   * the proof the tests hold the engine to. -1: gave up after maxNodes.
   */
  function countAnswers(pz, limit, maxNodes) {
    var ss = slots(pz), words = ss.map(function (s) { return word(pz.grid, s); }), known = [], done = [], used = [], by = {}, found = 0, nodes = 0;
    ss.forEach(function (s, i) { (by[s.len] = by[s.len] || []).push(i); });
    pz.start.forEach(function (i) { done[i] = used[i] = true; ss[i].cells.forEach(function (c, k) { known[c] = words[i][k]; }); });
    function options(s) {
      return by[ss[s].len].filter(function (w) { return !used[w] && ss[s].cells.every(function (c, k) { return !known[c] || known[c] === words[w][k]; }); });
    }
    (function go() {
      if (found >= limit || (maxNodes && ++nodes > maxNodes)) return;
      var at = -1, opt = null;
      for (var s = 0; s < ss.length; s++) if (!done[s]) {
        var o = options(s);
        if (!opt || o.length < opt.length) { at = s; opt = o; if (o.length < 2) break; }
      }
      if (at < 0) { found++; return; }
      done[at] = true;
      opt.forEach(function (w) {
        var put = [];
        ss[at].cells.forEach(function (c, k) { if (!known[c]) { known[c] = words[w][k]; put.push(c); } });
        used[w] = true;
        go();
        used[w] = false;
        put.forEach(function (c) { known[c] = undefined; });
      });
      done[at] = false;
    })();
    return maxNodes && nodes > maxNodes ? -1 : found;
  }

  CX.fill = {
    SIZES: SIZES, LEVELS: LEVELS, size: size, level: level, band: band, puzzle: puzzle, effort: effort, check: check, fingerprint: fingerprint, countAnswers: countAnswers,
    slots: slots, entries: entries, lists: lists, startCells: startCells, crossings: crossings, rate: rate
  };
})(typeof window !== 'undefined' ? window : globalThis);
