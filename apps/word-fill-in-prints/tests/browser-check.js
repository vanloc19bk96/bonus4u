/*
 * browser-check.js: end-to-end check in a real browser (Edge or Chrome, headless) loading
 * index.html straight from file://, the way a user double-clicks it.
 *
 *   node tests/browser-check.js [outDir] [browserPath]
 *
 * Checks: no console errors; the four steps open and close; prompts, pasting a reply, typed lists
 * and the list notes; generation runs in Blob workers without freezing the page; spreads, page
 * list and zoom; stale puzzles are flagged; the confirm dialog; Download produces a PDF; a saved
 * project gives the same puzzles back; Stop works; nothing is wider than a small window.
 * Screenshots + PDFs go to outDir. Uses tests/fixtures/sample-words.json (test data only: the
 * app itself ships no puzzle words).
 */
'use strict';
const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');

const ROOT = path.join(__dirname, '..');
const OUT = path.resolve(process.argv[2] || path.join(os.tmpdir(), 'word-fill-in-check'));
const CANDIDATES = [
  process.argv[3],
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe'
].filter(Boolean);
const BROWSER = CANDIDATES.find(p => fs.existsSync(p));
const PORT = 9333 + Math.floor(Math.random() * 500);

fs.mkdirSync(OUT, { recursive: true });
const sleep = ms => new Promise(r => setTimeout(r, ms));

function getJSON(url) {
  return new Promise((resolve, reject) => {
    http.get(url, res => {
      let body = '';
      res.on('data', d => { body += d; });
      res.on('end', () => { try { resolve(JSON.parse(body)); } catch (e) { reject(e); } });
    }).on('error', reject);
  });
}

let lastStep = 'start';
async function main() {
  if (!BROWSER) throw new Error('No Edge/Chrome found. Pass the browser path as the 2nd argument.');
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'wfp-profile-'));
  const proc = spawn(BROWSER, [
    '--headless=new', '--remote-debugging-port=' + PORT, '--user-data-dir=' + profile,
    '--no-first-run', '--no-default-browser-check', '--window-size=1440,960', 'about:blank'
  ], { stdio: 'ignore' });
  // The browser never outlives the check, and a check that hangs ends after 80 seconds.
  process.on('exit', () => proc.kill());
  setTimeout(() => { console.error('FAIL timed out after: ' + lastStep); process.exit(2); }, 80000).unref();

  let targets = null;
  for (let i = 0; i < 50 && !targets; i++) {
    await sleep(200);
    try { targets = await getJSON('http://127.0.0.1:' + PORT + '/json/list'); } catch (e) { /* not up yet */ }
  }
  const page = targets.find(t => t.type === 'page');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise(r => ws.addEventListener('open', r));

  let msgId = 0;
  const pending = new Map();
  const problems = [];
  ws.addEventListener('message', ev => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); return; }
    if (m.method === 'Runtime.exceptionThrown') problems.push('exception: ' + JSON.stringify(m.params.exceptionDetails).slice(0, 400));
    if (m.method === 'Runtime.consoleAPICalled' && (m.params.type === 'error' || m.params.type === 'warning')) {
      problems.push('console.' + m.params.type + ': ' + m.params.args.map(a => a.value || a.description).join(' '));
    }
    if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error') problems.push('log: ' + m.params.entry.text);
  });
  const send = (method, params = {}) => new Promise(resolve => {
    lastStep = method + ' ' + JSON.stringify(params).slice(0, 200);
    const id = ++msgId;
    pending.set(id, resolve);
    ws.send(JSON.stringify({ id, method, params }));
  });
  const evaluate = async (expr) => {
    const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
    if (r.result.exceptionDetails) throw new Error('eval failed: ' + JSON.stringify(r.result.exceptionDetails).slice(0, 500));
    return r.result.result.value;
  };
  const shot = async (name) => {
    const r = await send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(OUT, name), Buffer.from(r.result.data, 'base64'));
  };
  const waitFor = async (expr, timeoutMs) => {
    const t0 = Date.now();
    while (Date.now() - t0 < timeoutMs) {
      if (await evaluate(expr)) return Date.now() - t0;
      await sleep(100);
    }
    throw new Error('timeout waiting for ' + expr);
  };
  const results = [];
  const check = (name, ok, detail) => { results.push({ name, ok, detail }); console.log((ok ? 'PASS ' : 'FAIL ') + name + (detail ? ' - ' + detail : '')); };

  await send('Runtime.enable');
  await send('Log.enable');
  await send('Page.enable');
  await send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: OUT, eventsEnabled: true });
  const url = 'file:///' + path.join(ROOT, 'index.html').replace(/\\/g, '/');
  await send('Page.navigate', { url });
  const size = (width, height) => send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  await size(1440, 900);
  await waitFor('document.readyState === "complete" && !!(window.WF && WF.App && WF.App.ready)', 15000);
  await sleep(300);
  // Small helpers inside the page.
  await evaluate(`window.T = {
    el: function (id) { return document.getElementById(id); },
    click: function (id) { T.el(id).click(); return true; },
    type: function (id, v) { var e = T.el(id); e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); return true; },
    pick: function (name, v) { document.querySelector('input[name="' + name + '"][value="' + v + '"]').click(); return true; },
    text: function (id) { return T.el(id).textContent; },
    openSteps: function () { return [1, 2, 3, 4].filter(function (n) { return !T.el('step' + n + '-body').hidden; }).join(); },
    sideways: function () { return Math.max(document.documentElement.scrollWidth - window.innerWidth, T.el('steps').scrollWidth - T.el('steps').clientWidth); }
  }; true`);
  await shot('01-step1.png');
  check('app loads from file:// with no errors', problems.length === 0, problems.join(' | '));
  check('interface fonts are loaded', await evaluate('["CXSans", "CXSansBold", "CXSerifBold", "WFLato"].every(function (f) { return Array.from(document.fonts).some(function (x) { return x.family.replace(/"/g, "") === f && x.status === "loaded"; }); })'));
  check('step 1 is open, the empty state shows', await evaluate('T.openSteps() === "1" && !!document.querySelector(".empty-state")'));
  check('download is off before there are puzzles', await evaluate('T.el("download").getAttribute("aria-disabled") === "true" && T.el("download-step").disabled'));
  await evaluate('T.click("download")');
  check('clicking it leads to the step that is missing', await evaluate('T.openSteps() === "3" && T.el("toast").classList.contains("show")'), await evaluate('T.text("toast")'));

  // Step 1: the plan feeds the prompts.
  await evaluate('WF.App.openStep(1); T.type("wz-topic", "Everyday life"); T.pick("count", "other"); T.type("wz-count", "30"); T.click("wz-ideas")');
  check('"Other" shows the number field', await evaluate('!T.el("wz-count-field").hidden && T.text("step1").includes("30 puzzles")'));
  check('ideas fill the themes box', await evaluate('T.el("wz-themes").value.split("\\n").filter(Boolean).length') === 30);
  await evaluate('T.type("wz-count", "0")');
  check('a wrong number is flagged on the step', await evaluate('/1 to 500/.test(T.text("wz-count-error")) && T.el("step1").classList.contains("state-fix")'));
  await evaluate('T.type("wz-count", "30"); document.querySelector(\'#step1 [data-step="2"]\').click(); true');
  check('Next opens step 2 and marks step 1 done', await evaluate('T.openSteps() === "2" && T.el("step1").classList.contains("state-done") && document.activeElement === document.querySelector("#step2 .step-head")'));
  check('step 2 gives the page count of the plan', /30 puzzles the book has \d+ pages/.test(await evaluate('T.text("estimate")')), await evaluate('T.text("estimate")'));
  await shot('02-step2.png');
  await evaluate('T.el("advanced").open = true; T.el("advanced").scrollIntoView(); true');
  await shot('02-step2-more.png');

  // Step 3: prompts.
  await evaluate('document.querySelector(\'#step2 [data-step="3"]\').click(); true');
  const pr = await evaluate('({ dots: document.querySelectorAll(".pn-dot").length, text: T.el("prompt-preview").value })');
  check('prompts are split into batches', pr.dots === 3, pr.dots + ' prompts');
  check('the prompt has the topic and a variation code', /Everyday life/.test(pr.text) && /Variation code [A-Z0-9]{6}/.test(pr.text));
  await evaluate('document.querySelectorAll(".pn-dot")[1].click(); document.querySelectorAll(".pn-dot")[0].click(); true');
  check('a prompt stays the same until the plan changes', await evaluate('T.el("prompt-preview").value') === pr.text);
  // a real click: browsers only let a page copy after one
  await evaluate('T.el("copy-prompt").scrollIntoView({ block: "center" }); true');
  const at = await evaluate('(function () { var r = T.el("copy-prompt").getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()');
  for (const type of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, x: at.x, y: at.y, button: 'left', clickCount: 1 });
  await sleep(300);
  const copied = await evaluate('T.el("copy-prompt").classList.contains("copied")');
  await evaluate('T.type("wz-topic", "Home life"); true');
  await sleep(300);
  check('Copy prompt says Copied', copied);
  check('a changed plan warns about the copied prompt', await evaluate('!T.el("prompt-changed").hidden && /Home life/.test(T.el("prompt-preview").value)'));
  await shot('03-step3.png');

  // Step 3: replies. The fixture as JSON wrapped in chatter, then a typed list.
  await evaluate('T.click("add-reply")');
  check('an empty reply box says so', await evaluate('/empty/.test(T.text("add-result"))'));
  await evaluate('T.el("paste-input").value = T.el("prompt-preview").value; T.click("add-reply")');
  check('a pasted prompt is not taken for a reply', await evaluate('/not the reply/.test(T.text("add-result")) && !WF.App.state.wordsText'));
  const fixture = fs.readFileSync(path.join(__dirname, 'fixtures', 'sample-words.json'), 'utf8');
  const reply = 'Sure! Here is your JSON:\n```json\n' + fixture + '\n```';
  await evaluate('T.el("paste-input").value = ' + JSON.stringify(reply) + '; T.click("add-reply")');
  check('Add to book takes the 6 lists of the reply', await evaluate('/Added 6 word lists/.test(T.text("add-result")) && T.el("paste-input").value === "" && document.querySelectorAll("#word-lists li").length === 6'), await evaluate('T.text("lists-summary")'));
  check('a reply that stopped early says what is missing', await evaluate('/Prompt 1 still misses 4 lists/.test(T.text("add-result"))'));
  await evaluate('T.el("add-result").scrollIntoView(); true');
  await shot('04-reply-added.png');
  await evaluate('T.click("own-words")');
  check('"your own lists" opens the list editor', await evaluate('T.el("edit-lists").open && document.activeElement === T.el("words-input")'));
  await evaluate('T.type("words-input", T.el("words-input").value + "\\n\\nTrees: oak, pine, maple, birch, cedar, willow, spruce, elm, ash, beech, poplar, hazel, larch, yew, alder\\nToo Few: red, blue, green, pink"); true');
  await sleep(400);
  check('typed lists count, short ones are flagged', await evaluate('WF.App.state.prepared.puzzles.length === 7 && document.querySelectorAll("#word-lists li.weak").length === 1 && /left out/.test(T.text("words-notes"))'), await evaluate('T.text("words-notes")'));
  await shot('05-lists.png');

  // Step 4: make the puzzles.
  await evaluate(`(function () {
    T.el('titlePage').click(); T.type('bookTitle', 'Everyday Word Fill-In');
    WF.App.openStep(4);
    window.__maxGap = 0; var last = performance.now();
    (function frame(t) { window.__maxGap = Math.max(window.__maxGap, t - last); last = t; if (!window.__stopFrames) requestAnimationFrame(frame); })(last);
    document.querySelector('.empty-state .btn').click();
    return true;
  })()`);
  const genMs = await waitFor('!!WF.App.state.puzzles && !WF.App.state.busy', 60000);
  await sleep(400);
  const gen = await evaluate('({ n: WF.App.state.puzzles.length, mode: WF.App.generationMode, maxGap: Math.round(window.__maxGap), example: !!WF.App.state.example, pages: WF.App.state.book.pageCount, warn: WF.App.state.genWarnings })');
  await evaluate('window.__stopFrames = true');
  check('7 puzzles made from the empty state button', gen.n === 7, 'in ' + genMs + ' ms, ' + gen.pages + ' pages ' + JSON.stringify(gen.warn));
  check('generation ran in Blob workers', /^workers/.test(gen.mode), gen.mode);
  check('UI never froze (longest frame gap < 250 ms)', gen.maxGap < 250, gen.maxGap + ' ms');
  check('how-to example built from spare words', gen.example);
  check('the checklist flags a short book', await evaluate('/KDP needs at least 24/.test(T.text("checks")) && /1 to fix/.test(document.querySelector("#step4 .chip").textContent)'));
  await shot('06-made.png');

  // The viewer.
  check('the book shows as spreads, drawn as needed', await evaluate('document.querySelectorAll(".spread").length === Math.floor(WF.App.state.book.pageCount / 2) + 1 && document.querySelectorAll(".page svg").length > 0'));
  check('a spread fits the window', await evaluate('T.el("spreads").scrollWidth <= T.el("spreads").clientWidth'));
  await evaluate('(function () { var n = T.el("navSelect"); n.value = Array.from(n.options).filter(function (o) { return /^Solutions/.test(o.textContent); })[0].value; n.dispatchEvent(new Event("change")); T.click("show-margins"); return true; })()');
  await sleep(300);
  check('the page list jumps to the solutions', await evaluate('(function () { var n = T.el("navSelect"), pg = Number(n.value); return new RegExp("\\\\b" + pg + "\\\\b").test(T.text("pageIndicator")); })()'), await evaluate('T.text("pageIndicator")'));
  await shot('07-solutions-margins.png');
  await evaluate('for (var i = 0; i < 30; i++) T.click("btnNext"); true');
  await sleep(200);
  check('Next stops at the last pages', await evaluate('T.el("btnNext").disabled && T.text("pageIndicator").indexOf(String(WF.App.state.book.pageCount)) > 0'), await evaluate('T.text("pageIndicator")'));
  const z0 = await evaluate('T.text("btnZoomFit")');
  await evaluate('T.click("btnZoomIn")');
  const z1 = await evaluate('T.text("btnZoomFit")');
  await evaluate('T.click("btnZoomFit")');
  check('zoom in and back to fit', parseInt(z1, 10) > parseInt(z0, 10) && await evaluate('T.text("btnZoomFit")') === z0, z0 + ' > ' + z1);

  // A layout-only change must not need new puzzles; a level change does.
  await evaluate('T.pick("gridStyle", "blocks")');
  await sleep(200);
  check('grid style changes without new puzzles', await evaluate('T.el("stale-notice").hidden && T.el("download").getAttribute("aria-disabled") === "false"'));
  await evaluate('T.pick("difficulty", "hard")');
  await sleep(200);
  check('a level change flags the old puzzles', await evaluate('!T.el("stale-notice").hidden && T.el("download").getAttribute("aria-disabled") === "true"'));
  await shot('08-stale.png');
  await evaluate('T.click("remake")');
  await waitFor('!WF.App.state.busy && T.el("stale-notice").hidden', 60000);

  // "Make a new set" asks first.
  await evaluate('WF.App.openStep(4); window.__old = WF.App.state.puzzles; T.click("generate")');
  check('a new set asks first', await evaluate('!T.el("modal").hidden'));
  await shot('09-confirm.png');
  await evaluate('document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); true');
  await sleep(100);
  check('Escape keeps the puzzles', await evaluate('T.el("modal").hidden && WF.App.state.puzzles === window.__old && !WF.App.state.busy'));

  for (const trim of ['8.5x11', '6x9']) {
    await evaluate(`T.type('trim', '${trim}')`);
    await sleep(200);
    if (!(await evaluate('T.el("stale-notice").hidden'))) {
      await evaluate('T.click("remake")');
      await waitFor('!WF.App.state.busy && T.el("stale-notice").hidden', 60000);
    }
    const asked = Date.now();
    await evaluate('T.click("download")');
    await sleep(100);
    check('a short book asks before the download at ' + trim, await evaluate('!T.el("modal").hidden && /at least 24/.test(T.text("modalBody"))'));
    await evaluate('document.querySelector("#modalActions .btn-primary").click(); true');
    const t0 = Date.now();
    let pdf = null;
    while (Date.now() - t0 < 60000 && !pdf) {
      await sleep(300);
      pdf = fs.readdirSync(OUT).find(f => f.endsWith('.pdf') && f.includes('_' + trim + '_') && fs.statSync(path.join(OUT, f)).mtimeMs >= asked - 50);
    }
    check('Download PDF at ' + trim, !!pdf, pdf ? pdf + ' in ' + (Date.now() - t0) + ' ms' : 'none ' + await evaluate('T.text("action-error")'));
    await waitFor('!WF.App.state.busy', 10000);
  }

  // A project file gives the same book back.
  const grids = 'WF.App.state.puzzles.map(function (p) { return p.grid; }).join("|")';
  await evaluate('window.__grids = ' + grids + '; window.__file = null; window.__dl = WF.UI.download; WF.UI.download = function (d) { window.__file = d; }; T.click("btnExport"); WF.UI.download = window.__dl; T.click("btnStartOver")');
  await evaluate('document.querySelector("#modalActions .danger-text").click(); true');
  await sleep(200);
  check('Start over clears the book', await evaluate('!WF.App.state.puzzles && !WF.App.state.wordsText && T.openSteps() === "1" && T.el("bookTitle").value === ""'));
  await evaluate('WF.App.openProject(window.__file); true');
  await waitFor('!!WF.App.state.puzzles && !WF.App.state.busy', 60000);
  check('a project file brings the same puzzles back', await evaluate(grids + ' === window.__grids && T.el("trim").value === "6x9" && T.el("bookTitle").value === "Everyday Word Fill-In"'));
  await evaluate('WF.App.openProject("{}"); true');
  check('another file is refused', await evaluate('/not a project file/.test(T.text("toast"))'));

  // Small and medium windows: nothing sticks out sideways in any step.
  for (const [w, hgt] of [[1440, 900], [1024, 700], [768, 900], [390, 800]]) {
    await size(w, hgt);
    await sleep(250);
    const over = [];
    for (let n = 1; n <= 4; n++) {
      await evaluate(`WF.App.openStep(${n}); true`);
      const px = await evaluate('T.sideways()');
      if (px > 0) over.push('step ' + n + ': ' + px + 'px');
    }
    check('nothing is cut off at ' + w + ' px', !over.length, over.join(', '));
    await evaluate('window.scrollTo(0, 0); true');
    await shot('10-width-' + w + '.png');
    if (w < 900) { await evaluate('T.el("viewer").scrollIntoView(); true'); await sleep(200); await shot('10-width-' + w + '-book.png'); }
  }
  await size(1440, 900);

  // Stop: a big run, stopped once progress shows.
  const bigText = await evaluate('(function () { var out = []; for (var i = 0; i < 40; i++) WF.App.state.prepared.puzzles.forEach(function (p) { out.push((p.title || "List") + " " + i + ": " + p.words.join(", ")); }); return out.join("\\n"); })()');
  await evaluate('T.click("noRepeats"); WF.App.setWords(' + JSON.stringify(bigText) + '); WF.App.openStep(4); T.click("generate")');
  await waitFor('/Building puzzle [1-9]\\d* \\//.test(T.text("progress-text"))', 60000);
  await shot('11-making.png');
  await evaluate('T.click("cancel")');
  await sleep(300);
  const after = await evaluate('({ busy: !!WF.App.state.busy, progressHidden: T.el("progress").hidden, stale: !T.el("stale-notice").hidden })');
  check('Stop ends the run and keeps the old puzzles', !after.busy && after.progressHidden && after.stale, JSON.stringify(after));

  check('no console errors during the run', problems.length === 0, problems.join(' | '));
  ws.close();
  proc.kill();
  const failed = results.filter(r => !r.ok).length;
  console.log('\n' + (results.length - failed) + '/' + results.length + ' checks passed. Output: ' + OUT);
  process.exit(failed ? 1 : 0);
}

main().catch(e => { console.error(e); process.exit(2); });
