// node tools/render.js [outDir] [trim] [print] [count]: a library-filled book as PDF, then PNGs of
// chosen pages with PyMuPDF (python), for looking at the layout.
'use strict';
const fs = require('fs'), path = require('path'), { spawnSync } = require('child_process');
const env = require('../tests/node-env'); const CX = env.loadAll();
(async () => {
  const out = process.argv[2] || 'render-out', P = CX.plan, p = P.newProject();
  p.seed = 'render'; p.book.trim = process.argv[3] || '8.5x11'; p.book.print = process.argv[4] || 'large'; p.plan.count = +(process.argv[5] || 40);
  CX.content.fillFromLibrary(p, P.puzzles(p));
  const book = CX.layout.layoutBook(p, {});
  fs.mkdirSync(out, { recursive: true });
  const file = path.join(out, 'book-' + p.book.trim + '-' + p.book.print + '.pdf');
  fs.writeFileSync(file, Buffer.from(await CX.pdf.build(book, { fileId: 'a'.repeat(32) })));
  const want = book.sections.map(s => s.page).concat([book.sections.find(s => s.title === 'The Puzzles').page + 1]);
  const py = 'import fitz,sys\nd=fitz.open(sys.argv[1])\nfor n in sys.argv[3:]:\n  d[int(n)-1].get_pixmap(dpi=int(sys.argv[2])).save(sys.argv[1][:-4]+"-p"+n+".png")';
  spawnSync('python', ['-c', py, file, '75'].concat([...new Set(want)].map(String)), { stdio: 'inherit' });
  console.log(file, book.pageCount, 'pages', book.sections.map(s => s.title + ' ' + s.page).join(', '));
})();
