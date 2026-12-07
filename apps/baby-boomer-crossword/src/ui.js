'use strict';

/*
 * Baby Boomer Crossword: the app shell, laid out like the other Bonus4U makers.
 * Sidebar steps (1 The book · 2 Write the puzzles with ChatGPT · 3 Puzzles ·
 * 4 Check and download) and a preview of
 * two-page spreads drawn from the same page layout as the PDF.
 */

const { TRIM_SIZES, DEFAULT_SETTINGS, DEFAULT_TITLE_FORMAT, gutterForPageCount } = require('./constants');
const { parseWordList, parsePrompt2Blocks, parsePuzzleHead } = require('./parser');
const PR = require('./prompts');
const { generatePuzzle } = require('./crossword');
const { buildPagePlan, computeMaxGrid, boardForPuzzle, puzzleTitle } = require('./layout');
const { validateState } = require('./validate');
const { renderPageSvg } = require('./render-preview');
const { exportPdf, fileBaseName } = require('./render-pdf');
const { runSelfTest } = require('./selftest');
const { hasFonts } = require('./typeset');

const LARGE_PRINT_CELL_IN = 0.45;
const STORAGE_KEY = 'bbcw:project:v1';
const REGEN_DELAY_MS = 700;

const SAMPLE_RAW = `RADIO | Kitchen companion before TV dinners
BEATLES | British band that sparked Beatlemania
MUSTANG | Ford pony car introduced in 1964
TRANSISTOR | Tiny device that powered pocket radios
SOCKHOP | Casual school dance in the gym
POLAROID | Instant camera brand name
SITAR | Indian string instrument heard in 60s rock
PEACE | Antiwar symbol of the late 1960s
APOLLO | NASA program that reached the Moon
DINER | Chrome counter spot for milkshakes
RECORD | Vinyl disc spun on the hi-fi
DRIVEIN | Outdoor cinema viewed from the car
EDSEL | Ill-fated Ford model of the late 1950s
TWIST | Dance craze popularized by Chubby Checker
`;

function uid() {
  return 'p' + Math.random().toString(36).slice(2, 9);
}

function randomSeed() {
  return (Math.random() * 0xffffffff) >>> 0 || 1;
}

// The sample shows what a page looks like; ChatGPT's first reply replaces it.
function samplePuzzle() {
  return { id: uid(), title: 'Nostalgia Starter', raw: SAMPLE_RAW, entries: [], result: null, sample: true };
}

/** Puzzles that count as written (the untouched sample does not). */
function realPuzzles() {
  return state.puzzles.filter((p) => !p.sample && p.entries && p.entries.length >= 3);
}

function freshSettings() {
  return { ...DEFAULT_SETTINGS, trim: { ...DEFAULT_SETTINGS.trim }, seed: randomSeed() };
}

const state = { version: 2, settings: freshSettings(), puzzles: [samplePuzzle()] };

let plan = null;
let validation = null;
let openStepNo = 1;
let selId = state.puzzles[0].id;
let boardOpts = { gutter: gutterForPageCount(24), pageCount: 24 };
let busy = false;
const regenTimers = new Map();

/* ================= helpers ================= */

function $(id) {
  return document.getElementById(id);
}

function h(tag, attrs, children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of [].concat(children == null ? [] : children)) {
    if (c == null || c === false) continue;
    el.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
  }
  return el;
}

function plural(n, word) {
  return `${n} ${word}${n === 1 ? '' : 's'}`;
}

function debounce(fn, ms) {
  let t = null;
  return (...args) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...args), ms);
  };
}

function yieldToUi() {
  return new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve, 0)));
}

function isTyping(el) {
  return !!el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));
}

/* ================= settings ================= */

function applyAutoMaxGrid() {
  const pageCount = plan && plan.pageCount ? plan.pageCount : Math.max(24, Math.round(state.puzzles.length * 1.3));
  boardOpts = { gutter: gutterForPageCount(pageCount), pageCount };
  state.settings.maxGrid = computeMaxGrid(state.settings, boardOpts);
}

function readSettingsFromForm() {
  const trim = TRIM_SIZES.find((t) => t.id === $('trimSize').value) || TRIM_SIZES[5];
  const per = document.querySelector('#answersPer [aria-pressed="true"]');
  const count = Math.round(Number($('puzzleCount').value));
  state.settings = {
    ...state.settings,
    theme: $('theme').value.trim(),
    puzzleCount: Number.isFinite(count) && count >= 3 ? Math.min(300, count) : DEFAULT_SETTINGS.puzzleCount,
    bookTitle: $('bookTitle').value.trim(),
    titlePage: $('titlePage').checked,
    trim: { w: trim.w, h: trim.h },
    bleed: $('bleed').checked,
    cellSize: LARGE_PRINT_CELL_IN,
    puzzleTitleFormat: $('puzzleTitleFormat').value.trim() || DEFAULT_TITLE_FORMAT,
    cluesColumns: 2,
    cluesPlacement: 'same',
    answerKey: $('answerKey').checked,
    answersPerPage: per ? Number(per.dataset.per) : 4,
    pageNumbers: $('pageNumbers').checked,
    seed: state.settings.seed || randomSeed(),
    filledBlocks: false,
  };
  applyAutoMaxGrid();
}

function setAnswersPer(n) {
  document.querySelectorAll('#answersPer [data-per]').forEach((b) => {
    b.setAttribute('aria-pressed', String(Number(b.dataset.per) === n));
  });
}

function writeSettingsToForm() {
  const s = state.settings;
  const trim =
    TRIM_SIZES.find((t) => Math.abs(t.w - s.trim.w) < 0.01 && Math.abs(t.h - s.trim.h) < 0.01) || TRIM_SIZES[5];
  $('trimSize').value = trim.id;
  $('theme').value = s.theme || '';
  $('puzzleCount').value = String(s.puzzleCount || DEFAULT_SETTINGS.puzzleCount);
  renderAudienceCards();
  renderLevelChips();
  $('bookTitle').value = s.bookTitle || '';
  $('titlePage').checked = !!s.titlePage;
  $('bleed').checked = !!s.bleed;
  s.cellSize = LARGE_PRINT_CELL_IN;
  $('puzzleTitleFormat').value = s.puzzleTitleFormat || DEFAULT_TITLE_FORMAT;
  $('answerKey').checked = s.answerKey !== false;
  setAnswersPer(s.answersPerPage || 4);
  $('pageNumbers').checked = s.pageNumbers !== false;
  syncAnswerFields();
  applyAutoMaxGrid();
}

function syncAnswerFields() {
  $('answersPerField').hidden = !$('answerKey').checked;
  const bits = [];
  if (!$('pageNumbers').checked) bits.push('no page numbers');
  if ($('bleed').checked) bits.push('bleed');
  $('printNote').textContent = bits.length ? bits.join(' · ') : 'page numbers, no bleed';
}

/* ================= persistence ================= */

function serializableState() {
  return {
    version: state.version,
    settings: state.settings,
    puzzles: state.puzzles.map((p) => ({
      id: p.id,
      title: p.title || '',
      raw: p.raw || '',
      seed: p.seed || null,
      sample: p.sample ? true : undefined,
      result: p.result || null,
    })),
  };
}

function loadProjectData(data) {
  if (!data || !data.settings || !Array.isArray(data.puzzles)) throw new Error('this is not a crossword project file');
  state.version = 2;
  state.settings = {
    ...DEFAULT_SETTINGS,
    ...data.settings,
    trim: { ...DEFAULT_SETTINGS.trim, ...(data.settings.trim || {}) },
  };
  state.puzzles = data.puzzles.map((p) => ({
    id: p.id || uid(),
    title: p.title || '',
    raw: p.raw || '',
    seed: p.seed || null,
    sample: !!p.sample,
    entries: [],
    result: p.result && Array.isArray(p.result.grid) ? p.result : null,
  }));
  if (!state.puzzles.length) state.puzzles.push(samplePuzzle());
  selId = state.puzzles[0].id;
}

const autosave = debounce(() => {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(serializableState()));
  } catch (e) {
    /* storage full or blocked: the project can still be saved as a file */
  }
}, 800);

function restoreAutosave() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return false;
    loadProjectData(JSON.parse(raw));
    return true;
  } catch (e) {
    return false;
  }
}

/* ================= puzzles ================= */

function parsePuzzle(puzzle) {
  const parsed = parseWordList(puzzle.raw, state.settings.maxGrid);
  puzzle.entries = parsed.entries;
  puzzle.parseWarnings = parsed.warnings;
  return parsed;
}

function generateOne(puzzle, seed) {
  parsePuzzle(puzzle);
  puzzle.seed = seed || puzzle.seed || randomSeed();
  puzzle.pending = false;
  puzzle.result =
    puzzle.entries.length >= 3
      ? generatePuzzle(puzzle, boardForPuzzle(state.settings, puzzle.entries, boardOpts), puzzle.seed, 0).result
      : null;
}

function indexOfId(id) {
  return state.puzzles.findIndex((p) => p.id === id);
}

function selected() {
  return state.puzzles[indexOfId(selId)] || state.puzzles[0];
}

function rowStatus(p) {
  const n = p.entries ? p.entries.length : 0;
  if (p.pending) return { cls: '', text: 'Updating…' };
  if (n < 3) return { cls: 'bad', text: n ? `${plural(n, 'word')}, needs 3` : 'No words yet' };
  if (!p.result) return { cls: '', text: plural(n, 'word') };
  const left = p.result.unplaced.length;
  if (left) return { cls: 'warn', text: `${p.result.placed.length} of ${n} words fit` };
  return { cls: 'ok', text: `${plural(n, 'word')} · ${p.result.rows} × ${p.result.cols}` };
}

function renderPuzzleList() {
  const ul = $('puzzleList');
  ul.textContent = '';
  const total = state.puzzles.length;
  state.puzzles.forEach((p, i) => {
    const st = rowStatus(p);
    const title = (p.title || '').trim() || 'Untitled puzzle';
    const li = h('li', { class: p.id === selId ? 'sel' : '', 'data-id': p.id }, [
      h('span', { class: 'no' }, String(i + 1)),
      h('div', { class: 'ct' }, [
        h('b', null, title),
        h('span', { class: 'st ' + st.cls }, st.text),
      ]),
      h('div', { class: 'acts' }, [
        h('button', { type: 'button', title: 'Move up', 'aria-label': `Move puzzle ${i + 1} up`, disabled: i === 0, onclick: (e) => { e.stopPropagation(); move(p.id, -1); } }, '↑'),
        h('button', { type: 'button', title: 'Move down', 'aria-label': `Move puzzle ${i + 1} down`, disabled: i === total - 1, onclick: (e) => { e.stopPropagation(); move(p.id, 1); } }, '↓'),
        h('button', { type: 'button', class: 'x', title: 'Delete', 'aria-label': `Delete puzzle ${i + 1}`, disabled: total === 1, onclick: (e) => { e.stopPropagation(); removePuzzle(p.id); } }, '×'),
      ]),
    ]);
    li.tabIndex = 0;
    li.setAttribute('aria-current', p.id === selId ? 'true' : 'false');
    li.addEventListener('click', () => selectPuzzle(p.id, true));
    li.addEventListener('keydown', (e) => {
      if (e.target === li && (e.key === 'Enter' || e.key === ' ')) {
        e.preventDefault();
        selectPuzzle(p.id, true);
      }
    });
    ul.appendChild(li);
  });
}

function updateRow(p) {
  const li = document.querySelector(`#puzzleList li[data-id="${p.id}"]`);
  if (!li) return;
  const st = rowStatus(p);
  li.querySelector('.ct b').textContent = (p.title || '').trim() || 'Untitled puzzle';
  const s = li.querySelector('.st');
  s.className = 'st ' + st.cls;
  s.textContent = st.text;
}

function renderEditor() {
  const p = selected();
  if (!p) return;
  const i = indexOfId(p.id);
  $('edHeading').textContent = `Puzzle ${i + 1}`;
  if (document.activeElement !== $('edTitle')) $('edTitle').value = p.title || '';
  if (document.activeElement !== $('edWords')) $('edWords').value = p.raw || '';
  renderEditorStatus(p);
}

function renderEditorStatus(p) {
  const box = $('edStatus');
  box.textContent = '';
  const n = p.entries ? p.entries.length : 0;
  if (p.pending) {
    box.appendChild(h('p', { class: 'hint' }, 'Updating the grid…'));
  } else if (n < 3) {
    box.appendChild(h('div', { class: 'msg err' }, 'Add at least 3 lines like MUSTANG | Ford pony car introduced in 1964.'));
  } else if (p.result) {
    const r = p.result;
    const where = p.layoutMode === 'next' ? 'clues on the facing page' : 'grid and clues on one page';
    box.appendChild(h('p', { style: 'margin:0' }, [h('b', null, plural(r.placed.length, 'word')), ` · grid ${r.rows} × ${r.cols} · ${where}`]));
    if (r.unplaced.length) {
      box.appendChild(
        h('div', { class: 'msg warn' }, [
          'Left out of the grid: ',
          h('b', null, r.unplaced.join(', ')),
          '. Click New layout, or swap in shorter words.',
        ])
      );
    }
  }
  const warns = p.parseWarnings || [];
  if (warns.length) {
    const ul = h('ul', null, warns.slice(0, 5).map((w) => h('li', null, w)));
    if (warns.length > 5) ul.appendChild(h('li', null, `…and ${warns.length - 5} more`));
    box.appendChild(h('div', { class: 'msg warn' }, ['Some lines were skipped:', ul]));
  }
}

function selectPuzzle(id, jump) {
  selId = id;
  document.querySelectorAll('#puzzleList li').forEach((li) => {
    const on = li.dataset.id === id;
    li.classList.toggle('sel', on);
    li.setAttribute('aria-current', String(on));
  });
  renderEditor();
  if (jump) goToPuzzle(indexOfId(id));
}

function scheduleRegen(id) {
  clearTimeout(regenTimers.get(id));
  regenTimers.set(
    id,
    setTimeout(() => {
      regenTimers.delete(id);
      const p = state.puzzles[indexOfId(id)];
      if (!p) return;
      generateOne(p, p.seed);
      refresh();
      updateRow(p);
      if (p.id === selId) renderEditorStatus(p);
    }, REGEN_DELAY_MS)
  );
}

function addPuzzle() {
  const p = { id: uid(), title: '', raw: '', entries: [], result: null };
  state.puzzles.push(p);
  selId = p.id;
  renderPuzzleList();
  renderEditor();
  refresh();
  $('edTitle').focus();
}

function move(id, dir) {
  const i = indexOfId(id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= state.puzzles.length) return;
  [state.puzzles[i], state.puzzles[j]] = [state.puzzles[j], state.puzzles[i]];
  renderPuzzleList();
  renderEditor();
  refresh();
}

function removePuzzle(id) {
  const i = indexOfId(id);
  if (i < 0 || state.puzzles.length === 1) return;
  const [removed] = state.puzzles.splice(i, 1);
  if (selId === id) selId = state.puzzles[Math.min(i, state.puzzles.length - 1)].id;
  renderPuzzleList();
  renderEditor();
  refresh();
  const name = (removed.title || '').trim();
  toast(`Deleted puzzle ${i + 1}${name ? ` (${name})` : ''}`, {
    action: 'Undo',
    onAction: () => {
      state.puzzles.splice(Math.min(i, state.puzzles.length), 0, removed);
      selId = removed.id;
      renderPuzzleList();
      renderEditor();
      refresh();
    },
  });
}

function duplicateSelected() {
  const src = selected();
  const i = indexOfId(src.id);
  const copy = { id: uid(), title: src.title ? `${src.title} (copy)` : '', raw: src.raw, entries: [], result: null };
  state.puzzles.splice(i + 1, 0, copy);
  generateOne(copy, randomSeed());
  selId = copy.id;
  renderPuzzleList();
  renderEditor();
  refresh();
  goToPuzzle(i + 1);
}

/* ================= building grids ================= */

function setBusy(text) {
  busy = !!text;
  $('busy').hidden = !text;
  $('busy').textContent = text || '';
  $('app').setAttribute('aria-busy', String(busy));
  ['btnGenerateAll', 'btnRegen'].forEach((id) => ($(id).disabled = busy));
  const add = $('btnAddReply');
  if (add) add.disabled = busy;
}

/** which: 'all' | 'missing' | 'oversized' */
async function generateAll(which) {
  readSettingsFromForm();
  const mode = which || 'all';
  const max = state.settings.maxGrid;
  const targets = state.puzzles.filter((p) => {
    if (mode === 'all' || !p.result) return true;
    return mode === 'oversized' && (p.result.rows > max || p.result.cols > max);
  });
  try {
    for (let i = 0; i < targets.length; i++) {
      setBusy(`Building grids ${i + 1} of ${targets.length}…`);
      await yieldToUi();
      generateOne(targets[i], mode === 'all' ? randomSeed() : targets[i].seed);
    }
  } finally {
    setBusy(null);
  }
  renderPuzzleList();
  renderEditor();
  refresh();
}

/* ================= plan, steps, checks ================= */

function refresh() {
  readSettingsFromForm();
  state.puzzles.forEach((p) => parsePuzzle(p));
  plan = buildPagePlan(state);
  validation = validateState(state, plan);
  renderChips();
  renderChecks();
  previewUpdate();
  const p = selected();
  if (p && !p.pending) renderEditorStatus(p);
  // keep the prompt dots current, but never under the user's cursor
  if (openStepNo === 2 && !$('body2').contains(document.activeElement)) renderPromptStep();
  autosave();
}

const refreshSoon = debounce(refresh, 250);

function setStepState(n, stateName, chipCls, chipText) {
  const li = $(`step${n}`);
  li.classList.toggle('state-done', stateName === 'done');
  li.classList.toggle('state-fix', stateName === 'fix');
  const chip = $(`chip${n}`);
  chip.className = `chip ${chipCls}`;
  chip.textContent = chipText;
}

function renderChips() {
  const s = state.settings;
  setStepState(1, 'done', 'done', `${s.puzzleCount} puzzles · ${s.trim.w} × ${s.trim.h} in`);

  const list = PR.promptList(s.puzzleCount, realPuzzles().length);
  const done = list.filter((p) => p.done).length;
  if (done === list.length) setStepState(2, 'done', 'done', `${done} of ${list.length} prompts`);
  else setStepState(2, '', 'todo', `${done} of ${list.length} prompts`);

  const broken = state.puzzles.filter((p) => !p.entries || p.entries.length < 3).length;
  if (broken) setStepState(3, 'fix', 'fix', `${broken} to fix`);
  else setStepState(3, realPuzzles().length ? 'done' : '', realPuzzles().length ? 'done' : 'todo', state.puzzles.some((p) => p.sample) ? 'Sample only' : plural(state.puzzles.length, 'puzzle'));

  if (validation.errorCount) setStepState(4, 'fix', 'fix', `${validation.errorCount} to fix`);
  else if (validation.warnCount) setStepState(4, '', 'todo', `${plan.pageCount} pages · check`);
  else setStepState(4, 'done', 'done', `Ready · ${plan.pageCount} pages`);

  const dl = $('btnDownload');
  dl.setAttribute('aria-disabled', String(!!validation.errorCount));
  dl.title = validation.errorCount ? 'Fix the items in step 4 first' : 'Download the inside of the book as a PDF';
  updatePageEstimate();
}

function puzzleLink(i) {
  return h('button', { type: 'button', class: 'link-btn', onclick: () => focusPuzzle(i) }, `Open puzzle ${i + 1}`);
}

function renderChecks() {
  const s = state.settings;
  $('bookFacts').textContent = `${plan.pageCount} pages · ${plural(state.puzzles.length, 'puzzle')} · ${s.trim.w} × ${s.trim.h} in · inside margin ${plan.gutter} in`;

  const ul = $('checklist');
  ul.textContent = '';
  for (const it of validation.items.filter((x) => x.level === 'error' || x.level === 'ok')) {
    const bad = it.level === 'error';
    ul.appendChild(
      h('li', { class: bad ? 'bad' : 'ok' }, [
        h('span', { class: 'mark', 'aria-hidden': 'true' }, bad ? '!' : '✓'),
        h('span', null, [it.msg, bad && it.puzzleIndex != null ? h('span', { class: 'detail' }, puzzleLink(it.puzzleIndex)) : null]),
      ])
    );
  }

  const notes = $('notes');
  notes.textContent = '';
  const warns = validation.items.filter((x) => x.level === 'warn');
  const infos = validation.items.filter((x) => x.level === 'info');
  const listOf = (items) =>
    h(
      'ul',
      { class: 'warn-list' },
      items.map((it) => h('li', null, [it.msg, it.puzzleIndex != null ? [' ', puzzleLink(it.puzzleIndex)] : null].flat()))
    );
  if (warns.length) notes.appendChild(h('div', { class: 'note' }, [h('h3', null, 'Worth fixing before you upload'), listOf(warns)]));
  if (infos.length) notes.appendChild(h('div', { class: 'note info' }, [h('h3', null, 'Good to know'), listOf(infos)]));
}

function openStep(n) {
  openStepNo = n;
  if (n === 2) renderPromptStep();
  for (const k of [1, 2, 3, 4]) {
    const on = k === n;
    $(`step${k}`).classList.toggle('open', on);
    $(`body${k}`).hidden = !on;
    $(`step${k}`).querySelector('.step-head').setAttribute('aria-expanded', String(on));
  }
  if (n) $(`step${n}`).scrollIntoView({ block: 'nearest' });
}

function focusPuzzle(i) {
  const p = state.puzzles[i];
  if (!p) return;
  openStep(3);
  selectPuzzle(p.id, true);
  const li = document.querySelector(`#puzzleList li[data-id="${p.id}"]`);
  if (li) li.scrollIntoView({ block: 'nearest' });
  $('edWords').focus({ preventScroll: true });
  $('editor').scrollIntoView({ block: 'nearest' });
}

/* ================= preview: two-page spreads ================= */

const pv = {
  wrap: null,
  spreads: [],
  sig: '',
  ratio: 11 / 8.5,
  widthPt: 612,
  zoom: 1,
  fitPx: 360,
  observer: null,
  visible: {},
  current: 0,
  margins: false,
};

function previewInit() {
  pv.wrap = $('spreads');
  $('btnPrev').addEventListener('click', () => previewStep(-1));
  $('btnNext').addEventListener('click', () => previewStep(1));
  $('btnZoomIn').addEventListener('click', () => setZoom(pv.zoom * 1.2));
  $('btnZoomOut').addEventListener('click', () => setZoom(pv.zoom / 1.2));
  $('btnZoomFit').addEventListener('click', () => setZoom(1));
  $('tglMargins').addEventListener('change', () => {
    pv.margins = $('tglMargins').checked;
    markAllDirty();
  });
  $('navSelect').addEventListener('change', () => goToPage(parseInt($('navSelect').value, 10)));
  pv.wrap.addEventListener('scroll', onPreviewScroll, { passive: true });
  window.addEventListener('resize', debounce(() => {
    computeFit();
    applySize();
  }, 120));
  if ('IntersectionObserver' in window) {
    pv.observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((en) => {
          const i = +en.target.getAttribute('data-i');
          pv.visible[i] = en.isIntersecting;
          if (en.isIntersecting) renderSpread(i);
        });
      },
      { root: pv.wrap, rootMargin: '800px 0px' }
    );
  }
  computeFit();
}

function computeFit() {
  const w = pv.wrap.clientWidth - 48;
  const hgt = pv.wrap.clientHeight - 56;
  pv.fitPx = Math.max(180, Math.floor(Math.min((w - 20) / 2, hgt / pv.ratio)));
}

function applySize() {
  const px = Math.round(pv.fitPx * pv.zoom);
  pv.wrap.style.setProperty('--pw', px + 'px');
  pv.wrap.style.setProperty('--ratio', pv.ratio);
  const pct = Math.round((px / ((pv.widthPt / 72) * 96)) * 100); // 100% = true print size
  $('btnZoomFit').textContent = pct + '%';
  $('btnZoomFit').title = `Fit to window (now ${pct}% of print size)`;
}

function setZoom(z) {
  const keep = pv.current;
  pv.zoom = Math.max(0.4, Math.min(4, z));
  applySize();
  scrollToSpread(keep);
}

function buildSpreads(n) {
  pv.spreads = [{ left: null, right: 0 }];
  for (let i = 1; i < n; i += 2) pv.spreads.push({ left: i, right: i + 1 < n ? i + 1 : null });
  pv.wrap.textContent = '';
  pv.visible = {};
  if (pv.observer) pv.observer.disconnect();
  pv.spreads.forEach((sp, si) => {
    const inner = h('div', { class: 'spread-inner' });
    const el = h('div', { class: 'spread', 'data-i': si }, inner);
    sp.el = el;
    sp.dirty = true;
    [sp.left, sp.right].forEach((pi, side) => {
      const pe = h('div', { class: `page ${side === 0 ? 'left' : 'right'}${pi == null ? ' blank' : ''}` });
      inner.appendChild(pe);
      if (side === 0) sp.leftEl = pe;
      else sp.rightEl = pe;
    });
    pv.wrap.appendChild(el);
    if (pv.observer) pv.observer.observe(el);
  });
}

function markAllDirty() {
  pv.spreads.forEach((sp, i) => {
    sp.dirty = true;
    if (pv.visible[i] || !pv.observer) renderSpread(i);
  });
}

function renderSpread(i) {
  const sp = pv.spreads[i];
  if (!sp || !sp.dirty || !plan) return;
  sp.dirty = false;
  for (const [pi, el] of [[sp.left, sp.leftEl], [sp.right, sp.rightEl]]) {
    if (pi == null) continue;
    el.innerHTML = renderPageSvg(plan.pages[pi], pi + 1, plan, state, { showMargins: pv.margins });
    el.setAttribute('data-page', pi + 1);
  }
}

function navOptions() {
  const out = [];
  let answersSeen = false;
  plan.pages.forEach((pg, i) => {
    const num = i + 1;
    if (pg.type === 'title') out.push({ v: num, t: 'Title page' });
    else if (pg.type === 'puzzle') out.push({ v: num, t: `${pg.title}  (p. ${num})` });
    else if (pg.type === 'answers' && !answersSeen) {
      answersSeen = true;
      out.push({ v: num, t: `Answer key  (p. ${num})` });
    }
  });
  return out;
}

function previewUpdate() {
  pv.widthPt = plan.pageW;
  pv.ratio = plan.pageH / plan.pageW;
  const sig = `${plan.pages.length}|${pv.ratio}`;
  if (sig !== pv.sig) {
    pv.sig = sig;
    computeFit();
    buildSpreads(plan.pages.length);
    applySize();
    scrollToSpread(Math.min(pv.current, pv.spreads.length - 1));
  }
  const nav = $('navSelect');
  nav.textContent = '';
  navOptions().forEach((o) => nav.appendChild(h('option', { value: o.v }, o.t)));
  markAllDirty();
  updateIndicator();
}

function spreadOfPage(num) {
  return num <= 1 ? 0 : Math.floor(num / 2);
}

function scrollToSpread(si) {
  const sp = pv.spreads[si];
  if (!sp) return;
  pv.current = si;
  pv.wrap.scrollTop = sp.el.offsetTop - 16;
  renderSpread(si);
  updateIndicator();
}

function goToPage(num) {
  const si = spreadOfPage(num);
  scrollToSpread(si);
  const sp = pv.spreads[si];
  if (!sp) return;
  const el = sp.left != null && sp.left + 1 === num ? sp.leftEl : sp.rightEl;
  if (el) {
    el.classList.remove('flash');
    void el.offsetWidth;
    el.classList.add('flash');
  }
}

function goToPuzzle(index) {
  if (!plan || index < 0) return;
  const i = plan.pages.findIndex((p) => p.type === 'puzzle' && p.puzzleIndex === index);
  if (i >= 0) goToPage(i + 1);
}

function previewStep(dir) {
  scrollToSpread(Math.max(0, Math.min(pv.spreads.length - 1, pv.current + dir)));
}

function onPreviewScroll() {
  const top = pv.wrap.scrollTop + 40;
  let best = 0;
  for (let i = 0; i < pv.spreads.length; i++) {
    if (pv.spreads[i].el.offsetTop <= top) best = i;
    else break;
  }
  if (best !== pv.current) {
    pv.current = best;
    updateIndicator();
  }
}

function updateIndicator() {
  const sp = pv.spreads[pv.current];
  if (!sp || !plan) return;
  const nums = [sp.left, sp.right].filter((x) => x != null).map((x) => x + 1);
  $('pageIndicator').textContent = `${nums.length > 1 ? 'Pages ' + nums.join('–') : 'Page ' + nums[0]} of ${plan.pageCount}`;
  const nav = $('navSelect');
  let val = null;
  Array.prototype.forEach.call(nav.options, (o) => {
    if (+o.value <= nums[nums.length - 1]) val = o.value;
  });
  if (val != null && document.activeElement !== nav) nav.value = val;
}

/* ================= download, files ================= */

async function downloadPdf() {
  if (busy) return;
  refresh();
  if (validation.errorCount) {
    toast('Fix the items marked in step 4 first.', { error: true });
    openStep(4);
    return;
  }
  const warns = validation.items.filter((x) => x.level === 'warn').map((x) => x.msg);
  if (warns.length) {
    const ok = await confirmDialog({
      title: 'Download anyway?',
      text: 'The PDF works, but these are worth fixing before you upload:',
      items: warns,
      ok: 'Download PDF',
    });
    if (!ok) return;
  }
  const btn = $('btnDownload');
  const label = $('btnDownloadLabel');
  btn.classList.add('is-busy');
  $('dlProgress').hidden = false;
  setBusy('Making the PDF…');
  const progress = (done, total) => {
    const pct = Math.round((done / total) * 100);
    btn.style.setProperty('--p', pct + '%');
    label.textContent = `Making PDF ${pct}%`;
    $('dlBar').style.width = pct + '%';
    $('dlLabel').textContent = `Page ${done} of ${total}`;
  };
  try {
    await yieldToUi();
    const r = await exportPdf(state, plan, progress);
    toast(`Saved ${r.name} (${r.pageCount} pages)`);
  } catch (e) {
    toast(`The PDF could not be made: ${e.message || e}`, { error: true });
  } finally {
    setBusy(null);
    btn.classList.remove('is-busy');
    btn.style.setProperty('--p', '0%');
    label.textContent = 'Download book PDF';
    setTimeout(() => ($('dlProgress').hidden = true), 1200);
  }
}

function exportJson() {
  readSettingsFromForm();
  const blob = new Blob([JSON.stringify(serializableState(), null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = h('a', { href: url, download: `${fileBaseName(state)}.json` });
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    URL.revokeObjectURL(url);
    a.remove();
  }, 4000);
  toast(`Saved ${a.download}`);
}

function importJson(file) {
  const reader = new FileReader();
  reader.onload = async () => {
    try {
      loadProjectData(JSON.parse(reader.result));
      writeSettingsToForm();
      pv.current = 0;
      plan = null;
      await generateAll('missing');
      toast(`Opened ${file.name}: ${plural(state.puzzles.length, 'puzzle')}`);
    } catch (e) {
      toast(`Could not open ${file.name}: ${e.message}`, { error: true });
    }
  };
  reader.onerror = () => toast(`Could not read ${file.name}`, { error: true });
  reader.readAsText(file);
}

async function startOver() {
  const ok = await confirmDialog({
    title: 'Start a new book?',
    text: 'This clears every puzzle and setting in this browser. Save a project file first if you want to keep them.',
    ok: 'Start over',
    danger: true,
  });
  if (!ok) return;
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch (e) {
    /* ignore */
  }
  state.settings = freshSettings();
  state.puzzles = [samplePuzzle()];
  selId = state.puzzles[0].id;
  promptSel = null;
  replyDraft = '';
  promptResult = null;
  writeSettingsToForm();
  pv.current = 0;
  plan = null;
  openStep(1);
  await generateAll('missing');
}

/* ================= step 1 choices ================= */

function renderAudienceCards() {
  const box = $('audienceCards');
  box.textContent = '';
  for (const [key, a] of Object.entries(PR.AUDIENCES)) {
    const on = (state.settings.audience || 'boomers') === key;
    const input = h('input', { type: 'radio', name: 'audience', value: key, checked: on });
    input.addEventListener('change', () => {
      state.settings.audience = key;
      renderAudienceCards();
      refresh();
    });
    box.appendChild(h('label', { class: `radio card${on ? ' on' : ''}` }, [input, h('span', null, [h('b', null, a.label), h('small', null, a.note)])]));
  }
}

function renderLevelChips() {
  const box = $('levelChips');
  box.textContent = '';
  for (const [key, l] of Object.entries(PR.LEVELS)) {
    const on = (state.settings.level || 'easy') === key;
    box.appendChild(
      h('button', { type: 'button', class: 'chip-btn', 'aria-pressed': String(on), onclick: () => {
        state.settings.level = key;
        renderLevelChips();
        refresh();
      } }, l.label)
    );
  }
}

function renderThemeIdeas() {
  const box = $('themeIdeas');
  box.textContent = '';
  PR.THEME_IDEAS.forEach((t) =>
    box.appendChild(
      h('button', { type: 'button', class: 'chip-btn small', onclick: () => {
        $('theme').value = t;
        refresh();
      } }, t)
    )
  );
}

function updatePageEstimate() {
  const s = state.settings;
  const n = s.puzzleCount;
  const pages = n + (s.answerKey ? Math.ceil(n / (s.answersPerPage || 4)) : 0) + (s.titlePage ? 1 : 0);
  const even = pages + (pages % 2);
  $('pageEstimate').textContent =
    even < 24
      ? `About ${even} pages. KDP needs at least 24: aim for ${Math.ceil((24 - (s.titlePage ? 1 : 0)) / (1 + (s.answerKey ? 1 / (s.answersPerPage || 4) : 0)))} puzzles or more.`
      : `About ${even} pages, a little more if some clue lists need their own page.`;
}

/* ================= step 2: write the puzzles with ChatGPT ================= */

let promptSel = null; // index of the prompt on screen
let replyDraft = ''; // what is in the reply box
let promptResult = null; // message after "Add to book"

function msg(kind, head, notes) {
  const box = h('div', { class: `msg ${kind}` }, head);
  if (notes && notes.length) box.appendChild(h('ul', null, notes.map((n) => h('li', null, n))));
  return box;
}

function copyText(text, btn) {
  const done = (ok) => {
    if (!ok) {
      toast('Copying was blocked by the browser. Open "See the prompt", select the text and press Ctrl+C.', { error: true });
      return;
    }
    const label = btn.getAttribute('data-label') || btn.textContent;
    btn.setAttribute('data-label', label);
    btn.textContent = 'Copied';
    btn.classList.add('copied');
    clearTimeout(btn._t);
    btn._t = setTimeout(() => {
      btn.textContent = label;
      btn.classList.remove('copied');
    }, 2000);
  };
  const fallback = () => {
    const ta = h('textarea', { style: 'position:fixed;left:-9999px;top:0' });
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try {
      ok = document.execCommand('copy');
    } catch (e) {
      ok = false;
    }
    ta.remove();
    return ok;
  };
  if (navigator.clipboard && navigator.clipboard.writeText && window.isSecureContext !== false) {
    navigator.clipboard.writeText(text).then(() => done(true), () => done(fallback()));
  } else {
    done(fallback());
  }
}

function usedTitles() {
  return state.puzzles.filter((p) => !p.sample && (p.title || '').trim()).map((p) => p.title.trim());
}

function renderPromptStep() {
  const body = $('body2');
  const s = state.settings;
  const real = realPuzzles();
  const list = PR.promptList(s.puzzleCount, real.length);
  if (promptSel == null || promptSel >= list.length) promptSel = PR.nextPrompt(list);
  const cur = list[promptSel];
  const getText = () => {
    readSettingsFromForm();
    return PR.promptText(state.settings, cur, usedTitles());
  };
  body.textContent = '';

  body.appendChild(
    h('ol', { class: 'howto' }, [
      h('li', null, ['Click ', h('b', null, 'Copy prompt'), '.']),
      h('li', null, ['Click ', h('b', null, 'Open ChatGPT'), ', paste (Ctrl+V) and press Enter.']),
      h('li', null, ['When it has finished, click ', h('b', null, 'Copy code'), ' on its reply (or select the whole reply and copy it).']),
      h('li', null, ['Paste it in the box below and click ', h('b', null, 'Add to book'), '. The app builds the grids.']),
    ])
  );
  if (state.puzzles.some((p) => p.sample)) {
    body.appendChild(h('p', { class: 'hint', style: 'margin:-6px 0 12px' }, 'The sample puzzle on the right is replaced by your first reply.'));
  }

  const doneN = list.filter((p) => p.done).length;
  body.appendChild(
    h('div', { class: 'pn-head' }, [
      h('b', null, 'Your prompts'),
      h('span', { class: `chip ${doneN === list.length ? 'done' : 'todo'}` }, `${doneN} of ${list.length} done`),
    ])
  );
  body.appendChild(
    h(
      'div',
      { class: 'pn-dots' },
      list.map((pr, i) =>
        h('button', {
          type: 'button',
          class: `pn-dot${pr.done ? ' done' : ''}${i === promptSel ? ' sel' : ''}`,
          title: `Puzzles ${pr.from}–${pr.to}${pr.done ? ' (done)' : ''}`,
          'aria-label': `Prompt ${pr.no}, puzzles ${pr.from} to ${pr.to}${pr.done ? ', done' : ''}`,
          'aria-pressed': String(i === promptSel),
          onclick: () => {
            promptSel = i;
            promptResult = null;
            renderPromptStep();
          },
        }, pr.done ? '✓' : String(pr.no))
      )
    )
  );

  const panel = h('div', { class: 'prompt-panel' });
  panel.appendChild(
    h('div', { class: 'pn-title' }, [
      h('b', null, `Prompt ${cur.no} of ${list.length}: puzzles ${cur.from}–${cur.to}`),
      cur.done ? h('span', { class: 'chip done' }, 'Done') : null,
    ])
  );
  const rows = [];
  for (let k = cur.from; k <= cur.to; k++) {
    const p = real[k - 1];
    if (p) {
      rows.push(
        h('li', { class: 'full' }, [
          h('span', null, `${k} · ${(p.title || '').trim() || 'Untitled'}`),
          h('span', { class: 'n' }, `✓ ${plural(p.entries.length, 'word')}`),
        ])
      );
    }
  }
  if (rows.length) panel.appendChild(h('ul', { class: 'pn-chapters' }, rows));
  panel.appendChild(
    h('p', { class: 'pn-note' }, `ChatGPT writes ${plural(cur.to - cur.from + 1, 'puzzle')} on "${(s.theme || PR.THEME_IDEAS[0]).trim()}", ${PR.WORDS_PER_PUZZLE} words each. The app keeps the words that cross best, so a word or two may be left out of a grid.`)
  );
  const copyBtn = h('button', { type: 'button', class: 'btn btn-primary' }, 'Copy prompt');
  copyBtn.addEventListener('click', () => copyText(getText(), copyBtn));
  panel.appendChild(
    h('div', { class: 'actions first' }, [
      copyBtn,
      h('a', { class: 'btn', href: PR.CHATGPT_URL, target: '_blank', rel: 'noopener noreferrer' }, 'Open ChatGPT ↗'),
    ])
  );
  const peekTa = h('textarea', { class: 'textarea', readonly: true, rows: 8, 'aria-label': 'The prompt' });
  const peek = h('details', { class: 'peek' }, [h('summary', null, 'See the prompt'), peekTa]);
  peek.addEventListener('toggle', () => {
    if (peek.open) peekTa.value = getText();
  });
  panel.appendChild(peek);
  body.appendChild(panel);

  const ta = h('textarea', { class: 'textarea paste', id: 'fPaste', spellcheck: 'false', placeholder: 'Paste ChatGPT’s whole reply here' });
  ta.value = replyDraft;
  ta.addEventListener('input', () => {
    replyDraft = ta.value;
  });
  body.appendChild(h('div', { class: 'field' }, [h('label', { for: 'fPaste' }, 'ChatGPT’s reply'), ta]));
  body.appendChild(
    h('div', { class: 'actions first' }, h('button', { type: 'button', class: 'btn btn-primary', id: 'btnAddReply', disabled: busy, onclick: () => addReply().catch((e) => toast(e.message || String(e), { error: true })) }, 'Add to book'))
  );
  const res = h('div', { class: 'result', 'aria-live': 'polite' });
  if (promptResult) res.appendChild(promptResult);
  body.appendChild(res);
  body.appendChild(h('p', { class: 'hint' }, 'Claude, Gemini or Copilot work the same way. A reply with more or fewer puzzles is fine: the app adds every puzzle it finds.'));
  body.appendChild(h('button', { type: 'button', class: 'btn btn-primary next-step', onclick: () => openStep(3) }, 'Next: look through the puzzles →'));
}

async function addReply() {
  const text = replyDraft;
  if (!text.trim()) {
    promptResult = msg('err', 'The box is empty. Paste ChatGPT’s reply into it first.');
    renderPromptStep();
    return;
  }
  readSettingsFromForm();
  if (!text.split(/\r?\n/).some((l) => parsePuzzleHead(l))) {
    promptResult = msg('err', 'This does not look like a reply to the prompt.', [
      'Copy the whole reply: the Copy code button at the top of ChatGPT’s block copies all of it.',
      'Each puzzle should start with a line like PUZZLE 1: Drive-In Movies.',
      'Make sure you pasted the reply, not the prompt.',
    ]);
    renderPromptStep();
    return;
  }
  const parsed = parsePrompt2Blocks(text, state.settings.maxGrid);
  const good = parsed.blocks.filter((b) => !b.tooFew);
  if (!good.length) {
    promptResult = msg('err', 'No puzzle in this reply has 3 or more WORD | Clue lines.', parsed.warnings);
    renderPromptStep();
    return;
  }

  // A puzzle whose title is already in the book: a corrected version, or the same reply twice?
  const key = (t) => String(t || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const existing = (b) => (b.title ? state.puzzles.find((p) => !p.sample && key(p.title) === key(b.title)) : null);
  const dups = good.filter(existing);
  let replace = false;
  if (dups.length) {
    replace = await confirmDialog({
      title: dups.length === 1 ? `“${dups[0].title}” is already in the book` : `${dups.length} of these puzzles are already in the book`,
      text: 'Replace: those puzzles get the words and clues of this reply. Keep mine: they stay as they are, and only the new puzzles are added.',
      items: dups.map((b) => b.title),
      ok: 'Replace',
      cancel: 'Keep mine',
    });
  }

  const hadSample = state.puzzles.some((p) => p.sample);
  state.puzzles = state.puzzles.filter((p) => !p.sample);
  good.sort((a, b) => (a.number == null ? 1e9 : a.number) - (b.number == null ? 1e9 : b.number));
  let added = 0;
  let replaced = 0;
  let firstId = null;
  for (const b of good) {
    const ex = existing(b);
    if (ex) {
      if (!replace) continue;
      ex.raw = b.raw;
      ex.result = null;
      ex.seed = null;
      replaced++;
      firstId = firstId || ex.id;
      continue;
    }
    const p = { id: uid(), title: b.title || '', raw: b.raw, entries: [], result: null };
    state.puzzles.push(p);
    firstId = firstId || p.id;
    added++;
  }
  if (!state.puzzles.length) state.puzzles.push(samplePuzzle());
  if (!added && !replaced) {
    promptResult = msg('err', 'Nothing new was added.', ['Every puzzle in this reply is already in the book.']);
    renderPromptStep();
    return;
  }

  replyDraft = '';
  selId = firstId;
  await generateAll('missing');

  const heads = [];
  if (added) heads.push(`Added ${plural(added, 'puzzle')}.`);
  if (replaced) heads.push(`Replaced ${plural(replaced, 'puzzle')}.`);
  const notes = parsed.warnings.slice();
  if (hadSample) notes.push('The sample puzzle was taken out.');
  const touched = good.map(existing).filter(Boolean);
  const left = touched.reduce((n, p) => n + (p.result ? p.result.unplaced.length : 0), 0);
  if (left) notes.push(`${plural(left, 'word')} did not fit a grid and stayed out. You can see which in step 3.`);
  const total = realPuzzles().length;
  if (total >= state.settings.puzzleCount) notes.push('Every puzzle is written. Look through them in step 3, then download in step 4.');
  promptResult = msg('ok', heads.join(' '), notes);
  promptSel = null;
  renderPromptStep();
  const idx = indexOfId(firstId);
  if (idx >= 0) goToPuzzle(idx);
}

/* ================= modal and toast (same parts as the other makers) ================= */

function confirmDialog({ title, text, items, ok, cancel, danger }) {
  return new Promise((resolve) => {
    const back = $('modal');
    const prevFocus = document.activeElement;
    $('modalTitle').textContent = title;
    const body = $('modalBody');
    body.textContent = '';
    if (text) body.appendChild(h('p', null, text));
    if (items && items.length) body.appendChild(h('ul', { class: 'msg-list' }, items.map((t) => h('li', null, t))));
    const acts = $('modalActions');
    acts.textContent = '';
    const no = h('button', { type: 'button', class: 'btn' }, cancel || 'Cancel');
    const yes = h('button', { type: 'button', class: `btn btn-primary${danger ? ' danger' : ''}` }, ok || 'OK');
    acts.append(no, yes);

    function close(v) {
      back.hidden = true;
      document.removeEventListener('keydown', onKey, true);
      back.removeEventListener('mousedown', onBack);
      if (prevFocus && prevFocus.focus) prevFocus.focus();
      resolve(v);
    }
    function onKey(e) {
      if (e.key === 'Escape') {
        e.preventDefault();
        close(false);
      } else if (e.key === 'Tab') {
        const f = [...back.querySelectorAll('button, [href], input, select, textarea')];
        const i = f.indexOf(document.activeElement);
        if (e.shiftKey && i <= 0) {
          e.preventDefault();
          f[f.length - 1].focus();
        } else if (!e.shiftKey && i === f.length - 1) {
          e.preventDefault();
          f[0].focus();
        }
      }
    }
    function onBack(e) {
      if (e.target === back) close(false);
    }
    no.addEventListener('click', () => close(false));
    yes.addEventListener('click', () => close(true));
    document.addEventListener('keydown', onKey, true);
    back.addEventListener('mousedown', onBack);
    back.hidden = false;
    yes.focus();
  });
}

let toastTimer = null;
function toast(message, opts) {
  const o = opts || {};
  const el = $('toast');
  const act = $('toastAction');
  $('toastText').textContent = message;
  el.classList.toggle('error', !!o.error);
  act.hidden = !o.action;
  act.onclick = null;
  if (o.action) {
    act.textContent = o.action;
    act.onclick = () => {
      el.classList.remove('show');
      clearTimeout(toastTimer);
      o.onAction();
    };
  }
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), o.action ? 7000 : o.error ? 5000 : 3000);
}

/* ================= wiring ================= */

function initFormControls() {
  renderThemeIdeas();
  const sel = $('trimSize');
  TRIM_SIZES.forEach((t) => {
    const label = t.id === 'a4' ? 'A4 (8.27 × 11.69 in)' : `${t.w} × ${t.h} in`;
    sel.appendChild(h('option', { value: t.id }, t.id === '8.5x11' ? `${label}, most popular` : label));
  });
  sel.value = '8.5x11';
}

function bindEvents() {
  for (const n of [1, 2, 3, 4]) {
    $(`step${n}`).querySelector('.step-head').addEventListener('click', () => openStep(openStepNo === n ? 0 : n));
  }
  document.querySelectorAll('[data-open]').forEach((b) => b.addEventListener('click', () => openStep(Number(b.dataset.open))));

  // Step 1
  ['bookTitle', 'puzzleTitleFormat', 'theme', 'puzzleCount'].forEach((id) => $(id).addEventListener('input', refreshSoon));
  ['titlePage', 'answerKey', 'pageNumbers'].forEach((id) =>
    $(id).addEventListener('change', () => {
      syncAnswerFields();
      refresh();
    })
  );
  document.querySelectorAll('#answersPer [data-per]').forEach((b) =>
    b.addEventListener('click', () => {
      setAnswersPer(Number(b.dataset.per));
      refresh();
    })
  );
  // Trim and bleed change the biggest grid that fits: rebuild only grids that no longer fit
  ['trimSize', 'bleed'].forEach((id) =>
    $(id).addEventListener('change', () => {
      syncAnswerFields();
      plan = null;
      generateAll('oversized');
    })
  );

  // Step 2
  $('btnAddPuzzle').addEventListener('click', addPuzzle);
  $('edTitle').addEventListener('input', () => {
    const p = selected();
    p.title = $('edTitle').value;
    p.sample = false;
    updateRow(p);
    refreshSoon();
  });
  $('edWords').addEventListener('input', () => {
    const p = selected();
    p.raw = $('edWords').value;
    p.sample = false;
    p.pending = true;
    parsePuzzle(p);
    updateRow(p);
    renderEditorStatus(p);
    scheduleRegen(p.id);
  });
  $('edWords').addEventListener('focus', () => goToPuzzle(indexOfId(selId)));
  $('btnRegen').addEventListener('click', () => {
    const p = selected();
    generateOne(p, randomSeed());
    updateRow(p);
    refresh();
    goToPuzzle(indexOfId(p.id));
  });
  $('btnDuplicate').addEventListener('click', duplicateSelected);
  $('btnGenerateAll').addEventListener('click', async () => {
    const ok = await confirmDialog({
      title: 'New layouts for every puzzle?',
      text: 'Each grid gets a fresh arrangement. Words and clues stay the same.',
      ok: 'Make new layouts',
    });
    if (ok) generateAll('all');
  });

  // Step 3, toolbar, project bar
  $('btnDownload').addEventListener('click', downloadPdf);
  $('btnDownload2').addEventListener('click', downloadPdf);
  $('btnExport').addEventListener('click', exportJson);
  $('btnImport').addEventListener('click', () => $('fileImport').click());
  $('fileImport').addEventListener('change', (e) => {
    const f = e.target.files && e.target.files[0];
    if (f) importJson(f);
    e.target.value = '';
  });
  $('btnStartOver').addEventListener('click', startOver);

  // Keyboard: flip spreads and zoom, unless typing or a dialog is open
  document.addEventListener('keydown', (e) => {
    if (isTyping(e.target) || !$('modal').hidden || e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.key === 'PageDown' || (e.key === 'ArrowRight' && e.target === pv.wrap)) {
      e.preventDefault();
      previewStep(1);
    } else if (e.key === 'PageUp' || (e.key === 'ArrowLeft' && e.target === pv.wrap)) {
      e.preventDefault();
      previewStep(-1);
    } else if (e.target === pv.wrap && (e.key === '+' || e.key === '=')) {
      e.preventDefault();
      setZoom(pv.zoom * 1.2);
    } else if (e.target === pv.wrap && e.key === '-') {
      e.preventDefault();
      setZoom(pv.zoom / 1.2);
    }
  });
}

/** Interface fonts (shared Bonus4U set) and the PDF font for the page preview. */
function registerFonts() {
  if (!window.FontFace || !document.fonts) return Promise.resolve();
  const bytes = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)).buffer;
  const faces = [];
  const cx = window.CX_FONT_DATA;
  if (cx) {
    const names = { serif: 'CXSerif', serifBold: 'CXSerifBold', sans: 'CXSans', sansBold: 'CXSansBold' };
    for (const [key, css] of Object.entries(names)) if (cx[key]) faces.push(new FontFace(css, bytes(cx[key].data)));
  }
  if (hasFonts()) {
    faces.push(new FontFace('CW Sans', bytes(FONT_REGULAR_B64), { weight: '400' }));
    faces.push(new FontFace('CW Sans', bytes(FONT_BOLD_B64), { weight: '700' }));
  }
  return Promise.all(
    faces.map((f) => {
      document.fonts.add(f);
      return f.load().catch(() => null);
    })
  );
}

async function boot() {
  initFormControls();
  restoreAutosave();
  writeSettingsToForm();
  bindEvents();
  previewInit();
  await registerFonts();
  $('loading').hidden = true;
  renderPuzzleList();
  renderEditor();
  await generateAll('missing');
  window.runSelfTest = function () {
    const r = runSelfTest(state.puzzles);
    console.log(r.report.join('\n'));
    console.log(`Pass ${r.pass} / Fail ${r.fail}`);
    return r;
  };
  window.__crosswordState = state;
  window.__crosswordPlan = () => plan;
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { state, generateAll, boot, puzzleTitle };
}
