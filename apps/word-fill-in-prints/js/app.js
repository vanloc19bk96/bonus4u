/*
 * app.js: the four steps (book, puzzles and pages, words, make and download), generation
 * (Blob Web Workers with a main-thread fallback), the KDP checklist, the PDF download and the
 * project file. The steps are plain markup in index.html; this file keeps them in step with
 * the state, so typing never loses focus.
 */
(function () {
  'use strict';
  var WF = window.WF, KDP = WF.KDP, Layout = WF.Layout, engine = WF.engine, Words = WF.Words, UI = WF.UI, h = UI.h, plural = UI.plural;

  var MIN_WORDS = 8;             // a list needs at least this many usable words to become a puzzle
  var DEFAULTS = {
    trim: '8.5x11', bleed: false, marginPreset: 'comfortable',
    difficulty: 'medium', gridStyle: 'open', largePrint: false, gridSize: 'auto',
    includeSolutions: true, solutionsPerPage: 4,
    pageNumbers: true, howToPlay: true, contentsPage: true,
    titlePage: false, copyrightPage: false, bookTitle: '', subtitle: '', copyrightHolder: '',
    copyrightYear: new Date().getFullYear(), copyrightNotes: '',
    titlePrefix: 'Puzzle', seed: '',
    noRepeats: true, stripAccents: true, minLen: 3
  };
  var WIZARD_DEFAULTS = { topic: '', audience: 'adults', language: 'English', count: 50, wordsPer: 40, themes: '' };
  var AUDIENCES = ['adults', 'seniors', 'teens', 'kids', 'all'];
  var COUNTS = [25, 50, 100, 150, 200];

  var $ = function (id) { return document.getElementById(id); };
  var form = $('settings');

  var state = {
    settings: null,
    wizard: null,           // the plan of step 1: what the prompts ask for
    otherCount: false,      // the "Other" card is chosen
    wordsText: '',
    prepared: null,         // Words.prepare() result for the current text + options
    puzzles: null,          // generated puzzles
    example: null,          // how-to example puzzle
    generatedKey: null,     // genKey() of the last generation
    genWarnings: [],
    seedUsed: null,
    book: null,
    open: 1,                // the open step, 0 for none
    seen: {},               // steps the user has been through
    busy: null              // { kind: 'generate' | 'export', cancel: fn, text: progress }
  };

  function sanitize(s, defaults) {
    var out = {}, k;
    for (k in defaults) out[k] = s && s[k] !== undefined && typeof s[k] === typeof defaults[k] ? s[k] : defaults[k];
    return out;
  }
  function sanitizeSettings(s) {
    var out = sanitize(s, DEFAULTS);
    if (!KDP.TRIMS.some(function (t) { return t.key === out.trim; })) out.trim = DEFAULTS.trim;
    if (['comfortable', 'minimum'].indexOf(out.marginPreset) < 0) out.marginPreset = DEFAULTS.marginPreset;
    if (['easy', 'medium', 'hard', 'mixed'].indexOf(out.difficulty) < 0) out.difficulty = DEFAULTS.difficulty;
    if (['open', 'blocks'].indexOf(out.gridStyle) < 0) out.gridStyle = DEFAULTS.gridStyle;
    if (['auto', '9', '11', '13', '15', '17'].indexOf(out.gridSize) < 0) out.gridSize = 'auto';
    if ([1, 2, 4, 6].indexOf(out.solutionsPerPage) < 0) out.solutionsPerPage = 4;
    if ([2, 3, 4].indexOf(out.minLen) < 0) out.minLen = 3;
    if (!(out.copyrightYear >= 1900 && out.copyrightYear <= 2100)) out.copyrightYear = DEFAULTS.copyrightYear;
    return out;
  }
  function sanitizeWizard(w) {
    var out = sanitize(w, WIZARD_DEFAULTS);
    if (!(out.count >= 1 && out.count <= 500)) out.count = WIZARD_DEFAULTS.count;
    if (!(out.wordsPer >= 15 && out.wordsPer <= 80)) out.wordsPer = WIZARD_DEFAULTS.wordsPer;
    if (AUDIENCES.indexOf(out.audience) < 0) out.audience = WIZARD_DEFAULTS.audience;
    return out;
  }

  // ------------------------------------------------------------------ form <-> settings
  function buildTrimSelect() {
    [['Popular for puzzle books', true], ['Other KDP sizes', false]].forEach(function (g) {
      $('trim').appendChild(h('optgroup', { label: g[0] }, KDP.TRIMS.filter(function (t) { return !!t.recommended === g[1]; }).map(function (t) {
        return h('option', { value: t.key }, t.label);
      })));
    });
  }

  function setRadio(name, value) {
    Array.prototype.forEach.call(form.querySelectorAll('input[name="' + name + '"]'), function (i) { i.checked = i.value === String(value); });
  }
  function getRadio(name, fallback) {
    var el = form.querySelector('input[name="' + name + '"]:checked');
    return el ? el.value : fallback;
  }

  var SELECTS = ['trim', 'marginPreset', 'gridSize'];
  var TEXT_FIELDS = ['bookTitle', 'subtitle', 'copyrightHolder', 'copyrightNotes', 'titlePrefix'];
  var CHECKS = ['bleed', 'largePrint', 'includeSolutions', 'titlePage', 'copyrightPage', 'howToPlay', 'contentsPage', 'pageNumbers', 'noRepeats', 'stripAccents'];

  function writeForm() {
    var s = state.settings, w = state.wizard;
    SELECTS.forEach(function (k) { $(k).value = s[k]; });
    setRadio('difficulty', s.difficulty);
    setRadio('gridStyle', s.gridStyle);
    CHECKS.forEach(function (k) { $(k).checked = s[k]; });
    TEXT_FIELDS.forEach(function (k) { $(k).value = s[k]; });
    $('minLen').value = s.minLen;
    $('copyrightYear').value = s.copyrightYear;
    $('seed').value = s.seed;
    state.otherCount = COUNTS.indexOf(w.count) < 0;
    setRadio('audience', w.audience);
    setRadio('count', state.otherCount ? 'other' : w.count);
    $('wz-count').value = w.count;
    $('wz-topic').value = w.topic;
    $('wz-themes').value = w.themes;
    $('wz-language').value = w.language;
    $('wz-wordsPer').value = w.wordsPer;
    $('words-input').value = state.wordsText;
    $('paste-input').value = '';
    $('add-result').innerHTML = '';
    readWizard();
    readForm();
  }

  function fieldError(id, msg) {
    $(id + '-error').textContent = msg || '';
    if (msg) $(id).setAttribute('aria-invalid', 'true'); else $(id).removeAttribute('aria-invalid');
  }
  function invalidField() { return form.querySelector('[aria-invalid="true"]'); }

  // Characters the embedded font can't draw (line breaks are fine, they split lines).
  function unprintable(str, bold) {
    var widths = WF.FONT_METRICS[bold ? 'bold' : 'regular'].widths, bad = '';
    for (var i = 0; i < str.length; i++) {
      var ch = str[i];
      if (ch !== '\n' && ch !== '\r' && widths[str.charCodeAt(i)] === undefined && bad.indexOf(ch) < 0) bad += ch;
    }
    return bad;
  }

  function readText(id, bold) {
    var bad = unprintable($(id).value, bold);
    fieldError(id, bad ? 'These characters can’t be printed: ' + bad + '. Use letters, numbers and basic punctuation.' : '');
    if (!bad) state.settings[id] = $(id).value.trim();
  }

  function wholeNumber(id, min, max, msg) {
    var raw = $(id).value.trim(), n = Number(raw), ok = raw !== '' && n === Math.floor(n) && n >= min && n <= max;
    fieldError(id, ok ? '' : msg);
    return ok ? n : null;
  }

  function readForm() {
    var s = state.settings;
    SELECTS.forEach(function (k) { s[k] = $(k).value; });
    s.difficulty = getRadio('difficulty', s.difficulty);
    s.gridStyle = getRadio('gridStyle', s.gridStyle);
    s.minLen = Number($('minLen').value);
    CHECKS.forEach(function (k) { s[k] = $(k).checked; });
    s.seed = $('seed').value.trim();
    TEXT_FIELDS.forEach(function (k) { readText(k, k === 'bookTitle'); });
    var y = wholeNumber('copyrightYear', 1900, 2100, 'Enter a year such as ' + DEFAULTS.copyrightYear + '.');
    if (y !== null) s.copyrightYear = y;
    // a field that is not on the page can't hold the book up
    if (!s.titlePage) fieldError('subtitle', '');
    if (!s.copyrightPage) { fieldError('copyrightYear', ''); fieldError('copyrightNotes', ''); }
    if (!s.titlePage && !s.copyrightPage) fieldError('copyrightHolder', '');
  }

  function readWizard() {
    var w = state.wizard, pick = getRadio('count', 'other');
    w.audience = getRadio('audience', w.audience);
    w.topic = $('wz-topic').value;
    w.themes = $('wz-themes').value;
    w.language = $('wz-language').value;
    state.otherCount = pick === 'other';
    if (state.otherCount) {
      var c = wholeNumber('wz-count', 1, 500, 'Enter a number from 1 to 500.');
      if (c !== null) w.count = c;
    } else {
      w.count = Number(pick);
      $('wz-count').value = w.count;
      fieldError('wz-count', '');
    }
    var wp = wholeNumber('wz-wordsPer', 15, 80, 'Enter a number from 15 to 80.');
    if (wp !== null) w.wordsPer = wp;
  }

  // ------------------------------------------------------------------ words
  function difficultiesUsed(s) { return s.difficulty === 'mixed' ? Layout.LEVELS : [s.difficulty]; }
  function maxGrid(s) {
    return Math.max.apply(null, difficultiesUsed(s).map(function (d) { return Layout.gridFor(s, d).n; }));
  }

  function wordOptions(s) {
    return {
      stripAccents: s.stripAccents, minLen: s.minLen, maxLen: maxGrid(s), noRepeats: s.noRepeats,
      minWords: MIN_WORDS, poolSize: Math.round(Layout.gridFor(s, 'medium').target * 1.8)
    };
  }

  function refreshPrepared() {
    var parsed = Words.parse(state.wordsText);
    state.prepared = Words.prepare(parsed.puzzles, wordOptions(state.settings));
    state.prepared.errors = parsed.errors;
    state.prepared.lists = parsed.puzzles.length;
  }

  // ------------------------------------------------------------------ derived state
  function jobsFor(s, prep, seedStr) {
    var n = prep.puzzles.length;
    return prep.puzzles.map(function (p, i) {
      var d = Layout.difficultyForIndex(i, n, s.difficulty), g = Layout.gridFor(s, d);
      return {
        title: p.title, words: p.words, difficulty: d,
        maxRows: g.n, maxCols: g.n, target: g.target, starters: g.starters, maxGivens: g.maxGivens,
        minWords: Math.min(MIN_WORDS, Math.max(5, Math.round(g.target * 0.4))),
        attempts: 200, improveRounds: 80,
        seed: engine.hashString(seedStr + '|' + i + '|' + p.title + '|' + p.words.join(','))
      };
    });
  }

  // Everything that changes the puzzles themselves (not just how pages look).
  function genKey() {
    var s = state.settings;
    var grids = difficultiesUsed(s).map(function (d) { return JSON.stringify(Layout.gridFor(s, d)); }).join(';');
    return engine.hashString(JSON.stringify(state.prepared.puzzles) + '|' + s.difficulty + '|' + s.seed + '|' + grids);
  }

  function hasPuzzles() { return !!state.puzzles && state.puzzles.length > 0; }
  function isStale() { return hasPuzzles() && state.generatedKey !== genKey(); }

  // Page plan before the puzzles are made: the lists so far, or else the number planned in
  // step 1, with placeholder grids at full size.
  function previewPlan() {
    var s = state.settings, items = state.prepared.puzzles, n = maxGrid(s);
    if (!items.length) for (items = []; items.length < state.wizard.count;) items.push({ title: 'Theme' });
    return Layout.plan(s, items, { rows: n, cols: n });
  }

  function refresh() {
    state.book = hasPuzzles() ? Layout.build(state.settings, state.puzzles, state.settings.howToPlay ? state.example : null) : null;
    var fresh = state.book && !isStale(), plan = fresh ? state.book.plan : previewPlan();
    updateFields(plan);
    renderPrompts();
    renderLists();
    renderMake(checklist(plan, fresh ? state.book : null));
    renderPreview();
  }
  var refreshSoon = UI.debounce(refresh, 200);

  // ------------------------------------------------------------------ steps
  function openStep(n, focus) {
    if (state.open && state.open !== n) state.seen[state.open] = true;
    state.open = n;
    for (var i = 1; i <= 4; i++) {
      var li = $('step' + i), on = i === n;
      li.classList.toggle('open', on);
      li.querySelector('.step-head').setAttribute('aria-expanded', String(on));
      $('step' + i + '-body').hidden = !on;
    }
    renderHeads();
    if (!n) return;
    var head = $('step' + n).querySelector('.step-head');
    if (focus) head.focus({ preventScroll: true });
    $('step' + n).scrollIntoView({ block: 'start' });
  }

  // Opens whatever hides a field, then puts the cursor in it.
  function showField(el) {
    var step = el.closest('.step'), box = el.closest('details');
    if (box) box.open = true;
    openStep(Number(step.id.slice(4)));
    el.focus();
  }

  // ok: true = done, false = needs fixing, null = still to do
  var lastChecks = [];
  function chipFor(n) {
    var w = state.wizard, s = state.settings, p = state.prepared, bad = invalidField();
    if (bad && bad.closest('#step' + n)) return { t: '1 to fix', ok: false };
    if (n === 1) return { t: plural(w.count, 'puzzle'), ok: state.seen[1] ? true : null };
    if (n === 2) return { t: KDP.trimByKey(s.trim).label.replace(/ \(.*/, '') + (s.largePrint ? ' · Large print' : ''), ok: state.seen[2] ? true : null };
    if (n === 3) {
      var got = p.puzzles.length;
      if (!got) return { t: 'To add', ok: null };
      return got >= w.count ? { t: plural(got, 'list'), ok: true } : { t: got + ' of ' + w.count + ' lists', ok: null };
    }
    if (state.busy) return { t: state.busy.kind === 'export' ? 'Saving…' : 'Making…', ok: null };
    if (!hasPuzzles()) return { t: 'To make', ok: null };
    if (isStale()) return { t: 'Make again', ok: null };
    var fix = lastChecks.filter(function (c) { return c.state === 'bad'; }).length;
    return fix ? { t: fix + ' to fix', ok: false } : { t: 'Ready', ok: true };
  }
  function renderHeads() {
    for (var i = 1; i <= 4; i++) {
      var li = $('step' + i), c = chipFor(i), chip = li.querySelector('.step-head .chip');
      chip.textContent = c.t;
      chip.className = 'chip ' + (c.ok === true ? 'done' : c.ok === false ? 'fix' : 'todo');
      li.classList.toggle('state-done', c.ok === true);
      li.classList.toggle('state-fix', c.ok === false);
    }
  }

  // ------------------------------------------------------------------ steps 1 and 2: texts that follow the choices
  function inches(v) { return (Math.round(v * 1000) / 1000) + ' in'; }

  function updateFields(plan) {
    var s = state.settings, w = state.wizard, used = difficultiesUsed(s);
    function size(d) { var n = Layout.gridFor(s, d).n; return n + ' × ' + n; }
    $('wz-count-field').hidden = !state.otherCount;
    $('wz-themes-count').textContent = Words.parseThemes(w.themes).length + ' of ' + w.count;
    $('subtitle-field').hidden = !s.titlePage;
    $('author-field').hidden = !(s.titlePage || s.copyrightPage);
    $('copyright-fields').hidden = !s.copyrightPage;

    $('level-easy').textContent = 'Grids up to ' + size('easy') + ', two or more starter words.';
    $('level-medium').textContent = 'Grids up to ' + size('medium') + ', one or more starter words.';
    $('level-hard').textContent = 'Grids up to ' + size('hard') + ' with more words, one or more starter words.';

    var capped = used.some(function (d) { return Layout.gridFor(s, d).capped; }), gh = $('gridSize-help');
    gh.classList.toggle('warn', capped && s.gridSize !== 'auto');
    gh.textContent = s.gridSize === 'auto'
      ? 'Now: ' + used.map(size).join(', ') + '. Smaller pages get smaller grids.'
      : capped ? 'Too big for this page size' + (s.largePrint ? ' in large print' : '') + ': using ' + size(used[0]) + ' so the squares stay easy to write in.'
        : 'Same size for every level.';

    var items = state.prepared.puzzles, titled = !items.length || items.some(function (p) { return p.title; }), ch = $('contentsPage-help');
    ch.textContent = titled ? 'Every theme with its page number' : 'Needs word lists with theme titles.';
    ch.classList.toggle('warn', !titled && s.contentsPage);

    // Solutions a page: options whose letters would drop under 7 pt can't be picked.
    var avail = plan.availability.solutionsPerPage, sel = $('solutionsPerPage'), sh = $('solutionsPerPage-help');
    $('solutionsPerPage-field').hidden = !s.includeSolutions;
    Array.prototype.forEach.call(sel.options, function (o) {
      o.disabled = !avail[o.value].ok;
      o.textContent = o.value + ' a page' + (avail[o.value].ok ? ' · letters ' + avail[o.value].pt.toFixed(1) + ' pt' : ' (letters too small)');
    });
    sel.value = plan.solutionsPerPage;
    var fallback = plan.solutionsPerPage !== s.solutionsPerPage;
    sh.classList.toggle('warn', fallback);
    sh.textContent = fallback
      ? s.solutionsPerPage + ' a page would print the letters under KDP’s 7 pt minimum, so the book uses ' + plan.solutionsPerPage + '.'
      : 'Fewer a page prints the solutions bigger and adds pages.';

    var n = items.length || w.count, few = plan.pageCount < KDP.MIN_PAGES, many = plan.pageCount > plan.maxPages;
    $('estimate').textContent = 'With ' + plural(n, 'puzzle') + ' the book has ' + plan.pageCount + ' pages and an inside margin of ' + inches(plan.margins.inside) + '.' +
      (few ? ' KDP needs at least ' + KDP.MIN_PAGES + ' pages: add puzzles.' : many ? ' KDP allows at most ' + plan.maxPages + ' pages at this size: use fewer puzzles or more solutions a page.' : '');
    $('kdp-trim').textContent = 'Trim size: ' + KDP.trimByKey(s.trim).label + '. Bleed: ' + (s.bleed ? 'Bleed (PDF only).' : 'No bleed.');
    $('seed-used').hidden = !state.seedUsed;
    if (state.seedUsed) $('seed-used').textContent = 'These puzzles were made with seed ' + state.seedUsed + '. Type it above to get the same grids again.';
    renderHeads();
  }

  // ------------------------------------------------------------------ step 3: prompts
  var prompts = { key: '', list: [], sel: 0, copied: {} };   // copied: prompt index -> the plan it was copied from

  function currentPrompts() {
    var w = state.wizard, s = state.settings;
    var opts = {
      themes: Words.parseThemes(w.themes), count: w.count, wordsPer: w.wordsPer, minLen: Math.max(3, s.minLen), maxLen: Math.min(12, maxGrid(s)),
      audience: w.audience, language: w.language, topic: w.topic, difficulty: s.difficulty === 'mixed' ? 'medium' : s.difficulty
    };
    // Each prompt carries a random code, so it is written again only when the plan changes.
    var key = JSON.stringify(opts);
    if (key !== prompts.key) { prompts.key = key; prompts.list = Words.buildPrompts(opts); prompts.sel = Math.max(0, nextPrompt()); }
    return prompts.list;
  }
  function nextPrompt() {
    for (var i = 0; i < prompts.list.length; i++) if (prompts.list[i].to > state.prepared.lists) return i;
    return -1;
  }

  function renderPrompts() {
    var list = currentPrompts(), have = state.prepared.lists, done = list.filter(function (p) { return p.to <= have; }).length;
    $('prompts-chip').textContent = done + ' of ' + list.length + ' done';
    $('prompts-chip').className = 'chip ' + (done === list.length ? 'done' : 'todo');
    var dots = $('prompt-dots'), hadFocus = dots.contains(document.activeElement);
    dots.hidden = list.length < 2;
    dots.innerHTML = '';
    list.forEach(function (p, i) {
      var ok = p.to <= have;
      var b = h('button', {
        type: 'button', class: 'pn-dot' + (ok ? ' done' : '') + (i === prompts.sel ? ' sel' : ''), title: p.label + (ok ? ' (done)' : ''),
        'aria-label': p.label + (ok ? ', done' : ''), 'aria-pressed': String(i === prompts.sel), onclick: function () { prompts.sel = i; renderPrompts(); }
      }, ok ? '✓' : String(i + 1));
      dots.appendChild(b);
      if (hadFocus && i === prompts.sel) b.focus({ preventScroll: true });
    });

    var cur = list[prompts.sel], finished = cur.to <= have, themes = Words.parseThemes(state.wizard.themes);
    var mine = themes.slice(cur.from - 1, cur.to);
    $('prompt-title').textContent = cur.label;
    $('prompt-done').hidden = !finished;
    $('prompt-note').textContent = mine.length
      ? 'Themes: ' + mine.slice(0, 4).join(', ') + (mine.length > 4 ? ' and ' + (mine.length - 4) + ' more' : '') + (mine.length < cur.to - cur.from + 1 ? '. The AI picks the other ' + (cur.to - cur.from + 1 - mine.length) + '.' : '.')
      : 'The AI picks the themes. To choose them yourself, fill in Themes in step 1.';
    $('prompt-changed').hidden = finished || !prompts.copied[prompts.sel] || prompts.copied[prompts.sel] === prompts.key;
    if ($('prompt-preview').value !== cur.text) $('prompt-preview').value = cur.text;

    var s = state.settings, levels = difficultiesUsed(s);
    var fit = Math.round(levels.reduce(function (a, d) { return a + Layout.gridFor(s, d).target; }, 0) / levels.length);
    $('wz-wordsPer-help').textContent = 'About ' + fit + ' words fit in each grid. Asking for more gives the app more choice, so the grids come out fuller.';
  }

  function copyPrompt() {
    var i = prompts.sel, key = prompts.key;
    UI.copyText(prompts.list[i].text, $('copy-prompt')).then(function (ok) {
      if (!ok) { $('prompt-peek').open = true; $('prompt-preview').select(); return; }
      prompts.copied[i] = key;
      $('prompt-changed').hidden = true;
      if (i > 0) UI.toast('Paste it in the same chat as prompt ' + i + ', so no theme or word repeats.');
    });
  }

  function message(kind, text, notes) {
    return h('div', { class: 'msg ' + kind }, [text, notes && notes.length ? h('ul', null, notes.map(function (n) { return h('li', null, n); })) : null]);
  }

  // Puts the pasted reply under the word lists. Returns false when it held no lists.
  function addReply() {
    var box = $('paste-input'), text = box.value.replace(/```[a-zA-Z]*/g, '').trim(), out = $('add-result');
    function fail(msg, notes) { out.innerHTML = ''; out.appendChild(message('err', msg, notes)); box.focus(); out.scrollIntoView({ block: 'nearest' }); return false; }
    if (!text) return fail('The box is empty. Paste the reply into it first.');
    if (/^You are helping me write a Word Fill-In/.test(text)) return fail('This is the prompt, not the reply.', ['Paste the prompt in the AI chat, then copy what it answers.']);
    var parsed = Words.parse(text), n = parsed.puzzles.length;
    if (!n) return fail('There are no word lists in this reply.', ['Copy the whole reply, with the theme titles.']);
    var before = state.wordsText.replace(/\s+$/, ''), skipped = state.prepared.report.dropped.length;
    box.value = '';
    setWords(before ? before + '\n\n' + text : text);
    prompts.sel = Math.max(0, nextPrompt());
    renderPrompts();

    var notes = parsed.errors.slice(), next = nextPrompt(), weak = state.prepared.report.dropped.length - skipped;
    if (weak > 0) notes.push(plural(weak, 'list') + ' came with fewer than ' + MIN_WORDS + ' usable words: see Your word lists below.');
    var missing = next < 0 ? 0 : prompts.list[next].to - state.prepared.lists, part = next >= 0 && state.prepared.lists >= prompts.list[next].from;
    notes.push(next < 0 ? 'Every prompt is done. Go on to step 4 to make the puzzles.'
      : part ? 'Prompt ' + (next + 1) + ' still misses ' + plural(missing, 'list') + '. Type “continue” in the same chat, then add that part too.'
        : 'Next: copy prompt ' + (next + 1) + ' into the same chat.');
    out.innerHTML = '';
    out.appendChild(message('ok', 'Added ' + plural(n, 'word list') + '.', notes));
    out.scrollIntoView({ block: 'nearest' });
    return true;
  }

  // ------------------------------------------------------------------ step 3: the word lists
  function setWords(text, typed) {
    state.wordsText = text;
    if (!typed) $('words-input').value = text;
    refreshPrepared();
    if (typed) refreshSoon(); else refresh();
  }

  function renderLists() {
    var p = state.prepared, r = p.report, n = p.puzzles.length, ul = $('word-lists'), notes = $('words-notes');
    $('lists-summary').textContent = n ? plural(n, 'puzzle') + ' · ' + plural(p.wordCount, 'word') + ' ready.'
      : state.wordsText.trim() ? 'No usable word list yet.' : 'Nothing yet. The lists you add show up here, one for each puzzle.';
    ul.innerHTML = '';
    p.puzzles.forEach(function (q, i) {
      ul.appendChild(h('li', null, [h('span', { class: 'no' }, i + 1), h('span', { class: 'ct', title: q.title || null }, q.title || 'No title'), h('span', { class: 'n' }, plural(q.words.length, 'word'))]));
    });
    r.dropped.forEach(function (d) {
      ul.appendChild(h('li', { class: 'weak' }, [h('span', { class: 'no' }, '–'), h('span', { class: 'ct', title: d.title }, d.title), h('span', { class: 'n' }, 'only ' + plural(d.count, 'word'))]));
    });

    notes.innerHTML = '';
    var warn = p.errors.slice();
    if (r.dropped.length) warn.push(plural(r.dropped.length, 'list has', 'lists have') + ' fewer than ' + MIN_WORDS + ' usable words and will be left out. Add words to ' + (r.dropped.length === 1 ? 'it' : 'them') + ' under “Type or edit the lists”.');
    if (r.duplicateTitles.length) warn.push('Theme used twice: ' + r.duplicateTitles.slice(0, 6).join(', ') + '.');
    if (warn.length) notes.appendChild(h('div', { class: 'note' }, warn.length === 1 ? warn[0] : h('ul', { style: 'margin-top:0' }, warn.map(function (t) { return h('li', null, t); }))));
    var fixed = r.repeats ? [plural(r.repeats, 'repeated word') + ' removed, so no word is in two puzzles.'] : [];
    r.skipped.slice(0, 200).forEach(function (x) { fixed.push(x.raw + ': ' + x.reason); });
    if (fixed.length) notes.appendChild(h('details', { class: 'fixed-notes' }, [
      h('summary', null, plural(r.repeats + r.skipped.length, 'word') + ' left out (see why)'), h('ul', null, fixed.map(function (t) { return h('li', null, t); }))
    ]));
  }

  async function clearLists() {
    if (!state.wordsText.trim()) return;
    var ok = await UI.confirm({ title: 'Clear every word list?', body: 'All the words you added are removed. Save them to a file first if you may want them back.', actions: [{ label: 'Cancel', value: false }, { label: 'Clear them', value: true, danger: true }] });
    if (ok) setWords('');
  }

  function readFile(input, done) {
    var f = input.files[0];
    if (!f) return;
    var reader = new FileReader();
    reader.onload = function () { input.value = ''; done(String(reader.result)); };
    reader.readAsText(f);
  }

  // ------------------------------------------------------------------ step 4: the checklist
  // book: the laid-out book when the puzzles are up to date, else null.
  function checklist(plan, book) {
    var out = [], n = book ? book.puzzleCount : state.prepared.puzzles.length, pages = plan.pageCount;
    function add(ok, label, detail, step) { out.push({ state: ok === null ? 'wait' : ok ? 'ok' : 'bad', label: label, detail: detail, step: ok === true ? 0 : step || 0 }); }

    if (!n) add(null, 'Word lists', 'Add your word lists first.', 3);
    else add(true, 'Word lists', plural(state.prepared.puzzles.length, 'list') + ', ' + plural(state.prepared.wordCount, 'word') + '.');
    if (n) {
      var more = 0, few = pages < KDP.MIN_PAGES, many = pages > plan.maxPages;
      if (few) while (Layout.countPages(state.settings, n + more, plan.solutionsPerPage, plan.contentsPages) < KDP.MIN_PAGES) more++;
      add(!few && !many, 'Page count', few ? 'Only ' + pages + ' pages. KDP needs at least ' + KDP.MIN_PAGES + ': add ' + plural(more, 'more word list', 'more word lists') + '.'
        : many ? pages + ' pages. KDP allows at most ' + plan.maxPages + ' at this page size: use fewer word lists or more solutions a page.'
          : pages + ' pages (KDP allows ' + KDP.MIN_PAGES + ' to ' + plan.maxPages + ').', few ? 3 : 2);
    }
    if (!book) { add(null, 'Puzzles', isStale() ? 'Make the puzzles again: the words or the grid settings changed.' : 'Make the puzzles above; the other checks follow by themselves.'); return out; }

    add(true, 'One solution each', 'A solver checked every puzzle: there is exactly one way to fill the grid.');
    var sample = [], seen = {};
    book.pages.forEach(function (pg, i) { seen[pg.kind] = (seen[pg.kind] || 0) + 1; if (seen[pg.kind] <= 2) sample.push(i); });
    var v = Layout.validate(book, sample), st = book.stats, minFont = Math.min(v.minFont, st.minListPt, plan.solutionLetterPt || Infinity);
    var room = st.minCell >= Layout.MIN_CELL - 1e-6, textOk = minFont >= KDP.MIN_FONT_PT, lineOk = v.minLine >= KDP.MIN_LINE_PT;
    add(room, 'Room to write', room ? 'The smallest square is ' + inches(st.minCell) + ' wide.' : 'Some squares are only ' + inches(st.minCell) + ' wide, hard to write in. Pick a smaller “Largest grid” or a bigger page.', 2);
    add(textOk && lineOk, 'Text and lines', !textOk ? 'Some text is under 7 pt. Use fewer solutions a page or a bigger page.' : !lineOk ? 'A line is thinner than 0.75 pt.'
      : 'Smallest text ' + minFont.toFixed(1) + ' pt, thinnest line ' + v.minLine + ' pt (KDP needs 7 and 0.75).', 2);
    var inside = !v.outside.length && !st.overflow.length;
    add(inside, 'Margins', inside ? 'Everything prints inside KDP’s safe area.' : st.overflow.length ? 'Puzzle ' + st.overflow[0] + ' has too many words for the page. Use a bigger page or turn off Large print.' : 'Something prints outside the margins. Try Comfortable margins.', 2);
    var fonts = !!(WF.FONT_FILES && WF.FONT_FILES.regular);
    add(fonts, 'Fonts', fonts ? 'Embedded in the PDF, as KDP asks.' : 'The font file did not load (js/fonts.js).');
    return out;
  }

  var MARKS = { ok: '✓', bad: '!', wait: '–' }, SAID = { ok: 'Passed: ', bad: 'To fix: ', wait: 'To do: ' };
  function renderMake(checks) {
    if (checks) {
      lastChecks = checks;
      var ul = $('checks');
      ul.innerHTML = '';
      checks.forEach(function (c) {
        ul.appendChild(h('li', { class: c.state }, [
          h('span', { class: 'mark', 'aria-hidden': 'true' }, MARKS[c.state]),
          h('span', null, [h('span', { class: 'sr-only' }, SAID[c.state]), h('b', null, c.label), h('span', { class: 'detail' }, c.detail),
            c.step ? h('button', { type: 'button', class: 'link-btn', onclick: function () { openStep(c.step, true); } }, 'Go to step ' + c.step) : null])
        ]));
      });
    }
    var n = state.prepared.puzzles.length, busy = !!state.busy, stale = isStale(), made = hasPuzzles() && !stale;
    $('make-chip').textContent = busy ? (state.busy.kind === 'export' ? 'Saving the PDF' : 'Making…') : made ? plural(state.puzzles.length, 'puzzle') + ' ready' : stale ? 'Settings changed' : n ? plural(n, 'puzzle') + ' to make' : 'No words yet';
    $('make-chip').className = 'chip ' + (made && !busy ? 'done' : 'todo');
    $('make-hint').hidden = busy;
    $('make-hint').textContent = !n ? 'Add your word lists in step 3 first.'
      : stale ? 'The words or the grid settings changed after these puzzles were made.'
        : made ? 'Look through the pages on the right, then download the book.' : 'It takes a few seconds. The book then opens on the right.';
    var gen = $('generate');
    gen.hidden = busy;
    gen.textContent = !n ? 'Go to step 3' : stale ? 'Make the puzzles again' : made ? 'Make a new set' : 'Make ' + plural(n, 'puzzle');
    gen.classList.toggle('btn-primary', !made);
    $('cancel').hidden = !busy;
    $('progress').hidden = !busy;

    var gw = $('gen-warnings');
    gw.hidden = busy || stale || !state.genWarnings.length;
    gw.innerHTML = '';
    if (state.genWarnings.length) {
      gw.appendChild(h('b', null, plural(state.genWarnings.length, 'list was', 'lists were') + ' left out'));
      gw.appendChild(h('ul', null, state.genWarnings.map(function (t) { return h('li', null, t); })));
    }

    $('stale-notice').hidden = !stale || busy;
    var why = downloadBlock(), top = $('download'), low = $('download-step');
    top.setAttribute('aria-disabled', String(!!why));
    top.title = why;
    top.classList.toggle('is-busy', !!state.busy && state.busy.kind === 'export');
    low.disabled = !!why;
    low.classList.toggle('btn-primary', !why);
    renderHeads();
  }

  // Why the PDF can't be downloaded now; '' when it can.
  function downloadBlock() {
    if (state.busy) return state.busy.kind === 'export' ? 'The PDF is being made' : 'The puzzles are being made';
    if (!state.book) return state.prepared.puzzles.length ? 'Make the puzzles first' : 'Add your word lists first';
    if (isStale()) return 'Make the puzzles again first: the words or the grid settings changed';
    if (state.book.pageCount > state.book.plan.maxPages) return 'Too many pages for KDP at this page size';
    return '';
  }

  // ------------------------------------------------------------------ progress
  function showProgress(text, done, total) {
    var pct = total ? Math.round(done / total * 100) : 0;
    $('progress-text').textContent = text;
    $('progress-bar').setAttribute('aria-valuenow', pct);
    $('progress-bar').firstElementChild.style.width = pct + '%';
    if (state.busy && state.busy.kind === 'export') $('download').style.setProperty('--p', pct + '%');
  }
  function setBusy(busy) {
    state.busy = busy;
    $('download').style.removeProperty('--p');
    renderMake();
  }
  function actionError(msg) {
    $('action-error').textContent = msg || '';
    if (msg && state.open !== 4) openStep(4);
  }

  // ------------------------------------------------------------------ generation
  var workerUrl = null;
  function getWorkerUrl() {
    if (workerUrl) return workerUrl;
    // file:// pages can't start workers from a path, but a Blob URL works everywhere.
    var src = FillInEngineFactory.toString() +
      '\nvar engine = FillInEngineFactory();\n' +
      'self.onmessage = function (e) {\n' +
      '  var m = e.data;\n' +
      '  try { self.postMessage({ id: m.id, ok: true, puzzle: engine.generatePuzzle(m.opts) }); }\n' +
      '  catch (err) { self.postMessage({ id: m.id, ok: false, error: String(err && err.message || err) }); }\n' +
      '};\n';
    workerUrl = URL.createObjectURL(new Blob([src], { type: 'text/javascript' }));
    return workerUrl;
  }

  // Runs jobs on a pool of Blob workers; falls back to async main-thread chunks if workers fail.
  function runJobs(jobs, onProgress) {
    var results = new Array(jobs.length), done = 0, cancelled = false, workers = [], fallbackTimer = null;
    var settle = {};
    var promise = new Promise(function (resolve, reject) { settle.resolve = resolve; settle.reject = reject; });

    function finishOne(id, puzzle) {
      if (results[id]) return;
      results[id] = puzzle;
      done++;
      onProgress(done, jobs.length);
      if (done === jobs.length) { stopWorkers(); settle.resolve(results); }
    }
    function stopWorkers() { workers.forEach(function (w) { w.terminate(); }); workers = []; }
    function fail(err) { cancelled = true; stopWorkers(); settle.reject(err); }

    function runOnMainThread() {
      WF.App.generationMode = 'main-thread';
      var pending = [];
      for (var i = 0; i < jobs.length; i++) if (!results[i]) pending.push(i);
      var k = 0;
      (function tick() {
        if (cancelled) return;
        var start = Date.now();
        try {
          while (k < pending.length && Date.now() - start < 40) {
            var id = pending[k++];
            finishOne(id, engine.generatePuzzle(jobs[id]));
          }
        } catch (e) { fail(e); return; }
        if (k < pending.length) fallbackTimer = setTimeout(tick, 0);
      })();
    }

    if (!jobs.length) { settle.resolve([]); return { promise: promise, cancel: function () {} }; }
    var size = Math.max(1, Math.min(8, (navigator.hardwareConcurrency || 4) - 1, jobs.length));
    try {
      var url = getWorkerUrl(), next = 0;
      for (var w = 0; w < size; w++) {
        var worker = new Worker(url);
        worker.onmessage = function (e) {
          if (cancelled) return;
          var m = e.data;
          if (!m.ok) { fail(new Error(m.error)); return; }
          finishOne(m.id, m.puzzle);
          if (next < jobs.length) { var j = next++; this.postMessage({ id: j, opts: jobs[j] }); }
        };
        worker.onerror = function (e) {
          if (e && e.preventDefault) e.preventDefault();
          if (cancelled || !workers.length) return;
          stopWorkers();
          runOnMainThread();
        };
        workers.push(worker);
      }
      WF.App.generationMode = 'workers x' + size;
      workers.forEach(function (wk) { if (next < jobs.length) { var j = next++; wk.postMessage({ id: j, opts: jobs[j] }); } });
    } catch (e) {
      stopWorkers();
      runOnMainThread();
    }

    return {
      promise: promise,
      cancel: function () {
        cancelled = true;
        clearTimeout(fallbackTimer);
        stopWorkers();
        settle.reject(new Error('cancelled'));
      }
    };
  }

  function randomSeed() { return String(WF.random.uint32() % 1000000000); }

  // A tiny solved example for the How to Play page, from words no puzzle uses.
  function makeExample(jobs, puzzles, seedStr) {
    var used = {}, spare = [];
    puzzles.forEach(function (p) { p.words.forEach(function (w) { used[w.w] = true; }); });
    jobs.forEach(function (j) { j.words.forEach(function (w) { if (!used[w] && w.length <= 8 && w.length >= 3) { used[w] = true; spare.push(w); } }); });
    if (spare.length < 6) return null;
    var ex = engine.generatePuzzle({
      title: '', words: spare.slice(0, 60), maxRows: 7, maxCols: 9, target: 7, minWords: 4, starters: 1, maxGivens: 3,
      attempts: 120, improveRounds: 40, seed: engine.hashString(seedStr + '|example')
    });
    return ex.error ? null : ex;
  }

  // seed: used when a project file is opened, to get its puzzles back.
  function startGenerate(seed) {
    if (state.busy) return;
    actionError('');
    refreshPrepared();
    if (!state.prepared.puzzles.length) { openStep(3, true); return; }
    var bad = invalidField();
    if (bad) { showField(bad); UI.toast('Fix this field first.'); return; }
    var s = JSON.parse(JSON.stringify(state.settings));
    var seedStr = s.seed || (typeof seed === 'string' && seed) || randomSeed();
    var key = genKey();
    var jobs = jobsFor(s, state.prepared, seedStr);
    var run = runJobs(jobs, function (done, total) { showProgress('Building puzzle ' + done + ' / ' + total, done, total); });
    setBusy({ kind: 'generate', cancel: run.cancel });
    showProgress('Building puzzle 0 / ' + jobs.length, 0, jobs.length);

    run.promise.then(function (results) {
      var puzzles = [], warnings = [], seen = {};
      results.forEach(function (p, i) {
        var name = jobs[i].title ? '“' + jobs[i].title + '”' : 'List ' + (i + 1);
        if (p.error) {
          warnings.push(name + ': only ' + p.placed + ' of ' + p.available + ' words fit in a grid. Add more words (short ones help) and make the puzzles again.');
          return;
        }
        if (seen[p.grid]) { warnings.push(name + ': same grid as another puzzle.'); return; }
        seen[p.grid] = true;
        p.difficulty = jobs[i].difficulty;
        p.id = puzzles.length + 1;
        puzzles.push(p);
      });
      state.puzzles = puzzles;
      state.example = makeExample(jobs, puzzles, seedStr);
      state.genWarnings = warnings;
      state.generatedKey = key;
      state.seedUsed = seedStr;
      state.busy = null;
      refresh();
      if (puzzles.length) UI.toast(plural(puzzles.length, 'puzzle') + ' made and checked.');
      else actionError('No puzzle could be built. Add more words to each list.');
    }, function (err) {
      setBusy(null);
      if (err && err.message !== 'cancelled') actionError('The puzzles could not be made: ' + err.message);
    });
  }

  // The button of step 4. With the puzzles up to date it swaps them all, so it asks first.
  async function onMake() {
    if (hasPuzzles() && !isStale()) {
      if (state.settings.seed) { UI.toast('The seed in step 2 keeps these grids. Empty it to get new ones.'); return; }
      var ok = await UI.confirm({ title: 'Make a new set of puzzles?', body: 'Every grid is replaced by a new one. Your words and settings stay.', actions: [{ label: 'Cancel', value: false }, { label: 'Make a new set', value: true, primary: true }] });
      if (!ok) return;
    }
    startGenerate();
  }

  // ------------------------------------------------------------------ export
  async function download() {
    var why = downloadBlock();
    if (why) {
      if (state.busy) return;
      UI.toast(why + '.');
      openStep(state.prepared.puzzles.length ? 4 : 3, true);
      return;
    }
    var bad = lastChecks.filter(function (c) { return c.state === 'bad'; });
    if (bad.length) {
      var go = await UI.confirm({
        title: 'The book is not ready for KDP yet',
        body: bad.map(function (c) { return c.label + ': ' + c.detail; }).concat(['You can download it anyway to have a look.']),
        actions: [{ label: 'Keep working', value: false }, { label: 'Download anyway', value: true, primary: true }]
      });
      if (!go) return;
    }
    startExport();
  }

  function startExport() {
    if (downloadBlock()) return;
    actionError('');
    var book = state.book, cancelled = false;
    setBusy({ kind: 'export', cancel: function () { cancelled = true; } });
    function stop(msg) { setBusy(null); if (msg) actionError(msg); }

    // Independent re-check of every puzzle (fresh solver run), in small async slices.
    var i = 0, list = state.puzzles;
    (function verifyStep() {
      if (cancelled) { stop(); return; }
      var start = Date.now();
      for (; i < list.length && Date.now() - start < 30; i++) {
        if (!engine.verifyPuzzle(list[i])) { stop('Puzzle ' + list[i].id + ' failed its final check. Please make the puzzles again.'); return; }
      }
      showProgress('Checking puzzle ' + i + ' / ' + list.length, i, list.length);
      setTimeout(i < list.length ? verifyStep : buildPdf, i < list.length ? 0 : 20);
    })();

    function buildPdf() {
      showProgress('Checking the pages…', 0, 1);
      var v = Layout.validate(book);
      if (!v.ok) { stop('The layout check failed (page ' + (v.outside[0] ? v.outside[0].page : '?') + '). Try Comfortable margins or a bigger page.'); return; }
      WF.Pdf.exportBook(book, {
        isCancelled: function () { return cancelled; },
        onProgress: function (done, total) { showProgress('Building page ' + done + ' / ' + total, done, total); }
      }).then(function (res) {
        showProgress('Saving the PDF…', 1, 1);
        setTimeout(function () {
          try {
            UI.download(res.doc.output('blob'), res.fileName);
            stop();
            UI.toast('Book PDF saved: ' + book.pageCount + ' pages.');
          } catch (e) { stop('The PDF could not be saved: ' + e.message); }
        }, 30);
      }, function (err) { stop(err && err.message !== 'cancelled' ? 'The PDF could not be made: ' + err.message : ''); });
    }
  }

  // ------------------------------------------------------------------ preview
  function renderPreview() {
    $('viewer').classList.toggle('is-empty', !state.book);
    if (state.book) WF.Viewer.show(state.book, state.generatedKey + '|' + state.seedUsed);
    else WF.Viewer.showMessage(emptyState());
  }

  function emptyState() {
    var n = state.prepared.puzzles.length, all = n >= state.wizard.count;
    function button(label, primary, fn) { return h('button', { type: 'button', class: 'btn' + (primary ? ' btn-primary' : ''), onclick: fn }, label); }
    return h('div', { class: 'empty-state' }, [
      h('p', { class: 'eyebrow' }, 'Word fill-in books for KDP'),
      h('h2', null, n ? (all ? 'Your word lists are in' : n + ' of ' + state.wizard.count + ' word lists are in') : 'Make a word fill-in puzzle book'),
      h('p', null, n ? (all ? '' : 'Add the rest in step 3, or make these now and add more later. ') + 'The pages show up here.'
        : 'Plan the book, let a free AI chat write the word lists (or use your own), and download a print-ready PDF.'),
      h('div', { class: 'empty-actions' }, n
        ? [button('Make ' + plural(n, 'puzzle'), all, function () { openStep(4); startGenerate(); })]
        : [button('Plan the book', true, function () { openStep(1, true); }), button('I have my own words', false, ownWords)]),
      h('ul', { class: 'feature-grid' }, [
        ['One solution each', 'A solver checks every puzzle before it goes in the book.'],
        ['Three levels', 'Easy, medium and hard, or a mix that gets harder.'],
        ['Ready for KDP', 'Margins, gutter, text size and page count follow KDP’s rules.'],
        ['New grids every time', 'The same words never make the same book twice.']
      ].map(function (f) { return h('li', null, [h('strong', null, f[0]), f[1]]); }))
    ]);
  }

  function ownWords() { showField($('words-input')); $('words-input').scrollIntoView({ block: 'center' }); }

  // ------------------------------------------------------------------ project file
  function hasWork() { return !!(state.wordsText.trim() || state.settings.bookTitle || state.wizard.themes.trim()); }

  function saveProject() {
    var data = { app: 'word-fill-in-prints', version: 1, settings: state.settings, wizard: state.wizard, words: state.wordsText, seedUsed: hasPuzzles() && !isStale() ? state.seedUsed : null };
    var slug = state.settings.bookTitle.toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
    UI.download(JSON.stringify(data), (slug || 'word-fill-in') + '-project.json', 'application/json');
    UI.toast('Project file saved. Open it later with “Open project file”.');
  }

  function load(data) {
    if (state.busy) state.busy.cancel();
    state.settings = sanitizeSettings(data && data.settings);
    state.wizard = sanitizeWizard(data && data.wizard);
    state.wordsText = data && typeof data.words === 'string' ? data.words : '';
    state.puzzles = state.example = state.generatedKey = state.seedUsed = null;
    state.genWarnings = [];
    state.seen = {};
    prompts = { key: '', list: [], sel: 0, copied: {} };
    $('action-error').textContent = '';
    writeForm();
    refreshPrepared();
    refresh();
  }

  async function openProject(text) {
    var data = null;
    try { data = JSON.parse(text); } catch (e) { /* not JSON */ }
    if (!data || data.app !== 'word-fill-in-prints' || !data.settings) { UI.toast('That file is not a project file from this app.'); return; }
    if (hasWork() && !(await UI.confirm({ title: 'Open this project?', body: 'The book you have open now is replaced. Save it first if you want to keep it.', actions: [{ label: 'Cancel', value: false }, { label: 'Open it', value: true, primary: true }] }))) return;
    load(data);
    state.seen = { 1: true, 2: true };
    var n = state.prepared.puzzles.length;
    openStep(n ? 4 : 1);
    if (n && typeof data.seedUsed === 'string') startGenerate(data.seedUsed);   // the same seed gives the same puzzles
    else UI.toast('Project opened.');
  }

  async function startOver() {
    var ok = await UI.confirm({ title: 'Start a new book?', body: ['Everything in this book is cleared: the plan, the words, the settings and the puzzles.', 'Save the project file first if you want to keep it.'], actions: [{ label: 'Cancel', value: false }, { label: 'Clear and start over', value: true, danger: true }] });
    if (!ok) return;
    load(null);
    openStep(1, true);
  }

  // ------------------------------------------------------------------ events
  var OWN_HANDLERS = ['paste-input', 'words-input', 'lists-file', 'prompt-preview'];
  function onFormChange(e) {
    var el = e.target;
    if (OWN_HANDLERS.indexOf(el.id) >= 0) return;
    if (el.hasAttribute('data-wizard')) readWizard();
    else {
      if (el.id === 'solutionsPerPage') state.settings.solutionsPerPage = Number(el.value);
      readForm();
      refreshPrepared();   // grid size (level, page size, large print) limits the word length
    }
    if (e.type === 'input' && /^(text|number|textarea)$/.test(el.type)) refreshSoon(); else refresh();
    if (el.name === 'count' && el.value === 'other' && e.type === 'change') $('wz-count').focus();
  }

  function bind() {
    form.addEventListener('submit', function (e) { e.preventDefault(); });
    form.addEventListener('change', onFormChange);
    form.addEventListener('input', function (e) { if (/^(text|number|textarea)$/.test(e.target.type)) onFormChange(e); });

    Array.prototype.forEach.call(document.querySelectorAll('.step-head'), function (b, i) {
      b.addEventListener('click', function () { openStep(state.open === i + 1 ? 0 : i + 1); });
    });
    Array.prototype.forEach.call(form.querySelectorAll('[data-step]'), function (b) {
      b.addEventListener('click', function () { openStep(Number(b.getAttribute('data-step')), true); });
    });

    $('wz-ideas').addEventListener('click', function () {
      readWizard();
      var have = Words.parseThemes(state.wizard.themes), need = Math.max(0, state.wizard.count - have.length);
      if (!need) { UI.toast('You already have ' + plural(have.length, 'theme') + '.'); return; }
      var ideas = Words.suggestThemes(need, have);
      $('wz-themes').value = state.wizard.themes = have.concat(ideas).join('\n');
      refresh();
      if (ideas.length < need) UI.toast('Added ' + plural(ideas.length, 'idea') + '. Type the rest, or let the AI pick them.');
    });
    $('wz-theme-prompt').addEventListener('click', function () {
      readWizard();
      var w = state.wizard;
      UI.copyText(Words.themePrompt({ count: w.count, topic: w.topic, audience: w.audience, language: w.language, wordsPer: w.wordsPer }), $('wz-theme-prompt')).then(function (ok) {
        if (ok) UI.toast('Paste it in an AI chat, then paste the list it writes into Themes.');
      });
    });

    $('own-words').addEventListener('click', ownWords);
    $('copy-prompt').addEventListener('click', copyPrompt);
    $('add-reply').addEventListener('click', addReply);
    $('paste-input').addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); addReply(); }
    });
    $('words-input').addEventListener('input', function () { setWords($('words-input').value, true); });
    $('lists-open').addEventListener('click', function () { $('lists-file').click(); });
    $('lists-file').addEventListener('change', function () {
      readFile($('lists-file'), function (text) {
        var cur = state.wordsText.trim();
        setWords(cur ? cur + '\n\n' + text : text);
      });
    });
    $('lists-save').addEventListener('click', function () {
      if (!state.wordsText.trim()) { UI.toast('There are no word lists to save yet.'); return; }
      UI.download(state.wordsText, 'word-lists.txt', 'text/plain;charset=utf-8');
    });
    $('lists-clear').addEventListener('click', clearLists);

    $('generate').addEventListener('click', onMake);
    $('remake').addEventListener('click', startGenerate);
    $('cancel').addEventListener('click', function () { if (state.busy) state.busy.cancel(); });
    $('download').addEventListener('click', download);
    $('download-step').addEventListener('click', download);

    $('btnExport').addEventListener('click', saveProject);
    $('btnImport').addEventListener('click', function () { $('fileImport').click(); });
    $('fileImport').addEventListener('change', function () { readFile($('fileImport'), openProject); });
    $('btnStartOver').addEventListener('click', startOver);
    // The work lives in this tab only, so ask before leaving once there is some.
    window.addEventListener('beforeunload', function (e) { if (hasWork()) { e.preventDefault(); e.returnValue = ''; } });
  }

  function start() {
    buildTrimSelect();
    WF.Viewer.init();
    bind();
    load(null);
    openStep(1);
    $('loading').hidden = true;
    $('app').setAttribute('aria-busy', 'false');
    WF.App.ready = true;
  }

  // Test hook (used by the automated browser check; harmless otherwise).
  WF.App = { state: state, ready: false, openStep: openStep, setWords: setWords, openProject: openProject, refresh: refresh };

  WF.Preview.installFonts();
  Promise.all([
    UI.registerFonts(),
    document.fonts.load('400 12px ' + WF.Preview.FAMILY), document.fonts.load('700 12px ' + WF.Preview.FAMILY)
  ]).then(start, start);
})();
