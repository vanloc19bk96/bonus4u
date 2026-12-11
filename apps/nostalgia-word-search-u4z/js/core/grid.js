/*
 * The word search engine: picks the words a puzzle uses, places them in a square grid, fills the
 * rest with letters and then proves the grid by reading it back: every listed word occurs exactly
 * once in all 8 directions (whatever the level) and no blocked word shows up in the filler.
 * Everything runs from a seeded random, so the same project always gives the same grids.
 */
(function (root) {
  'use strict';
  var CX = root.CX = root.CX || {};
  var U = CX.util;

  // [dRow, dCol]. Axis = index % 4, so a direction and its opposite share an axis.
  var DIRS = [[0, 1], [1, 0], [1, 1], [-1, 1], [0, -1], [-1, 0], [-1, -1], [1, -1]];
  var LEVELS = {
    easy: { dirs: [0, 1], label: 'Easy', hint: 'Across and down only' },
    medium: { dirs: [0, 1, 2, 3], label: 'Medium', hint: 'Across, down and diagonal, never backward' },
    hard: { dirs: [0, 1, 2, 3, 4, 5, 6, 7], label: 'Hard', hint: 'All 8 ways, backward too' }
  };
  var MIN_LEN = 3;
  var FREQ = 'EEEEEEEEEEEETTTTTTTTTAAAAAAAAOOOOOOOIIIIIIINNNNNNNSSSSSSHHHHHHRRRRRRDDDDLLLLCCCUUUMMWWFFGGYYPPBBVKJXQZ';

  // "Poodle Skirt" -> "POODLESKIRT", "Rock 'n' Roll" -> "ROCKNROLL". Accents are dropped.
  function letters(s) {
    return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z]/g, '');
  }

  // The word as the list prints it: capitals, single spaces, no chat marks.
  function display(s) {
    return String(s || '').normalize('NFC').replace(/[*_`"“”]/g, '').replace(/\s+/g, ' ').trim().toUpperCase();
  }

  function reverse(s) { return s.split('').reverse().join(''); }

  // Why a word cannot go in a grid of this size ('' when it can).
  function problem(raw, size) {
    var t = String(raw || '').trim(), w = letters(t);
    if (!t) return 'empty';
    if (/\d/.test(t)) return 'has a number';
    if (/[^A-Za-zÀ-ɏ\s'’\-.&!]/.test(t)) return 'has odd characters';
    if (w.length < MIN_LEN) return 'too short';
    if (w.length > size) return 'longer than the grid';
    if (w === reverse(w)) return 'reads the same backward';
    if (CX.blocklist.all.indexOf(w) !== -1) return 'not a clean word';
    return '';
  }

  /*
   * The words a puzzle uses: the first n usable ones in the AI's order, leaving out any word hidden
   * inside another (CAR inside CARHOP would be found twice) or a word that is another spelled
   * backward. Returns { use: [display words], spare: [display words left], dropped: [{ w, why }] }.
   */
  function pick(list, n, size) {
    var use = [], useL = [], spare = [], dropped = [], seen = {};
    list.forEach(function (raw) {
      var d = display(raw), w = letters(d), why = problem(d, size);
      if (!why && seen[w]) why = 'listed twice';
      if (!why) {
        for (var i = 0; i < useL.length; i++) {
          var o = useL[i];
          if (o.indexOf(w) !== -1 || w.indexOf(o) !== -1 || reverse(o).indexOf(w) !== -1 || reverse(w).indexOf(o) !== -1) { why = 'overlaps ' + use[i]; break; }
        }
      }
      if (why) { dropped.push({ w: d || String(raw), why: why }); return; }
      seen[w] = 1;
      if (use.length < n) { use.push(d); useL.push(w); } else spare.push(d);
    });
    return { use: use, spare: spare, dropped: dropped };
  }

  // ---------- scanning ----------
  function buildTrie(words) {
    var top = { k: {}, end: null };
    words.forEach(function (w, idx) {
      var n = top;
      for (var i = 0; i < w.length; i++) n = n.k[w[i]] || (n.k[w[i]] = { k: {}, end: null });
      (n.end || (n.end = [])).push(idx);
    });
    return top;
  }

  // Every match of the trie's words in all 8 directions: { w, r, c, d, len }.
  function scan(grid, size, trie) {
    var found = [];
    for (var r = 0; r < size; r++) {
      for (var c = 0; c < size; c++) {
        var first = trie.k[grid[r * size + c]];
        if (!first) continue;
        for (var d = 0; d < 8; d++) {
          var dr = DIRS[d][0], dc = DIRS[d][1], n = first, rr = r, cc = c, len = 1;
          while (n) {
            if (n.end) for (var e = 0; e < n.end.length; e++) found.push({ w: n.end[e], r: r, c: c, d: d, len: len });
            rr += dr; cc += dc;
            if (rr < 0 || cc < 0 || rr >= size || cc >= size) break;
            n = n.k[grid[rr * size + cc]];
            len++;
          }
        }
      }
    }
    return found;
  }

  function cells(m, size) {
    var out = [];
    for (var i = 0; i < m.len; i++) out.push((m.r + DIRS[m.d][0] * i) * size + (m.c + DIRS[m.d][1] * i));
    return out;
  }

  // ---------- placing ----------
  function Board(size) {
    this.size = size;
    this.letters = new Array(size * size).fill('');
    this.count = new Int16Array(size * size);
    this.axes = new Int16Array(size * size * 4);
    this.usage = [0, 0, 0, 0, 0, 0, 0, 0];
  }

  // Where a word can go. A shared cell must hold the same letter and two words never run along
  // the same line through it.
  Board.prototype.candidates = function (word, dirs) {
    var size = this.size, L = word.length, out = [];
    for (var di = 0; di < dirs.length; di++) {
      var d = dirs[di], dr = DIRS[d][0], dc = DIRS[d][1], axis = d % 4;
      var rMin = dr < 0 ? L - 1 : 0, rMax = dr > 0 ? size - L : size - 1;
      var cMin = dc < 0 ? L - 1 : 0, cMax = dc > 0 ? size - L : size - 1;
      for (var r = rMin; r <= rMax; r++) {
        for (var c = cMin; c <= cMax; c++) {
          var ok = true, cross = 0;
          for (var i = 0; i < L; i++) {
            var idx = (r + dr * i) * size + (c + dc * i);
            if (this.count[idx] > 0) {
              if (this.letters[idx] !== word[i] || this.axes[idx * 4 + axis] > 0) { ok = false; break; }
              cross++;
            }
          }
          if (ok) out.push({ r: r, c: c, d: d, cross: cross });
        }
      }
    }
    return out;
  };

  Board.prototype.put = function (word, p, sign) {
    var dr = DIRS[p.d][0], dc = DIRS[p.d][1], axis = p.d % 4;
    for (var i = 0; i < word.length; i++) {
      var idx = (p.r + dr * i) * this.size + (p.c + dc * i);
      this.count[idx] += sign;
      this.axes[idx * 4 + axis] += sign;
      if (sign > 0) this.letters[idx] = word[i];
      else if (this.count[idx] === 0) this.letters[idx] = '';
    }
    this.usage[p.d] += sign;
  };

  // Longest words first, backtracking within a step budget. Directions are kept in balance and
  // a few crossings are welcome; the placement spreads over the whole grid.
  function place(words, size, dirs, rng, budget) {
    var b = new Board(size), slots = new Array(words.length), steps = budget;
    function rec(i) {
      if (i === words.length) return true;
      if (steps-- <= 0) return false;
      var cands = b.candidates(words[i], dirs);
      if (!cands.length) return false;
      cands.forEach(function (cd) { cd.s = b.usage[cd.d] * 1.2 - Math.min(cd.cross, 2) * 0.5 + rng.next() * 1.8; });
      cands.sort(function (x, y) { return x.s - y.s; });
      for (var t = 0, n = Math.min(cands.length, 20); t < n; t++) {
        b.put(words[i], cands[t], 1);
        slots[i] = cands[t];
        if (rec(i + 1)) return true;
        b.put(words[i], cands[t], -1);
        if (steps <= 0) return false;
      }
      return false;
    }
    if (!rec(0)) return null;
    b.slots = slots;
    return b;
  }

  // Filler: half common letters, half letters of the puzzle's own words, so the words do not
  // stand out.
  function fill(b, rng, pool) {
    var g = b.letters.slice();
    for (var i = 0; i < g.length; i++) {
      if (b.count[i] > 0) continue;
      g[i] = pool.length && rng.next() < 0.5 ? pool[rng.int(pool.length)] : FREQ[rng.int(FREQ.length)];
    }
    return g;
  }

  /*
   * Proves a grid: each word exactly once, no blocked word outside the words' own cells.
   * wordCells marks the cells of the placed words. Returns { ok, problems, found, refill }:
   * refill is false when only moving the words could fix it.
   */
  function verify(grid, size, words, wordCells) {
    var block = CX.blocklist.grid.filter(function (w) { return words.indexOf(w) === -1; });
    var all = words.concat(block), found = {}, problems = [], refill = true;
    scan(grid, size, buildTrie(all)).forEach(function (m) {
      var w = all[m.w];
      if (m.w < words.length) (found[w] || (found[w] = [])).push(m);
      else if (!cells(m, size).every(function (ci) { return wordCells[ci]; })) problems.push('a word that must not appear showed up');
    });
    words.forEach(function (w) {
      var n = (found[w] || []).length;
      if (n === 1) return;
      problems.push(w + ' is in the grid ' + n + ' times');
      var solid = (found[w] || []).filter(function (m) { return cells(m, size).every(function (ci) { return wordCells[ci]; }); }).length;
      if (n < 1 || solid > 1) refill = false;
    });
    return { ok: !problems.length, problems: problems, found: found, refill: refill };
  }

  /*
   * opts: { words: [display words], size, level, seed }. Returns
   * { ok, size, rows: ['ABC...'], places: [{ word (display), r, c, d, len }] } or { ok: false, reason }.
   */
  function build(opts) {
    var size = opts.size, dirs = (LEVELS[opts.level] || LEVELS.medium).dirs;
    var list = opts.words.map(function (d) { return { d: d, w: letters(d) }; }).sort(function (a, b) { return b.w.length - a.w.length || (a.w < b.w ? -1 : 1); });
    var ws = list.map(function (x) { return x.w; }), pool = ws.join('');
    if (!ws.length) return { ok: false, reason: 'no words' };
    var last = 'the words would not fit';
    for (var at = 0; at < 16; at++) {
      var rng = U.makeRng(opts.seed + '|grid|' + size + '|' + at);
      var b = place(ws, size, dirs, rng, 1500);
      if (!b) continue;
      var wordCells = new Uint8Array(size * size);
      for (var i = 0; i < wordCells.length; i++) wordCells[i] = b.count[i] > 0 ? 1 : 0;
      for (var fa = 0; fa < 24; fa++) {
        var g = fill(b, rng, pool), v = verify(g, size, ws, wordCells);
        if (v.ok) {
          var rows = [];
          for (var r = 0; r < size; r++) rows.push(g.slice(r * size, r * size + size).join(''));
          return {
            ok: true, size: size, rows: rows,
            places: list.map(function (x) { var m = v.found[x.w][0]; return { word: x.d, r: m.r, c: m.c, d: m.d, len: m.len }; })
          };
        }
        last = v.problems[0];
        if (!v.refill) break;
      }
    }
    return { ok: false, reason: last };
  }

  // Checks a stored grid again from scratch (the checklist and the tests use it).
  function check(built) {
    if (!built || !built.rows) return { ok: false, problems: ['no grid'] };
    var size = built.size, grid = built.rows.join('').split('');
    if (grid.length !== size * size || !/^[A-Z]+$/.test(built.rows.join(''))) return { ok: false, problems: ['the grid is damaged'] };
    var ws = built.places.map(function (p) { return letters(p.word); }), wordCells = new Uint8Array(size * size);
    built.places.forEach(function (p) { cells(p, size).forEach(function (ci) { wordCells[ci] = 1; }); });
    var v = verify(grid, size, ws, wordCells);
    built.places.forEach(function (p) {
      var m = (v.found[letters(p.word)] || [])[0];
      if (m && (m.r !== p.r || m.c !== p.c || m.d !== p.d)) v.problems.push(p.word + ' is not where the answer key says');
    });
    return { ok: !v.problems.length, problems: v.problems };
  }

  CX.grid = { DIRS: DIRS, LEVELS: LEVELS, MIN_LEN: MIN_LEN, letters: letters, display: display, problem: problem, pick: pick, build: build, check: check, cells: cells };
})(typeof window !== 'undefined' ? window : globalThis);
