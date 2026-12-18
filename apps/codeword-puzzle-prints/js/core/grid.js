/*
 * The grid: where the black squares go, and the words that fill it.
 *
 * Two kinds of pattern, both symmetric under a half turn like a printed crossword, with words of
 * 3 letters or more, none longer than maxRun, and the white squares in one connected piece:
 *   - pattern(): the dense one. Every white square sits in an across word and a down word. It needs
 *     a big word list: a theme list fills about a fifth of it at best.
 *   - openPattern(): the lattice of newspaper codewords, where some squares sit in one word only.
 *     A theme list can fill all of it, so books with theme words use this one.
 *
 * The filler is a backtracking search: the slot with the fewest words that still fit goes first,
 * every word placed is checked against its crossings, and no word appears twice in a grid. Words
 * come from the common lists (the most common first, with some chance), the buyer's theme words
 * ahead of them all. A search that runs too
 * long gives up, and the caller tries a fresh pattern.
 */
(function (root) {
  'use strict';
  var CX = root.CX = root.CX || {};
  var W = CX.words, A = 65;
  // The edge a buyer's theme word gets over an everyday word, in the filler's log-count score.
  var THEME_BONUS = 4;
  // Repairs tried per slot of the grid, and the search each may spend.
  var REPAIRS = 30, REPAIR_NODES = 800;

  // ---------- the pattern ----------

  // Runs of white squares along a line: [[start, length]] (indexes along the line).
  function runsOf(get, n) {
    var out = [], s = -1;
    for (var i = 0; i <= n; i++) {
      var white = i < n && !get(i);
      if (white && s < 0) s = i;
      else if (!white && s >= 0) { out.push([s, i - s]); s = -1; }
    }
    return out;
  }

  function lineOk(b, n, r, c, horiz) {
    var runs = horiz ? runsOf(function (i) { return b[r * n + i]; }, n) : runsOf(function (i) { return b[i * n + c]; }, n);
    for (var i = 0; i < runs.length; i++) if (runs[i][1] < 3) return false;
    return true;
  }

  // Would black squares at k (and its half-turn twin) leave every word at least 3 long?
  function canBlack(b, n, k) {
    var t = n * n - 1 - k, was = b[k], wasT = b[t];
    b[k] = 1; b[t] = 1;
    var ok = true, cells = k === t ? [k] : [k, t];
    for (var i = 0; i < cells.length && ok; i++) {
      var r = Math.floor(cells[i] / n), c = cells[i] % n;
      ok = lineOk(b, n, r, 0, true) && lineOk(b, n, 0, c, false);
    }
    b[k] = was; b[t] = wasT;
    return ok;
  }

  function connected(b, n) {
    var start = -1, whites = 0;
    for (var i = 0; i < n * n; i++) if (!b[i]) { whites++; if (start < 0) start = i; }
    if (start < 0) return false;
    var seen = new Uint8Array(n * n), stack = [start], count = 0;
    seen[start] = 1;
    while (stack.length) {
      var k = stack.pop(), r = Math.floor(k / n), c = k % n;
      count++;
      [[r - 1, c], [r + 1, c], [r, c - 1], [r, c + 1]].forEach(function (q) {
        if (q[0] < 0 || q[1] < 0 || q[0] >= n || q[1] >= n) return;
        var j = q[0] * n + q[1];
        if (!b[j] && !seen[j]) { seen[j] = 1; stack.push(j); }
      });
    }
    return count === whites;
  }

  /*
   * A pattern of black squares (1) for an n x n grid. opts: { maxRun, black: [min, max] share }.
   * Long runs are split first; then a few more blacks may go in at random, for variety.
   */
  function pattern(n, rng, opts) {
    opts = opts || {};
    var maxRun = opts.maxRun || Math.min(n, 8), lo = (opts.black || [0.15, 0.24])[0], hi = (opts.black || [0.15, 0.24])[1];
    for (var attempt = 0; attempt < 200; attempt++) {
      var b = new Uint8Array(n * n), stuck = false;
      for (var guard = 0; guard < n * n && !stuck; guard++) {
        // every run longer than maxRun, across and down
        var long = [];
        for (var r = 0; r < n; r++) runsOf(function (i) { return b[r * n + i]; }, n).forEach(function (x) { if (x[1] > maxRun) long.push({ h: true, line: r, s: x[0], len: x[1] }); });
        for (var c = 0; c < n; c++) runsOf(function (i) { return b[i * n + c]; }, n).forEach(function (x) { if (x[1] > maxRun) long.push({ h: false, line: c, s: x[0], len: x[1] }); });
        if (!long.length) break;
        // a run picked at random; one with no place for a black square yet is skipped for now
        var opts2 = null;
        rng.shuffle(long);
        for (var li = 0; li < long.length; li++) {
          var run = long[li], here = [];
          for (var p = run.s; p < run.s + run.len; p++) {
            var before = p - run.s, after = run.s + run.len - 1 - p;
            if ((before && before < 3) || (after && after < 3)) continue;
            var k = run.h ? run.line * n + p : p * n + run.line;
            if (canBlack(b, n, k)) here.push(k);
          }
          // a run with no place now may get one once other blacks are in
          if (here.length) { opts2 = here; break; }
        }
        if (!opts2) { stuck = true; break; }
        var pick = opts2[rng.int(opts2.length)];
        b[pick] = 1; b[n * n - 1 - pick] = 1;
      }
      if (stuck) continue;
      // big open areas (3 x 5 white squares or more) are stacks of long words, the hardest to
      // fill with common words: a black square goes into each, where one is allowed
      for (var g2 = 0; g2 < n * n && !stuck; g2++) {
        var open = whiteBlock(b, n);
        if (!open) break;
        var inside = [];
        for (var i = 0; i < open.h; i++) for (var j = 0; j < open.w; j++) {
          var kk = (open.r + i) * n + open.c + j;
          if (canBlack(b, n, kk)) inside.push(kk);
        }
        rng.shuffle(inside);
        var put = false;
        for (var q = 0; q < inside.length && !put; q++) {
          b[inside[q]] = 1; b[n * n - 1 - inside[q]] = 1;
          if (connected(b, n)) put = true;
          else { b[inside[q]] = 0; b[n * n - 1 - inside[q]] = 0; }
        }
        if (!put) stuck = true;
      }
      if (stuck) continue;
      var target = lo + rng.next() * (hi - lo), blacks = count(b);
      for (var tries = 0; blacks / (n * n) < target && tries < n * n * 3; tries++) {
        var k2 = rng.int(n * n);
        if (b[k2] || !canBlack(b, n, k2)) continue;
        b[k2] = 1; b[n * n - 1 - k2] = 1;
        if (!connected(b, n)) { b[k2] = 0; b[n * n - 1 - k2] = 0; continue; }
        blacks = count(b);
      }
      var share = count(b) / (n * n);
      if (share < lo - 0.02 || share > hi + 0.03 || !connected(b, n)) continue;
      return b;
    }
    return null;
  }

  // Is this a good open pattern: words of 3 or more, every white square in a word, one piece?
  function openOk(b, n) {
    for (var l = 0; l < n; l++) {
      var runs = runsOf(function (i) { return b[l * n + i]; }, n).concat(runsOf(function (i) { return b[i * n + l]; }, n));
      for (var i = 0; i < runs.length; i++) if (runs[i][1] === 2) return false;
    }
    var S = slots(b, n);
    for (var k = 0; k < n * n; k++) if (!b[k] && S.across[k] < 0 && S.down[k] < 0) return false;
    return connected(b, n);
  }

  /*
   * An open pattern for an odd n: words run along every second row and column, and black squares
   * (with their half-turn twins) cut the ones longer than maxRun. Returns null when none is found.
   */
  function openPattern(n, rng, opts) {
    var maxRun = (opts || {}).maxRun || Math.min(n, 8);
    for (var attempt = 0; attempt < 300; attempt++) {
      var b = new Uint8Array(n * n), stuck = false;
      for (var r = 1; r < n; r += 2) for (var c = 1; c < n; c += 2) b[r * n + c] = 1;
      while (!stuck) {
        var long = slots(b, n).list.filter(function (s) { return s.n > maxRun; });
        if (!long.length) return openOk(b, n) ? b : null;
        var cells = rng.shuffle(rng.pick(long).cells.slice());
        stuck = true;
        for (var i = 0; i < cells.length && stuck; i++) {
          var k = cells[i], t = n * n - 1 - k;
          b[k] = 1; b[t] = 1;
          if (openOk(b, n)) stuck = false; else { b[k] = 0; b[t] = 0; }
        }
      }
    }
    return null;
  }
  function count(b) { var s = 0; for (var i = 0; i < b.length; i++) s += b[i]; return s; }

  // The first all-white 3 x 5 or 5 x 3 area: { r, c, h, w }, or null.
  function whiteBlock(b, n) {
    var shapes = [[3, 5], [5, 3]];
    for (var s = 0; s < 2; s++) {
      var h = shapes[s][0], w = shapes[s][1];
      for (var r = 0; r + h <= n; r++) for (var c = 0; c + w <= n; c++) {
        var all = true;
        for (var i = 0; i < h && all; i++) for (var j = 0; j < w; j++) if (b[(r + i) * n + c + j]) { all = false; break; }
        if (all) return { r: r, c: c, h: h, w: w };
      }
    }
    return null;
  }

  // The words of a pattern: [{ cells: [index], h: bool, n }], and per cell its across and down slot
  // (-1: the square is in no word that way).
  // A lone square between two blacks is no word.
  function slots(b, n) {
    var out = [], across = new Int16Array(n * n).fill(-1), down = new Int16Array(n * n).fill(-1);
    for (var r = 0; r < n; r++) runsOf(function (i) { return b[r * n + i]; }, n).forEach(function (x) {
      if (x[1] < 2) return;
      var cells = [];
      for (var i = 0; i < x[1]; i++) { cells.push(r * n + x[0] + i); across[r * n + x[0] + i] = out.length; }
      out.push({ cells: cells, h: true, n: x[1] });
    });
    for (var c = 0; c < n; c++) runsOf(function (i) { return b[i * n + c]; }, n).forEach(function (x) {
      if (x[1] < 2) return;
      var cells = [];
      for (var i = 0; i < x[1]; i++) { cells.push((x[0] + i) * n + c); down[(x[0] + i) * n + c] = out.length; }
      out.push({ cells: cells, h: false, n: x[1] });
    });
    return { list: out, across: across, down: down };
  }

  // ---------- the fill ----------

  /*
   * Fills pattern b (n x n) with words of lex. Returns { letters: 'ABC#...' } or null.
   * opts: { nodes (search limit), themeBonus (how strongly the buyer's own words of lex.own are
   * favoured, 0: not at all), avoid: { word: times } (theme words the book's other puzzles use already) }.
   * The result's theme: the buyer's words in the grid.
   */
  function fill(b, n, lex, rng, opts) {
    opts = opts || {};
    var S = slots(b, n), list = S.list, ns = list.length;
    var letters = new Int8Array(n * n).fill(-1);
    var filled = new Uint8Array(ns), cnt = new Int32Array(ns).fill(-1);
    var used = {};      // word -> 1
    var nodes = 0, limit = opts.nodes || 4000;
    var ownIdx = lex.ownIdx || {}, bonus = opts.themeBonus === undefined ? THEME_BONUS : +opts.themeBonus;
    var cross = list.map(function (s) {
      return s.cells.map(function (k) { return s.h ? S.down[k] : S.across[k]; });
    });
    for (var i = 0; i < ns; i++) if (!lex.fill[list[i].n]) return null;

    // the words that fit slot s now, as a bitset (null: no letter known yet, every word fits)
    function mask(s) {
      var sl = list[s], L = lex.fill[sl.n], m = null;
      for (var q = 0; q < sl.n; q++) {
        var ch = letters[sl.cells[q]];
        if (ch < 0) continue;
        var bs = L.bits[q * 26 + ch];
        if (!m) m = bs.slice();
        else for (var w = 0; w < L.nw; w++) m[w] &= bs[w];
      }
      return m;
    }
    function countOf(s) {
      if (cnt[s] >= 0) return cnt[s];
      var m = mask(s), L = lex.fill[list[s].n], c = 0;
      if (!m) c = L.words.length;
      else for (var w = 0; w < L.nw; w++) if (m[w]) c += W.popcount(m[w]);
      cnt[s] = c;
      return c;
    }
    function wordAt(s) {
      var sl = list[s], str = '';
      for (var q = 0; q < sl.n; q++) str += String.fromCharCode(A + letters[sl.cells[q]]);
      return str;
    }
    function complete(s) {
      var sl = list[s];
      for (var q = 0; q < sl.n; q++) if (letters[sl.cells[q]] < 0) return false;
      return true;
    }

    // Places word w in slot s; returns the undo record, or null when a crossing dies.
    function place(s, w) {
      var sl = list[s], rec = { cells: [], slots: [s], words: [w], cnt: [] };
      filled[s] = 1; used[w] = 1;
      for (var q = 0; q < sl.n; q++) {
        var k = sl.cells[q];
        if (letters[k] < 0) { letters[k] = w.charCodeAt(q) - A; rec.cells.push(k); }
      }
      var ok = true;
      for (q = 0; q < sl.n && ok; q++) {
        var x = cross[s][q];
        if (x < 0 || filled[x]) continue;
        rec.cnt.push([x, cnt[x]]);
        cnt[x] = -1;
        if (complete(x)) {
          var xw = wordAt(x);
          if (lex.fill[xw.length].at[xw] === undefined || used[xw]) ok = false;
          else { filled[x] = 1; used[xw] = 1; rec.slots.push(x); rec.words.push(xw); }
        } else if (countOf(x) === 0) ok = false;
      }
      if (!ok) { undo(rec); return null; }
      return rec;
    }
    function undo(rec) {
      rec.cells.forEach(function (k) { letters[k] = -1; });
      rec.slots.forEach(function (s) { filled[s] = 0; });
      rec.words.forEach(function (w) { delete used[w]; });
      for (var i = rec.cnt.length - 1; i >= 0; i--) cnt[rec.cnt[i][0]] = -1;
    }

    /*
     * The words for slot s, best first. A sample of the words that fit (the most common words
     * favoured) is scored by how many words each leaves for the slots it crosses: a word that
     * leaves a crossing with nothing is dropped, and one that keeps the crossings open goes first.
     * The buyer's theme words that fit always join the sample, and score well ahead of the rest,
     * so every slot takes one when the crossings allow it.
     */
    function candidates(s, max) {
      var sl = list[s], m = mask(s), L = lex.fill[sl.n], pool = [], mine = [];
      var oi = bonus > 0 ? ownIdx[sl.n] || [] : [];
      for (var o0 = 0; o0 < oi.length; o0++) {
        var id = oi[o0];
        if (!m || m[id >> 5] & (1 << (id & 31))) mine.push(id);
      }
      if (!m) {
        for (var t = 0; t < 400; t++) pool.push(rng.int(L.words.length));
      } else {
        for (var w = 0; w < L.nw; w++) {
          var x = m[w];
          while (x) { var low = x & -x; pool.push(w * 32 + 31 - Math.clz32(low)); x ^= low; }
        }
      }
      // a sample, the core words three times as likely
      var keyed = pool.map(function (i) { return { i: i, k: rng.next() * (L.tier[i] ? 3 : 1) }; });
      keyed.sort(function (a, b) { return a.k - b.k; });
      keyed = rng.shuffle(mine).slice(0, 40).map(function (i) { return { i: i, own: 1 }; }).concat(keyed.slice(0, 60));
      // the crossings still open, with the words that fit them now
      var open = [];
      for (var q = 0; q < sl.n; q++) {
        var xs = cross[s][q];
        if (xs < 0 || filled[xs] || letters[sl.cells[q]] >= 0) continue;
        var xl = list[xs], pos = xl.cells.indexOf(sl.cells[q]);
        open.push({ q: q, pos: pos, m: mask(xs) || lex.fill[xl.n].all, L: lex.fill[xl.n] });
      }
      var scored = [], seen = {};
      for (var j = 0; j < keyed.length; j++) {
        var word = L.words[keyed[j].i];
        if (seen[word] || used[word]) continue;
        seen[word] = 1;
        var score = keyed[j].own ? bonus * worth(word) : L.tier[keyed[j].i] ? -1.6 : 0, dead = false;
        for (var o = 0; o < open.length && !dead; o++) {
          var op = open[o], bs = op.L.bits[op.pos * 26 + word.charCodeAt(op.q) - A], c = 0;
          for (var k = 0; k < op.L.nw; k++) { var v = op.m[k] & bs[k]; if (v) c += W.popcount(v); }
          if (!c) dead = true; else score += Math.log(c);
        }
        if (!dead) scored.push({ w: word, k: score + rng.next() * 1.2 });
      }
      scored.sort(function (a, b) { return b.k - a.k; });
      return scored.slice(0, max).map(function (x) { return x.w; });
    }

    // for the repairs: the whole state, kept and put back
    function snapshot() { return { letters: letters.slice(), filled: filled.slice(), used: Object.assign({}, used) }; }
    function restore(z) { letters.set(z.letters); filled.set(z.filled); used = z.used; }
    /*
     * What a theme word adds: a long one more than a short one (a 3-letter word like OWE says little
     * about the theme), and somewhat less each time the book's other puzzles use it already: a theme
     * word used before still beats an everyday word.
     */
    function uses(w) { return (opts.avoid && opts.avoid[w]) || 0; }
    function worth(w) { return (w.length >= 5 ? 1.3 : w.length === 4 ? 1 : 0.7) * (0.25 + 0.75 / (1 + uses(w))); }
    function fresh(w) { return lex.own[w] && !uses(w); }
    function themeScore() {
      var c = 0;
      for (var s = 0; s < ns; s++) { var w = wordAt(s); if (lex.own[w]) c += worth(w); }
      return c;
    }

    function search() {
      if (++nodes > limit) return false;
      var best = -1, bc = 1e9;
      for (var s = 0; s < ns; s++) {
        if (filled[s]) continue;
        var c = countOf(s);
        if (c === 0) return false;
        // ties: the longer slot first, it is the harder one to fill late
        if (c < bc || (c === bc && list[s].n > list[best].n)) { bc = c; best = s; }
      }
      if (best < 0) return true;
      var cands = candidates(best, 24);
      for (var i = 0; i < cands.length; i++) {
        var rec = place(best, cands[i]);
        if (!rec) continue;
        if (search()) return true;
        undo(rec);
        if (nodes > limit) return false;
      }
      return false;
    }

    if (!search()) return null;

    /*
     * Then more of the buyer's theme words, by small repairs: a slot without one is cleared with
     * the slots around it (its crossings and theirs), takes a theme word, and the cleared slots
     * are filled again. The change stays only when the grid gains theme words. Words that are not
     * yet in the book's other puzzles (opts.avoid) are tried first.
     */
    if (bonus > 0 && lex.own) {
      var have = themeScore();
      for (var it = 0, iters = REPAIRS * ns; it < iters; it++) {
        var cand = [];
        for (var s0 = 0; s0 < ns; s0++) if (ownIdx[list[s0].n] && !fresh(wordAt(s0))) cand.push(s0);
        if (!cand.length) break;
        var T = rng.pick(cand), inR = {}, ring = [T];
        inR[T] = 1;
        for (var d = 0; d < 2; d++) {
          var next = [];
          ring.forEach(function (x) { cross[x].forEach(function (y) { if (y >= 0 && !inR[y]) { inR[y] = 1; next.push(y); } }); });
          ring = next;
        }
        var z = snapshot(), region = Object.keys(inR).map(Number);
        region.forEach(function (x) { filled[x] = 0; delete used[wordAt(x)]; });
        region.forEach(function (x) {
          list[x].cells.forEach(function (k) { if ((S.across[k] < 0 || inR[S.across[k]]) && (S.down[k] < 0 || inR[S.down[k]])) letters[k] = -1; });
        });
        cnt.fill(-1);
        var Lt = lex.fill[list[T].n], m = mask(T), rec = null;
        var pool = rng.shuffle(ownIdx[list[T].n].slice()).sort(function (x, y) { return uses(Lt.words[x]) - uses(Lt.words[y]); });
        for (var o = 0; o < pool.length && !rec; o++) {
          var id = pool[o];
          if ((m && !(m[id >> 5] & (1 << (id & 31)))) || used[Lt.words[id]]) continue;
          rec = place(T, Lt.words[id]);
        }
        var kept = false;
        if (rec) {
          limit = nodes + REPAIR_NODES;
          if (search()) { var sc = themeScore(); if (sc > have + 1e-9) { have = sc; kept = true; } }
        }
        if (!kept) { restore(z); cnt.fill(-1); }
      }
    }

    var out = '';
    for (var k = 0; k < n * n; k++) out += b[k] ? '#' : String.fromCharCode(A + letters[k]);
    var theme = [];
    if (lex.own) for (var s = 0; s < ns; s++) { var tw = wordAt(s); if (lex.own[tw]) theme.push(tw); }
    return { letters: out, nodes: nodes, theme: theme };
  }

  // Every word of a filled grid: [{ word, cells, h }].
  function wordsOf(rows, n) {
    var b = new Uint8Array(n * n);
    for (var k = 0; k < n * n; k++) b[k] = rows[k] === '#' ? 1 : 0;
    return slots(b, n).list.map(function (s) {
      return { word: s.cells.map(function (k) { return rows[k]; }).join(''), cells: s.cells, h: s.h };
    });
  }

  CX.grid = { pattern: pattern, openPattern: openPattern, slots: slots, fill: fill, wordsOf: wordsOf, connected: connected };
})(typeof window !== 'undefined' ? window : globalThis);
