/*
 * Makes the puzzles in the background, a few at a time, so the page stays responsive. The workers
 * are started from a Blob with the source of AcrosticEngine and the word lists, the one way to run
 * a worker from a page opened by double-click (file://). Where workers are blocked, the puzzles are
 * made on the page.
 */
(function (root) {
  'use strict';
  var CX = root.CX;
  var SIZE = Math.max(1, Math.min(6, ((root.navigator && root.navigator.hardwareConcurrency) || 4) - 1));
  var blocked = typeof root.Worker !== 'function', url = null;

  function source() {
    return 'var A = (' + CX.AcrosticEngine.toString() + ')(' + JSON.stringify(root.CW_WORDS) + ');\n' +
      'onmessage = function (e) { var pz = null; try { pz = A.puzzle(e.data); } catch (x) { pz = null; } postMessage(pz); };';
  }
  function here(job) { return new Promise(function (done) { setTimeout(function () { done(CX.acrostic.puzzle(job)); }, 0); }); }

  // A crew of workers: make(job) resolves with a puzzle (or { fail }) or null; end() stops them at once.
  function crew(want) {
    var all = [], ended = false;
    function start() {
      if (!url) url = URL.createObjectURL(new Blob([source()], { type: 'text/javascript' }));
      return new root.Worker(url);
    }
    for (var i = 0; i < Math.min(SIZE, want || SIZE) && !blocked; i++) {
      try { all.push({ w: start(), busy: false, stop: null }); } catch (e) { blocked = true; }
    }
    return {
      size: Math.max(1, all.length),
      make: function (job) {
        var slot = all.filter(function (s) { return !s.busy; })[0];
        if (ended) return Promise.resolve(null);
        if (!slot || blocked) return here(job);
        slot.busy = true;
        return new Promise(function (done) {
          slot.stop = function () { done(null); };
          slot.w.onmessage = function (e) { slot.busy = false; slot.stop = null; done(e.data); };
          slot.w.onerror = function (e) { if (e && e.preventDefault) e.preventDefault(); blocked = true; slot.stop = null; here(job).then(done); };
          slot.w.postMessage(job);
        });
      },
      end: function () { ended = true; all.forEach(function (s) { s.w.terminate(); if (s.stop) s.stop(); }); all = []; }
    };
  }

  CX.pool = { crew: crew, source: source };
})(window);
