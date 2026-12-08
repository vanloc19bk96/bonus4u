/*
 * node tools/build-words.js <folder of the wordlist-english npm package>
 *
 * Builds js/data/words.js from SCOWL (Spell Checker Oriented Word Lists, Kevin Atkinson), as packed
 * in wordlist-english 1.2.1 (MIT). Only lowercase a-z words of 3 to 15 letters: no proper names,
 * no abbreviations, no apostrophes.
 *
 *   core:   SCOWL sizes 10 and 20, the most common words. The grids are filled from core first.
 *   common: SCOWL size 35, everyday words. The grids may use them too.
 *   extra:  SCOWL sizes 40 and 50, less common words. Never in a grid; the solver counts them
 *           when it proves that a puzzle has one answer only, so a reader who knows a rarer word
 *           is never led to a second answer.
 * Each comes in a shared part and a US-only and UK-only part (color / colour).
 * Words on the block list below never go into a grid (they stay in the solver's lists).
 */
'use strict';
const fs = require('fs');
const path = require('path');

const src = process.argv[2];
if (!src) { console.error('Usage: node tools/build-words.js <wordlist-english package folder>'); process.exit(1); }

function list(variant, size) {
  const f = path.join(src, variant + '-words-' + size + '.json');
  return JSON.parse(fs.readFileSync(f, 'utf8')).filter((w) => /^[a-z]{3,15}$/.test(w));
}

// Never in a grid: rude, sexual, hurtful or sad words, and SCOWL entries that are not words to a
// reader (abbreviations and letter names). Whole words; STEMS also block every word they start.
const BLOCK = new Set((
  'ass asses arse arses bum bums butt butts bra bras tit tits titty boob boobs booby boobies nude nudes nudity naked ' +
  'sex sexes sexy sexier sexiest sexily sexed sexing sexual sexually sexuality sexist sexists sexism ' +
  'damn damned damning damns hell hells hellish crap craps crappy piss pissed pisses pissing pee pees peed peeing poo poos poop poops ' +
  'dick dicks cock cocks prick pricks pussy pussies homo homos queer queers queerer gay gays gayer gayest lesbian lesbians ' +
  'jew jews jewish jap japs wop wops coon coons gook gooks spic spics kike kikes chink chinks gyp gyps gypped gypsy gypsies ' +
  'retard retards retarded spaz spastic midget midgets cripple crippled cripples lame lamer lamest moron morons idiot idiots imbecile ' +
  'pimp pimps hooker hookers harlot harlots slag slags hussy hussies tramp tramps wench wenches ' +
  'rape raped rapes raping rapist rapists molest molested molester molesting incest erotic erotica horny kinky fetish fetishes condom condoms ' +
  'lust lusts lusted lusty lustful seduce seduced seduces seducing seduction stripper strippers ' +
  'orgy orgies orgasm orgasms semen sperm sperms penis penises vagina vaginas womb wombs anal anus anuses rectum rectal ' +
  'bong bongs cocaine heroin meth opium junkie junkies stoned ' +
  'kill kills killed killer killers killing murder murders murdered murderer suicide suicides corpse corpses ' +
  'nazi nazis hitler slave slaves slavery lynch lynched lynching ' +
  'hes ifs ins mas mes mys pis ohs dos qua sic chi wot ova pap cox ' +
  'bitchy bod bods boner boners hump humps humped humping nob nobs knob knobs dong dongs wank wanks ' +
  'fart farts farted farting turd turds poof poofs puke pukes puked vomit vomits vomited barf ' +
  'shes lemme gonna wanna gotta dunno kinda sorta outta gimme aint ain yeah yeahs nope uteri uterus enema enemas hernia hernias teat teats ' +
  'ivies yeses noes ayes nays ' +
  'spank spanks spanked spanking kinkier kinkiest miscarry miscarried miscarriage abort aborted abortion abortions colostomy bowel bowels pus pubic pubes'
).split(/\s+/).filter(Boolean));
const STEMS = ['fuck', 'shit', 'cunt', 'bitch', 'bastard', 'whore', 'slut', 'nigg', 'negro', 'fag', 'dyke', 'porn', 'dildo', 'wank', 'twat', 'bollock', 'masturb', 'pedoph', 'paedo', 'genital', 'testic', 'scrot', 'clitor', 'nipple', 'buttock', 'bugger', 'sodom'];
function blocked(w) { return BLOCK.has(w) || STEMS.some((s) => w.startsWith(s)); }

/*
 * Comparatives and superlatives of the less common adjectives (SOLEMNER, WEEST, SAGEST) read
 * like typos in a grid. A word of the common tier that ends in -er or -est while its partner form
 * (-est or -er) is also a word is left out of the grids. The core tier keeps BIGGER and NICEST.
 */
function comparative(w, all) {
  if (w.endsWith('est')) return all.has(w.slice(0, -3) + 'er') || all.has(w.slice(0, -2) + 'r');
  if (w.endsWith('er')) return all.has(w.slice(0, -2) + 'est') || all.has(w.slice(0, -1) + 'st');
  return false;
}

function set(arr) { return new Set(arr); }
function minus(a, b) { return [...a].filter((w) => !b.has(w)); }

const coreSizes = [10, 20], commonSizes = [35], extraSizes = [40, 50];
function tier(variant, sizes) { const s = new Set(); sizes.forEach((n) => list(variant, n).forEach((w) => s.add(w))); return s; }

const base = { core: tier('english', coreSizes), common: tier('english', commonSizes), extra: tier('english', extraSizes) };
const us = { core: tier('american', coreSizes), common: tier('american', commonSizes), extra: tier('american', extraSizes) };
const uk = { core: tier('british', coreSizes), common: tier('british', commonSizes), extra: tier('british', extraSizes) };

// A word sits in the most common tier it appears in.
function clean(t) {
  t.common = set(minus(t.common, t.core));
  t.extra = set(minus(minus(t.extra, t.core), t.common));
  return t;
}
[base, us, uk].forEach(clean);

// Grouped by length, upper case, each group one string of fixed-length words.
function pack(words) {
  const by = {};
  [...words].sort().forEach((w) => { (by[w.length] = by[w.length] || []).push(w.toUpperCase()); });
  const out = {};
  Object.keys(by).sort((a, b) => a - b).forEach((n) => { out[n] = by[n].join(''); });
  return out;
}

const every = new Set([base, us, uk].flatMap((t) => [...t.core, ...t.common, ...t.extra]));

const data = {};
let counts = [];
[['', base], ['us', us], ['uk', uk]].forEach(([v, t]) => {
  ['core', 'common', 'extra'].forEach((k) => {
    const all = [...t[k]];
    // a grid never shows a blocked word: they go to the solver's extra list
    const oddCommon = (w) => blocked(w) || comparative(w, every);
    const fill = k === 'extra' ? all : all.filter((w) => !(k === 'common' ? oddCommon(w) : blocked(w)));
    // words kept out of the grids still count for the solver
    const out = k === 'extra' ? all.concat([...t.core].filter(blocked), [...t.common].filter(oddCommon)) : fill;
    const key = (v ? v + '_' : '') + k;
    data[key] = pack(out);
    counts.push(key + ' ' + out.length);
  });
});

const outFile = path.join(__dirname, '..', 'js', 'data', 'words.js');
const head = '/* Generated by tools/build-words.js from SCOWL (wordlist-english 1.2.1). Do not edit.\n' +
  ' * Copyright 2000-2016 by Kevin Atkinson. Permission to use, copy, modify, distribute and sell these word lists,\n' +
  ' * the associated scripts, the output created from the scripts, and its documentation for any purpose is hereby\n' +
  ' * granted without fee, provided that the above copyright notice appears in all copies and that both that copyright\n' +
  ' * notice and this permission notice appear in supporting documentation. Kevin Atkinson makes no representations\n' +
  ' * about the suitability of this array for any purpose. It is provided "as is" without express or implied warranty.\n' +
  ' * Full notice: js/data/SCOWL-LICENSE.txt */\n';
fs.writeFileSync(outFile, head + 'window.CW_WORDS = ' + JSON.stringify(data) + ';\n');
fs.copyFileSync(path.join(src, 'Copyright'), path.join(__dirname, '..', 'js', 'data', 'SCOWL-LICENSE.txt'));
console.log(counts.join('\n'));
console.log('wrote', outFile, (fs.statSync(outFile).size / 1024).toFixed(0) + ' KiB');
