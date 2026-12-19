/*
 * node tests/browser-check.js [outDir] [file:// or http:// address]
 * The app in a real browser (Edge or Chrome, headless, with a profile of its own), opened by
 * default from file:// the way a double-click does. Checks: no errors, no requests to the web, the
 * puzzles made in workers while the page stays responsive, stop and go on, a change of level, view
 * and new version, every step, the cover, the book and cover PDF, the project file opened again,
 * and the old address. Screenshots and downloads go to outDir.
 */
'use strict';
const { spawn } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const { pathToFileURL } = require('url');
const ROOT = path.join(__dirname, '..');
const OUT = path.resolve(process.argv[2] || path.join(os.tmpdir(), 'kakuro-check'));
const BASE = process.argv[3] || pathToFileURL(ROOT).href + '/index.html';
const BROWSER = ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Google/Chrome/Application/chrome.exe'].find((p) => fs.existsSync(p));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'kakuro-profile-'));
fs.mkdirSync(OUT, { recursive: true });

(async () => {
  const port = 9400 + Math.floor(Math.random() * 500), bad = [];
  const proc = spawn(BROWSER, ['--headless=new', '--disable-gpu', '--no-first-run', '--remote-debugging-port=' + port, '--user-data-dir=' + profile, '--window-size=1440,900', 'about:blank'], { stdio: 'ignore' });
  let failed = 0;
  const ok = (v, what) => { console.log((v ? 'ok   ' : 'FAIL ') + what); if (!v) failed++; };
  try {
    let target;
    for (let i = 0; i < 60 && !target; i++) { await sleep(150); try { target = (await (await fetch('http://127.0.0.1:' + port + '/json')).json()).find((t) => t.type === 'page'); } catch (e) { /* not up yet */ } }
    const ws = new WebSocket(target.webSocketDebuggerUrl), wait = new Map();
    await new Promise((r) => { ws.onopen = r; });
    let id = 0;
    const send = (method, params) => new Promise((res, rej) => { const k = ++id; wait.set(k, { res, rej }); ws.send(JSON.stringify({ id: k, method, params: params || {} })); });
    ws.onmessage = (m) => {
      const d = JSON.parse(m.data);
      if (d.id) { const w = wait.get(d.id); wait.delete(d.id); if (d.error) w.rej(new Error(d.error.message)); else w.res(d.result); return; }
      if (d.method === 'Runtime.exceptionThrown') bad.push(d.params.exceptionDetails.exception ? d.params.exceptionDetails.exception.description : d.params.exceptionDetails.text);
      if (d.method === 'Log.entryAdded' && d.params.entry.level === 'error' && !/favicon/.test(d.params.entry.url || '')) bad.push(d.params.entry.text + ' ' + (d.params.entry.url || ''));
      if (d.method === 'Network.requestWillBeSent' && /^https?:/.test(d.params.request.url) && !d.params.request.url.startsWith(new URL(BASE).origin)) bad.push('request to ' + d.params.request.url);
      if (d.method === 'Page.javascriptDialogOpening') send('Page.handleJavaScriptDialog', { accept: true });
    };
    const js = async (expression) => { const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception.description); return r.result.value; };
    const until = async (cond, ms) => { for (const t = Date.now(); Date.now() - t < (ms || 15000);) { if (await js('!!(' + cond + ')').catch(() => false)) return true; await sleep(100); } return false; };
    const shot = async (name) => { await sleep(500); fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64')); };
    const click = (text, root) => js(`(() => { const b = [...document.querySelectorAll('${root || 'body'} button, ${root || 'body'} label')].find((x) => x.offsetParent && x.textContent.trim().startsWith(${JSON.stringify(text)})); if (!b) throw new Error('no button: ' + ${JSON.stringify(text)}); b.click(); return true; })()`);
    const file = async (re, ms) => { for (const t = Date.now(); Date.now() - t < (ms || 20000);) { const f = fs.readdirSync(OUT).find((x) => re.test(x)); if (f && fs.statSync(path.join(OUT, f)).size) return path.join(OUT, f); await sleep(150); } return null; };
    fs.readdirSync(OUT).filter((f) => /\.(pdf|json|crdownload)$/.test(f)).forEach((f) => fs.unlinkSync(path.join(OUT, f)));
    for (const d of ['Page', 'Runtime', 'Log', 'Network', 'DOM']) await send(d + '.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    await send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: OUT.replace(/\//g, '\\') });

    await send('Page.navigate', { url: BASE });
    ok(await until("document.getElementById('app').getAttribute('aria-busy') === 'false' && document.querySelectorAll('.page svg').length"), 'the app opens with a preview');
    await shot('1-book');
    await js("(() => { const a = document.getElementById('fAuthor'); a.value = 'Number Nook Press'; a.dispatchEvent(new Event('input')); CX.app.openStep(2); })()");
    ok(await until("document.querySelector('#makePanel .btn-primary')"), 'step 2 opens');
    await shot('2-puzzles');

    // the longest gap between timer ticks while the puzzles are made: the page must not freeze
    await js("window.gap = 0; window.lastTick = performance.now(); window.beat = setInterval(() => { const n = performance.now(); window.gap = Math.max(window.gap, n - window.lastTick); window.lastTick = n; }, 20); window.made = 0; const W = Worker; window.Worker = function (u) { window.made++; return new W(u); }; 1");
    await click('Make 100 puzzles');
    ok(await until("CX.app.state.making && CX.app.state.making.done > 5"), 'making starts');
    await click('Stop', '#makePanel');
    ok(await until('!CX.app.state.making', 3000), 'Stop works');
    const part = await js('CX.plan.printed(CX.app.state.p).length');
    ok(part > 0 && part < 100, 'the finished puzzles stay: ' + part);
    const t0 = Date.now();
    await click('Make the ', '#makePanel');
    ok(await until("!CX.app.state.making && CX.plan.todo(CX.app.state.p).length === 0", 40000), 'all 100 made in ' + ((Date.now() - t0) / 1000).toFixed(1) + ' s');
    ok(await js('window.made > 1'), 'in workers: ' + await js('window.made'));
    ok(await js('window.gap < 1200'), 'the page stays responsive: longest pause ' + Math.round(await js('window.gap')) + ' ms');
    ok(await js("CX.plan.printed(CX.app.state.p).every((x) => !CX.kakuro.check(x.data).length)"), 'every puzzle passes the check again');

    await click('View', '#pzList');
    await until("document.querySelector('.pz-art svg')");
    await click('Show the answer', '#modal');
    ok(await js("document.querySelectorAll('.pz-art .answer').length > 20"), 'a puzzle and its answer');
    await shot('3-view');
    const fp = await js("CX.app.state.p.puzzles.p1.fp");
    await click('New version', '#modal');
    ok(await until("CX.app.state.p.puzzles.p1.fp !== " + JSON.stringify(fp)), 'a new version');
    await click('Close', '#modal');

    await js("(() => { const i = document.getElementById('fMix-expert'); i.value = 0; i.dispatchEvent(new Event('change')); })()");
    ok(await until("CX.plan.levels(CX.app.state.p).length === 3 && /Remake|still to make/.test(document.getElementById('makePanel').textContent)"), 'leaving a level out marks only the puzzles that no longer fit: ' + await js('CX.plan.todo(CX.app.state.p).length'));
    await js("(() => { const i = document.getElementById('fMix-expert'); i.value = 25; i.dispatchEvent(new Event('change')); })()");
    ok(await js('CX.plan.todo(CX.app.state.p).length === 0'), 'and back: nothing to make again');

    await js('CX.app.openStep(3)'); await until("document.getElementById('fPerPage')"); await shot('4-print');
    await click('Light gray', '#step3'); ok(await js("CX.app.state.p.book.clue === 'gray'"), 'clue squares in gray'); await click('Black', '#step3');
    await js('CX.app.openStep(4)'); ok(await until("document.querySelectorAll('.checklist .ok').length >= 5 && !document.querySelector('.checklist .bad')"), 'the checklist is all green');
    for (const [name, title] of [['5-howto', 'How to Play'], ['6-tables', 'Combination Tables'], ['7-solutions', 'Solutions']]) { await js(`(() => { const n = document.getElementById('navSelect'), o = [...n.options].find((x) => x.textContent.trim().startsWith('${title}')); CX.preview.goTo(+o.value); })()`); await shot(name); }
    await js("document.getElementById('btnDownload').click()");
    const pdf = await file(/interior\.pdf$/); ok(pdf && fs.readFileSync(pdf).subarray(0, 5).toString() === '%PDF-', 'the book PDF: ' + (pdf && Math.round(fs.statSync(pdf).size / 1024) + ' KB'));
    await click('Book cover', '.mode-switch'); ok(await until("document.querySelectorAll('.design-art svg').length === 12 && document.querySelector('.cover-svg')"), 'the cover and its 12 templates'); await shot('8-cover');
    await sleep(300); await js("document.getElementById('btnDownload').click()");
    ok(await file(/cover\.pdf$/), 'the cover PDF');

    await js("document.getElementById('btnExport').click()");
    const proj = await file(/project\.json$/); ok(proj, 'the project file');
    const keep = await js('JSON.stringify(CX.app.state.p)');
    await js('CX.app.state.p = CX.plan.newProject(); 1');
    const root = (await send('DOM.getDocument')).root.nodeId, input = (await send('DOM.querySelector', { nodeId: root, selector: '#fileImport' })).nodeId;
    await send('DOM.setFileInputFiles', { nodeId: input, files: [proj] });
    ok(await until('Object.keys(CX.app.state.p.puzzles).length === 100'), 'opened again');
    ok(await js('JSON.stringify(CX.app.state.p.puzzles.p50)') === JSON.stringify(JSON.parse(keep).puzzles.p50), 'the same puzzles');

    await send('Emulation.setDeviceMetricsOverride', { width: 1024, height: 700, deviceScaleFactor: 1, mobile: false });
    await js("document.getElementById('btnViewBook').click(); CX.app.openStep(2)"); await shot('9-small');
    ok(await js('document.documentElement.scrollWidth <= 1024'), 'no sideways scrolling at 1024 px');
    await js('CX.app.state.p = CX.plan.newProject(); 1');
    await send('Page.navigate', { url: BASE.replace(/(index\.html)?$/, 'kakuro-prints.html') });
    ok(await until("window.CX && CX.app && !/kakuro-prints/.test(location.href)"), 'the old address leads here');
    ok(!bad.length, 'no errors, nothing sent to the web' + (bad.length ? ': ' + bad.slice(0, 4).join(' | ') : ''));
    await send('Browser.close').catch(() => {});
  } catch (e) { ok(false, 'stopped: ' + e.message); }
  finally { proc.kill(); await sleep(500); try { fs.rmSync(profile, { recursive: true, force: true }); } catch (e) { /* still in use */ } }
  console.log(failed ? failed + ' failed' : 'ALL PASSED');
  process.exit(failed ? 1 : 0);
})();
