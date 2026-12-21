/*
 * The app: a header switch between the book pages (five steps) and the cover, each with its own
 * sidebar and preview. The quotes come from the library or an AI chat, the app makes the answers
 * in the background (ui/pool.js), and an AI chat writes the clues. Nothing is kept in the browser:
 * the work lives in the open tab until it is saved to a project file. Each step body is rebuilt
 * only when its structure changes, so typing never loses focus.
 */
(function (root) {
  'use strict';
  var CX = root.CX, U = CX.util, P = CX.plan, X = CX.acrostic, C = CX.content, dom = CX.dom, h = dom.h;
  var CHATGPT = 'https://chatgpt.com/';

  var state = { p: null, mode: 'book', open: 1, printPages: 0, busy: false, otherCount: false, making: null, coverGroup: 'all', dpi: 300, selQ: null, resQ: null, resC: null, lastBook: null };
  var live = [];          // small updaters for the open step (derived text that follows typing)
  var thumbs = {};        // cover template thumbnails (SVG)

  var refresh = dom.debounce(renderPreview, 220);

  // rebuild: rebuild the open step's body (after a choice that changes what it shows)
  function changed(rebuild) {
    live.forEach(function (f) { f(); });
    renderHeads();
    if (rebuild) renderBody();
    refresh();
  }

  // ---------- small form pieces ----------
  function field(label, control, hint, id) {
    return h('div', { class: 'field' }, [h('label', { for: id }, label), control, hint ? h('div', { class: 'hint' }, hint) : null]);
  }
  function select(id, options, value, onchange) {
    var s = h('select', { class: 'input', id: id });
    options.forEach(function (o) { s.appendChild(h('option', { value: o.v, selected: String(o.v) === String(value) }, o.t)); });
    s.addEventListener('change', function () { onchange(s.value); });
    return s;
  }
  function check(label, small, checked, onchange) {
    var i = h('input', { type: 'checkbox', checked: !!checked });
    i.addEventListener('change', function () { onchange(i.checked); });
    return h('label', { class: 'check' }, [i, h('span', null, [label, small ? h('small', null, small) : null])]);
  }
  function radio(name, label, small, checked, onchange) {
    var i = h('input', { type: 'radio', name: name, checked: !!checked });
    i.addEventListener('change', function () { if (i.checked) onchange(); });
    return h('label', { class: 'radio card' + (checked ? ' on' : '') }, [i, h('span', null, [h('b', null, label), small ? h('small', null, small) : null])]);
  }
  function next(n, label) {
    return h('div', { class: 'actions' }, h('button', { type: 'button', class: 'btn btn-primary', onclick: function () { openStep(n); } }, label + ' →'));
  }
  function msg(kind, title, items) {
    return h('div', { class: 'msg ' + kind }, [h('div', null, title), items && items.length ? h('ul', null, items.map(function (t) { return h('li', null, t); })) : null]);
  }
  function pzName(x) { return 'Puzzle ' + x.no; }
  function short(list) { return list.length > 8 ? list.slice(0, 8).join(', ') + ' and ' + (list.length - 8) + ' more' : list.join(', '); }

  // ---------- step 1: the book ----------
  function body1() {
    var p = state.p, pl = p.plan, b = p.book;
    var out = [h('p', { class: 'lead' }, 'How many acrostics does the book hold, what are its quotes about, and what is it called?')];
    var other = state.otherCount || P.COUNTS.indexOf(pl.count) === -1;
    out.push(h('div', { class: 'field' }, [h('div', { class: 'field-label' }, 'How many puzzles?'), h('div', { class: 'cards four' }, P.COUNTS.map(function (n) {
      return radio('count', String(n), n === 100 ? 'The usual size' : null, !other && pl.count === n, function () { setCount(n); });
    }).concat([radio('count', 'Other', P.MIN_COUNT + ' to ' + P.MAX_COUNT, other, function () { setCount(pl.count, true); })])), h('div', { class: 'hint' }, 'One puzzle a page, with hints and solutions at the back.')]));
    if (other) {
      var cnt = h('input', { class: 'input', id: 'fCount', type: 'number', min: P.MIN_COUNT, max: P.MAX_COUNT, value: pl.count });
      cnt.addEventListener('change', function () { setCount(+cnt.value, true); });
      out.push(field('Number of puzzles', cnt, null, 'fCount'));
    }
    var th = P.theme(pl.theme);
    out.push(field('What the quotes are about', select('fTheme', P.THEMES.map(function (t) { return { v: t.id, t: t.title + ' – ' + t.sub }; }), pl.theme, function (v) { pl.theme = v; changed(true); }),
      (th.lib.length ? 'The app has ready-made quotes for this theme (step 2), and ChatGPT can write more.' : 'ChatGPT chooses the quotes in step 2.') + ' The first letters of the answers spell who said each quote.', 'fTheme'));
    if (pl.theme === 'custom') {
      var own = h('textarea', { class: 'textarea short', id: 'fOwn', rows: 2, maxlength: 300, placeholder: 'For example: quotes about gardens and gardening, by famous people of the past' });
      own.value = pl.customTheme;
      own.addEventListener('input', function () { pl.customTheme = own.value; changed(); });
      out.push(field('Your theme', own, 'The prompts in step 2 ask ChatGPT for quotes on this theme.', 'fOwn'));
    }

    out.push(h('h3', { class: 'sub-head' }, 'Title and author'));
    var title = h('input', { class: 'input', id: 'fTitle', value: b.title, maxlength: 140 });
    title.addEventListener('input', function () { b.title = title.value; changed(); });
    var ideas = h('div', { class: 'chips ideas' });
    var sub = h('textarea', { class: 'textarea short', id: 'fSub', rows: 2, maxlength: 220 });
    sub.value = b.subtitle;
    sub.addEventListener('input', function () { b.subtitle = sub.value; changed(); });
    var author = h('input', { class: 'input', id: 'fAuthor', value: b.author, maxlength: 80, placeholder: 'For example: Quiet Page Press' });
    author.addEventListener('input', function () { b.author = author.value; changed(); });
    live.push(function () {
      title.placeholder = P.titleIdeas(p)[0];
      sub.placeholder = P.subtitleIdea(p, true);
      ideas.innerHTML = '';
      P.titleIdeas(p).forEach(function (t) {
        ideas.appendChild(h('button', { type: 'button', class: 'chip-btn small', onclick: function () { b.title = t; title.value = t; changed(); } }, t));
      });
    });
    live[live.length - 1]();
    out.push(h('div', { class: 'field' }, [h('label', { for: 'fTitle' }, 'Book title'), title, h('div', { class: 'hint' }, 'Leave it empty to use the gray text, or click an idea. “Acrostic” and “quote puzzles” are what buyers search for.'), ideas]));
    out.push(field('Subtitle', sub, 'Leave it empty to use the gray text: it says what the book really has, so buyers get what the cover promises.', 'fSub'));
    out.push(field(h('span', null, ['Pen name ', h('span', { class: 'req' }, '*')]), author, 'Printed on the cover and the title page.', 'fAuthor'));
    out.push(next(2, 'Next: the quotes'));
    return out;
  }

  function setCount(n, other) {
    state.p.plan.count = P.validCount(n) || U.clamp(Math.round(+n) || 100, P.MIN_COUNT, P.MAX_COUNT);
    state.otherCount = !!other;
    changed(true);
  }

  // ---------- step 2: the quotes ----------
  function body2() {
    var p = state.p, pl = p.plan, out = [h('p', { class: 'lead' }, 'Every puzzle hides a quote. Take them from the app\'s library, or have ChatGPT choose them. The app checks that each one can make a puzzle.')];
    var levels = [{ id: 'mixed', label: 'Mixed', help: 'Easy first, then harder, each level with its own opening page.' }].concat(X.LEVELS);
    out.push(h('div', { class: 'field' }, [h('div', { class: 'field-label' }, 'Level'), h('div', { class: 'cards' }, levels.map(function (l) {
      return radio('level', l.label, l.help, pl.level === l.id, function () { pl.level = l.id; changed(true); });
    })), h('div', { class: 'hint' }, 'The level sets how long the quotes are and how common the answer words. Choose it before the quotes: the prompts ask for quotes of the right length.')]));
    if (pl.level === 'mixed') out.push(mixField(pl));
    var r = P.room(p);
    out.push(h('p', { class: 'derived' }, 'On this page size' + (P.largePrint(p) ? ' in large print' : '') + ', a puzzle holds up to ' + r.clues + ' clues and a quote of up to ' + r.letters + ' letters (fewer letters with more clues). Page size and large print are in step 4: choose them before the quotes, because large print holds fewer clues.'));

    // the app's own library
    var lib = C.libraryAll(p).length;
    if (lib) {
      var c0 = P.counts(p), left = C.libraryPool(p).length;
      out.push(h('div', { class: 'prompt-panel library' }, [
        h('div', { class: 'pn-title' }, h('b', null, 'Quick start: the app\'s quote library')),
        h('p', { class: 'pn-note' }, lib + ' famous lines for this theme from public-domain books, poems, speeches and the King James Bible, each one checked to make a puzzle. ' +
          (c0.empty ? 'One click fills the ' + U.plural(c0.empty, 'empty puzzle') + ' with quotes that suit each level' + (left < c0.empty ? ' (' + left + ' are left: ChatGPT writes the rest below)' : '') + '.' : 'Every puzzle has its quote.')),
        h('div', { class: 'actions first' }, h('button', { type: 'button', class: 'btn', disabled: !c0.empty || !left, onclick: fillLibrary }, 'Fill from the library'))
      ]));
    }

    // the quote prompts
    var list = CX.prompts.quoteList(p);
    if (state.selQ == null || state.selQ >= list.length) state.selQ = CX.prompts.nextQuotes(p);
    var cur = list[state.selQ];
    out.push(h('ol', { class: 'howto' }, [
      h('li', null, ['Click ', h('b', null, 'Copy prompt'), '.']),
      h('li', null, ['Click ', h('b', null, 'Open ChatGPT'), ', paste (Ctrl+V) and press Enter.']),
      h('li', null, ['When it has finished, click ', h('b', null, 'Copy code'), ' on its reply (or select the whole reply and copy it).']),
      h('li', null, ['Paste it in the box below and click ', h('b', null, 'Add to book'), '. The app checks every quote at once.'])
    ]));
    var dots = h('div', { class: 'pn-dots' });
    list.forEach(function (pr, i) {
      dots.appendChild(h('button', {
        type: 'button', class: 'pn-dot' + (pr.done ? ' done' : '') + (i === state.selQ ? ' sel' : ''), title: CX.prompts.title(pr) + (pr.done ? ' (done)' : ''),
        'aria-label': 'Prompt ' + pr.no + (pr.done ? ', done' : ''), onclick: function () { state.selQ = i; state.resQ = null; renderBody(); }
      }, pr.done ? '✓' : String(pr.no)));
    });
    var doneN = list.filter(function (x) { return x.done; }).length;
    out.push(h('div', { class: 'pn-head' }, [h('b', null, 'Quote prompts'), h('span', { class: 'chip ' + (doneN === list.length ? 'done' : 'todo') }, doneN + ' of ' + list.length + ' done')]));
    out.push(dots);
    var panel = h('div', { class: 'prompt-panel' }), cnt = { empty: 0, misfit: 0, fine: 0 };
    cur.puzzles.forEach(function (x) { var s = P.status(p, x).state; if (s === 'empty') cnt.empty++; else if (s === 'misfit') cnt.misfit++; else cnt.fine++; });
    panel.appendChild(h('div', { class: 'pn-title' }, [h('b', null, 'Prompt ' + cur.no + ' of ' + list.length + ': ' + CX.prompts.title(cur)), cur.done ? h('span', { class: 'chip done' }, 'Done') : null]));
    panel.appendChild(h('p', { class: 'pn-note' }, cur.puzzles.length + ' puzzles: ' + [cnt.fine ? cnt.fine + ' with a good quote' : '', cnt.misfit ? cnt.misfit + ' to replace' : '', cnt.empty ? cnt.empty + ' still empty' : ''].filter(Boolean).join(', ') + '. ' +
      (cur.done ? 'Nothing to ask: every quote of these puzzles is fine.' : 'The prompt asks only for the empty ones and the ones to replace, with the reason for each.')));
    var main = function () { return CX.prompts.quotesPrompt(state.p, cur); };
    panel.appendChild(h('div', { class: 'actions first' }, [
      dom.copyButton('Copy prompt', main, cur.done ? 'btn' : 'btn btn-primary'),
      h('a', { class: 'btn', href: CHATGPT, target: '_blank', rel: 'noopener noreferrer' }, 'Open ChatGPT ↗')
    ]));
    var peek = h('details', { class: 'peek' }, [h('summary', null, 'See the prompt'), h('textarea', { class: 'textarea', readonly: true, rows: 8 })]);
    peek.addEventListener('toggle', function () { if (peek.open) peek.querySelector('textarea').value = main(); });
    panel.appendChild(peek);
    out.push(panel);
    var ta = h('textarea', { class: 'textarea paste', id: 'fPasteQ', placeholder: 'Paste ChatGPT’s whole reply here', spellcheck: 'false' });
    out.push(h('div', { class: 'field' }, [h('label', { for: 'fPasteQ' }, 'ChatGPT’s reply'), ta]));
    out.push(h('div', { class: 'actions first' }, h('button', { type: 'button', class: 'btn btn-primary', onclick: function () { addQuotes(ta.value, cur); } }, 'Add to book')));
    var res = h('div', { class: 'result' });
    if (state.resQ) res.appendChild(state.resQ);
    out.push(res);
    out.push(h('p', { class: 'hint' }, 'Claude, Gemini or Copilot work the same way. The app reads the puzzle numbers in any reply. Quotes by people who lived long ago are safest: their words are free to print.'));

    out.push(h('h3', { class: 'sub-head' }, 'Your quotes'));
    var rows = h('ul', { class: 'ch-list days-list' });
    P.puzzles(p).forEach(function (x) {
      var st = P.status(p, x), q = P.quoteOf(p, x);
      rows.appendChild(h('li', { class: st.state === 'empty' ? 'empty' : st.state === 'misfit' ? 'weak' : 'full', title: st.state === 'misfit' ? st.why : null }, [
        h('span', { class: 'no' }, String(x.no)),
        h('span', { class: 'ct' }, q ? X.clean(q.text) + ' — ' + (q.by || '?') : h('i', { class: 'muted' }, 'no quote yet')),
        h('span', { class: 'n' }, st.state === 'empty' ? '' : st.state === 'misfit' ? '✕ does not fit' : '✓'),
        h('button', { type: 'button', class: 'mini', onclick: function () { editQuote(x); } }, q ? 'Edit' : 'Type')
      ]));
    });
    out.push(rows);
    var dups = C.repeats(p);
    if (dups.length) out.push(msg('err', 'A quote is in the book more than once:', dups.slice(0, 4).map(function (r) { return '“' + r.name + '” on puzzles ' + r.nos.join(', ') + '.'; })));
    out.push(next(3, 'Next: answers and clues'));
    return out;
  }

  // The share of each level in a mixed book, with the number of puzzles it comes to.
  function mixField(pl) {
    var note = h('div', { class: 'hint' });
    function tell() {
      note.textContent = 'In percent. The book gets ' + P.levelCounts(state.p).map(function (x) { return x.n + ' ' + X.level(x.id).label.toLowerCase(); }).join(', ') + '. Put 0 to leave a level out.';
    }
    var grid = h('div', { class: 'mix three' }, X.LEVELS.map(function (l) {
      var i = h('input', { class: 'input', id: 'fMix-' + l.id, type: 'number', min: 0, max: 100, value: pl.mix[l.id] });
      i.addEventListener('change', function () {
        pl.mix[l.id] = U.clamp(Math.round(+i.value) || 0, 0, 100);
        if (!X.LEVELS.some(function (x) { return pl.mix[x.id]; })) pl.mix[l.id] = 100;
        i.value = pl.mix[l.id];
        tell(); changed();
      });
      return h('div', null, [h('label', { for: 'fMix-' + l.id }, l.label), i]);
    }));
    tell();
    return h('div', { class: 'field' }, [h('div', { class: 'field-label' }, 'How much of each level'), grid, note]);
  }

  function fillLibrary() {
    var r = C.fillFromLibrary(state.p);
    var notes = r.left.length ? [U.plural(r.left.length, 'puzzle') + ' still empty: the library has no more quotes that fit them. Write ' + (r.left.length > 1 ? 'them' : 'it') + ' with the prompts below.'] : ['Every puzzle has a quote now. Next, step 3 makes the answers.'];
    state.resQ = msg('ok', 'Filled ' + U.plural(r.filled.length, 'puzzle') + ' from the library.', notes);
    state.selQ = CX.prompts.nextQuotes(state.p);
    changed(true);
  }

  async function addQuotes(text, cur) {
    var p = state.p;
    if (!text.trim()) { state.resQ = msg('err', 'The box is empty. Paste ChatGPT’s reply into it first.'); renderBody(); return; }
    var parsed = CX.reader.readQuotes(text).quotes;
    if (!parsed.length) {
      state.resQ = msg('err', 'This does not look like a reply to a quote prompt.', ['Copy the whole reply: the Copy code button above ChatGPT’s block copies all of it.', 'Make sure you pasted the reply, not the prompt.']);
      renderBody(); return;
    }
    var again = C.rewrites(p, parsed, cur.puzzles), replace = [];
    if (again.length) {
      var one = again.length === 1;
      var pick = await dom.confirm({
        title: one ? pzName(again[0].x) + ' is already made' : 'These puzzles are already made',
        body: ['This reply brings a new quote for ' + again.slice(0, 8).map(function (r) { return pzName(r.x); }).join(', ') + (again.length > 8 ? ' and ' + (again.length - 8) + ' more' : '') + '.',
          'Replace: the puzzle takes the new quote and is made again. Keep: it stays as it is; the rest of the reply still goes in.'],
        actions: [{ label: 'Cancel', value: null }, { label: 'Keep', value: 'keep' }, { label: 'Replace', value: 'replace', primary: true }]
      });
      if (!pick) return;
      if (pick === 'replace') replace = again.map(function (r) { return r.x.id; });
    }
    var rep = C.addQuotes(p, parsed, cur.puzzles, replace), notes = [];
    if (rep.unplaced) notes.push(U.plural(rep.unplaced, 'quote') + ' in the reply did not match a puzzle of the book (the book has ' + p.plan.count + ' puzzles).');
    if (rep.kept.length && !again.length) notes.push(rep.kept.map(pzName).join(', ') + (rep.kept.length > 1 ? ' were' : ' was') + ' already made and stayed as ' + (rep.kept.length > 1 ? 'they were' : 'it was') + '.');
    if (!rep.filled.length) { state.resQ = msg('err', 'Nothing new was added.', notes.length ? notes : ['Check that you pasted the reply to this prompt.']); renderBody(); return; }
    var bad = rep.filled.filter(function (x) { return P.status(p, x).state === 'misfit'; });
    bad.slice(0, 6).forEach(function (x) { notes.push(pzName(x) + ': ' + P.status(p, x).why); });
    if (bad.length > 6) notes.push('And ' + (bad.length - 6) + ' more.');
    if (bad.length) notes.push('Copy the prompt again: it asks ChatGPT for a new quote for ' + (bad.length > 1 ? 'each of these' : 'this one') + ', with the reason.');
    var dups = C.repeats(p);
    if (dups.length) notes.push(dups.slice(0, 3).map(function (r) { return '“' + r.name + '” is on puzzles ' + r.nos.join(', '); }).join('. ') + '. Click Edit to change one.');
    state.resQ = msg(bad.length ? 'warn' : 'ok', 'Added ' + U.plural(rep.filled.length, 'quote') + (bad.length ? ': ' + (rep.filled.length - bad.length) + ' make a puzzle, ' + bad.length + ' do not.' : ', and every one makes a puzzle.'), notes);
    state.selQ = CX.prompts.nextQuotes(p);
    changed(true);
  }

  // Types or changes the quote of one puzzle, with the check shown as it is typed.
  function editQuote(x) {
    var p = state.p, q = P.quoteOf(p, x) || { text: '', by: '', work: '' }, d = { text: q.text, by: q.by, work: q.work || '', tr: q.tr || '' };
    var note = h('div', { class: 'day-facts' }), body = h('div', { class: 'pz-view' });
    var th = P.theme(p.plan.theme), ref = th.by === 'ref';
    var text = h('textarea', { class: 'textarea short', id: 'qText', rows: 4, maxlength: 400, placeholder: 'The quote, word for word' });
    text.value = d.text;
    var by = h('input', { class: 'input', id: 'qBy', maxlength: 80, value: d.by, placeholder: ref ? 'Psalm 23:1' : 'Mark Twain' });
    var work = h('input', { class: 'input', id: 'qWork', maxlength: 100, value: d.work, placeholder: ref ? '(leave empty)' : 'The Adventures of Tom Sawyer' });
    var tr = h('input', { class: 'input', id: 'qTr', maxlength: 80, value: d.tr, placeholder: 'Benjamin Jowett' });
    function tell() {
      note.innerHTML = '';
      var lines = [];
      if (!d.text.trim()) lines.push('Type the quote, then who said it.');
      else {
        var k = X.chooseKey(d.text, d.by, d.work, P.levelOf(p, x), P.room(p)), n = X.letters(d.text).length;
        if (k.fail) lines.push('✕ ' + k.why);
        else lines.push('✓ ' + n + ' letters. Key: ' + k.text.toUpperCase() + ' (' + k.n + ' clues, answers of about ' + Math.round(k.avg) + ' letters). The app makes the answers in step 3.');
      }
      note.appendChild(h('ul', null, lines.map(function (t) { return h('li', null, t); })));
    }
    [[text, 'text'], [by, 'by'], [work, 'work'], [tr, 'tr']].forEach(function (a) { a[0].addEventListener('input', function () { d[a[1]] = a[0].value; tell(); }); });
    body.appendChild(field('The quote', text, 'Word for word. Numbers in words (seven, not 7).', 'qText'));
    body.appendChild(field(ref ? 'The verse reference' : 'Who said it', by, ref ? 'The book name makes the key.' : 'The name makes the key: every letter of it must be in the quote.', 'qBy'));
    body.appendChild(field('Where it comes from', work, 'The book, poem, play or speech. Optional: the app may add it to the key when the name alone does not fit.', 'qWork'));
    if (!ref) body.appendChild(field('Translated by', tr, 'Only for a quote first written in another language: the old translation it comes from (published before 1929, translator died before 1955). It is printed with the solution.', 'qTr'));
    body.appendChild(note);
    tell();
    openModal(pzName(x) + ' · ' + X.level(P.levelOf(p, x)).label, body, [
      { label: 'Remove the quote', danger: true, run: function () { C.clearQuotes(p, [x]); changed(true); } },
      { label: 'Cancel' },
      { label: 'Save', primary: true, run: function () { C.setQuote(p, x, { text: d.text, by: d.by, work: d.work, tr: d.tr, src: 'own' }); changed(true); } }
    ]);
  }

  // ---------- step 3: answers and clues ----------
  function body3() {
    var p = state.p, out = [h('p', { class: 'lead' }, 'The app makes the answer words for every quote and proves them: their letters are exactly the letters of the quote, and their first letters spell the key. Then ChatGPT writes a clue for each word.')];
    out.push(h('h3', { class: 'sub-head' }, '1. Make the answers'));
    out.push(h('div', { class: 'make-panel', id: 'makePanel' }));
    setTimeout(renderMake, 0);

    out.push(h('h3', { class: 'sub-head' }, '2. Write the clues'));
    var list = CX.prompts.clueList(p), t = C.totals(p);
    if (!t.made) out.push(h('p', { class: 'hint' }, 'The clue prompts appear here once the answers are made.'));
    else if (!list.length) out.push(msg('ok', 'Every answer has its clue (' + t.words + ' words).', ['Click View on a puzzle below to read or change its clues.']));
    else {
      out.push(h('ol', { class: 'howto' }, [
        h('li', null, ['Click ', h('b', null, 'Copy prompt'), ', then ', h('b', null, 'Open ChatGPT'), ', paste and press Enter.']),
        h('li', null, ['Copy its whole reply, paste it in the box below and click ', h('b', null, 'Add clues'), '.']),
        h('li', null, 'Do the same for the next prompt until every word has its clue.')
      ]));
      var cur = list[0];
      var panel = h('div', { class: 'prompt-panel' });
      panel.appendChild(h('div', { class: 'pn-title' }, h('b', null, 'Clue prompt: ' + cur.words.length + ' words' + (list.length > 1 ? ' (then ' + U.plural(list.length - 1, 'more prompt') + ')' : ''))));
      panel.appendChild(h('p', { class: 'pn-note' }, (t.words - t.clued) + ' of ' + t.words + ' answer words still need a clue. Each clue fits one line on the page (' + P.room(p).clueChars + ' characters at most).'));
      var main = function () { return CX.prompts.cluesPrompt(state.p, CX.prompts.clueList(state.p)[0] || cur); };
      panel.appendChild(h('div', { class: 'actions first' }, [
        dom.copyButton('Copy prompt', main, 'btn btn-primary'),
        h('a', { class: 'btn', href: CHATGPT, target: '_blank', rel: 'noopener noreferrer' }, 'Open ChatGPT ↗')
      ]));
      var peek = h('details', { class: 'peek' }, [h('summary', null, 'See the prompt'), h('textarea', { class: 'textarea', readonly: true, rows: 8 })]);
      peek.addEventListener('toggle', function () { if (peek.open) peek.querySelector('textarea').value = main(); });
      panel.appendChild(peek);
      out.push(panel);
    }
    if (t.made) {
      var ta = h('textarea', { class: 'textarea paste', id: 'fPasteC', placeholder: 'Paste ChatGPT’s whole reply here (WORD: clue, one a line)', spellcheck: 'false' });
      out.push(h('div', { class: 'field' }, [h('label', { for: 'fPasteC' }, 'ChatGPT’s reply'), ta]));
      out.push(h('div', { class: 'actions first' }, [
        h('button', { type: 'button', class: 'btn btn-primary', onclick: function () { addClues(ta.value); } }, 'Add clues'),
        t.clued ? dom.copyButton('Copy check prompt', function () { return CX.prompts.checkCluesPrompt(state.p, C.allWords(state.p).filter(function (w) { return P.clueOf(state.p, w.word); })); }, 'btn') : null
      ]));
      var res = h('div', { class: 'result' });
      if (state.resC) res.appendChild(state.resC);
      out.push(res);
      if (t.clued) out.push(h('p', { class: 'hint' }, 'The check prompt sends every clue back to ChatGPT to look for slips (a clue that gives the answer away, or does not match its form). Paste its reply above: the corrected clues replace the old ones.'));
    }

    out.push(h('h3', { class: 'sub-head' }, 'Your puzzles'));
    var ul = h('ul', { class: 'ch-list pz-list', id: 'pzList' });
    out.push(ul);
    setTimeout(renderList, 0);
    out.push(next(4, 'Next: pages and print'));
    return out;
  }

  var STATE_TEXT = { empty: 'no quote', misfit: 'quote does not fit', todo: 'to make', old: 'to make again', clues: 'clues to write', ok: '✓ ready' };
  function renderList() {
    var ul = document.getElementById('pzList');
    if (!ul) return;
    var p = state.p;
    ul.innerHTML = '';
    P.puzzles(p).forEach(function (x) {
      var st = P.status(p, x), d = st.d, lv = X.level(d ? d.level : P.levelOf(p, x));
      ul.appendChild(h('li', { class: st.state === 'ok' ? 'full' : st.state === 'old' || st.state === 'clues' ? 'old' : 'empty' }, [
        h('span', { class: 'no' }, String(x.no)),
        h('span', null, [lv.label, ' ', h('span', { class: 'meta' }, d ? '· key ' + d.keyText.toUpperCase() + ' · ' + d.words.length + ' clues' : '')]),
        h('span', { class: 'n' }, st.state === 'clues' ? st.missing.length + ' clues to write' : STATE_TEXT[st.state]),
        d ? h('button', { type: 'button', class: 'mini', onclick: function () { viewPuzzle(x); } }, 'View') : h('span')
      ]));
    });
  }

  // The make panel: what is done, the button, and the progress while making.
  function renderMake() {
    var panel = document.getElementById('makePanel');
    if (!panel) return;
    var p = state.p, c = P.counts(p), todo = P.todo(p), mk = state.making, done = c.ok + c.clues;
    panel.innerHTML = '';
    panel.appendChild(h('div', { class: 'pn-head' }, [h('b', null, 'Answers'), h('span', { class: 'chip ' + (todo.length || !done ? 'todo' : 'done') }, done + ' of ' + p.plan.count + ' made')]));
    if (mk) {
      panel.appendChild(h('div', { class: 'progress' }, h('span', { style: 'width:' + Math.round(mk.done / Math.max(1, mk.total) * 100) + '%' })));
      panel.appendChild(h('p', { class: 'progress-label' }, mk.phase === 'variety'
        ? 'Giving puzzles that share an answer word different words, so the book does not repeat itself (' + Math.min(mk.done, mk.total) + ' of ' + mk.total + ')…'
        : 'Making puzzle ' + Math.min(mk.done + 1, mk.total) + ' of ' + mk.total + '…'));
      panel.appendChild(h('div', { class: 'actions first' }, h('button', { type: 'button', class: 'btn', onclick: function () { mk.halt(); } }, 'Stop')));
      return;
    }
    var waiting = c.empty + c.misfit;
    if (waiting) panel.appendChild(h('p', { class: 'hint' }, U.plural(waiting, 'puzzle') + ' still need' + (waiting === 1 ? 's' : '') + ' a quote that fits (step 2). The app makes the others now and those later.'));
    if (c.old) panel.appendChild(h('p', { class: 'hint' }, U.plural(c.old, 'puzzle was', 'puzzles were') + ' made for another quote, level or page size, and will be made again.'));
    if (!todo.length) panel.appendChild(h('p', { class: 'hint' }, done ? 'The answers of every puzzle with a quote are made. Click View to see a puzzle and its clues.' : 'Add quotes in step 2 first.'));
    else panel.appendChild(h('p', { class: 'hint' }, 'About ' + estimateTime(todo.length) + '. You can look through the book on the right while the app works.'));
    var rep = todo.length ? [] : P.repeatedWords(p);
    if (rep.length) panel.appendChild(h('p', { class: 'hint' }, U.plural(rep.length, 'answer word is', 'answer words are') + ' in more than one puzzle (' + rep.slice(0, 5).join(', ') + (rep.length > 5 ? '…' : '') + '). “Vary the answers” gives those puzzles other words; the new words need clues.'));
    panel.appendChild(h('div', { class: 'actions first' }, [
      h('button', { type: 'button', class: 'btn btn-primary', disabled: !todo.length, onclick: makeAll }, todo.length ? 'Make ' + U.plural(todo.length, 'puzzle') : 'All answers are made'),
      rep.length ? h('button', { type: 'button', class: 'btn', onclick: function () { varyAll(); } }, 'Vary the answers') : null
    ]));
    panel.appendChild(h('p', { class: 'hint small' }, 'Your book has its own random start, so its answer words are not in anyone else’s book.'));
  }

  function estimateTime(n) {
    // the answers in parallel, then the variety pass one puzzle at a time (about 0.75 s a puzzle)
    var s = Math.ceil(n * 0.6 / Math.max(1, Math.min(6, (navigator.hardwareConcurrency || 4) - 1)) + n * 0.75 + 2);
    return s < 60 ? Math.max(5, Math.ceil(s / 5) * 5) + ' seconds' : Math.ceil(s / 60) + ' minutes';
  }

  // The variety pass on the whole book (for a book made before, or after changes by hand).
  async function varyAll() {
    if (state.making) return;
    var p = state.p, xs = P.puzzles(p).filter(function (x) { return p.puzzles[x.id]; });
    var crew = CX.pool.crew(1), mk = state.making = { phase: 'variety', done: 0, total: xs.length * P.VARIETY_PASSES, halt: function () { mk.stop = true; crew.end(); } }, shown = 0, changedN = 0;
    renderMake(); renderHeads();
    try {
      for (var pass = 0; pass < P.VARIETY_PASSES && !mk.stop; pass++) {
        for (var k = 0; k < xs.length && !mk.stop; k++) {
          mk.done++;
          if (P.crowded(p, [xs[k]]).length) {
            var made = await crew.make(P.varietyJob(p, xs[k]));
            if (mk.stop || state.p !== p) return;
            if (P.keepVariety(p, xs[k], made)) changedN++;
          }
          if (Date.now() - shown > 120) { shown = Date.now(); renderMake(); }
        }
      }
    } catch (e) {
      dom.toast('The answers could not be changed: ' + e.message);
    } finally {
      crew.end();
      if (state.making === mk) state.making = null;
    }
    if (state.p !== p) return;
    var left = P.repeatedWords(p).length;
    dom.toast(U.plural(changedN, 'puzzle') + ' got other words. ' + (left ? U.plural(left, 'word is', 'words are') + ' still in two puzzles: no other words fit those quotes.' : 'No answer word is repeated now.'));
    changed(true);
  }

  async function makeAll() {
    if (state.making) return;
    var p = state.p, todo = P.todo(p);
    if (!todo.length) return;
    var crew = CX.pool.crew(todo.length), mk = state.making = { done: 0, total: todo.length, halt: function () { mk.stop = true; crew.end(); } };
    renderMake(); renderHeads();
    var failed = [], at = 0, shown = 0, last = Date.now();
    async function worker() {
      while (at < todo.length && !mk.stop) {
        var x = todo[at++], prev = p.puzzles[x.id], ver = prev ? (prev.ver || 0) + 1 : 0, sp = P.spec(p, x), pz = null, first = P.firstTry(p, x);
        for (var t = 0; t < P.TRIES && !pz && !mk.stop; t++) {
          var made = await crew.make(P.job(p, x, ver, first + t));
          // stopped, or another book was opened meanwhile
          if (mk.stop || state.p !== p) return;
          pz = P.keep(p, x, made, ver, sp);
        }
        if (mk.stop) return;
        if (!pz) { failed.push(x.no); P.failed(p, x); }
        mk.done++;
        if (Date.now() - shown > 120) { shown = Date.now(); renderMake(); }
        if (Date.now() - last > 1500) { last = Date.now(); renderList(); renderHeads(); refresh(); }
      }
    }
    try {
      var all = [];
      for (var i = 0; i < crew.size; i++) all.push(worker());
      await Promise.all(all);
      // variety: the puzzles just made that share an answer with another are made again, one at a
      // time in book order, avoiding the other puzzles' answers (see plan.js)
      var fresh = todo.filter(function (x) { return p.puzzles[x.id] && failed.indexOf(x.no) < 0; });
      if (!mk.stop && P.crowded(p, fresh).length) {
        mk.phase = 'variety'; mk.done = 0; mk.total = fresh.length * P.VARIETY_PASSES; renderMake();
        for (var pass = 0; pass < P.VARIETY_PASSES && !mk.stop; pass++) {
          for (var k = 0; k < fresh.length && !mk.stop; k++) {
            var y = fresh[k];
            mk.done++;
            if (P.crowded(p, [y]).length) {
              var again = await crew.make(P.varietyJob(p, y));
              if (mk.stop || state.p !== p) return;
              P.keepVariety(p, y, again);
            }
            if (Date.now() - shown > 120) { shown = Date.now(); renderMake(); }
          }
        }
      }
    } catch (e) {
      dom.toast('The puzzles could not be made: ' + e.message);
    } finally {
      crew.end();
      if (state.making === mk) state.making = null;
    }
    if (state.p !== p) return;
    var made = mk.done - failed.length;
    if (failed.length) {
      var stuck = P.puzzles(p).filter(function (x) { return failed.indexOf(x.no) >= 0 && CX.prompts.stuck(p, x); });
      state.resC = msg('warn', 'Puzzle ' + short(failed) + (failed.length > 1 ? ' were' : ' was') + ' not made this time.', stuck.length
        ? ['Some quotes leave the app very few words to choose from. The quote prompt in step 2 now asks ChatGPT for a new quote for ' + short(stuck.map(function (x) { return x.no; })) + ': copy it, paste the reply, then come back here.']
        : ['Click the button again: the app tries other words. A quote that still fails after a few clicks goes back to step 2, where the quote prompt asks for a new one.']);
    }
    dom.toast(mk.stop ? 'Stopped. ' + U.plural(made, 'puzzle') + ' made; click the button again to go on.' : U.plural(made, 'puzzle') + ' made and checked.' + (failed.length ? ' ' + failed.length + ' not made: click again.' : ''));
    changed(true);
  }
  function stopMaking() { if (state.making) state.making.halt(); }

  function addClues(text) {
    var p = state.p;
    if (!text.trim()) { state.resC = msg('err', 'The box is empty. Paste ChatGPT’s reply into it first.'); renderBody(); return; }
    var parsed = CX.reader.readClues(text);
    if (!parsed.length) { state.resC = msg('err', 'This does not look like a reply to the clue prompt.', ['Each line should read WORD: clue.', 'Make sure you pasted the reply, not the prompt.']); renderBody(); return; }
    var r = C.addClues(p, parsed), notes = [], still = C.wordsToClue(p).length;
    r.bad.slice(0, 8).forEach(function (b) { notes.push(b.word + ': ' + b.why + (b.clue ? ' (“' + b.clue + '”)' : '') + '. Not added.'); });
    if (r.bad.length > 8) notes.push('And ' + (r.bad.length - 8) + ' more not added.');
    if (r.unknown.length) notes.push(U.plural(r.unknown.length, 'word') + ' in the reply ' + (r.unknown.length > 1 ? 'are' : 'is') + ' not an answer of this book: ' + short(r.unknown) + '.');
    if (still) notes.push(U.plural(still, 'word') + ' still need a clue: copy the prompt again, it asks only for those.');
    state.resC = msg(r.bad.length || !r.added.length ? 'warn' : 'ok', r.added.length ? 'Added ' + U.plural(r.added.length, 'clue') + '.' : 'No clue was added.', notes);
    changed(true);
  }

  // ---------- one puzzle: its key, answers and clues ----------
  function viewPuzzle(x) {
    var p = state.p, body = h('div', { class: 'pz-view' }), facts = h('ul', { class: 'pz-facts' }), rows = h('div', { class: 'rung-edit' }), max = P.room(p).clueChars;
    function draw() {
      var d = p.puzzles[x.id];
      if (!d) return;
      facts.innerHTML = '';
      [
        '“' + X.clean(d.text) + '” — ' + d.by + (d.work ? ', ' + d.work : ''),
        X.level(d.level).label + ' · ' + X.letters(d.text).length + ' letters · key ' + d.keyText.toUpperCase() + ' (' + CX.layout.keyWhat(d) + ') · ' + d.words.length + ' answers, proved: they use exactly the letters of the quote.'
      ].forEach(function (t) { facts.appendChild(h('li', null, t)); });
      rows.innerHTML = '';
      d.words.forEach(function (w, i) {
        var note = h('div', { class: 'add-err' }), inp = h('input', { class: 'input', maxlength: 120, value: P.clueOf(p, w), placeholder: 'The clue for ' + w, 'aria-label': 'Clue for ' + w });
        function tell() { var why = inp.value.trim() ? C.clueProblem(w, inp.value, max) : 'no clue yet'; note.textContent = why ? '⚠ ' + why : ''; }
        inp.addEventListener('input', function () { C.setClue(p, w, inp.value); tell(); changed(); });
        tell();
        rows.appendChild(h('div', { class: 'rung-row with-clue' }, [h('span', { class: 'rung-no' }, X.label(i)), h('b', null, w + ' (' + w.length + ')'), h('div', null, [inp, note])]));
      });
    }
    draw();
    body.appendChild(facts);
    body.appendChild(h('p', { class: 'hint' }, 'A word keeps its clue in every puzzle it is in. Changing a clue here changes it there too.'));
    body.appendChild(rows);
    openModal(pzName(x), body, [
      { label: 'New answers', keep: true, run: async function () {
        var bt = this, d = p.puzzles[x.id], ver = (d.ver || 0) + 1, sp = P.spec(p, x), crew = CX.pool.crew(1), pz = null;
        if (state.making) { dom.toast('Wait until the puzzles are made.'); return; }
        bt.disabled = true; bt.textContent = 'Making…';
        // the first tries avoid the other puzzles' answers; the last ones take any words
        var others = Object.keys(P.otherWords(p, x)).sort();
        for (var t = 0; t < 4 && !pz; t++) { var j = P.job(p, x, ver, t); if (t < 2) j.avoid = others; pz = P.keep(p, x, await crew.make(j), ver, sp); }
        crew.end();
        bt.disabled = false; bt.textContent = 'New answers';
        if (state.p !== p) return;
        if (!pz) { dom.toast('No other answers this time: try again.'); return; }
        draw(); renderList(); renderMake(); changed(); dom.toast(pzName(x) + ': new answers. Words without a clue need the clue prompt.');
      } },
      { label: 'Show the page', keep: true, run: function () { var n = state.lastBook && state.lastBook.refs && state.lastBook.pagesOf && state.lastBook.pagesOf[x.id]; if (n) CX.preview.goTo(n); } },
      { label: 'Close', primary: true }
    ], function () { changed(true); });
  }

  function openModal(title, bodyEl, actions, onClose) {
    var back = document.getElementById('modal'), prev = document.activeElement;
    document.getElementById('modalTitle').textContent = title;
    var body = document.getElementById('modalBody');
    body.innerHTML = '';
    body.appendChild(bodyEl);
    var acts = document.getElementById('modalActions');
    acts.innerHTML = '';
    function close() { back.hidden = true; back.classList.remove('wide'); document.removeEventListener('keydown', onKey, true); if (onClose) onClose(); if (prev && prev.focus && document.contains(prev)) prev.focus(); }
    function onKey(e) { if (e.key === 'Escape') { e.preventDefault(); close(); } }
    actions.forEach(function (a) {
      var b = h('button', { type: 'button', class: a.primary ? 'btn btn-primary' : 'btn' + (a.danger ? ' danger-text' : '') }, a.label);
      b.addEventListener('click', function () { if (a.run) a.run.call(b); if (!a.keep) close(); });
      acts.appendChild(b);
    });
    document.addEventListener('keydown', onKey, true);
    back.classList.add('wide');
    back.hidden = false;
    acts.lastChild.focus();
  }

  // ---------- step 4: pages and print ----------
  function body4() {
    var p = state.p, b = p.book, pl = p.plan, t = p.text;
    var out = [h('p', { class: 'lead' }, 'The page size and print, the extra pages, and the words around the puzzles.')];
    out.push(field('Page size', select('fTrim', CX.kdp.TRIMS.map(function (x) { return { v: x.id, t: x.label + ' – ' + x.hint }; }), b.trim, function (v) { b.trim = v; changed(true); }),
      'Acrostics need room: 8.5 x 11 in holds the longest quotes and the biggest squares. A smaller page holds shorter quotes only.', 'fTrim'));
    out.push(field('Text size', select('fPrint', Object.keys(CX.layout.PRINT).map(function (k) { return { v: k, t: CX.layout.PRINT[k].label }; }), b.print, function (v) { b.print = v; changed(true); }),
      b.print === 'large' ? 'Large print: the clues and the key are 16 pt, and the squares are bigger. A puzzle holds fewer clues, so the quotes are shorter.' : 'For the clues, the rules and the notes.', 'fPrint'));
    var r = P.room(p);
    out.push(h('p', { class: 'derived' }, 'A puzzle holds up to ' + r.clues + ' clues and a quote of up to ' + r.letters + ' letters at these settings. Quotes that no longer fit show in step 2.'));
    out.push(field('Paper', select('fPaper', CX.kdp.PAPERS.map(function (x) { return { v: x.id, t: x.label }; }), b.paper, function (v) { b.paper = v; changed(); }), null, 'fPaper'));
    function extra(key, label, small) { return check(label, small, pl[key], function (v) { pl[key] = v; changed(); }); }
    out.push(h('div', { class: 'field' }, [h('div', { class: 'field-label' }, 'Pages in the book'), h('div', { class: 'stack' }, [
      extra('hints', 'Hints, two levels', 'One letter of every answer, then a second one: help without the full solution'),
      extra('owner', 'This book belongs to', 'A page for a name and the dates, nice for a gift'),
      extra('contents', 'Contents', 'The parts of the book and their page numbers'),
      extra('log', 'Puzzle log', 'A page to tick off each puzzle'),
      extra('stars', 'Difficulty stars', 'One to three stars at the top of each puzzle')
    ]), h('div', { class: 'hint' }, 'Always in the book: title page, copyright, how to play with an example, the solutions and the closing page.')]));
    var est = h('p', { class: 'derived' });
    live.push(function () {
      var n = estimatePages();
      est.textContent = 'With every puzzle in, the book has about ' + n + ' pages.' + (n < CX.kdp.MIN_PAGES ? ' KDP needs at least ' + CX.kdp.MIN_PAGES + ' pages: add puzzles in step 1.' : '');
    });
    live[live.length - 1]();
    out.push(est);
    out.push(h('h3', { class: 'sub-head' }, 'Words in the book'));
    [['welcome', 'Welcome note', 'Printed on the How to Play page, above the rules.'], ['closing', 'Closing note', 'Printed on the last page.']].forEach(function (x) {
      var ta = h('textarea', { class: 'textarea short', id: 'f-' + x[0], rows: 4, maxlength: 1500 });
      ta.value = t[x[0]].join('\n\n');
      ta.addEventListener('input', function () { t[x[0]] = CX.text.cleanParagraphs(ta.value); changed(); });
      out.push(field(x[1], ta, x[2] + ' A blank line starts a new paragraph.', 'f-' + x[0]));
    });
    out.push(next(5, 'Next: check and download'));
    return out;
  }

  /*
   * The page count with every puzzle in: the preview has a page for each puzzle already; the hints
   * and solutions of the puzzles not ready yet are counted from the ones that are.
   */
  var estCache = { key: '', n: 0 };
  function estimatePages() {
    var p = state.p, b = p.book, pl = p.plan;
    var key = JSON.stringify([b.trim, b.print, pl.count, pl.level, pl.mix, pl.owner, pl.contents, pl.hints, pl.log, P.printed(p).length, P.made(p).length]);
    if (estCache.key === key) return estCache.n;
    var book = CX.layout.layoutBook(p, { draft: true }), n = book.pages.length, made = P.made(p).length, N = pl.count;
    var tail = book.pages.filter(function (pg) { return pg.kind === 'hints' || pg.kind === 'solutions'; }).length;
    if (made && made < N) n += Math.ceil(tail * (N - made) / made);
    else if (!made) n += Math.ceil(N / 6) + 1 + (pl.hints ? 2 * Math.ceil(N / 16) : 0);
    estCache = { key: key, n: n };
    return n;
  }

  // ---------- cover mode ----------
  function coverBody() {
    var p = state.p, c = p.cover, b = p.book, pages = P.printed(p).length === p.plan.count ? state.printPages : estimatePages();
    var D = CX.cover, out = [h('p', { class: 'lead' }, 'Pick one of ' + D.DESIGNS.length + ' templates. The cover is made for your page size and page count, with the spine width KDP asks for.')];

    var group = state.coverGroup || 'all', btns = [], current = h('span', { class: 'design-current' });
    var designs = h('div', { class: 'designs', role: 'radiogroup', 'aria-label': 'Cover template' });
    var filters = h('div', { class: 'design-filters', role: 'group', 'aria-label': 'Show templates' });
    [{ id: 'all', label: 'All ' + D.DESIGNS.length }].concat(D.GROUPS).forEach(function (g) {
      var bt = h('button', { type: 'button', class: 'chip-btn', 'aria-pressed': String(group === g.id) }, g.label);
      bt.addEventListener('click', function () {
        group = state.coverGroup = g.id;
        Array.prototype.forEach.call(filters.children, function (x) { x.setAttribute('aria-pressed', String(x === bt)); });
        showDesigns();
      });
      filters.appendChild(bt);
    });
    D.DESIGNS.forEach(function (d) {
      var art = h('span', { class: 'design-art' });
      var bt = h('button', { type: 'button', class: 'design', role: 'radio', title: d.hint }, [art, h('span', { class: 'design-label' }, d.label)]);
      bt.addEventListener('click', function () {
        if (c.design === d.id && !c.palette) return;
        c.design = d.id; c.palette = '';
        markCover(); changed();
      });
      btns.push({ d: d, el: bt, art: art });
      designs.appendChild(bt);
    });
    out.push(h('div', { class: 'field' }, [h('div', { class: 'field-label' }, ['Template ', current]), filters, designs]));

    var pals = h('div', { class: 'palettes', role: 'radiogroup', 'aria-label': 'Colors' }), palBtns = [], ownSw = h('i');
    [''].concat(D.PALETTES.map(function (pl) { return pl.id; })).forEach(function (id) {
      var pl = id ? D.palette(id) : null;
      var bt = h('button', { type: 'button', class: 'pal', role: 'radio', title: id ? null : 'The colors the template was made with' },
        [id ? h('i', { style: 'background:' + pl.bg + ';box-shadow:inset -9px 0 0 ' + pl.title }) : ownSw, id ? pl.label : 'Template']);
      bt.addEventListener('click', function () { if (c.palette === id) return; c.palette = id; markCover(); changed(); });
      palBtns.push({ id: id, el: bt });
      pals.appendChild(bt);
    });
    out.push(h('div', { class: 'field' }, [h('div', { class: 'field-label' }, 'Colors'), pals]));

    function markCover() {
      var d = D.design(c.design), mine = D.palette(d.pal);
      current.textContent = '· ' + d.label + (c.palette ? ' in ' + D.palette(c.palette).label : '');
      btns.forEach(function (x) { var on = x.d.id === d.id; x.el.classList.toggle('on', on); x.el.setAttribute('aria-checked', String(on)); });
      palBtns.forEach(function (x) { var on = x.id === (c.palette || ''); x.el.classList.toggle('on', on); x.el.setAttribute('aria-checked', String(on)); });
      palBtns[0].el.firstChild.setAttribute('style', 'background:' + mine.bg + ';box-shadow:inset -9px 0 0 ' + mine.title);
    }
    function showDesigns() {
      var pl = p.plan, key = JSON.stringify([b.title, b.subtitle, b.author, b.trim, b.print, b.paper, P.bookCount(p), pl.level, pl.mix, pl.theme, pl.hints, pages, p.seed]);
      var copy = null;
      btns.forEach(function (x) {
        x.el.hidden = group !== 'all' && x.d.group !== group;
        if (x.el.hidden || x.key === key) return;
        var ck = key + '|' + x.d.id;
        if (!thumbs[ck]) {
          copy = copy || U.clone(p);
          copy.cover.design = x.d.id; copy.cover.palette = '';
          var cv = CX.cover.build(copy, pages);
          thumbs[ck] = CX.svg.renderCover(cv, { crop: { x: cv.guides.spineX1, y: 0, w: cv.W - cv.guides.spineX1, h: cv.H } });
        }
        x.art.innerHTML = thumbs[ck];
        x.key = key;
      });
    }
    markCover();
    showDesigns();
    live.push(dom.debounce(showDesigns, 400));

    out.push(h('h3', { class: 'sub-head' }, 'Words on the cover'));
    var title = h('input', { class: 'input', id: 'cTitle', value: b.title, maxlength: 140, placeholder: P.titleIdeas(p)[0] });
    title.addEventListener('input', function () { b.title = title.value; changed(); });
    var sub = h('textarea', { class: 'textarea short', id: 'cSub', rows: 2, maxlength: 220, placeholder: P.subtitleIdea(p) });
    sub.value = b.subtitle;
    sub.addEventListener('input', function () { b.subtitle = sub.value; changed(); });
    var author = h('input', { class: 'input', id: 'cAuthor', value: b.author, maxlength: 80 });
    author.addEventListener('input', function () { b.author = author.value; changed(); });
    var blurb = h('textarea', { class: 'textarea', id: 'cBlurb', rows: 5, maxlength: 900 });
    blurb.value = p.text.blurb;
    blurb.addEventListener('input', function () { p.text.blurb = blurb.value; changed(); });
    out.push(field('Title', title, 'Leave it empty to use the gray text.', 'cTitle'));
    out.push(field('Subtitle', sub, null, 'cSub'));
    out.push(field('Pen name', author, null, 'cAuthor'));
    out.push(field('Back cover text', blurb, 'The list of what is inside is added under it.', 'cBlurb'));

    var dims = CX.kdp.cover(b.trim, pages, b.paper);
    out.push(h('p', { class: 'derived' }, 'Full cover ' + dims.width.toFixed(3) + ' × ' + dims.height.toFixed(3) + ' in, spine ' + dims.spine.toFixed(3) + ' in for ' + pages + ' pages' + (P.printed(p).length === p.plan.count ? '' : ' (the count once every puzzle is ready)') + '.' +
      (dims.spineText ? ' The title is printed on the spine.' : ' KDP prints spine text from ' + CX.kdp.SPINE_TEXT_MIN_PAGES + ' pages, so the spine stays plain.')));
    out.push(h('p', { class: 'hint' }, 'Download the cover again whenever the page count changes: the spine width follows it.'));
    out.push(h('div', { class: 'actions' }, [
      h('button', { type: 'button', class: 'btn btn-primary', onclick: downloadCover }, 'Download cover PDF'),
      h('button', { type: 'button', class: 'btn', onclick: function () { downloadCanva('cover'); } }, 'Cover for Canva (.pptx)'),
      h('button', { type: 'button', class: 'btn', onclick: function () { downloadPng('cover'); } }, 'Cover as a picture (.png)'),
      h('button', { type: 'button', class: 'btn', onclick: function () { openStep(5); } }, 'Back to the book pages')
    ]));
    return out;
  }

  // ---------- step 5: check and download ----------
  function body5() {
    var p = state.p, book = CX.layout.layoutBook(p, {}), items = CX.checklist.run(p, book);
    var ul = h('ul', { class: 'checklist' });
    items.forEach(function (it) {
      ul.appendChild(h('li', { class: it.ok ? 'ok' : 'bad' }, [
        h('span', { class: 'mark' }, it.ok ? '✓' : '!'),
        h('span', null, [h('b', null, it.label), h('span', { class: 'detail' }, it.detail),
          it.ok ? null : h('button', { type: 'button', class: 'link-btn', onclick: function () { openStep(it.step); } }, 'Go to step ' + it.step)])
      ]));
    });
    var t = CX.kdp.trim(p.book.trim);
    return [
      ul,
      h('div', { class: 'actions first' }, [
        h('button', { type: 'button', class: 'btn btn-primary', onclick: downloadBook }, 'Download book PDF'),
        h('button', { type: 'button', class: 'btn', onclick: function () { setMode('cover'); } }, 'Make the cover')
      ]),
      h('h3', { class: 'sub-head' }, 'Upload to KDP'),
      h('ul', { class: 'safety' }, [
        h('li', null, 'Ink and paper: Black & white interior, ' + CX.kdp.paper(p.book.paper).label.toLowerCase() + '.'),
        h('li', null, 'Trim size: ' + t.label + '. Bleed: No bleed.'),
        h('li', null, 'Manuscript: the book PDF. Cover: "Upload a cover you already have", the cover PDF.'),
        h('li', null, 'KDP asks whether AI helped make the book. The answers were made by this app’s own program; if ChatGPT chose quotes or wrote clues, say so where KDP asks about AI-generated text.'),
        h('li', null, 'The quotes: lines by people who died long ago, the King James Bible and old American documents are free to print. If you typed in a newer quote, make sure you may use it.'),
        h('li', null, 'Read a few puzzles before you publish: click View in step 3 to see the clues, and New answers to swap a puzzle\'s words.')
      ]),
      h('h3', { class: 'sub-head' }, 'Edit in Canva'),
      h('div', { class: 'actions first' }, [
        h('button', { type: 'button', class: 'btn', onclick: function () { downloadCanva('book'); } }, 'Book for Canva (.pptx)')
      ]),
      h('ul', { class: 'safety' }, [
        h('li', null, 'Canva turns an uploaded PDF into its own text boxes and often jumbles them. Upload this .pptx instead: every page comes in at the trim size with each line of text editable and the squares as shapes.'),
        h('li', null, 'The book uses the fonts Source Serif 4 and Source Sans 3. If Canva says a font is missing, pick it (or a close one) in the font list.'),
        h('li', null, 'From Canva, download as "PDF Print" for KDP. The PDF from this app stays the safest file to upload.')
      ]),
      h('h3', { class: 'sub-head' }, 'Pictures (PNG)'),
      field('Picture quality', select('fDpi', CX.png.DPIS.map(function (d) { return { v: d.id, t: d.label }; }), state.dpi, function (v) { state.dpi = +v; }), null, 'fDpi'),
      h('div', { class: 'actions first' }, [
        h('button', { type: 'button', class: 'btn', onclick: function () { downloadPng('pieces'); } }, 'Each puzzle and solution (.zip of PNG)'),
        h('button', { type: 'button', class: 'btn', onclick: function () { downloadPng('book'); } }, 'Every page (.zip of PNG)')
      ]),
      h('ul', { class: 'safety' }, [
        h('li', null, 'Each puzzle and solution: one picture for every puzzle and one for every solution, in the folders puzzles and solutions. For Canva, a website or a newsletter.'),
        h('li', null, 'Every page: one picture for each of the ' + book.pages.length + ' pages, numbered in page order, at the real page size.')
      ])
    ];
  }

  // ---------- steps ----------
  var STEPS = [
    { n: 1, title: 'The book', body: body1, chip: function (p) { return { t: p.plan.count + ' puzzles', ok: !!p.book.author.trim() }; } },
    { n: 2, title: 'The quotes', body: body2, chip: function (p) { var c = P.counts(p), good = p.plan.count - c.empty - c.misfit; return { t: good + ' of ' + p.plan.count + ' quotes', ok: good === p.plan.count && !C.repeats(p).length }; } },
    { n: 3, title: 'Answers and clues', body: body3, chip: function (p) {
      if (state.making) return { t: 'Making ' + state.making.done + ' of ' + state.making.total, ok: null };
      var c = P.counts(p); return { t: c.ok + ' of ' + p.plan.count + ' ready', ok: c.ok === p.plan.count };
    } },
    { n: 4, title: 'Pages and print', body: body4, chip: function (p) { return { t: CX.kdp.trim(p.book.trim).label + (P.largePrint(p) ? ' · Large print' : ''), ok: true }; } },
    { n: 5, title: 'Check and download', body: body5, chip: function (p) { var it = CX.checklist.run(p, state.lastBook || { pages: [] }), bad = it.filter(function (x) { return !x.ok; }).length; return { t: bad ? bad + ' to fix' : 'Ready', ok: !bad }; } }
  ];

  function renderSteps() {
    var ol = document.getElementById('steps');
    ol.innerHTML = '';
    if (state.mode === 'cover') {
      ol.appendChild(h('li', { class: 'step open solo', id: 'stepCover' }, [
        h('div', { class: 'step-head' }, [h('span', { class: 'step-title' }, 'Book cover'), h('span', { class: 'chip todo' })]),
        h('div', { class: 'step-body' })
      ]));
    } else {
      STEPS.forEach(function (s) {
        var head = h('button', { type: 'button', class: 'step-head', 'aria-expanded': String(state.open === s.n), onclick: function () { openStep(state.open === s.n ? 0 : s.n); } }, [
          h('span', { class: 'step-num' }, String(s.n)), h('span', { class: 'step-title' }, s.title), h('span', { class: 'chip todo' })
        ]);
        ol.appendChild(h('li', { class: 'step' + (state.open === s.n ? ' open' : ''), id: 'step' + s.n }, [head, h('div', { class: 'step-body', hidden: state.open !== s.n })]));
      });
    }
    renderHeads();
    renderBody();
  }

  function renderHeads() {
    if (state.mode === 'cover') {
      var cc = document.querySelector('#stepCover .chip');
      if (cc) cc.textContent = CX.cover.design(state.p.cover.design).label;
      return;
    }
    STEPS.forEach(function (s) {
      var li = document.getElementById('step' + s.n);
      if (!li) return;
      var c = s.chip(state.p), chip = li.querySelector('.chip');
      chip.textContent = c.t;
      chip.className = 'chip ' + (c.ok === true ? 'done' : c.ok === false && s.n === 5 ? 'fix' : 'todo');
      li.classList.toggle('state-done', c.ok === true);
    });
  }

  function renderBody() {
    live = [];
    if (state.mode === 'cover') {
      var cb = document.querySelector('#stepCover .step-body');
      cb.innerHTML = '';
      dom.append(cb, coverBody());
      return;
    }
    STEPS.forEach(function (s) {
      var body = document.getElementById('step' + s.n).querySelector('.step-body');
      body.innerHTML = '';
      if (state.open === s.n) dom.append(body, s.body());
    });
  }

  function openStep(n) {
    state.open = n;
    if (state.mode !== 'book') { setMode('book'); return; }
    renderSteps();
    var li = document.getElementById('step' + n);
    if (li) li.scrollIntoView({ block: 'nearest' });
  }

  function setMode(mode) {
    if (state.mode === mode) return;
    state.mode = mode;
    document.getElementById('btnViewBook').setAttribute('aria-pressed', String(mode === 'book'));
    document.getElementById('btnViewCover').setAttribute('aria-pressed', String(mode === 'cover'));
    document.getElementById('app').classList.toggle('mode-cover', mode === 'cover');
    document.getElementById('btnDownloadLabel').textContent = mode === 'cover' ? 'Download cover PDF' : 'Download book PDF';
    renderSteps();
    document.getElementById('steps').scrollTop = 0;
    renderPreview();
  }

  // ---------- preview ----------
  // A big book takes a moment to lay out, so the busy note shows before the work starts.
  function renderPreview() {
    var busy = document.getElementById('busy');
    busy.hidden = false;
    setTimeout(function () {
      try {
        var p = state.p;
        var print = CX.layout.layoutBook(p, {});
        state.printPages = print.pages.length;
        state.lastBook = print;
        if (state.mode === 'cover') CX.preview.showCover(CX.cover.build(p, P.printed(p).length === p.plan.count ? print.pages.length : estimatePages()));
        else {
          var draft = CX.layout.layoutBook(p, { draft: true });
          var at = {};
          draft.pages.forEach(function (pg) { if (pg.meta.puzzle && !at[pg.meta.puzzle]) at[pg.meta.puzzle] = pg.num; });
          print.pagesOf = at;
          CX.preview.update(draft, p.seed);
        }
        renderHeads();
      } finally { busy.hidden = true; }
    }, 16);
  }

  // ---------- downloads ----------
  function slug() { return U.slugify(P.bookTitle(state.p)); }

  function progress(f) {
    var b = document.getElementById('btnDownload');
    if (f == null) { b.classList.remove('is-busy'); b.style.removeProperty('--p'); return; }
    b.classList.add('is-busy');
    b.style.setProperty('--p', Math.round(f * 100) + '%');
  }

  async function downloadBook() {
    if (state.busy) return;
    var p = state.p, book = CX.layout.layoutBook(p, {}), items = CX.checklist.run(p, book);
    var bad = items.filter(function (i) { return !i.ok; });
    if (bad.length) {
      var blocked = !p.book.author.trim() || !P.printed(p).length || book.pages.length < CX.kdp.MIN_PAGES || book.pages.length > CX.kdp.maxPages(p.book.trim, p.book.paper);
      var go = await dom.confirm({
        title: blocked ? 'The book is not finished yet' : 'Before you download',
        body: bad.map(function (i) { return i.label + ': ' + i.detail; }).concat([blocked ? 'You can download it anyway to have a look.' : 'The PDF has the puzzles that are ready, numbered without a gap.']),
        actions: [{ label: 'Keep working', value: false }, { label: blocked ? 'Download anyway' : 'Download the book', value: true, primary: true }]
      });
      if (!go) return;
    }
    state.busy = true;
    try {
      var id = U.hashHex('interior|' + p.seed + '|' + book.pages.length) + U.hashHex(JSON.stringify(p.puzzles).length + '|' + p.seed);
      var bytes = await CX.pdf.build(book, { fileId: id }, progress);
      dom.download(bytes, slug() + '-interior.pdf', 'application/pdf');
      dom.toast('Book PDF saved: ' + book.pages.length + ' pages.');
    } catch (e) {
      dom.toast('The PDF could not be made: ' + e.message);
    } finally { state.busy = false; progress(null); }
  }

  async function downloadCover() {
    if (state.busy) return;
    var p = state.p, pages = CX.layout.layoutBook(p, {}).pages.length;
    if (!P.printed(p).length || pages < CX.kdp.MIN_PAGES) { dom.toast('Finish the puzzles first: the cover needs the final page count (at least ' + CX.kdp.MIN_PAGES + ' pages).'); return; }
    state.busy = true;
    try {
      var cv = CX.cover.build(p, pages);
      var bytes = await CX.pdf.buildCover(cv, { fileId: U.hashHex('cover|' + p.seed) + U.hashHex(pages + '|' + p.cover.design + p.cover.palette) });
      dom.download(bytes, slug() + '-cover.pdf', 'application/pdf');
      dom.toast('Cover PDF saved for ' + pages + ' pages. Download it again if the page count changes.');
    } catch (e) {
      dom.toast('The cover PDF could not be made: ' + e.message);
    } finally { state.busy = false; }
  }

  async function downloadPng(kind) {
    if (state.busy) return;
    var p = state.p, book = CX.layout.layoutBook(p, {}), n = book.pages.length;
    if (!P.printed(p).length || (kind === 'cover' && n < CX.kdp.MIN_PAGES)) { dom.toast('Finish the puzzles first' + (kind === 'cover' ? ': the cover needs the final page count (at least ' + CX.kdp.MIN_PAGES + ' pages).' : '.')); return; }
    state.busy = true;
    try {
      if (kind === 'cover') {
        dom.download(await CX.png.one(CX.cover.build(p, n), state.dpi), slug() + '-cover.png', 'image/png');
        dom.toast('Cover picture saved at ' + state.dpi + ' dpi.');
      } else if (kind === 'pieces') {
        progress(0);
        var r = await CX.png.pieces(book, { dpi: state.dpi }, progress);
        dom.download(r.blob, slug() + '-puzzles-png.zip', 'application/zip');
        dom.toast('Saved ' + r.count + ' pictures (every puzzle and every solution) at ' + state.dpi + ' dpi in one .zip file.');
      } else {
        dom.toast('Making ' + n + ' pictures…');
        progress(0);
        dom.download(await CX.png.zip(book, { dpi: state.dpi, name: slug() }, progress), slug() + '-pages-png.zip', 'application/zip');
        dom.toast('Saved ' + n + ' page pictures at ' + state.dpi + ' dpi in one .zip file.');
      }
    } catch (e) {
      dom.toast('The pictures could not be made: ' + e.message + '.');
    } finally { state.busy = false; progress(null); }
  }

  async function downloadCanva(kind) {
    if (state.busy) return;
    var p = state.p, book = CX.layout.layoutBook(p, {}), PPTX = 'application/vnd.openxmlformats-officedocument.presentationml.presentation';
    if (!P.printed(p).length || book.pages.length < CX.kdp.MIN_PAGES) { dom.toast('Finish the puzzles first: the ' + (kind === 'cover' ? 'cover needs the final page count' : 'book needs its pages') + ' (at least ' + CX.kdp.MIN_PAGES + ' pages).'); return; }
    state.busy = true;
    try {
      if (kind === 'cover') {
        dom.download(await CX.pptx.buildCover(CX.cover.build(p, book.pages.length)), slug() + '-cover-canva.pptx', PPTX);
        dom.toast('Cover saved for Canva. In Canva: Create a design > Import file.');
      } else {
        dom.download(await CX.pptx.build(book, progress), slug() + '-interior-canva.pptx', PPTX);
        dom.toast('Book saved for Canva: ' + book.pages.length + ' pages. In Canva: Create a design > Import file.');
      }
    } catch (e) {
      dom.toast('The Canva file could not be made: ' + e.message);
    } finally { state.busy = false; progress(null); }
  }

  // ---------- project file ----------
  function hasWork(p) { return Object.keys(p.quotes).length > 0 || !!p.book.title.trim() || !!p.book.author.trim(); }

  function exportProject() {
    dom.download(JSON.stringify(state.p), slug() + '-project.json', 'application/json');
    dom.toast('Project file saved. Open it later with "Open project file".');
  }

  function importProject(file) {
    var fr = new FileReader();
    fr.onload = async function () {
      var data;
      try { data = JSON.parse(fr.result); } catch (e) { dom.toast('That file is not a project file from this app.'); return; }
      if (!data || !data.book || !data.plan || !data.quotes) { dom.toast('That file is not a project file from this app.'); return; }
      if (hasWork(state.p)) {
        var ok = await dom.confirm({ title: 'Open this project?', body: 'The book you have open now is replaced. Save it first if you want to keep it.', actions: [{ label: 'Cancel', value: false }, { label: 'Open it', value: true, primary: true }] });
        if (!ok) return;
      }
      stopMaking();
      state.p = P.normalize(data); state.otherCount = false; state.selQ = null; state.resQ = state.resC = null;
      openStep(firstOpenStep()); renderPreview();
      dom.toast('Project opened: ' + U.plural(P.printed(state.p).length, 'puzzle') + ' ready.');
    };
    fr.readAsText(file);
  }

  async function startOver() {
    var ok = await dom.confirm({ title: 'Start a new book?', body: ['Everything in this book is cleared: settings, quotes, puzzles, clues and cover.', 'Save the project file first if you want to keep it.'], actions: [{ label: 'Cancel', value: false }, { label: 'Clear and start over', value: true, danger: true }] });
    if (!ok) return;
    stopMaking();
    state.p = P.newProject(); state.otherCount = false; state.selQ = null; state.resQ = state.resC = null;
    openStep(1); renderPreview();
  }

  function firstOpenStep() {
    var c = P.counts(state.p);
    if (!Object.keys(state.p.quotes).length) return 1;
    if (c.empty || c.misfit) return 2;
    return c.ok === state.p.plan.count ? 5 : 3;
  }

  // ---------- start ----------
  function start() {
    state.p = P.newProject(); state.otherCount = false;
    state.open = firstOpenStep();
    CX.preview.init();
    renderSteps();
    renderPreview();
    document.getElementById('btnDownload').addEventListener('click', function () { if (state.mode === 'cover') downloadCover(); else downloadBook(); });
    document.getElementById('btnViewBook').addEventListener('click', function () { setMode('book'); });
    document.getElementById('btnViewCover').addEventListener('click', function () { setMode('cover'); });
    document.getElementById('btnExport').addEventListener('click', exportProject);
    var fi = document.getElementById('fileImport');
    document.getElementById('btnImport').addEventListener('click', function () { fi.value = ''; fi.click(); });
    fi.addEventListener('change', function () { if (fi.files[0]) importProject(fi.files[0]); });
    document.getElementById('btnStartOver').addEventListener('click', startOver);
    // the work is lost with the tab, so ask before leaving once there is some
    root.addEventListener('beforeunload', function (e) { if (hasWork(state.p)) { e.preventDefault(); e.returnValue = ''; } });
    document.getElementById('loading').hidden = true;
    document.getElementById('app').setAttribute('aria-busy', 'false');
  }

  function boot() { dom.registerFonts().then(start, start); }

  CX.app = { state: state, openStep: openStep, setMode: setMode, renderPreview: renderPreview, viewPuzzle: viewPuzzle, makeAll: makeAll, editQuote: editQuote };
  boot();
})(window);
