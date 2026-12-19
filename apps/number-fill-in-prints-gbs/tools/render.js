/*
 * node tools/render.js out-folder [count] [size] [trim] [print] [perPage] [level] [start] [design]
 * A whole book and its cover as PDF, to look at.
 */
'use strict';
const fs = require('fs'), path = require('path');
const CX = require('../tests/node-env.js').loadAll(), P = CX.plan;
const [out, count, size, trim, print, per, level, start, design] = process.argv.slice(2);
(async () => {
  const p = P.newProject();
  p.seed = 'render'; p.book.author = 'Number Nook Press';
  p.plan.count = +count || 30; p.plan.size = +size || 13; p.plan.level = level || 'mixed'; p.plan.start = start || 'number';
  p.book.trim = trim || '8.5x11'; p.book.print = print || 'regular'; p.book.perPage = +per || 1;
  if (design) p.cover.design = design;
  const t0 = Date.now();
  P.puzzles(p).forEach((x) => { if (!P.makeOne(p, x)) console.log('not made', x.no); });
  P.arrange(p);
  const t1 = Date.now(), book = CX.layout.layoutBook(p, {}), t2 = Date.now(), G = book.G;
  console.log('made in', t1 - t0, 'ms; layout', t2 - t1, 'ms;', book.pages.length, 'pages;', book.per, 'a page; square', G.cell.toFixed(1), 'pt; list', G.f, 'pt', G.side ? 'beside' : 'under', G.sp.mode, '; options', book.options.map((o) => o.per + ':' + o.cell.toFixed(1) + '/' + o.f).join(' '), '; solutions', book.sol.per);
  CX.checklist.run(p, book).forEach((i) => console.log(i.ok ? ' ok ' : ' !! ', i.label + ':', i.detail));
  fs.mkdirSync(out, { recursive: true });
  fs.writeFileSync(path.join(out, 'book.pdf'), await CX.pdf.build(book, { fileId: '0123456789abcdef0123456789abcdef' }));
  fs.writeFileSync(path.join(out, 'cover.pdf'), await CX.pdf.buildCover(CX.cover.build(p, book.pages.length), { fileId: 'fedcba9876543210fedcba9876543210' }));
})();
