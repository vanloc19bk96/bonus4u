/* The checks before download: what the book still needs, in plain words, and which step fixes it. */
(function (root) {
  'use strict';
  var CX = root.CX = root.CX || {};
  var P = CX.plan, X = CX.acrostic, U = CX.util;

  // authors who did not write in English: their quotes are translations
  var TRANSLATED = /\s(?:Plato|Aristotle|Socrates|Confucius|Lao Tzu|Laozi|Seneca|Epictetus|Aurelius|Cicero|Voltaire|Homer|Virgil|Ovid|Horace|Goethe|Tolstoy|Hugo|Cervantes|Dante|Rumi|Pascal|Montaigne|Rousseau|Leonardo|Buddha|Sun Tzu|Plutarch|Heraclitus|Epicurus|Dostoevsky|Chekhov|Moliere|Schiller|Nietzsche|Kierkegaard|Spinoza|Descartes|Erasmus|Hafiz|Tagore|Andersen|Grimm|Aesop|Machiavelli|Petrarch|Sophocles|Euripides|Pythagoras|Diogenes|Thucydides|Herodotus|Lucretius|Augustine|Aquinas)\s/i;
  // book: the print layout. Returns [{ ok, label, detail, step }].
  function run(project, book) {
    var out = [], b = project.book, all = P.puzzles(project), by = { empty: [], misfit: [], todo: [], old: [], clues: [], ok: [] };
    var author = (b.author || '').trim();
    out.push({ ok: !!author, step: 1, label: 'Pen name', detail: author ? author + '. Type it exactly the same on KDP: changing it after publishing is a chore.' : 'Type the name to print on the cover and title page.' });
    all.forEach(function (x) { by[P.status(project, x).state].push(x.no); });
    // copyright: quotes not from the library are the user's to check; a translated one needs its old translation named
    var mine = [], noTr = [];
    all.forEach(function (x) {
      var q = P.quoteOf(project, x);
      if (!q || q.src === 'library') return;
      mine.push(x.no);
      if (!q.tr && TRANSLATED.test(' ' + X.clean(q.by) + ' ')) noTr.push(x.no);
    });
    out.push({
      ok: !by.empty.length && !by.misfit.length, step: 2, label: 'Quotes',
      detail: by.empty.length || by.misfit.length
        ? [by.empty.length ? short(by.empty) + ' without a quote' : '', by.misfit.length ? short(by.misfit) + ' with a quote that makes no puzzle' : ''].filter(Boolean).join('; ') + '. Fill them in step 2.'
        : 'Every puzzle has its quote' + (CX.content.repeats(project).length ? ', but some quotes are in the book twice: see step 2.' : ', each one once.')
    });
    var made = by.clues.length + by.ok.length, toMake = by.todo.length + by.old.length;
    out.push({
      ok: !toMake && made === all.length, step: 3, label: 'Answers',
      detail: toMake ? short(by.todo.concat(by.old).sort(function (a, c) { return a - c; })) + ' still to make. Click “Make the puzzles” in step 3.'
        : made ? 'Made and proved by the app for all ' + made + ' puzzles: the answers use exactly the letters of their quote, and their first letters spell the key.' : 'No puzzle is made yet.'
    });
    out.push({
      ok: !by.clues.length && made > 0, step: 3, label: 'Clues',
      detail: by.clues.length ? short(by.clues) + (by.clues.length > 1 ? ' still need clues.' : ' still needs clues.') + ' Copy the clue prompt in step 3.' : made ? 'Every answer has its clue.' : 'The clues come after the answers, in step 3.'
    });
    var print = P.printed(project).length;
    out.push({
      ok: print === all.length, step: 3, label: 'Puzzles in the PDF',
      detail: print === all.length ? 'All ' + print + ' puzzles.' : print ? 'The PDF has the ' + print + ' puzzles that are ready, numbered 1 to ' + print + '. The title page and cover say ' + print + ' too, so use ' + print + ' in your KDP listing.' : 'No puzzle is ready yet.'
    });
    var over = [], low = 0, cells = [];
    (book.pages || []).forEach(function (pg) {
      if ((pg.kind !== 'puzzle' && pg.kind !== 'clues') || !pg.meta.puzzle) return;
      if (pg.meta.over) over.push(pg.label);
      if (pg.meta.small) low = low ? Math.min(low, pg.meta.small) : pg.meta.small;
      if (pg.meta.cell) cells.push(pg.meta.cell);
    });
    if (over.length) out.push({ ok: false, step: 2, label: 'Fit on the page', detail: over.slice(0, 6).join(', ') + (over.length > 6 ? ' and ' + (over.length - 6) + ' more' : '') + ' do not fit on one page: their clues are too long. Shorten the clues (step 3) or choose a shorter quote (step 2).' });
    if (book.S && book.S.large) {
      out.push({
        ok: !low, step: 4, label: 'Large print',
        detail: low ? 'Some clues are only ' + (Math.round(low * 10) / 10) + ' pt: those puzzles are too full for 16 pt. Pick a bigger page (8.5 × 11 in), shorter quotes, or shorter clues.'
          : 'The clues and the key are 16 pt. Each puzzle has two facing pages: the grid on the left, the clues on the right. The small numbers in the squares stay small, as in every acrostic.'
      });
    } else if (cells.length) {
      var minCell = Math.min.apply(null, cells);
      out.push({ ok: true, step: 4, label: 'Squares', detail: 'Squares ' + (minCell / 72).toFixed(2) + ' to ' + (Math.max.apply(null, cells) / 72).toFixed(2) + ' in wide: room to write a letter under the small numbers.' });
    }
    var n = (book.pages || []).length, max = CX.kdp.maxPages(b.trim, b.paper);
    out.push({
      ok: n >= CX.kdp.MIN_PAGES && n <= max, step: 1, label: 'Page count',
      detail: n < CX.kdp.MIN_PAGES ? n + ' pages. KDP needs at least ' + CX.kdp.MIN_PAGES + ': add puzzles.' : n > max ? n + ' pages. KDP prints at most ' + max + ' at this size: choose fewer puzzles.' : n + ' pages (KDP allows ' + CX.kdp.MIN_PAGES + ' to ' + max + ').'
    });
    // a made puzzle whose quote is short or long for its level (made before the rule, or by hand)
    var off = all.filter(function (x) {
      var q = P.quoteOf(project, x), st = P.status(project, x).state;
      return q && (st === 'ok' || st === 'clues') && X.chooseKey(q.text, q.by, q.work, P.levelOf(project, x), P.room(project)).fail === 'level';
    }).map(function (x) { return x.no; });
    if (off.length) out.push({ ok: false, step: 2, label: 'Levels', detail: 'Puzzle ' + off.slice(0, 8).join(', ') + (off.length > 8 ? ' and more' : '') + (off.length > 1 ? ' have quotes' : ' has a quote') + ' too short or too long for ' + (off.length > 1 ? 'their' : 'its') + ' level. In step 2, click Edit, then "Remove the quote": the quote prompt then asks ChatGPT for one of the right length.' });
    if (mine.length) out.push({
      ok: !noTr.length, step: 2, label: 'Copyright',
      detail: noTr.length
        ? 'Puzzle ' + noTr.slice(0, 8).join(', ') + (noTr.length > 8 ? ' and more' : '') + ': a quote first written in another language, with no translator. Open it in step 2 and name the old translation it comes from (published before 1929, translator died before 1955), or choose a quote written in English.'
        : U.plural(mine.length, 'quote') + ' came from ChatGPT or were typed in. Check each one before you publish: the author died before 1955, the work was published before 1929, and the words match the original. The library quotes are checked already.'
    });
    if (mine.length) out.push({ ok: true, step: 5, label: 'AI content', detail: 'When you publish, KDP asks whether the book has AI-generated content. If ChatGPT wrote the clues or chose the quotes, answer Yes for text.' });
    return out;
  }

  function short(list) { return (list.length > 1 ? 'puzzles ' : 'puzzle ') + (list.length > 8 ? list.slice(0, 8).join(', ') + ' and ' + (list.length - 8) + ' more' : list.join(', ')); }

  function ready(items) { return items.every(function (i) { return i.ok; }); }

  CX.checklist = { run: run, ready: ready };
})(typeof window !== 'undefined' ? window : globalThis);
