/*
 * Puts the AI's ladders into the book: matches each ladder of a reply to its puzzle and fills the
 * puzzles that are not ready. A finished ladder only changes when the buyer chooses Replace, so a
 * pasted reply never undoes work by surprise.
 */
(function (root) {
  'use strict';
  var CX = root.CX = root.CX || {};
  var P = CX.plan;

  // Which puzzle each ladder of a reply belongs to: [{ part, pz }], pz null when none fits.
  // fallback: the puzzles of the prompt the reply answers, used for ladders without a number.
  function match(project, parsed, fallback) {
    var all = P.puzzles(project), out = [];
    var open = (fallback || []).filter(function (x) { return !CX.prompts.done(project, x); });
    parsed.puzzles.forEach(function (part) {
      var pz = null;
      if (part.no) {
        pz = all[part.no - 1] || null;
        if (pz) open = open.filter(function (x) { return x.id !== pz.id; });
      } else pz = open.shift() || null;
      out.push({ part: part, pz: pz });
    });
    return out;
  }

  function same(d, part) { return d.words.join(' ') === part.words.join(' ') && JSON.stringify(d.clues || []) === JSON.stringify(part.clues || []); }

  // Finished ladders that a reply brings a new version of: [{ pz }].
  function rewrites(project, parsed, fallback) {
    var out = [];
    match(project, parsed, fallback).forEach(function (m) {
      if (!m.pz || !CX.prompts.done(project, m.pz)) return;
      if (same(project.puzzles[m.pz.id], m.part) || out.some(function (r) { return r.pz.id === m.pz.id; })) return;
      out.push({ pz: m.pz });
    });
    return out;
  }

  /*
   * Adds a ladders reply. replace: ids of finished ladders the reply may overwrite (from rewrites()).
   * Returns { filled: [pz], kept: [pz], unplaced, touched: [pz] }.
   */
  function addReply(project, parsed, fallback, replace) {
    var rep = { filled: [], kept: [], touched: [], unplaced: 0 };
    match(project, parsed, fallback).forEach(function (m) {
      var part = m.part, pz = m.pz;
      if (!pz) { rep.unplaced++; return; }
      var d = P.puzzle(project, pz.id), ready = CX.prompts.done(project, pz);
      if (rep.touched.indexOf(pz) === -1) rep.touched.push(pz);
      if (ready && (replace || []).indexOf(pz.id) === -1) { if (rep.kept.indexOf(pz) === -1) rep.kept.push(pz); return; }
      // a reply without clues keeps the clues the ladder had, when its words did not change
      var sameWords = d.words.join() === part.words.join();
      d.words = part.words.slice(0, 8);
      if ((part.clues || []).some(Boolean) || !sameWords) d.clues = (part.clues || []).slice(0, 8);
      if (rep.filled.indexOf(pz) === -1) rep.filled.push(pz);
    });
    rep.kept = rep.kept.filter(function (x) { return rep.filled.indexOf(x) === -1; });
    return rep;
  }

  // Clears ladders so their prompt asks for them again.
  function clearPuzzles(project, pzs) {
    pzs.forEach(function (x) { delete project.puzzles[x.id]; });
  }

  function addExtras(project, ex) {
    var got = [];
    if (ex.welcome.length) { project.ai.welcome = ex.welcome; got.push('welcome note'); }
    if (ex.closing.length) { project.ai.closing = ex.closing; got.push('closing note'); }
    if (ex.blurb) { project.ai.blurb = ex.blurb; got.push('back cover text'); }
    return got;
  }

  // Ladders with the same start and end words (in either order) on more than one puzzle: [{ name, nos }].
  function repeats(project) {
    var seen = {}, names = {};
    P.puzzles(project).forEach(function (x) {
      var d = project.puzzles[x.id];
      if (!d || d.words.length < 2) return;
      var k = P.pairKey(d.words);
      names[k] = names[k] || d.words[0] + ' to ' + d.words[d.words.length - 1];
      (seen[k] = seen[k] || []).push(x.no);
    });
    return Object.keys(seen).filter(function (k) { return seen[k].length > 1; }).map(function (k) { return { name: names[k], nos: seen[k] }; });
  }

  function totals(project) {
    var t = { puzzles: 0, ready: 0, words: 0 };
    P.puzzles(project).forEach(function (x) {
      t.puzzles++;
      var st = CX.puzzles.status(project, x);
      if (st.state === 'ok') { t.ready++; t.words += st.pz.words.length - 2; }
    });
    return t;
  }

  CX.content = { addReply: addReply, rewrites: rewrites, clearPuzzles: clearPuzzles, addExtras: addExtras, repeats: repeats, totals: totals };
})(typeof window !== 'undefined' ? window : globalThis);
