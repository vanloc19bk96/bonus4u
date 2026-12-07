/*
 * The fronts of the cover templates. Each layout draws into the front's safe box
 * f = { x, y, w, h, cx } (every word stays inside it) and may paint shapes out to the bleed:
 * f.X0..f.X1 across, 0..f.H down. A layout gets the sheet, f, the cover's words
 * w = { title, sub, author, count, large, kid, project }, the palette, the template's options, a
 * scale k (the cover shrinks k until res.fits) and a seeded random. It returns { fits, avoid, confetti }.
 *
 * The ladder on a cover is decoration and never comes from the book, so no cover gives an answer away.
 */
(function (root) {
  'use strict';
  var CX = root.CX = root.CX || {};
  var K = CX.cover.kit;

  // Ladders to choose from: the cover shows the one that shares least with the book.
  var LADDERS = ['COLD CORD WORD WARD WARM', 'HEAD HEAL TEAL TELL TALL TAIL', 'MOON MOAN LOAN LOAD ROAD', 'SHIP SHOP SHOT SLOT SLOW'];
  var KID_LADDERS = ['CAT COT DOT DOG', 'PIG BIG BAG BAT', 'SUN BUN BUD BED'];

  function ladder(w) {
    var best = null, low = 1e9;
    (w.kid ? KID_LADDERS : LADDERS).forEach(function (s) {
      var words = s.split(' '), n = w.project ? CX.plan.overlap(w.project, words) : 0;
      if (n < low) { low = n; best = words; }
    });
    return best;
  }
  function changed(words, r) { return r > 0 && r < words.length - 1 ? CX.engine.changedAt(words[r - 1], words[r]) : -1; }

  function title(sh, f, w, pal, k, top, o) {
    o = o || {};
    return K.textLines(sh, w.title, o.x == null ? f.x : o.x, top, o.w || f.w, Object.assign({ font: 'sansBold', lines: 4, color: pal.title, fill: 1.2, lead: 0.12 }, o, { max: (o.max || f.w * 0.14) * k, name: 'Word Ladder' }));
  }

  // One word as a row of square tiles; hi: the tile to mark in another color.
  function tiles(sh, x, y, s, word, fill, ink, hi, hiFill, hiInk) {
    var gap = s * 0.08, t = s - gap, size = t * 0.58;
    for (var i = 0; i < word.length; i++) {
      var on = i === hi;
      sh.rrect(x + i * s + gap / 2, y + gap / 2, t, t, t * 0.14, on ? hiFill : fill);
      sh.text(word[i], x + i * s + s / 2, y + s / 2 + K.capH('sansBold') * size / 2, size, 'sansBold', on ? hiInk : ink, { align: 'center' });
    }
  }

  // Moves what was drawn since item start down into the free space above bottom (part of it).
  function settle(sh, start, end, bottom, part) {
    var dy = Math.max(0, (bottom - end) * part);
    if (dy) sh.shift(start, 0, dy);
  }

  /*
   * A ladder of tiles between two rails, its top at y, centered on cx; s: the tile size. The start
   * and end words in one color, the words between on cards with the changed letter marked.
   */
  function tileLadder(sh, cx, y, s, words, pal, rail) {
    var n = words[0].length, R = words.length, pitch = s * 1.28, w = n * s, x = cx - w / 2;
    var h = s * 0.35 * 2 + R * s + (R - 1) * (pitch - s), lw = Math.max(1.5, s * 0.13), rx0 = x - s * 0.45, rx1 = x + w + s * 0.45;
    sh.line(rx0, y, rx0, y + h, rail, lw, true);
    sh.line(rx1, y, rx1, y + h, rail, lw, true);
    var endFill = pal.a1, endInk = K.contrastOn(pal.a1), hiFill = K.mix(pal.card, pal.a3, 0.55), hiInk = K.contrastOn(hiFill);
    for (var r = 0; r < R; r++) {
      var ty = y + s * 0.35 + r * pitch, end = r === 0 || r === R - 1;
      sh.line(rx0, ty + s / 2, x, ty + s / 2, rail, lw * 0.8, true);
      sh.line(x + w, ty + s / 2, rx1, ty + s / 2, rail, lw * 0.8, true);
      tiles(sh, x, ty, s, words[r], end ? endFill : pal.card, end ? endInk : pal.cardInk, changed(words, r), hiFill, hiInk);
    }
    return h;
  }
  function ladderHeight(s, R) { return s * 0.7 + R * s + (R - 1) * s * 0.28; }

  var L = {};

  // Title on top, then a big ladder of letter tiles (the look of the niche).
  L.ladder = function (sh, f, w, pal, o, k) {
    var bottom = K.flow(sh, f, w, { kind: o.sub || 'plain', fill: pal.a1, color: o.sub ? K.contrastOn(pal.a1) : pal.ink, font: o.sub ? 'sansBold' : 'sans' }, { color: pal.ink });
    var y = title(sh, f, w, pal, k, f.y + f.h * 0.02, { upper: !!o.upper });
    var words = ladder(w), R = words.length, n = words[0].length, top = y + f.h * 0.045;
    var s = Math.max(f.w * 0.06, Math.min(f.w * 0.74 / (n + 0.9), f.w * 0.16, (bottom - f.h * 0.03 - top) / (R + 0.28 * (R - 1) + 0.7))) * Math.min(1, k * 1.05);
    var start = sh.items.length, h = tileLadder(sh, f.cx, top, s, words, pal, K.visible(pal.bg, pal.title, pal.a1, pal.ink));
    settle(sh, start, top + h, bottom - f.h * 0.03, 0.5);
    return { fits: top + h <= bottom - f.h * 0.02 && s >= f.w * 0.06, confetti: null };
  };

  // Title, then the words climbing down like a staircase.
  L.steps = function (sh, f, w, pal, o, k) {
    var bottom = K.flow(sh, f, w, { kind: 'box', fill: pal.a1, color: K.contrastOn(pal.a1) }, { color: pal.ink });
    var y = title(sh, f, w, pal, k, f.y + f.h * 0.02, {});
    var words = ladder(w), R = words.length, n = words[0].length, top = y + f.h * 0.045;
    var s = Math.min(f.w / (n + 0.75 * (R - 1)), (bottom - f.h * 0.03 - top) / (R * 1.12)) * k, dx = (f.w - n * s) / Math.max(1, R - 1);
    var hiFill = K.mix(pal.card, pal.a3, 0.55), start = sh.items.length;
    words.forEach(function (word, r) {
      var end = r === 0 || r === R - 1, fill = r === 0 ? pal.a1 : r === R - 1 ? pal.a3 : pal.card;
      tiles(sh, f.x + r * dx, top + r * s * 1.12, s, word, fill, end ? K.contrastOn(fill) : pal.cardInk, changed(words, r), hiFill, K.contrastOn(hiFill));
    });
    var end = top + R * s * 1.12;
    settle(sh, start, end, bottom - f.h * 0.03, 0.4);
    return { fits: end <= bottom - f.h * 0.02, confetti: null };
  };

  // A huge number of ladders, the start and end words as tiles, and the title.
  L.count = function (sh, f, w, pal, o, k) {
    var bottom = K.flow(sh, f, w, { kind: 'plain', color: pal.ink, font: 'sans' }, { color: pal.ink });
    var start = sh.items.length, n = String(w.count), ns = K.fitLine(n, 'sansBold', f.w * 0.7, f.h * 0.24 * k), y = f.y + f.h * 0.02 + K.capH('sansBold') * ns;
    sh.text(n, f.cx, y, ns, 'sansBold', K.visible(pal.bg, pal.a1, pal.title), { align: 'center' });
    var word = w.large ? 'LARGE PRINT WORD LADDERS' : 'WORD LADDERS', ps = Math.min(f.w * 0.08, ns * 0.22);
    y += ps * 1.6;
    sh.text(word, f.cx, y, K.fitLine(word, 'sansBold', f.w * 0.9, ps, 0.14), 'sansBold', pal.ink, { align: 'center', ls: ps * 0.14 });
    var words = ladder(w), a = words[0], z = words[words.length - 1], s = Math.min(f.w * 0.1, f.w * 0.84 / (a.length + z.length + 1.6)), aw = K.wid('→', s * 0.8, 'sansBold');
    var rowW = (a.length + z.length) * s + aw + s * 0.6, sx = f.cx - rowW / 2, sy = y + f.h * 0.04;
    tiles(sh, sx, sy, s, a, pal.a1, K.contrastOn(pal.a1), -1);
    sh.text('→', sx + a.length * s + s * 0.3, sy + s / 2 + K.capH('sansBold') * s * 0.4, s * 0.8, 'sansBold', K.visible(pal.bg, pal.title, pal.ink), {});
    tiles(sh, sx + a.length * s + aw + s * 0.6, sy, s, z, pal.a3 === pal.bg ? pal.card : pal.a3, K.contrastOn(pal.a3 === pal.bg ? pal.card : pal.a3), -1);
    var end = title(sh, f, w, pal, k, sy + s + f.h * 0.05, { max: f.w * 0.12 });
    settle(sh, start, end, bottom - f.h * 0.03, 0.35);
    return { fits: end <= bottom - f.h * 0.02, confetti: null };
  };

  // Calm: a serif title, a slim ladder of outlined squares, a thin frame.
  L.quiet = function (sh, f, w, pal, o, k) {
    sh.frame(f.x - f.w * 0.02, f.y - f.w * 0.02, f.w * 1.04, f.h + f.w * 0.04, pal.title, 1.2);
    var inner = { x: f.x + f.w * 0.06, y: f.y + f.h * 0.04, w: f.w * 0.88, h: f.h * 0.92, cx: f.cx, X0: f.X0, X1: f.X1, H: f.H, B: f.B };
    var bottom = K.flow(sh, inner, w, { kind: 'line', color: pal.ink, font: 'serif' }, { color: pal.ink, font: 'serif', lsK: 0.08, upper: true });
    var start = sh.items.length, y = title(sh, inner, w, pal, k, inner.y + inner.h * 0.03, { font: 'serifBold', max: inner.w * 0.13, fill: 1 });
    var words = ladder(w), R = words.length, n = words[0].length, top = y + inner.h * 0.06;
    var s = Math.min(inner.w * 0.1, (bottom - inner.h * 0.04 - top) / (R * 1.3 + 0.4)) * k, x = f.cx - n * s / 2, rail = K.mix(pal.bg, pal.title, 0.55);
    sh.line(x - s * 0.4, top, x - s * 0.4, top + R * s * 1.3 + s * 0.1, rail, 1.4);
    sh.line(x + n * s + s * 0.4, top, x + n * s + s * 0.4, top + R * s * 1.3 + s * 0.1, rail, 1.4);
    words.forEach(function (word, r) {
      var ty = top + s * 0.2 + r * s * 1.3, hi = changed(words, r), end = r === 0 || r === R - 1;
      for (var i = 0; i < n; i++) {
        if (i === hi) sh.rect(x + i * s, ty, s, s, K.mix(pal.bg, pal.a1, 0.45));
        sh.frame(x + i * s, ty, s, s, pal.title, 1);
        if (end) sh.text(word[i], x + i * s + s / 2, ty + s / 2 + K.capH('serifBold') * s * 0.29, s * 0.58, 'serifBold', pal.title, { align: 'center' });
      }
    });
    var endY = top + R * s * 1.3 + s * 0.1;
    settle(sh, start, endY, bottom - inner.h * 0.03, 0.35);
    return { fits: endY <= bottom - inner.h * 0.03, confetti: null };
  };

  // Bands of color behind a big title card, the start and end words in the outer bands.
  L.bands = function (sh, f, w, pal, o, k) {
    var c = [pal.a1, pal.a2, pal.a3, K.shade(pal.a1, 0.45)], bh = f.H / 4;
    c.forEach(function (col, i) { sh.rect(f.X0, i * bh, f.X1 - f.X0, bh + 0.5, col); });
    var words = ladder(w);
    [[0, words[0] + '   ' + words[1]], [3, words[words.length - 2] + '   ' + words[words.length - 1]]].forEach(function (b) {
      var s = K.fitLine(b[1], 'sansBold', f.w, bh * 0.2, 0.2);
      sh.text(b[1], f.cx, b[0] * bh + bh * 0.5 + s * 0.35, s, 'sansBold', K.mix(c[b[0]], '#1B1B3A', 0.55), { align: 'center', ls: s * 0.2 });
    });
    var cw = f.w, ch = f.h * 0.5, cy = f.y + f.h * 0.25;
    sh.rrect(f.x, cy, cw, ch, f.w * 0.04, pal.card);
    var inner = { x: f.x + cw * 0.07, y: cy + ch * 0.07, w: cw * 0.86, h: ch * 0.86, cx: f.cx, X0: f.x, X1: f.x + cw, H: f.H, B: f.B };
    var bottom = K.flow(sh, inner, w, { kind: 'plain', color: pal.cardInk, font: 'sans' }, { color: pal.cardInk });
    var end = title(sh, inner, w, Object.assign({}, pal, { title: pal.cardInk }), k, inner.y, { max: inner.w * 0.16 });
    return { fits: end <= bottom - inner.h * 0.03, confetti: null };
  };

  L.ladderWords = ladder;
  CX.coverFronts = L;
})(typeof window !== 'undefined' ? window : globalThis);
