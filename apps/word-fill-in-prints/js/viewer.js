/*
 * viewer.js: the book on the right: two-page spreads, true to scale, drawn as they scroll
 * into view, with the page list, page buttons, zoom and keyboard keys.
 */
(function () {
  'use strict';
  var WF = window.WF, h = WF.UI.h;
  var els = {}, book = null, spreads = [], visible = {}, signature = '', bookKey = '';
  var zoom = 1;            // multiplier on top of "fit to window"
  var current = 0, margins = false, observer = null;
  var narrow = window.matchMedia('(max-width: 900px)');   // pages under each other, see app.css

  function $(id) { return document.getElementById(id); }

  function init() {
    els = { wrap: $('spreads'), nav: $('navSelect'), ind: $('pageIndicator'), zoom: $('btnZoomFit'), prev: $('btnPrev'), next: $('btnNext') };
    els.prev.addEventListener('click', function () { step(-1); });
    els.next.addEventListener('click', function () { step(1); });
    $('btnZoomIn').addEventListener('click', function () { setZoom(zoom * 1.2); });
    $('btnZoomOut').addEventListener('click', function () { setZoom(zoom / 1.2); });
    els.zoom.addEventListener('click', function () { setZoom(1); });
    $('show-margins').addEventListener('change', function () { margins = $('show-margins').checked; redraw(); });
    els.nav.addEventListener('change', function () { goTo(Number(els.nav.value)); });
    els.wrap.addEventListener('scroll', onScroll, { passive: true });
    els.wrap.addEventListener('keydown', function (e) {
      if (e.target !== els.wrap || !book) return;
      var k = e.key, act = k === 'PageDown' || k === 'ArrowRight' ? function () { step(1); }
        : k === 'PageUp' || k === 'ArrowLeft' ? function () { step(-1); }
        : k === '+' || k === '=' ? function () { setZoom(zoom * 1.2); }
        : k === '-' ? function () { setZoom(zoom / 1.2); }
        : k === 'Home' ? function () { scrollToSpread(0); }
        : k === 'End' ? function () { scrollToSpread(spreads.length - 1); } : null;
      if (act) { e.preventDefault(); act(); }
    });
    window.addEventListener('resize', WF.UI.debounce(function () {
      if (!book) return;
      var keep = current;
      applySize();
      scrollToSpread(keep);
    }, 120));
    observer = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        var i = Number(en.target.getAttribute('data-i'));
        visible[i] = en.isIntersecting;
        if (en.isIntersecting) drawSpread(i);
      });
    }, { root: els.wrap, rootMargin: '800px 0px' });
  }

  function applySize() {
    var size = book.pageSize, ratio = size.h / size.w;
    var w = els.wrap.clientWidth - (narrow.matches ? 32 : 48), hgt = els.wrap.clientHeight - 56;
    var fit = Math.max(180, Math.floor(Math.min(narrow.matches ? w : (w - 20) / 2, hgt / ratio)));
    var px = Math.round(fit * zoom), pct = Math.round(px / (size.w * 96) * 100);   // 100% = print size, 96 CSS px an inch
    els.wrap.style.setProperty('--pw', px + 'px');
    els.wrap.style.setProperty('--ratio', ratio);
    els.zoom.textContent = pct + '%';
    els.zoom.title = 'Fit to window (now ' + pct + '% of print size)';
    els.zoom.setAttribute('aria-label', 'Zoom ' + pct + '%. Fit to window');
  }

  function setZoom(z) {
    if (!book) return;
    var keep = current;
    zoom = Math.max(0.4, Math.min(4, z));
    applySize();
    scrollToSpread(keep);
  }

  // Page 1 stands alone on the right; then even pages are on the left, odd pages on the right.
  function buildSpreads() {
    var n = book.pageCount;
    spreads = [{ left: null, right: 0 }];
    for (var i = 1; i < n; i += 2) spreads.push({ left: i, right: i + 1 < n ? i + 1 : null });
    observer.disconnect();
    visible = {};
    els.wrap.innerHTML = '';
    spreads.forEach(function (sp, si) {
      function sheet(side) { return h('div', { class: 'page ' + side + (sp[side] === null ? ' blank' : '') }); }
      sp.els = { left: sheet('left'), right: sheet('right') };
      sp.el = h('div', { class: 'spread', 'data-i': si }, h('div', { class: 'spread-inner' }, [sp.els.left, sp.els.right]));
      sp.dirty = true;
      els.wrap.appendChild(sp.el);
      observer.observe(sp.el);
    });
  }

  function drawSpread(i) {
    var sp = spreads[i];
    if (!sp || !sp.dirty || !book) return;
    sp.dirty = false;
    ['left', 'right'].forEach(function (side) {
      if (sp[side] !== null) sp.els[side].innerHTML = WF.Preview.pageSVG(book.renderPage(sp[side]), { showGuides: margins });
    });
  }
  function redraw() { spreads.forEach(function (sp, i) { sp.dirty = true; if (visible[i]) drawSpread(i); }); }

  var NAMES = { title: 'Title page', copyright: 'Copyright page', howto: 'How to play', contents: 'Contents', solutionsHeader: 'Solutions' };
  function fillNav() {
    els.nav.innerHTML = '';
    var seen = {};
    book.pages.forEach(function (pg) {
      var name = pg.kind === 'puzzle' ? pg.item.id + '. ' + (pg.item.title || 'Puzzle ' + pg.item.id) : seen[pg.kind] ? '' : NAMES[pg.kind];
      seen[pg.kind] = true;
      if (name) els.nav.appendChild(h('option', { value: pg.number }, name + '  (p. ' + pg.number + ')'));
    });
  }

  // next: the book to show; key changes when the puzzles do, and sends the view back to page 1.
  function show(next, key) {
    var sig = next.pageCount + '|' + next.pageSize.w + 'x' + next.pageSize.h, fresh = !book || key !== bookKey;
    book = next;
    if (fresh || sig !== signature) {
      var keep = fresh ? 0 : current;
      signature = sig;
      bookKey = key;
      buildSpreads();
      applySize();
      fillNav();
      scrollToSpread(Math.min(keep, spreads.length - 1));
    } else {
      redraw();
      fillNav();
      updateIndicator();
    }
  }

  // Something else in place of the pages (the empty state).
  function showMessage(el) {
    book = null;
    spreads = [];
    current = 0;
    observer.disconnect();
    els.wrap.innerHTML = '';
    els.wrap.appendChild(el);
    els.wrap.scrollTop = 0;
  }

  function scrollToSpread(si) {
    var sp = spreads[si];
    if (!sp) return;
    current = si;
    els.wrap.scrollTop = si ? sp.el.offsetTop - 16 : 0;
    drawSpread(si);
    updateIndicator();
  }
  function goTo(number) {
    var si = number <= 1 ? 0 : Math.floor(number / 2), sp = spreads[si];
    if (!sp) return;
    scrollToSpread(si);
    var el = sp.left === number - 1 ? sp.els.left : sp.els.right;
    if (narrow.matches) els.wrap.scrollTop = el.offsetTop - 16;
    el.classList.remove('flash');
    void el.offsetWidth;   // restarts the highlight
    el.classList.add('flash');
  }
  function step(dir) { scrollToSpread(Math.max(0, Math.min(spreads.length - 1, current + dir))); }

  function onScroll() {
    if (!book) return;
    var top = els.wrap.scrollTop + 40, best = 0;
    for (var i = 0; i < spreads.length; i++) { if (spreads[i].el.offsetTop <= top) best = i; else break; }
    // at the very end the last spreads can't reach the top of the window: keep the one asked for
    if (els.wrap.scrollTop > 0 && els.wrap.scrollTop + els.wrap.clientHeight >= els.wrap.scrollHeight - 2) best = Math.max(best, current);
    if (best !== current) { current = best; updateIndicator(); }
  }

  function updateIndicator() {
    var sp = spreads[current];
    if (!sp || !book) return;
    var nums = [sp.left, sp.right].filter(function (x) { return x !== null; }).map(function (x) { return x + 1; });
    els.ind.textContent = (nums.length > 1 ? 'Pages ' + nums.join('–') : 'Page ' + nums[0]) + ' of ' + book.pageCount;
    els.prev.disabled = current === 0;
    els.next.disabled = current === spreads.length - 1;
    if (document.activeElement === els.nav) return;
    var val = null;
    Array.prototype.forEach.call(els.nav.options, function (o) { if (val === null || Number(o.value) <= nums[nums.length - 1]) val = o.value; });
    if (val !== null) els.nav.value = val;
  }

  WF.Viewer = { init: init, show: show, showMessage: showMessage, goTo: goTo };
})();
