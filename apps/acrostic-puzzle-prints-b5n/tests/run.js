/*
 * node tests/run.js [part]
 * Without a name the parts run side by side, each in its own process.
 * engine:   the squares of a quote, the key, puzzles made and proved, damaged puzzles caught, hints
 * reader:   AI replies in every shape: quotes and clues
 * content:  quotes from the library and from replies, clues and their checks, the prompts
 * layout-8.5x11-regular ... layout-6x9-large: whole books against the KDP margins and minimums, every puzzle on its page
 * book:     project files, the checklist, real PDFs (checked with PyMuPDF when it is there)
 * cover:    every cover template and color
 */
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn, spawnSync } = require('child_process');
const LAYOUTS = ['8.5x11-regular', '8.5x11-large', '8x10-regular', '6x9-regular'];
const PARTS = ['engine', 'reader', 'content', ...LAYOUTS.map((l) => 'layout-' + l), 'book', 'cover'];
const SLOW = /^layout|^book|^cover/;
const part = process.argv[2];

if (!part) {
  const t0 = Date.now(), todo = PARTS.filter((p) => SLOW.test(p)).concat(PARTS.filter((p) => !SLOW.test(p))), codes = [];
  const next = () => new Promise((done) => {
    const name = todo.shift();
    if (!name) { done(); return; }
    const t1 = Date.now(), c = spawn(process.execPath, [__filename, name]);
    let out = '';
    c.stdout.on('data', (d) => { out += d; });
    c.stderr.on('data', (d) => { out += d; });
    c.on('close', (code) => { console.log('== ' + name + ' (' + ((Date.now() - t1) / 1000).toFixed(1) + ' s)\n' + out.trim() + '\n'); codes.push(code); next().then(done); });
  });
  Promise.all(Array.from({ length: Math.max(1, Math.min(6, os.cpus().length - 2)) }, next)).then(() => {
    const good = codes.length === PARTS.length && codes.every((c) => c === 0);
    console.log(good ? 'ALL ' + PARTS.length + ' PARTS PASSED in ' + Math.round((Date.now() - t0) / 1000) + ' s' : 'SOME PARTS FAILED');
    process.exit(good ? 0 : 1);
  });
} else {
const CX = require('./node-env.js').loadAll();
const P = CX.plan, X = CX.acrostic, C = CX.content, R = CX.reader;

let failed = 0, passed = 0;
function test(name, fn) {
  return Promise.resolve().then(fn).then(() => { passed++; console.log('ok   ' + name); }, (e) => { failed++; console.log('FAIL ' + name + '\n     ' + (e && e.stack || e)); });
}
function eq(a, b, msg) { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error((msg || 'not equal') + ': ' + JSON.stringify(a) + ' !== ' + JSON.stringify(b)); }
function ok(v, msg) { if (!v) throw new Error(msg || 'expected true'); }

// A book of 12 puzzles from the library, with stand-in clues.
function project(mut) {
  const p = P.newProject();
  p.seed = 'test'; p.book.author = 'Quiet Page Press'; p.plan.count = 12;
  if (mut) mut(p);
  C.fillFromLibrary(p);
  // a library quote that makes no puzzle at its level here gives way to another one
  const bad = {};
  P.todo(p).forEach((x) => {
    for (let k = 0; k < 6 && !P.makeOne(p, x); k++) {
      bad[X.letters(P.quoteOf(p, x).text)] = 1;
      const r = P.room(p), lvl = P.levelOf(p, x);
      const q = C.libraryPool(p).find((c) => !bad[X.letters(c.text)] && !X.chooseKey(c.text, c.by, c.work, lvl, r).fail);
      if (!q) throw new Error('puzzle ' + x.no + ' not made');
      C.setQuote(p, x, Object.assign({ src: 'library' }, q));
    }
    if (P.status(p, x).state !== 'clues') throw new Error('puzzle ' + x.no + ' not made');
  });
  C.wordsToClue(p).forEach((w) => { p.clues[w.word] = 'A stand-in clue, ' + w.word.length + ' letters'; });
  return p;
}

const F = CX.metrics.load();
function textWidth(it) { return F[it.font].width(it.str, it.size, it.ls || 0); }
function checkPage(pg) {
  const tol = 0.6;
  pg.items.forEach((it) => {
    if (it.t === 'text') {
      ok(it.size >= CX.kdp.MIN_FONT_PT - 0.01, 'text under 7 pt on page ' + pg.num + ': ' + it.str + ' ' + it.size);
      const w = textWidth(it);
      ok(it.x >= pg.x0 - tol && it.x + w <= pg.x1 + tol, 'text outside the margins on page ' + pg.num + ' (' + pg.label + '): "' + it.str + '"');
      ok(it.y - it.size * 0.8 >= pg.y0 - tol && it.y <= pg.y1 + tol, 'text outside top/bottom on page ' + pg.num + ' (' + pg.label + '): ' + it.str);
    } else if (it.t === 'line') {
      ok(it.w >= CX.kdp.MIN_LINE_PT, 'thin line on page ' + pg.num);
      ok(Math.min(it.x1, it.x2) >= pg.x0 - tol && Math.max(it.x1, it.x2) <= pg.x1 + tol && Math.min(it.y1, it.y2) >= pg.y0 - tol && Math.max(it.y1, it.y2) <= pg.y1 + tol, 'line outside the margins on page ' + pg.num + ' (' + pg.label + ')');
    } else if (it.t === 'rect') {
      if (it.mode === 'stroke') ok(it.lw >= CX.kdp.MIN_LINE_PT, 'thin box on page ' + pg.num);
      ok(it.x >= pg.x0 - tol && it.x + it.w <= pg.x1 + tol && it.y >= pg.y0 - tol && it.y + it.h <= pg.y1 + tol, 'box outside the margins on page ' + pg.num + ' (' + pg.label + ')');
    } else if (it.t === 'poly') {
      const xs = it.pts.filter((v, i) => i % 2 === 0), ys = it.pts.filter((v, i) => i % 2 === 1);
      ok(Math.min(...xs) >= pg.x0 - 1 && Math.max(...xs) <= pg.x1 + 1 && Math.min(...ys) >= pg.y0 - 1 && Math.max(...ys) <= pg.y1 + 1, 'drawing outside the margins on page ' + pg.num);
    }
    // white only for the punctuation on black squares
    if (it.ink != null) ok(it.ink >= CX.kdp.MIN_GRAY || (it.ink === 0 && it.t === 'text' && /^[,.;:!?\u2013\u2026]$/.test(it.str)), 'ink lighter than 10% gray on page ' + pg.num + ': ' + JSON.stringify(it).slice(0, 80));
  });
}

(async () => {
  if (part === 'engine') {
    await test('an ellipsis stays an ellipsis in the grid', () => {
      eq(X.cells('Come round... as a good time.').filter((c) => c.t === 'B').map((c) => c.p), ['', '\u2026', '', '', '', '.']);
    });
    await test('the squares: a black square between words, punctuation in it, apostrophes left out', () => {
      const s = X.cells("Fear, but don't stop - go on!").map((c) => c.t === 'L' ? c.ch : '[' + c.p + ']').join('');
      eq(s, 'FEAR[,]BUT[]DONT[]STOP[]GO[]ON[!]');
      eq(X.cells('Abc def').filter((c) => c.t === 'L').map((c) => c.no), [1, 2, 3, 4, 5, 6]);
    });
    await test('the key: the name first, letters missing named, digits refused', () => {
      const k = X.chooseKey('Wrinkles should merely indicate where smiles have been.', 'Mark Twain', 'Following the Equator', 'easy', { letters: 180, clues: 20 });
      eq(k.kind, 'name'); eq(k.key, 'MARKTWAIN');
      const m = X.chooseKey('Slow but steady wins the race.', 'Aesop', '', 'easy', {});
      eq(m.fail, 'letters'); ok(/P/.test(m.why), m.why);
      eq(X.chooseKey('I have 7 cats and seven dogs here.', 'Jane Doe', '', 'easy', {}).fail, 'digits');
      eq(X.chooseKey('A quote long enough to work with, written by someone with a name.', 'Somebody Else', '', 'easy', { letters: 20, clues: 20 }).fail, 'room');
      // the level: a hard puzzle needs a long quote, an easy one a short one
      const lv = X.chooseKey('Wrinkles should merely indicate where smiles have been.', 'Mark Twain', '', 'hard', { letters: 180, clues: 20 });
      eq(lv.fail, 'level'); ok(/short for a hard puzzle/.test(lv.why), lv.why);
      eq(X.chooseKey('A tart temper never mellows with age, and a sharp tongue is the only edged tool that grows keener with constant use.', 'Washington Irving', '', 'easy', { letters: 180, clues: 20 }).fail, 'level');
    });
    await test('Bible references: the book, then the book and chapter in words', () => {
      const c = X.keyChoices('1 Corinthians 13:4', 'King James Bible').map((k) => k.text);
      eq(c, ['First Corinthians', 'First Corinthians Thirteen']);
      eq(X.keyChoices('Psalm 119:105', '').map((k) => k.text)[1], 'Psalm One Hundred Nineteen');
    });
    await test('puzzles: made at every level, proved, first letters spell the key', () => {
      const short = ['I had three chairs in my house; one for solitude, two for friendship, three for society.', 'Henry David Thoreau', 'Walden'];
      const long = ['A tart temper never mellows with age, and a sharp tongue is the only edged tool that grows keener with constant use.', 'Washington Irving', 'Rip Van Winkle'];
      X.LEVELS.forEach((l) => {
        const q = l.id === 'hard' ? long : short;
        const pz = X.puzzle({ text: q[0], by: q[1], work: q[2], level: l.id, seed: 'e' + l.id, room: { letters: 180, clues: 20 } });
        ok(!pz.fail, l.id + ': ' + pz.why);
        eq(X.check(pz), [], l.id + ' check');
        eq(pz.words.map((w) => w[0]).join(''), pz.key);
        eq(pz.words.join('').split('').sort().join(''), X.letters(q[0]).split('').sort().join(''), 'same letters');
        const words = q[0].toUpperCase().replace(/'/g, '').split(/[^A-Z]+/);
        ok(pz.words.every((w) => words.indexOf(w) < 0), 'an answer is a word of the quote');
      });
    });
    await test('damaged puzzles are caught', () => {
      const pz = X.puzzle({ text: 'Heaven is under our feet as well as over our heads.', by: 'Henry David Thoreau', work: 'Walden', level: 'easy', seed: 'd', room: { letters: 180, clues: 20 } });
      eq(X.check(pz), []);
      const a = JSON.parse(JSON.stringify(pz)); a.map[0][0] = a.map[1][0]; ok(X.check(a).length, 'a square used twice');
      const b = JSON.parse(JSON.stringify(pz)); b.words[0] = 'Q' + b.words[0].slice(1); ok(X.check(b).length, 'a wrong letter');
      const c = JSON.parse(JSON.stringify(pz)); c.words.pop(); c.map.pop(); ok(X.check(c).length, 'an answer missing');
    });
    await test('the same seed makes the same puzzle; another seed another', () => {
      const j = { text: 'I had three chairs in my house; one for solitude, two for friendship, three for society.', by: 'Henry David Thoreau', work: 'Walden', level: 'easy', seed: 's1', room: { letters: 180, clues: 20 } };
      const a = X.puzzle(j), b = X.puzzle(j), c = X.puzzle(Object.assign({}, j, { seed: 's2' }));
      eq(a.words, b.words); eq(a.map, b.map);
      ok(JSON.stringify(a.words) !== JSON.stringify(c.words) || JSON.stringify(a.map) !== JSON.stringify(c.map), 'another seed, the same puzzle');
    });
    await test('hints: two letters of every answer, never the first', () => {
      const pz = X.puzzle({ text: 'Heaven is under our feet as well as over our heads.', by: 'Henry David Thoreau', work: 'Walden', level: 'easy', seed: 'h', room: { letters: 180, clues: 20 } });
      X.hints(pz, 'x').forEach((h, i) => { ok(h.length === 2 && h[0] > 0 && h[1] > h[0] && h[1] < pz.words[i].length, JSON.stringify(h)); });
    });
    await test('the worked example of the book is a real, proved puzzle', () => {
      const ex = CX.layout.example();
      eq(X.check(ex), []);
      eq(ex.words.map((w) => w[0]).join(''), ex.key);
      eq(ex.clues.length, ex.words.length);
    });
  }

  if (part === 'reader') {
    await test('quotes: the asked format, with the CHECK line ignored', () => {
      const r = R.readQuotes('Here you go!\n```\nPUZZLE 3\nQUOTE: Wrinkles should merely indicate where smiles have been.\nAUTHOR: Mark Twain\nWORK: Following the Equator\nCHECK: M (merely), A (have)\n\nPUZZLE 4\nQUOTE: "Good fences make good neighbors."\nAUTHOR: Robert Frost\nWORK:\nCHECK: R (fences)\n```');
      eq(r.quotes.map((q) => [q.no, q.text, q.by, q.work]), [[3, 'Wrinkles should merely indicate where smiles have been.', 'Mark Twain', 'Following the Equator'], [4, 'Good fences make good neighbors.', 'Robert Frost', '']]);
    });
    await test('quotes: bold labels, a numbered list, "quote" — author, work', () => {
      const r = R.readQuotes('**Puzzle 1**\n**Quote:** Love your life, poor as it is.\n**Author:** Henry David Thoreau\n\n2. "Insist on yourself; never imitate." — Ralph Waldo Emerson, Self-Reliance');
      eq(r.quotes.length, 2);
      eq([r.quotes[1].no, r.quotes[1].by, r.quotes[1].work], [2, 'Ralph Waldo Emerson', 'Self-Reliance']);
    });
    await test('clues: WORD: clue, numbered, dashes, letter counts, bold', () => {
      const c = R.readClues('```\nTOWER: A tall, narrow building\n2. HEARS - Catches a sound\n**AUDIO**: The sound part of a TV show\nUNLESS (6): Except if\nWORD: clue\n```');
      eq(c.map((x) => x.word), ['TOWER', 'HEARS', 'AUDIO', 'UNLESS']);
      eq(c[1].clue, 'Catches a sound');
    });
    await test('which kind of reply', () => {
      eq(R.kind('PUZZLE 1\nQUOTE: Some words here.\nAUTHOR: Someone'), 'quotes');
      eq(R.kind('TOWER: A tall building\nHEARS: Catches a sound'), 'clues');
      eq(R.kind('hello there'), 'unknown');
    });
  }

  if (part === 'content') {
    await test('clue checks: the answer given away, too long, fine', () => {
      ok(C.clueProblem('HEARS', 'Heard a sound', 40), 'family word');
      ok(C.clueProblem('TOWER', 'The tower of London', 40), 'the word itself');
      ok(C.clueProblem('TOWER', 'x'.repeat(80), 40), 'too long');
      eq(C.clueProblem('TOWER', 'A tall, narrow building', 40), '');
      eq(C.clueProblem('EVEN', 'Flat and smooth; level', 40), '');
      ok(C.clueProblem('ABLE', 'Capable', 40), 'the answer hidden in a clue word');
      ok(C.clueProblem('UPTURNED', 'Turned upside down', 40), 'a long part of the answer');
      eq(C.clueProblem('ABLE', 'Competent', 40), '');
      eq(C.cleanClue('Eating heartily, with "down"'), 'Eating heartily, with "down"', 'a clue keeps its own quotation marks');
      eq(C.cleanClue('"Hide and ___"'), 'Hide and ___');
      eq(C.cleanClue('Inches and pounds, e.g.'), 'Inches and pounds, e.g.', 'the dot of e.g.');
      eq(C.cleanClue('"Do ___ others..."'), 'Do ___ others...', 'an ellipsis');
      eq(C.cleanClue('A firm no.'), 'A firm no', 'a full stop goes');
      eq(R.readClues('NOTE: Single musical tone\nNote: these clues are short.\nWord: clue').map((c) => c.word), ['NOTE'], 'an answer that is a label word');
    });
    await test('quotation marks: dialogue keeps its own, wrapping marks go, unpaired ones go', () => {
      const r = R.readQuotes('PUZZLE 1\nQUOTE: "Will you walk into my parlour?" said the Spider to the Fly.\nAUTHOR: Mary Howitt\nWORK: If—').quotes[0];
      eq(r.text, '"Will you walk into my parlour?" said the Spider to the Fly.');
      eq(C.unquote('"Hope is the thing with feathers."'), 'Hope is the thing with feathers.');
      eq(C.unquote('\u201cWell done is better than well said.\u201d'), 'Well done is better than well said.');
      eq(C.unquote('Odd "one here.'), 'Odd one here.');
      eq(C.cleanQuote({ text: r.text, by: r.by, work: r.work }).work, 'If', 'a dash after the title goes');
    });
    await test('the library: every quote has a theme, no quote twice, a whole small book fills', () => {
      const seen = {};
      CX.library.QUOTES.forEach((q, i) => {
        ok(q.length === 4 && q[0] && q[1], JSON.stringify(q)); ok(!seen[X.letters(q[0])], 'twice: ' + q[0]); seen[X.letters(q[0])] = 1;
      });
      // a longer cut of a library quote already in the book is the same quote: the library leaves it
      const t = P.newProject(), lib = CX.library.QUOTES.find((q) => /^However mean your life/.test(q[0]));
      C.setQuote(t, P.puzzles(t)[0], { text: lib[0] + ' It is not so bad as you are.', by: lib[1], work: lib[2] });
      ok(!C.libraryPool(t).some((q) => /^However mean/.test(q.text)), 'a longer cut of the same quote');
      C.setQuote(t, P.puzzles(t)[1], { text: lib[0], by: lib[1], work: lib[2] });
      eq(C.repeats(t).length, 1, 'the two cuts are named as one quote twice');
      // the library holds a short and a long cut of a few quotes (for different levels): never both in a book
      const f = P.newProject(); f.plan.theme = 'faith'; f.plan.count = 50; C.fillFromLibrary(f);
      eq(C.repeats(f), [], 'two cuts of one quote in a book');
      const p = P.newProject(); p.plan.count = 30;
      const r = C.fillFromLibrary(p);
      eq(r.filled.length, 30);
      eq(C.repeats(p), []);
      P.puzzles(p).forEach((x) => ok(P.status(p, x).state === 'todo', 'puzzle ' + x.no + ' ' + P.status(p, x).state));
    });
    await test('quotes from a reply: by number, misfits named, finished puzzles kept unless replaced', () => {
      const p = project(), x2 = P.puzzles(p)[1];
      const fresh = C.libraryPool(p).find((c) => !X.chooseKey(c.text, c.by, c.work, P.levelOf(p, x2), P.room(p)).fail);
      const parsed = R.readQuotes('PUZZLE 2\nQUOTE: ' + fresh.text + '\nAUTHOR: ' + fresh.by + '\nWORK: ' + fresh.work + '\n\nPUZZLE 13\nQUOTE: Something else entirely here.\nAUTHOR: Nobody').quotes;
      const before = P.quoteOf(p, P.puzzles(p)[1]).text;
      const r = C.addQuotes(p, parsed, [], []);
      eq(r.kept.length, 1); eq(r.unplaced, 1);
      eq(P.quoteOf(p, P.puzzles(p)[1]).text, before);
      const r2 = C.addQuotes(p, parsed, [], ['p2']);
      eq(r2.filled.map((x) => x.no), [2]);
      eq(P.status(p, P.puzzles(p)[1]).state, 'todo');
      C.setQuote(p, P.puzzles(p)[2], { text: 'Slow but steady wins the race.', by: 'Aesop', work: '' });
      eq(P.status(p, P.puzzles(p)[2]).state, 'misfit');
    });
    await test('clues from a reply: only the book\'s words, bad ones refused, a word keeps its clue', () => {
      const p = project(), w = C.allWords(p).map((x) => x.word);
      p.clues = {};
      const r = C.addClues(p, [{ word: w[0], clue: 'A fine clue' }, { word: w[1], clue: w[1] + ' itself' }, { word: 'ZZZZ', clue: 'nothing' }]);
      eq(r.added, [w[0]]); eq(r.bad.length, 1); eq(r.unknown, ['ZZZZ']);
      ok(C.wordsToClue(p).length === w.length - 1);
    });
    await test('the prompts: the levels and lengths, the key rule, only what is missing', () => {
      const p = P.newProject(); p.plan.count = 30;
      const q = CX.prompts.quotesPrompt(p, CX.prompts.quoteList(p)[0]);
      ok(/PUZZLE 1 \(easy\)/.test(q) && /CHECK:/.test(q) && /every letter of the AUTHOR/i.test(q), q.slice(0, 200));
      ok(/EASY: \d+ to \d+ letters/.test(q), 'lengths');
      p.plan.theme = 'faith';
      ok(/King James/.test(CX.prompts.quotesPrompt(p, CX.prompts.quoteList(p)[0])), 'the Bible prompt');
      const b = project();
      b.clues = {};
      const batch = CX.prompts.clueList(b)[0], c = CX.prompts.cluesPrompt(b, batch);
      eq(CX.prompts.clueList(b).reduce((n, x) => n + x.words.length, 0), C.allWords(b).length, 'the batches hold every word');
      ok(batch.words.every((w) => c.indexOf('\n' + w.word) >= 0), 'every word asked');
      ok(new RegExp('At most ' + P.room(b).clueChars + ' characters').test(c), 'the length');
      // each level says how long a name fits it, from the page's room
      ok(/HARD: \d+ to \d+ letters .*by an author whose name has \d+ to \d+ letters/.test(q), 'the name length of a level');
      const k = CX.prompts.keyRange(p, 'hard');
      ok(k && k.lo > 5 && k.hi <= P.room(p).clues, JSON.stringify(k));
      ok(/THE LENGTH AND THE NAME/.test(q), 'the length rule');
      // a quote the app could not make, after a few rounds, is asked for again
      const s = P.newProject(); s.plan.count = 30; C.fillFromLibrary(s);
      const x = P.puzzles(s)[2];
      for (let i = 0; i < 3; i++) P.failed(s, x);
      ok(CX.prompts.stuck(s, x), 'stuck');
      const again = CX.prompts.quotesPrompt(s, CX.prompts.quoteList(s)[0]);
      ok(/PUZZLE 3: .*could not make answers/.test(again), again.slice(0, 600));
    });
    await test('a translated quote: the translator read, kept, printed; the checklist asks for one', () => {
      const r = R.readQuotes('PUZZLE 1\nQUOTE: Then beauty of style and harmony and grace and good rhythm depend on simplicity.\nAUTHOR: Plato\nWORK: The Republic\nTRANSLATOR: Benjamin Jowett').quotes[0];
      eq(r.tr, 'Benjamin Jowett');
      const p = project(), x = P.puzzles(p)[0];
      C.addQuotes(p, [Object.assign({}, r, { no: 1 })], [], [x.id]);
      eq(P.normalize(JSON.parse(JSON.stringify(p))).quotes[x.id].tr, 'Benjamin Jowett', 'saved');
      ok(P.makeOne(p, x) || P.makeOne(p, x), 'made');
      C.wordsToClue(p).forEach((w) => { p.clues[w.word] = 'A clue'; });
      let book = CX.layout.layoutBook(p, {});
      ok(book.pages.some((g) => g.kind === 'solutions' && /translated by Benjamin Jowett/.test(g.items.filter((i) => i.t === 'text').map((i) => i.str).join(' '))), 'printed with the solution');
      ok(CX.checklist.run(p, book).some((i) => i.label === 'Copyright' && i.ok), 'named: fine');
      C.setQuote(p, x, Object.assign({}, P.quoteOf(p, x), { tr: '' }));
      ok(CX.checklist.run(p, CX.layout.layoutBook(p, {})).some((i) => i.label === 'Copyright' && !i.ok), 'Plato with no translator');
    });
    await test('variety: puzzles that share answers get other words, one by one in book order', () => {
      const p = project(), n = () => { const c = {}; P.puzzles(p).forEach((x) => p.puzzles[x.id].words.forEach((w) => { c[w] = (c[w] || 0) + 1; })); return Object.values(c).reduce((a, b) => a + b, 0) - Object.keys(c).length; };
      // make two puzzles share words: the same quote text twice would be a repeat, so copy answers' effect by remaking with no avoid
      const before = n(), q = JSON.parse(JSON.stringify(p));
      P.makeVariety(p, P.puzzles(p));
      ok(n() <= before, 'more repeats after: ' + before + ' -> ' + n());
      P.puzzles(p).forEach((x) => eq(X.check(p.puzzles[x.id]), [], 'puzzle ' + x.no + ' still proved'));
      // the same project makes the same book
      P.makeVariety(q, P.puzzles(q));
      eq(JSON.stringify(P.puzzles(q).map((x) => q.puzzles[x.id].words)), JSON.stringify(P.puzzles(p).map((x) => p.puzzles[x.id].words)));
      // avoid is obeyed
      const x = P.puzzles(p)[0], j = P.varietyJob(p, x), made = X.puzzle(j);
      if (!made.fail) ok(made.words.every((w) => j.avoid.indexOf(w) < 0), 'an avoided word used');
    });
    await test('make again: a puzzle not made tries other seeds the next time', () => {
      const p = P.newProject(), x = P.puzzles(p)[0];
      C.setQuote(p, x, { text: 'Slow but steady wins the race.', by: 'Aesop', work: '' });
      const a = P.job(p, x, 0, P.firstTry(p, x)).seed;
      P.failed(p, x);
      eq(P.firstTry(p, x), P.TRIES);
      ok(P.job(p, x, 0, P.firstTry(p, x)).seed !== a, 'the same seed again');
      eq(P.normalize(JSON.parse(JSON.stringify(p))).fails[x.id], 1, 'saved with the project');
      C.setQuote(p, x, { text: 'Little by little does the trick.', by: 'Aesop', work: '' });
      eq(P.firstTry(p, x), 0, 'a new quote starts over');
    });
  }

  if (/^layout-/.test(part)) {
    const [trim, print] = part.slice(7).split('-');
    await test(trim + ' ' + print + ': the book in the margins, at the KDP minimums, every puzzle on its page', () => {
      // a small page holds shorter hard quotes than the library has: easy and medium ones there
      const p = project((q) => { q.book.trim = trim; q.book.print = print; if (trim === '6x9') q.plan.mix = { easy: 50, medium: 50, hard: 0 }; });
      const book = CX.layout.layoutBook(p, {});
      ok(P.printed(p).length === 12, 'printed ' + P.printed(p).length);
      book.pages.forEach(checkPage);
      const puz = book.pages.filter((pg) => pg.kind === 'puzzle');
      eq(puz.length, 12);
      // large print: the grid on a left page, the clues facing it
      if (print === 'large') puz.forEach((pg) => { ok(pg.num % 2 === 0, pg.label + ' on a right page'); ok(book.pages[pg.num].kind === 'clues', pg.label + ' without its clue page'); });
      puz.forEach((pg) => ok(!pg.meta.over, pg.label + ' does not fit'));
      // the last page of the hints and of the solutions shares its blocks between the columns
      ['hints', 'solutions'].forEach((k) => {
        const pages = book.pages.filter((g) => g.kind === k), last = pages[pages.length - 1];
        const xs = last.items.filter((i) => i.t === 'text' && /^Puzzle \d+$/.test(i.str)).map((i) => i.x);
        if (xs.length > 1 && last.w >= (print === 'large' ? 1e9 : 400)) ok(new Set(xs.map((v) => Math.round(v))).size > 1, k + ': the last page uses one column');
      });
      const kinds = book.pages.map((pg) => pg.kind);
      ['title', 'copyright', 'how', 'hints', 'solutions', 'closing'].forEach((k) => ok(kinds.indexOf(k) >= 0, 'no ' + k + ' page'));
      // every puzzle points to its solution page, which shows it
      puz.forEach((pg) => {
        const id = pg.meta.puzzle, sol = book.refs.sol[id];
        ok(sol && book.pages[sol - 1].kind === 'solutions', 'solution page of ' + id);
      });
      if (print === 'large') ok(!book.pages.some((pg) => (pg.kind === 'puzzle' || pg.kind === 'clues') && pg.meta.small), 'large print kept');
      const draft = CX.layout.layoutBook(p, { draft: true });
      draft.pages.forEach(checkPage);
    });
  }

  if (part === 'book') {
    await test('project file: saved and opened, damaged puzzles dropped', () => {
      const p = project(), back = P.normalize(JSON.parse(JSON.stringify(p)));
      eq(P.printed(back).length, 12);
      const bad = JSON.parse(JSON.stringify(p));
      bad.puzzles.p1.words[0] = 'XYZ';
      const n = P.normalize(bad);
      ok(!n.puzzles.p1, 'the damaged puzzle stayed');
      eq(P.status(n, P.puzzles(n)[0]).state, 'todo');
      eq(P.normalize(null).plan.count, 100);
    });
    await test('checklist: what is missing, then all green', () => {
      const p = project(), book = CX.layout.layoutBook(p, {});
      const items = CX.checklist.run(p, book);
      ok(items.filter((i) => !i.ok).every((i) => i.label === 'Page count' || i.label === 'Pen name'), JSON.stringify(items.filter((i) => !i.ok)));
      const q = P.newProject(); q.plan.count = 12;
      const it2 = CX.checklist.run(q, CX.layout.layoutBook(q, {}));
      ok(it2.some((i) => i.label === 'Quotes' && !i.ok), 'quotes missing not said');
    });
    await test('printed quotes and clues: curly marks, a quote inside the quote in single marks', () => {
      const p = project(), x = P.puzzles(p)[0];
      C.setQuote(p, x, { text: '"Will you walk into my parlour?" said the Spider to the Fly.', by: 'Mary Howitt', work: 'The Spider and the Fly' });
      ok(P.makeOne(p, x) || P.makeOne(p, x) || P.makeOne(p, x), 'the Howitt puzzle');
      C.wordsToClue(p).forEach((w) => { p.clues[w.word] = 'With "quotes" and it\'s'; });
      const book = CX.layout.layoutBook(p, {}), texts = (kind) => [].concat(...book.pages.filter((g) => g.kind === kind).map((g) => g.items.filter((i) => i.t === 'text').map((i) => i.str)));
      ok(texts('solutions').some((t) => t.indexOf('\u201c\u2018Will') === 0), 'the nested quote');
      ['solutions', 'puzzle', 'clues'].forEach((k) => texts(k).forEach((t) => ok(!/["']/.test(t), k + ': a straight mark in ' + t)));
    });
    await test('the PDF: every page, fonts embedded, real text; the cover at the right size', async () => {
      const p = project(), book = CX.layout.layoutBook(p, {});
      const pdf = await CX.pdf.build(book, { fileId: '0123456789abcdef0123456789abcdef' });
      ok(pdf.length > 20000, 'small PDF');
      const cv = CX.cover.build(p, book.pages.length), cpdf = await CX.pdf.buildCover(cv, { fileId: 'fedcba9876543210fedcba9876543210' });
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'acrostic-')), a = path.join(dir, 'book.pdf'), b = path.join(dir, 'cover.pdf');
      fs.writeFileSync(a, pdf); fs.writeFileSync(b, cpdf);
      const r = spawnSync('python', [path.join(__dirname, 'verify-pdf.py'), a, '612', '792', String(book.pages.length), b, String(cv.W), String(cv.H)], { encoding: 'utf8' });
      if (r.error || /No module named/.test(r.stderr || '')) { console.log('     (PyMuPDF not found: the deep PDF check was skipped)'); return; }
      ok(/^OK/.test(r.stdout.trim()), (r.stdout + r.stderr).trim());
    });
    await test('the Canva copy builds', async () => {
      const p = project(), book = CX.layout.layoutBook(p, {});
      const bytes = await CX.pptx.build(book);
      ok(bytes && (bytes.length || bytes.size) > 10000, 'pptx too small');
    });
  }

  if (part === 'cover') {
    await test('every cover template and color: inside the sheet, no broken numbers', () => {
      const p = project();
      CX.cover.DESIGNS.forEach((d) => {
        ['', 'navy', 'cream'].forEach((pal) => {
          p.cover.design = d.id; p.cover.palette = pal;
          const cv = CX.cover.build(p, 120);
          cv.items.forEach((it) => {
            const vals = Object.keys(it).filter((k) => typeof it[k] === 'number').map((k) => it[k]);
            ok(vals.every(Number.isFinite), d.id + ': a number is not finite in ' + JSON.stringify(it).slice(0, 80));
            if (it.t === 'text') ok(it.x > -1 && it.x < cv.W + 1 && it.y > -1 && it.y < cv.H + 1, d.id + ': text off the sheet ' + it.str);
          });
          ok(!cv.overlapsBarcode, d.id + ': the back text runs into the barcode');
        });
      });
    });
  }

  console.log(passed + ' passed, ' + failed + ' failed');
  process.exit(failed ? 1 : 0);
})();
}
