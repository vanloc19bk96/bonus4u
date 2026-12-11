/*
 * The prompts the user copies into ChatGPT (or any AI chat). Puzzles are asked one decade at a
 * time, its slots split into prompts of up to 8 puzzles, which chat models write in one go. The AI
 * writes only words: the title, the "Remember when..." memory and the word list of each puzzle.
 * The grids are built and proved by the app. A prompt only asks for the puzzles still missing and
 * lists the titles already in the book, so a second copy tops a decade up instead of starting over.
 * Then one prompt writes the decade pages (intro, at a glance, fun facts, memory prompts) and one
 * the welcome letter and back cover.
 */
(function (root) {
  'use strict';
  var CX = root.CX = root.CX || {};
  var P = CX.plan;

  var PER_PROMPT = 8;
  // What a decade page needs before it counts as done, and how much of it the book prints.
  var ERA = {
    intro: { min: 1, max: 4, label: 'intro' },
    timeline: { min: 5, max: 10, label: 'at a glance' },
    facts: { min: 3, max: 6, label: 'fun facts' },
    memories: { min: 3, max: 6, label: 'memory prompts' }
  };

  // Splits a decade's slots into the fewest prompts of up to 8 puzzles, as even as possible.
  function chunks(list) {
    var n = Math.ceil(list.length / PER_PROMPT), out = [], at = 0;
    for (var i = 0; i < n; i++) {
      var take = Math.ceil((list.length - at) / (n - i));
      out.push(list.slice(at, at + take));
      at += take;
    }
    return out;
  }

  // The parts of the decade pages the book prints.
  function eraWanted(project) {
    var w = [];
    if (project.extras.eras) w.push('intro', 'timeline', 'facts');
    if (project.extras.memories) w.push('memories');
    return w;
  }
  function eraMissing(project, decadeId) {
    var e = project.eras[decadeId] || {};
    return eraWanted(project).filter(function (k) { return (e[k] || []).length < ERA[k].min; });
  }

  // [{ kind: 'puzzles', decade, slots: [s...] } ..., { kind: 'eras' }?, { kind: 'extras' }]
  function list(project) {
    var out = [];
    P.decades(project).forEach(function (d) {
      chunks(P.slotsOf(project, d.id)).forEach(function (ss) { out.push({ kind: 'puzzles', decade: d, slots: ss }); });
    });
    if (eraWanted(project).length && P.decades(project).length) out.push({ kind: 'eras' });
    out.push({ kind: 'extras' });
    out.forEach(function (p, i) { p.no = i + 1; p.done = isDone(project, p); });
    return out;
  }

  // What the extras prompt asks for: the welcome letter and the back cover.
  function extrasWanted() { return ['welcome', 'blurb']; }

  function hasExtra(project, k) {
    var ai = project.ai;
    if (k === 'blurb') return !!ai.blurb.trim();
    return ai[k].length > 0;
  }

  function isDone(project, p) {
    if (p.kind === 'puzzles') return !CX.puzzles.missing(project, p.slots).length;
    if (p.kind === 'eras') return P.decades(project).every(function (d) { return !eraMissing(project, d.id).length; });
    return extrasWanted(project).every(function (k) { return hasExtra(project, k); });
  }

  // The first prompt that still needs a reply (or the last one when everything is done).
  function next(project) {
    var l = list(project);
    for (var i = 0; i < l.length; i++) if (!l[i].done) return i;
    return l.length - 1;
  }

  function about(project) {
    var b = project.book, a = P.audience(b.audience), c = P.country(b.country);
    var L = [];
    L.push('The book is a large-print nostalgia word search book about ' + P.span(project) + '.');
    L.push('The readers are ' + a.who + '.');
    L.push(c.where ? 'They grew up in ' + c.where + ': use the ' + c.adj + ' music, TV, brands, foods and everyday life of those years (things that were famous everywhere are welcome too).'
      : 'Readers live all over the world: prefer things that were famous in many countries.');
    return L.join(' ');
  }

  function common(project) {
    var c = P.country(project.book.country);
    return [
      '- Keep it upbeat and kind: no wars, disasters, crimes, illness or deaths.',
      '- Use ' + c.spelling + ' spelling.'
    ];
  }

  function puzzlePrompt(project, p) {
    var pl = project.plan, d = p.decade, need = pl.words + P.SPARE;
    var todo = CX.puzzles.missing(project, p.slots);
    if (!todo.length) todo = p.slots;
    // the slots grouped by theme: "1950s – Music & Dance: 2 puzzles"
    var groups = [];
    todo.forEach(function (s) {
      var g = groups.filter(function (x) { return x.slot.theme.id === s.theme.id; })[0];
      if (g) g.n++; else groups.push({ slot: s, n: 1 });
    });
    var L = [];
    L.push('You are writing a nostalgia word search book. ' + about(project));
    L.push('');
    L.push('Write ' + (todo.length === 1 ? 'one word search puzzle' : todo.length + ' word search puzzles') + ' about the ' + d.id + ' (the years ' + d.year + ' to ' + (d.year + 9) + '):');
    groups.forEach(function (g) {
      L.push('- PUZZLE: ' + g.slot.group + ' — ' + (g.n === 1 ? '1 puzzle' : g.n + ' puzzles') + ' about ' + g.slot.theme.guide + ' in the ' + d.id + '.' + (g.n > 1 ? ' Give each puzzle its own topic within the theme.' : ''));
    });
    L.push('');
    L.push('Each puzzle has:');
    L.push('- TITLE: a warm, catchy title of 2 to 5 words (for example "Saturday at the Drive-In").');
    L.push('- REMEMBER: 2 or 3 short sentences that start with "Remember when" and bring the topic back to life: the sights, sounds and small moments. Under 55 words, speaking to the reader as "you".');
    L.push('- WORDS: exactly ' + need + ' words or short names that belong to the topic and were well known in the ' + d.id + '.');
    L.push('');
    L.push('Rules for the words:');
    L.push('- Each word or name is ' + CX.grid.MIN_LEN + ' to ' + Math.min(pl.size, 12) + ' letters long, not counting spaces. Short names of two words are fine (POODLE SKIRT, HULA HOOP).');
    L.push('- Letters only: no numbers or symbols. Spell numbers out (SEVEN UP, not 7 UP).');
    L.push('- No word may appear inside another word of the same puzzle (not CAR and CARHOP), and no word may be repeated.');
    L.push('- Things people remember fondly: songs, stars, shows, toys, foods, brands, places, sayings and everyday things of the ' + d.id + '. Only real things from those years.');
    L.push('- Mix easy, familiar words with a few that make people smile and say "I had forgotten about that!"');
    common(project).forEach(function (l) { L.push(l); });
    L.push('- Write the words in CAPITAL LETTERS, separated by commas.');
    var old = [];
    P.slotsOf(project, d.id).forEach(function (s) { var z = CX.puzzles.get(project, s.id); if (z) old.push(z.t); });
    if (old.length) {
      L.push('- Do not repeat these puzzle topics, which are already in the book:');
      old.forEach(function (t) { L.push('  * ' + t); });
    }
    L.push('');
    L.push('Reply with one code block in exactly this format, a blank line between puzzles:');
    L.push('');
    L.push('PUZZLE: ' + todo[0].group);
    L.push('TITLE: The puzzle title');
    L.push('REMEMBER: Remember when ... Two or three short sentences.');
    L.push('WORDS: FIRST WORD, SECOND WORD, THIRD WORD, ...');
    if (todo.length > 1) {
      L.push('');
      L.push('Start every puzzle with its own PUZZLE: line, using the theme names above.');
    }
    return L.join('\n');
  }

  function erasPrompt(project) {
    var w = eraWanted(project);
    var todo = P.decades(project).filter(function (d) { return eraMissing(project, d.id).length; });
    if (!todo.length) todo = P.decades(project);
    var L = [];
    L.push('You are writing the decade pages of a nostalgia word search book. ' + about(project));
    L.push('');
    L.push('For each decade below, write:');
    if (w.indexOf('intro') !== -1) {
      L.push('- INTRO: 2 short, warm paragraphs (about 90 words in all) that take the reader back to the decade: its sights, sounds and everyday moments. Speak to the reader as "you".');
      L.push('- AT A GLANCE: 8 happy or remarkable moments of the decade in time order, one per line, each starting with its year (for example "1955: ..."), under 15 words each.');
      L.push('- DID YOU KNOW: 5 surprising, true fun facts about everyday life in the decade, one sentence each.');
    }
    if (w.indexOf('memories') !== -1) L.push('- MEMORY PROMPTS: 4 questions that invite the reader to write down their own memories of the decade (for example a favorite song, a first car or a family tradition). One sentence each, and kind to someone who was only a child then.');
    L.push('');
    L.push('Decades: ' + todo.map(function (d) { return d.id; }).join(', ') + '.');
    L.push('');
    L.push('Rules:');
    L.push('- Use only well-known, well-established facts that are easy to check, with the right years.');
    common(project).forEach(function (l) { L.push(l); });
    L.push('');
    L.push('Reply with one code block in exactly this format, every decade in turn:');
    L.push('');
    L.push('DECADE: ' + todo[0].id);
    if (w.indexOf('intro') !== -1) {
      L.push('INTRO:');
      L.push('First paragraph.');
      L.push('Second paragraph.');
      L.push('AT A GLANCE:');
      L.push('- ' + todo[0].year + ': A happy moment.');
      L.push('- ' + (todo[0].year + 3) + ': Another moment.');
      L.push('DID YOU KNOW:');
      L.push('- A fun fact.');
    }
    if (w.indexOf('memories') !== -1) {
      L.push('MEMORY PROMPTS:');
      L.push('- A question about the reader’s own memories?');
    }
    if (todo.length > 1) {
      L.push('');
      L.push('DECADE: ' + todo[1].id);
      L.push('...');
    }
    return L.join('\n');
  }

  function extrasPrompt(project) {
    var L = [];
    L.push('You are writing parts of a nostalgia word search book. ' + about(project));
    L.push('');
    L.push('Write these parts:');
    L.push('- WELCOME: a warm welcome letter to the reader, 3 short paragraphs (about 140 words in all). Invite them on a trip down memory lane through ' + P.span(project) + ': every puzzle starts with a little memory, and the words hidden in the grid bring back the songs, shows, treats and everyday moments of those years. Invite them to share the stories the puzzles bring back with family and friends.');
    L.push('- BACK COVER: a back-cover description of the book, about 70 words, warm and inviting. Do not invent a number of puzzles.');
    L.push('');
    L.push('Rules:');
    common(project).forEach(function (l) { L.push(l); });
    L.push('');
    L.push('Reply with one code block in exactly this format:');
    L.push('');
    L.push('WELCOME:');
    L.push('First paragraph.');
    L.push('Second paragraph.');
    L.push('Third paragraph.');
    L.push('');
    L.push('BACK COVER:');
    L.push('The description.');
    return L.join('\n');
  }

  function text(project, p) {
    if (p.kind === 'extras') return extrasPrompt(project);
    if (p.kind === 'eras') return erasPrompt(project);
    return puzzlePrompt(project, p);
  }

  function label(p) {
    if (p.kind === 'extras') return 'Welcome letter and back cover';
    if (p.kind === 'eras') return 'Decade pages';
    return p.decade.id + ': ' + p.slots.map(function (s) { return s.theme.title + (s.k > 1 || p.slots.some(function (o) { return o !== s && o.theme.id === s.theme.id; }) ? ' ' + s.k : ''); }).join(', ');
  }

  CX.prompts = {
    PER_PROMPT: PER_PROMPT, ERA: ERA, chunks: chunks, list: list, next: next, text: text, label: label, isDone: isDone,
    extrasWanted: extrasWanted, hasExtra: hasExtra, eraWanted: eraWanted, eraMissing: eraMissing
  };
})(typeof window !== 'undefined' ? window : globalThis);
