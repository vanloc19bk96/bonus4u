/*
 * The book plan: how many ladders, who solves them, the theme the AI writes for, the word length
 * and the level. A word ladder turns a start word into an end word by changing one letter a step;
 * the level sets the number of steps. A puzzle's id never changes ('p1', 'p2'...), so what was
 * written stays with it.
 */
(function (root) {
  'use strict';
  var CX = root.CX = root.CX || {};

  // guide tells the AI what the book is about, pairs gives it ideas for start and end words.
  var THEMES = [
    { id: 'mix', title: 'Everyday mix', sub: 'Home, food, animals, weather, feelings', guide: 'everyday life: the home, food, animals, weather, feelings, school and work',
      pairs: 'two things that go together or are opposites, from everyday life (COLD and WARM, HEAD and TAIL, DAY and NIGHT)' },
    { id: 'opposites', title: 'Opposites and pairs', sub: 'COLD to WARM, LOSE to FIND', guide: 'opposites and pairs: every ladder turns a word into its opposite or its partner',
      pairs: 'opposites (COLD and WARM, LOSE and FIND, RICH and POOR) or partners (SALT and PEPPER, CAT and DOG), as close as the word length allows' },
    { id: 'nature', title: 'Animals and nature', sub: 'Pets, farm, garden, sea, sky', guide: 'animals and nature',
      pairs: 'animals, plants, the weather, the sea, the sky and the seasons (CAT and DOG, SEED and TREE, RAIN and SNOW)' },
    { id: 'food', title: 'Food and kitchen', sub: 'Baking, cooking, treats', guide: 'food, cooking and the kitchen',
      pairs: 'foods, drinks, meals and kitchen things (MILK and CAKE, SOUP and BOWL, PEAR and PLUM)' },
    { id: 'seasons', title: 'Holidays and seasons', sub: 'Christmas, summer, autumn', guide: 'holidays and the seasons of the year',
      pairs: 'holidays and seasons (SNOW and SLED, GIFT and TREE, SAND and SURF, LEAF and FALL)' },
    { id: 'faith', title: 'Bible and faith', sub: 'Church, prayer, Bible stories', guide: 'the Bible and Christian life (the start and end words; the words between are everyday words)',
      pairs: 'words of faith and Bible stories (LOVE and HOPE, LAMB and LION, FISH and BOAT, ARK and DOVE)' },
    { id: 'kids', title: 'For kids', sub: 'Animals, toys, school, food', guide: 'things children know and love', kid: true,
      pairs: 'animals, toys, school, food and play (CAT and DOG, PIG and HEN, BALL and KITE)' },
    { id: 'custom', title: 'My own theme', sub: 'Type it in the box below', guide: '' }
  ];

  /*
   * who: the readers; words: the words they know; reader: who the AI tests the ladders on; kid: a
   * book for children (safe subjects, simple notes, kid ladders on the cover); defaults: the length
   * and level that suit them (step 2 can change both). 'custom' is the buyer's own description.
   */
  var AUDIENCES = [
    { id: 'adults', label: 'Adults & seniors', who: 'adults and seniors who enjoy a word puzzle', reader: 'a keen puzzle solver', blurb: 'warm and inviting',
      words: 'common words every adult knows', defaults: { level: 'mixed', length: 4 } },
    { id: 'family', label: 'The whole family', who: 'families solving together, from age 10 to grandparents', reader: 'a 10-year-old', blurb: 'warm and inviting',
      words: 'words a 10-year-old knows and can spell', defaults: { level: 'mixed', length: 4 } },
    { id: 'kids', label: 'Kids (7 to 10)', who: 'children aged 7 to 10', reader: 'a 7-year-old', kid: true, blurb: 'fun and inviting, written for the parents and grandparents who buy it',
      words: 'short, everyday words a 7-year-old can read and spell without help', defaults: { level: 'easy', length: 3 } },
    { id: 'young', label: 'Young kids (5 to 7)', who: 'young children aged 5 to 7 who are learning to read', reader: 'a 6-year-old', kid: true, young: true,
      blurb: 'fun and inviting, written for the parents and grandparents who buy it',
      words: 'short, simple words a 6-year-old can sound out and spell, like CAT, DOG, SUN and BED', defaults: { level: 'easy', length: 3, shade: true } },
    { id: 'esl', label: 'English learners', who: 'teens and adults learning English as a second language', reader: 'an English learner at a lower-intermediate level', blurb: 'clear and encouraging',
      words: 'common, high-frequency words a learner meets in the first years of English: no idioms, slang, rare words or words with odd spellings', defaults: { level: 'easy', length: 4 } },
    { id: 'custom', label: 'Other', sub: 'Describe your readers', custom: true, defaults: {} }
  ];
  var MAX_READERS = 160;   // characters of the buyer's own description

  // The readers of the book: the preset chosen, or one made from the buyer's own description.
  function readers(plan) {
    var a = audience(plan.audience);
    if (!a.custom) return a;
    var own = String(plan.customAudience || '').trim().replace(/\s+/g, ' ').replace(/[.\s]+$/, ''), kid = !!plan.customKid;
    if (!own) own = kid ? 'children' : 'adults who enjoy a word puzzle';
    return {
      id: 'custom', label: 'Other', custom: true, kid: kid, who: own, reader: 'one of these readers (' + own + ')',
      words: 'words these readers know and can spell', blurb: kid ? 'fun and inviting, written for the parents and grandparents who buy it' : 'warm and inviting', defaults: {}
    };
  }

  // steps: letters changed from the top word to the bottom word; steps - 1 words to find.
  var LEVELS = [
    { id: 'easy', label: 'Easy', stars: 1, steps: 3, section: 'First Steps', help: 'Three steps, two words to find on each ladder.' },
    { id: 'medium', label: 'Medium', stars: 2, steps: 4, section: 'Climbing Higher', help: 'Four steps, three words to find on each ladder.' },
    { id: 'hard', label: 'Hard', stars: 3, steps: 5, section: 'Top of the Ladder', help: 'Five steps, four words to find on each ladder.' }
  ];
  var LENGTHS = [3, 4, 5];
  var PER_PAGE = [1, 2, 3, 4, 6];
  var CLUE_PER_PAGE = [1, 2, 3];

  var COUNTS = [50, 100, 150, 200, 300], MIN_COUNT = 10, MAX_COUNT = 500;

  /*
   * Ladders by word length and steps ('4/3' = 4 letters, 3 steps). Each was checked by hand: every
   * word an everyday word, one letter changed a step. The prompt shows the one of its shape (and
   * says not to use it); the page estimate and the tests use them as stand-ins.
   */
  var SHAPES = {
    '3/3': 'CAT COT DOT DOG',
    '3/4': 'WHY WAY PAY PAT PIT',
    '3/5': 'ACT ART ARM AIM DIM DAM',
    '4/3': 'MICE MILE MOLE HOLE',
    '4/4': 'COLD CORD WORD WARD WARM',
    '4/5': 'HEAD HEAL TEAL TELL TALL TAIL',
    '5/3': 'SPICE SLICE SLIDE GLIDE',
    '5/4': 'SPACE SPICE SLICE SLIDE GLIDE',
    '5/5': 'SPADE SPACE SPICE SLICE SLIDE GLIDE'
  };
  // Clues for the rows of SHAPES and EXAMPLES, so every example the AI or the reader sees is complete.
  var CLUES = {
    COT: 'A small bed', DOT: 'A tiny round spot', WAY: 'A path or road', PAY: 'Money you get for work', PAT: 'Tap gently with your hand',
    ART: 'Paintings and drawings', ARM: 'It joins your hand to your shoulder', AIM: 'Point at a target', DIM: 'Not bright',
    MILE: 'A long way: 1,760 yards', MOLE: 'A small animal that digs', CORD: 'A thin rope or string', WORD: 'You are reading one right now',
    WARD: 'A room in a hospital', HEAL: 'Get better after you are hurt', TEAL: 'A blue-green color', TELL: 'Say something to someone',
    TALL: 'Very high, like a giraffe', SPACE: 'Where the stars and planets are', SPICE: 'Pepper or cinnamon, for example',
    SLICE: 'A thin piece of bread or cake', SLIDE: 'A playground ride you go down',
    BIG: 'Very large', BAG: 'You carry things in it', BUN: 'A small round bread', BUD: 'A flower before it opens',
    HAIL: 'Little balls of ice from the sky', RAIL: 'A train runs on it', WIDE: 'Not narrow', WADE: 'Walk through water',
    FOLD: 'Bend paper over', MOLD: 'Green fuzz on old bread', SORT: 'Put things in order', SOFT: 'Not hard, like a pillow',
    GRAVE: 'Very serious', GROVE: 'A small group of trees', SHONE: 'Gave off light', STONE: 'A small rock'
  };
  // The worked examples for the How to Play page (never in a prompt), 3 steps each. The book prints
  // the one of its word length that shares the fewest words with its own ladders.
  var EXAMPLES = {
    3: ['PIG BIG BAG BAT', 'SUN BUN BUD BED', 'CAT COT DOT DOG'],
    4: ['HALL HAIL RAIL RAIN', 'RIDE WIDE WADE WAKE', 'FOND FOLD MOLD MOLE', 'FORT SORT SOFT SOFA'],
    5: ['BRAVE GRAVE GROVE GLOVE', 'SHORE SHONE STONE STOVE', 'SPICE SLICE SLIDE GLIDE']
  };

  function split(s) { return String(s).split(' '); }
  function shape(length, steps) { return split(SHAPES[length + '/' + steps] || SHAPES['4/4']); }
  function cluesFor(words) { return words.slice(1, -1).map(function (w) { return CLUES[w] || 'A short clue'; }); }

  function setAudience(plan, id) {
    var a = audience(id);
    plan.audience = a.id;
    Object.assign(plan, a.defaults);
    a = readers(plan);
    if (a.kid && plan.theme === 'mix') plan.theme = 'kids';
    if (!a.kid && plan.theme === 'kids') plan.theme = 'mix';
    if (plan.clues && CLUE_PER_PAGE.indexOf(plan.perPage) < 0) plan.perPage = 2;
  }

  // The words of the book's ladders, and the start-and-end pairs ('COLD-WARM', in letter order).
  function pairKey(words) { return [words[0], words[words.length - 1]].sort().join('-'); }
  function bookWords(project) {
    var words = {}, pairs = {};
    Object.keys(project.puzzles).forEach(function (k) {
      var w = project.puzzles[k].words || [];
      w.forEach(function (x) { words[x] = 1; });
      if (w.length > 1) pairs[pairKey(w)] = 1;
    });
    return { words: words, pairs: pairs };
  }
  /*
   * How much a ladder (an example, a cover) gives away of the book: the same start and end words
   * give a whole puzzle away (10); any other word of the book counts 1.
   */
  function overlap(project, words, book) {
    book = book || bookWords(project);
    var n = book.pairs[pairKey(words)] ? 10 : 0;
    words.forEach(function (w) { if (book.words[w]) n++; });
    return n;
  }
  // The example of the book's word length that shares least with the book (the first of equals).
  function example(project) {
    var len = project.plan.length === 'mixed' ? 4 : project.plan.length, best = null, low = 1e9, book = bookWords(project);
    (EXAMPLES[len] || EXAMPLES[4]).forEach(function (s) { var w = split(s), n = overlap(project, w, book); if (n < low) { low = n; best = w; } });
    return { words: best, clues: cluesFor(best) };
  }
  // Only 16 pt and more is sold as large print (KDP's large print size).
  function largePrint(project) { return project.book.print === 'xl'; }

  function theme(id) { return THEMES.filter(function (t) { return t.id === id; })[0] || THEMES[0]; }
  function audience(id) { return AUDIENCES.filter(function (a) { return a.id === id; })[0] || AUDIENCES[0]; }
  function level(id) { return LEVELS.filter(function (l) { return l.id === id; })[0] || LEVELS[1]; }
  function validCount(n) { n = Math.round(+n); return n >= MIN_COUNT && n <= MAX_COUNT ? n : 0; }

  // The puzzles of the book in order: [{ id, no (1-based), index (0-based) }].
  function puzzles(project) {
    var out = [];
    for (var i = 1; i <= project.plan.count; i++) out.push({ id: 'p' + i, no: i, index: i - 1 });
    return out;
  }

  // A puzzle's level: the book's one, or in a mixed book the first 30% easy, the last 30% hard.
  function levelOf(project, pz) {
    var l = project.plan.level;
    if (l !== 'mixed') return level(l).id;
    var part = pz.index / Math.max(1, project.plan.count);
    return part < 0.3 ? 'easy' : part < 0.7 ? 'medium' : 'hard';
  }
  // A puzzle's word length: the book's one, or in a mixed book 3, 4 and 5 letters in turn.
  function lengthOf(project, pz) {
    var n = project.plan.length;
    return n === 'mixed' ? LENGTHS[pz.index % 3] : n;
  }
  // What a puzzle must be: { level, length, steps }.
  function spec(project, pz) {
    var lv = levelOf(project, pz);
    return { level: lv, length: lengthOf(project, pz), steps: level(lv).steps };
  }
  // The longest words and the most rows any ladder of the book can have: they size every ladder alike.
  function bookShape(project) {
    var pl = project.plan;
    return { letters: pl.length === 'mixed' ? 5 : pl.length, rows: (pl.level === 'mixed' ? 5 : level(pl.level).steps) + 1 };
  }
  function lengthText(project) {
    var n = project.plan.length;
    return n === 'mixed' ? '3- to 5-letter words' : n + '-letter words';
  }

  function titleIdeas(project) {
    var a = project.plan.audience, large = largePrint(project);
    var ideas;
    if (a === 'kids') ideas = ['Word Ladder Puzzles for Kids', 'Word Ladders for Kids Ages 7 to 10', 'My First Word Ladders'];
    else if (a === 'young') ideas = ['My First Word Ladders', 'Word Ladders for Kids Ages 5 to 7', 'Easy Word Ladder Puzzles for Kids'];
    else if (a === 'esl') ideas = ['Word Ladder Puzzles for English Learners', 'English Word Ladders: Spelling Practice One Letter at a Time', 'ESL Word Ladder Puzzles'];
    else if (a === 'custom') ideas = ['Word Ladder Puzzles', 'One Letter at a Time: Word Ladder Puzzles', 'The Big Book of Word Ladders'];
    else if (a === 'family') ideas = ['Word Ladder Puzzles for the Whole Family', 'One Letter at a Time: Word Ladder Puzzles', 'The Big Book of Word Ladders'];
    else ideas = [(large ? 'Large Print ' : '') + 'Word Ladder Puzzles for Adults', 'One Letter at a Time: Word Ladder Puzzles', 'The Big Book of Word Ladders'];
    if (project.plan.theme === 'faith') ideas.unshift('Bible Word Ladder Puzzles');
    if (project.plan.theme === 'seasons') ideas.unshift('Holiday Word Ladder Puzzles');
    return ideas.slice(0, 4);
  }

  // The number of puzzles the book may promise: what the PDF prints. planned: the number chosen,
  // for the preview while the book is still being written.
  function bookCount(project, planned) {
    return (!planned && CX.puzzles.printed(project).length) || project.plan.count;
  }

  // A text that promises "100 puzzles" says what the PDF prints when a puzzle had to stay out.
  function countText(project, s, planned) {
    var from = project.plan.count, to = bookCount(project, planned);
    if (from === to) return s;
    return String(s).replace(new RegExp('\\b' + from + '\\b(?=(?:[\\s-]+[A-Za-z]+){0,4}[\\s-]+(?:puzzles?|ladders?)\\b)', 'gi'), String(to));
  }

  function subtitleIdea(project, planned) {
    var large = largePrint(project), n = bookCount(project, planned), len = lengthText(project);
    return n + ' ' + (large ? 'Large Print ' : '') + 'Word Ladders: Change One Letter at a Time, ' + len.charAt(0).toUpperCase() + len.slice(1).replace('letter words', 'Letter Words') +
      (project.plan.clues ? ', with Clues and Solutions' : ', with Solutions');
  }
  function bookTitle(project, planned) { return countText(project, (project.book.title || '').trim() || titleIdeas(project)[0], planned); }
  function bookSubtitle(project, planned) {
    var own = (project.book.subtitle || '').trim();
    return own ? countText(project, own, planned) : subtitleIdea(project, planned);
  }

  function newProject() {
    return {
      v: 1,
      seed: CX.util.randomSeed(),
      book: { title: '', subtitle: '', author: '', trim: '8.5x11', paper: 'white', print: 'xl' },
      plan: { count: 100, theme: 'mix', customTheme: '', audience: 'adults', customAudience: '', customKid: false, length: 4, level: 'mixed', perPage: 4, stars: true, shade: false, clues: false, hints: true, log: true },
      puzzles: {},           // puzzle id -> { words: [top to bottom], clues: [one per word to find] }
      ai: { welcome: [], closing: [], blurb: '' },
      cover: { design: 'ladder', palette: '' }
    };
  }

  function emptyPuzzle() { return { words: [], clues: [] }; }
  function puzzle(project, id) { return project.puzzles[id] || (project.puzzles[id] = emptyPuzzle()); }

  // A word as the book prints it: capitals A to Z only.
  function cleanWord(s) { return CX.text.stripAccents(String(s || '')).toUpperCase().replace(/[^A-Z]+/g, ''); }

  // Fills in anything an older or hand-edited project file is missing.
  function normalize(p) {
    var d = newProject();
    p = p && typeof p === 'object' ? p : {};
    var out = { v: 1, seed: typeof p.seed === 'string' && p.seed ? p.seed : d.seed };
    ['book', 'plan', 'ai', 'cover'].forEach(function (k) {
      out[k] = Object.assign({}, d[k], p[k] && typeof p[k] === 'object' ? p[k] : {});
    });
    var pl = out.plan;
    pl.count = validCount(pl.count) || 100;
    if (pl.level !== 'mixed') pl.level = level(pl.level).id;
    if (pl.length !== 'mixed') pl.length = LENGTHS.indexOf(+pl.length) >= 0 ? +pl.length : 4;
    pl.audience = audience(pl.audience).id;
    pl.theme = theme(pl.theme).id;
    ['stars', 'shade', 'clues', 'hints', 'log', 'customKid'].forEach(function (k) { pl[k] = !!pl[k]; });
    pl.customAudience = typeof pl.customAudience === 'string' ? pl.customAudience.slice(0, MAX_READERS) : '';
    pl.perPage = (pl.clues ? CLUE_PER_PAGE : PER_PAGE).indexOf(+pl.perPage) >= 0 ? +pl.perPage : pl.clues ? 2 : 4;
    if (typeof pl.customTheme !== 'string') pl.customTheme = '';
    out.puzzles = {};
    if (p.puzzles && typeof p.puzzles === 'object') {
      Object.keys(p.puzzles).forEach(function (id) {
        if (!/^p\d{1,3}$/.test(id)) return;
        var s = p.puzzles[id] || {}, e = emptyPuzzle();
        e.words = (Array.isArray(s.words) ? s.words : []).filter(function (w) { return typeof w === 'string'; }).map(cleanWord).filter(Boolean).slice(0, 8);
        e.clues = (Array.isArray(s.clues) ? s.clues : []).map(function (c) { return typeof c === 'string' ? c : ''; }).slice(0, 8);
        out.puzzles[id] = e;
      });
    }
    ['welcome', 'closing'].forEach(function (k) { if (!Array.isArray(out.ai[k])) out.ai[k] = []; });
    if (typeof out.ai.blurb !== 'string') out.ai.blurb = '';
    return out;
  }

  CX.plan = {
    THEMES: THEMES, AUDIENCES: AUDIENCES, LEVELS: LEVELS, LENGTHS: LENGTHS, PER_PAGE: PER_PAGE, CLUE_PER_PAGE: CLUE_PER_PAGE,
    COUNTS: COUNTS, MIN_COUNT: MIN_COUNT, MAX_COUNT: MAX_COUNT, SHAPES: SHAPES, EXAMPLES: EXAMPLES, CLUES: CLUES,
    shape: shape, cluesFor: cluesFor, example: example, overlap: overlap, pairKey: pairKey, largePrint: largePrint,
    theme: theme, audience: audience, readers: readers, MAX_READERS: MAX_READERS, setAudience: setAudience, level: level, validCount: validCount,
    puzzles: puzzles, levelOf: levelOf, lengthOf: lengthOf, spec: spec, bookShape: bookShape, lengthText: lengthText,
    titleIdeas: titleIdeas, subtitleIdea: subtitleIdea, bookTitle: bookTitle, bookSubtitle: bookSubtitle, bookCount: bookCount, countText: countText,
    newProject: newProject, normalize: normalize, puzzle: puzzle, emptyPuzzle: emptyPuzzle, cleanWord: cleanWord
  };
})(typeof window !== 'undefined' ? window : globalThis);
