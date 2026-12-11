/*
 * Puts the AI's puzzles into the book and builds their grids. A reply's puzzle goes to the first
 * open slot of the decade and theme its heading names; repeats are dropped, and a puzzle is only
 * taken when it has enough words the grid can use. Grids are built by the app (js/core/grid.js),
 * never by the AI, and kept in memory: the same project always gives the same grids.
 */
(function (root) {
  'use strict';
  var CX = root.CX = root.CX || {};
  var U = CX.util, G = CX.grid;

  function key(s) { return String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').replace(/\b(the|a|an|of|and|in|on|at)\b/g, '').replace(/\s+/g, ' ').trim(); }
  function words(s) { return key(s).split(' ').filter(function (w) { return w.length > 2; }); }

  function get(project, id) { return project.puzzles[id] || null; }

  // The words this puzzle can use with the book's settings: { use, spare, dropped }.
  function usable(project, z) {
    return G.pick(z ? z.w : [], project.plan.words, project.plan.size);
  }

  // A slot is full when its puzzle has as many usable words as a puzzle needs.
  function isFull(project, slot) {
    var z = get(project, slot.id);
    return !!z && usable(project, z).use.length >= project.plan.words;
  }
  function missing(project, slots) { return slots.filter(function (s) { return !isFull(project, s); }); }

  // ---------- grids ----------
  var cache = {}, cached = 0;

  /*
   * The grid of a slot's puzzle: { ok, built: { size, rows, places }, words: [display words in the
   * list] } or { ok: false, reason }. When the first words will not fit, the longest is swapped for
   * a shorter spare word, a few times.
   */
  function grid(project, slot) {
    var z = get(project, slot.id);
    if (!z) return { ok: false, reason: 'no puzzle yet' };
    var pl = project.plan, u = usable(project, z);
    if (!u.use.length) return { ok: false, reason: 'no usable words' };
    var k = [project.seed, slot.id, z.x, pl.size, pl.level, pl.words].concat(z.w).join('|');
    if (cache[k]) return cache[k];
    var use = u.use.slice(), spare = u.spare.slice().sort(function (a, b) { return G.letters(a).length - G.letters(b).length; });
    var res = null;
    for (var t = 0; t < 5; t++) {
      var b = G.build({ words: use, size: pl.size, level: pl.level, seed: project.seed + '|' + slot.id + '|' + z.x + '|' + t });
      if (b.ok) { res = { ok: true, built: b, words: use.slice().sort() }; break; }
      res = { ok: false, reason: b.reason };
      // swap the longest word for the shortest spare that does not overlap the others
      var longest = use.slice().sort(function (a, c) { return G.letters(c).length - G.letters(a).length; })[0];
      var rest = use.filter(function (w) { return w !== longest; }), swap = null;
      for (var i = 0; i < spare.length && !swap; i++) {
        var test = G.pick(rest.concat([spare[i]]), rest.length + 1, pl.size);
        if (test.use.length === rest.length + 1 && G.letters(spare[i]).length < G.letters(longest).length) swap = spare[i];
      }
      if (!swap) break;
      spare.splice(spare.indexOf(swap), 1);
      use = rest.concat([swap]);
    }
    if (cached > 3000) { cache = {}; cached = 0; }
    cache[k] = res; cached++;
    return res;
  }

  // A new grid for the same words.
  function shuffle(project, slotId) {
    var z = get(project, slotId);
    if (z) z.x = (z.x || 0) + 1;
  }

  // ---------- adding a reply ----------
  /*
   * The decade and theme a puzzle heading names ("1950s – Music & Dance 2", "'50s TV"), as
   * { decade, theme } (either may be null). fallbackDecade is used when the heading names none.
   */
  function matchHead(head, project, fallbackDecade) {
    var ts = CX.plan.themes(project), dec = CX.reader.decadeIn(head) || fallbackDecade || null;
    var bare = String(head || '').replace(/(?:19|20)\d0['’]?s|['’]?\d0['’]?s/gi, ' ').replace(/\b\d{1,2}\b/g, ' ');
    var tk = key(bare), tw = words(bare), all = tk.split(' '), best = null, bestScore = 0;
    ts.forEach(function (t) {
      if (key(t.title) === tk) { best = t; bestScore = 2; return; }
      var cw = words(t.title), hit = cw.filter(function (w) { return tw.indexOf(w) !== -1; }).length;
      var score = cw.length ? hit / cw.length : 0;
      var keys = t.keys.split(' ');
      if (all.some(function (w) { return keys.indexOf(w) !== -1; })) score = Math.max(score, 0.6);
      if (score > bestScore) { bestScore = score; best = t; }
    });
    return { decade: dec, theme: bestScore >= 0.5 ? best : null };
  }

  /*
   * Adds a reply's puzzles. fallback: the slots of the prompt the reply answers, used for puzzles
   * whose heading names no theme of the book. Returns a report:
   *   { added: [slot], repeats, extra, unplaced, few: [{ title, n }], skipped }
   */
  function addReply(project, parsed, fallback) {
    var all = CX.plan.slots(project), need = project.plan.words;
    var report = { added: [], repeats: 0, extra: 0, unplaced: 0, few: [], skipped: parsed.skipped.length };
    var seen = {};
    all.forEach(function (s) { var z = get(project, s.id); if (z) seen[s.decade.id + '|' + key(z.t)] = 1; });
    var fb = (fallback || []).slice();
    var fbDecade = fb.length ? fb[0].decade.id : null;
    parsed.puzzles.forEach(function (pz) {
      var m = matchHead(pz.head || pz.title, project, fbDecade), slot = null;
      function open(s) { return !isFull(project, s) && report.added.indexOf(s) === -1; }
      if (m.theme) {
        var dec = m.decade || fbDecade;
        slot = all.filter(function (s) { return s.theme.id === m.theme.id && (!dec || s.decade.id === dec) && open(s); })[0] || null;
        if (!slot && all.some(function (s) { return s.theme.id === m.theme.id && (!dec || s.decade.id === dec); })) { report.extra++; return; }
      }
      if (!slot) slot = fb.filter(open)[0] || null;
      if (!slot) { report.unplaced++; return; }
      var sk = slot.decade.id + '|' + key(pz.title);
      if (seen[sk]) { report.repeats++; return; }
      var list = pz.words.map(G.display).filter(Boolean).slice(0, 40);
      var n = G.pick(list, need, project.plan.size).use.length;
      if (n < need) { report.few.push({ title: pz.title, n: n }); return; }
      seen[sk] = 1;
      project.puzzles[slot.id] = { t: pz.title, m: pz.memo, w: list, x: 0 };
      report.added.push(slot);
    });
    return report;
  }

  // Returns what was added (for the message).
  function addExtras(project, ex) {
    var got = [];
    if (ex.welcome.length) { project.ai.welcome = ex.welcome; got.push('welcome letter'); }
    if (ex.blurb) { project.ai.blurb = ex.blurb; got.push('back cover text'); }
    return { got: got, short: [] };
  }

  /*
   * Adds the decade pages. Each part a reply brings replaces that part of its decade.
   * Returns { got: ['1950s', ...], other: decades not in the book, short: [notes] }.
   */
  function addEras(project, eras) {
    var E = CX.prompts.ERA, inBook = CX.plan.decades(project).map(function (d) { return d.id; });
    var got = [], other = [], short = [];
    Object.keys(eras).forEach(function (id) {
      if (inBook.indexOf(id) === -1) { other.push(id); return; }
      var cur = project.eras[id] || (project.eras[id] = { intro: [], timeline: [], facts: [], memories: [] });
      var e = eras[id], any = false;
      Object.keys(E).forEach(function (k) { if (e[k] && e[k].length) { cur[k] = e[k].slice(0, E[k].max); any = true; } });
      if (any) got.push(id);
      var miss = CX.prompts.eraMissing(project, id);
      if (any && miss.length) short.push(id + ' still needs: ' + miss.map(function (k) { return E[k].label; }).join(', ') + '. Copy the prompt again.');
    });
    return { got: got, other: other, short: short };
  }

  // Full puzzles in the book.
  function total(project) { return CX.plan.slots(project).filter(function (s) { return isFull(project, s); }).length; }

  // Puzzles that are in but have fewer usable words than a puzzle needs (after the words per
  // puzzle or the grid size changed).
  function short(project) {
    return CX.plan.slots(project).filter(function (s) { return get(project, s.id) && !isFull(project, s); });
  }

  CX.puzzles = {
    key: key, get: get, usable: usable, isFull: isFull, missing: missing, grid: grid, shuffle: shuffle, matchHead: matchHead,
    addReply: addReply, addExtras: addExtras, addEras: addEras, total: total, short: short
  };
})(typeof window !== 'undefined' ? window : globalThis);
