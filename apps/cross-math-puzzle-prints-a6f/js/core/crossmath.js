/*
 * Cross math puzzles: short sums "a ○ b = c" laid out like a crossword, across and down, sharing
 * the numbers where they cross. Some numbers are hidden; the solver fills them in so that every
 * sum is true. Each sum has one sign, so there is no order of operations to argue about.
 *
 * The board is n x n squares (n = 2L - 1). Numbers stand on squares with an even row and an even
 * column, signs between them, so two sums can only ever cross on a number. Two sums in the same
 * row (or column) always have an empty square between them.
 *
 * A puzzle: {
 *   n, eqs: [[dir (0 across, 1 down), row, col, op ('+', '-', 'x', '/')]],
 *   vals: [n*n numbers, 0 where no number stands], blank: [square indexes to fill in],
 *   level, steps (logic steps to solve it), pairs (steps that needed the number bank),
 *   open (sums with one blank at the start), bank (true: made to be solved with the number bank)
 * }
 * Everything comes from the seed, so the same seed and settings always give the same puzzle.
 */
(function (root) {
  'use strict';
  var CX = root.CX = root.CX || {};

  var SIGN = { '+': '+', '-': '−', 'x': '×', '/': '÷' };

  /*
   * max: the biggest number anywhere; fmax: the biggest factor (× and ÷ stay in the times tables);
   * blank: the share of numbers to hide; openMin: at least this many sums with one empty square at
   * the start; tries: ways of hiding the numbers of one board to choose from; pick: how the level
   * scores them (r: the solve, k: the empty squares), the highest wins.
   * The hard level asks for the fewest places to start and the longest chain of steps.
   * pairs: a step with the number bank (only for puzzles made with a bank; the books have none).
   * big: how strongly the numbers lean to the top of the range (hard sums use bigger numbers).
   *
   * Steps: the rounds of sure steps the solver needs (each round fills every square a sum with one
   * empty square gives). Each level keeps to its own band of rounds for the board size (BANDS), so
   * no medium puzzle is harder than a hard one, and within a level the puzzles go from the bottom
   * of the band to the top as the book goes on (spec.stage).
   */
  var LEVELS = [
    { id: 'easy', label: 'Easy', stars: 1, ops: ['+', '-'], max: 20, fmax: 10, blank: 0.42, openMin: 3, tries: 3, big: 0,
      pick: function (r) { return r.open; },
      section: 'Warm Up', range: 'numbers 1 to 20', signs: 'adding and taking away',
      help: 'Adding and taking away with numbers up to 20. There are always several sums with one empty square to start from.' },
    { id: 'medium', label: 'Medium', stars: 2, ops: ['+', '-', 'x'], max: 50, fmax: 10, blank: 0.5, openMin: 2, tries: 6, big: 0.6,
      pick: function (r, k) { return r.steps * 0.6 - r.open * 0.5 + k * 0.2; },
      section: 'Getting Warmer', range: 'numbers 1 to 50', signs: 'adding, taking away and times tables',
      help: 'Times tables join in, with numbers up to 50. More empty squares, and fewer places to start.' },
    { id: 'hard', label: 'Hard', stars: 3, ops: ['+', '-', 'x', '/'], max: 99, fmax: 12, blank: 0.58, openMin: 1, tries: 10, pairs: true, big: 1.6,
      pick: function (r, k) { return r.steps * 1.2 - r.open * 1.5 + k * 0.3; },
      section: 'Master Class', range: 'numbers 1 to 99', signs: 'all four signs',
      help: 'All four signs and numbers up to 99. The most empty squares and the fewest places to start: each answer leads to the next.' }
  ];
  function level(id) { return LEVELS.filter(function (l) { return l.id === id; })[0] || LEVELS[1]; }

  // By board size: the most rounds of an easy puzzle, and the fewest of a hard one.
  var BANDS = { 9: [4, 7], 11: [4, 8], 13: [4, 9], 15: [5, 9] };
  // The rounds a level keeps to on a board of n squares: [fewest, most, most aimed at].
  function band(lv, n) {
    var b = BANDS[n] || BANDS[13];
    if (lv.id === 'easy') return [1, b[0], b[0]];
    if (lv.id === 'medium') return [b[0] + 1, b[1] - 1, b[1] - 1];
    return [b[1], 99, b[1] + 3];
  }

  // L: numbers across the board; eq: how many sums a puzzle holds (fewest, most).
  var SIZES = [
    { L: 5, n: 9, label: 'Small', hint: '7 to 10 sums on 9 × 9 squares, the biggest squares', eq: [7, 10] },
    { L: 6, n: 11, label: 'Medium', hint: '11 to 15 sums on 11 × 11 squares', eq: [11, 15] },
    { L: 7, n: 13, label: 'Large', hint: '15 to 20 sums on 13 × 13 squares, the classic', eq: [15, 20] },
    { L: 8, n: 15, label: 'Extra large', hint: '19 to 25 sums on 15 × 15 squares, for keen solvers', eq: [19, 25] }
  ];
  function size(n) { return SIZES.filter(function (s) { return s.n === +n; })[0] || SIZES[2]; }

  // ---------- one sum ----------
  // The square of position k (0 to 4) of sum e.
  function cellOf(e, k, n) { return e[0] === 0 ? e[1] * n + e[2] + k : (e[1] + k) * n + e[2]; }
  function numCells(e, n) { return [cellOf(e, 0, n), cellOf(e, 2, n), cellOf(e, 4, n)]; }

  function isInt(v) { return v === Math.floor(v); }
  // Does a ○ b = c hold, every number in range, × and ÷ in the times tables?
  function valid(op, a, b, c, lv) {
    if (!(a >= 1 && b >= 1 && c >= 1 && a <= lv.max && b <= lv.max && c <= lv.max)) return false;
    if (!isInt(a) || !isInt(b) || !isInt(c)) return false;
    if (op === '+') return a + b === c;
    if (op === '-') return a - b === c;
    if (op === 'x') return a * b === c && a >= 2 && b >= 2 && a <= lv.fmax && b <= lv.fmax;
    return b * c === a && b >= 2 && c >= 2 && b <= lv.fmax && c <= lv.fmax;
  }
  // The missing number of a ○ b = c when the other two are known (null if it is not a whole number).
  function missing(op, t) {
    var a = t[0], b = t[1], c = t[2], v;
    if (a == null) v = op === '+' ? c - b : op === '-' ? c + b : op === 'x' ? c / b : c * b;
    else if (b == null) v = op === '+' ? c - a : op === '-' ? a - c : op === 'x' ? c / a : a / c;
    else v = op === '+' ? a + b : op === '-' ? a - b : op === 'x' ? a * b : a / b;
    return isInt(v) ? v : null;
  }

  // Every a ○ b = c that keeps the known numbers (k: [a, b, c], null where open). Shuffled.
  function triples(op, k, lv, rng) {
    var out = [], open = k.filter(function (v) { return v == null; }).length, t;
    if (open === 0) { if (valid(op, k[0], k[1], k[2], lv)) out.push(k.slice()); return out; }
    if (open === 1) {
      var v = missing(op, k);
      if (v != null) { t = k.slice(); t[k.indexOf(null)] = v; if (valid(op, t[0], t[1], t[2], lv)) out.push(t); }
      return out;
    }
    // two or three open: run through the first open one, work out the rest
    var first = k.indexOf(null);
    for (var x = 1; x <= lv.max; x++) {
      t = k.slice(); t[first] = x;
      if (open === 3) {
        for (var y = 1; y <= lv.max; y++) {
          var u = t.slice(); u[1] = y; u[2] = missing(op, [u[0], u[1], null]);
          if (u[2] != null && valid(op, u[0], u[1], u[2], lv)) out.push(u);
        }
      } else {
        var w = missing(op, t);
        if (w == null) continue;
        t[t.indexOf(null)] = w;
        if (valid(op, t[0], t[1], t[2], lv)) out.push(t);
      }
    }
    return rng.shuffle(out);
  }

  // ---------- the board ----------
  function Board(n) {
    this.n = n;
    this.h = new Uint8Array(n * n);     // square used by a sum across
    this.v = new Uint8Array(n * n);     // ... by a sum down
    this.vals = new Int32Array(n * n);
    this.eqs = [];
    this.used = {};                     // op -> count
  }
  // Can a sum go here (dir, r, c)? Returns its known numbers [a, b, c] (null where open), or null.
  Board.prototype.fits = function (d, r, c) {
    var n = this.n, mine = d === 0 ? this.h : this.v, other = d === 0 ? this.v : this.h;
    var r1 = d === 0 ? r : r + 4, c1 = d === 0 ? c + 4 : c;
    if (r < 0 || c < 0 || r1 >= n || c1 >= n) return null;
    var e = [d, r, c], known = [];
    for (var k = 0; k < 5; k++) {
      var i = cellOf(e, k, n);
      if (mine[i]) return null;
      if (k % 2) { if (other[i]) return null; }
      else known.push(this.vals[i] || null);
    }
    // the squares just before and after stay empty: no two sums run into each other
    var before = d === 0 ? (c > 0 ? r * n + c - 1 : -1) : (r > 0 ? (r - 1) * n + c : -1);
    var after = d === 0 ? (c1 + 1 < n ? r * n + c1 + 1 : -1) : (r1 + 1 < n ? (r1 + 1) * n + c : -1);
    if ((before >= 0 && (this.h[before] || this.v[before])) || (after >= 0 && (this.h[after] || this.v[after]))) return null;
    return known;
  };
  Board.prototype.put = function (d, r, c, op, t) {
    var n = this.n, e = [d, r, c, op], mine = d === 0 ? this.h : this.v;
    for (var k = 0; k < 5; k++) mine[cellOf(e, k, n)] = 1;
    var nc = numCells(e, n);
    for (var j = 0; j < 3; j++) this.vals[nc[j]] = t[j];
    this.eqs.push(e);
    this.used[op] = (this.used[op] || 0) + 1;
  };
  // How empty the quarter of the board around a new sum's middle is: 1 empty, 0 the fullest.
  Board.prototype.room = function (d, r, c) {
    var n = this.n, half = (n - 1) / 2, q = [0, 0, 0, 0];
    for (var i = 0; i < n * n; i++) {
      if (!this.h[i] && !this.v[i]) continue;
      var rr = Math.floor(i / n), cc = i % n;
      if (rr === half || cc === half) continue;
      q[(rr < half ? 0 : 2) + (cc < half ? 0 : 1)]++;
    }
    var mr = d === 0 ? r : r + 2, mc = d === 0 ? c + 2 : c, most = Math.max.apply(null, q) || 1;
    if (mr === half || mc === half) return 0.5;
    return 1 - q[(mr < half ? 0 : 2) + (mc < half ? 0 : 1)] / most;
  };
  // Of a few ways to fill a sum, one whose numbers are not on the board yet (and few 1s); on the
  // harder levels, one with bigger numbers.
  Board.prototype.fresh = function (list, rng, lv) {
    var seen = {}, best = null, bestS = 1e9;
    for (var i = 0; i < this.vals.length; i++) if (this.vals[i]) seen[this.vals[i]] = (seen[this.vals[i]] || 0) + 1;
    list.forEach(function (t) {
      var s = rng.next() * 0.8 - (lv.big || 0) * (t[0] + t[1] + t[2]) / (3 * lv.max);
      t.forEach(function (v) { s += (seen[v] || 0) + (v === 1 ? 1 : 0); });
      if (s < bestS) { bestS = s; best = t; }
    });
    return best;
  };
  // The signs in an order that favors the ones used least so far.
  Board.prototype.opOrder = function (lv, rng) {
    var used = this.used;
    return lv.ops.map(function (op) { return { op: op, w: rng.next() / (1 + (used[op] || 0)) }; })
      .sort(function (a, b) { return b.w - a.w; }).map(function (x) { return x.op; });
  };
  /*
   * Is the puzzle balanced on its board? It reaches every edge, and no quarter of the board holds
   * less than half the squares of an even share.
   */
  Board.prototype.balanced = function () {
    var n = this.n, top = false, bottom = false, left = false, right = false, q = [0, 0, 0, 0], half = (n - 1) / 2;
    for (var i = 0; i < n * n; i++) {
      if (!this.h[i] && !this.v[i]) continue;
      var r = Math.floor(i / n), c = i % n;
      if (r === 0) top = true; if (r === n - 1) bottom = true; if (c === 0) left = true; if (c === n - 1) right = true;
      // the middle row and column count half to each side
      var wr = r === half ? [0.5, 0.5] : r < half ? [1, 0] : [0, 1], wc = c === half ? [0.5, 0.5] : c < half ? [1, 0] : [0, 1];
      q[0] += wr[0] * wc[0]; q[1] += wr[0] * wc[1]; q[2] += wr[1] * wc[0]; q[3] += wr[1] * wc[1];
    }
    var mean = (q[0] + q[1] + q[2] + q[3]) / 4;
    return top && bottom && left && right && Math.min.apply(null, q) >= mean * 0.5;
  };

  /*
   * The sums and their numbers: the first one near the middle, then each new sum crosses a number
   * already on the board. Of a few possible places, the one with the most crossings is likelier
   * to win, so the sums lock together.
   */
  function build(sz, lv, rng) {
    var n = sz.n, L = sz.L, B = new Board(n);
    var target = sz.eq[0] + rng.int(sz.eq[1] - sz.eq[0] + 1);
    var d0 = rng.int(2), mid = 2 * Math.floor((L - 3) / 2 + rng.next() * 1.5);
    var r0 = d0 === 0 ? 2 * rng.int(L) : Math.min(mid, n - 5), c0 = d0 === 0 ? Math.min(mid, n - 5) : 2 * rng.int(L);
    var ops0 = B.opOrder(lv, rng);
    for (var o = 0; o < ops0.length; o++) {
      var t0 = triples(ops0[o], [null, null, null], lv, rng);
      if (t0.length) { B.put(d0, r0, c0, ops0[o], t0[0]); break; }
    }
    if (!B.eqs.length) return null;
    var fails = 0;
    while (B.eqs.length < target && fails < 60) {
      var best = null;
      for (var tries = 0; tries < 14; tries++) {
        // a number on the board that has room for a sum in the other direction
        var e = B.eqs[rng.int(B.eqs.length)], at = numCells(e, n)[rng.int(3)];
        var d = B.h[at] && B.v[at] ? -1 : B.h[at] ? 1 : 0;
        if (d < 0) continue;
        var k = rng.int(3), r = Math.floor(at / n), c = at % n;
        if (d === 0) c -= 2 * k; else r -= 2 * k;
        var known = B.fits(d, r, c);
        if (!known) continue;
        var cross = known.filter(function (x) { return x != null; }).length;
        var ops = B.opOrder(lv, rng), pick = null;
        for (var q = 0; q < ops.length && !pick; q++) {
          var list = triples(ops[q], known, lv, rng);
          if (list.length) pick = { op: ops[q], t: B.fresh(list.slice(0, 8), rng, lv) };
        }
        if (!pick) continue;
        // more crossings lock the sums together; an emptier quarter of the board keeps it balanced
        var score = cross + rng.next() * 1.2 + B.room(d, r, c) * 1.5;
        if (!best || score > best.score) best = { d: d, r: r, c: c, op: pick.op, t: pick.t, score: score };
      }
      if (!best) { fails++; continue; }
      B.put(best.d, best.r, best.c, best.op, best.t);
    }
    if (B.eqs.length < sz.eq[0] || !B.balanced()) return null;
    // every sign of the level shows up at least once
    if (lv.ops.some(function (op) { return !B.used[op]; })) return null;
    // no sum twice
    var seen = {};
    for (var i = 0; i < B.eqs.length; i++) {
      var t = numCells(B.eqs[i], n).map(function (x) { return B.vals[x]; }).join(B.eqs[i][3]);
      if (seen[t]) return null;
      seen[t] = 1;
    }
    return B;
  }

  // ---------- the solver ----------
  /*
   * Solves a puzzle the way a person does, and only with steps that are certain:
   *   single: a sum with one empty square gives its number;
   *   bank (with the number bank): the numbers of the bank that can still go in each empty square
   *     of a sum, checked against the sum; a square left with one number, or a bank number that
   *     fits one square only, is certain.
   * Each step fills one or more squares. A puzzle solved to the end this way has one answer only.
   * o: { bank: use the number bank, pairs: allow the bank steps }.
   * Returns { solved, steps, pairs, open, vals }.
   */
  function solve(pz, o) {
    var n = pz.n, eqs = pz.eqs, vals = pz.vals.slice(), lv = level(pz.level);
    var open = {}, left = 0, count = {}, cand = {};
    pz.blank.forEach(function (i) { open[i] = 1; vals[i] = 0; left++; });
    var nums = eqs.map(function (e) { return numCells(e, n); });
    if (o.bank) {
      pz.blank.forEach(function (i) { var v = pz.vals[i]; count[v] = (count[v] || 0) + 1; });
      var kinds = Object.keys(count).map(Number);
      pz.blank.forEach(function (i) { cand[i] = kinds.slice(); });
    }
    var opening = nums.filter(function (c) { return c.filter(function (i) { return open[i]; }).length === 1; }).length;
    var steps = 0, pairs = 0;

    function openOf(c) { return c.filter(function (i) { return open[i]; }); }
    function set(i, v) {
      if (!open[i]) return vals[i] === v;
      if (o.bank) {
        if (!(count[v] > 0)) return false;
        count[v]--;
        if (count[v] === 0) Object.keys(open).forEach(function (j) { cand[j] = cand[j].filter(function (x) { return x !== v; }); });
      }
      vals[i] = v; delete open[i]; left--;
      return true;
    }
    function result(broken) { return { solved: !broken && left === 0, steps: steps, pairs: pairs, open: opening, vals: vals, broken: !!broken }; }

    while (left > 0) {
      // single: every sum with one empty square, all at once (one step)
      var found = [];
      for (var j = 0; j < eqs.length; j++) {
        var c3 = nums[j], bl = openOf(c3);
        if (bl.length !== 1) continue;
        var t = c3.map(function (i) { return open[i] ? null : vals[i]; }), v = missing(eqs[j][3], t);
        if (v == null) return result(true);
        t[t.indexOf(null)] = v;
        if (!valid(eqs[j][3], t[0], t[1], t[2], lv)) return result(true);
        found.push([bl[0], v]);
      }
      if (found.length) {
        steps++;
        for (var f = 0; f < found.length; f++) if (!set(found[f][0], found[f][1])) return result(true);
        continue;
      }
      if (!o.bank || !o.pairs) break;
      // bank: narrow the numbers each empty square can take, sum by sum, until nothing changes
      var changed = true;
      while (changed) {
        changed = false;
        for (var q = 0; q < eqs.length; q++) {
          var bq = openOf(nums[q]);
          if (bq.length < 2) continue;
          var keep = support(eqs[q][3], nums[q], bq);
          for (var b = 0; b < bq.length; b++) {
            var i0 = bq[b], before = cand[i0].length;
            cand[i0] = cand[i0].filter(function (x) { return keep[i0][x]; });
            if (!cand[i0].length) return result(true);
            if (cand[i0].length !== before) changed = true;
          }
        }
      }
      var sure = [];
      Object.keys(open).forEach(function (i) { if (cand[i].length === 1) sure.push([+i, cand[i][0]]); });
      // a bank number with as many squares left that can take it as copies in the bank
      Object.keys(count).forEach(function (v) {
        if (!(count[v] > 0)) return;
        var where = Object.keys(open).filter(function (i) { return cand[i].indexOf(+v) >= 0; });
        if (where.length < count[v]) sure.push([-1, 0]);
        else if (where.length === count[v]) where.forEach(function (i) { sure.push([+i, +v]); });
      });
      if (!sure.length) break;
      steps++; pairs++;
      for (var s = 0; s < sure.length; s++) if (sure[s][0] < 0 || !set(sure[s][0], sure[s][1])) return result(true);
    }
    return result(false);

    // The bank numbers that can go in each empty square bl of one sum: { square: { number: 1 } }.
    function support(op, cells, bl) {
      var keep = {}, last = bl[bl.length - 1], free = bl.slice(0, -1);
      bl.forEach(function (i) { keep[i] = {}; });
      (function rec(k, put, use) {
        if (k === free.length) {
          var t = cells.map(function (i) { return open[i] ? (put[i] != null ? put[i] : null) : vals[i]; });
          var w = missing(op, t);
          if (w == null || cand[last].indexOf(w) < 0 || (use[w] || 0) + 1 > count[w]) return;
          t[cells.indexOf(last)] = w;
          if (!valid(op, t[0], t[1], t[2], lv)) return;
          free.forEach(function (i) { keep[i][put[i]] = 1; });
          keep[last][w] = 1;
          return;
        }
        var i = free[k];
        cand[i].forEach(function (x) {
          if ((use[x] || 0) + 1 > count[x]) return;
          var u = Object.assign({}, use), p = Object.assign({}, put);
          u[x] = (u[x] || 0) + 1; p[i] = x;
          rec(k + 1, p, u);
        });
      })(0, {}, {});
      return keep;
    }
  }

  /*
   * Counts the answers (up to limit) by trying every number, with no logic at all: the check the
   * tests use to prove the solver right. bank: the empty squares take exactly the bank's numbers.
   */
  function countAnswers(pz, bank, limit) {
    var n = pz.n, lv = level(pz.level), vals = pz.vals.slice(), open = {}, count = {};
    pz.blank.forEach(function (i) { open[i] = 1; vals[i] = 0; if (bank) count[pz.vals[i]] = (count[pz.vals[i]] || 0) + 1; });
    var nums = pz.eqs.map(function (e) { return numCells(e, n); });
    var found = 0;
    limit = limit || 2;
    function ok() {
      for (var j = 0; j < nums.length; j++) {
        var c = nums[j];
        if (open[c[0]] || open[c[1]] || open[c[2]]) continue;
        if (!valid(pz.eqs[j][3], vals[c[0]], vals[c[1]], vals[c[2]], lv)) return false;
      }
      return true;
    }
    function go() {
      if (found >= limit) return;
      var keys = Object.keys(open);
      if (!keys.length) { found++; return; }
      // the square in the sum with the fewest empty squares
      var bestI = +keys[0], bestK = 9;
      nums.forEach(function (c) {
        var o = c.filter(function (i) { return open[i]; });
        if (o.length && o.length < bestK) { bestK = o.length; bestI = o[0]; }
      });
      var tries = bank ? Object.keys(count).map(Number).filter(function (v) { return count[v] > 0; }) : null;
      if (!tries) { tries = []; for (var v = 1; v <= lv.max; v++) tries.push(v); }
      delete open[bestI];
      tries.forEach(function (v) {
        if (found >= limit) return;
        vals[bestI] = v;
        if (bank) count[v]--;
        if (ok()) go();
        if (bank) count[v]++;
      });
      vals[bestI] = 0; open[bestI] = 1;
    }
    go();
    return found;
  }

  /*
   * Hides numbers one by one, keeping a hidden number only while the solver still solves the
   * puzzle with the level's steps. Numbers of sums with nothing hidden yet go first, so every sum
   * has something to do. Returns the blank list and how the solve went, or null.
   */
  function hide(B, lv, bank, rng) {
    var n = B.n, cellsOf = B.eqs.map(function (e) { return numCells(e, n); });
    var all = [];
    for (var i = 0; i < n * n; i++) if (B.vals[i]) all.push(i);
    var useBank = bank && lv.pairs, want = Math.round(all.length * lv.blank);
    var base = { n: n, eqs: B.eqs, vals: Array.prototype.slice.call(B.vals), level: lv.id };
    var blank = [], hidden = {}, last = null;
    function test(list) { base.blank = list; return solve(base, { bank: useBank, pairs: useBank }); }
    var order = rng.shuffle(all.slice());
    for (var round = 0; round < 2 && blank.length < want; round++) {
      // sums with no blank yet first
      var queue = order.filter(function (x) { return !hidden[x]; });
      queue.sort(function (a, b) { return untouched(b) - untouched(a); });
      for (var q = 0; q < queue.length && blank.length < want; q++) {
        var x = queue[q];
        if (round === 0 && !untouched(x) && blank.length < want * 0.7) continue;
        var r = test(blank.concat([x]));
        if (r.solved) { blank.push(x); hidden[x] = 1; last = r; }
      }
    }
    // hard puzzles with the bank need one bank step: hide on until one is needed
    if (useBank && last && !last.pairs) {
      var more = order.filter(function (x) { return !hidden[x]; });
      for (var m = 0; m < more.length; m++) {
        var r2 = test(blank.concat([more[m]]));
        if (!r2.solved) continue;
        blank.push(more[m]); hidden[more[m]] = 1; last = r2;
        if (r2.pairs) break;
      }
    }
    if (!last || blank.length < want * 0.85) return null;
    return { blank: blank.sort(function (a, b) { return a - b; }), r: last };
    function untouched(x) {
      var s = 0;
      cellsOf.forEach(function (c) { if (c.indexOf(x) >= 0 && !c.some(function (y) { return hidden[y]; })) s++; });
      return s;
    }
  }

  /*
   * spec: { n (squares across), level, bank (true: made to be solved with a number bank), seed,
   *   stage (0 to 1: where the puzzle stands among the puzzles of its level; 0.5 when left out) }.
   * Returns a puzzle or null (rare: the caller tries again with another seed).
   */
  function puzzle(spec) {
    var sz = size(spec.n), lv = level(spec.level), rng = CX.util.makeRng(spec.seed), bank = spec.bank === true;
    var bd = band(lv, sz.n), stage = spec.stage == null ? 0.5 : Math.max(0, Math.min(1, +spec.stage)), aim = bd[0] + (bd[2] - bd[0]) * stage;
    for (var attempt = 0; attempt < 120; attempt++) {
      var B = build(sz, lv, rng);
      if (!B) continue;
      // several ways to hide the numbers of this board: the one nearest the rounds aimed at wins
      var hd = null, hdS = -1e9;
      for (var h = 0; h < (lv.tries || 1); h++) {
        var one = hide(B, lv, bank, rng);
        if (!one) continue;
        var sc = -Math.abs(one.r.steps - aim) * 3 + lv.pick(one.r, one.blank.length) * 0.2;
        if (sc > hdS) { hd = one; hdS = sc; }
      }
      if (!hd) continue;
      var r = hd.r;
      if (r.steps < bd[0] || r.steps > bd[1]) continue;
      if (r.open < lv.openMin) continue;
      if (lv.pairs && bank && !r.pairs) continue;
      // every sum has something to fill in (easy puzzles may leave one or two whole)
      var whole = B.eqs.filter(function (e) { return numCells(e, sz.n).every(function (i) { return hd.blank.indexOf(i) < 0; }); }).length;
      if (whole > (lv.id === 'easy' ? 2 : 0)) continue;
      return {
        n: sz.n, eqs: B.eqs.map(function (e) { return e.slice(); }), vals: Array.prototype.slice.call(B.vals), blank: hd.blank,
        level: lv.id, bank: bank, steps: r.steps, pairs: r.pairs, open: r.open
      };
    }
    return null;
  }

  // A short fingerprint of the sums and numbers: two puzzles with the same one are the same puzzle.
  function fingerprint(pz) {
    return CX.util.hashHex(pz.n + '|' + pz.eqs.map(function (e) { return e.join(','); }).join(';') + '|' + pz.vals.join(',') + '|' + pz.blank.join(','));
  }

  /*
   * Checks a stored puzzle (from a project file): the board, every sum true, and that it still
   * solves from what is shown. Returns a list of problems (empty: fine).
   */
  function check(pz) {
    if (!pz || !pz.n || !Array.isArray(pz.eqs) || !Array.isArray(pz.vals) || pz.vals.length !== pz.n * pz.n || !Array.isArray(pz.blank)) return ['the puzzle is damaged'];
    var lv = level(pz.level), n = pz.n, B = new Board(n), out = [];
    for (var j = 0; j < pz.eqs.length; j++) {
      var e = pz.eqs[j];
      if (!Array.isArray(e) || (e[0] !== 0 && e[0] !== 1) || !SIGN[e[3]] || e[1] % 2 || e[2] % 2) return ['a sum is damaged'];
      if (!B.fits(e[0], e[1], e[2])) return ['two sums run into each other'];
      var t = numCells(e, n).map(function (i) { return pz.vals[i]; });
      if (!valid(e[3], t[0], t[1], t[2], lv)) out.push('a sum is not true: ' + t[0] + ' ' + SIGN[e[3]] + ' ' + t[1] + ' = ' + t[2]);
      B.put(e[0], e[1], e[2], e[3], t);
    }
    for (var i = 0; i < n * n; i++) if ((pz.vals[i] || 0) !== (B.vals[i] || 0)) return ['a number stands outside the sums'];
    if (pz.blank.some(function (b) { return !pz.vals[b]; })) return ['an empty square is not a number square'];
    if (!out.length) {
      var r = solve(pz, { bank: pz.bank === true && lv.pairs, pairs: pz.bank === true && lv.pairs });
      if (!r.solved) out.push('it cannot be solved from the numbers shown');
    }
    return out;
  }

  // The bank: the hidden numbers, smallest first.
  function bankOf(pz) { return pz.blank.map(function (i) { return pz.vals[i]; }).sort(function (a, b) { return a - b; }); }
  // The signs a puzzle uses, in the order + − × ÷.
  function opsOf(pz) { return ['+', '-', 'x', '/'].filter(function (op) { return pz.eqs.some(function (e) { return e[3] === op; }); }); }
  function numberCount(pz) { return pz.vals.filter(function (v) { return v > 0; }).length; }

  CX.cross = {
    SIGN: SIGN, LEVELS: LEVELS, SIZES: SIZES, BANDS: BANDS, band: band, level: level, size: size, cellOf: cellOf, numCells: numCells,
    valid: valid, missing: missing, triples: triples, puzzle: puzzle, solve: solve, countAnswers: countAnswers,
    fingerprint: fingerprint, check: check, bankOf: bankOf, opsOf: opsOf, numberCount: numberCount
  };
})(typeof window !== 'undefined' ? window : globalThis);
