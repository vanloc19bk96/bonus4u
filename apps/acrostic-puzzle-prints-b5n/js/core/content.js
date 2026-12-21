/*
 * The words of the book: the quote of each puzzle (from the library, an AI chat or typed in) and
 * the clue of each answer word (from an AI chat or typed in), with the checks they must pass.
 */
(function (root) {
  'use strict';
  var CX = root.CX = root.CX || {};
  var P = CX.plan, X = CX.acrostic, U = CX.util;

  // ---------- quotes ----------
  /*
   * Takes off the quotation marks around a quote, and only those: a quote that is dialogue keeps its
   * own ("Will you walk into my parlour?" said the Spider). Marks left unpaired are dropped.
   */
  function unquote(s) {
    var t = X.clean(s).trim(), m;
    while ((m = /^(["'])([\s\S]*)\1$/.exec(t)) && (m[2].split('"').length % 2 === 1)) { if (m[1] === "'" && /^'|'$/.test(m[2])) break; t = m[2].trim(); }
    if ((t.split('"').length - 1) % 2) t = t.replace(/"/g, '').replace(/\s+/g, ' ').trim();
    return t;
  }
  function cleanQuote(q) {
    var text = unquote(q.text);
    return { text: text, by: X.clean(q.by).replace(/^[-\u2013\u2014~\s]+/, '').trim(), work: unquote(q.work || '').replace(/\s*[-\u2013\u2014]+$/, '').trim(), tr: X.clean(q.tr || '').replace(/^(?:tr\.|trans\.|translated by)\s*/i, '').trim(), src: q.src || 'own' };
  }

  // Sets the quote of puzzle x; the answers made for an earlier quote go.
  function setQuote(project, x, q) {
    var c = cleanQuote(q), old = project.quotes[x.id];
    if (old && c.text && P.quoteKey(old) === P.quoteKey(c)) { old.text = c.text; old.by = c.by; old.work = c.work; old.tr = c.tr; return; }
    if (c.text) project.quotes[x.id] = c; else delete project.quotes[x.id];
    delete project.puzzles[x.id];
    if (project.fails) delete project.fails[x.id];
  }
  function clearQuotes(project, xs) { xs.forEach(function (x) { delete project.quotes[x.id]; delete project.puzzles[x.id]; }); }

  // The quotes of the book, by their letters: a quote twice in one book is a mistake.
  // [{ name (the start of the quote), nos }] for quotes that are in the book more than once.
  /*
   * Two quotes are the same quote when their letters are, when one holds the other (a longer or a
   * shorter cut of the same lines) or when they begin alike. sameKey groups them.
   */
  var SAME = 30;
  function sameKey(text) { return X.letters(text).slice(0, SAME); }
  function sameQuote(a, b) {
    a = X.letters(a); b = X.letters(b);
    if (a === b || a.slice(0, SAME) === b.slice(0, SAME)) return true;
    var s = a.length < b.length ? a : b, l = s === a ? b : a;
    return s.length >= 24 && l.indexOf(s) >= 0;
  }

  function repeats(project) {
    var by = {}, all = [];
    P.puzzles(project).forEach(function (x) { var q = P.quoteOf(project, x); if (q) all.push({ x: x, q: q }); });
    all.forEach(function (r, i) {
      var k = sameKey(r.q.text);
      for (var j = 0; j < i; j++) if (sameQuote(all[j].q.text, r.q.text)) { k = sameKey(all[j].q.text); break; }
      var q = r.q, x = r.x;
      (by[k] = by[k] || { name: X.clean(q.text).split(' ').slice(0, 6).join(' ') + '…', nos: [] }).nos.push(x.no);
    });
    return Object.keys(by).map(function (k) { return by[k]; }).filter(function (r) { return r.nos.length > 1; });
  }

  // The library quotes for this book's theme: [{ text, by, work, theme }].
  function libraryAll(project) {
    var t = P.theme(project.plan.theme), lib = (CX.library && CX.library.QUOTES) || [];
    var themes = t.lib.length ? t.lib : ['literature', 'poetry', 'shakespeare', 'wisdom', 'inspiring', 'history', 'children', 'christmas'];
    return lib.filter(function (q) { return themes.indexOf(q[3]) >= 0; }).map(function (q) { return { text: q[0], by: q[1], work: q[2], theme: q[3] }; });
  }
  // The ones not in the book yet.
  function libraryPool(project) {
    var used = [];
    P.puzzles(project).forEach(function (x) { var q = P.quoteOf(project, x); if (q) used.push(q.text); });
    return libraryAll(project).filter(function (q) { return !used.some(function (t) { return sameQuote(t, q.text); }); });
  }

  /*
   * Fills every empty puzzle with a library quote that fits its level and the page: the quotes in
   * an order of the book's own (its seed), each level taking the quotes closest to its ideal.
   * Returns { filled: [x], left: [x] }.
   */
  function fillFromLibrary(project) {
    var pool = U.makeRng(project.seed + '|library').shuffle(libraryPool(project)), r = P.room(project), filled = [], left = [];
    P.puzzles(project).forEach(function (x) {
      if (P.quoteOf(project, x)) return;
      var lvl = P.levelOf(project, x), lv = X.level(lvl), best = -1, bestCost = 1e9;
      pool.forEach(function (q, k) {
        if (!q) return;
        var key = X.chooseKey(q.text, q.by, q.work, lvl, r);
        if (key.fail) return;
        var n = X.letters(q.text).length, cost = Math.abs(key.avg - lv.ideal) + (n < lv.letters[0] ? (lv.letters[0] - n) / 12 : n > lv.letters[1] ? (n - lv.letters[1]) / 12 : 0);
        if (cost < bestCost) { bestCost = cost; best = k; }
      });
      if (best < 0) { left.push(x); return; }
      var took = pool[best];
      setQuote(project, x, Object.assign({ src: 'library' }, took));
      // the other cuts of the same lines leave the pool with it
      pool.forEach(function (q, k) { if (q && sameQuote(q.text, took.text)) pool[k] = null; });
      filled.push(x);
    });
    return { filled: filled, left: left };
  }

  /*
   * Puts the quotes of an AI reply in the book. parsed: [{ no, text, by, work }] (no: 0 when the
   * reply has no numbers; those fill the fallback puzzles in order). replace: the ids whose finished
   * puzzle the user agreed to replace. Returns { filled: [x], kept: [x], unplaced }.
   */
  function rewrites(project, parsed, fallback) {
    return place(project, parsed, fallback).filter(function (r) {
      var st = P.status(project, r.x).state, q = P.quoteOf(project, r.x);
      return q && (st === 'ok' || st === 'clues') && P.quoteKey(q) !== P.quoteKey(cleanQuote(r.q));
    });
  }
  function place(project, parsed, fallback) {
    var all = P.puzzles(project), out = [], free = (fallback || []).filter(function (x) { var s = P.status(project, x).state; return s === 'empty' || s === 'misfit'; });
    parsed.forEach(function (q) {
      var x = q.no ? all[q.no - 1] : free.shift();
      if (x) out.push({ x: x, q: q });
    });
    return out;
  }
  function addQuotes(project, parsed, fallback, replace) {
    var res = { filled: [], kept: [], unplaced: 0 }, placed = place(project, parsed, fallback);
    res.unplaced = parsed.length - placed.length;
    placed.forEach(function (r) {
      var st = P.status(project, r.x).state;
      if ((st === 'ok' || st === 'clues') && (replace || []).indexOf(r.x.id) < 0) { if (P.quoteKey(P.quoteOf(project, r.x)) !== P.quoteKey(cleanQuote(r.q))) res.kept.push(r.x); return; }
      setQuote(project, r.x, Object.assign({}, r.q, { src: 'ai' }));
      res.filled.push(r.x);
    });
    return res;
  }

  // ---------- clues ----------
  /*
   * The answer words that still need a clue, in book order, each once: [{ word, nos }] (nos: the
   * puzzles it is in).
   */
  function wordsToClue(project) {
    var seen = {}, out = [];
    P.puzzles(project).forEach(function (x) {
      var st = P.status(project, x);
      if (st.state !== 'clues') return;
      st.missing.forEach(function (w) {
        if (!seen[w]) { seen[w] = { word: w, nos: [] }; out.push(seen[w]); }
        seen[w].nos.push(x.no);
      });
    });
    return out;
  }
  // Every answer word of the made puzzles: [{ word, nos }].
  function allWords(project) {
    var seen = {}, out = [];
    P.made(project).forEach(function (x) {
      project.puzzles[x.id].words.forEach(function (w) {
        if (!seen[w]) { seen[w] = { word: w, nos: [] }; out.push(seen[w]); }
        seen[w].nos.push(x.no);
      });
    });
    return out;
  }

  // The start of a word that its family shares (HEAR for HEARS, HEARD, HEARING).
  function stem(w) {
    w = w.toUpperCase();
    var s = w.replace(/(?:INGS?|ED|ES|S|ER|EST|LY|IES|IED)$/, '');
    if (s.length < 3) s = w;
    return s.length > 5 ? s.slice(0, 5) : s;
  }
  /*
   * What is wrong with a clue, or '' when it is fine: empty, too long for the page, or it gives the
   * answer away (the word, or a word of its family, in the clue).
   */
  function clueProblem(word, clue, max) {
    var c = String(clue || '').trim();
    if (!c) return 'no clue';
    if (max && c.length > Math.round(max * 1.35)) return 'too long (' + c.length + ' characters; the page has room for about ' + max + ')';
    var st = stem(word), words = c.toUpperCase().replace(/[^A-Z ]/g, ' ').split(/\s+/).filter(Boolean);
    if (words.some(function (x) { return x === word || (st.length >= 3 && x.indexOf(st) === 0 && x.length >= st.length) || (x.length >= 4 && word.indexOf(x) === 0 && x.length >= word.length - 2); })) return 'it gives the answer away (the word or one of its family is in the clue)';
    // the answer hidden in a word of the clue (ABLE in "Capable"), or a long part of it (TURNED for UPTURNED)
    var hid = words.filter(function (x) { return (word.length >= 4 && x.length > word.length && x.indexOf(word) >= 0) || (x.length >= 5 && x.length < word.length && word.indexOf(x) >= 0); })[0];
    if (hid) { var nice = '“' + hid.charAt(0) + hid.slice(1).toLowerCase() + '”'; return 'it gives the answer away (' + (hid.length > word.length ? nice + ' has ' + word + ' in it' : nice + ' is part of ' + word) + ')'; }
    return '';
  }
  function cleanClue(c) {
    var t = unquote(String(c || '').replace(/\s+/g, ' '));
    if (t && /[a-z]/.test(t.charAt(0))) t = t.charAt(0).toUpperCase() + t.slice(1);
    // a full stop at the end goes (clues have none), but not the dot of e.g., etc. or an ellipsis
    return /(?:\.\.|\b(?:e\.g|i\.e|etc|vs|Mr|Mrs|Ms|Dr|St|Jr|Sr|Mt|Co|Inc|[A-Z])\.)$/.test(t) ? t : t.replace(/\.$/, '');
  }
  function setClue(project, word, clue) {
    var c = cleanClue(clue);
    if (c) project.clues[word] = c; else delete project.clues[word];
  }

  /*
   * The clues of an AI reply: parsed [{ word, clue }]. Only words of the book's puzzles count.
   * Returns { added: [word], bad: [{ word, why }], unknown: [word] }.
   */
  function addClues(project, parsed) {
    var known = {}, max = P.room(project).clueChars, res = { added: [], bad: [], unknown: [] };
    allWords(project).forEach(function (w) { known[w.word] = 1; });
    parsed.forEach(function (r) {
      var w = String(r.word || '').toUpperCase().replace(/[^A-Z]/g, '');
      if (!known[w]) { res.unknown.push(w); return; }
      var c = cleanClue(r.clue), why = clueProblem(w, c, max);
      if (why) { res.bad.push({ word: w, why: why, clue: c }); return; }
      project.clues[w] = c;
      res.added.push(w);
    });
    return res;
  }

  // Totals for the notes: { quotes, made, ready, words, clued }.
  function totals(project) {
    var c = P.counts(project), words = allWords(project);
    return { puzzles: project.plan.count, quotes: project.plan.count - c.empty, made: c.ok + c.clues, ready: c.ok, words: words.length, clued: words.filter(function (w) { return P.clueOf(project, w.word); }).length };
  }

  CX.content = {
    cleanQuote: cleanQuote, unquote: unquote, setQuote: setQuote, clearQuotes: clearQuotes, repeats: repeats, sameQuote: sameQuote, libraryAll: libraryAll, libraryPool: libraryPool, fillFromLibrary: fillFromLibrary,
    rewrites: rewrites, addQuotes: addQuotes, wordsToClue: wordsToClue, allWords: allWords, clueProblem: clueProblem, cleanClue: cleanClue, setClue: setClue, addClues: addClues, totals: totals, stem: stem
  };
})(typeof window !== 'undefined' ? window : globalThis);
