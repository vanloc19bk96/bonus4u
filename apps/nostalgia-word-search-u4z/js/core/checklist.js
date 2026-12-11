/* The checks before download: what the book still needs, in plain words, and which step fixes it. */
(function (root) {
  'use strict';
  var CX = root.CX = root.CX || {};
  var P = CX.plan;

  var NAMES = { welcome: 'welcome letter', blurb: 'back cover text' };

  function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }
  function count(n, one, many) { return (P.NUM[n] ? cap(P.NUM[n]) : n) + ' ' + (n === 1 ? one : many); }
  function names(list) { return list.slice(0, 5).join(', ') + (list.length > 5 ? ' and ' + (list.length - 5) + ' more' : ''); }

  // book: the print layout. Returns [{ ok, label, detail, step }].
  function run(project, book) {
    var out = [], b = project.book, pl = project.plan;
    var ds = P.decades(project), ts = P.themes(project), ss = P.slots(project);
    var author = (b.author || '').trim();
    out.push({ ok: ds.length > 0, step: 1, label: 'Decades', detail: ds.length ? ds.map(function (d) { return d.id; }).join(', ') : 'Pick at least one decade.' });
    out.push({ ok: !!author, step: 1, label: 'Pen name', detail: author ? author : 'Type the name to print on the cover and title page.' });
    out.push({ ok: ts.length > 0, step: 2, label: 'Themes', detail: ts.length ? count(ts.length, 'theme', 'themes') + ' in every decade' : 'Pick at least one theme.' });
    var have = CX.puzzles.total(project), miss = CX.puzzles.missing(project, ss), few = CX.puzzles.short(project);
    out.push({
      ok: ss.length > 0 && !miss.length, step: 3, label: 'Puzzles',
      detail: !ss.length ? 'Pick decades and themes first.' : !miss.length ? have + ' puzzles, all in'
        : have + ' of ' + ss.length + ' puzzles. Still missing: ' + names(miss.map(function (s) { return s.full; })) +
          (few.length ? '. ' + (few.length === 1 ? 'One puzzle has' : few.length + ' puzzles have') + ' fewer usable words than ' + pl.words + ': remove ' + (few.length === 1 ? 'it' : 'them') + ' and copy the prompt again, or pick fewer words per puzzle' : '')
    });
    // every grid built and read back from scratch
    var bad = [];
    ss.forEach(function (s) {
      if (!CX.puzzles.isFull(project, s)) return;
      var g = CX.puzzles.grid(project, s);
      if (g.ok && !g.proof) g.proof = CX.grid.check(g.built);    // kept with the cached grid
      if (!g.ok || !g.proof.ok) bad.push(s.full);
    });
    if (have) out.push({ ok: !bad.length, step: 3, label: 'Grids', detail: bad.length ? 'Could not make a ' + pl.size + ' × ' + pl.size + ' grid for ' + names(bad) + '. Pick a bigger grid or fewer words (step 2), or remove the puzzle and ask again.' : 'Every grid made by the app and checked: each word is in it exactly once' });
    if (CX.prompts.eraWanted(project).length && ds.length) {
      var missE = ds.filter(function (d) { return CX.prompts.eraMissing(project, d.id).length; });
      out.push({ ok: !missE.length, step: 3, label: 'Decade pages', detail: missE.length ? 'Missing for ' + missE.map(function (d) { return d.id; }).join(', ') + ' (the "Decade pages" prompt in step 3)' : 'All in' });
    }
    var missX = CX.prompts.extrasWanted(project).filter(function (k) { return !CX.prompts.hasExtra(project, k); });
    out.push({ ok: !missX.length, step: 3, label: 'Welcome letter and back cover', detail: missX.length ? 'Missing: ' + missX.map(function (k) { return NAMES[k]; }).join(', ') + ' (last prompt in step 3)' : 'All in' });
    var n = book.pages.length, max = CX.kdp.maxPages(b.trim, b.paper);
    out.push({
      ok: n >= CX.kdp.MIN_PAGES && n <= max, step: 2, label: 'Page count',
      detail: n < CX.kdp.MIN_PAGES ? n + ' pages. KDP needs at least ' + CX.kdp.MIN_PAGES + ': add themes or puzzles.'
        : n > max ? n + ' pages. KDP prints at most ' + max + ' at this size: fewer puzzles, themes or decades.' : n + ' pages (KDP allows ' + CX.kdp.MIN_PAGES + ' to ' + max + ')'
    });
    return out;
  }

  function ready(items) { return items.every(function (i) { return i.ok; }); }

  CX.checklist = { run: run, ready: ready };
})(typeof window !== 'undefined' ? window : globalThis);
