/* The checks before download: what the book still needs, in plain words, and which step fixes it. */
(function (root) {
  'use strict';
  var CX = root.CX = root.CX || {};
  var P = CX.plan;

  // book: the print layout. Returns [{ ok, label, detail, step }].
  function run(project, book) {
    var out = [], b = project.book;
    var author = (b.author || '').trim();
    out.push({ ok: !!author, step: 1, label: 'Pen name', detail: author ? author + '. Type it exactly the same on KDP: changing it after publishing is a chore.' : 'Type the name to print on the cover and title page.' });
    var all = P.puzzles(project), empty = [], old = [];
    all.forEach(function (x) {
      var st = P.status(project, x);
      if (st === 'empty') empty.push(x.no);
      else if (st === 'old') old.push(x.no);
    });
    out.push({
      ok: !empty.length && !old.length, step: 2, label: 'Puzzles made',
      detail: empty.length || old.length
        ? [empty.length ? short(empty) + ' still to make' : '', old.length ? short(old) + ' made for other settings' : ''].filter(Boolean).join('; ') + '. Click “Make the puzzles” in step 2.'
        : 'All ' + all.length + ' made and checked: every number fits, no puzzle appears twice, and every puzzle solves one sure step at a time, so it has one answer only.'
    });
    var print = P.printed(project).length;
    out.push({
      ok: print === all.length, step: 2, label: 'Puzzles in the PDF',
      detail: print === all.length ? 'All ' + print + ' puzzles.' : print ? 'The PDF has the ' + print + ' puzzles that are ready, numbered 1 to ' + print + '. The title page and cover say ' + print + ' too, so use ' + print + ' in your KDP listing.' : 'No puzzle is made yet.'
    });
    if (book.G) {
      var G = book.G, cellIn = (G.cell / 72).toFixed(2), listPt = Math.round(G.f * 10) / 10;
      if (book.S && book.S.large) {
        var low = 0;
        book.pages.forEach(function (pg) { if (pg.meta.small && pg.kind !== 'solutions') low = low ? Math.min(low, pg.meta.small) : pg.meta.small; });
        out.push({
          ok: !low, step: 3, label: 'Large print',
          detail: low ? 'Some numbers are only ' + (Math.round(low * 10) / 10) + ' pt: the page is too small for 16 pt. Pick ' + (b.trim === '8.5x11' ? '' : 'a bigger page (8.5 × 11 in) or ') + 'a smaller grid in step 2' + (b.trim === '8.5x11' && project.plan.size > 13 ? ' (13 × 13 fits).' : '.')
            : 'The text, the number lists and the numbers in the grid are 16 pt or bigger (lists ' + listPt + ' pt, squares ' + cellIn + ' in). The solutions at the back are smaller (at least ' + CX.layout.SOL_MIN.large + ' pt) so they take fewer pages.'
        });
      } else {
        var roomy = G.cell >= book.minCell - 0.01 && G.f >= book.minList - 0.01;
        out.push({ ok: roomy, step: 3, label: 'Squares and lists', detail: roomy ? 'Squares ' + cellIn + ' in wide, room to write a digit; number lists ' + listPt + ' pt.'
          : 'Squares ' + cellIn + ' in wide and number lists ' + listPt + ' pt: too small to use comfortably. Pick a bigger page or a smaller grid in step 2.' });
      }
    }
    if (book.G && b.perPage > 1) {
      var want = b.perPage, got = book.per;
      out.push(got === want
        ? { ok: true, step: 3, label: 'Puzzles a page', detail: want + ' a page, squares ' + (book.G.cell / 72).toFixed(2) + ' in wide.' }
        : { ok: false, step: 3, label: 'Puzzles a page', detail: want + ' ' + P.sizeText(project) + ' puzzles a page do not fit on this page size' + (b.print === 'large' ? ' in large print' : '') + ': the squares and lists would be too small. The book has ' + (got === 1 ? 'one puzzle' : got + ' puzzles') + ' a page now. Pick a bigger page, a smaller grid, or fewer a page in step 3.' });
    }
    if (book.sol && print) {
      var solPt = book.sol.digits[book.sol.per], more = solPt < 10 && book.sol.options.length > 1;
      out.push({ ok: true, step: 3, label: 'Solutions', detail: book.sol.per + ' a page, digits ' + solPt + ' pt.' + (more ? ' Writing for seniors? Choose fewer a page in step 3 for bigger digits.' : '') });
    }
    var n = book.pages.length, max = CX.kdp.maxPages(b.trim, b.paper);
    out.push({
      ok: n >= CX.kdp.MIN_PAGES && n <= max, step: 1, label: 'Page count',
      detail: n < CX.kdp.MIN_PAGES ? n + ' pages. KDP needs at least ' + CX.kdp.MIN_PAGES + ': add puzzles.' : n > max ? n + ' pages. KDP prints at most ' + max + ' at this size: choose fewer puzzles.' : n + ' pages (KDP allows ' + CX.kdp.MIN_PAGES + ' to ' + max + ')'
    });
    return out;
  }

  function short(list) { return (list.length > 1 ? 'puzzles ' : 'puzzle ') + (list.length > 8 ? list.slice(0, 8).join(', ') + ' and ' + (list.length - 8) + ' more' : list.join(', ')); }

  function ready(items) { return items.every(function (i) { return i.ok; }); }

  CX.checklist = { run: run, ready: ready };
})(typeof window !== 'undefined' ? window : globalThis);
