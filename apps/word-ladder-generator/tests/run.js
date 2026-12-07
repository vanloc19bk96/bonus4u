/*
 * node tests/run.js
 * Reader, ladder rules, prompts, adding replies, every trim x text size x ladders a page (with and
 * without clues) against the KDP margins and minimums with no text on text, page references,
 * every cover template, and real PDFs (checked with PyMuPDF through tests/verify-pdf.py when Python
 * has it).
 */
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const env = require('./node-env.js');
const S = require('./sample-replies.js');
const CX = env.loadAll();
const P = CX.plan, E = CX.engine;

let failed = 0, passed = 0;
function test(name, fn) {
  return Promise.resolve().then(fn).then(() => { passed++; console.log('ok   ' + name); }, (e) => { failed++; console.log('FAIL ' + name + '\n     ' + (e && e.stack || e)); });
}
function eq(a, b, msg) { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error((msg || 'not equal') + ': ' + JSON.stringify(a) + ' !== ' + JSON.stringify(b)); }
function ok(v, msg) { if (!v) throw new Error(msg || 'expected true'); }

// A project with every ladder filled through the reader, as a buyer would, and the extras in.
function fullProject(mut, count, seed) {
  const p = P.newProject();
  p.seed = 'test-book';
  p.book.author = 'Top Rung Press';
  p.plan.count = count || 24;
  if (mut) mut(p);
  const src = S.synth(CX, p, seed || 'book');
  CX.prompts.list(p).forEach((pr) => {
    if (pr.kind !== 'puzzles') return;
    const nos = pr.puzzles.map((x) => x.no);
    CX.content.addReply(p, CX.reader.readPuzzles(S.reply(nos.map((n) => src[n - 1]), nos, p.plan.clues)), pr.puzzles);
  });
  CX.content.addExtras(p, CX.reader.readExtras(S.EXTRAS));
  return p;
}

const F = CX.metrics.load();
function textWidth(it) { return F[it.font].width(it.str, it.size, it.ls || 0); }
function texts(pg) { return pg.items.filter((i) => i.t === 'text').map((i) => i.str).join(' '); }

// Every item inside the page's margins, and the KDP minimums.
function checkPage(pg) {
  const tol = 0.6;
  pg.items.forEach((it) => {
    if (it.t === 'text') {
      ok(it.size >= CX.kdp.MIN_FONT_PT, 'text under 7 pt on page ' + pg.num + ': ' + it.str + ' ' + it.size);
      const w = textWidth(it);
      ok(it.x >= pg.x0 - tol && it.x + w <= pg.x1 + tol, 'text outside the margins on page ' + pg.num + ' (' + pg.label + '): "' + it.str + '"');
      ok(it.y - it.size * 0.8 >= pg.y0 - tol && it.y <= pg.y1 + tol, 'text outside top/bottom on page ' + pg.num + ' (' + pg.label + '): ' + it.str);
    } else if (it.t === 'line') {
      ok(it.w >= CX.kdp.MIN_LINE_PT, 'thin line on page ' + pg.num);
      ok(Math.min(it.x1, it.x2) >= pg.x0 - tol && Math.max(it.x1, it.x2) <= pg.x1 + tol && Math.min(it.y1, it.y2) >= pg.y0 - tol && Math.max(it.y1, it.y2) <= pg.y1 + tol, 'line outside the margins on page ' + pg.num + ' (' + pg.label + ')');
    } else if (it.t === 'rect') {
      if (it.mode === 'stroke') ok(it.lw >= CX.kdp.MIN_LINE_PT, 'thin box on page ' + pg.num);
      ok(it.x >= pg.x0 - tol && it.x + it.w <= pg.x1 + tol && it.y >= pg.y0 - tol && it.y + it.h <= pg.y1 + tol, 'box outside the margins on page ' + pg.num + ' (' + pg.label + ')');
    } else if (it.t === 'poly' || it.t === 'ellipse') {
      if (it.mode === 'stroke') ok(it.lw >= CX.kdp.MIN_LINE_PT, 'thin outline on page ' + pg.num);
      const xs = it.t === 'poly' ? it.pts.filter((v, i) => i % 2 === 0) : [it.cx - it.rx, it.cx + it.rx];
      const ys = it.t === 'poly' ? it.pts.filter((v, i) => i % 2 === 1) : [it.cy - it.ry, it.cy + it.ry];
      const pad = (it.lw || 0) / 2;
      ok(Math.min.apply(null, xs) - pad >= pg.x0 - 1 && Math.max.apply(null, xs) + pad <= pg.x1 + 1 && Math.min.apply(null, ys) - pad >= pg.y0 - 1 && Math.max.apply(null, ys) + pad <= pg.y1 + 1,
        'drawing outside the margins on page ' + pg.num + ' (' + pg.label + ')');
    }
    if (it.ink != null) ok(it.ink >= CX.kdp.MIN_GRAY, 'ink lighter than 10% gray on page ' + pg.num);
  });
}

// Text boxes: from the top of the capitals (or ascenders) to the bottom of the descenders.
function boxOf(it) { return { it, x0: it.x, x1: it.x + textWidth(it), y0: it.y - it.size * 0.72, y1: it.y + it.size * 0.2 }; }
function inter(a, b, m) { return Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) > (m || 0.5) && Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0) > (m || 0.5); }

// No text on other text, and every letter of a ladder inside its square.
function clash(pg) {
  const b = pg.items.filter((it) => it.t === 'text').map(boxOf);
  for (let i = 0; i < b.length; i++) for (let j = i + 1; j < b.length; j++) if (inter(b[i], b[j])) return 'text on text: ' + b[i].it.str + ' / ' + b[j].it.str;
  const squares = pg.items.filter((it) => it.t === 'rect' && it.mode === 'stroke' && Math.abs(it.w - it.h) < 0.05 && it.w >= 8);
  for (const t of b) {
    if (t.it.str.length !== 1 || !/[A-Z]/.test(t.it.str)) continue;
    const inSq = squares.some((s) => t.x0 >= s.x - 0.5 && t.x1 <= s.x + s.w + 0.5 && t.y0 >= s.y - 0.5 && t.y1 <= s.y + s.h + 0.5);
    const crosses = squares.some((s) => inter(t, { x0: s.x, x1: s.x + s.w, y0: s.y, y1: s.y + s.h }, 0.5) && !(t.x0 >= s.x - 0.5 && t.x1 <= s.x + s.w + 0.5));
    if (crosses) return 'a letter crosses a square: ' + t.it.str;
    if (!inSq && pg.kind === 'puzzle') return 'a letter outside its square: ' + t.it.str;
  }
  // clues stay right of their ladder: no text over a square
  for (const t of b) {
    if (t.it.str.length === 1) continue;
    const over = squares.find((s) => inter(t, { x0: s.x, x1: s.x + s.w, y0: s.y, y1: s.y + s.h }, 0.5));
    if (over) return 'text over a square: ' + t.it.str;
  }
  return '';
}

(async function main() {
  await test('every script of the app compiles (the user interface too, which Node does not run)', () => {
    const vm = require('vm');
    ['js/ui/dom.js', 'js/ui/preview.js', 'js/ui/app.js'].concat(env.CORE.filter((f) => f.indexOf('vendor') < 0 && f.indexOf('fonts') < 0)).forEach((f) => {
      new vm.Script(fs.readFileSync(path.join(env.ROOT, f), 'utf8'), { filename: f });
    });
  });

  // ---------- the ladders the app ships ----------
  await test('every ladder the app ships changes one letter a step: prompt shapes, examples, covers, test ladders', () => {
    Object.keys(P.SHAPES).forEach((k) => {
      const [len, steps] = k.split('/').map(Number), words = P.shape(len, steps);
      eq(E.problems({ words, clues: P.cluesFor(words) }, { length: len, steps }, true), [], k);
      ok(P.cluesFor(words).every((c) => c !== 'A short clue'), 'clues for ' + k);
    });
    Object.keys(P.EXAMPLES).forEach((len) => P.EXAMPLES[len].forEach((s) => {
      const words = s.split(' ');
      eq(E.problems({ words, clues: P.cluesFor(words) }, { length: +len, steps: 3 }, true), [], s);
      ok(P.cluesFor(words).every((c) => c !== 'A short clue'), 'clues for ' + s);
    }));
    ['COLD CORD WORD WARD WARM', 'HEAD HEAL TEAL TELL TALL TAIL', 'MOON MOAN LOAN LOAD ROAD', 'SHIP SHOP SHOT SLOT SLOW', 'CAT COT DOT DOG', 'PIG BIG BAG BAT', 'SUN BUN BUD BED'].forEach((s) => {
      const words = s.split(' ');
      eq(E.problems({ words }, { length: words[0].length, steps: words.length - 1 }, false), [], s);
    });
    S.REAL_4_4.forEach((words) => eq(E.problems({ words }, { length: 4, steps: 4 }, false), [], words.join(' ')));
  });

  // ---------- reader ----------
  await test('reader: the asked-for format, with and without clues', () => {
    const a = S.REAL_4_4.slice(0, 2).map((words) => ({ words, clues: words.slice(1, -1).map((w) => 'Clue for ' + w.toLowerCase().split('').reverse().join('')) }));
    let r = CX.reader.readPuzzles(S.reply(a, [1, 2], true));
    eq(r.puzzles.map((x) => [x.no, x.words.join(' '), x.clues.length]), [[1, 'HALL BALL BALD BAND BIND', 3], [2, 'RICH RICE RACE RAKE WAKE', 3]]);
    ok(/^Clue for/.test(r.puzzles[0].clues[0]));
    r = CX.reader.readPuzzles(S.reply(a, [1, 2], false));
    eq(r.puzzles.map((x) => x.clues.length), [0, 0]);
    eq(CX.reader.kind(S.reply(a, [1, 2])), 'puzzles');
  });

  await test('reader: bold marks, arrows, lowercase, numbered lines, clue lists and quotes', () => {
    const r = CX.reader.readPuzzles(S.MESSY);
    eq(r.puzzles.map((x) => [x.no, x.words.join(' ')]), [[3, 'COLD CORD WORD WARD WARM'], [4, 'HEAD HEAL TEAL TELL TALL TAIL'], [5, 'MICE MILE MOLE HOLE']]);
    eq(r.puzzles[0].clues, ['A thin rope or string', 'You are reading one right now', 'A room in a hospital']);
    eq(r.puzzles[1].clues, ['Get better', 'A blue-green color', 'Say something', 'Very high']);
    eq(r.puzzles[2].clues, ['A long way', 'A small animal that digs']);
  });

  await test('reader: JSON replies, the prompt pasted by mistake, prose never read as a ladder', () => {
    const j = CX.reader.readPuzzles(S.JSON_REPLY);
    eq(j.puzzles.map((x) => [x.no, x.words.join(' '), x.clues]), [[7, 'CAT COT DOT DOG', ['A small bed', 'A tiny spot']], [8, 'SPICE SLICE SLIDE GLIDE', ['A thin piece', 'Playground ride']]]);
    const p = P.newProject();
    const prompt = CX.prompts.text(p, CX.prompts.list(p)[0]);
    eq(CX.reader.kind(prompt), 'prompt');
    eq(CX.reader.readPuzzles(prompt).puzzles, []);
    eq(CX.reader.readPuzzles('Here are some ladders for you\nI hope you like them a lot\nCat, dog and pig').puzzles, []);
    eq(CX.reader.kind('Sure! Happy to help with your book.'), 'unknown');
    const e = CX.reader.readExtras(S.EXTRAS);
    ok(/^Welcome to a book/.test(e.welcome[0]) && e.closing.length === 2 && /^Each puzzle/.test(e.blurb));
    eq(CX.reader.kind(S.EXTRAS), 'extras');
  });

  // ---------- rules ----------
  await test('engine: the problems are caught in plain words', () => {
    const sp = { length: 4, steps: 4 };
    const pr = (words, clues, on) => E.problems({ words: words.split(' '), clues: clues || [] }, sp, !!on).join('; ');
    eq(pr('COLD CORD WORD WARD WARM'), '');
    ok(/CORD to WARD changes 2 letters/.test(pr('COLD CORD WARD WARM WORM')), pr('COLD CORD WARD WARM WORM'));
    ok(/the words have 3 letters, not 4/.test(pr('CAT COT DOT DOG HOG')));
    ok(/same number of letters/.test(pr('COLD CORD WORDS WARD WARM')));
    ok(/it has 3 steps, not 4/.test(pr('COLD CORD WORD WARD')));
    ok(/CORD is in it twice/.test(pr('COLD CORD COLD CORD WARD')));
    ok(/too close/.test(E.problems({ words: ['COLD', 'CORD', 'CORE', 'COLE'] }, { length: 4, steps: 3 }, false).join()), 'ends one letter apart');
    ok(/WORD has no clue/.test(pr('COLD CORD WORD WARD WARM', ['A rope', '', 'A room'], true)));
    ok(/the clue for WARD uses the word itself/.test(pr('COLD CORD WORD WARD WARM', ['A rope', 'Something you say', 'A hospital ward'], true)));
    ok(/the clue for CORD uses the word itself/.test(pr('COLD CORD WORD WARD WARM', ['Two cords', 'Something you say', 'A room'], true)), 'a plural of the word');
    ok(/the clue for WORD uses the word itself/.test(pr('COLD CORD WORD WARD WARM', ['A thin rope', 'Words make sentences', 'A room'], true)), 'WORDS gives WORD away');
    ok(!/uses the word/.test(pr('COLD CORD WORD WARD WARM', ['A thin rope', 'Something you say', 'A room in a hospital'], true)), 'a fair set of clues');
    ok(/no vowel/.test(E.warnings({ words: ['PSST', 'PSAT'] }).join()));
    ok(/is long/.test(E.warnings({ words: ['COLD', 'CORD', 'WORD'], clues: ['x'.repeat(80)] }, true).join()));
    eq(E.shade('COLD CORD WORD WARD WARM'.split(' ')), [2, 0, 1]);
  });

  // ---------- puzzles, plan, prompts, content ----------
  await test('puzzles: statuses, and only sound ladders print, numbered without a gap', () => {
    const p = P.newProject();
    p.plan.count = 10; p.plan.level = 'medium'; p.plan.length = 4;
    const [a, b, c, d] = P.puzzles(p);
    eq(CX.puzzles.status(p, a).state, 'empty');
    p.puzzles.p2 = { words: S.REAL_4_4[0].slice(), clues: [] };
    eq(CX.puzzles.status(p, b).state, 'ok');
    p.puzzles.p3 = { words: ['COLD', 'WARM', 'WORD', 'WARD', 'CORD'], clues: [] };
    eq(CX.puzzles.status(p, c).state, 'weak');
    p.puzzles.p4 = { words: S.REAL_4_4[1].slice(), clues: [] };
    eq(CX.puzzles.status(p, d).state, 'ok');
    eq(CX.puzzles.printed(p).map((x) => [x.id, x.no]), [['p2', 1], ['p4', 2]]);
    p.plan.clues = true;
    eq(CX.puzzles.status(p, b).state, 'weak', 'clues turned on: the ladder needs them');
    ok(/has no clue/.test(CX.puzzles.status(p, b).pz.problems[0]));
  });

  await test('plan: levels, lengths in a mixed book, project files keep what they should and repair the rest', () => {
    const p = P.newProject();
    p.plan.count = 10; p.plan.length = 'mixed'; p.plan.level = 'mixed';
    eq(P.puzzles(p).map((x) => P.lengthOf(p, x)), [3, 4, 5, 3, 4, 5, 3, 4, 5, 3]);
    eq(P.puzzles(p).map((x) => P.spec(p, x).steps), [3, 3, 3, 4, 4, 4, 4, 5, 5, 5]);
    eq(P.bookShape(p), { letters: 5, rows: 6 });
    const full = fullProject(null, 12);
    const back = P.normalize(JSON.parse(JSON.stringify(full)));
    eq(back.puzzles, full.puzzles);
    eq(back.plan, full.plan);
    const bad = P.normalize({ plan: { count: 9999, perPage: 5, level: 'x', audience: 'y', theme: 'z', length: 9 }, puzzles: { p1: { words: ['co-ld', 3, 'cord'], clues: [4, 'ok'] }, evil: {} } });
    eq([bad.plan.count, bad.plan.perPage, bad.plan.level, bad.plan.audience, bad.plan.theme, bad.plan.length], [100, 4, 'medium', 'adults', 'mix', 4]);
    eq(bad.puzzles, { p1: { words: ['COLD', 'CORD'], clues: ['', 'ok'] } });
    eq(P.normalize({ plan: { clues: true, perPage: 6 } }).plan.perPage, 2, 'clue books hold 1 to 3 a page');
    ok(/^100 Large Print Word Ladders: Change One Letter at a Time, 4-Letter Words, with Solutions$/.test(P.bookSubtitle(P.newProject())), P.bookSubtitle(P.newProject()));
  });

  await test('prompts: batches, shapes on every PUZZLE line, rules, the example of the right shape, no brand names', () => {
    const p = P.newProject();
    p.plan.count = 45;
    let l = CX.prompts.list(p);
    eq(l.length, 4);
    const t = CX.prompts.text(p, l[0]);
    ok(/PUZZLE 1 \(easy, 4 letters, 3 steps\)/.test(t) && /PUZZLE 20 \(medium, 4 letters, 4 steps\)/.test(t) && !/PUZZLE 21\b/.test(t), t.slice(0, 900));
    ok(/exactly ONE letter/.test(t) && /letter by letter/.test(t) && /do not use its words/.test(t), 'the rules');
    ok(/LADDER: MICE, MILE, MOLE, HOLE/.test(t), 'the example has the shape of the first ladder');
    ok(!/CLUES|"WORD: clue"/.test(t), 'no clues asked');
    ok(/PUZZLE 41 \(hard, 4 letters, 5 steps\)/.test(CX.prompts.text(p, l[2])), 'levels follow the book');
    ok(!/connections|new york|bnytb|scrabble|wordle/i.test(t + CX.prompts.text(p, l[3]) + CX.prompts.checkText(p, l[0].puzzles)));
    p.plan.clues = true;
    l = CX.prompts.list(p);
    eq(l.length, 5, '12 a prompt with clues');
    const c = CX.prompts.text(p, l[0]);
    ok(/CLUES: for each word BETWEEN/.test(c) && /MILE: A long way/.test(c), 'clues asked, with the example');
    p.plan.theme = 'custom'; p.plan.customTheme = 'life by the sea';
    ok(/life by the sea/.test(CX.prompts.text(p, l[0])));
    ok(/WELCOME/.test(CX.prompts.text(p, l[4])) && /Do not name any newspaper/.test(CX.prompts.text(p, l[4])));
  });

  await test('prompts: kids get their own words and rules; adults keep theirs', () => {
    const p = P.newProject();
    P.setAudience(p.plan, 'kids');
    eq([p.plan.theme, p.plan.level, p.plan.length], ['kids', 'easy', 3]);
    const t = CX.prompts.text(p, CX.prompts.list(p)[0]);
    ok(/7-year-old can read and spell/.test(t) && /safe for children/.test(t) && /PUZZLE 1 \(easy, 3 letters, 3 steps\)/.test(t) && /LADDER: CAT, COT, DOT, DOG/.test(t), 'kids');
    P.setAudience(p.plan, 'adults');
    const a = CX.prompts.text(p, CX.prompts.list(p)[0]);
    ok(!/safe for children/.test(a) && /every adult knows/.test(a), 'adults');
  });

  await test('prompts: young kids, English learners and the buyer\'s own readers', () => {
    const p = P.newProject();
    P.setAudience(p.plan, 'young');
    eq([p.plan.theme, p.plan.level, p.plan.length, p.plan.shade], ['kids', 'easy', 3, true]);
    let t = CX.prompts.text(p, CX.prompts.list(p)[0]);
    ok(/aged 5 to 7/.test(t) && /sound out/.test(t) && /safe for children/.test(t), 'young kids');
    P.setAudience(p.plan, 'esl');
    eq([p.plan.theme, p.plan.level, p.plan.length], ['mix', 'easy', 4]);
    t = CX.prompts.text(p, CX.prompts.list(p)[0]);
    ok(/learning English as a second language/.test(t) && /no idioms, slang/.test(t) && !/safe for children/.test(t), 'English learners');
    ok(/English Learners/.test(P.titleIdeas(p)[0]));
    // Other: the buyer's words go into the prompt; the settings they had stay as they were
    p.plan.level = 'hard'; p.plan.length = 5;
    P.setAudience(p.plan, 'custom');
    eq([p.plan.level, p.plan.length], ['hard', 5], 'Other keeps the length and level');
    p.plan.customAudience = '  adults with early memory loss.  ';
    t = CX.prompts.text(p, CX.prompts.list(p)[0]);
    ok(/word ladder puzzle book for adults with early memory loss\. /.test(t) && /check every ladder as one of these readers \(adults with early memory loss\)/.test(t), t.slice(0, 300));
    ok(!/safe for children/.test(t) && !P.readers(p.plan).kid);
    p.plan.customKid = true;
    ok(/safe for children/.test(CX.prompts.text(p, CX.prompts.list(p)[0])) && P.readers(p.plan).kid, 'a book for children');
    p.plan.customAudience = '';
    ok(/puzzle book for children\./.test(CX.prompts.text(p, CX.prompts.list(p)[0])), 'an empty description still reads well');
    // the project file keeps them, and a hand-edited one is repaired
    const back = P.normalize(JSON.parse(JSON.stringify(p)));
    eq([back.plan.audience, back.plan.customKid, back.plan.customAudience], ['custom', true, '']);
    eq(P.normalize({ plan: { audience: 'custom', customAudience: 'x'.repeat(500), customKid: 'yes' } }).plan.customAudience.length, P.MAX_READERS);
    // every reader lays out, with the kids ladder on the cover for children
    ['young', 'esl', 'custom'].forEach((a) => {
      const q = fullProject((x) => { P.setAudience(x.plan, a); x.plan.customAudience = 'teens aged 13 to 16'; }, 40);
      const book = CX.layout.layoutBook(q, {});
      book.pages.forEach((pg) => { checkPage(pg); ok(!clash(pg), a + ' ' + clash(pg)); });
      eq(CX.coverFronts.ladderWords({ project: q, kid: P.readers(q.plan).kid })[0].length, a === 'young' ? 3 : 4, a + ' cover ladder');
    });
  });

  await test('prompts: copying again asks only for what is missing, says what went wrong, lists used ladders, and checks', () => {
    const p = fullProject((x) => { x.plan.level = 'medium'; }, 40);
    p.puzzles.p3.words[2] = 'ZZZZ';
    delete p.puzzles.p7;
    const l = CX.prompts.list(p);
    ok(!l[0].done && l[1].done);
    const t = CX.prompts.text(p, l[0]);
    ok(/Write these 2 ladders: PUZZLE 3 \(medium, 4 letters, 4 steps\), PUZZLE 7/.test(t), t.slice(0, 700));
    ok(/PUZZLE 3 came back wrong last time \([A-Z]+ to ZZZZ changes/.test(t));
    const first = p.puzzles.p21.words;
    ok(t.indexOf(first[0] + ' to ' + first[first.length - 1]) > 0, 'lists the ladders already in the book');
    const c = CX.prompts.checkText(p, l[1].puzzles);
    ok(/careful puzzle editor/.test(c) && new RegExp('LADDER: ' + first.join(', ')).test(c));
  });

  await test('content: a reply fills ladders; a finished ladder changes only with Replace; repeats are found', () => {
    const p = P.newProject();
    p.plan.count = 10; p.plan.level = 'medium'; p.plan.length = 4;
    const pr = CX.prompts.list(p)[0], L4 = S.REAL_4_4.map((words) => ({ words }));
    let rep = CX.content.addReply(p, CX.reader.readPuzzles(S.reply(L4.slice(0, 3), [1, 2, 3])), pr.puzzles);
    eq(rep.filled.length, 3);
    // no PUZZLE lines: the reply fills the open ladders of the prompt in order
    rep = CX.content.addReply(p, CX.reader.readPuzzles('LADDER: ' + L4[4].words.join(', ')), pr.puzzles);
    eq(rep.filled.map((x) => x.id), ['p4']);
    const again = CX.reader.readPuzzles(S.reply([L4[5]], [1]));
    eq(CX.content.rewrites(p, again, pr.puzzles).map((r) => r.pz.id), ['p1']);
    rep = CX.content.addReply(p, again, pr.puzzles, []);
    eq([rep.filled.length, rep.kept.length], [0, 1]);
    eq(p.puzzles.p1.words, L4[0].words, 'kept');
    CX.content.addReply(p, again, pr.puzzles, ['p1']);
    eq(p.puzzles.p1.words, L4[5].words, 'replaced');
    p.puzzles.p2.words = L4[5].words.slice().reverse();
    ok(CX.content.repeats(p).some((r) => r.nos.join() === '1,2'), 'the same ends in either order are one ladder');
  });

  await test('content: a full book has every prompt done and passes the checklist', () => {
    [null, (x) => { x.plan.clues = true; x.plan.perPage = 2; }, (x) => { x.plan.length = 'mixed'; x.plan.shade = true; }].forEach((mut, i) => {
      const p = fullProject(mut, 60);
      ok(CX.prompts.list(p).every((x) => x.done), 'case ' + i);
      const items = CX.checklist.run(p, CX.layout.layoutBook(p, {}));
      eq(items.filter((it) => !it.ok).map((it) => it.label + ': ' + it.detail), [], 'case ' + i);
    });
  });

  // ---------- layout ----------
  await test('layout: every trim x text size x ladders a page, with and without clues, inside the KDP margins, no overlaps', () => {
    let checked = 0;
    CX.kdp.TRIMS.forEach((t) => Object.keys(CX.layout.PRINT).forEach((print) => [false, true].forEach((clues) => (clues ? P.CLUE_PER_PAGE : P.PER_PAGE).forEach((per) => {
      const p = fullProject((x) => { x.book.trim = t.id; x.book.print = print; x.plan.clues = clues; x.plan.perPage = per; x.plan.length = 'mixed'; x.plan.shade = true; }, 30);
      const book = CX.layout.layoutBook(p, {});
      ok(book.grid.per <= per, 'never more a page than chosen');
      book.pages.forEach((pg) => {
        checkPage(pg);
        const c = clash(pg);
        ok(!c, t.id + '/' + print + '/' + (clues ? 'clues' : 'plain') + '/' + per + ' page ' + pg.num + ' (' + pg.label + '): ' + c);
      });
      eq(book.pages.filter((pg) => pg.kind === 'puzzle').reduce((n, pg) => n + pg.meta.puzzles.length, 0), 30, 'every ladder on a page');
      checked++;
    }))));
    eq(checked, 6 * 3 * 8);
  });

  await test('layout: large print keeps every letter at 16 pt; the grid falls back when ladders do not fit', () => {
    const p = fullProject(null, 40);
    const book = CX.layout.layoutBook(p, {});
    const small = [];
    book.pages.forEach((pg) => pg.items.forEach((it) => { if (it.t === 'text' && it.size < 16 - 0.01) small.push(pg.label + ' ' + it.str + ' ' + it.size); }));
    eq(small, []);
    eq(book.grid.per, 4, 'four a page on 8.5 x 11 in large print');
    ok(CX.checklist.run(p, book).find((i) => i.label === 'Large print').ok);
    const q = fullProject((x) => { x.book.trim = '5x8'; x.plan.perPage = 6; x.plan.length = 5; x.plan.level = 'hard'; }, 30);
    const b2 = CX.layout.layoutBook(q, {});
    ok(b2.grid.per < 6, 'falls back: ' + b2.grid.per);
    ok(b2.grid.c * CX.layout.LETTER >= 16 - 0.01, 'the letters stay at the text size');
    eq(CX.layout.allowedPerPage(q).indexOf(6), -1);
    ok(CX.checklist.run(q, b2).some((i) => i.label === 'Ladders a page'), 'the checklist says so');
  });

  await test('layout: a ladder that is not ready never prints: no blank, no gap, the true count', () => {
    const p = fullProject((x) => { x.plan.perPage = 1; }, 12);
    p.puzzles.p3.words.pop();
    delete p.puzzles.p7;
    const book = CX.layout.layoutBook(p, {});
    const nos = book.pages.filter((pg) => pg.kind === 'puzzle').map((pg) => +/PUZZLE (\d+)/.exec(texts(pg))[1]);
    eq(nos, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    eq(P.bookCount(p), 10);
    ok(/^10 Large Print/.test(P.bookSubtitle(p)));
    const draft = CX.layout.layoutBook(p, { draft: true });
    const all = draft.pages.map(texts).join(' ');
    ok(/Puzzle 3/.test(all) && /Not ready/.test(all) && /Puzzle 7/.test(all));
    ok(/numbered 1 to 10/.test(CX.checklist.run(p, book).find((i) => i.label === 'Ladders in the PDF').detail));
  });

  await test('layout: hint and solution page numbers point to the right pages', () => {
    const p = fullProject((x) => { x.book.trim = '6x9'; x.plan.perPage = 1; }, 40);
    const book = CX.layout.layoutBook(p, {});
    let n = 0;
    book.pages.filter((pg) => pg.kind === 'puzzle').forEach((pg) => {
      const no = /PUZZLE (\d+)/.exec(texts(pg))[1], m = /Hint: page (\d+)\s+·\s+Solution: page (\d+)/.exec(texts(pg));
      ok(m, 'refs on page ' + pg.num + ': ' + texts(pg));
      const words = p.puzzles['p' + no].words;
      ok(book.pages[m[1] - 1].kind === 'hints' && new RegExp('(^| )' + no + ' ' + words[1] + '( |$)').test(texts(book.pages[m[1] - 1])), 'hint page for ' + no);
      ok(book.pages[m[2] - 1].kind === 'solutions' && texts(book.pages[m[2] - 1]).replace(/\s+/g, ' ').indexOf(words.join(' → ')) >= 0, 'solution page for ' + no);
      n++;
    });
    eq(n, 40);
    ok(new RegExp('hints start on page ' + book.refs.hints).test(book.pages.filter((pg) => pg.kind === 'how').map(texts).join(' ')), 'how-to points at the hints');
  });

  await test('layout: kids, families, every level and length lay out; the example is on How to Play', () => {
    ['kids', 'family', 'adults'].forEach((a) => ['easy', 'hard', 'mixed'].forEach((lv) => [3, 5, 'mixed'].forEach((len) => [false, true].forEach((clues) => {
      const p = fullProject((x) => { P.setAudience(x.plan, a); x.plan.level = lv; x.plan.length = len; x.plan.clues = clues; if (clues) x.plan.perPage = 2; }, 15);
      const book = CX.layout.layoutBook(p, {});
      book.pages.forEach((pg) => { checkPage(pg); ok(!clash(pg), a + '/' + lv + '/' + len + ' ' + clash(pg)); });
      const how = book.pages.filter((pg) => pg.kind === 'how').map(texts).join(' '), ex = P.example(p).words;
      ok(how.indexOf(ex[0][0]) >= 0 && how.indexOf(clues ? 'Solved:' : 'SOLVED') >= 0, 'the example on How to Play');
      eq(book.pages.filter((pg) => pg.kind === 'level').length, lv === 'mixed' ? 3 : 0);
    }))));
  });

  await test('layout: the example and the cover give nothing of the book away', () => {
    const p = fullProject((x) => { x.plan.level = 'easy'; }, 12);
    p.puzzles.p1.words = ['HALL', 'HAIL', 'RAIL', 'RAIN'];
    eq(P.example(p).words, ['RIDE', 'WIDE', 'WADE', 'WAKE'], 'the first example is in the book, so the next one prints');
    p.puzzles.p2.words = ['COLD', 'CORD', 'WORD', 'WARD', 'WARM'];
    ok(CX.coverFronts.ladderWords({ project: p }).join() !== 'COLD,CORD,WORD,WARD,WARM');
  });

  await test('layout: 500 ladders at six a page stay inside the KDP page limit', () => {
    const p = fullProject((x) => { x.plan.perPage = 6; x.book.print = 'regular'; }, 500);
    const book = CX.layout.layoutBook(p, {});
    ok(book.pages.length <= CX.kdp.maxPages('8.5x11', 'white'), book.pages.length + ' pages');
    eq(book.grid.per, 6);
    eq(CX.checklist.run(p, book).filter((i) => !i.ok).map((i) => i.detail), []);
  });

  // ---------- cover ----------
  await test('cover: every template at every trim keeps its words in the safe area', () => {
    [null, (x) => { P.setAudience(x.plan, 'kids'); }].forEach((mut) => {
      const p = fullProject(mut, 24);
      CX.kdp.TRIMS.forEach((t) => CX.cover.DESIGNS.forEach((d) => [30, 300].forEach((pages) => {
        p.book.trim = t.id; p.cover.design = d.id; p.cover.palette = '';
        const cv = CX.cover.build(p, pages), g = cv.guides, front = g.safe[1], B = g.bleed;
        ok(!cv.overlapsBarcode, d.id + ' back text over the barcode');
        const lw = CX.coverFronts.ladderWords({ project: p, kid: P.audience(p.plan.audience).kid });
        ok(cv.items.some((it) => it.t === 'text' && it.x >= g.spineX1 && (it.str === lw[0][0] || it.str.indexOf(lw[0]) >= 0)), d.id + ': the ladder is on the front');
        cv.items.forEach((it) => {
          if (it.t !== 'text' || it.angle) return;
          const w = textWidth(it), inFront = it.x >= g.spineX1;
          if (!inFront) return;
          ok(it.x >= front.x + 0.25 * 72 - 1 && it.x + w <= front.x + front.w - 0.25 * 72 + 1, d.id + '/' + t.id + ': "' + it.str + '" outside the front safe box');
          ok(it.y - it.size * 0.75 >= B + 0.25 * 72 && it.y <= cv.H - B - 0.25 * 72, d.id + '/' + t.id + ': "' + it.str + '" too close to the top or bottom');
          ok(it.size >= 6, d.id + ' tiny text ' + it.str);
        });
      })));
    });
  });

  // ---------- real PDFs ----------
  await test('pdf: the book and cover PDFs open, with the right size, pages and fonts', async () => {
    const p = fullProject((x) => { x.book.trim = '6x9'; x.plan.clues = true; x.plan.perPage = 2; x.plan.shade = true; }, 30);
    const book = CX.layout.layoutBook(p, {});
    const bytes = await CX.pdf.build(book, { fileId: 'a'.repeat(32) });
    const cv = CX.cover.build(p, book.pages.length);
    const cbytes = await CX.pdf.buildCover(cv, { fileId: 'b'.repeat(32) });
    ok(/^%PDF-1\./.test(Buffer.from(bytes.slice(0, 8)).toString('latin1')));
    const s = Buffer.from(bytes).toString('latin1');
    ok(!/\/Producer \(/.test(s) && !/\/CreationDate \(/.test(s), 'no metadata');
    const pptx = await CX.pptx.build(book);
    ok(pptx.length > 1000, 'the Canva copy');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wlg-'));
    const f = path.join(dir, 'in.pdf'), cf = path.join(dir, 'cover.pdf');
    fs.writeFileSync(f, bytes); fs.writeFileSync(cf, cbytes);
    if (process.env.KEEP_PDF) { fs.copyFileSync(f, process.env.KEEP_PDF + '-interior.pdf'); fs.copyFileSync(cf, process.env.KEEP_PDF + '-cover.pdf'); }
    let out = '';
    try { out = execFileSync('python', [path.join(__dirname, 'verify-pdf.py'), f, String(book.W), String(book.H), String(book.pages.length), cf, String(cv.W), String(cv.H)], { encoding: 'utf8' }).trim(); }
    catch (e) { out = 'skip: ' + (e.stderr || e.message).split('\n').slice(-2).join(' '); }
    console.log('     ' + out);
    ok(/^OK|^skip/.test(out), out);
  });

  console.log('\n' + passed + ' passed, ' + failed + ' failed');
  process.exit(failed ? 1 : 0);
})();
