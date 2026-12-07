/*
 * Test data only (index.html never loads this). Real ladders come from plan.js and the list below;
 * synth() makes as many made-up ladders as a big book needs, each of the shape its puzzle asks for:
 * one letter changed a step, no word twice, a vowel in every word. The words are not real words:
 * the app cannot tell, and the tests are about letters and layout.
 */
'use strict';

// 4-letter ladders of 4 steps, checked against a full word list when they were chosen (from the blog tool).
const REAL_4_4 = [
  'HALL BALL BALD BAND BIND', 'RICH RICE RACE RAKE WAKE', 'SICK SILK MILK MILE MOLE', 'BORE SORE SORT SOFT SOFA',
  'FULL BULL BULK BUCK DUCK', 'BOIL COIL COIN CHIN CHIP', 'MADE MALE MALL CALL CELL', 'THAT CHAT COAT COST CAST',
  'LEAD LEND LAND LANE LAKE', 'WILD WIND WING SING SONG', 'NONE TONE TORE TORN TURN', 'MISS MIST LIST LIFT LIFE',
  'DIME DINE FINE FIND FUND', 'LUMP LIMP LIME TIME TIDE', 'TANK TALK TALL TELL YELL', 'WASH CASH CASE CANE CONE',
  'SOAK SOAR ROAR ROAD LOAD', 'SANG SAND SEND SEED SHED', 'FISH FIST FAST FACT FACE', 'WEEP BEEP BEET BELT BOLT',
  'PAVE PACE PACK PICK KICK', 'TIRE HIRE HERE HERB VERB', 'MOAN MEAN MEAL HEAL HEEL', 'PEST POST POSE POLE SOLE'
].map((s) => s.split(' '));

function rng(seed) {
  let a = 0;
  for (const c of String(seed)) a = (Math.imul(a ^ c.charCodeAt(0), 2654435761) >>> 0);
  return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

const ABC = 'ABCDEFGHIJKLMNOPRSTUVWY', VOWELS = 'AEIOU';

// A made-up ladder of len letters and steps steps.
function ladder(r, len, steps) {
  for (;;) {
    let w = '';
    for (let i = 0; i < len; i++) w += (i % 2 ? VOWELS : ABC)[Math.floor(r() * (i % 2 ? VOWELS.length : ABC.length))];
    const out = [w], seen = new Set([w]);
    let ok = true;
    for (let s = 0; s < steps && ok; s++) {
      const prev = out[out.length - 1], k = s < len ? (s * 2 + 1) % len : Math.floor(r() * len);
      let next = null;
      for (let t = 0; t < 30 && !next; t++) {
        const pool = k % 2 ? VOWELS : ABC, ch = pool[Math.floor(r() * pool.length)], cand = prev.slice(0, k) + ch + prev.slice(k + 1);
        if (cand !== prev && !seen.has(cand)) next = cand;
      }
      if (!next) ok = false; else { out.push(next); seen.add(next); }
    }
    let diff = 0;
    for (let i = 0; i < len; i++) if (out[0][i] !== out[out.length - 1][i]) diff++;
    if (ok && diff >= 2) return out;
  }
}

// Made-up ladders for the puzzles of a project, each of its own shape, with clues.
function synth(CX, project, seed) {
  const r = rng(seed || 'synth'), pairs = new Set();
  return CX.plan.puzzles(project).map((pz) => {
    const sp = CX.plan.spec(project, pz);
    let words = ladder(r, sp.length, sp.steps);
    while (pairs.has(CX.plan.pairKey(words))) words = ladder(r, sp.length, sp.steps);
    pairs.add(CX.plan.pairKey(words));
    return { words, clues: words.slice(1, -1).map((w, i) => 'A pretend clue, number ' + (pz.no * 10 + i) + (r() < 0.3 ? ' that runs a little longer' : '')) };
  });
}

// A reply in the asked-for format for these ladders, numbered from nos.
function reply(ladders, nos, clues) {
  return '```\n' + ladders.map((l, i) => ['PUZZLE ' + nos[i] + ' (easy, ' + l.words[0].length + ' letters, ' + (l.words.length - 1) + ' steps)', 'LADDER: ' + l.words.join(', ')]
    .concat(clues ? l.words.slice(1, -1).map((w, k) => w + ': ' + (l.clues || [])[k]) : []).join('\n')).join('\n\n') + '\n```';
}

// What chat models really send: bold marks, arrows, numbered lines, lowercase words, clue lists.
const MESSY = [
  'Sure! Here are your ladders:',
  '',
  '**PUZZLE 3 (medium, 4 letters, 4 steps)**',
  '**Ladder:** COLD → CORD → WORD → WARD → WARM',
  '- CORD: "A thin rope or string"',
  '- WORD: You are reading one right now',
  '- WARD — A room in a hospital',
  '',
  '### Puzzle 4',
  'head > heal > teal > tell > tall > tail',
  'Clues: Get better | A blue-green color | Say something | Very high | ',
  '',
  '5. MICE, MILE, MOLE, HOLE',
  'CLUES:',
  '1. A long way',
  '2. A small animal that digs',
  '',
  'Let me know if you want more!'
].join('\n');

const JSON_REPLY = 'Here you go:\n```json\n{"ladders":[{"no":7,"words":["CAT","COT","DOT","DOG"],"clues":{"COT":"A small bed","DOT":"A tiny spot"}},{"no":8,"words":"SPICE > SLICE > SLIDE > GLIDE","clues":["Pepper, for one","A thin piece","Playground ride","Fly smoothly"]}]}\n```';

const EXTRAS = [
  'WELCOME:',
  'Welcome to a book of word ladders. Take one rung at a time and enjoy the climb.',
  '',
  'CLOSING:',
  'You climbed every ladder in the book. Well done!',
  'If you enjoyed it, an honest review helps other solvers find it.',
  '',
  'BACK COVER:',
  'Each puzzle is a ladder of words. Change one letter at a time and climb from the top word to the bottom one.'
].join('\n');

module.exports = { REAL_4_4, synth, ladder, rng, reply, MESSY, JSON_REPLY, EXTRAS };
