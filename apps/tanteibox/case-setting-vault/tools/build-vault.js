// Builds js/vault-data.js from the hand-written settings in tools/settings/ and the name styles in
// tools/names.js, then checks every setting against the TANTEI BOX import rules (js/rules.js).
//
//   node tools/build-vault.js          (or npm run build in apps/tanteibox)
//
// The build stops on any error or clash, so what ships always imports cleanly. The same input
// always gives the same names: the shuffle is seeded with the setting's ID.
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { STYLES, BLOCK } = require('./names.js');

const ROOT = path.join(__dirname, '..');
const ctx = {};
ctx.globalThis = ctx;
vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'js', 'rules.js'), 'utf8'), ctx, { filename: 'rules.js' });
const R = ctx.TBXRules;

const COLLECTIONS = [
  { id: 'holiday', title: 'Holiday Season', note: 'Christmas and New Year: the books that sell from October to January.' },
  { id: 'spooky', title: 'Spooky Season', note: 'Halloween, ghosts and gaslight for the autumn rush.' },
  { id: 'cozy', title: 'Cozy Village', note: 'Tea, cake and murder: the cozy mystery crowd’s favorite places.' },
  { id: 'history', title: 'Golden Age & History', note: 'Riverboats, tombs, Rome and the Regency, with names from each era.' },
  { id: 'modern', title: 'Modern Thrillers', note: 'Reality TV, startups and tour buses: today’s names and places.' },
  { id: 'kids', title: 'Kids Detective Club', note: 'No murder: something has gone missing. Gentle labels already set.' }
];

// Kids settings print gentle labels instead of killer, victim and weapon.
const KIDS_TERMS1 = { killer: 'Culprit candidates', victim: 'Owner candidates', weapon: 'Missing item candidates', location: 'Hiding spot candidates', search: 'Clue words' };
const KIDS_TERMS4 = { suspect: 'Suspects', evidence: 'Clues', victim: 'Owner', weapon: 'Missing item', killer: 'Culprit' };

const TARGET_VICTIMS = 150;
const TARGET_SUSPECTS = 200;   // including the roles
const MAX_USES = 3;            // a given or family name appears in at most 3 suspect names

function seeded(text) {
  let h = 2166136261;
  for (const ch of text) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); }
  return function () {   // mulberry32
    h |= 0; h = (h + 0x6D2B79F5) | 0;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function shuffle(list, rnd) {
  const a = list.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

const problems = [];

function buildSetting(src, collection) {
  const where = collection + '/' + src.id;
  const style = STYLES[src.style];
  if (!style) { problems.push(where + ': unknown name style ' + src.style); return null; }
  // A style is one group of names, or several (given and family names pair only within a group).
  const groups = style.groups || [style];
  const allFemale = [].concat(...groups.map((g) => g.female)), allMale = [].concat(...groups.map((g) => g.male));
  for (const key of ['roles', 'weapons', 'locations', 'evidence', 'scenes']) {
    if (!Array.isArray(src[key]) || !src[key].length) problems.push(where + ': ' + key + ' is missing');
  }
  if (src.weapons.length < 8) problems.push(where + ': give at least 8 weapons (has ' + src.weapons.length + ')');
  if (src.locations.length < 8) problems.push(where + ': give at least 8 locations (has ' + src.locations.length + ')');
  if (src.scenes.length < 6) problems.push(where + ': give at least 6 scene titles');

  // Hand-written entries: valid, and none hides inside another.
  const accepted = [];   // { n, text, pool }
  const hand = [];
  for (const [key, label] of [['roles', 'Suspect role'], ['weapons', 'Weapon'], ['locations', 'Location'], ['evidence', 'Search word']]) {
    for (const text of src[key]) {
      const n = R.norm(text);
      if (!/^[A-Za-z .'-]+$/.test(text) || n.length < 3 || n.length > 16 || R.isPalindrome(n)) {
        problems.push(where + ': ' + label + ' “' + text + '” breaks the letter rules (' + n.length + ' letters)');
        continue;
      }
      hand.push({ n, text, pool: label });
    }
  }
  for (let i = 0; i < hand.length; i++) {
    for (let j = i + 1; j < hand.length; j++) {
      const kind = R.clash(hand[i].n, hand[j].n);
      if (kind) problems.push(where + ': ' + hand[i].pool + ' “' + hand[i].text + '” and ' + hand[j].pool + ' “' + hand[j].text + '” clash (' + kind + ')');
    }
  }
  accepted.push(...hand);
  const fits = (n) => n.length >= 3 && n.length <= 16 && !R.isPalindrome(n) && !BLOCK.has(n) && !accepted.some((a) => R.clash(a.n, n));

  const rnd = seeded('tbx-vault:' + src.id);
  const female = shuffle(allFemale, rnd), male = shuffle(allMale, rnd);

  // Victims: single given names from half of each list; the other half names the suspects.
  const victims = [];
  const takeSingles = (list, share) => {
    const cut = Math.ceil(list.length * share);
    for (const name of list.slice(0, cut)) {
      const n = R.norm(name);
      if (victims.length >= TARGET_VICTIMS || n.length < 4 || !fits(n)) continue;
      victims.push(name); accepted.push({ n, text: name, pool: 'Victim' });
    }
    return list.slice(cut);
  };
  const pairFemale = style.pairFemale !== false;
  const restF = takeSingles(female, pairFemale ? 0.5 : 1);
  const restM = takeSingles(male, style.singles ? 0.3 : 0.5);
  if (style.singles) takeSingles(shuffle(style.singles, rnd), 1);   // names that only ever stand alone

  // Suspects: the roles, then given + family names.
  const suspects = src.roles.slice();
  const combos = [];
  const pairF = new Set(pairFemale ? restF : []), pairM = new Set(restM);
  for (const g of groups) {
    const lastF = (g.lastF || []).concat(g.last), lastM = (g.lastM || []).concat(g.last);
    for (const f of g.female) if (pairF.has(f)) for (const l of lastF) combos.push([f, l]);
    for (const f of g.male) if (pairM.has(f)) for (const l of lastM) combos.push([f, l]);
  }
  const uses = {}, maxUses = style.maxUses || MAX_USES;
  const fullNames = [];
  for (const [f, l] of shuffle(combos, rnd)) {
    if (suspects.length >= TARGET_SUSPECTS) break;
    if ((uses[f] || 0) >= maxUses || (uses['~' + l] || 0) >= maxUses) continue;
    const text = f + ' ' + l, n = R.norm(text);
    if (!fits(n)) continue;
    uses[f] = (uses[f] || 0) + 1; uses['~' + l] = (uses['~' + l] || 0) + 1;
    suspects.push(text); fullNames.push(text); accepted.push({ n, text, pool: 'Suspect' });
  }

  // Small name styles: top the victims up with full names the suspects did not use.
  if (victims.length < TARGET_VICTIMS) {
    for (const [f, l] of shuffle(combos, rnd)) {
      if (victims.length >= TARGET_VICTIMS) break;
      const text = f + ' ' + l, n = R.norm(text);
      if (!fits(n)) continue;
      victims.push(text); accepted.push({ n, text, pool: 'Victim' });
    }
  }

  // Short pools for Multiple Grids (9 x 9 grids by default): the roles, single given names as
  // suspects (the half not used for victims) and the single-name victims.
  const short = hand.slice();
  const fitsShort = (n) => n.length >= 3 && n.length <= 16 && !R.isPalindrome(n) && !short.some((a) => R.clash(a.n, n));
  const victims4 = [];
  for (const v of victims) {
    const n = R.norm(v);
    if (v.indexOf(' ') !== -1 || !fitsShort(n)) continue;
    victims4.push(v); short.push({ n, text: v, pool: 'Victim' });
  }
  const suspects4 = src.roles.slice();
  for (const f of shuffle((pairFemale ? restF : []).concat(restM), rnd)) {
    const n = R.norm(f);
    if (suspects4.length >= 140 || n.length < 4 || !fitsShort(n)) continue;
    suspects4.push(f); short.push({ n, text: f, pool: 'Suspect' });
  }

  const setting = {
    id: 'tbx-' + src.id,
    theme: src.theme,
    collection,
    audience: collection === 'kids' ? 'kids' : 'adults',
    style: style.label,
    blurb: src.blurb,
    story: src.story,
    roles: src.roles.slice(),
    suspects, victims, suspects4, victims4,
    weapons: src.weapons.slice(), locations: src.locations.slice(),
    evidence: src.evidence.slice(), scenes: src.scenes.slice()
  };
  if (collection === 'kids') { setting.terms1 = KIDS_TERMS1; setting.terms4 = KIDS_TERMS4; }

  // The finished files must pass the apps' own checks with no clash at all, at each app's
  // default grid: One Grid 15 x 15, Floor Plan Alibis 12 x 12, Multiple Grids 9 x 9.
  const tests = [
    ['One Grid 15', R.oneRecordCheck(R.toOneGrid(setting, 15), 0), R.toOneGrid(setting, 15)],
    ['Floor Plan 12', R.oneRecordCheck(R.toOneGrid(setting, 12), 0), R.toOneGrid(setting, 12)],
    ['One Grid 16', R.oneRecordCheck(R.toOneGrid(setting, 16), 0), R.toOneGrid(setting, 16)],
    ['Multiple Grids 9', R.fourRecordCheck(R.toFourGrid(setting, 9), 0), R.toFourGrid(setting, 9)],
    ['Multiple Grids 16', R.fourRecordCheck(R.toFourGrid(setting, 16), 0), R.toFourGrid(setting, 16)]
  ];
  for (const [label, check, rec] of tests) {
    for (const e of check.errors) problems.push(where + ' (' + label + '): ' + e);
    if (check.clashes) problems.push(where + ' (' + label + '): ' + check.warnings.join(' | '));
    if (rec.weapons && (rec.weapons.length < 6 || rec.locations.length < 6)) problems.push(where + ' (' + label + '): only ' + rec.weapons.length + ' weapons / ' + rec.locations.length + ' locations fit');
    if (rec.weapon_eligible && rec.weapon_eligible.length < 4) problems.push(where + ' (' + label + '): only ' + rec.weapon_eligible.length + ' weapons fit');
    if (rec.weapon_eligible && (rec.suspects.length < 24 || rec.victim_pool.length < 24)) problems.push(where + ' (' + label + '): only ' + rec.suspects.length + ' suspects / ' + rec.victim_pool.length + ' victims fit');
  }
  if (victims.length < 60) problems.push(where + ': only ' + victims.length + ' victims (need 60+)');
  if (suspects.length < 100) problems.push(where + ': only ' + suspects.length + ' suspects (need 100+)');
  if (src.story && src.story.length > 15000) problems.push(where + ': story too long');
  return setting;
}

const settings = [];
const ids = new Set();
for (const c of COLLECTIONS) {
  const file = path.join(__dirname, 'settings', c.id + '.js');
  if (!fs.existsSync(file)) { console.warn('skip (no file yet): ' + c.id); continue; }
  for (const src of require(file)) {
    if (ids.has(src.id)) problems.push('duplicate id ' + src.id);
    ids.add(src.id);
    const s = buildSetting(src, c.id);
    if (s) settings.push(s);
  }
}

if (problems.length) {
  console.error(problems.length + ' problem(s):\n- ' + problems.join('\n- '));
  process.exit(1);
}

const data = {
  version: 1,
  collections: COLLECTIONS.filter((c) => settings.some((s) => s.collection === c.id)),
  settings
};
const out = '/* Built by tools/build-vault.js from tools/settings/ and tools/names.js. Do not edit by hand. */\n' +
  'window.TBX_VAULT = ' + JSON.stringify(data) + ';\n';
fs.writeFileSync(path.join(ROOT, 'js', 'vault-data.js'), out);
for (const s of settings) {
  const o12 = R.toOneGrid(s, 12), f9 = R.toFourGrid(s, 9);
  console.log(s.id.padEnd(30) + ' sus ' + String(s.suspects.length).padStart(3) + ' vic ' + String(s.victims.length).padStart(3) +
    ' wpn ' + String(s.weapons.length).padStart(2) + ' loc ' + s.locations.length + ' | @12 sus ' + String(o12.suspects.length).padStart(3) + ' wpn ' + o12.weapons.length + ' loc ' + o12.locations.length +
    ' | MG@9 sus ' + String(f9.suspects.length).padStart(3) + ' vic ' + String(f9.victim_pool.length).padStart(3) + ' wpn ' + f9.weapon_eligible.length + ' ev ' + f9.evidence.length);
}
console.log('\n' + settings.length + ' settings, ' + (out.length / 1024).toFixed(0) + ' KB → js/vault-data.js');
