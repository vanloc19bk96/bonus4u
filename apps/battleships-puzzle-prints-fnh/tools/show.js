// node tools/show.js [size] [level] [seed]: prints one puzzle and its solution as text.
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
global.self = global;
vm.runInThisContext(fs.readFileSync(path.join(__dirname, '..', 'js', 'engine', 'engine.js'), 'utf8'));
const E = global.KS.engine;
const n = +(process.argv[2] || 10), level = process.argv[3] || 'medium';
const p = E.generate(process.argv[4] || 'show', n, level, 0, 0);
const d = E.fromWire(p);
const GLYPH = { '.': ' .', W: ' ~', S: ' o', M: ' #', L: ' <', R: ' >', T: ' ^', B: ' v' };
function grid(cell) {
  let out = '';
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) out += GLYPH[cell(r * n + c)];
    out += '   ' + d.rows[r] + '\n';
  }
  return out + d.cols.map(v => String(v).padStart(2)).join('') + '\n';
}
console.log('Puzzle (' + level + ', ' + p.hintCount + ' given, tier ' + p.tier + ')\n' + grid(i => d.hints[i]));
console.log('Solution\n' + grid(i => d.shapes[i]));
console.log('Fleet: ' + E.FLEETS[n].join(' '));
