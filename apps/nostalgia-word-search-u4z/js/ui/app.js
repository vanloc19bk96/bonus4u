/*
 * The app: a header switch between the book pages (four steps) and the cover, each with its own
 * sidebar and preview. Nothing is kept in the browser: the work lives in the open tab until it is
 * saved to a project file. Each step body is rebuilt only when its structure changes, so typing never loses focus.
 */
(function (root) {
  'use strict';
  var CX = root.CX, U = CX.util, P = CX.plan, dom = CX.dom, h = dom.h;
  var CHATGPT = 'https://chatgpt.com/';

  var state = { p: null, mode: 'book', open: 1, sel: null, result: null, printPages: 0, busy: false };
  var live = [];          // small updaters for the open step (derived text that follows typing)
  var thumbs = {};        // cover template thumbnails (SVG) by words, size, page count and template

  var refresh = dom.debounce(renderPreview, 180);

  // rebuild: rebuild the open step's body (after a choice that changes what it shows)
  function changed(rebuild) {
    P.applyTarget(state.p);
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
  function text(id, value, attrs, oninput) {
    var i = h('input', Object.assign({ class: 'input', id: id, value: value, type: 'text' }, attrs || {}));
    i.addEventListener('input', function () { oninput(i.value); });
    return i;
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
  // A list of ids in the order of the full list (decades oldest first, themes as listed).
  function ordered(all, ids) { return all.map(function (x) { return x.id; }).filter(function (id) { return ids.indexOf(id) !== -1; }); }

  // ---------- step 1: the decades and the book ----------
  var QUICK = [
    { label: '1950s to 1990s', ids: ['1950s', '1960s', '1970s', '1980s', '1990s'] },
    { label: '1950s to 1970s', ids: ['1950s', '1960s', '1970s'] },
    { label: '1960s to 1980s', ids: ['1960s', '1970s', '1980s'] },
    { label: '1980s & 1990s', ids: ['1980s', '1990s'] },
    { label: 'All seven', ids: P.DECADES.map(function (d) { return d.id; }) }
  ];

  function body1() {
    var p = state.p, b = p.book, plan = p.plan;
    var out = [h('p', { class: 'lead' }, 'Which decades does the book visit? Each decade becomes one part of the book, with its own word search puzzles.')];
    var grid = h('div', { class: 'topic-grid decades-grid' }), count = h('span', { class: 'count-note' });
    function showCount() { count.textContent = plan.decades.length + ' picked'; }
    P.DECADES.forEach(function (d) {
      grid.appendChild(check(d.id, d.nick, plan.decades.indexOf(d.id) !== -1, function (on) {
        var ids = plan.decades.filter(function (x) { return x !== d.id; });
        if (on) ids.push(d.id);
        plan.decades = ordered(P.DECADES, ids);
        showCount();
        changed();
      }));
    });
    showCount();
    var quick = h('div', { class: 'chips' }, QUICK.map(function (q) {
      return h('button', { type: 'button', class: 'chip-btn small', onclick: function () { plan.decades = q.ids.slice(); changed(true); } }, q.label);
    }));
    out.push(h('div', { class: 'field' }, [h('div', { class: 'field-label' }, ['Decades ', count]), grid, h('div', { class: 'hint' }, 'Quick picks:'), quick]));
    out.push(h('div', { class: 'field' }, [h('div', { class: 'field-label' }, 'Who reads it?'), h('div', { class: 'cards stacked' }, P.AUDIENCES.map(function (a) {
      return radio('audience', a.label, a.hint, b.audience === a.id, function () { b.audience = a.id; changed(true); });
    }))]));
    out.push(field('Where did the readers grow up?', select('fCountry', P.COUNTRIES.map(function (c) { return { v: c.id, t: c.label }; }), b.country, function (v) { b.country = v; changed(); }),
      'The music, TV, brands and foods in the word lists follow this country.', 'fCountry'));

    out.push(h('h3', { class: 'sub-head' }, 'Title and author'));
    var title = text('fTitle', b.title, { maxlength: 120 }, function (v) { b.title = v; changed(); });
    var ideas = h('div', { class: 'chips ideas' });
    var sub = h('textarea', { class: 'textarea short', id: 'fSub', rows: 2, maxlength: 200 });
    sub.value = b.subtitle;
    sub.addEventListener('input', function () { b.subtitle = sub.value; changed(); });
    var hero = text('fHero', b.hero, { maxlength: 24, autocapitalize: 'characters' }, function (v) { b.hero = v; changed(); });
    var author = text('fAuthor', b.author, { maxlength: 80, placeholder: 'For example: Memory Lane Press' }, function (v) { b.author = v; changed(); });
    var derived = h('p', { class: 'derived' });
    live.push(function () {
      var ds = P.decades(p);
      title.placeholder = P.titleIdeas(p)[0];
      sub.placeholder = P.subtitleIdea(p);
      hero.placeholder = P.upper(P.heroIdea(p));
      derived.textContent = (ds.length ? 'The book has ' + U.plural(ds.length, 'part') + ': ' + ds.map(function (d) { return d.title; }).join(', ') + '.' : 'Pick at least one decade.') +
        ' The cover shows ' + P.hero(p) + ' in big letters.';
      ideas.innerHTML = '';
      P.titleIdeas(p).forEach(function (t) {
        ideas.appendChild(h('button', { type: 'button', class: 'chip-btn small', onclick: function () { b.title = t; title.value = t; changed(); } }, t));
      });
    });
    live[live.length - 1]();
    out.push(h('div', { class: 'field' }, [h('label', { for: 'fTitle' }, 'Book title'), title, h('div', { class: 'hint' }, 'Leave it empty to use the gray text, or click an idea:'), ideas]));
    out.push(field('Subtitle', sub, 'Leave it empty to use the gray text. The number in it follows your puzzles.', 'fSub'));
    out.push(field('Big word on the cover', hero, 'One or two short words, for example NOSTALGIA, RETRO or 1980s. Leave it empty to use the gray text.', 'fHero'));
    out.push(field(h('span', null, ['Pen name ', h('span', { class: 'req' }, '*')]), author, 'Printed on the cover and the title page.', 'fAuthor'));
    out.push(derived);
    out.push(next(2, 'Next: puzzles and pages'));
    return out;
  }

  // ---------- step 2: puzzles and pages ----------
  function body2() {
    var p = state.p, plan = p.plan, b = p.book, e = p.extras;
    var out = [h('p', { class: 'lead' }, 'Pick the themes every decade has. You can change this later; puzzles you already have stay with their theme.')];
    var grid = h('div', { class: 'topic-grid' }), count = h('span', { class: 'count-note' });
    function showCount() { count.textContent = plan.themes.length + ' picked'; }
    P.THEMES.forEach(function (t) {
      grid.appendChild(check(t.title, t.sub, plan.themes.indexOf(t.id) !== -1, function (on) {
        var ids = plan.themes.filter(function (x) { return x !== t.id; });
        if (on) ids.push(t.id);
        plan.themes = ordered(P.THEMES, ids);
        showCount();
        changed();
      }));
    });
    showCount();
    out.push(h('div', { class: 'field' }, [h('div', { class: 'field-label' }, ['Themes in every decade ', count]), grid,
      h('div', { class: 'hint' }, 'The bestsellers have 100 to 150 puzzles: for example 5 decades × 5 themes × 4 puzzles = 100.')]));
    // the total to aim for, or the puzzles per theme picked by hand
    var targetSel = select('fTarget', [{ v: 0, t: 'Pick per theme myself' }].concat(P.TARGETS.map(function (n) { return { v: n, t: n + ' puzzles' }; })), plan.target, function (v) {
      plan.target = +v;
      changed(true);
    });
    var perOpts = P.PER_THEME.slice();
    if (perOpts.indexOf(plan.perTheme) === -1) { perOpts.push(plan.perTheme); perOpts.sort(function (a, c) { return a - c; }); }
    var perSel = select('fPer', perOpts.map(function (n) { return { v: n, t: String(n) }; }), plan.perTheme, function (v) { plan.perTheme = +v; plan.target = 0; changed(true); });
    perSel.disabled = plan.target > 0;
    var totalNote = h('div', { class: 'derived' }), perNote = h('span', { class: 'unit' });
    live.push(function () {
      var t = P.targetInfo(p), nd = P.decades(p).length, nt = P.themes(p).length;
      if (String(perSel.value) !== String(t.per)) {
        if (![].some.call(perSel.options, function (o) { return o.value === String(t.per); })) perSel.appendChild(h('option', { value: t.per }, String(t.per)));
        perSel.value = String(t.per);
      }
      perNote.textContent = '× ' + U.plural(nt, 'theme') + ' × ' + U.plural(nd, 'decade') + ' = ' + t.total + ' puzzles';
      totalNote.className = 'derived' + (t.short ? ' warn-text' : '');
      totalNote.textContent = !t.groups ? 'Pick decades and themes first.'
        : !t.target ? 'The book has ' + t.total + ' puzzles (' + t.per + ' for each theme in each decade).'
          : t.short ? 'Only ' + t.total + ' puzzles fit: a theme holds at most ' + P.MAX_PER + ' puzzles in a decade. Add themes or decades to reach ' + t.target + '.'
            : t.per + ' puzzles in each of ' + U.plural(t.groups, 'decade theme') + ' = ' + t.total + ' puzzles' + (t.over ? ' (every theme gets the same number, so the total is rounded up from ' + t.target + ').' : '.');
    });
    live[live.length - 1]();
    out.push(h('div', { class: 'field' }, [h('label', { for: 'fTarget' }, 'Total puzzles in the book'), targetSel, totalNote]));
    out.push(h('div', { class: 'field' }, [h('label', { for: 'fPer' }, 'Puzzles for each theme in each decade'), h('div', { class: 'row' }, [perSel, perNote]),
      h('div', { class: 'hint' }, plan.target > 0 ? 'Set from the total above. Pick "Pick per theme myself" to choose it by hand.' : 'Picking a number here sets the total yourself.')]));

    out.push(h('h3', { class: 'sub-head' }, 'The grids'));
    out.push(h('div', { class: 'row two' }, [
      field('Grid size', select('fSize', P.SIZES.map(function (n) { return { v: n, t: n + ' × ' + n }; }), plan.size, function (v) { plan.size = +v; changed(true); }), null, 'fSize'),
      field('Words in each puzzle', select('fWords', P.WORDS.map(function (n) { return { v: n, t: String(n) }; }), plan.words, function (v) { plan.words = +v; changed(true); }), null, 'fWords')
    ]));
    out.push(h('div', { class: 'hint' }, 'Large-print books for seniors mostly use 13 × 13 to 15 × 15 grids with 12 to 18 words. The app asks ChatGPT for ' + P.SPARE + ' extra words, so it can leave out a word that will not fit.'));
    var fewN = CX.puzzles.short(p).length;
    if (fewN) out.push(msg('warn', U.plural(fewN, 'puzzle has', 'puzzles have') + ' fewer usable words than this. Pick fewer words or a bigger grid, or remove ' + (fewN === 1 ? 'it' : 'them') + ' in step 3 and copy the prompt again.'));
    out.push(h('div', { class: 'field' }, [h('div', { class: 'field-label' }, 'How the words run'), h('div', { class: 'cards stacked' }, Object.keys(CX.grid.LEVELS).map(function (k) {
      var lv = CX.grid.LEVELS[k];
      return radio('level', lv.label, lv.hint, plan.level === k, function () { plan.level = k; changed(true); });
    }))]));
    out.push(h('div', { class: 'field' }, [h('div', { class: 'field-label' }, 'Extra pages'), h('div', { class: 'stack' }, [
      check('A look back at each decade', 'An opener for every decade: a short intro, the decade at a glance year by year, and fun facts', e.eras, function (v) { e.eras = v; changed(); }),
      check('Remember When? pages', 'Memory prompts with lines to write on, for every decade (a lovely gift for parents and grandparents)', e.memories, function (v) { e.memories = v; changed(); }),
      check('This book belongs to', 'A gift page at the front, with lines for the name, who gave it and the date', e.belongs, function (v) { e.belongs = v; changed(); })
    ])]));
    out.push(h('h3', { class: 'sub-head' }, 'Page size and print'));
    out.push(field('Page size', select('fTrim', CX.kdp.TRIMS.map(function (t) { return { v: t.id, t: t.label + ' – ' + t.hint }; }), b.trim, function (v) { b.trim = v; changed(); }), null, 'fTrim'));
    out.push(field('Text size', select('fPrint', Object.keys(CX.layout.PRINT).map(function (k) { return { v: k, t: CX.layout.PRINT[k].label }; }), b.print, function (v) { b.print = v; changed(); }),
      'Seniors read best at 14 or 16 pt. KDP lets you call a book "Large Print" only from 16 pt. The grid letters are bigger still.', 'fPrint'));
    out.push(field('Paper', select('fPaper', CX.kdp.PAPERS.map(function (x) { return { v: x.id, t: x.label }; }), b.paper, function (v) { b.paper = v; changed(); }), null, 'fPaper'));
    var est = h('p', { class: 'derived' });
    live.push(function () {
      var n = estimatePages(), max = CX.kdp.maxPages(b.trim, b.paper);
      est.textContent = 'When every puzzle is in, the book has about ' + n + ' pages.' +
        (n > max ? ' That is more than KDP prints at this size (' + max + '): pick fewer puzzles, themes or decades.' : n < CX.kdp.SPINE_TEXT_MIN_PAGES ? ' The spine shows the title from ' + CX.kdp.SPINE_TEXT_MIN_PAGES + ' pages.' : '');
    });
    live[live.length - 1]();
    out.push(est);
    out.push(next(3, 'Next: write the word lists'));
    return out;
  }

  // The page count with every page full: the preview layout (one page for every puzzle, filled
  // or not) of a copy whose decade pages and welcome letter have typical content.
  function estimatePages() {
    var c = U.clone(state.p);
    P.decades(c).forEach(function (d) {
      var e = c.eras[d.id] || (c.eras[d.id] = { intro: [], timeline: [], facts: [], memories: [] });
      if (!e.intro.length) e.intro = ['x '.repeat(45), 'x '.repeat(40)];
      if (e.timeline.length < 5) e.timeline = new Array(8).fill(d.year + '|A happy moment of the decade, about one line long.');
      if (e.facts.length < 3) e.facts = new Array(5).fill('A fun fact about everyday life in the decade, about one line long.');
      if (e.memories.length < 3) e.memories = new Array(4).fill('What was your favorite song on the radio back then, and why?');
    });
    if (!c.ai.welcome.length) c.ai.welcome = ['x '.repeat(50), 'x '.repeat(40), 'x '.repeat(30)];
    return CX.layout.layoutBook(c, { draft: true }).pages.length;
  }

  // ---------- step 3: the prompts ----------
  function erasNote(p) {
    var parts = [];
    if (p.extras.eras) parts.push('the intro, the decade at a glance and fun facts');
    if (p.extras.memories) parts.push('the Remember When? memory prompts');
    return 'For every decade: ' + parts.join(', and ') + '.';
  }
  function extrasNote() {
    return 'The welcome letter and the back cover text.';
  }

  function body3() {
    var p = state.p, list = CX.prompts.list(p);
    if (state.sel == null || state.sel >= list.length) state.sel = CX.prompts.next(p);
    var cur = list[state.sel];
    var out = [h('ol', { class: 'howto' }, [
      h('li', null, ['Click ', h('b', null, 'Copy prompt'), '.']),
      h('li', null, ['Click ', h('b', null, 'Open ChatGPT'), ', paste (Ctrl+V) and press Enter.']),
      h('li', null, ['When it has finished, click ', h('b', null, 'Copy code'), ' on its reply (or select the whole reply and copy it).']),
      h('li', null, ['Paste it in the box below and click ', h('b', null, 'Add to book'), '.'])
    ])];
    // which prompt
    var dots = h('div', { class: 'pn-dots' });
    list.forEach(function (pr, i) {
      dots.appendChild(h('button', {
        type: 'button', class: 'pn-dot' + (pr.done ? ' done' : '') + (i === state.sel ? ' sel' : ''), title: CX.prompts.label(pr) + (pr.done ? ' (done)' : ''),
        'aria-label': 'Prompt ' + pr.no + (pr.done ? ', done' : ''), onclick: function () { state.sel = i; state.result = null; renderBody(); }
      }, pr.done ? '✓' : String(pr.no)));
    });
    var doneN = list.filter(function (x) { return x.done; }).length;
    out.push(h('div', { class: 'pn-head' }, [h('b', null, 'Your prompts'), h('span', { class: 'chip ' + (doneN === list.length ? 'done' : 'todo') }, doneN + ' of ' + list.length + ' done')]));
    out.push(dots);

    var panel = h('div', { class: 'prompt-panel' });
    panel.appendChild(h('div', { class: 'pn-title' }, [h('b', null, 'Prompt ' + cur.no + ' of ' + list.length + (cur.kind === 'puzzles' ? ' · ' + cur.decade.id : cur.kind === 'eras' ? ' · Decade pages' : '')), cur.done ? h('span', { class: 'chip done' }, 'Done') : null]));
    if (cur.kind === 'puzzles') {
      var ul = h('ul', { class: 'pn-chapters' });
      cur.slots.forEach(function (s) {
        var z = CX.puzzles.get(p, s.id), full = CX.puzzles.isFull(p, s);
        ul.appendChild(h('li', { class: full ? 'full' : '' }, [h('span', null, s.full), h('span', { class: 'n' }, full ? z.t : z ? 'needs words' : 'to do')]));
      });
      panel.appendChild(ul);
      if (cur.done) panel.appendChild(h('p', { class: 'hint' }, 'These puzzles are in. To replace one, remove it under "Your decades" first; the prompt then asks only for the missing ones.'));
    } else if (cur.kind === 'eras') {
      panel.appendChild(h('p', { class: 'pn-note' }, erasNote(p)));
      var ue = h('ul', { class: 'pn-chapters' });
      P.decades(p).forEach(function (d) {
        var miss = CX.prompts.eraMissing(p, d.id);
        ue.appendChild(h('li', { class: miss.length ? '' : 'full' }, [h('span', null, d.title), h('span', { class: 'n' }, miss.length ? 'needs ' + miss.map(function (k) { return CX.prompts.ERA[k].label; }).join(', ') : 'done')]));
      });
      panel.appendChild(ue);
    } else {
      panel.appendChild(h('p', { class: 'pn-note' }, extrasNote()));
    }
    var promptText = CX.prompts.text(p, cur);
    panel.appendChild(h('div', { class: 'actions first' }, [
      dom.copyButton('Copy prompt', function () { return CX.prompts.text(state.p, cur); }, 'btn btn-primary'),
      h('a', { class: 'btn', href: CHATGPT, target: '_blank', rel: 'noopener noreferrer' }, 'Open ChatGPT ↗')
    ]));
    var peek = h('details', { class: 'peek' }, [h('summary', null, 'See the prompt'), h('textarea', { class: 'textarea', readonly: true, rows: 8, 'aria-label': 'The prompt' })]);
    peek.querySelector('textarea').value = promptText;
    panel.appendChild(peek);
    out.push(panel);

    var ta = h('textarea', { class: 'textarea paste', id: 'fPaste', placeholder: 'Paste ChatGPT’s whole reply here', spellcheck: 'false' });
    out.push(h('div', { class: 'field' }, [h('label', { for: 'fPaste' }, 'ChatGPT’s reply'), ta]));
    out.push(h('div', { class: 'actions first' }, h('button', { type: 'button', class: 'btn btn-primary', onclick: function () { addReply(ta.value, cur); } }, 'Add to book')));
    var res = h('div', { class: 'result' });
    if (state.result) res.appendChild(state.result);
    out.push(res);
    out.push(h('p', { class: 'hint' }, 'Claude, Gemini or Copilot work the same way. Any reply can go in this box: the app finds its decades and themes by their names. ChatGPT only writes the words: the app makes every grid itself and checks that each word is in it exactly once.'));

    // what the book has
    out.push(h('h3', { class: 'sub-head' }, 'Your decades'));
    var rows = h('ul', { class: 'ch-list' });
    P.decades(p).forEach(function (d, i) {
      var ss = P.slotsOf(p, d.id), want = ss.length;
      var n = ss.filter(function (s) { return CX.puzzles.isFull(p, s); }).length;
      var any = ss.some(function (s) { return CX.puzzles.get(p, s.id); });
      rows.appendChild(h('li', { class: n >= want && want ? 'full' : '' }, [
        h('span', { class: 'no' }, String(i + 1)),
        h('span', { class: 'ct' }, d.title),
        h('span', { class: 'n' }, n + ' / ' + want),
        h('button', { type: 'button', class: 'mini', disabled: !any, onclick: function () { viewDecade(d); } }, 'View')
      ]));
    });
    out.push(rows);
    var ai = p.ai, ex = [];
    ex.push((ai.welcome.length ? '✓ ' : '– ') + 'Welcome letter');
    if (CX.prompts.eraWanted(p).length) {
      var eraDone = P.decades(p).filter(function (d) { return !CX.prompts.eraMissing(p, d.id).length; }).length;
      ex.push((eraDone && eraDone === P.decades(p).length ? '✓ ' : '– ') + 'Decade pages ' + eraDone + '/' + P.decades(p).length);
    }
    ex.push((ai.blurb ? '✓ ' : '– ') + 'Back cover text');
    out.push(h('p', { class: 'extras-line' }, ex.join('   ·   ')));
    out.push(next(4, 'Next: check and download'));
    return out;
  }

  function addReply(text, cur) {
    var p = state.p;
    if (!text.trim()) { state.result = msg('err', 'The box is empty. Paste ChatGPT’s reply into it first.'); renderBody(); return; }
    var kind = CX.reader.kind(text);
    if (kind === 'unknown') {
      state.result = msg('err', 'This does not look like a reply to one of the prompts.', ['Copy the whole reply: the Copy code button above ChatGPT’s block copies all of it.', 'Make sure you pasted the reply, not the prompt.']);
      renderBody(); return;
    }
    if (kind === 'extras') {
      var r = CX.puzzles.addExtras(p, CX.reader.readExtras(text));
      if (!r.got.length) { state.result = msg('err', 'Nothing could be added from this reply.', ['Check that you pasted the reply to the last prompt.']); renderBody(); return; }
      state.result = msg('ok', 'Added: ' + r.got.join(', ') + '.');
    } else if (kind === 'eras') {
      var er = CX.puzzles.addEras(p, CX.reader.readEras(text)), notes0 = er.short.slice();
      if (er.other.length) notes0.push('Left out ' + er.other.join(', ') + ': ' + (er.other.length === 1 ? 'that decade is' : 'those decades are') + ' not in the book (step 1).');
      if (!er.got.length) { state.result = msg('err', 'Nothing could be added from this reply.', notes0.length ? notes0 : ['Check that you pasted the reply to the "Decade pages" prompt.']); renderBody(); return; }
      state.result = msg(er.short.length ? 'warn' : 'ok', 'Added the decade pages for ' + er.got.join(', ') + '.', notes0);
    } else {
      var parsed = CX.reader.readPuzzles(text);
      var rep = CX.puzzles.addReply(p, parsed, cur.kind === 'puzzles' ? cur.slots : []), notes = [];
      if (rep.repeats) notes.push(U.plural(rep.repeats, 'puzzle was', 'puzzles were') + ' already in the book (same title), so ' + (rep.repeats === 1 ? 'it was' : 'they were') + ' left out.');
      if (rep.extra) notes.push(U.plural(rep.extra, 'puzzle was', 'puzzles were') + ' more than the theme needs, so ' + (rep.extra === 1 ? 'it was' : 'they were') + ' left out.');
      rep.few.forEach(function (f) { notes.push('“' + f.title + '” had only ' + f.n + ' usable words (it needs ' + p.plan.words + '), so it was left out. Copy the prompt again for a new one.'); });
      if (rep.skipped) {
        var why = {};
        parsed.skipped.forEach(function (s) { why[s.why] = (why[s.why] || 0) + 1; });
        notes.push(U.plural(rep.skipped, 'puzzle was', 'puzzles were') + ' incomplete and left out (' + Object.keys(why).map(function (k) { return why[k] + ': ' + k; }).join('; ') + '). Copy the prompt again to get replacements.');
      }
      if (rep.unplaced) notes.push(U.plural(rep.unplaced, 'puzzle', 'puzzles') + ' did not match a theme of the book. Select the prompt they answer, then paste again.');
      if (!rep.added.length) {
        state.result = msg('err', 'No new puzzles were added.', notes.length ? notes : ['Check that you pasted the reply to this prompt.']);
        renderBody(); return;
      }
      var bad = rep.added.filter(function (s) { return !CX.puzzles.grid(p, s).ok; });
      if (bad.length) notes.push('The words of ' + bad.map(function (s) { return '“' + p.puzzles[s.id].t + '”'; }).join(', ') + ' do not fit a ' + p.plan.size + ' × ' + p.plan.size + ' grid. Pick a bigger grid in step 2, or remove the puzzle and copy the prompt again.');
      state.result = msg(bad.length ? 'warn' : 'ok', 'Added ' + U.plural(rep.added.length, 'puzzle') + ': ' + rep.added.map(function (s) { return p.puzzles[s.id].t; }).join(', ') + '.', notes);
    }
    state.sel = CX.prompts.next(p);
    var l = CX.prompts.list(p);
    if (l.every(function (x) { return x.done; })) state.result.appendChild(h('div', { class: 'fix-help' }, 'Every prompt is done. Look through the book on the right, then go on to the cover.'));
    changed(true);
  }

  // The puzzles of one decade with their words, each with a new-grid and a remove button.
  function viewDecade(d) {
    var p = state.p, body = h('div', { class: 'q-rounds' });
    function draw() {
      body.innerHTML = '';
      var ol = h('ol', { class: 'q-list' }), todo = 0;
      P.slotsOf(p, d.id).forEach(function (s) {
        var z = CX.puzzles.get(p, s.id);
        if (!z) { todo++; return; }
        var u = CX.puzzles.usable(p, z), g = CX.puzzles.grid(p, s);
        var shown = g.ok ? g.words : u.use;
        ol.appendChild(h('li', null, [
          h('div', { class: 'q' }, z.t + '  ·  ' + s.theme.title),
          z.m ? h('div', { class: 'a' }, z.m) : null,
          h('div', { class: 'a' }, 'Words: ' + shown.join(', ')),
          u.dropped.length ? h('div', { class: 'a warn-text' }, 'Left out: ' + u.dropped.map(function (x) { return x.w + ' (' + x.why + ')'; }).join(', ')) : null,
          !g.ok ? h('div', { class: 'a warn-text' }, u.use.length < p.plan.words ? 'Only ' + u.use.length + ' usable words: it needs ' + p.plan.words + '.' : 'These words do not fit a ' + p.plan.size + ' × ' + p.plan.size + ' grid.') : null,
          h('div', { class: 'row' }, [
            h('button', { type: 'button', class: 'mini', disabled: !g.ok, onclick: function () { CX.puzzles.shuffle(p, s.id); draw(); changed(); } }, 'New grid'),
            h('button', { type: 'button', class: 'mini danger-text', onclick: function () { delete p.puzzles[s.id]; draw(); changed(true); } }, 'Remove')
          ])
        ]));
      });
      if (!ol.children.length) ol.appendChild(h('li', { class: 'empty' }, 'No puzzles in this decade yet.'));
      body.appendChild(ol);
      if (todo) body.appendChild(h('p', { class: 'hint' }, U.plural(todo, 'more puzzle') + ' still to write: copy the prompts for the ' + d.id + ' in step 3.'));
    }
    draw();
    openModal(d.title, body, [
      { label: 'Remove all', danger: true, run: function () { P.slotsOf(p, d.id).forEach(function (s) { delete p.puzzles[s.id]; }); draw(); changed(true); } },
      { label: 'Close', primary: true }
    ]);
  }

  function openModal(title, bodyEl, actions) {
    var back = document.getElementById('modal'), prev = document.activeElement;
    document.getElementById('modalTitle').textContent = title;
    var body = document.getElementById('modalBody');
    body.innerHTML = '';
    body.appendChild(bodyEl);
    var acts = document.getElementById('modalActions');
    acts.innerHTML = '';
    function close() { back.hidden = true; back.classList.remove('wide'); document.removeEventListener('keydown', onKey, true); if (prev && prev.focus) prev.focus(); }
    function onKey(e) { if (e.key === 'Escape') { e.preventDefault(); close(); } }
    actions.forEach(function (a) {
      acts.appendChild(h('button', { type: 'button', class: a.primary ? 'btn btn-primary' : 'btn' + (a.danger ? ' danger-text' : ''), onclick: function () { if (a.run) a.run(); if (!a.run || a.close) close(); } }, a.label));
    });
    document.addEventListener('keydown', onKey, true);
    back.classList.add('wide');
    back.hidden = false;
    acts.lastChild.focus();
  }

  // ---------- cover mode ----------
  function coverBody() {
    var p = state.p, c = p.cover, b = p.book, pages = state.printPages || estimatePages();
    var D = CX.cover, out = [h('p', { class: 'lead' }, 'Pick one of ' + D.DESIGNS.length + ' templates. The cover is made for your page size and page count, with the spine width KDP asks for.')];

    // the templates: real thumbnails of this book's front, filtered by group
    var group = state.coverGroup || 'all', btns = [], current = h('span', { class: 'design-current' });
    var designs = h('div', { class: 'designs', role: 'radiogroup', 'aria-label': 'Cover template' });
    var filters = h('div', { class: 'design-filters', role: 'group', 'aria-label': 'Show templates' });
    [{ id: 'all', label: 'All ' + D.DESIGNS.length }].concat(D.GROUPS).forEach(function (g) {
      var fb = h('button', { type: 'button', class: 'chip-btn', 'aria-pressed': String(group === g.id) }, g.label);
      fb.addEventListener('click', function () {
        group = state.coverGroup = g.id;
        Array.prototype.forEach.call(filters.children, function (x) { x.setAttribute('aria-pressed', String(x === fb)); });
        showDesigns();
      });
      filters.appendChild(fb);
    });
    D.DESIGNS.forEach(function (d) {
      var art = h('span', { class: 'design-art' });
      var db = h('button', { type: 'button', class: 'design', role: 'radio', title: d.hint }, [art, h('span', { class: 'design-label' }, d.label)]);
      db.addEventListener('click', function () {
        // a new template starts in its own colors
        if (c.design === d.id && !c.palette) return;
        c.design = d.id; c.palette = '';
        markCover(); changed();
      });
      btns.push({ d: d, el: db, art: art });
      designs.appendChild(db);
    });
    out.push(h('div', { class: 'field' }, [h('div', { class: 'field-label' }, ['Template ', current]), filters, designs]));

    var pals = h('div', { class: 'palettes', role: 'radiogroup', 'aria-label': 'Colors' }), palBtns = [], own = h('i');
    [''].concat(D.PALETTES.map(function (pl) { return pl.id; })).forEach(function (id) {
      var pl = id ? D.palette(id) : null;
      var pb = h('button', { type: 'button', class: 'pal', role: 'radio', title: id ? null : 'The colors the template was made with' },
        [id ? h('i', { style: 'background:' + pl.bg + ';box-shadow:inset -9px 0 0 ' + pl.title }) : own, id ? pl.label : 'Template']);
      pb.addEventListener('click', function () { if (c.palette === id) return; c.palette = id; markCover(); changed(); });
      palBtns.push({ id: id, el: pb });
      pals.appendChild(pb);
    });
    out.push(h('div', { class: 'field' }, [h('div', { class: 'field-label' }, 'Colors'), pals]));

    function markCover() {
      var d = D.design(c.design), ownPal = D.palette(d.pal);
      current.textContent = '· ' + d.label + (c.palette ? ' in ' + D.palette(c.palette).label : '');
      btns.forEach(function (x) { var on = x.d.id === d.id; x.el.classList.toggle('on', on); x.el.setAttribute('aria-checked', String(on)); });
      palBtns.forEach(function (x) { var on = x.id === (c.palette && D.palette(c.palette).id === c.palette ? c.palette : ''); x.el.classList.toggle('on', on); x.el.setAttribute('aria-checked', String(on)); });
      palBtns[0].el.firstChild.setAttribute('style', 'background:' + ownPal.bg + ';box-shadow:inset -9px 0 0 ' + ownPal.title);
    }
    // thumbnails in each template's own colors, drawn only for the templates on show and kept
    // until the words, size or page count change
    function showDesigns() {
      var key = JSON.stringify([b.title, b.subtitle, b.author, b.hero, b.audience, b.trim, b.print, b.paper, state.printPages, p.seed,
        p.plan.decades, p.plan.themes, p.plan.perTheme, p.extras, CX.puzzles.total(p), P.puzzleCount(p)]);
      var copy = null;
      btns.forEach(function (x) {
        x.el.hidden = group !== 'all' && x.d.group !== group;
        if (x.el.hidden || x.key === key) return;
        var ck = key + '|' + x.d.id;
        if (!thumbs[ck]) {
          copy = copy || U.clone(p);
          copy.cover.design = x.d.id; copy.cover.palette = '';
          var cv = CX.cover.build(copy, state.printPages || pages);
          thumbs[ck] = CX.svg.renderCover(cv, { crop: { x: cv.guides.spineX1, y: 0, w: cv.W - cv.guides.spineX1, h: cv.H } });
        }
        x.art.innerHTML = thumbs[ck];
        x.key = key;
      });
    }
    markCover();
    showDesigns();
    live.push(dom.debounce(showDesigns, 400));

    // the words on the cover: the same fields as the book pages, so both always match
    out.push(h('h3', { class: 'sub-head' }, 'Words on the cover'));
    var title = text('cTitle', b.title, { maxlength: 120, placeholder: P.titleIdeas(p)[0] }, function (v) { b.title = v; changed(); });
    var sub = h('textarea', { class: 'textarea short', id: 'cSub', rows: 2, maxlength: 200, placeholder: P.subtitleIdea(p) });
    sub.value = b.subtitle;
    sub.addEventListener('input', function () { b.subtitle = sub.value; changed(); });
    var hero = text('cHero', b.hero, { maxlength: 24, placeholder: P.upper(P.heroIdea(p)), autocapitalize: 'characters' }, function (v) { b.hero = v; changed(); });
    var author = text('cAuthor', b.author, { maxlength: 80 }, function (v) { b.author = v; changed(); });
    var blurb = h('textarea', { class: 'textarea', id: 'cBlurb', rows: 5, maxlength: 900, placeholder: 'Comes from the last prompt in step 3, or type your own.' });
    blurb.value = p.ai.blurb;
    blurb.addEventListener('input', function () { p.ai.blurb = blurb.value; changed(); });
    out.push(field('Title', title, 'Leave it empty to use the gray text.', 'cTitle'));
    out.push(field('Big word on the front', hero, 'NOSTALGIA, RETRO, 1980s ... When the title contains this word, the title is split around it.', 'cHero'));
    out.push(field('Subtitle', sub, null, 'cSub'));
    out.push(field('Pen name', author, null, 'cAuthor'));
    out.push(field('Back cover text', blurb, 'The list of what is inside is added under it.', 'cBlurb'));

    var dims = CX.kdp.cover(b.trim, pages, b.paper);
    out.push(h('p', { class: 'derived' }, 'Full cover ' + dims.width.toFixed(3) + ' × ' + dims.height.toFixed(3) + ' in, spine ' + dims.spine.toFixed(3) + ' in for ' + pages + ' pages.' +
      (dims.spineText ? ' The title is printed on the spine.' : ' KDP prints spine text from ' + CX.kdp.SPINE_TEXT_MIN_PAGES + ' pages, so the spine stays plain.')));
    out.push(h('p', { class: 'hint' }, 'Download the cover again whenever the page count changes: the spine width follows it.'));
    out.push(h('div', { class: 'actions' }, [
      h('button', { type: 'button', class: 'btn btn-primary', onclick: downloadCover }, 'Download cover PDF'),
      h('button', { type: 'button', class: 'btn', onclick: function () { openStep(4); } }, 'Back to the book pages')
    ]));
    return out;
  }

  // ---------- step 4: check and download ----------
  function body4() {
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
        h('li', null, 'KDP asks whether AI helped make the book. The titles, memories and word lists were written with an AI chat, so answer yes for the text.'),
        h('li', null, 'Read the memories and word lists once before you publish: AI is usually right about what belongs to a decade, but not always.'),
        h('li', null, p.book.print === 'xl' ? 'Your text is 16 pt, so you may say "Large Print" in the title and pick the large print option on KDP.'
          : 'Your text is under 16 pt: leave "Large Print" out of the title and keywords (KDP needs 16 pt for that).'),
        h('li', null, 'Use words like nostalgia, word search, the decades and seniors in your title and keywords, but no trademarks: no band, show, movie, toy or brand names, and no celebrity names.')
      ])
    ];
  }

  // ---------- steps ----------
  var STEPS = [
    { n: 1, title: 'Decades and title', body: body1, chip: function (p) { var ok = !!p.book.author.trim() && P.decades(p).length > 0; return { t: P.decades(p).length ? P.range(p) : 'Pick decades', ok: ok }; } },
    { n: 2, title: 'Puzzles and pages', body: body2, chip: function (p) { var n = P.themes(p).length; return { t: U.plural(n, 'theme') + ' · ' + P.puzzleCount(p) + ' puzzles', ok: n > 0 && P.decades(p).length > 0 }; } },
    { n: 3, title: 'Write the word lists with ChatGPT', body: body3, chip: function (p) { var l = CX.prompts.list(p), d = l.filter(function (x) { return x.done; }).length; return { t: d + ' of ' + l.length + ' prompts', ok: d === l.length }; } },
    { n: 4, title: 'Check and download', body: body4, chip: function (p) { var it = CX.checklist.run(p, { pages: { length: state.printPages } }), bad = it.filter(function (x) { return !x.ok; }).length; return { t: bad ? bad + ' to fix' : 'Ready', ok: !bad }; } }
  ];

  // The sidebar: the book steps, or in cover mode the one cover panel.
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
      if (cc) cc.textContent = CX.cover.design(state.p.cover.design).label + ' · ' + state.printPages + ' pages';
      return;
    }
    STEPS.forEach(function (s) {
      var li = document.getElementById('step' + s.n);
      if (!li) return;
      var c = s.chip(state.p), chip = li.querySelector('.chip');
      chip.textContent = c.t;
      chip.className = 'chip ' + (c.ok === true ? 'done' : c.ok === false && s.n === 4 ? 'fix' : 'todo');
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
    state.result = null;
    if (state.mode !== 'book') { setMode('book'); return; }
    renderSteps();
    var li = document.getElementById('step' + n);
    if (li) li.scrollIntoView({ block: 'nearest' });
  }

  // Book pages or book cover: the header switch swaps the sidebar, the preview and the download.
  function setMode(mode) {
    if (state.mode === mode) return;
    state.mode = mode;
    state.result = null;
    document.getElementById('btnViewBook').setAttribute('aria-pressed', String(mode === 'book'));
    document.getElementById('btnViewCover').setAttribute('aria-pressed', String(mode === 'cover'));
    document.getElementById('app').classList.toggle('mode-cover', mode === 'cover');
    document.getElementById('btnDownloadLabel').textContent = mode === 'cover' ? 'Download cover PDF' : 'Download book PDF';
    renderSteps();
    document.getElementById('steps').scrollTop = 0;
    renderPreview();
  }

  // ---------- preview ----------
  function renderPreview() {
    var p = state.p;
    var print = CX.layout.layoutBook(p, {});
    state.printPages = print.pages.length;
    if (state.mode === 'cover') CX.preview.showCover(CX.cover.build(p, print.pages.length));
    else CX.preview.update(CX.layout.layoutBook(p, { draft: true }), p.seed);
    renderHeads();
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
      var go = await dom.confirm({
        title: 'The book is not finished yet',
        body: bad.map(function (i) { return i.label + ': ' + i.detail; }).concat(['You can download it anyway to have a look.']),
        actions: [{ label: 'Keep working', value: false }, { label: 'Download anyway', value: true, primary: true }]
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
    if (pages < CX.kdp.MIN_PAGES) { dom.toast('Add puzzles first: the cover needs the final page count (at least ' + CX.kdp.MIN_PAGES + ' pages).'); return; }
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

  // ---------- project file ----------
  function hasWork(p) { return Object.keys(p.puzzles).length > 0 || Object.keys(p.eras).length > 0 || p.ai.welcome.length > 0; }

  function exportProject() {
    dom.download(JSON.stringify(state.p, null, 1), slug() + '-project.json', 'application/json');
    dom.toast('Project file saved. Open it later with "Open project file".');
  }

  function importProject(file) {
    var fr = new FileReader();
    fr.onload = async function () {
      var data;
      try { data = JSON.parse(fr.result); } catch (e) { dom.toast('That file is not a project file from this app.'); return; }
      if (!data || !data.book || !data.plan || (data.app && data.app !== 'nostalgia-word-search')) { dom.toast('That file is not a project file from this app.'); return; }
      if (hasWork(state.p)) {
        var ok = await dom.confirm({ title: 'Open this project?', body: 'The book you have open now is replaced. Save it first if you want to keep it.', actions: [{ label: 'Cancel', value: false }, { label: 'Open it', value: true, primary: true }] });
        if (!ok) return;
      }
      state.p = P.normalize(data);
      state.sel = null; state.result = null;
      openStep(firstOpenStep()); renderPreview();
      dom.toast('Project opened.');
    };
    fr.onerror = function () { dom.toast('That file could not be read.'); };
    fr.readAsText(file);
  }

  async function startOver() {
    var ok = await dom.confirm({ title: 'Start a new book?', body: ['Everything in this book is cleared: settings, puzzles, decade pages and cover.', 'Save the project file first if you want to keep it.'], actions: [{ label: 'Cancel', value: false }, { label: 'Clear and start over', value: true, danger: true }] });
    if (!ok) return;
    state.p = P.newProject();
    state.sel = null; state.result = null;
    openStep(1); renderPreview();
  }

  function firstOpenStep() {
    var p = state.p;
    if (!hasWork(p)) return 1;
    return CX.prompts.list(p).every(function (x) { return x.done; }) ? 4 : 3;
  }

  // ---------- start ----------
  function start() {
    state.p = P.newProject();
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
    var app = document.getElementById('app');
    app.hidden = false;
    app.setAttribute('aria-busy', 'false');
  }

  function boot() { dom.registerFonts().then(start, start); }

  CX.app = { state: state, openStep: openStep, setMode: setMode, addReply: addReply, renderPreview: renderPreview };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})(window);
