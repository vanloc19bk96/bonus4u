/*
 * The word lists (js/data/words.js, from SCOWL) and their indexes.
 *
 * fill:  the words a grid may show: core (the most common) and common, for the chosen spelling.
 *        Per length: the words, their tier (0 core, 1 common) and a bitset per (position, letter),
 *        so the words that fit a pattern like C_A_ are the AND of two bitsets.
 * check: every word the solver knows, the extra (rarer) words included. A puzzle counts as having
 *        one answer only when no other assignment of letters makes every row and column a word of
 *        this bigger list.
 * Built once per spelling and kept.
 */
(function (root) {
  'use strict';
  var CX = root.CX = root.CX || {};
  var A = 65;

  var SPELLINGS = [
    { id: 'us', label: 'American (color, center)' },
    { id: 'uk', label: 'British (colour, centre)' }
  ];

  function data() {
    var d = root.CW_WORDS;
    if (!d) throw new Error('The word list did not load (js/data/words.js).');
    return d;
  }

  // The words of one packed part: { len: [words] }.
  function unpack(part, into, tag, tags) {
    Object.keys(part || {}).forEach(function (k) {
      var n = +k, s = part[k], arr = into[n] || (into[n] = []), tg = tags ? (tags[n] || (tags[n] = [])) : null;
      for (var i = 0; i < s.length; i += n) { arr.push(s.substr(i, n)); if (tg) tg.push(tag); }
    });
  }

  var cache = {};

  function lexicon(spelling) {
    var sp = spelling === 'uk' ? 'uk' : 'us';
    if (cache[sp]) return cache[sp];
    var d = data(), words = {}, tiers = {}, check = {};
    unpack(d.core, words, 0, tiers); unpack(d[sp + '_core'], words, 0, tiers);
    unpack(d.common, words, 1, tiers); unpack(d[sp + '_common'], words, 1, tiers);
    var fill = {};
    Object.keys(words).forEach(function (k) {
      var n = +k, list = words[n], tier = tiers[n];
      // sorted, so the same project always gets the same indexes
      var order = list.map(function (w, i) { return i; }).sort(function (a, b) { return list[a] < list[b] ? -1 : list[a] > list[b] ? 1 : 0; });
      var ws = order.map(function (i) { return list[i]; }), tr = new Uint8Array(order.map(function (i) { return tier[i]; }));
      var nw = Math.ceil(ws.length / 32), bits = [];
      for (var p = 0; p < n * 26; p++) bits.push(new Uint32Array(nw));
      var at = {};
      ws.forEach(function (w, i) {
        at[w] = i;
        for (var q = 0; q < n; q++) bits[q * 26 + w.charCodeAt(q) - A][i >> 5] |= 1 << (i & 31);
      });
      fill[n] = { n: n, words: ws, tier: tr, bits: bits, nw: nw, at: at, all: allBits(ws.length) };
    });
    unpack(d.core, check); unpack(d[sp + '_core'], check);
    unpack(d.common, check); unpack(d[sp + '_common'], check);
    unpack(d.extra, check); unpack(d[sp + '_extra'], check);
    var known = {};
    Object.keys(check).forEach(function (k) { check[k].sort(); check[k].forEach(function (w) { known[w] = 1; }); });
    cache[sp] = { spelling: sp, fill: fill, check: check, known: known, sigs: {} };
    return cache[sp];
  }

  function allBits(n) {
    var nw = Math.ceil(n / 32), b = new Uint32Array(nw);
    for (var i = 0; i < nw; i++) b[i] = 0xFFFFFFFF;
    if (n % 32) b[nw - 1] = (1 << (n % 32)) - 1 >>> 0;
    return b;
  }

  function popcount(x) {
    x = x - ((x >>> 1) & 0x55555555);
    x = (x & 0x33333333) + ((x >>> 2) & 0x33333333);
    return (((x + (x >>> 4)) & 0x0F0F0F0F) * 0x01010101) >>> 24;
  }

  /*
   * The letter pattern of a word: equal letters share a number, in order of first appearance.
   * LEVEL -> "0.1.2.1.0". A codeword row shows exactly this (its numbers), whatever the letters.
   */
  function signature(arr) {
    var seen = {}, next = 0, out = [];
    for (var i = 0; i < arr.length; i++) {
      var k = arr[i];
      if (seen[k] === undefined) seen[k] = next++;
      out.push(seen[k]);
    }
    return out.join('.');
  }

  // The solver's words of length n with this letter pattern: [words].
  function bySignature(lex, n, sig) {
    var m = lex.sigs[n];
    if (!m) {
      m = lex.sigs[n] = {};
      (lex.check[n] || []).forEach(function (w) { var s = signature(w); (m[s] || (m[s] = [])).push(w); });
    }
    return m[sig] || [];
  }

  /*
   * Extra words of the buyer's own (a theme list): added to a copy of the lexicon. out.own marks
   * them, out.ownIdx[n] lists their indexes in out.fill[n], so the filler can favour them.
   * The last copy per spelling is kept: a book's puzzles all share one list.
   */
  var ownCache = {};
  // The index of some words of one length, as in lexicon().fill[n].
  function index(n, ws) {
    var nw = Math.ceil(ws.length / 32), bits = [], at = {};
    for (var p = 0; p < n * 26; p++) bits.push(new Uint32Array(nw));
    ws.forEach(function (w, i) { at[w] = i; for (var q = 0; q < n; q++) bits[q * 26 + w.charCodeAt(q) - A][i >> 5] |= 1 << (i & 31); });
    return { n: n, words: ws, tier: new Uint8Array(ws.length), bits: bits, nw: nw, at: at, all: allBits(ws.length) };
  }
  function withOwn(lex, own) {
    if (!own || !own.length) return lex;
    var key = own.join(',');
    if (lex.ownKey === key) return lex;
    var base = cache[lex.spelling];
    var kept = ownCache[base.spelling];
    if (kept && kept.ownKey === key) return kept;
    var out = { spelling: base.spelling, fill: {}, check: {}, known: Object.assign({}, base.known), sigs: {}, ownKey: key, own: {} };
    Object.keys(base.check).forEach(function (k) { out.check[k] = base.check[k].slice(); });
    var add = {};
    own.forEach(function (w) {
      out.own[w] = 1;
      if (!out.known[w]) { out.known[w] = 1; (out.check[w.length] = out.check[w.length] || []).push(w); }
      if (!base.fill[w.length] || base.fill[w.length].at[w] === undefined) (add[w.length] = add[w.length] || []).push(w);
    });
    Object.keys(base.fill).forEach(function (k) {
      var n = +k;
      if (!add[n]) { out.fill[n] = base.fill[n]; return; }
      var ws = base.fill[n].words.concat(add[n]), tr = new Uint8Array(ws.length);
      tr.set(base.fill[n].tier);
      var nw = Math.ceil(ws.length / 32), bits = [], at = {};
      for (var p = 0; p < n * 26; p++) bits.push(new Uint32Array(nw));
      ws.forEach(function (w, i) {
        at[w] = i;
        for (var q = 0; q < n; q++) bits[q * 26 + w.charCodeAt(q) - A][i >> 5] |= 1 << (i & 31);
      });
      out.fill[n] = { n: n, words: ws, tier: tr, bits: bits, nw: nw, at: at, all: allBits(ws.length) };
    });
    Object.keys(add).forEach(function (k) {
      var n = +k;
      if (out.fill[n]) return;
      out.fill[n] = index(n, add[n]);
    });
    Object.keys(out.check).forEach(function (k) { out.check[k].sort(); });
    out.ownIdx = {};
    Object.keys(out.own).forEach(function (w) {
      var L = out.fill[w.length];
      if (L && L.at[w] !== undefined) (out.ownIdx[w.length] = out.ownIdx[w.length] || []).push(L.at[w]);
    });
    // the buyer's words alone, for grids that hold nothing else (the solver still uses them all)
    var only = { own: out.own, fill: {}, ownIdx: {} }, byLen = {};
    Object.keys(out.own).forEach(function (w) { (byLen[w.length] = byLen[w.length] || []).push(w); });
    Object.keys(byLen).forEach(function (k) { only.fill[k] = index(+k, byLen[k]); only.ownIdx[k] = byLen[k].map(function (w, i) { return i; }); });
    out.ownOnly = only;
    ownCache[base.spelling] = out;
    return out;
  }

  // A word as the book prints it: capitals A to Z only.
  function clean(s) { return CX.text.stripAccents(String(s || '')).toUpperCase().replace(/[^A-Z]+/g, ''); }

  // Is this word in the lists (any tier)?
  function known(spelling, w) { return !!lexicon(spelling).known[w]; }

  CX.words = {
    SPELLINGS: SPELLINGS, lexicon: lexicon, withOwn: withOwn, popcount: popcount, signature: signature,
    bySignature: bySignature, clean: clean, known: known
  };
})(typeof window !== 'undefined' ? window : globalThis);
