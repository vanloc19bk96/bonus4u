/*
 * The prompts the user copies into ChatGPT (or any AI chat). The AI writes the ladders (and their
 * clues); the app checks every step and lays out the book. A prompt only asks for the ladders of its
 * batch that are not ready yet, so copying it again finishes the batch instead of starting over.
 */
(function (root) {
  'use strict';
  var CX = root.CX = root.CX || {};
  var P = CX.plan;

  // Fewer than other puzzle books: chat models slip on letter-by-letter rules in long answers.
  var PER_PROMPT = 20, PER_PROMPT_CLUES = 12;
  var MAX_USED = 200;   // start and end words of other ladders listed in a prompt, so the AI does not repeat them

  function done(project, pz) { return CX.puzzles.status(project, pz).state === 'ok'; }
  function perPrompt(project) { return project.plan.clues ? PER_PROMPT_CLUES : PER_PROMPT; }

  // [{ kind: 'puzzles', puzzles: [...] } ..., { kind: 'extras' }]
  function list(project) {
    var all = P.puzzles(project), out = [], per = perPrompt(project);
    for (var i = 0; i < all.length; i += per) out.push({ kind: 'puzzles', puzzles: all.slice(i, i + per) });
    out.push({ kind: 'extras' });
    out.forEach(function (p, k) { p.no = k + 1; p.done = isDone(project, p); });
    return out;
  }

  function isDone(project, p) {
    if (p.kind === 'puzzles') return p.puzzles.every(function (x) { return done(project, x); });
    return project.ai.welcome.length > 0 && project.ai.closing.length > 0 && !!project.ai.blurb.trim();
  }

  // The first prompt that still needs a reply (or the last one when everything is done).
  function next(project) {
    var l = list(project);
    for (var i = 0; i < l.length; i++) if (!l[i].done) return i;
    return l.length - 1;
  }

  function label(project, pz) {
    var sp = P.spec(project, pz);
    return 'PUZZLE ' + pz.no + ' (' + sp.level + ', ' + sp.length + ' letters, ' + sp.steps + ' steps)';
  }

  // The chosen theme, or the user's own one: { guide, pairs }.
  function topic(project) {
    var pl = project.plan, t = P.theme(pl.theme), own = pl.customTheme.trim();
    if (t.id === 'custom' && own) return { guide: own, pairs: 'start and end words that belong to this theme, or make a fun pair inside it' };
    if (t.id === 'custom') t = P.theme('mix');
    return { guide: t.guide, pairs: t.pairs };
  }

  function about(project) {
    var a = P.readers(project.plan);
    return 'You are writing the puzzles of a word ladder puzzle book for ' + a.who + '. The theme of the book: ' + topic(project).guide + '.';
  }

  function howItWorks() {
    return 'How the puzzle works: a word ladder turns a START word into an END word by changing one letter at a time, and every word on the way is a real word. COLD becomes WARM in four steps: COLD, CORD, WORD, WARD, WARM. The book prints the start and end words; the solver finds the words between. You write the ladders; an app checks every step and prints the book.';
  }

  function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }

  /*
   * What makes a fair ladder, for the writing prompt and the check prompt alike. Chat models know
   * words but slip on letters, so every rule is spelled out, and they are told to check each step
   * letter by letter before they reply.
   */
  function rules(project) {
    var a = P.readers(project.plan), pl = project.plan, L = [];
    L.push('Rules for every ladder:');
    L.push('- Use exactly the word length and the number of steps on its PUZZLE line. 3 steps means 4 words in all, the start and end words included; 5 steps means 6 words.');
    L.push('- Each word changes exactly ONE letter of the word before it, and that letter stays in its place. Never add, remove or swap letters.');
    L.push('- Every word is a common English word in its everyday American spelling: ' + a.words + '. No names, places, brands, abbreviations, slang or rude words, and avoid plurals ending in S when you can.');
    L.push('- No word appears twice in a ladder, and the start and end words differ in at least two letters.');
    L.push('- START and END words: ' + topic(project).pairs + '. The words between can be any everyday words.');
    L.push('- Make every step count: choose start and end words that cannot be joined in fewer steps when you can, so the ladder has one clear answer.');
    if (a.young) L.push('- Only words a beginning reader can sound out: short, regular spellings (CAT, HOP, BED), no silent letters or tricky vowel pairs where you can avoid them.');
    if (a.kid) L.push('- Keep it cheerful and safe for children: no weapons, fighting, illness, death, alcohol or scary things.');
    else L.push('- Nothing sad, scary or rude, and no politics.');
    if (pl.clues) L.push('- CLUES: for each word BETWEEN the start and end words, write a short clue on its own line as "WORD: clue". At most 8 words, ' + (a.kid ? 'easy for a child to read, ' : '') + 'and never the word itself or a form of it.');
    L.push('- Every ladder is different: never the same start and end words twice in the book, and never the example below.');
    return L;
  }

  // The start and end words the rest of the book already uses, so a new batch does not repeat them.
  function usedPairs(project, pzs) {
    var ids = pzs.map(function (x) { return x.id; }), out = [];
    P.puzzles(project).forEach(function (x) {
      if (ids.indexOf(x.id) !== -1 || !done(project, x)) return;
      var w = project.puzzles[x.id].words;
      out.push(w[0] + ' to ' + w[w.length - 1]);
    });
    return out.slice(-MAX_USED);
  }

  function block(project, pz, d) {
    var L = [label(project, pz)];
    L.push('LADDER: ' + (d.words.length ? d.words.join(', ') : '(the words, top to bottom)'));
    if (project.plan.clues) d.words.slice(1, -1).forEach(function (w, i) { L.push(w + ': ' + ((d.clues || [])[i] || '(a short clue)')); });
    return L;
  }

  function sampleBlock(project, pz) {
    var sp = P.spec(project, pz), words = P.shape(sp.length, sp.steps);
    return block(project, pz, { words: words, clues: P.cluesFor(words) });
  }

  function puzzlesPrompt(project, p) {
    var todo = p.puzzles.filter(function (x) { return !done(project, x); });
    if (!todo.length) todo = p.puzzles;
    var L = [about(project), '', howItWorks(), ''];
    L.push('Write ' + (todo.length > 1 ? 'these ' + todo.length + ' ladders' : 'this ladder') + ': ' + todo.map(function (x) { return label(project, x); }).join(', ') + '.');
    todo.forEach(function (x) {
      var st = CX.puzzles.status(project, x);
      if (st.state === 'weak') L.push('- PUZZLE ' + x.no + ' came back wrong last time (' + st.pz.problems[0] + '): write a new ladder for it.');
    });
    L.push('');
    Array.prototype.push.apply(L, rules(project));
    var used = usedPairs(project, todo);
    if (used.length) L.push('- These ladders are already in the book, so do not use the same start and end words: ' + used.join(', ') + '.');
    L.push('');
    L.push('Before you reply, check every ladder as ' + P.readers(project.plan).reader + ' would: write each word under the one before it and compare them letter by letter. If a step changes more than one letter, a word has the wrong length, or a word is not an everyday word, fix the ladder. Count the steps.');
    L.push('');
    L.push('Reply with one code block in exactly this format, for every ladder (this example shows the format only: do not use its words):');
    L.push('');
    Array.prototype.push.apply(L, sampleBlock(project, todo[0]));
    L.push('');
    L.push(todo.length > 1 ? 'Start each ladder with its own PUZZLE line, in order, and write all ' + todo.length + ' in full, in capital letters. Never leave "..." in your reply.' : 'Write it in full, in capital letters.');
    return L.join('\n');
  }

  function extrasPrompt(project) {
    var pl = project.plan, a = P.readers(pl), L = [about(project), '', howItWorks(), ''];
    var inside = [];
    if (pl.clues) inside.push('a clue for every word to find');
    if (pl.shade) inside.push('a shaded square that shows which letter changes');
    if (pl.hints) inside.push('hints at the back (the first word of each ladder)');
    L.push('The book has ' + pl.count + ' word ladders of ' + P.lengthText(project) + (inside.length ? ', ' + inside.join(', ') : '') + ', and full solutions at the back. Write these short texts:');
    if (a.kid) {
      L.push('- WELCOME: a warm note for the first pages that speaks to the child, 2 or 3 short sentences (about 40 words).');
      L.push('- CLOSING: a short happy note for the last page that speaks to the child, 2 short paragraphs (about 70 words). If you mention a review, ask the child to tell a grown-up, because a grown-up has to write it, and never offer anything in return.');
    } else {
      L.push('- WELCOME: a warm note for the first pages, 2 or 3 sentences (about 50 words), inviting the reader in.');
      L.push('- CLOSING: a short happy note for the last page, 2 short paragraphs (about 70 words), congratulating the solver. You may ask kindly for an honest review, but never offer anything in return.');
    }
    L.push('- BACK COVER: a back-cover description of the book, about 70 words, ' + a.blurb + '. Do not name any newspaper, app or puzzle brand, and promise nothing the book does not have.');
    L.push('');
    L.push(a.kid ? 'Write the WELCOME and CLOSING in short, easy sentences that ' + a.reader + ' can read. Write the BACK COVER for the grown-up who buys the book.' : 'Plain, friendly words for ' + a.who + '.');
    L.push('');
    L.push('Reply with one code block in exactly this format:');
    L.push('');
    L.push('WELCOME:');
    L.push('The text.');
    L.push('');
    L.push('CLOSING:');
    L.push('First paragraph.');
    L.push('Second paragraph.');
    L.push('');
    L.push('BACK COVER:');
    L.push('The description.');
    return L.join('\n');
  }

  /*
   * Sends ladders the book already has back to the AI with the same rules, for a corrected version.
   * Its reply goes in with "Replace", so a weak ladder can be fixed without starting over.
   */
  function checkPrompt(project, pzs) {
    var a = P.readers(project.plan);
    var have = pzs.filter(function (x) { return ((project.puzzles[x.id] || {}).words || []).length; });
    var L = [about(project), '', howItWorks(), ''];
    L.push('Below ' + (have.length > 1 ? 'are ' + have.length + ' ladders' : 'is one ladder') + ' of the book. Check them as a careful puzzle editor for ' + a.who + ' and send them back corrected.');
    L.push('');
    Array.prototype.push.apply(L, rules(project));
    L.push('');
    L.push('How to check each ladder:');
    L.push('- Compare every word with the one before it, letter by letter: exactly one letter may change, in its place.');
    L.push('- Is every word a real, everyday word that ' + a.reader + ' knows and can spell? Replace any that is not.');
    L.push('- Does the ladder have the word length and the number of steps on its PUZZLE line?');
    if (project.plan.clues) L.push('- Does every clue point to its word clearly, without using it?');
    L.push('- Keep every good ladder exactly as it is.');
    L.push('');
    L.push('Reply with one code block in the same format as below: every ladder in full, with its PUZZLE line.');
    L.push('');
    have.forEach(function (x, i) {
      if (i) L.push('');
      Array.prototype.push.apply(L, block(project, x, project.puzzles[x.id]));
    });
    return L.join('\n');
  }

  function text(project, p) { return p.kind === 'extras' ? extrasPrompt(project) : puzzlesPrompt(project, p); }

  function title(p) {
    if (p.kind === 'extras') return 'Welcome, closing note and back cover';
    var a = p.puzzles[0], z = p.puzzles[p.puzzles.length - 1];
    return 'Ladders ' + a.no + (z !== a ? '–' + z.no : '');
  }

  CX.prompts = { PER_PROMPT: PER_PROMPT, PER_PROMPT_CLUES: PER_PROMPT_CLUES, perPrompt: perPrompt, done: done, list: list, next: next, text: text, checkText: checkPrompt, title: title, isDone: isDone, cap: cap, topic: topic, label: label };
})(typeof window !== 'undefined' ? window : globalThis);
