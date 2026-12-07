/*
 * One check per ladder: the rules of its level and word length, and why it cannot print yet.
 * Results are cached by everything they depend on, so the preview can lay the book out again on
 * every keystroke.
 */
(function (root) {
  'use strict';
  var CX = root.CX = root.CX || {};
  var P = CX.plan, E = CX.engine;

  var cache = {}, cacheSize = 0;

  /*
   * { words, clues, shade (the place that changes on each row to find), level, length, steps,
   * problems (keep it out of the PDF), warnings (worth a look), ok } or null when the ladder has
   * nothing yet.
   */
  function get(project, pz) {
    var d = project.puzzles[pz.id];
    if (!d || !d.words.length) return null;
    var sp = P.spec(project, pz), clues = project.plan.clues;
    var k = [pz.id, sp.level, sp.length, sp.steps, clues ? 1 : 0, d.words.join(' '), clues ? JSON.stringify(d.clues) : ''].join('~');
    if (cache[k] !== undefined) return cache[k];
    var problems = E.problems(d, sp, clues);
    var res = {
      words: d.words, clues: clues ? d.clues.slice(0, d.words.length - 2) : [], shade: problems.length ? [] : E.shade(d.words),
      level: sp.level, length: sp.length, steps: sp.steps, problems: problems, warnings: E.warnings(d, clues), ok: !problems.length
    };
    if (cacheSize > 5000) { cache = {}; cacheSize = 0; }
    cache[k] = res; cacheSize++;
    return res;
  }

  /*
   * The ladders the PDF prints: only sound ones, numbered without a gap, so a ladder that is not
   * ready can never leave a blank space. The index stays the puzzle's own: it sets the level.
   */
  function printed(project) {
    var out = [];
    P.puzzles(project).forEach(function (x) {
      var res = get(project, x);
      if (res && res.ok) out.push({ id: x.id, no: out.length + 1, index: x.index });
    });
    return out;
  }

  // 'empty', 'ok', or 'weak' (words, but a problem).
  function status(project, pz) {
    var res = get(project, pz);
    if (!res) return { state: 'empty' };
    return { state: res.ok ? 'ok' : 'weak', pz: res };
  }

  function clearCache() { cache = {}; cacheSize = 0; }

  CX.puzzles = { get: get, printed: printed, status: status, clearCache: clearCache };
})(typeof window !== 'undefined' ? window : globalThis);
