// node tools/bench.js [size] [count] [levels]: speed, given cells and checks per level.
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
global.self = global;
vm.runInThisContext(fs.readFileSync(path.join(__dirname, '..', 'js', 'engine', 'engine.js'), 'utf8'));
const E = global.KS.engine;
const n = +(process.argv[2] || 10), count = +(process.argv[3] || 6);
const levels = (process.argv[4] || E.SIZE_LEVELS[n].join(',')).split(',');
for (const level of levels) {
  let ms = 0, hints = 0, fails = 0, bad = 0, ships = 0, tiers = {}, maxMs = 0, attempts = 0;
  for (let k = 0; k < count; k++) {
    const t0 = Date.now();
    const p = E.generate('bench', n, level, k, 0);
    const dt = Date.now() - t0; ms += dt; maxMs = Math.max(maxMs, dt);
    if (!p) { fails++; continue; }
    attempts += p.attempt;
    hints += p.hintCount;
    ships += [...p.hints].filter(c => c !== '.' && c !== 'W').length;
    tiers[p.tier] = (tiers[p.tier] || 0) + 1;
    const pr = E.validate(p, { count: n <= 12, budget: 5000000 });
    if (pr.length) { bad++; console.log('  bad', k, pr); }
  }
  const ok = count - fails;
  console.log(n + 'x' + n, level.padEnd(7), 'avg', Math.round(ms / count), 'ms, max', maxMs, 'ms; given', (hints / ok).toFixed(1),
    '(ship pieces', (ships / ok).toFixed(1) + ')', 'tiers', JSON.stringify(tiers), 'failed', fails, 'invalid', bad, 'retries', attempts);
}
