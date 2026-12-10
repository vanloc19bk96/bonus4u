// Checks for the Case Setting Vault: the import rules, every shipped setting at every grid size,
// and that js/vault-data.js matches what tools/build-vault.js makes today.
//
//   node case-setting-vault/tests/run.js     (or npm test in apps/tanteibox)
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { execFileSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const ctx = {};
ctx.globalThis = ctx;
ctx.window = ctx;
for (const f of ['js/rules.js', 'js/vault-data.js', '../shared/gate.js']) {
  vm.runInNewContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), ctx, { filename: f });
}
const R = ctx.TBXRules, V = ctx.TBX_VAULT, G = ctx.TBXGate;

let failed = 0, passed = 0;
function ok(cond, msg) { if (cond) passed++; else { failed++; console.error('FAIL ' + msg); } }

// ---- rules: the numbers the TANTEI BOX apps use
ok(R.listNeeds({ app: 'find-the-one', count: 10, perPuzzle: 20 }) === 600, 'Find the ONE default needs 600');
ok(R.listNeeds({ app: 'find-the-one', count: 50, perPuzzle: 20 }) === 3000, 'Find the ONE 50 x 20 needs 3000');
ok(R.listNeeds({ app: 'single', count: 10, perPuzzle: 40, overlap: 25 }) === 70, 'Single Elimination default needs 70');
ok(R.listNeeds({ app: 'single', count: 10, perPuzzle: 40, oneWord: true }) === 10, 'One-word count needs one per puzzle');
ok(R.listMaxLength({ app: 'find-the-one', rows: 17, cols: 15 }) === 17, 'Find the ONE max length is the longer side');
ok(R.listMaxLength({ app: 'find-the-one', zigzag: true }) === 26, 'zigzag allows 26 letters');
ok(R.listMaxLength({ app: 'single' }) === 16, 'Single Elimination max length is 16');

let res = R.checkList('names\nAnna\nHugo\nhugo\nEd\nJean-Luc\nMARGARET', { app: 'find-the-one', count: 10, perPuzzle: 20 });
ok(res.kept.join() === 'HUGO,MARGARET', 'list: header, palindrome, duplicate, short and hyphen removed');
res = R.checkList('Zoë\nJean-Luc', { app: 'find-the-one', fix: true, count: 10, perPuzzle: 20 });
ok(res.kept.join() === 'ZOE,JEANLUC' && res.counts.fixed === 2, 'list: accents and hyphens fixed when asked');
res = R.checkList('MARK\nMIRK\nARMS\nRAMS', { app: 'find-the-one', style: 'Vowels removed', count: 10, perPuzzle: 20 });
ok(res.kept.join() === 'MARK,ARMS', 'list: Vowels removed collapses MARK/MIRK and ARMS/RAMS');
res = R.checkList('ARMS\nRAMS\nMARS', { app: 'find-the-one', style: 'Letters sorted', count: 10, perPuzzle: 20 });
ok(res.kept.length === 1, 'list: Letters sorted collapses anagrams');
res = R.checkList('ABCDE\nAABBC\nLONGER', { app: 'single', oneWord: true, count: 1, perPuzzle: 30 });
ok(res.kept.join() === 'ABCDE,LONGER', 'list: One-word count keeps 6+ letters or 5 distinct');

ok(R.clash('ROSE', 'ROSEMARY') === 'inside', 'clash: inside');
ok(R.clash('LEON', 'NOELLE') === 'reversed', 'clash: reversed');
ok(R.clash('HUGO', 'CLARA') === '', 'clash: none');

let bad = R.oneRecordErrors({ id: 'x', theme: 'X', suspects: ['Anna'], victim_pool: ['Jo'], weapons: ['Knife!'], locations: [], words: [] });
ok(bad.length === 3, 'One Grid: palindrome, too short and bad character are errors (' + bad.length + ')');
bad = R.fourRecordCheck({ id: 'Bad ID', theme: 'X', scenes: ['a', 'b', 'c'], suspects: [], evidence: [], victim_pool: [], weapon_eligible: ['Rope'] }, 0).errors;
ok(bad.length >= 5, 'Multiple Grids: bad ID, short pools and a weapon missing from evidence are errors');

// ---- gate
ok(G.HASHES.length >= 1, 'gate has a key hash');
ok(!G.check('TBX-AAAA-BBBB-CCCC-DDDD'), 'gate refuses a wrong key');

// ---- every setting, every grid size
const ids = new Set();
for (const s of V.settings) {
  ok(/^tbx-[a-z0-9-]+$/.test(s.id) && !ids.has(s.id), s.id + ': unique tbx- id');
  ids.add(s.id);
  ok(s.story && s.story.length < 15000, s.id + ': has a story');
  for (let size = 6; size <= 26; size++) {
    const one = R.toOneGrid(s, size), oc = R.oneRecordCheck(one, 0);
    ok(!oc.errors.length, s.id + ' One Grid @' + size + ': ' + oc.errors[0]);
    ok(!oc.clashes, s.id + ' One Grid @' + size + ': clash ' + oc.warnings[0]);
    ok([].concat(one.suspects, one.victim_pool, one.weapons, one.locations, one.words).every((v) => R.norm(v).length <= Math.max(size, 3)), s.id + ' One Grid @' + size + ': entry too long');
    const four = R.toFourGrid(s, size), fc = R.fourRecordCheck(four, 0);
    if (size >= 9) ok(!fc.errors.length, s.id + ' Multiple Grids @' + size + ': ' + fc.errors[0]);
    if (!fc.errors.length) ok(!fc.clashes, s.id + ' Multiple Grids @' + size + ': clash ' + fc.warnings[0]);
  }
  const at9 = R.toFourGrid(s, 9), at12 = R.toOneGrid(s, 12), at15 = R.toOneGrid(s, 15);
  ok(at9.weapon_eligible.length >= 6 && at9.suspects.length >= 24 && at9.victim_pool.length >= 24, s.id + ': Multiple Grids default 9 x 9 has room');
  ok(at12.weapons.length >= 6 && at12.locations.length >= 6 && Math.min(at12.suspects.length, at12.victim_pool.length) >= 20, s.id + ': Floor Plan default 12 x 12 has room');
  ok(Math.min(at15.suspects.length, at15.victim_pool.length) >= 90, s.id + ': One Grid default 15 x 15 supports 90+ cases');
  if (s.audience === 'kids') ok(s.terms1 && s.terms4 && /Culprit/.test(s.terms1.killer), s.id + ': kids labels set');
}
ok(V.settings.length === 36, '36 settings ship');

// ---- the file on disk is what the build makes now
const before = fs.readFileSync(path.join(ROOT, 'js', 'vault-data.js'), 'utf8');
execFileSync(process.execPath, [path.join(ROOT, 'tools', 'build-vault.js')], { stdio: 'ignore' });
ok(fs.readFileSync(path.join(ROOT, 'js', 'vault-data.js'), 'utf8') === before, 'js/vault-data.js is up to date with tools/');

console.log(passed + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
