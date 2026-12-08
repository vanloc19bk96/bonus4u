/*
 * The solver: proves that a codeword can be solved the way a person solves it, from its starter
 * letters, and measures how hard that is.
 *
 * Every number stands for one letter and every letter has one number. The solver knows which
 * letters the puzzle uses (the book prints them) and every word of the lists, the rare ones
 * included. A person fills in a word when the letters already known leave one word only, so the
 * solver does exactly that, round after round:
 *   - a word is certain when one word of the lists fits it: the known letters in their places,
 *     the same letter wherever the same number is, and for the numbers not known yet only letters
 *     no other number has taken;
 *   - every certain word of the round goes in, and its new letters are known from then on;
 *   - when one letter and one number are left, they go together.
 * Each step is forced, so when every number is known that is the only answer.
 *
 * How hard: rounds (how long the chain of deductions is) and the narrowest round (the fewest
 * certain words the solver had to go on). A puzzle with a round where a single word was certain
 * asks the solver to find that one word.
 */
(function (root) {
  'use strict';
  var CX = root.CX = root.CX || {};
  var W = CX.words, A = 65;

  /*
   * The puzzle as the solver sees it. pz: { n, rows ('ABC#...'), key (key[i] = letter of number
   * i + 1) }. Returns { k (numbers), nums (per cell, 0 for black), freq, slots: [{ nums, words }] }.
   */
  function prepare(pz, lex) {
    var n = pz.n, num = {}, nums = new Int16Array(n * n), freq = new Int32Array(pz.key.length + 1);
    for (var i = 0; i < pz.key.length; i++) num[pz.key[i]] = i + 1;
    for (var k = 0; k < n * n; k++) {
      var ch = pz.rows[k];
      if (ch === '#') continue;
      nums[k] = num[ch];
      freq[num[ch]]++;
    }
    var slots = CX.grid.wordsOf(pz.rows, n).map(function (s) {
      var sn = s.cells.map(function (c) { return nums[c]; });
      return { nums: sn, words: W.bySignature(lex, sn.length, W.signature(sn)) };
    });
    return { k: pz.key.length, nums: nums, freq: freq, slots: slots };
  }

  /*
   * Solves from the starter numbers given (1-based). Returns { solved, rounds, narrowest,
   * known (numbers found), order: [numbers in the order they were found, by round] }.
   */
  /*
   * One word at a time, the way a person works: of the words that are certain, the one with the
   * most letters already showing goes in first. hardest: over all steps, the smallest share of
   * letters showing in the easiest certain word (0.75: there was always a word three quarters
   * filled in; 0.3: at some point the only way on was a word with less than a third showing).
   */
  function solve(prep, given, key) {
    var K = prep.k, at = new Int8Array(K + 1).fill(-1), taken = 0, known = 0;
    function learn(num, l) { if (at[num] < 0) { at[num] = l; taken |= 1 << l; known++; } }
    given.forEach(function (g) { learn(g, key.charCodeAt(g - 1) - A); });
    var cand = prep.slots.map(function (s) { return s.words; });
    var done = new Uint8Array(prep.slots.length), steps = 0, hardest = 1, sum = 0, opening = 0;
    while (known < K && steps < 400) {
      var best = -1, bestWord = '', bestShare = -1, certain = 0;
      for (var s = 0; s < prep.slots.length; s++) {
        if (done[s]) continue;
        var sn = prep.slots[s].nums, L = sn.length, shown = 0;
        for (var q = 0; q < L; q++) if (at[sn[q]] >= 0) shown++;
        if (shown === L) { done[s] = 1; continue; }
        var list = cand[s], keep = [];
        for (var w = 0; w < list.length; w++) {
          var word = list[w], ok = true;
          for (q = 0; q < L; q++) {
            var l = word.charCodeAt(q) - A, a = at[sn[q]];
            if (a >= 0 ? a !== l : (taken & (1 << l))) { ok = false; break; }
          }
          if (ok) keep.push(word);
        }
        cand[s] = keep;
        if (!keep.length) return { solved: false, broken: true, steps: steps, hardest: 0, known: known };
        if (keep.length !== 1) continue;
        certain++;
        var share = shown / L;
        if (share > bestShare) { bestShare = share; best = s; bestWord = keep[0]; }
      }
      if (best < 0) {
        // the last letter left goes to the last number left
        if (K - known !== 1) break;
        for (var i = 1; i <= K; i++) if (at[i] < 0) learn(i, key.charCodeAt(i - 1) - A);
        break;
      }
      var sn2 = prep.slots[best].nums;
      for (var q2 = 0; q2 < sn2.length; q2++) if (at[sn2[q2]] < 0) learn(sn2[q2], bestWord.charCodeAt(q2) - A);
      done[best] = 1;
      if (!steps) opening = certain;
      steps++;
      hardest = Math.min(hardest, bestShare);
      sum += bestShare;
    }
    return { solved: known === K, steps: steps, hardest: hardest, mean: steps ? sum / steps : 1, opening: opening, known: known };
  }

  /*
   * Picks count starter numbers that make the puzzle solvable. Tries random sets of numbers that
   * appear at least twice; scores each solvable set with score(result) and keeps the best (the
   * lowest score). Returns { given, steps, hardest, mean, opening } or null.
   */
  function chooseGiven(prep, key, count, rng, score, tries) {
    var K = prep.k, best = null, bestScore = 1e9;
    var pool = [];
    for (var i = 1; i <= K; i++) if (prep.freq[i] >= 2) pool.push(i);
    if (pool.length < count) return null;
    for (var t = 0; t < (tries || 12); t++) {
      var g = rng.shuffle(pool.slice()).slice(0, count).sort(function (a, b) { return a - b; });
      var r = solve(prep, g, key);
      if (!r.solved) continue;
      var sc = score ? score(r) : 0;
      if (sc < bestScore) { bestScore = sc; best = { given: g, steps: r.steps, hardest: r.hardest, mean: r.mean, opening: r.opening }; }
      if (!score) break;
    }
    return best;
  }

  CX.solve = { prepare: prepare, solve: solve, chooseGiven: chooseGiven };
})(typeof window !== 'undefined' ? window : globalThis);
