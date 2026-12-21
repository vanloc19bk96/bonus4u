/*
 * node tools/check-library.js [room-letters room-clues] [--prune]
 * Builds every quote of the library at every level and lists the ones that make no puzzle, with
 * the reason, and how many quotes each level can use. A quote that makes no puzzle at any level
 * has no place in the library. With --prune, those lines are taken out of js/core/library.js.
 */
'use strict';
const path = require('path');
const CX = require('../tests/node-env.js').loadAll();
const X = CX.acrostic, Q = CX.library.QUOTES;
const args = process.argv.slice(2).filter((a) => a !== '--prune'), prune = process.argv.includes('--prune');
// the room of an 8.5 x 11 in page in regular print, unless given
const room = args[0] ? { letters: +args[0], clues: +(args[1] || 20) } : CX.plan.room(CX.plan.newProject());
const fs = require('fs'), drop = [];
const per = { easy: 0, medium: 0, hard: 0 }, never = [];
let t0 = Date.now();
Q.forEach(([text, by, work], i) => {
  const res = X.LEVELS.map((l) => {
    const r = X.puzzle({ text, by, work, level: l.id, seed: 'lib' + i, room, budget: 45e6 });
    if (!r.fail) { per[l.id]++; if (X.check(r).length) console.log('CHECK FAILED', i, X.check(r)); }
    return r;
  });
  const good = res.filter((r) => !r.fail);
  const n = X.letters(text).length;
  if (!good.length) drop.push(text);
  if (!good.length) never.push(i + ' ' + by + ' (' + n + ' letters): ' + res[1].why);
  else console.log(String(i).padStart(3), n, good.map((r) => r.level[0] + ':' + r.keyText + '/' + r.key.length).join('  '));
});
console.log('\nmakes no puzzle:\n  ' + never.join('\n  '));
if (prune && drop.length) {
  const file = path.join(__dirname, '..', 'js', 'core', 'library.js');
  const lines = fs.readFileSync(file, 'utf8').split('\n');
  const kept = lines.filter((l) => !drop.some((t) => l.trim().startsWith('[' + JSON.stringify(t) + ',')));
  // the last quote of the list has no comma after it
  const out = kept.join('\n').replace(/,(\s*\n\s*\];)/, '$1');
  fs.writeFileSync(file, out);
  console.log('pruned', lines.length - kept.length, 'lines');
}
console.log('\nquotes', Q.length, 'usable per level', JSON.stringify(per), 'in', Math.round((Date.now() - t0) / 1000), 's');
