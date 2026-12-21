/*
 * The prompts the user copies into ChatGPT (or any AI chat). Two kinds:
 *   quotes: the AI chooses the quotes (25 puzzles a prompt), real ones with their author, of the
 *           length each level asks for, and proves on a CHECK line that every letter of the key is
 *           in the quote. The app checks it again: a quote that makes no puzzle is asked for again.
 *   clues:  the app made the answer words; the AI writes a clue for each (150 words a prompt).
 * A prompt only asks for what is still missing, so copying it again finishes the batch instead
 * of starting over.
 */
(function (root) {
  'use strict';
  var CX = root.CX = root.CX || {};
  var P = CX.plan, X = CX.acrostic, C = CX.content;

  var QUOTES_PER = 25, WORDS_PER = 150, MAX_USED = 120;

  // A quote the app could not make answers for, after this many rounds of the Make button.
  var STUCK = 3;
  function stuck(project, x) { return P.status(project, x).state === 'todo' && P.firstTry(project, x) >= STUCK * P.TRIES; }
  function needsQuote(project, x) { var s = P.status(project, x).state; return s === 'empty' || s === 'misfit' || stuck(project, x); }
  function redoWhy(project, x) { return stuck(project, x) ? 'The app tried many times and could not make answers from the letters of this quote.' : P.status(project, x).why; }

  // [{ kind: 'quotes', no, puzzles, done }]
  function quoteList(project) {
    var all = P.puzzles(project), out = [];
    for (var i = 0; i < all.length; i += QUOTES_PER) out.push({ kind: 'quotes', puzzles: all.slice(i, i + QUOTES_PER) });
    out.forEach(function (p, k) { p.no = k + 1; p.done = !p.puzzles.some(function (x) { return needsQuote(project, x); }); });
    return out;
  }
  function nextQuotes(project) { var l = quoteList(project); for (var i = 0; i < l.length; i++) if (!l[i].done) return i; return 0; }

  // [{ kind: 'clues', no, words }]: the words still without a clue, in batches.
  function clueList(project) {
    var words = C.wordsToClue(project), out = [];
    for (var i = 0; i < words.length; i += WORDS_PER) out.push({ kind: 'clues', no: out.length + 1, words: words.slice(i, i + WORDS_PER) });
    return out;
  }

  function title(pr) {
    if (pr.kind === 'quotes') { var a = pr.puzzles[0].no, b = pr.puzzles[pr.puzzles.length - 1].no; return 'Quotes for puzzles ' + a + '–' + b; }
    return 'Clues for ' + pr.words.length + ' words';
  }

  // The theme, or the user's own: { guide, topics, by, own }.
  function topic(project) {
    var t = P.theme(project.plan.theme), own = (project.plan.customTheme || '').trim();
    if (t.id === 'custom') return own ? { guide: own, topics: 'as many different sides of this theme as you can find', by: 'person', own: true } : topic(Object.assign({}, project, { plan: Object.assign({}, project.plan, { theme: 'classic' }) }));
    return { guide: t.guide, topics: t.topics, by: t.by };
  }

  // The letters a quote of this level may have (letters only, no spaces).
  function letterRange(project, lvl) {
    var r = P.room(project), lv = X.level(lvl), hi = Math.min(lv.letters[1], Math.floor(r.letters * 0.95)), lo = Math.min(lv.letters[0], Math.floor(hi * 0.7));
    return { lo: lo, hi: hi };
  }
  function words(n) { return Math.max(4, Math.round(n / 4.2)); }

  /*
   * How long a key (one clue a letter) a quote of this level can have: the answers must average
   * between AVG[0] and AVG[1] letters, and a page with more clues holds fewer letters. { lo, hi } or null.
   */
  function keyRange(project, lvl) {
    var r = letterRange(project, lvl), room = P.room(project), out = null;
    for (var n = X.MIN_KEY; n <= (room.clues || 26); n++) {
      var most = Math.min(r.hi, Math.floor(n * X.AVG[1]), room.per && room.per[n] != null ? room.per[n] : room.letters || 999);
      if (Math.max(r.lo, Math.ceil(n * X.AVG[0])) <= most) { if (!out) out = { lo: n, hi: n }; out.hi = n; }
    }
    return out;
  }

  function quotesPrompt(project, pr) {
    var t = topic(project), todo = pr.puzzles.filter(function (x) { return needsQuote(project, x); }), L = [], ref = t.by === 'ref';
    if (!todo.length) todo = pr.puzzles;
    L.push('You are choosing the quotes for an acrostic puzzle book for adults, many of them seniors, in the United States. The theme of the book: ' + t.guide + '.');
    L.push('');
    L.push('How the puzzle works: each quote is hidden in a grid. The solver answers clues, and the first letters of the answers, read down, spell the KEY: ' + (ref ? 'the name of the book of the Bible the verse comes from (Psalm, Proverbs, Matthew).' : 'the name of the author.') + ' So every letter of the key must also be a letter of the quote. An app makes the answers and the clues and prints the book; you only choose the quotes.');
    L.push('');
    L.push('Write ' + (todo.length > 1 ? 'these ' + todo.length + ' puzzles' : 'this puzzle') + ': ' + todo.map(function (x) { return 'PUZZLE ' + x.no + ' (' + P.levelOf(project, x) + ')'; }).join(', ') + '.');
    var redo = todo.filter(function (x) { return P.status(project, x).state === 'misfit' || stuck(project, x); });
    if (redo.length) {
      L.push('');
      L.push('These puzzles had a quote that did not work; choose a different quote for each:');
      redo.slice(0, 30).forEach(function (x) { var q = P.quoteOf(project, x); L.push('- PUZZLE ' + x.no + ': "' + X.clean(q.text).slice(0, 70) + '" (' + q.by + '): ' + redoWhy(project, x)); });
    }
    L.push('');
    L.push('Rules for every puzzle:');
    if (ref) L.push('- QUOTE: a verse (or two verses in a row) word for word from the King James Version, as it is printed (keep thee, thou, hath and LORD). Topics: ' + t.topics + '.');
    else L.push('- QUOTE: a real quote, word for word as it is printed in the original, from a work first published before 1929 by someone who died before 1955 (so it is in the public domain in the United States and in Europe), or from a famous historical document or speech. Never invent a quote, never change its words, and never credit it to someone who did not say or write it. If you are not sure of the words or of who said them, choose another quote. Topics: ' + t.topics + '.');
    L.push('- Its length depends on its level. Count the LETTERS only, not spaces or punctuation:');
    P.levels(project).forEach(function (id) {
      var r = letterRange(project, id), k = keyRange(project, id);
      L.push('    ' + X.level(id).label.toUpperCase() + ': ' + r.lo + ' to ' + r.hi + ' letters (about ' + words(r.lo) + ' to ' + words(r.hi) + ' words)' + (!ref && k ? ', by an author whose name has ' + k.lo + ' to ' + k.hi + ' letters.' : '.'));
    });
    L.push('  Never go over the most for its level: the page has room for no more.');
    if (!ref) {
      L.push('- THE LENGTH AND THE NAME: every letter of the key is one clue, and the answers share the letters of the quote. So the quote needs about 4 to 7 letters for every letter of the name: MARK TWAIN has 9 letters, so its quotes have 36 to 63 letters. A short name (Plato, Seneca) only fits a short quote; a long name (Henry David Thoreau, 17 letters) needs a longer one but leaves less room on the page. When the name is too short for a quote you want, give the WORK as well: the key can be the name and the work together, and then the letters of the work must be in the quote too.');
    }
    if (ref) {
      L.push('- AUTHOR: the reference, book chapter:verse (Psalm 23:1, Proverbs 3:5, 1 Corinthians 13:4).');
      L.push('- WORK: leave it empty.');
      L.push('- THE KEY: every letter of the book name must be in the verse, at least as many times as it is in the name. PSALM needs a P, an S, an A, an L and an M somewhere in the verse; PROVERBS needs a P, an R twice, an O, a V, an E, a B and an S. Choose verses that have them.');
    } else {
      L.push('- AUTHOR: the full name, as it is usually written (Mark Twain, Jane Austen), with no dates or titles.');
      L.push('- WORK: the book, poem, play or speech the quote comes from, only if you are sure of it. Otherwise leave it empty.');
      L.push('- TRANSLATOR: leave it empty for a quote written in English. A quote first written in another language (Plato, Confucius, Voltaire) must come word for word from an English translation published before 1929 by a translator who died before 1955, such as Benjamin Jowett for Plato, George Long for Marcus Aurelius and Epictetus, or James Legge for Confucius; give that translator here. A newer translation may still be under copyright, and the popular wording of a translated quote is often not from any old translation: when you are not sure of the old wording, choose a quote written in English.');
      L.push('- THE KEY: every letter of the AUTHOR\'s name must be in the QUOTE, at least as many times as it is in the name. MARK TWAIN needs an M, an A twice, an R, a K, a T, a W, an I and an N somewhere in the quote. Rare letters in a name (J, K, P, V, W, X, Y, Z, F, B) are the usual problem: a quote by John Keats needs a J and a K. If the name does not fit, choose another quote.');
    }
    L.push('- CHECK: prove the key. Take the letters of the ' + (ref ? 'book name' : 'author\'s name') + ' one by one and give a word of the quote that holds each, like this: CHECK: M (make), A (all), R (rest), K (keep), T (the), W (will), A (and), I (in), N (not). Count a letter twice when the name has it twice.');
    if (!ref) L.push('- No more than 3 quotes by the same person in one reply.');
    L.push('- Letters A to Z, ordinary punctuation and spaces only: no emoji or symbols, and write numbers as words (seven, not 7).');
    L.push('- Nothing rude, sad or scary, and no politics.');
    L.push('- Every puzzle has its own quote: never repeat one that is already in the book.');
    var used = [];
    P.puzzles(project).forEach(function (x) {
      if (todo.indexOf(x) >= 0) return;
      var q = P.quoteOf(project, x);
      if (q && !needsQuote(project, x)) used.push(X.clean(q.text).split(' ').slice(0, 7).join(' ') + '…');
    });
    if (used.length) {
      L.push('');
      L.push('Quotes already in the book (do not use them again):');
      used.slice(-MAX_USED).forEach(function (u) { L.push('- ' + u); });
    }
    L.push('');
    L.push('Answer with one code block, exactly in this format, one block a puzzle:');
    L.push('PUZZLE ' + todo[0].no);
    L.push(ref ? 'QUOTE: Thy word is a lamp unto my feet, and a light unto my path.' : 'QUOTE: Wrinkles should merely indicate where smiles have been.');
    L.push(ref ? 'AUTHOR: Psalm 119:105' : 'AUTHOR: Mark Twain');
    L.push(ref ? 'WORK:' : 'WORK: Following the Equator');
    if (!ref) L.push('TRANSLATOR:');
    L.push(ref ? 'CHECK: P (lamp), S (is), A (a), L (light), M (my)' : 'CHECK: M (merely), A (have), R (Wrinkles), K (Wrinkles), T (where), W (Wrinkles), A (have), I (indicate), N (indicate)');
    return L.join('\n');
  }

  function cluesPrompt(project, pr) {
    var max = P.room(project).clueChars, L = [];
    L.push('You are writing the clues of an acrostic puzzle book for adults, many of them seniors, in the United States. Each word below is the answer to one clue; write a clue for every word.');
    L.push('');
    L.push('Rules for every clue:');
    L.push('- Clear and friendly, like an easy crossword: a short definition, a synonym, or a fill-in-the-blank (Hide and ___). Someone who knows the word must get it from the clue and its number of letters.');
    L.push('- At most ' + max + ' characters, spaces included.');
    L.push('- Never use the answer, a part of it, or a word of its family in the clue (no "Heard" for HEARS, no "Sing" for SINGER).');
    L.push('- Match the form of the word: a plural for a plural (BIRDS: Feathered friends), the past tense for a past tense (RAN: Hurried along), an -ING word for an -ING word.');
    L.push('- When a word has several meanings, clue the most common one.');
    L.push('- American spelling and everyday American culture. Nothing rude, sad or scary, and no politics.');
    L.push('');
    L.push('Answer with one code block, one line a word, in the same order, exactly in this format:');
    L.push('WORD: clue');
    L.push('');
    L.push('The words (' + pr.words.length + '):');
    pr.words.forEach(function (w) { L.push(w.word); });
    return L.join('\n');
  }

  // Asks the AI to look again at clues already in the book: answer given away, wrong form, too hard.
  function checkCluesPrompt(project, wordsList) {
    var max = P.room(project).clueChars, L = [];
    L.push('Here are the clues of an acrostic puzzle book for adults, many of them seniors, in the United States. Check every clue and fix the ones that need it:');
    L.push('- the clue must fit the answer exactly, in the same form (plural, past tense, -ING);');
    L.push('- it must not use the answer, a part of it, or a word of its family;');
    L.push('- it must be clear and fair for an everyday solver, at most ' + max + ' characters;');
    L.push('- American spelling; nothing rude, sad or scary.');
    L.push('');
    L.push('Send back every line, the good ones unchanged, in one code block, exactly in this format:');
    L.push('WORD: clue');
    L.push('');
    wordsList.forEach(function (w) { L.push(w.word + ': ' + (P.clueOf(project, w.word) || '')); });
    return L.join('\n');
  }

  function text(project, pr) { return pr.kind === 'quotes' ? quotesPrompt(project, pr) : cluesPrompt(project, pr); }

  CX.prompts = { QUOTES_PER: QUOTES_PER, WORDS_PER: WORDS_PER, quoteList: quoteList, nextQuotes: nextQuotes, clueList: clueList, title: title, text: text, quotesPrompt: quotesPrompt, cluesPrompt: cluesPrompt, checkCluesPrompt: checkCluesPrompt, letterRange: letterRange, keyRange: keyRange, stuck: stuck };
})(typeof window !== 'undefined' ? window : globalThis);
