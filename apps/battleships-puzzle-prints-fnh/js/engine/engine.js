/*
 * engine.js: the Battleships engine. Pure computation, no DOM, no globals.
 *
 * Everything lives inside one factory function so the exact same source can run on the
 * page (for checks and the fallback path) and inside a Blob worker: workers.js turns
 * BattleshipsEngineFactory.toString() into the worker script, which is the only way to
 * start a worker from a page opened over file://.
 *
 * A puzzle is an n x n sea with a hidden fleet. Ships are straight lines of 1 to 5 cells,
 * across or down, and no two ships touch, not even at a corner. The number beside each
 * row and under each column says how many of its cells are ship. A few cells may be given:
 * water, or a ship piece whose shape tells where the ship goes (a submarine, the end of a
 * ship pointing one way, or a middle piece).
 *
 * Levels come from the techniques a person needs (see rate()):
 *   tier 1  Easy    the numbers (full row: rest is water; just enough room: all ship),
 *                   water on every corner of a ship piece, what each given piece says
 *   tier 2  Medium  the fleet: finished ships are ticked off, the biggest ship left caps
 *                   a long piece, and "it only fits in one place"
 *   tier 3  Hard    a whole row or column at once (every way its ships could lie), cells
 *                   no ship can reach, and pieces that can only grow one way
 *   tier 4  Expert  short what-ifs: put a ship (or water) in a cell, follow the rules
 *                   above, and see the grid break
 * Every deduction is sound, so a puzzle the rater finishes has exactly one solution.
 * generate() confirms that with a separate brute-force counter that shares no code with
 * the rater.
 *
 * Determinism: every random choice comes from a PRNG seeded by a string key, and there are
 * no time-based limits (only step counters), so the same key always gives the same puzzle.
 */
function BattleshipsEngineFactory() {
  'use strict';

  var SIZES = [6, 8, 10, 12, 15];
  var LEVELS = ['easy', 'medium', 'hard', 'expert'];
  // The fleet of each grid size, longest ship first. About one cell in five is ship, like
  // the classic 10 x 10 fleet of 1 battleship, 2 cruisers, 3 destroyers and 4 submarines.
  var FLEETS = {
    6: [3, 2, 2, 1, 1, 1],
    8: [4, 3, 2, 2, 1, 1, 1],
    10: [4, 3, 3, 2, 2, 2, 1, 1, 1, 1],
    12: [5, 4, 3, 3, 2, 2, 2, 1, 1, 1, 1],
    15: [5, 4, 4, 3, 3, 3, 2, 2, 2, 2, 1, 1, 1, 1, 1]
  };
  var SHIP_NAMES = { 5: 'Carrier', 4: 'Battleship', 3: 'Cruiser', 2: 'Destroyer', 1: 'Submarine' };
  // Levels each grid size offers. A 6 x 6 sea is too small for the hardest logic.
  var SIZE_LEVELS = {
    6: ['easy', 'medium', 'hard'],
    8: LEVELS, 10: LEVELS, 12: LEVELS, 15: LEVELS
  };
  var MAX_ATTEMPTS = 40;
  var COUNT_NODES = 3000000;   // brute-force counter budget
  var COUNT_MAX_SIZE = 12;     // grids the counter double-checks while generating
  var LINE_LIMIT = 1500;       // most ways to fill one row that tier 3 will list
  var EXPERT_TRIES = 40;       // removals tried with what-if logic after the Hard dig
  var TRIAL_CELLS = 80;        // most cells one what-if pass tries

  var UNKNOWN = 0, WATER = 1, SHIP = 2;

  // ------------------------------------------------------------------ seeded random
  // cyrb128-style string hash feeding an sfc32 generator.
  function hashString(str) {
    var h1 = 1779033703, h2 = 3144134277, h3 = 1013904242, h4 = 2773480762;
    for (var i = 0; i < str.length; i++) {
      var k = str.charCodeAt(i);
      h1 = h2 ^ Math.imul(h1 ^ k, 597399067);
      h2 = h3 ^ Math.imul(h2 ^ k, 2869860233);
      h3 = h4 ^ Math.imul(h3 ^ k, 951274213);
      h4 = h1 ^ Math.imul(h4 ^ k, 2716044179);
    }
    h1 = Math.imul(h3 ^ (h1 >>> 18), 597399067);
    h2 = Math.imul(h4 ^ (h2 >>> 22), 2869860233);
    h3 = Math.imul(h1 ^ (h3 >>> 17), 951274213);
    h4 = Math.imul(h2 ^ (h4 >>> 19), 2716044179);
    return [(h1 ^ h2 ^ h3 ^ h4) >>> 0, (h2 ^ h1) >>> 0, (h3 ^ h1) >>> 0, (h4 ^ h1) >>> 0];
  }

  function makeRng(key) {
    var s = hashString(String(key)), a = s[0], b = s[1], c = s[2], d = s[3];
    function next() {
      a >>>= 0; b >>>= 0; c >>>= 0; d >>>= 0;
      var t = (a + b) | 0;
      a = b ^ (b >>> 9);
      b = (c + (c << 3)) | 0;
      c = (c << 21) | (c >>> 11);
      d = (d + 1) | 0;
      t = (t + d) | 0;
      c = (c + t) | 0;
      return t >>> 0;
    }
    var rng = {
      next: next,
      float: function () { return next() / 4294967296; },
      int: function (n) { return Math.floor(next() / 4294967296 * n); },
      pick: function (arr) { return arr[rng.int(arr.length)]; },
      shuffle: function (arr) {
        for (var i = arr.length - 1; i > 0; i--) {
          var j = rng.int(i + 1), t = arr[i]; arr[i] = arr[j]; arr[j] = t;
        }
        return arr;
      }
    };
    return rng;
  }

  // ------------------------------------------------------------------ level rules
  // tier: the hardest technique allowed. minTier: the puzzle must need at least this.
  // extra: given cells added back after the minimal set (only while the puzzle still
  // needs its level's logic), so easy books feel easy. shipShare: how often a new given
  // cell is a ship piece rather than water.
  function levelRules(n, level) {
    if (!SIZE_LEVELS[n] || SIZE_LEVELS[n].indexOf(level) < 0) return null;
    switch (level) {
      case 'easy': return { tier: 1, minTier: 1, extra: n <= 6 ? 1 : 2, shipShare: 0.7 };
      case 'medium': return { tier: 2, minTier: 2, extra: 1, shipShare: 0.6 };
      case 'hard': return { tier: 3, minTier: 3, extra: 0, shipShare: 0.5 };
      case 'expert': return { tier: 4, minTier: 4, extra: 0, shipShare: 0.5 };
    }
    return null;
  }

  function fleetCounts(fleet) {
    var c = [0, 0, 0, 0, 0, 0];
    for (var i = 0; i < fleet.length; i++) c[fleet[i]]++;
    return c;
  }

  // ------------------------------------------------------------------ the hidden fleet
  // Ships go down longest first, each in a random free place. Returns ship cells (1/0).
  function shipFits(n, ship, r, c, d, len) {
    var r1 = r + (d ? len - 1 : 0), c1 = c + (d ? 0 : len - 1);
    if (r1 >= n || c1 >= n) return false;
    for (var y = r - 1; y <= r1 + 1; y++) {
      if (y < 0 || y >= n) continue;
      for (var x = c - 1; x <= c1 + 1; x++) {
        if (x >= 0 && x < n && ship[y * n + x]) return false;
      }
    }
    return true;
  }

  function placeFleet(n, fleet, rng) {
    for (var tries = 0; tries < 300; tries++) {
      var ship = new Uint8Array(n * n), ok = true;
      for (var s = 0; s < fleet.length; s++) {
        var len = fleet[s], opts = [];
        for (var r = 0; r < n; r++) {
          for (var c = 0; c < n; c++) {
            for (var d = 0; d < (len === 1 ? 1 : 2); d++) if (shipFits(n, ship, r, c, d, len)) opts.push(r * 64 + c * 2 + d);
          }
        }
        if (!opts.length) { ok = false; break; }
        var p = rng.pick(opts), pr = p >> 6, pc = (p >> 1) & 31, pd = p & 1;
        for (var k = 0; k < len; k++) ship[(pr + (pd ? k : 0)) * n + pc + (pd ? 0 : k)] = 1;
      }
      if (ok) return ship;
    }
    return null;
  }

  // The shape of every cell: '.' water, 'S' submarine, 'T'/'B' top/bottom end of an
  // up-down ship, 'L'/'R' left/right end of an across ship, 'M' a middle piece.
  function shapesOf(n, ship) {
    var out = new Array(n * n);
    for (var i = 0; i < n * n; i++) {
      if (!ship[i]) { out[i] = '.'; continue; }
      var r = (i / n) | 0, c = i % n;
      var u = r > 0 && ship[i - n], dn = r < n - 1 && ship[i + n], l = c > 0 && ship[i - 1], rt = c < n - 1 && ship[i + 1];
      out[i] = (u && dn) || (l && rt) ? 'M' : dn ? 'T' : u ? 'B' : rt ? 'L' : l ? 'R' : 'S';
    }
    return out;
  }

  function lineCounts(n, ship) {
    var rows = [], cols = [], r, c;
    for (r = 0; r < n; r++) { rows[r] = 0; cols[r] = 0; }
    for (r = 0; r < n; r++) for (c = 0; c < n; c++) if (ship[r * n + c]) { rows[r]++; cols[c]++; }
    return { rows: rows, cols: cols };
  }

  // ------------------------------------------------------------------ puzzle object
  // hints: array of '.', 'W' or a ship shape letter, one per cell.
  function makePuzzle(n, fleet, rows, cols, hints) {
    var mids = [];
    for (var i = 0; i < n * n; i++) if (hints[i] === 'M') mids.push(i);
    var fc = fleetCounts(fleet), maxLen = 0;
    for (var L = 1; L <= 5; L++) if (fc[L]) maxLen = L;
    return { n: n, N: n * n, fleet: fleet, fc: fc, maxLen: maxLen, rows: rows, cols: cols, hints: hints, mids: mids };
  }

  // ------------------------------------------------------------------ solver state
  function newState(P) {
    var n = P.n, st = {
      v: new Int8Array(P.N), rs: new Int16Array(n), ru: new Int16Array(n), cs: new Int16Array(n), cu: new Int16Array(n),
      dr: new Uint8Array(n), dc: new Uint8Array(n), unknown: P.N, bad: false, q: []
    };
    for (var k = 0; k < n; k++) { st.ru[k] = n; st.cu[k] = n; st.dr[k] = 1; st.dc[k] = 1; }
    return st;
  }

  function copyState(st) {
    return {
      v: Int8Array.from(st.v), rs: Int16Array.from(st.rs), ru: Int16Array.from(st.ru), cs: Int16Array.from(st.cs), cu: Int16Array.from(st.cu),
      dr: Uint8Array.from(st.dr), dc: Uint8Array.from(st.dc), unknown: st.unknown, bad: st.bad, q: st.q.slice()
    };
  }

  function set(P, st, i, val) {
    if (i < 0) { if (val === SHIP) st.bad = true; return false; }
    var cur = st.v[i];
    if (cur === val) return false;
    if (cur !== UNKNOWN) { st.bad = true; return false; }
    var n = P.n, r = (i / n) | 0, c = i % n;
    st.v[i] = val; st.unknown--;
    st.ru[r]--; st.cu[c]--;
    if (val === SHIP) { st.rs[r]++; st.cs[c]++; }
    st.q.push(i);
    return true;
  }

  // Orthogonal neighbours (-1 off the grid): up, down, left, right.
  function nb(n, i) {
    var r = (i / n) | 0, c = i % n;
    return [r > 0 ? i - n : -1, r < n - 1 ? i + n : -1, c > 0 ? i - 1 : -1, c < n - 1 ? i + 1 : -1];
  }
  function isWater(st, j) { return j < 0 || st.v[j] === WATER; }
  function isShip(st, j) { return j >= 0 && st.v[j] === SHIP; }

  // The given cells.
  function seed(P, st) {
    var n = P.n;
    for (var i = 0; i < P.N; i++) {
      var h = P.hints[i];
      if (h === '.' || h == null) continue;
      if (h === 'W') { set(P, st, i, WATER); continue; }
      set(P, st, i, SHIP);
      var o = nb(n, i), up = o[0], dn = o[1], lf = o[2], rt = o[3];
      if (h === 'S') { [up, dn, lf, rt].forEach(function (j) { if (j >= 0) set(P, st, j, WATER); }); }
      else if (h === 'T') { set(P, st, dn, SHIP); [up, lf, rt].forEach(function (j) { if (j >= 0) set(P, st, j, WATER); }); }
      else if (h === 'B') { set(P, st, up, SHIP); [dn, lf, rt].forEach(function (j) { if (j >= 0) set(P, st, j, WATER); }); }
      else if (h === 'L') { set(P, st, rt, SHIP); [up, dn, lf].forEach(function (j) { if (j >= 0) set(P, st, j, WATER); }); }
      else if (h === 'R') { set(P, st, lf, SHIP); [up, dn, rt].forEach(function (j) { if (j >= 0) set(P, st, j, WATER); }); }
    }
  }

  // ------------------------------------------------------------------ tier 1
  function lineCount(P, st, k, col) {
    var n = P.n, cnt = col ? P.cols[k] : P.rows[k], s = col ? st.cs[k] : st.rs[k], u = col ? st.cu[k] : st.ru[k];
    if (s > cnt || s + u < cnt) { st.bad = true; return false; }
    if (!u) return false;
    var val = s === cnt ? WATER : s + u === cnt ? SHIP : 0;
    if (!val) return false;
    for (var x = 0; x < n; x++) {
      var i = col ? x * n + k : k * n + x;
      if (st.v[i] === UNKNOWN) set(P, st, i, val);
    }
    return true;
  }

  // A middle piece: once one side is known, the ship runs the other way.
  function middles(P, st) {
    var changed = false, n = P.n;
    for (var k = 0; k < P.mids.length; k++) {
      var i = P.mids[k], o = nb(n, i);
      var vert = isWater(st, o[2]) || isWater(st, o[3]) || isShip(st, o[0]) || isShip(st, o[1]);
      var horz = isWater(st, o[0]) || isWater(st, o[1]) || isShip(st, o[2]) || isShip(st, o[3]);
      if (vert && horz) { st.bad = true; return false; }
      if (vert) changed = set(P, st, o[0], SHIP) | set(P, st, o[1], SHIP) | set(P, st, o[2], WATER) | set(P, st, o[3], WATER) || changed;
      if (horz) changed = set(P, st, o[2], SHIP) | set(P, st, o[3], SHIP) | set(P, st, o[0], WATER) | set(P, st, o[1], WATER) || changed;
      if (st.bad) return false;
    }
    return changed;
  }

  // Water on the corners of every ship piece, the row and column numbers, the middle
  // pieces; to a fixed point. Returns false when the grid broke.
  function basic(P, st) {
    var n = P.n;
    for (;;) {
      while (st.q.length) {
        var i = st.q.pop(), r = (i / n) | 0, c = i % n;
        st.dr[r] = 1; st.dc[c] = 1;
        if (st.v[i] === SHIP) {
          if (r > 0 && c > 0) set(P, st, i - n - 1, WATER);
          if (r > 0 && c < n - 1) set(P, st, i - n + 1, WATER);
          if (r < n - 1 && c > 0) set(P, st, i + n - 1, WATER);
          if (r < n - 1 && c < n - 1) set(P, st, i + n + 1, WATER);
        }
        if (st.bad) return false;
      }
      var any = false, k;
      for (k = 0; k < n; k++) if (st.dr[k]) { st.dr[k] = 0; if (lineCount(P, st, k, false)) any = true; if (st.bad) return false; }
      for (k = 0; k < n; k++) if (st.dc[k]) { st.dc[k] = 0; if (lineCount(P, st, k, true)) any = true; if (st.bad) return false; }
      if (middles(P, st)) any = true;
      if (st.bad) return false;
      if (!any && !st.q.length) return true;
    }
  }

  // ------------------------------------------------------------------ runs and placements
  // A run is a straight piece of known ship cells. Ships never touch, so every group of
  // ship cells is a straight line once tier 1 has put water on the corners.
  function runsOf(P, st) {
    var n = P.n, seen = new Uint8Array(P.N), runs = [];
    for (var i = 0; i < P.N; i++) {
      if (seen[i] || st.v[i] !== SHIP) continue;
      var c = i % n, cells = [i], dir = 's', j;
      if (c < n - 1 && st.v[i + 1] === SHIP) { dir = 'h'; for (j = i + 1; j % n !== 0 && st.v[j] === SHIP; j++) cells.push(j); }
      else if (i + n < P.N && st.v[i + n] === SHIP) { dir = 'v'; for (j = i + n; j < P.N && st.v[j] === SHIP; j += n) cells.push(j); }
      cells.forEach(function (x) { seen[x] = 1; });
      var first = cells[0], last = cells[cells.length - 1], o1 = nb(n, first), o2 = nb(n, last), ends;
      if (dir === 'h') ends = [o1[2], o2[3]];
      else if (dir === 'v') ends = [o1[0], o2[1]];
      else ends = o1;
      var open = ends.filter(function (e) { return e >= 0 && st.v[e] === UNKNOWN; });
      var closed = ends.every(function (e) { return isWater(st, e); });
      runs.push({ cells: cells, len: cells.length, dir: dir, ends: ends, open: open, complete: closed });
    }
    return runs;
  }

  // Ships left to find, by length, after the finished ones; null when the fleet broke.
  function remaining(P, runs) {
    var rem = P.fc.slice();
    for (var k = 0; k < runs.length; k++) {
      var r = runs[k];
      if (r.len > 5) return null;
      if (r.complete) { if (--rem[r.len] < 0) return null; }
      else if (r.len > P.maxLen) return null;
    }
    return rem;
  }
  function longestLeft(rem) { for (var L = 5; L >= 1; L--) if (rem[L] > 0) return L; return 0; }

  // Calls fn(cells, existing) for every place a ship of length L could go now: no water
  // in it, no ship touching it, the row and column numbers leave room, and given pieces
  // match their place in the ship. `existing` marks a finished ship already in the grid.
  function eachPlacement(P, st, L, fn) {
    var n = P.n, v = st.v, h = P.hints;
    for (var d = 0; d < (L === 1 ? 1 : 2); d++) {
      for (var r = 0; r + (d ? L - 1 : 0) < n; r++) {
        for (var c = 0; c + (d ? 0 : L - 1) < n; c++) {
          var cells = [], unk = 0, ok = true, k, i;
          for (k = 0; k < L && ok; k++) {
            i = (r + (d ? k : 0)) * n + c + (d ? 0 : k);
            if (v[i] === WATER) { ok = false; break; }
            var hs = h[i];
            if (hs !== '.' && hs !== 'W') {
              var want = L === 1 ? 'S' : k === 0 ? (d ? 'T' : 'L') : k === L - 1 ? (d ? 'B' : 'R') : 'M';
              if (hs !== want) { ok = false; break; }
            }
            if (v[i] === UNKNOWN) {
              unk++;
              if (d) { if (st.rs[r + k] + 1 > P.rows[r + k]) ok = false; }
              else if (st.cs[c + k] + 1 > P.cols[c + k]) ok = false;
            }
            cells.push(i);
          }
          if (!ok) continue;
          if (d) { if (st.cs[c] + unk > P.cols[c]) continue; }
          else if (st.rs[r] + unk > P.rows[r]) continue;
          var r1 = r + (d ? L - 1 : 0), c1 = c + (d ? 0 : L - 1), allWater = true;
          for (var y = r - 1; y <= r1 + 1 && ok; y++) {
            if (y < 0 || y >= n) continue;
            for (var x = c - 1; x <= c1 + 1; x++) {
              if (x < 0 || x >= n || (y >= r && y <= r1 && x >= c && x <= c1)) continue;
              var t = v[y * n + x];
              if (t === SHIP) { ok = false; break; }
              if (t !== WATER) allWater = false;
            }
          }
          if (ok) fn(cells, unk === 0 && allWater, d);
        }
      }
    }
  }

  // ------------------------------------------------------------------ tier 2: the fleet
  function fleetPass(P, st) {
    var n = P.n, runs = runsOf(P, st), rem = remaining(P, runs);
    if (!rem) { st.bad = true; return false; }
    var M = longestLeft(rem), changed = false, k;
    for (k = 0; k < runs.length; k++) {
      var run = runs[k];
      if (run.complete) continue;
      if (run.len > M) { st.bad = true; return false; }
      if (run.len === M) {
        // As long as the biggest ship left: the piece is a whole ship, cap its ends.
        run.open.forEach(function (e) { if (set(P, st, e, WATER)) changed = true; });
      } else if (!rem[run.len] && run.open.length === 1) {
        // No ship of this length is left, and it can only grow one way.
        if (set(P, st, run.open[0], SHIP)) changed = true;
      }
    }
    if (st.bad) return false;
    if (changed) return true;
    // A ship piece here would join pieces into something longer than any ship left.
    for (var i = 0; i < P.N; i++) {
      if (st.v[i] !== UNKNOWN) continue;
      var r = (i / n) | 0, c = i % n, hl = 1, vl = 1, j;
      for (j = c - 1; j >= 0 && st.v[r * n + j] === SHIP; j--) hl++;
      for (j = c + 1; j < n && st.v[r * n + j] === SHIP; j++) hl++;
      for (j = r - 1; j >= 0 && st.v[j * n + c] === SHIP; j--) vl++;
      for (j = r + 1; j < n && st.v[j * n + c] === SHIP; j++) vl++;
      if (hl > M || vl > M) { set(P, st, i, WATER); changed = true; }
    }
    if (changed) return true;
    // Where each ship length can still go: as many places as ships means all of them;
    // the last ship of a length must use the cells every place shares.
    for (var L = M; L >= 1; L--) {
      if (!rem[L]) continue;
      var list = [];
      eachPlacement(P, st, L, function (cells, existing) { if (!existing) list.push(cells); });
      if (!list.length) { st.bad = true; return false; }
      if (list.length === rem[L]) {
        if (!apart(n, list)) { st.bad = true; return false; }
        list.forEach(function (cells) {
          cells.forEach(function (x) { if (set(P, st, x, SHIP)) changed = true; });
          capEnds(P, st, cells);
        });
        if (changed) return true;
      } else if (rem[L] === 1) {
        var common = list[0].filter(function (x) { return list.every(function (cl) { return cl.indexOf(x) >= 0; }); });
        common.forEach(function (x) { if (set(P, st, x, SHIP)) changed = true; });
        if (changed) return true;
      }
    }
    return changed;
  }

  function capEnds(P, st, cells) {
    var n = P.n, a = cells[0], b = cells[cells.length - 1], o1 = nb(n, a), o2 = nb(n, b);
    if (cells.length === 1) { o1.forEach(function (e) { if (e >= 0) set(P, st, e, WATER); }); return; }
    if (b - a < n) { if (o1[2] >= 0) set(P, st, o1[2], WATER); if (o2[3] >= 0) set(P, st, o2[3], WATER); }
    else { if (o1[0] >= 0) set(P, st, o1[0], WATER); if (o2[1] >= 0) set(P, st, o2[1], WATER); }
  }

  // Do these placements keep apart (no shared or touching cells)?
  function apart(n, list) {
    for (var a = 0; a < list.length; a++) {
      for (var b = a + 1; b < list.length; b++) {
        for (var x = 0; x < list[a].length; x++) {
          for (var y = 0; y < list[b].length; y++) {
            var p = list[a][x], q = list[b][y];
            if (Math.abs(((p / n) | 0) - ((q / n) | 0)) <= 1 && Math.abs(p % n - q % n) <= 1) return false;
          }
        }
      }
    }
    return true;
  }

  // ------------------------------------------------------------------ tier 3
  function choose(a, b) { var r = 1; for (var i = 1; i <= b; i++) r = r * (a - b + i) / i; return r; }

  // Every way to fill one row (or column) that fits its number, the ships left and the
  // known cells around it; a cell that is the same in every way is decided.
  function linePass(P, st, k, col, rem, M) {
    var n = P.n, idx = [], perp = col ? 1 : n, i;
    for (i = 0; i < n; i++) idx.push(col ? i * n + k : k * n + i);
    var need = (col ? P.cols[k] - st.cs[k] : P.rows[k] - st.rs[k]), U = [];
    idx.forEach(function (x, p) { if (st.v[x] === UNKNOWN) U.push(p); });
    if (!U.length || choose(U.length, need) > LINE_LIMIT) return false;
    var line = new Int8Array(n), shipAll = new Uint8Array(n), waterAll = new Uint8Array(n), valid = 0;
    for (i = 0; i < n; i++) { line[i] = st.v[idx[i]]; shipAll[i] = 1; waterAll[i] = 1; }
    function sideOf(p, s) {
      var x = idx[p];
      if (col) { var c = x % n; return s < 0 ? (c > 0 ? x - 1 : -1) : (c < n - 1 ? x + 1 : -1); }
      return s < 0 ? (x - n >= 0 ? x - n : -1) : (x + n < P.N ? x + n : -1);
    }
    function check() {
      var tally = [0, 0, 0, 0, 0, 0];
      for (var a = 0; a < n;) {
        if (line[a] !== SHIP) { a++; continue; }
        var b = a;
        while (b + 1 < n && line[b + 1] === SHIP) b++;
        var L = b - a + 1, p;
        var known = true;
        for (p = a; p <= b; p++) if (st.v[idx[p]] !== SHIP) known = false;
        var endsKnown = (a === 0 || st.v[idx[a - 1]] === WATER) && (b === n - 1 || st.v[idx[b + 1]] === WATER);
        // A ship already finished may be longer than every ship still missing.
        if (L > M && !(known && endsKnown)) return false;
        if (L >= 2) {
          for (p = a; p <= b; p++) if (isShip(st, sideOf(p, -1)) || isShip(st, sideOf(p, 1))) return false;
          if (!(known && endsKnown)) tally[L]++;
        } else if (isWater(st, sideOf(a, -1)) && isWater(st, sideOf(a, 1))) {
          if (!(known && endsKnown)) tally[1]++;
        }
        a = b + 1;
      }
      for (var t = 1; t <= 5; t++) if (tally[t] > rem[t]) return false;
      return true;
    }
    function test() {
      if (!check()) return;
      valid++;
      for (var p = 0; p < n; p++) { if (line[p] !== SHIP) shipAll[p] = 0; if (line[p] !== WATER) waterAll[p] = 0; }
    }
    // Choose which unknown cells are ship; the ones skipped are water.
    function fill(from, left) {
      var u;
      if (!left) {
        for (u = from; u < U.length; u++) line[U[u]] = WATER;
        test();
        for (u = from; u < U.length; u++) line[U[u]] = UNKNOWN;
        return;
      }
      for (u = from; u <= U.length - left; u++) {
        line[U[u]] = SHIP;
        fill(u + 1, left - 1);
        line[U[u]] = WATER;
      }
      for (u = from; u <= U.length - left; u++) line[U[u]] = UNKNOWN;
    }
    fill(0, need);
    if (!valid) { st.bad = true; return false; }
    var changed = false;
    U.forEach(function (p) {
      if (shipAll[p]) { if (set(P, st, idx[p], SHIP)) changed = true; }
      else if (waterAll[p]) { if (set(P, st, idx[p], WATER)) changed = true; }
    });
    return changed;
  }

  function wholePass(P, st) {
    var n = P.n, runs = runsOf(P, st), rem = remaining(P, runs);
    if (!rem) { st.bad = true; return false; }
    var M = longestLeft(rem), changed = false, k, i;
    // Pieces that can only grow one way: cells every possible ship through the piece
    // uses are ship; a neighbour no such ship uses is water.
    for (k = 0; k < runs.length; k++) {
      var run = runs[k];
      if (run.complete) continue;
      var hit = null, union = new Uint8Array(P.N), count = 0;
      for (var L = Math.max(run.len, 1); L <= M; L++) {
        if (!rem[L]) continue;
        eachPlacement(P, st, L, function (cells, existing) {
          if (existing) return;
          for (var x = 0; x < run.cells.length; x++) if (cells.indexOf(run.cells[x]) < 0) return;
          count++;
          cells.forEach(function (y) { union[y] = 1; });
          hit = hit ? hit.filter(function (y) { return cells.indexOf(y) >= 0; }) : cells.slice();
        });
      }
      if (!count) { st.bad = true; return false; }
      hit.forEach(function (y) { if (set(P, st, y, SHIP)) changed = true; });
      run.cells.forEach(function (x) {
        nb(n, x).forEach(function (y) { if (y >= 0 && st.v[y] === UNKNOWN && !union[y]) { set(P, st, y, WATER); changed = true; } });
      });
      if (st.bad) return false;
    }
    if (changed) return true;
    // Cells no ship left can reach are water.
    var cover = new Uint8Array(P.N);
    for (L = 1; L <= M; L++) {
      if (!rem[L]) continue;
      eachPlacement(P, st, L, function (cells, existing) { if (!existing) cells.forEach(function (y) { cover[y] = 1; }); });
    }
    for (i = 0; i < P.N; i++) if (st.v[i] === UNKNOWN && !cover[i]) { set(P, st, i, WATER); changed = true; }
    if (changed) return true;
    // Whole rows and columns.
    for (k = 0; k < n && !st.bad; k++) if (linePass(P, st, k, false, rem, M)) return true;
    for (k = 0; k < n && !st.bad; k++) if (linePass(P, st, k, true, rem, M)) return true;
    return false;
  }

  // ------------------------------------------------------------------ tier 4
  // Up to tier 3 to a fixed point, without what-ifs.
  function settle(P, st, maxTier) {
    for (var guard = 0; guard < 400; guard++) {
      if (!basic(P, st)) return false;
      if (!st.unknown) return !st.bad;
      if (maxTier >= 2 && fleetPass(P, st)) continue;
      if (st.bad) return false;
      if (maxTier >= 3 && wholePass(P, st)) continue;
      return !st.bad;
    }
    return !st.bad;
  }

  // Try one cell both ways; a way that breaks the grid proves the other. Cells next to
  // known ship pieces first, then cells in the fullest rows and columns.
  function trialPass(P, st) {
    var n = P.n, cand = [], i;
    for (i = 0; i < P.N; i++) {
      if (st.v[i] !== UNKNOWN) continue;
      var near = nb(n, i).some(function (j) { return isShip(st, j); });
      var r = (i / n) | 0, c = i % n;
      var tight = Math.min(st.ru[r] - (P.rows[r] - st.rs[r]), st.cu[c] - (P.cols[c] - st.cs[c]));
      cand.push({ i: i, score: (near ? 0 : 100) + tight });
    }
    cand.sort(function (a, b) { return a.score - b.score || a.i - b.i; });
    for (var k = 0; k < cand.length && k < TRIAL_CELLS; k++) {
      i = cand[k].i;
      for (var val = SHIP; val >= WATER; val--) {
        var t = copyState(st);
        set(P, t, i, val);
        if (!settle(P, t, 3)) { set(P, st, i, val === SHIP ? WATER : SHIP); return true; }
      }
    }
    return false;
  }

  // ------------------------------------------------------------------ rater
  function fleetDone(P, st) {
    if (st.unknown || st.bad) return false;
    var runs = runsOf(P, st), rem = remaining(P, runs);
    if (!rem) return false;
    for (var L = 1; L <= 5; L++) if (rem[L]) return false;
    return runs.every(function (r) { return r.complete; });
  }

  function rate(P, maxTier) {
    maxTier = maxTier || 4;
    var st = newState(P), tier = 1, steps = 0;
    seed(P, st);
    for (;;) {
      steps++;
      if (!basic(P, st)) break;
      if (!st.unknown) break;
      if (maxTier >= 2 && fleetPass(P, st)) { tier = Math.max(tier, 2); continue; }
      if (st.bad) break;
      if (maxTier >= 3 && wholePass(P, st)) { tier = Math.max(tier, 3); continue; }
      if (st.bad) break;
      if (maxTier >= 4 && trialPass(P, st)) { tier = 4; continue; }
      break;
    }
    return { solved: fleetDone(P, st), broken: st.bad, tier: tier, steps: steps, state: st };
  }

  // ------------------------------------------------------------------ brute-force counter
  // Independent of the rater: places the fleet ship by ship (longest first, ships of one
  // length in increasing order), checking only the plain rules. Returns the number of
  // solutions up to `limit`, or -1 when the node budget runs out.
  function countSolutions(P, limit, budget) {
    limit = limit || 2; budget = budget || COUNT_NODES;
    var n = P.n, N = n * n, occ = new Uint8Array(N), adj = new Uint8Array(N);
    var rp = new Int16Array(n), cp = new Int16Array(n), found = 0, nodes = 0, over = false;
    var order = P.fleet.slice().sort(function (a, b) { return b - a; });
    var mustShip = [], i;
    for (i = 0; i < N; i++) if (P.hints[i] !== '.' && P.hints[i] !== 'W') mustShip.push(i);
    var pos = {};
    order.forEach(function (L) {
      if (pos[L]) return;
      pos[L] = [];
      for (var d = 0; d < (L === 1 ? 1 : 2); d++) {
        for (var r = 0; r + (d ? L - 1 : 0) < n; r++) {
          for (var c = 0; c + (d ? 0 : L - 1) < n; c++) {
            var cells = [], shapes = [];
            for (var k = 0; k < L; k++) {
              cells.push((r + (d ? k : 0)) * n + c + (d ? 0 : k));
              shapes.push(L === 1 ? 'S' : k === 0 ? (d ? 'T' : 'L') : k === L - 1 ? (d ? 'B' : 'R') : 'M');
            }
            pos[L].push({ cells: cells, shapes: shapes });
          }
        }
      }
    });
    function can(p) {
      for (var k = 0; k < p.cells.length; k++) {
        var x = p.cells[k], h = P.hints[x];
        if (occ[x] || adj[x] || h === 'W') return false;
        if (h !== '.' && h !== p.shapes[k]) return false;
        if (rp[(x / n) | 0] + 1 > P.rows[(x / n) | 0] || cp[x % n] + 1 > P.cols[x % n]) return false;
      }
      // A ship across adds all its cells to one row.
      var r0 = (p.cells[0] / n) | 0, r1 = (p.cells[p.cells.length - 1] / n) | 0;
      if (r0 === r1 && rp[r0] + p.cells.length > P.rows[r0]) return false;
      var c0 = p.cells[0] % n;
      if (r0 !== r1 && cp[c0] + p.cells.length > P.cols[c0]) return false;
      return true;
    }
    function mark(p, dv) {
      p.cells.forEach(function (x) {
        var r = (x / n) | 0, c = x % n;
        occ[x] += dv; rp[r] += dv; cp[c] += dv;
        for (var y = r - 1; y <= r + 1; y++) for (var z = c - 1; z <= c + 1; z++) {
          if (y >= 0 && y < n && z >= 0 && z < n && (y !== r || z !== c)) adj[y * n + z] += dv;
        }
      });
    }
    // A cell a later ship could still use.
    function open(x) { return !occ[x] && !adj[x] && P.hints[x] !== 'W'; }
    function feasible() {
      for (var k = 0; k < mustShip.length; k++) { var x = mustShip[k]; if (!occ[x] && adj[x]) return false; }
      for (var r = 0; r < n; r++) {
        var needR = P.rows[r] - rp[r], needC = P.cols[r] - cp[r];
        if (needR > 0) { var fr = 0; for (var c = 0; c < n; c++) if (open(r * n + c)) fr++; if (fr < needR) return false; }
        if (needC > 0) { var fc = 0; for (var y = 0; y < n; y++) if (open(y * n + r)) fc++; if (fc < needC) return false; }
      }
      return true;
    }
    function rec(k, start) {
      if (over || found >= limit) return;
      if (++nodes > budget) { over = true; return; }
      if (k === order.length) {
        for (var r = 0; r < n; r++) if (rp[r] !== P.rows[r] || cp[r] !== P.cols[r]) return;
        for (var m = 0; m < mustShip.length; m++) if (!occ[mustShip[m]]) return;
        found++;
        return;
      }
      var L = order[k], list = pos[L], from = k > 0 && order[k - 1] === L ? start : 0;
      for (var p = from; p < list.length; p++) {
        if (!can(list[p])) continue;
        mark(list[p], 1);
        if (feasible()) rec(k + 1, p + 1);
        mark(list[p], -1);
        if (over || found >= limit) return;
      }
    }
    rec(0, 0);
    return over ? -1 : found;
  }

  // ------------------------------------------------------------------ generation
  function hintCount(h) { var c = 0; for (var i = 0; i < h.length; i++) if (h[i] !== '.') c++; return c; }

  // Adds given cells until the level's logic finishes the puzzle: each new one is a cell
  // the solver could not decide, a ship piece more often than water.
  function addHints(P, shapes, maxTier, rules, rng) {
    for (var guard = 0; guard < P.N; guard++) {
      var r = rate(P, maxTier);
      if (r.solved) return true;
      if (r.broken) return false;
      var ships = [], water = [];
      for (var i = 0; i < P.N; i++) {
        if (r.state.v[i] !== UNKNOWN || P.hints[i] !== '.') continue;
        (shapes[i] === '.' ? water : ships).push(i);
      }
      var pool = ships.length && (!water.length || rng.float() < rules.shipShare) ? ships : water;
      if (!pool.length) return false;
      var c = rng.pick(pool);
      P.hints[c] = shapes[c] === '.' ? 'W' : shapes[c];
      if (P.hints[c] === 'M') P.mids.push(c);
    }
    return false;
  }

  function setHint(P, i, h) {
    P.hints[i] = h;
    P.mids = [];
    for (var k = 0; k < P.N; k++) if (P.hints[k] === 'M') P.mids.push(k);
  }

  // Removes given cells in random order while the level's logic still finishes.
  function trim(P, maxTier, rng, tries) {
    var order = [];
    for (var i = 0; i < P.N; i++) if (P.hints[i] !== '.') order.push(i);
    rng.shuffle(order);
    for (var k = 0; k < order.length && (tries == null || k < tries); k++) {
      var c = order[k], h = P.hints[c];
      setHint(P, c, '.');
      if (!rate(P, maxTier).solved) setHint(P, c, h);
    }
  }

  // Gives a few cells back (only while the puzzle still needs its level's logic).
  function extra(P, shapes, rules, rng) {
    var open = [];
    for (var i = 0; i < P.N; i++) if (P.hints[i] === '.') open.push(i);
    rng.shuffle(open);
    var added = 0;
    for (var k = 0; k < open.length && added < rules.extra; k++) {
      var c = open[k];
      // Prefer ship pieces: they are the friendly kind of help.
      if (shapes[c] === '.' && rng.float() < rules.shipShare) continue;
      setHint(P, c, shapes[c] === '.' ? 'W' : shapes[c]);
      if (rules.minTier > 1 && rate(P, rules.minTier - 1).solved) setHint(P, c, '.');
      else added++;
    }
  }

  function sameShips(P, st, ship) {
    for (var i = 0; i < P.N; i++) if ((st.v[i] === SHIP) !== (ship[i] === 1)) return false;
    return true;
  }

  // One puzzle for a book slot. Same arguments, same puzzle, on any machine.
  function generate(seedKey, size, level, ordinal, salt) {
    var n = +size, rules = levelRules(n, level);
    if (!rules) throw new Error('Level ' + level + ' is not offered at ' + n + ' x ' + n);
    var fleet = FLEETS[n];
    for (var attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
      var rng = makeRng(['bs1', seedKey, n, level, ordinal, salt || 0, attempt].join('/'));
      var ship = placeFleet(n, fleet, rng);
      if (!ship) continue;
      var shapes = shapesOf(n, ship), lc = lineCounts(n, ship);
      var hints = [];
      for (var i = 0; i < n * n; i++) hints.push('.');
      var P = makePuzzle(n, fleet, lc.rows, lc.cols, hints);
      // Expert: build and trim with Hard logic first (fast), then try a limited number of
      // further removals that need what-ifs.
      var buildTier = rules.tier === 4 ? 3 : rules.tier;
      if (!addHints(P, shapes, buildTier, rules, rng)) continue;
      trim(P, buildTier, rng);
      if (rules.tier === 4) trim(P, 4, rng, EXPERT_TRIES);
      var r = rate(P, rules.tier);
      if (!r.solved || r.tier < rules.minTier) continue;
      if (rules.extra) {
        extra(P, shapes, rules, rng);
        r = rate(P, rules.tier);
        if (!r.solved) continue;
      }
      // The rater's answer must be the fleet the numbers came from.
      if (!sameShips(P, r.state, ship)) continue;
      // Second opinion from the brute-force counter where it is fast enough.
      if (n <= COUNT_MAX_SIZE && countSolutions(P, 2) !== 1) continue;
      return toWire(P, ship, level, r, { ordinal: ordinal, salt: salt || 0, attempt: attempt });
    }
    return null;
  }

  // ------------------------------------------------------------------ wire format
  // Plain-data form (structured-clone and JSON friendly) used everywhere outside the engine.
  function toWire(P, ship, level, rating, meta) {
    var s = '', h = P.hints.join('');
    for (var i = 0; i < P.N; i++) s += ship[i] ? '1' : '0';
    return {
      size: P.n,
      level: level,
      ordinal: meta.ordinal,
      salt: meta.salt,
      attempt: meta.attempt,
      fleet: P.fleet.join(''),
      rows: P.rows.join(','),
      cols: P.cols.join(','),
      ships: s,
      hints: h,
      hintCount: hintCount(P.hints),
      tier: rating.tier,
      steps: rating.steps,
      key: P.n + '|' + P.rows.join(',') + '|' + P.cols.join(',') + '|' + h
    };
  }

  function fromWire(w) {
    var n = +w.size, ship = new Uint8Array(n * n);
    for (var i = 0; i < n * n; i++) ship[i] = w.ships[i] === '1' ? 1 : 0;
    var fleet = String(w.fleet).split('').map(Number);
    var rows = String(w.rows).split(',').map(Number), cols = String(w.cols).split(',').map(Number);
    var P = makePuzzle(n, fleet, rows, cols, w.hints.split(''));
    return { n: n, puzzle: P, ship: ship, shapes: shapesOf(n, ship), hints: P.hints, rows: rows, cols: cols, fleet: fleet };
  }

  // Do the ship cells make exactly this fleet, straight and not touching?
  function isFleet(n, ship, fleet) {
    var shapes = shapesOf(n, ship), seen = new Uint8Array(n * n), lens = [], i;
    for (i = 0; i < n * n; i++) {
      if (!ship[i] || seen[i]) continue;
      var r = (i / n) | 0, c = i % n, len = 1, step = 0;
      if (shapes[i] === 'L') step = 1; else if (shapes[i] === 'T') step = n; else if (shapes[i] !== 'S') return false;
      seen[i] = 1;
      if (step) for (var j = i + step; ; j += step) { seen[j] = 1; len++; if (shapes[j] !== 'M') break; }
      lens.push(len);
      // Corners: no ship cell diagonally next to any cell of this ship.
      for (var k = 0, x = i; k < len; k++, x += step || 0) {
        var xr = (x / n) | 0, xc = x % n;
        for (var dy = -1; dy <= 1; dy += 2) for (var dx = -1; dx <= 1; dx += 2) {
          var y = xr + dy, z = xc + dx;
          if (y >= 0 && y < n && z >= 0 && z < n && ship[y * n + z]) return false;
        }
        if (!step) break;
      }
      void r; void c;
    }
    lens.sort(function (a, b) { return b - a; });
    var want = fleet.slice().sort(function (a, b) { return b - a; });
    return lens.join(',') === want.join(',');
  }

  // Full check of a wire puzzle. Returns a list of problems (empty = valid).
  // opts.structureOnly skips the (slower) logic proof, for re-checking on the page a
  // puzzle that a worker has already proved. opts.count also runs the brute-force counter.
  function validate(w, opts) {
    var problems = [];
    if (!w || SIZES.indexOf(+w.size) < 0) return ['unknown size'];
    var n = +w.size, N2 = n * n;
    if (typeof w.ships !== 'string' || w.ships.length !== N2 || !/^[01]+$/.test(w.ships)) return ['bad ships'];
    if (typeof w.hints !== 'string' || w.hints.length !== N2 || !/^[.WSTBLRM]+$/.test(w.hints)) return ['bad hints'];
    if (String(w.fleet) !== FLEETS[n].join('')) return ['bad fleet'];
    var pz = fromWire(w);
    if (pz.rows.length !== n || pz.cols.length !== n) return ['bad numbers'];
    if (!isFleet(n, pz.ship, pz.fleet)) problems.push('the ships are not the fleet');
    var lc = lineCounts(n, pz.ship);
    if (lc.rows.join(',') !== pz.rows.join(',') || lc.cols.join(',') !== pz.cols.join(',')) problems.push('the numbers do not match the ships');
    for (var i = 0; i < N2; i++) {
      var h = pz.hints[i];
      if (h === '.') continue;
      if (h === 'W' ? pz.ship[i] : h !== pz.shapes[i]) { problems.push('given cell ' + i + ' does not match the ships'); break; }
    }
    if (!problems.length && !(opts && opts.structureOnly)) {
      // Logic proof: every deduction holds in every solution, so finishing the grid shows
      // the answer is the only one.
      var r = rate(pz.puzzle, 4);
      if (!r.solved || !sameShips(pz.puzzle, r.state, pz.ship)) problems.push('not solvable by logic');
      if (opts && opts.count) {
        var count = countSolutions(pz.puzzle, 2, opts.budget);
        if (count !== 1) problems.push(count === 0 ? 'no solution' : count < 0 ? 'solution count over budget' : 'more than one solution');
      }
    }
    return problems;
  }

  return {
    SIZES: SIZES,
    LEVELS: LEVELS,
    SIZE_LEVELS: SIZE_LEVELS,
    FLEETS: FLEETS,
    SHIP_NAMES: SHIP_NAMES,
    COUNT_MAX_SIZE: COUNT_MAX_SIZE,
    levelRules: levelRules,
    makeRng: makeRng,
    hashString: hashString,
    generate: generate,
    validate: validate,
    fromWire: fromWire,
    makePuzzle: makePuzzle,
    rate: rate,
    countSolutions: countSolutions,
    shapesOf: shapesOf,
    // Building blocks, exposed for the test and tuning scripts.
    internals: { placeFleet: placeFleet, lineCounts: lineCounts, isFleet: isFleet, fleetCounts: fleetCounts, newState: newState, seed: seed, set: set, basic: basic, fleetPass: fleetPass, wholePass: wholePass, settle: settle, copyState: copyState, linePass: linePass, runsOf: runsOf, remaining: remaining }
  };
}

(function (root) {
  root.KS = root.KS || {};
  root.KS.engineFactory = BattleshipsEngineFactory;
  root.KS.engine = BattleshipsEngineFactory();
})(typeof self !== 'undefined' ? self : this);
