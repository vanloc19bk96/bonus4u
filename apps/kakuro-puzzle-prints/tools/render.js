/*
 * node tools/render.js out-folder [plan and book settings as key=value ...]
 * A whole book and its cover as PDF, to look at. For example:
 *   node tools/render.js out count=30 size=13 trim=6x9 print=large perPage=2 level=hard clue=gray design=tiles-noir
 */
'use strict';
const fs = require('fs'), path = require('path');
const CX = require('../tests/node-env.js').loadAll(), P = CX.plan;
const [out, ...opts] = process.argv.slice(2);
(async () => {
  const p = P.newProject();
  p.seed = 'render'; p.book.author = 'Number Nook Press'; p.plan.count = 24;
  opts.forEach((o) => { const [k, v] = o.split('='), at = k === 'design' || k === 'palette' ? p.cover : k in p.plan ? p.plan : p.book; at[k] = /^\d+$/.test(v) ? +v : v === 'false' ? false : v; });
  const t0 = Date.now();
  P.puzzles(p).forEach((x) => { if (!P.makeOne(p, x)) console.log('not made', x.no); });
  P.arrange(p);
  const t1 = Date.now(), book = CX.layout.layoutBook(p, {}), G = book.G;
  console.log('made in', t1 - t0, 'ms; layout', Date.now() - t1, 'ms;', book.pages.length, 'pages;', book.per, 'a page; square', G.cell.toFixed(1), 'pt; sums', G.num.toFixed(1), 'pt; options', book.options.map((o) => o.per + ':' + o.cell.toFixed(1)).join(' '), '; solutions', book.sol.per);
  CX.checklist.run(p, book).forEach((i) => console.log(i.ok ? ' ok ' : ' !! ', i.label + ':', i.detail));
  fs.mkdirSync(out, { recursive: true });
  fs.writeFileSync(path.join(out, 'book.pdf'), await CX.pdf.build(book, { fileId: '0123456789abcdef0123456789abcdef' }));
  fs.writeFileSync(path.join(out, 'cover.pdf'), await CX.pdf.buildCover(CX.cover.build(p, book.pages.length), { fileId: 'fedcba9876543210fedcba9876543210' }));
})();
