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
        : 'All ' + all.length + ' made and checked: every word is in the word list, and every puzzle solves from its starter letters with one answer only.'
    });
    var print = P.printed(project).length;
    out.push({
      ok: print === all.length, step: 2, label: 'Puzzles in the PDF',
      detail: print === all.length ? 'All ' + print + ' puzzles.' : print ? 'The PDF has the ' + print + ' puzzles that are ready, numbered 1 to ' + print + '. The title page and cover say ' + print + ' too, so use ' + print + ' in your KDP listing.' : 'No puzzle is made yet.'
    });
    // large print: the text, the numbers in the squares, the key and the letter list (not the solutions)
    if (book.S && book.S.large) {
      var low = 0, at = [];
      book.pages.forEach(function (pg) {
        if (pg.meta.small && pg.kind !== 'solutions') { low = low ? Math.min(low, pg.meta.small) : pg.meta.small; if (at.indexOf(pg.kind) < 0) at.push(pg.kind); }
      });
      var gn = book.G ? Math.round(book.G.num * 10) / 10 : 0;
      out.push({
        ok: !low, step: 3, label: 'Large print',
        detail: low ? 'Some letters are only ' + (Math.round(low * 10) / 10) + ' pt: the page is too small for 16 pt. Pick a bigger page (8.5 × 11 in) or a smaller grid in step 2.'
          : 'The text, the starter letters, the number key and the letter list are 16 pt or bigger. The numbers in the squares are ' + gn + ' pt' +
            (gn >= 15.95 ? '.' : ', as big as the squares allow (a smaller grid gives bigger numbers: 11 × 11 on 8.5 × 11 in reaches 16 pt).') +
            ' The solutions at the back are smaller (at least ' + CX.layout.SOL_MIN.large + ' pt) so they take fewer pages.'
      });
    } else if (book.G) {
      out.push({ ok: true, step: 3, label: 'Text size', detail: 'Numbers in the squares: ' + (Math.round(book.G.num * 10) / 10) + ' pt, squares ' + (book.G.cell / 72).toFixed(2) + ' in wide.' });
    }
    if (book.G && b.perPage === 2) {
      out.push(book.two
        ? { ok: true, step: 3, label: 'Two puzzles a page', detail: 'Squares ' + (book.G.cell / 72).toFixed(2) + ' in wide, the number key beside each grid' + (book.G.alpha ? ' with the letter list.' : ' (no room for the letter list on this page size).') }
        : { ok: false, step: 3, label: 'Two puzzles a page', detail: (b.print === 'large' ? 'Large print has one puzzle a page.' : 'Two ' + P.sizeText(project) + ' grids do not fit on this page size: the squares would be too small to write in.') + ' The book has one puzzle a page now. Pick a bigger page or a smaller grid, or One puzzle a page in step 3.' });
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
