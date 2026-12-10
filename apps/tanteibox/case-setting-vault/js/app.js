/*
 * Case Setting Vault: pick case settings, download one import file for the chosen TANTEI BOX app,
 * and check name lists for Find the ONE / Single Elimination. Everything runs in the browser;
 * nothing is uploaded. Reads window.TBX_VAULT (js/vault-data.js) and window.TBXRules (js/rules.js).
 */
(function () {
  'use strict';

  var R = window.TBXRules, VAULT = window.TBX_VAULT;
  var STORE = 'tbxVault.v1';

  var APPS = {
    one: {
      name: 'One Grid · Four Answers', tag: '', format: 'one', size: 15,
      desc: 'Adds the settings next to the 69 built-in ones. Nothing is replaced.',
      file: 'tantei-box-one-grid-settings.json'
    },
    floor: {
      name: 'Floor Plan Alibis', tag: 'Premium', format: 'one', size: 12,
      desc: 'Same file type as One Grid. Its 12 × 12 grids take shorter entries.',
      file: 'tantei-box-floor-plan-settings.json'
    },
    four: {
      name: 'Multiple Grids · Four Answers', tag: '', format: 'four', size: 9,
      desc: 'Gets short single-name pools made for its small 9 × 9 grids.',
      file: 'tantei-box-multiple-grids-themes.json'
    }
  };

  var COLL = {};
  VAULT.collections.forEach(function (c) { COLL[c.id] = c; });

  var state = load();
  var cache = {};

  // ------------------------------------------------------------------ helpers
  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function fmt(n) { return Number(n).toLocaleString('en-US'); }
  function plural(n, one, many) { return fmt(n) + ' ' + (n === 1 ? one : (many || one + 's')); }

  function load() {
    var s = { app: 'one', size: 15, picked: [], coll: 'all', query: '' };
    try { var saved = JSON.parse(localStorage.getItem(STORE) || '{}'); Object.assign(s, saved); } catch (e) { /* first visit */ }
    if (!APPS[s.app]) s.app = 'one';
    s.picked = (s.picked || []).filter(function (id) { return VAULT.settings.some(function (x) { return x.id === id; }); });
    return s;
  }
  function save() {
    try { localStorage.setItem(STORE, JSON.stringify({ app: state.app, size: state.size, picked: state.picked, coll: state.coll })); } catch (e) { /* private window */ }
  }

  var toastTimer;
  function toast(msg) {
    var t = $('toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove('show'); }, 2600);
  }

  function download(name, text, type) {
    var blob = new Blob([text], { type: type || 'application/json' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }

  function copy(text) {
    if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(text);
    var ta = document.createElement('textarea');
    ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select();
    try { document.execCommand('copy'); } finally { ta.remove(); }
    return Promise.resolve();
  }

  // The record for the chosen app and grid size, with its check.
  function recordFor(s) {
    var key = s.id + '|' + state.app + '|' + state.size;
    if (cache[key]) return cache[key];
    var app = APPS[state.app], rec, check;
    if (app.format === 'four') { rec = R.toFourGrid(s, state.size); check = R.fourRecordCheck(rec, 0); }
    else { rec = R.toOneGrid(s, state.size); check = R.oneRecordCheck(rec, 0); }
    var weapons = rec.weapons || rec.weapon_eligible;
    var ok = !check.errors.length && weapons.length >= 4 && (!rec.locations || rec.locations.length >= 4) && Math.min(rec.suspects.length, rec.victim_pool.length) >= 6;
    cache[key] = { rec: rec, check: check, ok: ok, cases: Math.min(rec.suspects.length, rec.victim_pool.length) };
    return cache[key];
  }

  // --------------------------------------------------------------- step 1: app
  function renderApps() {
    var box = $('appChoice');
    box.innerHTML = Object.keys(APPS).map(function (k) {
      var a = APPS[k];
      return '<button type="button" class="app-card" role="radio" data-app="' + k + '" aria-checked="' + (state.app === k) + '" tabindex="' + (state.app === k ? 0 : -1) + '">' +
        '<strong>' + esc(a.name) + (a.tag ? '<span class="tag">' + a.tag + '</span>' : '') + '</strong>' +
        '<span class="desc">' + esc(a.desc) + '</span></button>';
    }).join('');
    var sel = $('gridSize'), def = APPS[state.app].size, opts = [];
    for (var n = 6; n <= 26; n++) opts.push('<option value="' + n + '"' + (n === state.size ? ' selected' : '') + '>' + n + ' × ' + n + (n === def ? '  (default)' : '') + '</option>');
    sel.innerHTML = opts.join('');
    $('gridHint').textContent = 'Use the longer side if your grid is not square. Entries longer than ' + state.size + ' letters cannot fit, so the file leaves them out.';
  }

  function setApp(k) {
    if (k === state.app) return;
    state.app = k;
    state.size = APPS[k].size;
    save(); renderApps(); renderCards(); renderTray();
    var b = document.querySelector('.app-card[data-app="' + k + '"]');
    if (b) b.focus();
  }

  // ------------------------------------------------------------ step 2: cards
  function renderChips() {
    var counts = {};
    VAULT.settings.forEach(function (s) { counts[s.collection] = (counts[s.collection] || 0) + 1; });
    var items = [{ id: 'all', title: 'All', n: VAULT.settings.length }].concat(VAULT.collections.map(function (c) { return { id: c.id, title: c.title, n: counts[c.id] }; }));
    $('chips').innerHTML = items.map(function (c) {
      var dot = c.id === 'all' ? '' : '<span class="dot band-' + c.id + '"></span>';
      return '<button type="button" class="chip" data-coll="' + c.id + '" aria-pressed="' + (state.coll === c.id) + '">' + dot + esc(c.title) + ' <span class="muted">' + c.n + '</span></button>';
    }).join('');
  }

  function shown() {
    var q = state.query.trim().toLowerCase();
    return VAULT.settings.filter(function (s) {
      if (state.coll !== 'all' && s.collection !== state.coll) return false;
      if (!q) return true;
      var hay = (s.theme + ' ' + s.blurb + ' ' + COLL[s.collection].title + ' ' + s.style + ' ' + s.weapons.join(' ') + ' ' + s.locations.join(' ') + (s.audience === 'kids' ? ' kids children' : '')).toLowerCase();
      return q.split(/\s+/).every(function (w) { return hay.indexOf(w) !== -1; });
    });
  }

  function renderCards() {
    var list = shown();
    $('cards').innerHTML = list.map(function (s) {
      var r = recordFor(s), picked = state.picked.indexOf(s.id) !== -1, c = COLL[s.collection];
      var weapons = (r.rec.weapons || r.rec.weapon_eligible).length;
      var place = r.rec.locations ? '<span><b>' + r.rec.locations.length + '</b> locations</span>' : '<span><b>' + r.rec.scenes.length + '</b> scenes</span>';
      var cap = r.ok
        ? '<span class="capacity ' + (r.cases >= 30 ? 'ok' : 'low') + '">Enough for ' + (r.cases >= 100 ? '100+' : fmt(r.cases)) + ' cases at ' + state.size + ' × ' + state.size + '</span>'
        : '<span class="capacity low">Needs a bigger grid than ' + state.size + ' × ' + state.size + '</span>';
      return '<article class="card' + (picked ? ' picked' : '') + '" data-id="' + s.id + '">' +
        '<div class="card-band band-' + s.collection + '"></div>' +
        '<div class="card-main">' +
          '<div class="card-top"><span class="coll c-' + s.collection + '">' + esc(c.title) + '</span>' + (s.audience === 'kids' ? '<span class="kids-badge">No murder</span>' : '') + '</div>' +
          '<h3>' + esc(s.theme) + '</h3>' +
          '<p class="blurb">' + esc(s.blurb) + '</p>' +
          '<div class="facts"><span><b>' + fmt(r.rec.suspects.length) + '</b> suspects</span><span><b>' + fmt(r.rec.victim_pool.length) + '</b> ' + (s.audience === 'kids' ? 'owners' : 'victims') + '</span>' +
            '<span><b>' + weapons + '</b> ' + (s.audience === 'kids' ? 'missing items' : 'weapons') + '</span>' + place + '</div>' +
          cap +
        '</div>' +
        '<div class="card-foot">' +
          '<button type="button" class="pick" data-act="pick" aria-pressed="' + picked + '"' + (r.ok ? '' : ' disabled') + ' aria-label="' + (picked ? 'Remove ' : 'Add ') + esc(s.theme) + '"><span class="box" aria-hidden="true"></span>' + (picked ? 'Picked' : 'Pick') + '</button>' +
          '<button type="button" data-act="preview">Preview</button>' +
        '</div></article>';
    }).join('');
    $('empty').hidden = list.length > 0;
    var pickedHere = list.filter(function (s) { return state.picked.indexOf(s.id) !== -1; }).length;
    $('resultCount').textContent = 'Showing ' + plural(list.length, 'setting') + (pickedHere ? ' · ' + pickedHere + ' picked here' : '');
  }

  function togglePick(id) {
    var i = state.picked.indexOf(id);
    if (i === -1) state.picked.push(id); else state.picked.splice(i, 1);
    save(); renderCards(); renderTray(true);
  }

  // ---------------------------------------------------------------- the tray
  function pickedSettings() {
    return VAULT.settings.filter(function (s) { return state.picked.indexOf(s.id) !== -1; });
  }

  function renderTray(bump) {
    var list = pickedSettings(), usable = list.filter(function (s) { return recordFor(s).ok; });
    var app = APPS[state.app];
    $('trayCount').textContent = list.length ? plural(list.length, 'setting') + ' picked' : 'No settings picked yet';
    var skipped = list.length - usable.length;
    $('trayNote').textContent = !list.length ? 'Tick the settings you want, then download one file.'
      : skipped ? skipped + ' of them need a bigger grid and will be left out.'
      : 'One file for ' + app.name + ', grid ' + state.size + ' × ' + state.size + '.';
    $('downloadBtn').disabled = !usable.length;
    $('downloadLabel').textContent = usable.length ? 'Download file for ' + app.name.split(' · ')[0] : 'Download';
    if (bump) { var t = $('tray'); t.classList.remove('bump'); void t.offsetWidth; t.classList.add('bump'); }
  }

  function buildFile() {
    var app = APPS[state.app];
    var records = pickedSettings().filter(function (s) { return recordFor(s).ok; }).map(function (s) { return recordFor(s).rec; });
    var errors = app.format === 'four' ? R.fourFileErrors(records) : R.oneFileErrors(records);
    records.forEach(function (r) {
      var c = app.format === 'four' ? R.fourRecordCheck(r, 0) : R.oneRecordCheck(r, 0);
      errors = errors.concat(c.errors);
    });
    if (errors.length) throw new Error(errors[0]);
    var body = app.format === 'four' ? { schema_version: 1, records: records } : { records: records };
    return { name: app.file, text: JSON.stringify(body, null, 2), count: records.length };
  }

  function onDownload() {
    try {
      var f = buildFile();
      download(f.name, f.text);
      openHow(f);
    } catch (e) {
      toast('Could not build the file: ' + e.message);
    }
  }

  // --------------------------------------------------------- import guidance
  function ui(t) { return '<span class="ui">' + esc(t) + '</span>'; }

  function openHow(done) {
    var app = APPS[state.app], file = done ? done.name : app.file;
    var kids = pickedSettings().some(function (s) { return s.audience === 'kids'; });
    var steps;
    if (app.format === 'four') {
      steps = [
        'Open ' + ui(app.name) + ' in TANTEI BOX and go to the ' + ui('Entries') + ' tab.',
        'Click ' + ui('Create / edit / import themes') + ', then the ' + ui('JSON · multiple themes') + ' tab.',
        'Click ' + ui('Import JSON file(s)') + ' and pick <b>' + esc(file) + '</b>. Click ' + ui('Check input') + ', then ' + ui('Save / import themes') + '. The import merges by ID, so the built-in themes stay.',
        'Pick the new themes under ' + ui('Theme') + ' and generate your book. Keep the grids at ' + state.size + ' × ' + state.size + ' or bigger.'
      ];
    } else {
      steps = [
        'Open ' + ui(app.name) + ' in TANTEI BOX and go to the ' + ui('Entries') + ' tab.',
        'Under “Case settings and words”, click ' + ui('Edit / import word pools') + '.',
        'Scroll to “Import several settings / puzzle pools”, click ' + ui('Choose JSON files') + ' and pick <b>' + esc(file) + '</b>. The settings are added next to the built-in ones; nothing is replaced.',
        'Open ' + ui('Select several case settings') + ', tick the new ones and click ' + ui('Generate') + '. Keep the grid at ' + state.size + ' × ' + state.size + ' or bigger.'
      ];
    }
    var html = (done ? '<div class="done-banner"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 6L9 17l-5-5"/></svg>' + esc(done.name) + ' is in your downloads: ' + plural(done.count, 'setting') + '.</div>' : '') +
      '<ol class="steps-list">' + steps.map(function (s) { return '<li>' + s + '</li>'; }).join('') + '</ol>' +
      '<p class="note">Try it before a big book: in the same window, ' + (app.format === 'four' ? ui('Test generation') : ui('Test current setting')) + ' runs a quick trial and changes nothing.</p>' +
      (kids ? '<p class="note"><b>Kids settings:</b> the word banks print Culprit, Owner, Missing item and Hiding spot. TANTEI BOX marks only its own themes as Kids, so it lists these as Adults: leave ' + ui('Use themes') + ' on ' + ui('All') + '. Read the How to Play page before you publish and change any grown-up wording with the page editor.</p>' : '') +
      '<p class="hint">Settings whose ID starts with <b>tbx-</b> came from this vault. Importing the file again updates them instead of adding copies.</p>';
    $('howTitle').textContent = done ? 'Your file is ready' : 'Import into TANTEI BOX';
    $('howBody').innerHTML = html;
    openLayer($('howModal'));
  }

  // ------------------------------------------------------------------ drawer
  var lastFocus = null, openLayerEl = null;
  function openLayer(el) {
    lastFocus = document.activeElement;
    openLayerEl = el;
    el.hidden = false;
    if (el.id === 'drawer') $('scrim').hidden = false;
    var f = el.querySelector('button, [href], input, select, textarea');
    if (f) f.focus();
  }
  function closeLayer() {
    if (!openLayerEl) return;
    openLayerEl.hidden = true;
    $('scrim').hidden = true;
    openLayerEl = null;
    if (lastFocus) lastFocus.focus();
  }

  function tagList(items, limit, dimFrom) {
    var show = items.slice(0, limit);
    var html = show.map(function (t) { return '<span>' + esc(t) + '</span>'; }).join('');
    if (items.length > limit) html += '<span class="more">+ ' + fmt(items.length - limit) + ' more</span>';
    return '<div class="tags">' + html + '</div>';
  }

  var drawerId = null;
  function openDrawer(id) {
    var s = VAULT.settings.filter(function (x) { return x.id === id; })[0];
    if (!s) return;
    drawerId = id;
    var r = recordFor(s), rec = r.rec, kids = s.audience === 'kids', four = APPS[state.app].format === 'four';
    var left = function (all, kept) { var n = all.length - kept.length; return n > 0 ? '<span>' + n + ' longer left out at ' + state.size + ' × ' + state.size + '</span>' : ''; };
    $('drawerEyebrow').textContent = COLL[s.collection].title + ' · names: ' + s.style;
    $('drawerTitle').textContent = s.theme;
    var weapons = rec.weapons || rec.weapon_eligible;
    var body = '<p class="story">' + esc(s.story) + '</p>' +
      '<div class="story-actions"><button class="btn btn-ghost btn-sm" type="button" id="copyStory">Copy story</button></div>' +
      (four ? '<div class="pool"><h4>Scene titles</h4>' + tagList(rec.scenes, 20) + '</div>' : '') +
      '<div class="pool"><h4>' + (kids ? 'Missing items' : 'Weapons and methods') + left(s.weapons, weapons) + '</h4>' + tagList(weapons, 30) + '</div>' +
      (four ? '<div class="pool"><h4>Evidence objects</h4>' + tagList(rec.evidence.filter(function (e) { return weapons.indexOf(e) === -1; }), 20) + '</div>'
            : '<div class="pool"><h4>' + (kids ? 'Hiding spots' : 'Locations') + left(s.locations, rec.locations) + '</h4>' + tagList(rec.locations, 30) + '</div>' +
              '<div class="pool"><h4>Search words<span>' + rec.words.length + ' in all</span></h4>' + tagList(rec.words.slice(rec.weapons.length + rec.locations.length), 40) + '</div>') +
      '<div class="pool"><h4>Suspects<span>' + fmt(rec.suspects.length) + ' in all</span></h4>' + tagList(rec.suspects, 36) + '</div>' +
      '<div class="pool"><h4>' + (kids ? 'Owners' : 'Victims') + '<span>' + fmt(rec.victim_pool.length) + ' in all</span></h4>' + tagList(rec.victim_pool, 30) + '</div>' +
      (four ? '' : '<p class="note">The story goes in too: TANTEI BOX uses it for its Story Investigation pages. It never names the culprit.</p>') +
      (kids ? '<p class="note">No murder in this setting: something has gone missing. The word banks print Culprit, Owner, Missing item and Hiding spot.</p>' : '');
    $('drawerBody').innerHTML = body;
    $('copyStory').onclick = function () { copy(s.story).then(function () { toast('Story copied'); }); };
    renderDrawerPick();
    openLayer($('drawer'));
  }
  function renderDrawerPick() {
    var s = VAULT.settings.filter(function (x) { return x.id === drawerId; })[0];
    if (!s) return;
    var picked = state.picked.indexOf(s.id) !== -1, ok = recordFor(s).ok;
    var b = $('drawerPick');
    b.disabled = !ok;
    b.textContent = !ok ? 'Needs a bigger grid' : picked ? 'Picked · click to remove' : 'Add to my file';
    b.className = 'btn block ' + (picked ? 'btn-ghost' : 'btn-primary');
  }

  // ------------------------------------------------------------ list checker
  var listApp = 'find-the-one', listText = '', listName = 'my-list';
  function listOpts() {
    var fix = $('listFix').checked;
    if (listApp === 'single') return { app: 'single', fix: fix, count: +$('sCount').value, perPuzzle: +$('sPer').value, overlap: +$('sOverlap').value, oneWord: $('sMode').value === 'one' };
    return { app: 'find-the-one', fix: fix, count: +$('ftoCount').value, perPuzzle: +$('ftoPer').value, rows: +$('ftoRows').value, cols: +$('ftoCols').value, zigzag: $('ftoPath').value === 'zigzag', style: $('ftoStyle').value };
  }

  function renderList() {
    var box = $('listResult');
    if (!listText.trim()) { box.hidden = true; return; }
    var opts = listOpts(), res = R.checkList(listText, opts);
    var pct = Math.min(100, Math.round(100 * res.kept.length / Math.max(1, res.needed)));
    var reasons = [
      ['Not plain A–Z letters (spaces, hyphens, accents or numbers)', res.counts.letters],
      ['Shorter than 3 or longer than ' + res.maxLength + ' letters', res.counts.length],
      ['Reads the same backwards (ANNA, OTTO)', res.counts.palindrome],
      ['Listed twice', res.counts.duplicate],
      ['Looks the same as another entry in your list style', res.counts.style],
      ['Too short for One-word count', res.counts.oneWord]
    ].filter(function (r) { return r[1]; });
    var appName = opts.app === 'single' ? 'Single Elimination' : 'Find the ONE';
    var needText = opts.app === 'single'
      ? (opts.oneWord ? 'one entry per puzzle' : 'at least ' + fmt(res.needed) + ' for these settings')
      : '3 × ' + opts.count + ' puzzles × ' + opts.perPuzzle + ' entries = ' + fmt(res.needed);
    var html = '<h2 class="step-title"><span class="num">3</span> Result</h2>' +
      '<div class="verdict ' + (res.ok ? 'ok' : 'short') + '">' +
        '<div class="big">' + fmt(res.kept.length) + '</div>' +
        '<div style="flex:1"><h3>' + (res.ok ? 'Ready for ' + appName : 'Too short for ' + appName + ' (' + fmt(res.needed - res.kept.length) + ' more needed)') + '</h3>' +
        '<p class="muted">' + fmt(res.kept.length) + ' usable of ' + fmt(res.counts.total) + ' lines · needed: ' + needText + (res.counts.fixed ? ' · ' + plural(res.counts.fixed, 'line') + ' fixed' : '') + '</p>' +
        '<div class="meter" aria-hidden="true"><i style="width:' + pct + '%"></i></div></div>' +
      '</div>' +
      (res.ok ? '' : '<p class="note">Add more entries, or make the book smaller: fewer puzzles or fewer entries per puzzle. TANTEI BOX’s built-in English list has 3,744 names if you only need ordinary first names.</p>') +
      '<div class="result-actions">' +
        '<button class="btn btn-primary" type="button" id="dlClean"' + (res.kept.length ? '' : ' disabled') + '><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v12M7 11l5 5 5-5"/><path d="M5 20h14"/></svg>Download the clean list (.txt)</button>' +
        '<button class="btn btn-ghost" type="button" id="copyClean"' + (res.kept.length ? '' : ' disabled') + '>Copy clean list</button>' +
      '</div>' +
      (reasons.length ? '<details class="reasons"' + (res.ok ? '' : ' open') + '><summary>' + plural(res.removed.length, 'line') + ' removed, and why</summary><table><thead><tr><th>Reason</th><th>Lines</th></tr></thead><tbody>' +
        reasons.map(function (r) { return '<tr><td>' + esc(r[0]) + '</td><td>' + fmt(r[1]) + '</td></tr>'; }).join('') + '</tbody></table>' +
        '<table><thead><tr><th>Removed line</th><th>Why</th></tr></thead><tbody>' +
        res.removed.slice(0, 60).map(function (r) { return '<tr><td>' + esc(r.text) + '</td><td>' + esc(r.why) + '</td></tr>'; }).join('') +
        (res.removed.length > 60 ? '<tr><td colspan="2" class="muted">…and ' + fmt(res.removed.length - 60) + ' more</td></tr>' : '') +
        '</tbody></table></details>' : '<p class="hint">Every line is usable as it is.</p>');
    box.innerHTML = html;
    box.hidden = false;
    var clean = res.kept.join('\n') + '\n';
    $('dlClean').onclick = function () { download(listName.replace(/\.(txt|csv)$/i, '') + '-clean.txt', clean, 'text/plain'); toast('Clean list downloaded'); };
    $('copyClean').onclick = function () { copy(clean).then(function () { toast(plural(res.kept.length, 'entry', 'entries') + ' copied'); }); };
  }

  var listTimer;
  function scheduleList() { clearTimeout(listTimer); listTimer = setTimeout(renderList, 200); }

  function readFile(file) {
    if (!file) return;
    if (file.size > 10000000) { toast('Please use a list smaller than 10 MB.'); return; }
    listName = file.name || 'my-list';
    file.text().then(function (t) {
      listText = t;
      $('listText').value = t.length > 200000 ? t.slice(0, 200000) + '\n…' : t;
      renderList();
      toast(file.name + ' loaded');
    });
  }

  // -------------------------------------------------------------------- tabs
  function setTab(which) {
    ['vault', 'lists'].forEach(function (k) {
      var on = k === which;
      $('tab-' + k).setAttribute('aria-selected', on);
      $('tab-' + k).tabIndex = on ? 0 : -1;
      $('panel-' + k).hidden = !on;
    });
    $('tray').hidden = which !== 'vault';
  }

  // -------------------------------------------------------------------- wire
  function start() {
    var people = VAULT.settings.reduce(function (n, s) { return n + s.suspects.length + s.victims.length; }, 0);
    $('statPeople').textContent = fmt(Math.floor(people / 1000) * 1000) + '+';

    renderApps(); renderChips(); renderCards(); renderTray();
    $('search').value = state.query;

    $('appChoice').addEventListener('click', function (e) { var b = e.target.closest('.app-card'); if (b) setApp(b.dataset.app); });
    $('appChoice').addEventListener('keydown', function (e) {
      var keys = Object.keys(APPS), i = keys.indexOf(state.app);
      if (e.key === 'ArrowRight' || e.key === 'ArrowDown') { e.preventDefault(); setApp(keys[(i + 1) % keys.length]); }
      if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') { e.preventDefault(); setApp(keys[(i + keys.length - 1) % keys.length]); }
    });
    $('gridSize').addEventListener('change', function () { state.size = +this.value; save(); renderApps(); renderCards(); renderTray(); });
    $('chips').addEventListener('click', function (e) {
      var b = e.target.closest('.chip'); if (!b) return;
      state.coll = b.dataset.coll; save(); renderChips(); renderCards();
    });
    $('search').addEventListener('input', function () { state.query = this.value; renderCards(); });
    $('cards').addEventListener('click', function (e) {
      var b = e.target.closest('button'), card = e.target.closest('.card');
      if (!b || !card) return;
      if (b.dataset.act === 'pick') togglePick(card.dataset.id);
      if (b.dataset.act === 'preview') openDrawer(card.dataset.id);
    });
    $('selectShown').addEventListener('click', function () {
      var added = 0;
      shown().forEach(function (s) { if (recordFor(s).ok && state.picked.indexOf(s.id) === -1) { state.picked.push(s.id); added++; } });
      save(); renderCards(); renderTray(true);
      toast(added ? plural(added, 'setting') + ' added' : 'All shown settings are already picked');
    });
    $('clearAll').addEventListener('click', function () { state.picked = []; save(); renderCards(); renderTray(); });
    $('downloadBtn').addEventListener('click', onDownload);
    $('howBtn').addEventListener('click', function () { openHow(null); });
    $('drawerClose').addEventListener('click', closeLayer);
    $('scrim').addEventListener('click', closeLayer);
    $('drawerPick').addEventListener('click', function () { togglePick(drawerId); renderDrawerPick(); });
    document.querySelectorAll('[data-close]').forEach(function (b) { b.addEventListener('click', closeLayer); });
    $('howModal').addEventListener('click', function (e) { if (e.target === this) closeLayer(); });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') closeLayer();
      if (e.key === 'Tab' && openLayerEl) {   // keep focus inside the open drawer or dialog
        var f = [].slice.call(openLayerEl.querySelectorAll('button:not([disabled]), [href], input, select, textarea, summary')).filter(function (x) { return x.offsetParent !== null; });
        if (!f.length) return;
        if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); }
        else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
      }
    });

    // tabs
    $('tab-vault').addEventListener('click', function () { setTab('vault'); });
    $('tab-lists').addEventListener('click', function () { setTab('lists'); });
    document.querySelector('.tabs').addEventListener('keydown', function (e) {
      if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
      var next = $('tab-vault').getAttribute('aria-selected') === 'true' ? 'lists' : 'vault';
      setTab(next); $('tab-' + next).focus();
    });

    // list checker
    $('listApp').addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b) return;
      listApp = b.dataset.app;
      [].forEach.call(this.querySelectorAll('button'), function (x) { x.setAttribute('aria-checked', x === b); });
      $('listOptsFto').hidden = listApp !== 'find-the-one';
      $('listOptsSingle').hidden = listApp !== 'single';
      renderList();
    });
    ['ftoCount', 'ftoPer', 'ftoRows', 'ftoCols', 'ftoPath', 'ftoStyle', 'sCount', 'sPer', 'sOverlap', 'sMode', 'listFix'].forEach(function (id) {
      $(id).addEventListener('input', scheduleList);
      $(id).addEventListener('change', scheduleList);
    });
    $('listText').addEventListener('input', function () { listText = this.value; listName = 'my-list'; scheduleList(); });
    var drop = $('drop'), file = $('listFile');
    drop.addEventListener('click', function () { file.click(); });
    drop.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); file.click(); } });
    file.addEventListener('change', function () { readFile(this.files[0]); this.value = ''; });
    ['dragenter', 'dragover'].forEach(function (t) { drop.addEventListener(t, function (e) { e.preventDefault(); drop.classList.add('over'); }); });
    ['dragleave', 'drop'].forEach(function (t) { drop.addEventListener(t, function (e) { e.preventDefault(); drop.classList.remove('over'); }); });
    drop.addEventListener('drop', function (e) { readFile(e.dataTransfer.files[0]); });
  }

  window.TBXGate.open(start);
})();
