/*
 * node tools/bench.js [level] [budget: words to look at] [limit]
 * How often the engine finds answers, and how fast, for the library quotes whose key fits.
 */
'use strict';
const path = require('path');
global.window = global;
require(path.join(__dirname, '..', 'js', 'data', 'words.js'));
require(path.join(__dirname, '..', 'js', 'core', 'acrostic.js'));
require(path.join(__dirname, '..', 'js', 'core', 'library.js'));
const X = global.CX.acrostic, Q = global.CX.library.QUOTES;
const lv = process.argv[2] || 'medium', budget = +(process.argv[3] || 30e6), lim = +(process.argv[4] || 999);
const room = { letters: 110, clues: 18 };
let ok = 0, all = 0, times = [];
Q.forEach(([text, by, work], i) => {
  if (all >= lim || X.chooseKey(text, by, work, lv, room).fail) return;
  all++;
  const t0 = Date.now(), r = X.puzzle({ text, by, work, level: lv, seed: 'b' + i, room, budget });
  times.push(Date.now() - t0);
  if (!r.fail) ok++; else console.log('fail', i, by, X.letters(text).length + '/' + X.chooseKey(text, by, work, lv, room).n);
});
times.sort((a, b) => a - b);
console.log(lv, 'built', ok, 'of', all, '| median', times[times.length >> 1], 'ms, total', Math.round(times.reduce((a, b) => a + b, 0) / 1000), 's');
