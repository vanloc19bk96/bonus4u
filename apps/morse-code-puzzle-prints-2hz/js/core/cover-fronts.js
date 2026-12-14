/*
 * The fronts of the cover templates. Each layout draws into the front's safe box
 * f = { x, y, w, h, cx } (every word stays inside it) and may paint shapes out to the bleed:
 * f.X0..f.X1 across, 0..f.H down. A layout gets the sheet, f, the cover's words
 * w = { title, sub, author, count, large, kid, code }, the palette, the template's options, a scale k
 * (the cover shrinks k until res.fits) and a seeded random. It returns { fits, avoid, confetti }.
 *
 * The Morse phrase on a cover is decoration and never comes from the book, so no cover gives a
 * puzzle away.
 */
(function (root) {
  'use strict';
  var CX = root.CX = root.CX || {};
  var K = CX.cover.kit;

  var PHRASES = ['DOTS AND DASHES', 'MESSAGE RECEIVED', 'DECODE THE SIGNAL', 'EVERY DOT COUNTS', 'OVER AND OUT', 'KEEP CALM AND DECODE'];
  function morse(ch) { return CX.engine.MORSE[ch] || ''; }

  // One letter's dots and dashes, centred on (cx, cy), dots d across.
  function glyph(sh, code, cx, cy, d, color) {
    var dash = d * 2.6, gap = d * 0.8, w = 0, i;
    for (i = 0; i < code.length; i++) w += (i ? gap : 0) + (code[i] === '-' ? dash : d);
    var x = cx - w / 2;
    for (i = 0; i < code.length; i++) {
      if (i) x += gap;
      if (code[i] === '-') { sh.rrect(x, cy - d / 2, dash, d, d / 2, color); x += dash; }
      else { sh.circle(x + d / 2, cy, d / 2, color); x += d; }
    }
    return w;
  }
  function glyphW(code, d) { var w = 0; for (var i = 0; i < code.length; i++) w += (i ? d * 0.8 : 0) + (code[i] === '-' ? d * 2.6 : d); return w; }

  // The phrase for this cover: the first one the book does not use, then the next ones for variety.
  function phrase(w, n) {
    var used = {};
    if (w.project) Object.keys(w.project.puzzles).forEach(function (k) { used[CX.engine.sameKey(w.project.puzzles[k].text)] = 1; });
    var free = PHRASES.filter(function (p) { return !used[CX.engine.sameKey(p)]; });
    return (free.length ? free : PHRASES)[(n || 0) % (free.length || PHRASES.length)];
  }

  function title(sh, f, w, pal, k, top, o) {
    o = o || {};
    return K.textLines(sh, w.title, o.x == null ? f.x : o.x, top, o.w || f.w, Object.assign({ font: 'sansBold', lines: 4, color: pal.title, fill: 1.2, lead: 0.12 }, o, { max: (o.max || f.w * 0.14) * k }));
  }

  /*
   * A phrase in Morse as the puzzles print it: a line per letter with its dots and dashes under it,
   * some letters already solved above their lines, a slash between words. Rows break between words.
   * Returns the bottom.
   * o: { ink (lines and marks), solved (color of the solved letters), max (cell size cap), rows, solve (how many letters shown) }
   */
  function coded(sh, x, y, w, str, o) {
    var words = str.split(' '), rows = o.rows || 2;
    function cellW(ch, cs) { return Math.max(cs * 1.05, glyphW(morse(ch), cs * 0.3) + cs * 0.75); }
    function wordW(wd, cs) { return wd.split('').reduce(function (s, ch) { return s + cellW(ch, cs); }, 0); }
    // the size at which the words fit in rows
    function layout(cs) {
      var gap = cs * 1.2, out = [], cur = [], curW = 0;
      words.forEach(function (wd) {
        var ww = wordW(wd, cs), add = (cur.length ? gap : 0) + ww;
        if (cur.length && curW + add > w) { out.push({ words: cur, w: curW }); cur = [wd]; curW = ww; } else { cur.push(wd); curW += add; }
      });
      if (cur.length) out.push({ words: cur, w: curW });
      return { rows: out, gap: gap, cs: cs };
    }
    var cs = o.max || 40, lay = layout(cs);
    while (cs > 8 && (lay.rows.length > rows || lay.rows.some(function (r) { return r.w > w; }))) { cs -= 1; lay = layout(cs); }
    var rowH = cs * 2.6, solvedSet = {}, letters = str.replace(/[^A-Z]/g, '').split('');
    // the most used letters are the solved ones
    var count = {};
    letters.forEach(function (c) { count[c] = (count[c] || 0) + 1; });
    Object.keys(count).sort(function (a, b) { return count[b] - count[a] || (a < b ? -1 : 1); }).slice(0, o.solve == null ? 3 : o.solve).forEach(function (c) { solvedSet[c] = 1; });
    lay.rows.forEach(function (r, ri) {
      var cx = x + (w - r.w) / 2, top = y + ri * rowH, lineY = top + cs * 1.35, my = lineY + cs * 0.6;
      r.words.forEach(function (wd, wi) {
        if (wi) {
          var sx = cx + lay.gap / 2, hh = cs * 0.34;
          sh.line(sx - hh * 0.45, my + hh, sx + hh * 0.45, my - hh, o.ink, Math.max(1, cs * 0.07));
          cx += lay.gap;
        }
        wd.split('').forEach(function (ch) {
          var cw = cellW(ch, cs);
          sh.line(cx + cs * 0.15, lineY, cx + cw - cs * 0.15, lineY, o.ink, Math.max(1, cs * 0.06));
          glyph(sh, morse(ch), cx + cw / 2, my, cs * 0.3, o.ink);
          if (solvedSet[ch]) sh.text(ch, cx + cw / 2, lineY - cs * 0.2, cs, 'sansBold', o.solved, { align: 'center' });
          cx += cw;
        });
      });
    });
    return y + lay.rows.length * rowH - cs * 0.5;
  }

  // Moves what was drawn since item start down into the free space above bottom (part of it).
  function settle(sh, start, end, bottom, part) {
    var dy = Math.max(0, (bottom - end) * part);
    if (dy) sh.shift(start, 0, dy);
  }

  var L = {};

  // Title on top, then a card with a coded phrase half solved (the classic look of the niche).
  L.cipher = function (sh, f, w, pal, o, k) {
    var bottom = K.flow(sh, f, w, { kind: o.sub || 'plain', fill: pal.a1, color: o.sub ? K.contrastOn(pal.a1) : pal.ink, font: 'sans' }, { color: pal.ink });
    var y = title(sh, f, w, pal, k, f.y + f.h * 0.02, { upper: !!o.upper });
    var start = sh.items.length, top = y + f.h * 0.05, pad = f.w * 0.07;
    var card = { x: f.x, y: top, w: f.w };
    var inner = K.measure(sh, function () { return coded(sh, card.x + pad, top + pad, card.w - pad * 2, phrase(w), { ink: pal.cardInk, solved: pal.a3, max: f.w * 0.075 * k, rows: 2, num: w.num }); });
    var ch = inner - top + pad;
    sh.rrect(card.x, top, card.w, ch, f.w * 0.035, pal.card);
    coded(sh, card.x + pad, top + pad, card.w - pad * 2, phrase(w), { ink: pal.cardInk, solved: pal.a3, max: f.w * 0.075 * k, rows: 2, num: w.num });
    var end = top + ch;
    settle(sh, start, end, bottom - f.h * 0.03, 0.5);
    return { fits: end <= bottom - f.h * 0.02, confetti: null };
  };

  // Title, then a strip of the chart: letters on top, their Morse on tiles under them.
  L.key = function (sh, f, w, pal, o, k) {
    var bottom = K.flow(sh, f, w, { kind: 'box', fill: pal.a1, color: K.contrastOn(pal.a1) }, { color: pal.ink });
    var y = title(sh, f, w, pal, k, f.y + f.h * 0.02, { upper: !!o.upper });
    var start = sh.items.length, letters = 'ABCDEFG'.split(''), n = letters.length, gap = f.w * 0.018, tw = (f.w - gap * (n - 1)) / n;
    var th = tw * 1.05 * k, top = y + f.h * 0.06;
    letters.forEach(function (c, i) {
      var x = f.x + i * (tw + gap), ls = tw * 0.5;
      sh.rrect(x, top, tw, th, tw * 0.14, pal.card);
      sh.text(c, x + tw / 2, top + th / 2 + K.capH('sansBold') * ls / 2, ls, 'sansBold', pal.cardInk, { align: 'center' });
      sh.rrect(x, top + th + gap * 2, tw, th, tw * 0.14, i % 3 === 1 ? pal.a3 : pal.a1);
      var code = morse(c), ink = K.contrastOn(i % 3 === 1 ? pal.a3 : pal.a1), d = Math.min(tw * 0.13, (tw * 0.84) / Math.max(1, glyphW(code, 1)));
      glyph(sh, code, x + tw / 2, top + th * 1.5 + gap * 2, d, ink);
    });
    var end = coded(sh, f.x, top + th * 2 + gap * 2 + f.h * 0.045, f.w, phrase(w, 1), { ink: pal.ink, solved: K.visible(pal.bg, pal.a3, pal.a1, pal.title), max: f.w * 0.06 * k, rows: 2, num: w.num, solve: 2 });
    settle(sh, start, end, bottom - f.h * 0.03, 0.45);
    return { fits: end <= bottom - f.h * 0.02, confetti: null };
  };

  // A huge number of puzzles, the words MORSE CODE PUZZLES, the title and a Morse strip.
  L.count = function (sh, f, w, pal, o, k) {
    var bottom = K.flow(sh, f, w, { kind: 'plain', color: pal.ink, font: 'sans' }, { color: pal.ink });
    var start = sh.items.length, n = String(w.count), ns = K.fitLine(n, 'sansBold', f.w * 0.7, f.h * 0.26 * k), y = f.y + f.h * 0.02 + K.capH('sansBold') * ns;
    sh.text(n, f.cx, y, ns, 'sansBold', pal.a1 === pal.bg ? pal.title : K.visible(pal.bg, pal.a1, pal.title), { align: 'center' });
    var word = w.large ? 'LARGE PRINT MORSE CODE PUZZLES' : 'MORSE CODE PUZZLES', ps = Math.min(f.w * 0.09, ns * 0.22);
    y += ps * 1.6;
    sh.text(word, f.cx, y, K.fitLine(word, 'sansBold', f.w * 0.9, ps, 0.14), 'sansBold', pal.ink, { align: 'center', ls: ps * 0.14 });
    var cy = coded(sh, f.x + f.w * 0.05, y + f.h * 0.035, f.w * 0.9, phrase(w), { ink: pal.ink, solved: K.visible(pal.bg, pal.a3, pal.a1, pal.title), max: f.w * 0.068 * k, rows: 2, num: w.num, solve: 3 });
    var end = title(sh, f, w, pal, k, cy + f.h * 0.05, { max: f.w * 0.12 });
    settle(sh, start, end, bottom - f.h * 0.03, 0.35);
    return { fits: end <= bottom - f.h * 0.02, confetti: null };
  };

  // Calm: a serif title, a small Morse line, a thin frame.
  L.quiet = function (sh, f, w, pal, o, k) {
    sh.frame(f.x - f.w * 0.02, f.y - f.w * 0.02, f.w * 1.04, f.h + f.w * 0.04, pal.title, 1.2);
    var inner = { x: f.x + f.w * 0.06, y: f.y + f.h * 0.04, w: f.w * 0.88, h: f.h * 0.92, cx: f.cx, X0: f.X0, X1: f.X1, H: f.H, B: f.B };
    var bottom = K.flow(sh, inner, w, { kind: 'line', color: pal.ink, font: 'serif' }, { color: pal.ink, font: 'serif', lsK: 0.08, upper: true });
    var start = sh.items.length, y = title(sh, inner, w, pal, k, inner.y + inner.h * 0.03, { font: 'serifBold', max: inner.w * 0.13, fill: 1 });
    var end = coded(sh, inner.x + inner.w * 0.08, y + inner.h * 0.08, inner.w * 0.84, phrase(w), { ink: pal.ink, solved: K.visible(pal.bg, pal.a1, pal.a3, pal.title), max: inner.w * 0.07 * k, rows: 2, num: w.num, solve: 2 });
    settle(sh, start, end, bottom - inner.h * 0.03, 0.35);
    return { fits: end <= bottom - inner.h * 0.03, confetti: null };
  };

  // Bands of Morse across the cover behind a big title card.
  L.bands = function (sh, f, w, pal, o, k) {
    var bh = f.H / 5, cols = [pal.a1, pal.a2, pal.a3, pal.a2, pal.a1];
    cols.forEach(function (c, i) { sh.rect(f.X0, i * bh, f.X1 - f.X0, bh + 0.5, c); });
    // dots and dashes in the top and bottom bands, clear of the card
    [0, 4].forEach(function (i) {
      var codes = PHRASES[i === 0 ? 3 : 1].split(' ').map(function (wd) { return wd.split('').map(morse); });
      // widths grow with the dot size u: letters 2.4 dots apart, words 5
      var one = codes.reduce(function (s, wd, k) { return s + (k ? 5 : 0) + wd.reduce(function (t, c, j) { return t + (j ? 2.4 : 0) + glyphW(c, 1); }, 0); }, 0);
      var u = Math.min(bh * 0.12, f.w / one), x = f.cx - one * u / 2, color = K.mix(cols[i], '#1B1B3A', 0.45), cy = i * bh + bh * 0.5;
      codes.forEach(function (wd, k) {
        if (k) x += 5 * u;
        wd.forEach(function (c, j) { if (j) x += 2.4 * u; var gw = glyphW(c, u); glyph(sh, c, x + gw / 2, cy, u, color); x += gw; });
      });
    });
    var cw = f.w, ch = f.h * 0.54, cy = f.y + f.h * 0.23;
    sh.rrect(f.x, cy, cw, ch, f.w * 0.04, pal.card);
    var inner = { x: f.x + cw * 0.07, y: cy + ch * 0.07, w: cw * 0.86, h: ch * 0.86, cx: f.cx, X0: f.x, X1: f.x + cw, H: f.H, B: f.B };
    var bottom = K.flow(sh, inner, w, { kind: 'plain', color: pal.cardInk, font: 'sans' }, { color: pal.cardInk });
    var end = title(sh, inner, w, Object.assign({}, pal, { title: pal.cardInk }), k, inner.y, { max: inner.w * 0.16 });
    return { fits: end <= bottom - inner.h * 0.03, confetti: null };
  };

  L.phrase = phrase;
  CX.coverFronts = L;
})(typeof window !== 'undefined' ? window : globalThis);
