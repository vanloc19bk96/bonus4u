/*
 * node tools/render.js out-folder [plan and book settings as key=value ...]
 * A small book from the quote library, with stand-in clues, and its cover as PDF, to look at:
 *   node tools/render.js out count=24 trim=8x10 print=large level=hard design=grid-sky
 */
'use strict';
const fs = require('fs'), path = require('path');
const CX = require('../tests/node-env.js').loadAll(), P = CX.plan, C = CX.content;
const [out, ...opts] = process.argv.slice(2);
(async () => {
  const p = P.newProject();
  p.seed = 'render'; p.book.author = 'Quiet Page Press'; p.plan.count = 12;
  opts.forEach((o) => { const [k, v] = o.split('='), at = k === 'design' || k === 'palette' ? p.cover : k in p.plan ? p.plan : p.book; at[k] = /^\d+$/.test(v) ? +v : v === 'false' ? false : v; });
  const t0 = Date.now();
  C.fillFromLibrary(p);
  P.todo(p).forEach((x) => { if (!P.makeOne(p, x)) console.log('not made', x.no); });
  C.wordsToClue(p).forEach((w) => { p.clues[w.word] = 'A stand-in clue, ' + w.word.length + ' letters'; });
  const t1 = Date.now(), book = CX.layout.layoutBook(p, {});
  console.log('made in', t1 - t0, 'ms; layout', Date.now() - t1, 'ms;', book.pages.length, 'pages; room', JSON.stringify(Object.assign({}, P.room(p), { per: undefined })));
  if (CX.checklist) CX.checklist.run(p, book).forEach((i) => console.log(i.ok ? ' ok ' : ' !! ', i.label + ':', i.detail));
  fs.mkdirSync(out, { recursive: true });
  fs.writeFileSync(path.join(out, 'book.pdf'), await CX.pdf.build(book, { fileId: '0123456789abcdef0123456789abcdef' }));
  if (CX.cover && CX.cover.build && process.env.COVER) fs.writeFileSync(path.join(out, 'cover.pdf'), await CX.pdf.buildCover(CX.cover.build(p, book.pages.length), { fileId: 'fedcba9876543210fedcba9876543210' }));
})().catch((e) => { console.error(e); process.exit(1); });
