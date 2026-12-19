/*
 * Kakuro: the sizes and levels, the solver, and the maker of puzzles.
 *
 * A puzzle is { n, grid, level, rounds, tries }: grid is n x n characters, '#' for a clue square and
 * the answer's digit for a white one. Row 0 and column 0 hold clues only. The clues are never
 * stored: they are the sums of the runs, so they always agree with the answer.
 *
 * The solver works the way a person does. Every run keeps the sets of digits that can still make
 * its sum (its combinations), and every square the digits that fit both its runs:
 *   1 easy    the combinations, the squares where two runs cross, and crossing off used digits
 *   2 medium  also the only square left in a run for a digit the sum cannot do without
 *   3 hard    also pairs and triples: a digit stays in a square only when the whole run can be filled with it
 *   4 expert  also "what if": no single run says more, so try a digit, follow it, and cross it out
 *             when it goes wrong
 * The level of a puzzle is the first of these that solves it. Levels 1 to 3 need no trying at all.
 *
 * The maker fills a pattern with digits, then changes one square after another, each time the
 * change that leaves the solver of the wanted level the fewest open squares, until none is open.
 * A puzzle the solver finishes has one answer only. No clock is used, so a seed always gives the
 * same puzzle. The whole file lives in one function, so it can also run in a worker (ui/pool.js).
 */
(function (root) {
  'use strict';
  var CX = root.CX = root.CX || {};

  function KakuroEngine() {
    'use strict';
    var ALL = 511, MOST_TRIES = 8;   // an expert puzzle never needs more tries than that
    // white: the share of white squares inside the grid; run: the longest run, by level.
    var SIZES = [
      { n: 9, label: 'Small', hint: 'Quick puzzles, good for two or more a page' },
      { n: 11, label: 'Medium', hint: 'The classic size, big squares' },
      { n: 13, label: 'Large', hint: 'A longer sitting' },
      { n: 15, label: 'Extra large', hint: 'For fans: the biggest grid' }
    ];
    var LEVELS = [
      { id: 'easy', label: 'Easy', stars: 1, tech: 1, section: 'Easy Puzzles', white: [0.52, 0.64], run: 5,
        help: 'Short sums with few combinations. Look where two sums cross, and rule out the digits you have used.' },
      { id: 'medium', label: 'Medium', stars: 2, tech: 2, section: 'Medium Puzzles', white: [0.54, 0.67], run: 6,
        help: 'Now and then you must find the only square of a sum that can hold a digit.' },
      { id: 'hard', label: 'Hard', stars: 3, tech: 3, section: 'Hard Puzzles', white: [0.56, 0.69], run: 7,
        help: 'Longer sums. Watch for pairs of squares that use up two digits between them.' },
      { id: 'expert', label: 'Expert', stars: 4, tech: 4, section: 'Expert Puzzles', white: [0.57, 0.71], run: 8,
        help: 'Sometimes you must ask “what if?”: try a digit, follow it, and rule it out.' }
    ];
    function size(n) { return SIZES.filter(function (s) { return s.n === +n; })[0] || SIZES[1]; }
    function level(id) { return LEVELS.filter(function (l) { return l.id === id; })[0] || LEVELS[0]; }

    // ---------- digits and combinations ----------
    var BITS = new Uint8Array(512), SUM = new Uint8Array(512), DIGIT = new Uint8Array(512), COMBOS = [];
    (function () {
      var m, d, l, s;
      for (l = 0; l <= 9; l++) { COMBOS[l] = []; for (s = 0; s <= 45; s++) COMBOS[l][s] = []; }
      for (d = 1; d <= 9; d++) DIGIT[1 << (d - 1)] = d;
      for (m = 1; m < 512; m++) {
        for (d = 1; d <= 9; d++) if (m & (1 << (d - 1))) { BITS[m]++; SUM[m] += d; }
        COMBOS[BITS[m]][SUM[m]].push(m);
      }
    })();
    function digitsOf(m) { var s = ''; for (var d = 1; d <= 9; d++) if (m & (1 << (d - 1))) s += d; return s; }
    // The sets of len different digits that add up to sum, as strings: combos(3, 7) = ['124'].
    function combos(len, sum) { return (COMBOS[len] && COMBOS[len][sum] || []).map(digitsOf).sort(); }

    // ---------- random numbers ----------
    function rngOf(seed) {
      var h = 0x811c9dc5, s = String(seed);
      for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
      var a = h | 0;
      return function () {
        a = (a + 0x6D2B79F5) | 0;
        var t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      };
    }
    function shuffle(a, rng) { for (var i = a.length - 1; i > 0; i--) { var j = (rng() * (i + 1)) | 0, t = a[i]; a[i] = a[j]; a[j] = t; } return a; }

    // ---------- the pattern: which squares are white ----------
    /*
     * Random clue squares in half-turn symmetry, then repairs until every run has 2 to max squares
     * and all white squares hang together. Returns the pattern (1 = white) or null.
     */
    function pattern(n, share, max, rng) {
      var N = n * n, g = new Uint8Array(N), m = n - 1, inner = m * m, r, c, i;
      function block(k) { g[k] = 0; g[(n - Math.floor(k / n)) * n + (n - k % n)] = 0; }
      for (r = 1; r < n; r++) for (c = 1; c < n; c++) g[r * n + c] = 1;
      for (var left = Math.round(share * inner), t = 0; left > 0 && t < inner * 20; t++) {
        i = (1 + (rng() * m | 0)) * n + 1 + (rng() * m | 0);
        if (!g[i]) continue;
        // a new clue square must not cut off a run of one square
        if (lonely(g, n, i) && rng() < 0.95) continue;
        block(i); left -= 2;
      }
      for (var pass = 0; pass < 40; pass++) {
        var bad = false;
        for (var d = 0; d < 2; d++) for (var a = 1; a < n; a++) {
          var from = 0;
          for (var b = 1; b <= n; b++) {
            var white = b < n && g[d ? b * n + a : a * n + b];
            if (white) { if (!from) from = b; continue; }
            if (!from) continue;
            var len = b - from, at = len === 1 ? from : len > max ? from + 2 + (rng() * (len - 4) | 0) : 0;
            if (at) { block(d ? at * n + a : a * n + at); bad = true; }
            from = 0;
          }
        }
        if (bad) continue;
        var cut = islands(g, n);
        if (!cut.length) return g;
        cut.forEach(block);
      }
      return null;
    }
    // Would a clue square at i leave a neighbor alone in its run?
    function lonely(g, n, i) {
      function w(k) { return k % n > 0 && k >= n && k < n * n && g[k] === 1; }
      var r = i % n < n - 1, d = i < n * n - n;
      return (w(i - 1) && !w(i - 2)) || (r && w(i + 1) && !(i % n < n - 2 && w(i + 2))) || (w(i - n) && !w(i - 2 * n)) || (d && w(i + n) && !w(i + 2 * n));
    }
    function whites(g) { var k = 0; for (var i = 0; i < g.length; i++) k += g[i]; return k; }
    // The white squares outside the biggest connected part.
    function islands(g, n) {
      var part = new Int16Array(g.length), sizes = [0], id = 0;
      for (var i = 0; i < g.length; i++) {
        if (!g[i] || part[i]) continue;
        part[i] = ++id; sizes[id] = 0;
        for (var todo = [i]; todo.length;) {
          var k = todo.pop(); sizes[id]++;
          [k % n ? k - 1 : -1, k % n < n - 1 ? k + 1 : -1, k - n, k + n].forEach(function (q) { if (q >= 0 && q < g.length && g[q] && !part[q]) { part[q] = id; todo.push(q); } });
        }
      }
      var big = sizes.indexOf(Math.max.apply(null, sizes)), out = [];
      for (i = 0; i < g.length; i++) if (g[i] && part[i] !== big) out.push(i);
      return out;
    }

    // ---------- the model: runs over white squares ----------
    // { n, cells: [square], runs: [{ cells: [white index], len, sum, at: the clue's square, down }], of: the two runs of a white square }
    function model(g, n) {
      var idx = new Int16Array(n * n).fill(-1), cells = [], runs = [], i;
      for (i = 0; i < n * n; i++) if (g[i]) { idx[i] = cells.length; cells.push(i); }
      var of = new Int16Array(cells.length * 2).fill(-1);
      for (var d = 0; d < 2; d++) for (var a = 0; a < n; a++) {
        var run = null;
        for (var b = 0; b < n; b++) {
          var k = d ? b * n + a : a * n + b;
          if (!g[k]) { run = null; continue; }
          if (!run) { run = { cells: [], len: 0, sum: 0, at: d ? k - n : k - 1, down: d === 1 }; runs.push(run); }
          of[idx[k] * 2 + d] = runs.length - 1;
          run.cells.push(idx[k]); run.len++;
        }
      }
      return { n: n, cells: cells, runs: runs, of: of, queue: new Int32Array(runs.length + 1), inQ: new Uint8Array(runs.length) };
    }
    function sums(M, val) { M.runs.forEach(function (r) { r.sum = 0; for (var i = 0; i < r.len; i++) r.sum += val[r.cells[i]]; }); }

    // ---------- the solver ----------
    /*
     * All the ways to fill run ri at once: keeps a digit in a square only when some full filling of
     * the run, with its sum and no digit twice, has it there. This is everything one run can tell
     * (pairs, triples and more). Sets of used digits are walked forward square by square, then back
     * from the sets that make the sum. Returns the digits each square keeps in KEEP; false when the
     * run cannot be filled.
     */
    var KEEP = new Uint16Array(9), seen = new Int32Array(512), good = new Int32Array(512), stamp = 0;
    var LAYER = []; for (var li = 0; li < 10; li++) LAYER.push(new Uint16Array(512));
    var COUNT = new Int32Array(10);
    function fillings(run, cand, can) {
      var cells = run.cells, len = run.len, i, k, b, m, free;
      stamp++;
      LAYER[0][0] = 0; COUNT[0] = 1;
      for (i = 0; i < len; i++) {
        COUNT[i + 1] = 0;
        for (k = 0; k < COUNT[i]; k++) {
          m = LAYER[i][k];
          for (free = cand[cells[i]] & can & ~m; free; free &= free - 1) {
            b = m | (free & -free);
            if (seen[b] !== stamp && SUM[b] <= run.sum) { seen[b] = stamp; LAYER[i + 1][COUNT[i + 1]++] = b; }
          }
        }
      }
      var any = false;
      for (k = 0; k < COUNT[len]; k++) if (SUM[LAYER[len][k]] === run.sum) { good[LAYER[len][k]] = stamp; any = true; }
      if (!any) return false;
      for (i = len - 1; i >= 0; i--) {
        KEEP[i] = 0;
        for (k = 0; k < COUNT[i]; k++) {
          m = LAYER[i][k];
          for (free = cand[cells[i]] & can & ~m; free; free &= free - 1) if (good[m | (free & -free)] === stamp) { KEEP[i] |= free & -free; good[m] = stamp; }
        }
      }
      return true;
    }

    /*
     * Crosses off what cannot be, with the steps of tech (1, 2, 3), until nothing changes. cand:
     * the digits left per white square, as bits; start: the runs to look at first (default all).
     * Returns false when a run or a square has nothing left.
     */
    function propagate(M, cand, tech, start) {
      var runs = M.runs, of = M.of, Q = M.queue, inQ = M.inQ, cap = Q.length, head = 0, tail = 0, i, ok = true;
      function push(r) { if (!inQ[r]) { inQ[r] = 1; Q[tail] = r; tail = (tail + 1) % cap; } }
      inQ.fill(0);
      if (start) for (i = 0; i < start.length; i++) push(start[i]); else for (i = 0; i < runs.length; i++) push(i);
      while (head !== tail) {
        var ri = Q[head]; head = (head + 1) % cap; inQ[ri] = 0;
        if (!look(M, cand, tech, ri, push)) { ok = false; break; }
      }
      return ok;
    }
    // One look at run ri; changed squares put their crossing runs (and this one) back on the list.
    function look(M, cand, tech, ri, push) {
      var run = M.runs[ri], cells = run.cells, len = run.len, list = COMBOS[len][run.sum], of = M.of, i, j, c, v, b;
      var any = 0, fixed = 0, can = 0, must = ALL;
      for (i = 0; i < len; i++) { v = cand[cells[i]]; any |= v; if (!(v & (v - 1))) { if (fixed & v) return false; fixed |= v; } }
      for (j = 0; j < list.length; j++) {
        var m = list[j];
        if ((m & ~any) || (fixed & ~m)) continue;
        for (i = 0; i < len; i++) if (!(cand[cells[i]] & m)) break;
        if (i < len) continue;
        can |= m; must &= m;
      }
      if (!can) return false;
      var again = false;
      for (i = 0; i < len; i++) {
        c = cells[i]; v = cand[c];
        var nv = v & can;
        if (v & (v - 1)) nv &= ~fixed;
        if (!nv) return false;
        if (nv !== v) { cand[c] = nv; push(of[c * 2]); push(of[c * 2 + 1]); again = true; }
      }
      // level 3 looks at the whole run at once; that finds the only squares of level 2 as well
      if (tech > 2 && !again) {
        if (!fillings(run, cand, can)) return false;
        for (i = 0; i < len; i++) { c = cells[i]; if (KEEP[i] !== cand[c]) { cand[c] = KEEP[i]; push(of[c * 2]); push(of[c * 2 + 1]); } }
      } else if (tech > 1 && !again) for (b = 1; b <= 256; b <<= 1) {
        if (!(must & b)) continue;
        var count = 0, at = 0;
        for (i = 0; i < len; i++) if (cand[cells[i]] & b) { count++; at = cells[i]; }
        if (!count) return false;
        if (count === 1 && cand[at] !== b) { cand[at] = b; push(of[at * 2]); push(of[at * 2 + 1]); }
      }
      return true;
    }
    function fresh(M) { return new Uint16Array(M.cells.length).fill(ALL); }
    function openOf(cand) { var s = 0; for (var i = 0; i < cand.length; i++) s += BITS[cand[i]] - 1; return s; }

    /*
     * Counts the answers up to limit, by trying digits where the steps of level 3 stop. out.tries:
     * how many squares had to be tried; out.over: gave up after out.max of them (the count is then
     * not to be trusted).
     */
    function count(M, limit, out, cand, start) {
      cand = cand || fresh(M);
      if (!propagate(M, cand, 3, start)) return 0;
      var at = -1, best = 10, i;
      for (i = 0; i < cand.length; i++) { var p = BITS[cand[i]]; if (p > 1 && p < best) { best = p; at = i; if (p === 2) break; } }
      if (at < 0) return 1;
      if (++out.tries > out.max) { out.over = true; return limit; }
      var total = 0;
      for (var b = 1; b <= 256 && total < limit; b <<= 1) {
        if (!(cand[at] & b)) continue;
        var next = cand.slice(); next[at] = b;
        total += count(M, limit - total, out, next, [M.of[at * 2], M.of[at * 2 + 1]]);
      }
      return total;
    }

    // How a person solves it: { tech: 1 to 4, rounds: times through the whole grid, tries }, or null (no single answer).
    function rate(M) {
      for (var tech = 1; tech <= 3; tech++) {
        var cand = fresh(M);
        if (propagate(M, cand, tech) && !openOf(cand)) return { tech: tech, rounds: rounds(M, tech), tries: 0 };
      }
      var out = { tries: 0, max: 400, over: false };
      if (count(M, 2, out) !== 1 || out.over) return null;
      return { tech: 4, rounds: rounds(M, 3), tries: out.tries };
    }
    // Looks at every run once a round, until a round changes nothing.
    function rounds(M, tech) {
      var cand = fresh(M), k = 0, before;
      do { before = openOf(cand); for (var r = 0; r < M.runs.length; r++) look(M, cand, tech, r, function () {}); k++; } while (openOf(cand) !== before && k < 99);
      return k - 1;
    }

    // ---------- the maker ----------
    // Digits for every white square, no digit twice in a run. Each run leans to low or high digits: extreme sums have few combinations.
    function fill(M, rng) {
      var N = M.cells.length, val = new Uint8Array(N), used = new Uint16Array(M.runs.length), steps = 0;
      var lean = M.runs.map(function () { var u = rng(); return u < 0.42 ? -1 : u < 0.84 ? 1 : 0; });
      function go(left) {
        if (!left) return true;
        if (++steps > 4000) return false;
        var at = -1, best = 10, i, m;
        for (i = 0; i < N; i++) if (!val[i]) { m = BITS[ALL & ~used[M.of[i * 2]] & ~used[M.of[i * 2 + 1]]]; if (m < best) { best = m; at = i; if (m < 2) break; } }
        if (!best) return false;
        var a = M.of[at * 2], d = M.of[at * 2 + 1], list = [], w = lean[a] + lean[d];
        for (var v = 1; v <= 9; v++) if (!((used[a] | used[d]) & (1 << (v - 1)))) list.push(v);
        shuffle(list, rng);
        if (w) list.sort(function (x, y) { return w > 0 ? y - x : x - y; });
        for (i = 0; i < list.length; i++) {
          var b = 1 << (list[i] - 1);
          val[at] = list[i]; used[a] |= b; used[d] |= b;
          if (go(left - 1)) return true;
          val[at] = 0; used[a] &= ~b; used[d] &= ~b;
        }
        return false;
      }
      return go(N) ? val : null;
    }

    // Changes digits one at a time until the solver of this level has no open square left.
    function settle(M, val, tech, rng, steps) {
      var used = new Uint16Array(M.runs.length), of = M.of, cand = fresh(M), N = val.length, i, last = -1;
      function bit(c) { return 1 << (val[c] - 1); }
      function set(c, d) {
        var a = M.runs[of[c * 2]], b = M.runs[of[c * 2 + 1]], x = bit(c), y = 1 << (d - 1);
        a.sum += d - val[c]; b.sum += d - val[c];
        used[of[c * 2]] ^= x ^ y; used[of[c * 2 + 1]] ^= x ^ y;
        val[c] = d;
      }
      function score() { cand.fill(ALL); return propagate(M, cand, tech) ? openOf(cand) : 1e6; }
      sums(M, val);
      for (i = 0; i < N; i++) { used[of[i * 2]] |= bit(i); used[of[i * 2 + 1]] |= bit(i); }
      // one answer, found with a few tries at most
      function single() { var out = { tries: 0, max: MOST_TRIES, over: false }; return count(M, 2, out) === 1 && !out.over; }
      // an expert puzzle that came out too easy: change single digits until it needs a try
      function loosen() {
        for (var k = 0; k < 60; k++) {
          var c = (rng() * N) | 0, d = 1 + (rng() * 9 | 0), old = val[c];
          if ((used[of[c * 2]] | used[of[c * 2 + 1]]) & (1 << (d - 1))) continue;
          set(c, d);
          var left = score();
          if (left > 0 && left < 1e6 && single()) return true;
          set(c, old);
        }
        return false;
      }
      var goal = tech > 3 ? Math.round(N * 0.25) : 0, bestEver = 1e9, stuck = 0;
      for (var s = 0; s < steps; s++) {
        var now = score();
        if (now === 0) return tech < 4 || loosen();
        if (tech > 3 && now <= goal && single()) return true;
        if (now < bestEver) { bestEver = now; stuck = 0; } else if (++stuck > 45) return false;
        var open = [];
        for (i = 0; i < N; i++) if (cand[i] & (cand[i] - 1)) open.push(i);
        var best = 1e9, move = null;
        for (var t = 0; t < 4; t++) {
          var c = open[(rng() * open.length) | 0], old = val[c], free = ALL & ~used[of[c * 2]] & ~used[of[c * 2 + 1]];
          if (c === last) continue;
          for (var d = 1; d <= 9; d++) if (free & (1 << (d - 1))) { set(c, d); var sc = score(); if (sc < best) { best = sc; move = [c, d]; } }
          set(c, old);
        }
        if (!move) continue;
        set(move[0], move[1]); last = move[0];
      }
      return false;
    }

    function encode(M, val) { var g = new Array(M.n * M.n).fill('#'); M.cells.forEach(function (k, i) { g[k] = String(val[i]); }); return g.join(''); }

    /*
     * A puzzle for { n, level, seed }, or null. near: the effort to come close to (a new version
     * keeps its place in the book). Its level is exactly the one asked for.
     */
    function puzzle(spec) {
      var sz = size(spec.n), lv = level(spec.level), rng = rngOf(spec.seed), best = null, found = 0;
      for (var t = 0; t < 400; t++) {
        var g = null, inner = (sz.n - 1) * (sz.n - 1);
        // patterns are quick: draw until one has the level's share of white squares
        for (var q = 0; q < 300 && !g; q++) {
          g = pattern(sz.n, 0.2 + rng() * 0.2, lv.run, rng);
          if (g) { var w = whites(g) / inner; if (w < lv.white[0] || w > lv.white[1]) g = null; }
        }
        if (!g) continue;
        var M = model(g, sz.n), val = fill(M, rng);
        if (!val || !settle(M, val, lv.tech, rng, 160)) continue;
        var r = rate(M);
        if (!r || r.tech !== lv.tech) continue;
        var pz = { n: sz.n, grid: encode(M, val), level: lv.id, rounds: r.rounds, tries: r.tries };
        if (spec.near == null) return pz;
        if (!best || Math.abs(effort(pz) - spec.near) < Math.abs(effort(best) - spec.near)) best = pz;
        if (Math.abs(effort(best) - spec.near) <= 1 || ++found >= 6) return best;
      }
      return best;
    }
    // How long the solve is, to put the puzzles of a level in order.
    function effort(pz) { return pz.rounds + pz.tries * 2; }

    // ---------- reading a puzzle ----------
    function modelOf(pz) {
      var g = new Uint8Array(pz.n * pz.n), val = [];
      for (var i = 0; i < g.length; i++) if (pz.grid[i] !== '#') { g[i] = 1; val.push(+pz.grid[i]); }
      var M = model(g, pz.n);
      sums(M, val);
      return M;
    }
    // The clues by square: { square: { across, down } } (0: none).
    function clues(pz) {
      var out = {};
      modelOf(pz).runs.forEach(function (r) { var c = out[r.at] = out[r.at] || { across: 0, down: 0 }; c[r.down ? 'down' : 'across'] = r.sum; });
      return out;
    }
    // What is wrong with a puzzle (from a project file): [] when it is sound, has one answer and the level it says.
    function check(pz) {
      if (!pz || typeof pz !== 'object') return ['no puzzle'];
      var n = pz.n, g = pz.grid, k;
      if (!SIZES.some(function (s) { return s.n === n; }) || typeof g !== 'string' || g.length !== n * n || !/^[1-9#]+$/.test(g)) return ['no grid'];
      for (k = 0; k < n; k++) if (g[k] !== '#' || g[k * n] !== '#') return ['no room for the clues'];
      var M = modelOf(pz), bad = [];
      if (!M.runs.length) return ['empty'];
      M.runs.forEach(function (r) {
        var seen = {};
        if (r.len < 2 || r.len > 9) bad.push('a run of ' + r.len);
        r.cells.forEach(function (c) { var d = g[M.cells[c]]; if (seen[d]) bad.push('a digit twice in a run'); seen[d] = 1; });
      });
      if (bad.length) return bad;
      var r = rate(M);
      if (!r) return ['more than one answer'];
      if (LEVELS[r.tech - 1].id !== pz.level) return ['another level'];
      return [];
    }
    function fingerprint(pz) { var h = 0x811c9dc5, s = pz.n + pz.grid; for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); } return (h >>> 0).toString(36) + pz.grid.replace(/#/g, '').slice(0, 8); }

    return { SIZES: SIZES, LEVELS: LEVELS, size: size, level: level, combos: combos, puzzle: puzzle, effort: effort, clues: clues, check: check, fingerprint: fingerprint, modelOf: modelOf, rate: rate };
  }

  CX.KakuroEngine = KakuroEngine;
  CX.kakuro = KakuroEngine();
})(typeof window !== 'undefined' ? window : globalThis);
