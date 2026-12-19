/*
 * The app: a header switch between the book pages (four steps) and the cover, each with its own
 * sidebar and preview. The puzzles are made in the browser, in the background (ui/pool.js). Nothing is kept in the browser: the work lives in the open tab until it is saved
 * to a project file. Each step body is rebuilt only when its structure changes, so typing never
 * loses focus.
 */
(function (root) {
  'use strict';
  var CX = root.CX, U = CX.util, P = CX.plan, X = CX.kakuro, dom = CX.dom, h = dom.h;

  var state = { p: null, mode: 'book', open: 1, printPages: 0, busy: false, otherCount: false, making: null, coverGroup: 'all', dpi: 300 };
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

  // ---------- step 1: the book ----------
  function body1() {
    var p = state.p, pl = p.plan, b = p.book;
    var out = [h('p', { class: 'lead' }, 'How many kakuro puzzles does the book hold, and what is it called?')];
    var other = state.otherCount || P.COUNTS.indexOf(pl.count) === -1;
    out.push(h('div', { class: 'field' }, [h('div', { class: 'field-label' }, 'How many puzzles?'), h('div', { class: 'cards' }, P.COUNTS.map(function (n) {
      return radio('count', String(n), n === 100 ? 'The usual size' : null, !other && pl.count === n, function () { setCount(n); });
    }).concat([radio('count', 'Other', P.MIN_COUNT + ' to ' + P.MAX_COUNT, other, function () { setCount(pl.count, true); })])), h('div', { class: 'hint' }, (p.book.perPage > 1 ? p.book.perPage + ' puzzles a page' : 'One puzzle a page') + ' (you can change it in step 3). The app makes every puzzle in step 2.')]));
    if (other) {
      var cnt = h('input', { class: 'input', id: 'fCount', type: 'number', min: P.MIN_COUNT, max: P.MAX_COUNT, value: pl.count });
      cnt.addEventListener('change', function () { setCount(+cnt.value, true); });
      out.push(field('Number of puzzles', cnt, null, 'fCount'));
    }

    out.push(h('h3', { class: 'sub-head' }, 'Title and author'));
    var title = h('input', { class: 'input', id: 'fTitle', value: b.title, maxlength: 140 });
    title.addEventListener('input', function () { b.title = title.value; changed(); });
    var ideas = h('div', { class: 'chips ideas' });
    var sub = h('textarea', { class: 'textarea short', id: 'fSub', rows: 2, maxlength: 220 });
    sub.value = b.subtitle;
    sub.addEventListener('input', function () { b.subtitle = sub.value; changed(); });
    var author = h('input', { class: 'input', id: 'fAuthor', value: b.author, maxlength: 80, placeholder: 'For example: Number Nook Press' });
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
    out.push(h('div', { class: 'field' }, [h('label', { for: 'fTitle' }, 'Book title'), title, h('div', { class: 'hint' }, 'Leave it empty to use the gray text, or click an idea. “Kakuro” and “cross sums” are what buyers search for.'), ideas]));
    out.push(field('Subtitle', sub, 'Leave it empty to use the gray text: it says what the book really has, so buyers get what the cover promises.', 'fSub'));
    out.push(field(h('span', null, ['Pen name ', h('span', { class: 'req' }, '*')]), author, 'Printed on the cover and the title page.', 'fAuthor'));
    out.push(next(2, 'Next: make the puzzles'));
    return out;
  }

  // other: the "Other" card, which stays chosen even on a preset number
  function setCount(n, other) {
    state.p.plan.count = P.validCount(n) || U.clamp(Math.round(+n) || 100, P.MIN_COUNT, P.MAX_COUNT);
    state.otherCount = !!other;
    changed(true);
  }

  // ---------- step 2: the puzzles ----------
  function body2() {
    var p = state.p, pl = p.plan;
    var out = [h('p', { class: 'lead' }, 'Choose the grid and the level, then let the app make the puzzles. Every puzzle is made and solved by the app before it goes in the book.')];
    out.push(h('div', { class: 'field' }, [h('div', { class: 'field-label' }, 'Grid size'), h('div', { class: 'cards' }, X.SIZES.map(function (s) {
      return radio('size', s.label + ' · ' + s.n + '\u00a0×\u00a0' + s.n, s.hint, pl.size === s.n, function () { pl.size = s.n; changed(true); });
    }))]));
    var levels = [{ id: 'mixed', label: 'Mixed', help: 'Easy first, then harder and harder, each level with its own opening page.' }].concat(X.LEVELS);
    out.push(h('div', { class: 'field' }, [h('div', { class: 'field-label' }, 'Level'), h('div', { class: 'cards' }, levels.map(function (l) {
      return radio('level', l.label, l.help, pl.level === l.id, function () { pl.level = l.id; changed(true); });
    })), h('div', { class: 'hint' }, 'The level is measured: the app solves each puzzle the way a person does and notes the hardest step it needs.')]));
    if (pl.level === 'mixed') out.push(mixField(pl));

    function extra(key, label, small) { return check(label, small, pl[key], function (v) { pl[key] = v; changed(); }); }
    out.push(h('div', { class: 'field' }, [h('div', { class: 'field-label' }, 'Pages in the book'), h('div', { class: 'stack' }, [
      extra('owner', 'This book belongs to', 'A page for a name and the dates, nice for a gift'),
      extra('contents', 'Contents', 'The parts of the book and their page numbers'),
      extra('chart', 'Combination tables', 'Every sum and the digits that make it, the solver’s best friend'),
      extra('log', 'Puzzle log', 'A page to tick off each puzzle'),
      extra('stars', 'Difficulty stars', 'One to four stars at the top of each puzzle')
    ]), h('div', { class: 'hint' }, 'Always in the book: title page, copyright, how to play with a worked example, solutions and the closing page.')]));

    out.push(h('h3', { class: 'sub-head' }, 'Make the puzzles'));
    var panel = h('div', { class: 'make-panel', id: 'makePanel' });
    out.push(panel);
    var list = h('ul', { class: 'ch-list pz-list', id: 'pzList' });
    out.push(list);
    setTimeout(function () { renderMake(); renderList(); }, 0);
    out.push(next(3, 'Next: pages and print'));
    return out;
  }

  // The share of each level in a mixed book, with the number of puzzles it comes to.
  function mixField(pl) {
    var note = h('div', { class: 'hint' }), boxes = {};
    function tell() {
      note.textContent = 'In percent. The book gets ' + P.levelCounts(state.p).map(function (x) { return x.n + ' ' + X.level(x.id).label.toLowerCase(); }).join(', ') + '. Put 0 to leave a level out.';
    }
    var grid = h('div', { class: 'mix' }, X.LEVELS.map(function (l) {
      var i = boxes[l.id] = h('input', { class: 'input', id: 'fMix-' + l.id, type: 'number', min: 0, max: 100, value: pl.mix[l.id] });
      i.addEventListener('change', function () {
        pl.mix[l.id] = U.clamp(Math.round(+i.value) || 0, 0, 100);
        // a book of nothing is no book: the last level keeps its share
        if (!X.LEVELS.some(function (x) { return pl.mix[x.id]; })) pl.mix[l.id] = 100;
        i.value = pl.mix[l.id];
        tell(); changed(); renderMake(); renderList();
      });
      return h('div', null, [h('label', { for: 'fMix-' + l.id }, l.label), i]);
    }));
    tell();
    return h('div', { class: 'field' }, [h('div', { class: 'field-label' }, 'How much of each level'), grid, note]);
  }

  // The make panel: what is done, the button, and the progress while making.
  function renderMake() {
    var panel = document.getElementById('makePanel');
    if (!panel) return;
    var p = state.p, all = P.puzzles(p), todo = P.todo(p), mk = state.making;
    var old = todo.filter(function (x) { return P.status(p, x) === 'old'; }).length, done = all.length - todo.length;
    panel.innerHTML = '';
    panel.appendChild(h('div', { class: 'pn-head' }, [h('b', null, 'Your puzzles'), h('span', { class: 'chip ' + (todo.length ? 'todo' : 'done') }, done + ' of ' + all.length + ' ready')]));
    if (mk) {
      var bar = h('span', { style: 'width:' + Math.round(mk.done / Math.max(1, mk.total) * 100) + '%' });
      panel.appendChild(h('div', { class: 'progress' }, bar));
      panel.appendChild(h('p', { class: 'progress-label' }, mk.stage || ('Making puzzle ' + Math.min(mk.done + 1, mk.total) + ' of ' + mk.total + '…')));
      panel.appendChild(h('div', { class: 'actions first' }, h('button', { type: 'button', class: 'btn', onclick: function () { mk.halt(); } }, 'Stop')));
      return;
    }
    var label = !done && !old ? 'Make ' + all.length + ' puzzles' : old && todo.length === old ? 'Remake ' + U.plural(old, 'puzzle') + ' for the new settings' : todo.length ? 'Make the ' + U.plural(todo.length, 'puzzle') + ' still to make' : 'All puzzles are ready';
    if (old) panel.appendChild(h('p', { class: 'hint' }, U.plural(old, 'puzzle was', 'puzzles were') + ' made for other settings (grid size or level). They stay out of the book until they are made again.'));
    else if (!todo.length) panel.appendChild(h('p', { class: 'hint' }, 'Every puzzle is ready. Click View to see one, or New version to swap it for another.'));
    else panel.appendChild(h('p', { class: 'hint' }, 'About ' + estimateTime(todo.length) + '. You can look through the book on the right while the app works.'));
    panel.appendChild(h('div', { class: 'actions first' }, [
      h('button', { type: 'button', class: 'btn btn-primary', disabled: !todo.length, onclick: makeAll }, label),
      done ? h('button', { type: 'button', class: 'btn', onclick: freshSet, title: 'Throws these puzzles away and makes a whole new set' }, 'New set of puzzles') : null
    ]));
    panel.appendChild(h('p', { class: 'hint small' }, 'Your book has its own random start, so its puzzles are not in anyone else’s book. No puzzle appears twice in a book.'));
  }

  // A whole new set: a new random start for the book, then every puzzle made again.
  async function freshSet() {
    var ok = await dom.confirm({ title: 'Make a new set of puzzles?', body: ['Every puzzle of this book is replaced by a new one. Your title, settings and cover stay.', 'Save the project file first if you want to keep the puzzles you have.'], actions: [{ label: 'Cancel', value: false }, { label: 'Make a new set', value: true, primary: true }] });
    if (!ok) return;
    state.p.seed = U.randomSeed();
    state.p.puzzles = {};
    renderMake(); renderList(); changed();
    makeAll();
  }

  function estimateTime(n) {
    var per = { 9: 0.05, 11: 0.1, 13: 0.18, 15: 0.4 }[state.p.plan.size], s = Math.ceil(n * per / Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 4) - 1)) + 1);
    return s < 60 ? Math.max(5, Math.ceil(s / 5) * 5) + ' seconds' : Math.ceil(s / 60) + (s <= 60 ? ' minute' : ' minutes');
  }

  function renderList() {
    var ul = document.getElementById('pzList');
    if (!ul) return;
    var p = state.p;
    ul.innerHTML = '';
    P.puzzles(p).forEach(function (x) {
      var st = P.status(p, x), d = p.puzzles[x.id], lv = X.level(st === 'empty' ? P.levelOf(p, x) : d.level);
      ul.appendChild(h('li', { class: st === 'ok' ? 'full' : st === 'old' ? 'old' : 'empty' }, [
        h('span', { class: 'no' }, String(x.no)),
        h('span', null, [lv.label, ' ', h('span', { class: 'meta' }, st === 'empty' ? '' : '· ' + X.modelOf(d).runs.length + ' sums')]),
        h('span', { class: 'n' }, st === 'ok' ? '✓ ready' : st === 'old' ? 'other settings' : 'to make'),
        st === 'empty' ? h('span') : h('button', { type: 'button', class: 'mini', onclick: function () { viewPuzzle(x); } }, 'View')
      ]));
    });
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
        var x = todo[at++], prev = p.puzzles[x.id], ver = prev ? prev.ver : 0, pz = null;
        for (var t = 0; t < 4 && !pz && !mk.stop; t++) {
          var made = await crew.make(P.job(p, x, ver, undefined, t));
          // stopped, or the settings changed while it was made: the puzzle is not for this book any more
          if (mk.stop || state.p !== p) return;
          pz = P.keep(p, x, made, ver);
        }
        if (mk.stop) return;
        if (!pz) failed.push(x.no);
        mk.done++;
        if (Date.now() - shown > 120) { shown = Date.now(); renderMake(); }
        if (Date.now() - last > 1500) { last = Date.now(); renderList(); renderHeads(); refresh(); }
      }
    }
    try {
      var crewAll = [];
      for (var i = 0; i < crew.size; i++) crewAll.push(worker());
      await Promise.all(crewAll);
    } catch (e) {
      dom.toast('The puzzles could not be made: ' + e.message);
    } finally {
      crew.end();
      if (state.making === mk) state.making = null;
    }
    if (state.p !== p) return;
    P.arrange(p);   // each level from the shortest solve to the longest
    var made = mk.done - failed.length;
    dom.toast(mk.stop ? 'Stopped. ' + U.plural(made, 'puzzle') + ' made; click the button again to go on.' : failed.length ? U.plural(made, 'puzzle') + ' made. Puzzle ' + failed.join(', ') + ' could not be made: click the button again.' : U.plural(made, 'puzzle') + ' made and checked.');
    renderMake(); renderList();
    changed();
  }
  function stopMaking() { if (state.making) state.making.halt(); }

  // ---------- one puzzle, to look at or swap ----------
  function boardSvg(d, solved) {
    var n = d.n, c = 30, W = n * c, clues = X.clues(d);
    var s = ['<svg xmlns="http://www.w3.org/2000/svg" viewBox="-1 -1 ' + (W + 2) + ' ' + (W + 2) + '" role="img" aria-label="Puzzle grid">'];
    for (var i = 0; i < n * n; i++) {
      var x = (i % n) * c, y = Math.floor(i / n) * c, t = d.grid[i], q = clues[i];
      s.push('<rect class="cell' + (t === '#' ? ' black' : '') + '" x="' + x + '" y="' + y + '" width="' + c + '" height="' + c + '"/>');
      if (q) {
        s.push('<line class="diag" x1="' + x + '" y1="' + y + '" x2="' + (x + c) + '" y2="' + (y + c) + '"/>');
        if (q.across) s.push('<text class="clue" text-anchor="end" x="' + (x + c - 2) + '" y="' + (y + 10) + '">' + q.across + '</text>');
        if (q.down) s.push('<text class="clue" x="' + (x + 2) + '" y="' + (y + c - 2.5) + '">' + q.down + '</text>');
      } else if (t !== '#' && solved) s.push('<text class="let answer" x="' + (x + c / 2) + '" y="' + (y + c / 2 + 5) + '">' + t + '</text>');
    }
    s.push('</svg>');
    return s.join('');
  }

  function viewPuzzle(x) {
    var p = state.p, solved = false;
    var body = h('div', { class: 'pz-view' }), art = h('div', { class: 'pz-art' }), facts = h('ul', { class: 'pz-facts' });
    function draw() {
      var d = p.puzzles[x.id], lv = X.level(d.level);
      art.innerHTML = boardSvg(d, solved);
      facts.innerHTML = '';
      [
        lv.label + ' · ' + d.n + ' × ' + d.n + ' · ' + X.modelOf(d).runs.length + ' sums.',
        'Solved by the app in ' + U.plural(d.rounds, 'round') + ' through the grid' + (d.tries ? ', with ' + U.plural(d.tries, '“what if” step') : ', one sure step at a time, no guessing') + '. One answer only.',
        P.status(p, x) === 'old' ? 'Made for other settings: it stays out of the book until it is made again.' : null
      ].filter(Boolean).forEach(function (t) { facts.appendChild(h('li', null, t)); });
    }
    draw();
    body.appendChild(art); body.appendChild(facts);
    openModal('Puzzle ' + x.no, body, [
      { label: 'Show the answer', run: function () { solved = !solved; draw(); this.textContent = solved ? 'Hide the answer' : 'Show the answer'; }, keep: true },
      { label: 'New version', run: async function () {
        var bt = this, d = p.puzzles[x.id], ver = (d.ver || 0) + 1, crew = CX.pool.crew(1), pz = null;
        if (state.making) { dom.toast('Wait until the puzzles are made.'); return; }
        bt.disabled = true; bt.textContent = 'Making…';
        for (var t = 0; t < 4 && !pz; t++) pz = P.keep(p, x, await crew.make(P.job(p, x, ver, P.status(p, x) === 'ok' ? X.effort(d) : undefined, t)), ver);
        crew.end();
        bt.disabled = false; bt.textContent = 'New version';
        if (!pz) { dom.toast('No new version this time: try again.'); return; }
        if (state.p !== p) return;
        draw(); renderList(); renderMake(); changed(); dom.toast('Puzzle ' + x.no + ' replaced.');
      }, keep: true },
      { label: 'Close', primary: true }
    ]);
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

  // ---------- step 3: pages and print ----------
  function body3() {
    var p = state.p, b = p.book, t = p.text;
    var out = [h('p', { class: 'lead' }, 'The page size and print, and the words around the puzzles.')];
    out.push(field('Page size', select('fTrim', CX.kdp.TRIMS.map(function (x) { return { v: x.id, t: x.label + ' – ' + x.hint }; }), b.trim, function (v) { b.trim = v; changed(true); }), null, 'fTrim'));
    out.push(field('Text size', select('fPrint', Object.keys(CX.layout.PRINT).map(function (k) { return { v: k, t: CX.layout.PRINT[k].label }; }), b.print, function (v) { b.print = v; changed(true); }),
      b.print === 'large' ? 'Large print: the text and the sums in the grid are 16 pt or bigger where the page allows. The checklist in step 4 tells you if they are.'
        : 'For the titles, rules and notes. The grid is as big as the page allows.', 'fPrint'));
    var bk = CX.layout.layoutBook(estimateProject(), {}), per = b.perPage;
    // every number a page that keeps squares and lists big enough, with their sizes
    var perOpts = bk.options.map(function (o) {
      return { v: o.per, t: (o.per === 1 ? '1 a page – the biggest grid' : o.per + ' a page') + ' · squares ' + (o.cell / 72).toFixed(2) + ' in, sums ' + Math.round(o.num) + ' pt' };
    });
    if (!bk.fits[per]) perOpts.push({ v: per, t: per + ' a page (too many: ' + bk.per + ' are used)' });
    var most = bk.options[bk.options.length - 1].per;
    out.push(field('Puzzles a page', select('fPerPage', perOpts, per, function (v) { b.perPage = +v; changed(true); }),
      !bk.fits[per] ? per + ' ' + P.sizeText(p) + ' puzzles do not fit on one page' + (b.print === 'large' ? ' in large print' : '') + ': the book uses ' + bk.per + ' a page. Pick a bigger page or a smaller grid (step 2) for more.'
        : (most === 1 ? 'With this page size and grid' + (b.print === 'large' ? ' in large print' : '') + ', one a page is the most that stays easy to read. A bigger page or a smaller grid (step 2) gives more.' : 'Up to ' + most + ' a page with this page size and grid' + (b.print === 'large' ? ' in large print' : '') + ': the list only has numbers that keep the squares big enough to write in. Each level starts on a new page.'), 'fPerPage'));
    var solOpts = [{ v: 0, t: 'As many as fit (' + bk.sol.most + ' a page · digits ' + bk.sol.digits[bk.sol.most] + ' pt)' }].concat(bk.sol.options.map(function (n) { return { v: n, t: n + ' a page · digits ' + bk.sol.digits[n] + ' pt' + (bk.sol.sums[n] ? '' : ', no sums') }; }));
    if (b.solPer && bk.sol.options.indexOf(b.solPer) < 0) solOpts.push({ v: b.solPer, t: b.solPer + ' a page (' + bk.sol.per + ' are used)' });
    out.push(field('Solutions a page', select('fSolPer', solOpts, b.solPer, function (v) { b.solPer = +v; changed(true); }),
      'Fewer a page prints the solutions bigger and adds pages. “No sums”: the clue squares stay empty, because their sums would be under 7 pt.', 'fSolPer'));
    out.push(h('div', { class: 'field' }, [h('div', { class: 'field-label' }, 'Clue squares'), h('div', { class: 'cards' }, [['black', 'Black', 'The classic look, white sums'], ['gray', 'Light gray', 'Saves ink, black sums'], ['white', 'White', 'Only a diagonal line, for pencil notes']].map(function (o) {
      return radio('clue', o[1], o[2], b.clue === o[0], function () { b.clue = o[0]; changed(true); });
    }))]));
    out.push(field('Paper', select('fPaper', CX.kdp.PAPERS.map(function (x) { return { v: x.id, t: x.label }; }), b.paper, function (v) { b.paper = v; changed(); }), null, 'fPaper'));
    var est = h('p', { class: 'derived' });
    live.push(function () {
      var book = CX.layout.layoutBook(estimateProject(), {}), G = book.G;
      est.textContent = 'With every puzzle in, the book has ' + book.pages.length + ' pages. ' + (book.per > 1 ? book.per + ' puzzles a page, squares ' : 'Squares ') + (G.cell / 72).toFixed(2) + ' in wide, sums ' + Math.round(G.num) + ' pt; ' + book.sol.per + ' solutions a page.' +
        (book.pages.length < CX.kdp.MIN_PAGES ? ' KDP needs at least ' + CX.kdp.MIN_PAGES + ' pages: add puzzles in step 1.' : '');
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
    out.push(next(4, 'Next: check and download'));
    return out;
  }

  // The project with every puzzle in: the ones still to make borrow a made one (or a stand-in).
  var estimate = { key: '', p: null };
  function estimateProject() {
    var p = state.p, b = p.book, pl = p.plan;
    var key = JSON.stringify([b.trim, b.print, b.paper, b.perPage, b.solPer, pl.count, pl.size, pl.level, pl.mix, pl.owner, pl.contents, pl.chart, pl.log, P.printed(p).length, p.text.welcome.length]);
    if (estimate.key === key) return estimate.p;
    var copy = U.clone(p), made = P.printed(p)[0], stand = made ? made.data : standIn(pl);
    P.puzzles(copy).forEach(function (x) {
      if (P.status(copy, x) === 'ok') return;
      copy.puzzles[x.id] = Object.assign({}, stand, { level: P.levelOf(copy, x), spec: P.specKey(P.spec(copy, x)) });
    });
    estimate = { key: key, p: copy };
    return copy;
  }
  // A puzzle for page estimates before any is made (never printed): made once per size.
  var stands = {};
  function standIn(pl) {
    if (!stands[pl.size]) stands[pl.size] = X.puzzle({ n: pl.size, level: 'easy', seed: 'estimate' });
    return Object.assign({}, stands[pl.size], { ver: 0 });
  }

  // ---------- cover mode ----------
  function coverBody() {
    var p = state.p, c = p.cover, b = p.book, pages = state.printPages || CX.layout.layoutBook(estimateProject(), {}).pages.length;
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
      var pl = p.plan, key = JSON.stringify([b.title, b.subtitle, b.author, b.trim, b.print, b.paper, b.perPage, P.bookCount(p), pl.level, pl.mix, pl.chart, pl.size, state.printPages, p.seed]);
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
    out.push(h('p', { class: 'derived' }, 'Full cover ' + dims.width.toFixed(3) + ' × ' + dims.height.toFixed(3) + ' in, spine ' + dims.spine.toFixed(3) + ' in for ' + pages + ' pages.' +
      (dims.spineText ? ' The title is printed on the spine.' : ' KDP prints spine text from ' + CX.kdp.SPINE_TEXT_MIN_PAGES + ' pages, so the spine stays plain.')));
    out.push(h('p', { class: 'hint' }, 'Download the cover again whenever the page count changes: the spine width follows it.'));
    out.push(h('div', { class: 'actions' }, [
      h('button', { type: 'button', class: 'btn btn-primary', onclick: downloadCover }, 'Download cover PDF'),
      h('button', { type: 'button', class: 'btn', onclick: function () { downloadCanva('cover'); } }, 'Cover for Canva (.pptx)'),
      h('button', { type: 'button', class: 'btn', onclick: function () { downloadPng('cover'); } }, 'Cover as a picture (.png)'),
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
        h('li', null, 'KDP asks whether AI helped make the book. The puzzles were made by this app’s own program, not written by an AI chat; answer the way that fits your other content.'),
        h('li', null, 'In your KDP description, say what the book really has (the subtitle and back cover do): “' + P.levelText(p).toLowerCase() + ', ' + P.sizeText(p) + ' grids' + (p.plan.chart ? ', combination tables' : '') + ', solutions at the back”. Buyers who get what they expected leave good reviews.'),
        h('li', null, 'Look through a few puzzles before you publish: click View in step 2, and New version swaps any puzzle you do not like.')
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
        h('li', null, 'Each puzzle and solution: one picture for every puzzle and one for every solution, in the folders puzzles and solutions. Place them in Canva, on a website or in a newsletter, at any layout you like.'),
        h('li', null, 'Every page: one picture for each of the ' + book.pages.length + ' pages, numbered in page order, at the real page size.'),
        h('li', null, 'Pictures carry the fonts of the book. A big book takes a minute or two; the blue button at the top shows how far it is.')
      ])
    ];
  }

  // ---------- steps ----------
  var STEPS = [
    { n: 1, title: 'The book', body: body1, chip: function (p) { return { t: p.plan.count + ' puzzles', ok: !!p.book.author.trim() }; } },
    { n: 2, title: 'Make the puzzles', body: body2, chip: function (p) {
      if (state.making) return { t: 'Making ' + state.making.done + ' of ' + state.making.total, ok: null };
      var d = p.plan.count - P.todo(p).length; return { t: d === p.plan.count ? 'All ' + d + ' ready' : d + ' of ' + p.plan.count + ' ready', ok: d === p.plan.count };
    } },
    { n: 3, title: 'Pages and print', body: body3, chip: function (p) { return { t: CX.kdp.trim(p.book.trim).label + (P.largePrint(p) ? ' · Large print' : ''), ok: true }; } },
    { n: 4, title: 'Check and download', body: body4, chip: function (p) { var it = CX.checklist.run(p, { pages: { length: state.printPages } }), bad = it.filter(function (x) { return !x.ok; }).length; return { t: bad ? bad + ' to fix' : 'Ready', ok: !bad }; } }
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
        if (state.mode === 'cover') CX.preview.showCover(CX.cover.build(p, P.printed(p).length ? print.pages.length : CX.layout.layoutBook(estimateProject(), {}).pages.length));
        else CX.preview.update(CX.layout.layoutBook(p, { draft: true }), p.seed);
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
        body: bad.map(function (i) { return i.label + ': ' + i.detail; }).concat([blocked ? 'You can download it anyway to have a look.' : 'The PDF is ready for KDP as it is: no page is blank and the puzzle numbers run without a gap.']),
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
    if (!P.printed(p).length || pages < CX.kdp.MIN_PAGES) { dom.toast('Make the puzzles first: the cover needs the final page count (at least ' + CX.kdp.MIN_PAGES + ' pages).'); return; }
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

  // The pages or each puzzle and solution (a .zip of PNG pictures), or the cover (one PNG).
  async function downloadPng(kind) {
    if (state.busy) return;
    var p = state.p, book = CX.layout.layoutBook(p, {}), n = book.pages.length;
    if (!P.printed(p).length || (kind === 'cover' && n < CX.kdp.MIN_PAGES)) { dom.toast('Make the puzzles first' + (kind === 'cover' ? ': the cover needs the final page count (at least ' + CX.kdp.MIN_PAGES + ' pages).' : '.')); return; }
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

  // An editable copy of the same pages for Canva (a .pptx, which Canva imports box by box).
  async function downloadCanva(kind) {
    if (state.busy) return;
    var p = state.p, book = CX.layout.layoutBook(p, {}), PPTX = 'application/vnd.openxmlformats-officedocument.presentationml.presentation';
    if (!P.printed(p).length || book.pages.length < CX.kdp.MIN_PAGES) { dom.toast('Make the puzzles first: the ' + (kind === 'cover' ? 'cover needs the final page count' : 'book needs its pages') + ' (at least ' + CX.kdp.MIN_PAGES + ' pages).'); return; }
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
  function hasWork(p) { return Object.keys(p.puzzles).length > 0 || !!p.book.title.trim() || !!p.book.author.trim(); }

  function exportProject() {
    dom.download(JSON.stringify(state.p), slug() + '-project.json', 'application/json');
    dom.toast('Project file saved. Open it later with "Open project file".');
  }

  function importProject(file) {
    var fr = new FileReader();
    fr.onload = async function () {
      var data;
      try { data = JSON.parse(fr.result); } catch (e) { dom.toast('That file is not a project file from this app.'); return; }
      if (!data || !data.book || !data.plan || !data.puzzles) { dom.toast('That file is not a project file from this app.'); return; }
      if (hasWork(state.p)) {
        var ok = await dom.confirm({ title: 'Open this project?', body: 'The book you have open now is replaced. Save it first if you want to keep it.', actions: [{ label: 'Cancel', value: false }, { label: 'Open it', value: true, primary: true }] });
        if (!ok) return;
      }
      stopMaking();
      state.p = P.normalize(data); state.otherCount = false;
      openStep(firstOpenStep()); renderPreview();
      dom.toast('Project opened: ' + U.plural(P.printed(state.p).length, 'puzzle') + ' ready.');
    };
    fr.readAsText(file);
  }

  async function startOver() {
    var ok = await dom.confirm({ title: 'Start a new book?', body: ['Everything in this book is cleared: settings, puzzles and cover.', 'Save the project file first if you want to keep it.'], actions: [{ label: 'Cancel', value: false }, { label: 'Clear and start over', value: true, danger: true }] });
    if (!ok) return;
    stopMaking();
    state.p = P.newProject(); state.otherCount = false;
    openStep(1); renderPreview();
  }

  function firstOpenStep() {
    var p = state.p;
    if (!Object.keys(p.puzzles).length) return 1;
    return P.todo(p).length ? 2 : 4;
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

  CX.app = { state: state, openStep: openStep, setMode: setMode, renderPreview: renderPreview, viewPuzzle: viewPuzzle, makeAll: makeAll };
  boot();
})(window);
