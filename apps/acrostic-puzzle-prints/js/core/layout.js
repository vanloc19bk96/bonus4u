/*
 * Page layout: turns the project into pages of simple drawing items, measured with the real font
 * metrics, so the SVG preview and the PDF place every word identically.
 *
 * Items (lengths in points, y down):
 *   { t:'text', x, y, str, font, size, ink?, ls? }
 *   { t:'line', x1, y1, x2, y2, w, ink?, dash? }
 *   { t:'rect', x, y, w, h, mode:'fill'|'stroke', ink?, lw?, dash? }
 *   { t:'poly', pts:[x,y,...], closed, mode, ink?, lw? }
 * ink is the gray level (1 = black, default; 0 = white, only for punctuation on black squares).
 * Nothing is lighter than 10% gray, no line is thinner than 0.75 pt and no text is smaller than
 * 7 pt: the KDP rules. A large print book keeps the clues and the key at 16 pt; a page that has to
 * go smaller notes it (pg.meta.small) and the checklist says so.
 *
 * A puzzle page: its number and level, the key (a blank for each first letter), the grid of the
 * quote and the clues in two columns, each with a blank for every letter and the number of its
 * square under it. Each puzzle gets the biggest text that fits, then the biggest squares.
 *
 * Book order: title, copyright, "this book belongs to", contents, welcome and how to play with an
 * example, the puzzle log, the puzzles (an opening page before each level in a mixed book), the
 * hints (two levels), the solutions, and the closing note. Page numbers that point forward come
 * from the previous pass.
 */
(function (root) {
  'use strict';
  var CX = root.CX = root.CX || {};
  var KDP = CX.kdp, P = CX.plan, X = CX.acrostic;
  var PT = 72;
  var F = null;

  var PRINT = {
    regular: { base: 12, min: 10, label: 'Regular (12 pt text)' },
    large: { base: 16, min: 13, label: 'Large print (16 pt text)' }
  };
  var BEST = 36;                              // the biggest square (0.5 in)
  var MIN_CELL = { regular: 25, large: 29 };  // the smallest square to write a letter in
  var NUMK = 0.27;                            // the number and the clue letter in a square, as a share of it
  var CLUE_LINES = 1;                         // a clue is written to fit in this many lines at the book's text size

  function r2(v) { return Math.round(v * 100) / 100; }
  function fonts() { return F || (F = CX.metrics.load()); }
  function txt(str, font) { return CX.metrics.printable(String(str == null ? '' : str).replace(/\u00a0/g, ' '), fonts()[font]); }
  function wid(str, size, font, ls) { return fonts()[font].width(txt(str, font), size, ls || 0); }

  function wrap(str, size, font, maxW) {
    var words = String(str).split(/[ \t\r\n]+/).filter(Boolean), lines = [], cur = '';
    words.forEach(function (w) {
      var t = cur ? cur + ' ' + w : w;
      if (cur && wid(t, size, font) > maxW) { lines.push(cur); cur = w; } else cur = t;
    });
    if (cur) lines.push(cur);
    return lines;
  }

  // The largest size (down to min) at which str fits in maxLines lines of maxW, the lines balanced.
  function fit(str, font, maxW, maxSize, minSize, maxLines, lead) {
    function even(l, s) {
      return l.length > 1 && CX.text.balance(String(str).split(/\s+/).filter(Boolean), function (x) { return wid(x, s, font); }, maxW, l.length, lead) || l;
    }
    for (var s = maxSize; s > minSize; s -= 0.5) {
      var l = wrap(str, s, font, maxW);
      if (l.length <= maxLines && l.every(function (x) { return wid(x, s, font) <= maxW; })) return { size: s, lines: even(l, s) };
    }
    return { size: minSize, lines: even(wrap(str, minSize, font, maxW), minSize) };
  }

  // ---------- pages ----------
  function Page(L, kind, label) {
    this.num = L.pages.length + 1;
    this.side = this.num % 2 === 1 ? 'right' : 'left';
    this.W = L.W; this.H = L.H;
    var m = L.m;
    this.x0 = this.side === 'right' ? m.inside : m.outside;
    this.x1 = L.W - (this.side === 'right' ? m.outside : m.inside);
    this.y0 = m.top; this.y1 = L.H - m.bottom;
    var s = L.safe;
    this.safe = {
      x0: this.side === 'right' ? s.inside : s.outside,
      x1: L.W - (this.side === 'right' ? s.outside : s.inside),
      y0: s.top, y1: L.H - s.bottom
    };
    this.cb = this.y1 - L.foot;
    this.cx = (this.x0 + this.x1) / 2;
    this.w = this.x1 - this.x0;
    this.items = []; this.kind = kind; this.label = label || kind; this.meta = {};
    this.folio = true;
    L.pages.push(this);
  }
  Page.prototype.text = function (str, x, y, size, font, o) {
    o = o || {};
    var s = txt(String(str), font);
    if (!s) return 0;
    size = Math.max(KDP.MIN_FONT_PT, size);
    var w = F[font].width(s, size, o.ls || 0);
    if (o.align === 'center') x -= w / 2; else if (o.align === 'right') x -= w;
    var it = { t: 'text', x: r2(x), y: r2(y), str: s, font: font, size: r2(size) };
    if (o.ls) it.ls = r2(o.ls);
    if (o.ink != null && o.ink !== 1) it.ink = o.ink;
    if (o.align === 'center' || o.align === 'right') it.align = o.align; // kept for the editable (.pptx) copy
    this.items.push(it);
    return w;
  };
  Page.prototype.line = function (x1, y1, x2, y2, w, ink, dash) {
    var it = { t: 'line', x1: r2(x1), y1: r2(y1), x2: r2(x2), y2: r2(y2), w: Math.max(KDP.MIN_LINE_PT, w || 0.75) };
    if (ink != null && ink !== 1) it.ink = ink;
    if (dash) it.dash = dash;
    this.items.push(it);
  };
  Page.prototype.box = function (x, y, w, h, lw, ink, dash) {
    var it = { t: 'rect', x: r2(x), y: r2(y), w: r2(w), h: r2(h), mode: 'stroke', lw: Math.max(KDP.MIN_LINE_PT, lw || 0.75) };
    if (ink != null && ink !== 1) it.ink = ink;
    if (dash) it.dash = dash;
    this.items.push(it);
  };
  Page.prototype.fill = function (x, y, w, h, ink) {
    var it = { t: 'rect', x: r2(x), y: r2(y), w: r2(w), h: r2(h), mode: 'fill' };
    if (ink != null && ink !== 1) it.ink = ink;
    this.items.push(it);
  };
  Page.prototype.poly = function (pts, ink) {
    var it = { t: 'poly', pts: pts.map(r2), closed: true, mode: 'fill' };
    if (ink != null && ink !== 1) it.ink = ink;
    this.items.push(it);
  };
  Page.prototype.path = function (pts, lw, ink, closed) {
    var it = { t: 'poly', pts: pts.map(r2), closed: !!closed, mode: 'stroke', lw: Math.max(KDP.MIN_LINE_PT, lw || 1), round: true };
    if (ink != null && ink !== 1) it.ink = ink;
    this.items.push(it);
  };
  // A size below the book's text size, noted for the checklist.
  Page.prototype.small = function (size, min) { if (size < min - 0.01) this.meta.small = Math.min(this.meta.small || 99, size); };

  // ---------- small drawings ----------
  function starPts(cx, cy, r) {
    var pts = [];
    for (var i = 0; i < 10; i++) { var a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? r * 0.45 : r; pts.push(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr); }
    return pts;
  }
  function diamond(pg, cx, cy, r, ink) { pg.poly([cx, cy - r, cx + r, cy, cx, cy + r, cx - r, cy], ink); }

  // A strip of grid squares with their little numbers, and Q U O T E in them: the book's ornament.
  function ornament(pg, cx, y, half) {
    var s = Math.min(14, half / 3.6), word = 'QUOTE', w = word.length * s, x = cx - w / 2;
    word.split('').forEach(function (ch, i) {
      var b = x + i * s;
      pg.box(b, y - s / 2, s, s, 0.75, 0.7);
      if (i === 2) { pg.fill(b, y - s / 2, s, s, 0.85); return; }
      pg.text(ch, b + s / 2, y + s * 0.36, s * 0.58, 'sansBold', { align: 'center', ink: 0.85 });
    });
    if (half > w / 2 + s) {
      pg.line(cx - half, y, x - s * 0.7, y, 0.75, 0.55);
      pg.line(x + w + s * 0.7, y, cx + half, y, 0.75, 0.55);
    }
  }

  function stars(pg, xRight, y, n, size) {
    var all = X.LEVELS.length;
    for (var i = 0; i < all; i++) {
      var cx = xRight - size * 0.5 - (all - 1 - i) * size * 1.15, cy = y - size * 0.36;
      if (i < n) pg.poly(starPts(cx, cy, size * 0.52));
      else pg.path(starPts(cx, cy, size * 0.48), 0.75, 1, true);
    }
  }
  function starsW(size) { return size * (X.LEVELS.length * 1.15 - 0.15); }

  // ---------- the layout state ----------
  function sizes(pr, large) {
    var b = pr.base, fl = large ? b : 0;
    return {
      b: b, lead: b * 1.36, h1: b * 1.85, h2: b * 1.3, min: large ? b : 7, clueMin: pr.min,
      small: Math.max(8, b * 0.62, fl), folio: Math.max(8.5, b * 0.68, fl), large: !!large
    };
  }
  function printOf(project) { return PRINT[project.book.print] || PRINT.regular; }
  function printSizes(project) { return sizes(printOf(project), project.book.print === 'large'); }

  function Layout(project, pages, draft, refs) {
    var t = KDP.trim(project.book.trim);
    this.project = project;
    this.draft = draft;
    this.refs = refs || {};
    this.out = { sol: {}, pages: {}, hints: {}, hintsTwo: {} };
    this.W = t.w * PT; this.H = t.h * PT;
    var m = KDP.margins(pages);
    this.m = { inside: m.inside * PT, outside: m.outside * PT, top: m.top * PT, bottom: m.bottom * PT };
    this.safe = { inside: m.safe.inside * PT, outside: m.safe.outside * PT, top: m.safe.top * PT, bottom: m.safe.bottom * PT };
    this.S = printSizes(project);
    this.foot = this.S.folio + 12;
    this.pages = [];
    this.flow = null;
    this.pg = null; this.y = 0;
    this.minCell = MIN_CELL[project.book.print] || MIN_CELL.regular;
    // large print: each puzzle on two facing pages, the grid on the left and the clues on the right
    this.spread = this.S.large;
  }

  Layout.prototype.page = function (kind, label, head) {
    var pg = new Page(this, kind, label);
    this.pg = pg; this.y = pg.y0;
    this.flow = { kind: kind, label: label, head: head };
    if (head) {
      var S = this.S;
      pg.text(head.toUpperCase(), pg.cx, pg.y0 + S.small, S.small, 'sans', { align: 'center', ls: 1.6 });
      this.y = pg.y0 + S.small + S.b * 1.1;
    }
    return pg;
  };

  Layout.prototype.need = function (h) {
    if (this.y + h <= this.pg.cb + 0.01) return false;
    var f = this.flow;
    this.page(f.kind, f.label, f.head);
    return true;
  };

  // Section title block: small label, big title, optional subtitle, then a rule or the ornament.
  Layout.prototype.heading = function (eyebrow, title, sub, align) {
    var S = this.S, pg = this.pg, y = this.y + S.b * 0.4, left = align === 'left';
    var x = left ? pg.x0 : pg.cx, o = { align: left ? null : 'center' };
    if (eyebrow) { y += S.small; pg.text(eyebrow.toUpperCase(), x, y, S.small * 1.05, 'sans', Object.assign({ ls: 2.2 }, o)); y += S.b * 0.9; }
    var t = fit(title, 'serifBold', pg.w * (left ? 1 : 0.92), S.h1, S.b * 1.2, 2);
    t.lines.forEach(function (l) { y += t.size * 1.05; pg.text(l, x, y, t.size, 'serifBold', o); y += t.size * 0.12; });
    if (sub) wrap(sub, S.b, 'serif', pg.w * (left ? 1 : 0.88)).forEach(function (l) { y += S.b * 1.32; pg.text(l, x, y, S.b, 'serif', o); });
    if (left) { y += S.b * 0.7; pg.line(pg.x0, y, pg.x1, y, 0.9); this.y = y + S.b * 0.9; return; }
    y += S.b * 1.2;
    ornament(pg, pg.cx, y, Math.min(80, pg.w * 0.26));
    this.y = y + S.b * 1.7;
  };

  Layout.prototype.para = function (text, font, size, lead, indent, ink) {
    var self = this;
    indent = indent || 0;
    wrap(text, size, font, this.pg.w - indent).forEach(function (l) {
      self.need(lead);
      self.y += lead;
      self.pg.text(l, self.pg.x0 + indent, self.y - lead * 0.26, size, font, { ink: ink });
    });
  };

  Layout.prototype.bullets = function (items) {
    var S = this.S, self = this;
    items.forEach(function (t) {
      var ind = S.b * 1.2, lines = wrap(t, S.b, 'serif', self.pg.w - ind);
      self.need(lines.length * S.lead + S.b * 0.35);
      self.y += S.b * 0.35;
      diamond(self.pg, self.pg.x0 + S.b * 0.4, self.y + S.lead * 0.74 - S.b * 0.32, S.b * 0.24);
      lines.forEach(function (l) { self.y += S.lead; self.pg.text(l, self.pg.x0 + ind, self.y - S.lead * 0.26, S.b, 'serif'); });
    });
  };
  Layout.prototype.firstBullet = function (items) { var S = this.S; return wrap(items[0], S.b, 'serif', this.pg.w - S.b * 1.2).length * S.lead + S.b * 0.35; };

  // A small heading; it moves to the next page with the lines under it (room: their height).
  Layout.prototype.label = function (str, room) {
    var S = this.S;
    this.need(S.b * 2.6 + (room || S.lead * 2));
    this.y += S.b * 1.5;
    str = str.toUpperCase();
    var ls = Math.max(0, Math.min(2, (this.pg.w - wid(str, S.small * 1.05, 'sansBold')) / str.length));
    this.pg.text(str, this.pg.x0, this.y, S.small * 1.05, 'sansBold', { ls: ls });
    this.y += S.b * 0.5;
  };

  // A dashed box with a note, for what is still missing (the preview only).
  function placeholder(pg, S, x, y, w, h, title, note) {
    pg.box(x, y, w, h, 0.9, 0.35, [5, 4]);
    var ns = S.small * 1.1, lines = wrap(note, ns, 'sans', w * 0.8), ts = Math.min(S.b * 1.1, Math.max(7, w / 9));
    var bh = ts * 1.3 + lines.length * ns * 1.4, ty = y + Math.max(ts, (h - bh) / 2 + ts);
    pg.text(title, x + w / 2, ty, ts, 'sansBold', { align: 'center', ink: 0.55 });
    lines.forEach(function (l, i) {
      var ly = ty + ts * 0.5 + (i + 1) * ns * 1.4;
      if (ly < y + h - ns * 0.3) pg.text(l, x + w / 2, ly, ns, 'sans', { align: 'center', ink: 0.55 });
    });
  }

  // ---------- the puzzle: measuring ----------
  /*
   * The geometry of the clue list at text size s in a column colW wide: label, clue lines, a row
   * of blanks, the numbers under them. Returns the measures and a function for the height of one clue.
   */
  // the widest square number under the blanks: 2 digits up to 99 letters, 3 above
  function digits(items) { var t = 0; items.forEach(function (it) { t += it.len; }); return t >= 100 ? 3 : 2; }
  function clueGeom(S, s, colW, nd) {
    var g = { s: s, colW: colW, lead: s * 1.22, labelW: s * 1.75, labelSize: s * 1.12 };
    g.textW = colW - g.labelW;
    // the numbers under the blanks are read again and again: well over the KDP minimum
    g.num = Math.max(S.large ? 10 : 8.5, s * 0.7);
    g.numW = wid(nd === 2 ? '00' : '000', g.num, 'sans');
    g.blankH = s * 1.5;              // room above each blank line to write a letter
    g.numH = g.num * 1.2;
    g.gap = s * 0.7;
    // the widest blank that still lets the longest answer sit on one row
    g.blank = function (len) { return Math.max(g.numW + 3, Math.min(s * 1.45, g.textW / Math.max(1, len))); };
    g.perRow = function (len) { return Math.max(1, Math.floor(g.textW / g.blank(len))); };
    g.rows = function (len) { return Math.ceil(len / g.perRow(len)); };
    g.lines = function (clue) { return Math.min(4, Math.max(1, wrap(clue, s, 'serif', g.textW).length)); };
    g.height = function (len, clue) { return g.lines(clue) * g.lead + s * 0.15 + g.rows(len) * (g.blankH + g.numH) + g.gap; };
    return g;
  }
  // The clues in one or two columns, the first column a clue longer when they do not split evenly.
  function clueColumns(w, S) { return w >= S.b * 26 ? 2 : 1; }
  function columnsHeight(g, items, cols) {
    var hs = items.map(function (it) { return g.height(it.len, it.clue); });
    if (cols === 1) return { h: hs.reduce(function (a, b) { return a + b; }, 0), split: hs.length, hs: hs };
    var split = Math.ceil(hs.length / 2), a = 0, b = 0;
    hs.forEach(function (h, i) { if (i < split) a += h; else b += h; });
    return { h: Math.max(a, b), split: split, hs: hs };
  }

  function keyHeight(S) { return S.b * 2.25 + S.small * 2.2; }
  function headH(S) { return S.h2 * 1.25 + S.b * 0.6; }
  function refsH(S) { return S.small * 1.8; }

  /*
   * How puzzle d fits a space of w x h: the biggest clue text (from the book's size down to its
   * minimum), then the biggest squares (fewest columns) that leave room for the clues.
   * cells: the number of squares; items: [{ len, clue }].
   * Returns { s, g, cols, colsH, C, cell, rows, gridH, over }.
   */
  function puzzleFit(L, cells, items, w, h, minS) {
    var S = L.S, cols = clueColumns(w, S), gap = S.b * 0.9, low = minS || S.clueMin;
    var Cmin = Math.max(8, Math.ceil(w / BEST)), Cmax = Math.max(Cmin, Math.floor(w / L.minCell));
    for (var s = S.b; s >= low - 0.01; s -= 0.5) {
      var colW = cols === 2 ? (w - S.b * 1.6) / 2 : w, g = clueGeom(S, s, colW, digits(items)), ch = columnsHeight(g, items, cols);
      var room = h - ch.h - gap;
      for (var C = Cmin; C <= Cmax; C++) {
        var cell = Math.min(BEST, w / C), rows = Math.ceil(cells / C);
        if (rows * cell <= room + 0.01) return { s: s, g: g, cols: cols, colsH: ch, C: C, cell: cell, rows: rows, gridH: rows * cell, gap: gap, over: false };
      }
    }
    // it does not fit: the smallest text and squares, noted
    var gg = clueGeom(S, S.clueMin, cols === 2 ? (w - S.b * 1.6) / 2 : w, digits(items)), cc = columnsHeight(gg, items, cols), Cm = Cmax, cl = w / Cm;
    return { s: S.clueMin, g: gg, cols: cols, colsH: cc, C: Cm, cell: cl, rows: Math.ceil(cells / Cm), gridH: Math.ceil(cells / Cm) * cl, gap: gap, over: true };
  }

  // The space a puzzle has on its page: { w, h } (under the head and the key, above the page reference).
  function puzzleSpace(L) {
    var S = L.S, w = L.W - L.m.inside - L.m.outside;
    return { w: w, h: L.H - L.m.top - L.m.bottom - L.foot - headH(S) - keyHeight(S) - refsH(S) };
  }

  // ---------- large print: a puzzle on two facing pages ----------
  var BIG = 46;   // the biggest square on a grid page of its own (0.64 in)
  function gridSpace(L) {
    var S = L.S, w = L.W - L.m.inside - L.m.outside;
    return { w: w, h: L.H - L.m.top - L.m.bottom - L.foot - headH(S) - keyHeight(S) - refsH(S) - S.b };
  }
  function clueSpace(L) {
    var S = L.S, w = L.W - L.m.inside - L.m.outside;
    return { w: w, h: L.H - L.m.top - L.m.bottom - L.foot - headH(S) - S.b * 1.6 - refsH(S) };
  }
  /*
   * The grid page: the biggest squares that fit. The clue page: the biggest text (from the book's
   * size down) that fits. Returns the same shape as puzzleFit.
   */
  function spreadFit(L, cells, items, minS) {
    var S = L.S, gs = gridSpace(L), cs = clueSpace(L), out = { over: false };
    var Cmin = Math.max(8, Math.ceil(gs.w / BIG)), Cmax = Math.max(Cmin, Math.floor(gs.w / L.minCell));
    for (var C = Cmin; C <= Cmax && !out.C; C++) {
      var cell = Math.min(BIG, gs.w / C), rows = Math.ceil(cells / C);
      if (rows * cell <= gs.h + 0.01) { out.C = C; out.cell = cell; out.rows = rows; out.gridH = rows * cell; }
    }
    if (!out.C) { out.C = Cmax; out.cell = gs.w / Cmax; out.rows = Math.ceil(cells / Cmax); out.gridH = out.rows * out.cell; out.over = true; }
    var cols = clueColumns(cs.w, S), low = minS || S.clueMin;
    for (var sz = S.b; sz >= low - 0.01 && !out.g; sz -= 0.5) {
      var g = clueGeom(S, sz, cols === 2 ? (cs.w - S.b * 1.6) / 2 : cs.w, digits(items)), ch = columnsHeight(g, items, cols);
      if (ch.h <= cs.h + 0.01) { out.s = sz; out.g = g; out.cols = cols; out.colsH = ch; }
    }
    if (!out.g) {
      var g2 = clueGeom(S, S.clueMin, cols === 2 ? (cs.w - S.b * 1.6) / 2 : cs.w, digits(items));
      out.s = S.clueMin; out.g = g2; out.cols = cols; out.colsH = columnsHeight(g2, items, cols); out.over = true;
    }
    return out;
  }

  /*
   * The room a puzzle has, for the quotes: { letters, clues, per: { clues: letters }, clueChars }.
   * Measured with clues of CLUE_LINES lines at the smallest clue text, and a quote with a black
   * square after every 4.6 letters. per[n]: the most letters a quote may have with n clues.
   */
  var roomCache = {};
  function room(project) {
    var key = project.book.trim + '|' + project.book.print;
    if (roomCache[key]) return roomCache[key];
    fonts();
    var L = new Layout(project, 150, false, {}), S = L.S, sp = puzzleSpace(L);
    var gTop = clueGeom(S, S.b, clueColumns(sp.w, S) === 2 ? (sp.w - S.b * 1.6) / 2 : sp.w);
    // the longest clue that keeps CLUE_LINES lines at the book's size
    var avgChar = wid('the river where birds sing, a small stone', S.b, 'serif') / 41;
    var clueChars = Math.max(24, Math.min(60, Math.floor(gTop.textW * CLUE_LINES / avgChar * 0.92)));
    var dummy = new Array(clueChars + 1).join('x').replace(/(x{6})/g, '$1 ').trim();
    var per = {}, most = 0, clues = 0;
    for (var n = X.MIN_KEY; n <= 26; n++) {
      var lo = 0, hi = 180;
      while (lo < hi) {
        var mid = Math.ceil((lo + hi) / 2), cells = Math.ceil(mid * 1.3) + 1;
        var items = []; for (var i = 0; i < n; i++) items.push({ len: Math.min(X.MAX_WORD, Math.ceil(mid / n) + 1), clue: dummy });
        // large print: the clues must keep the book's size
        var fz = L.spread ? spreadFit(L, cells, items, S.b) : puzzleFit(L, cells, items, sp.w, sp.h, S.large ? S.b : 0);
        if (!fz.over) lo = mid; else hi = mid - 1;
      }
      if (lo < n * X.AVG[0]) break;
      per[n] = lo; clues = n; most = Math.max(most, lo);
    }
    roomCache[key] = { letters: most, clues: clues, per: per, clueChars: clueChars };
    return roomCache[key];
  }

  // ---------- the puzzle: drawing ----------
  /*
   * The grid of the quote at (x, y): C squares a row, each cell squares wide. o: { owners (square
   * number -> clue label), solved (the letters in), shown ({ square: 1 }: these letters in), hot
   * ({ square: 1 }: the letters just written, shaded) }.
   */
  function drawGrid(pg, x, y, text, C, cell, o) {
    o = o || {};
    // the square numbers: at least 8 pt (well over the KDP minimum), never more than a third of the square
    var cs = X.cells(text), ns = Math.min(cell * 0.34, Math.max(8, cell * NUMK)), ls = cell * 0.5, lw = Math.max(0.75, Math.min(1, cell * 0.03));
    var rows = Math.ceil(cs.length / C);
    // a 3-digit number and the clue letter side by side must keep a gap between them
    var most = cs.filter(function (c) { return c.t === 'L'; }).length, unit = wid(String(most), 1, 'sans') + wid('W', 1, 'sansBold') + 0.35;
    ns = Math.max(KDP.MIN_FONT_PT, Math.min(ns, cell * 0.87 / unit));
    cs.forEach(function (c, i) {
      var cx = x + (i % C) * cell, cy = y + Math.floor(i / C) * cell;
      if (c.t === 'B') {
        pg.fill(cx, cy, cell, cell);
        if (c.p) pg.text(c.p, cx + cell / 2, cy + cell * 0.66, cell * 0.55, 'sansBold', { align: 'center', ink: 0 });
        return;
      }
      if (o.hot && o.hot[c.no]) pg.fill(cx, cy, cell, cell, 0.12);
      pg.box(cx, cy, cell, cell, lw);
      pg.text(String(c.no), cx + cell * 0.07, cy + ns * 0.98, ns, 'sans');
      if (o.owners && o.owners[c.no]) pg.text(o.owners[c.no], cx + cell * 0.94, cy + ns * 0.98, ns, 'sansBold', { align: 'right' });
      if (o.solved || (o.shown && o.shown[c.no])) pg.text(c.ch, cx + cell / 2, cy + cell * 0.86, ls, o.hot && o.hot[c.no] ? 'sansBold' : 'sans', { align: 'center' });
    });
    // the rest of the last row is black, so the grid ends square
    for (var k = cs.length; k < rows * C; k++) pg.fill(x + (k % C) * cell, y + Math.floor(k / C) * cell, cell, cell);
    pg.box(x, y, C * cell, rows * cell, Math.max(1.1, lw * 1.6));
    return { w: C * cell, h: rows * cell, num: ns };
  }

  // What the key spells, in words for the solver.
  function keyWhat(d) {
    var bible = /\d/.test(d.by);
    switch (d.keyKind) {
      case 'name': return bible ? 'the book of the Bible' : 'the author';
      case 'name+work': return bible ? 'the book and chapter' : 'the author and the work';
      case 'first+last': return 'the author';
      case 'last+work': return 'the author\u2019s last name and the work';
      case 'last': return 'the author\u2019s last name';
      case 'work': return 'the work the quote comes from';
      default: return 'the author';
    }
  }

  /*
   * The key: a blank for every answer, its clue letter under it, the words of the key apart.
   * o.fill: write the letters in. Returns the height used.
   */
  function drawKey(L, pg, x, y, w, d, o) {
    var S = L.S, ks = S.b, words = X.clean(d.keyText).toUpperCase().split(/[^A-Z]+/).filter(Boolean);
    var lab = 'Key:', labW = wid(lab, ks, 'sansBold') + ks * 0.6, n = d.key.length, gaps = Math.max(0, words.length - 1);
    var kw = Math.max(ks * 0.95, Math.min(ks * 1.6, (w - labW) / (n + gaps * 0.6))), gapW = kw * 0.6;
    var ts = Math.max(KDP.MIN_FONT_PT, Math.min(S.small, kw * 0.48)), base = y + ks * 1.35, i = 0, cx = x + labW;
    pg.text(lab, x, base, ks, 'sansBold');
    pg.small(ks, S.min);
    words.forEach(function (wd, wi) {
      if (wi) cx += gapW;
      for (var j = 0; j < wd.length; j++, i++) {
        if (cx + kw > x + w + 0.5) break;
        pg.line(cx + kw * 0.12, base, cx + kw * 0.88, base, 0.9);
        pg.text(X.label(i), cx + kw / 2, base + ts * 1.15, ts, 'sans', { align: 'center' });
        if (o && (o.fill || (o.shown && o.shown[i]))) pg.text(d.key.charAt(i), cx + kw / 2, base - ks * 0.2, ks * 1.05, 'sansBold', { align: 'center' });
        cx += kw;
      }
    });
    var note = 'The first letters of the answers spell ' + keyWhat(d) + '.', ns = S.small;
    if (wid(note, ns, 'serif') > w) note = 'First letters: ' + keyWhat(d) + '.';
    while (ns > KDP.MIN_FONT_PT && wid(note, ns, 'serif') > w) ns -= 0.5;
    pg.text(note, x, base + ts * 1.15 + S.small * 1.35, ns, 'serif', { ink: 0.8 });
    return keyHeight(S);
  }

  /*
   * The clues in their columns at (x, y). fz: the fit (puzzleFit); o.solved: the answers written
   * in; o.shown: { 'i': [letter positions] } written in (the example).
   */
  /*
   * Printed quotation marks and apostrophes: curly, as a book sets them. Inside a quote that the
   * page puts in double marks, the quote's own double marks become single ones.
   */
  function curly(t) {
    return X.clean(t).replace(/(^|[\s(\[\u2013\u2014-])'(?=(?:tis|twas|em|cause)\b)/gi, '$1\u2019')
      .replace(/(^|[\s(\[\u2013\u2014-])"/g, '$1\u201c').replace(/"/g, '\u201d')
      .replace(/(^|[\s(\[\u2013\u2014\u201c-])'/g, '$1\u2018').replace(/'/g, '\u2019');
  }
  function nested(t) { return t.replace(/\u201c/g, '\u2018').replace(/\u201d/g, '\u2019'); }

  function drawClues(L, pg, x, y, d, clues, fz, o) {
    o = o || {};
    var g = fz.g, s = g.s, S = L.S, colGap = S.b * 1.6, items = d.words;
    pg.small(s, S.large ? S.b : 0);
    var cy = [y, y];
    items.forEach(function (w, i) {
      var col = fz.cols === 2 && i >= fz.colsH.split ? 1 : 0, cx = x + col * (g.colW + colGap), yy = cy[col];
      var clue = curly(clues[i] || ''), lines = wrap(clue, s, 'serif', g.textW).slice(0, 4);
      pg.text(X.label(i), cx, yy + g.labelSize * 0.95, g.labelSize, 'sansBold');
      if (!clue) {
        pg.text('(clue still to write)', cx + g.labelW, yy + s * 0.95, s, 'serif', { ink: 0.45 });
        lines = ['x'];
      } else lines.forEach(function (l, k) { pg.text(l, cx + g.labelW, yy + s * 0.95 + k * g.lead, s, 'serif'); });
      var by = yy + lines.length * g.lead + s * 0.15, bw = g.blank(w.length), per = g.perRow(w.length);
      for (var j = 0; j < w.length; j++) {
        var r = Math.floor(j / per), bx = cx + g.labelW + (j % per) * bw, base = by + r * (g.blankH + g.numH) + g.blankH;
        pg.line(bx + 1.2, base, bx + bw - 1.2, base, 0.8);
        pg.text(String(d.map[i][j]), bx + bw / 2, base + g.num * 1.0, g.num, 'sans', { align: 'center' });
        var show = o.solved || (o.shown && o.shown[i] && o.shown[i].indexOf(j) >= 0);
        if (show) pg.text(w.charAt(j), bx + bw / 2, base - s * 0.22, s * 1.05, 'sansBold', { align: 'center' });
      }
      cy[col] += g.height(w.length, clue || 'x');
    });
    return Math.max(cy[0], cy[1]) - y;
  }

  function cluesOf(project, d) { return d.words.map(function (w) { return P.clueOf(project, w); }); }

  // ---------- the puzzle pages ----------
  function puzzleHead(L, pg, x, x0, x1, top) {
    var S = L.S, d = x.data, lvl = X.level(d ? d.level : P.levelOf(L.project, x)), h2 = S.h2;
    var ty = top + h2, lsz = Math.max(8, S.small, S.b * 0.8) * 1.05, title = 'Puzzle ' + x.no;
    var tw = wid(title, h2, 'serifBold'), room = (x1 - x0 - tw) / 2 - h2 * 0.4, lw = wid(lvl.label.toUpperCase(), S.small, 'sans', 1.4);
    pg.text(title, (x0 + x1) / 2, ty, h2, 'serifBold', { align: 'center' });
    if (lw <= room) pg.text(lvl.label.toUpperCase(), x0, ty - (h2 - S.small) * 0.15, S.small, 'sans', { ls: 1.4 });
    if (L.project.plan.stars && starsW(lsz) <= room) stars(pg, x1, ty - (h2 - lsz) * 0.15, lvl.stars, lsz);
  }
  function refsText(L, x) {
    var sol = L.refs.sol && L.refs.sol[x.id], h1 = L.refs.hints && L.refs.hints[x.id], h2 = L.refs.hintsTwo && L.refs.hintsTwo[x.id];
    return (h1 ? 'Hint 1: page ' + h1 + ' · ' : '') + (h2 ? 'Hint 2: page ' + h2 + ' · ' : '') + (sol ? 'Solution: page ' + sol : 'Solutions at the back');
  }
  // Where a puzzle or a solution sits on its page, for the pictures of single puzzles (PNG).
  function clip(pg, kind, x, box) { (pg.meta.clips = pg.meta.clips || []).push({ kind: kind, id: x.id, no: x.no, x: r2(box.x), y: r2(box.y), w: r2(box.w), h: r2(box.h) }); }

  function puzzlePage(L, x) {
    var S = L.S, d = x.data, pg = L.page('puzzle', 'Puzzle ' + x.no), sp = puzzleSpace(L);
    pg.meta.puzzle = x.id; pg.meta.puzzles = [x.id];
    L.out.pages[x.id] = pg.num;
    puzzleHead(L, pg, x, pg.x0, pg.x1, pg.y0);
    var top = pg.y0 + headH(S);
    if (!d) {
      if (L.draft) {
        var st = x.st || {}, note = st.state === 'misfit' ? st.why : st.state === 'empty' ? 'Add a quote for this puzzle in step 2.' : 'Click “Make the puzzles” in step 3: the app makes the answers and proves them.';
        placeholder(pg, S, pg.x0, top, pg.w, Math.min(pg.cb - top - refsH(S), pg.w * 0.9), st.state === 'misfit' ? 'This quote does not fit' : 'Puzzle ' + x.no, note);
      }
      return;
    }
    var clues = cluesOf(L.project, d), cells = X.cells(d.text).length;
    var fz = puzzleFit(L, cells, d.words.map(function (w, i) { return { len: w.length, clue: clues[i] || 'x' }; }), sp.w, sp.h);
    if (fz.over) pg.meta.over = true;
    pg.small(fz.s, S.large ? S.b : 0);
    pg.meta.clue = fz.s; pg.meta.cell = fz.cell;
    var y = top + drawKey(L, pg, pg.x0, top, pg.w, d);
    var gw = fz.C * fz.cell, gx = pg.x0 + (pg.w - gw) / 2;
    // the space left over goes between the parts, not all at the bottom
    var spare = Math.max(0, sp.h - fz.gridH - fz.gap - fz.colsH.h), pad = Math.min(spare * 0.35, S.b * 1.5);
    y += pad;
    drawGrid(pg, gx, y, d.text, fz.C, fz.cell, { owners: X.owners(d) });
    y += fz.gridH + fz.gap + Math.min(spare * 0.25, S.b);
    drawClues(L, pg, pg.x0, y, d, clues, fz);
    pg.text(refsText(L, x), pg.x1, pg.cb - S.small * 0.2, S.small, 'sans', { align: 'right', ink: 0.8 });
    clip(pg, 'puzzle', x, { x: pg.x0, y: pg.y0, w: pg.w, h: pg.cb - refsH(S) - pg.y0 });
  }

  // Large print: the key and the grid on a left page, the clues on the right page beside it.
  function spreadPages(L, x) {
    var S = L.S, d = x.data, pg = L.page('puzzle', 'Puzzle ' + x.no);
    pg.meta.puzzle = x.id; pg.meta.puzzles = [x.id];
    L.out.pages[x.id] = pg.num;
    puzzleHead(L, pg, x, pg.x0, pg.x1, pg.y0);
    var top = pg.y0 + headH(S);
    if (!d) {
      if (L.draft) {
        var st = x.st || {}, note = st.state === 'misfit' ? st.why : st.state === 'empty' ? 'Add a quote for this puzzle in step 2.' : 'Click “Make the puzzles” in step 3: the app makes the answers and proves them.';
        placeholder(pg, S, pg.x0, top, pg.w, Math.min(pg.cb - top - refsH(S), pg.w * 0.9), st.state === 'misfit' ? 'This quote does not fit' : 'Puzzle ' + x.no, note);
      }
      var blank = L.page('clues', 'Puzzle ' + x.no + ', clues');
      puzzleHead(L, blank, x, blank.x0, blank.x1, blank.y0);
      return;
    }
    var clues = cluesOf(L.project, d), cells = X.cells(d.text).length, gs = gridSpace(L);
    var fz = spreadFit(L, cells, d.words.map(function (w, i) { return { len: w.length, clue: clues[i] || 'x' }; }));
    if (fz.over) pg.meta.over = true;
    pg.meta.cell = fz.cell;
    var y = top + drawKey(L, pg, pg.x0, top, pg.w, d), gw = fz.C * fz.cell;
    y += S.b * 0.5 + Math.max(0, gs.h - fz.gridH) * 0.3;
    drawGrid(pg, pg.x0 + (pg.w - gw) / 2, y, d.text, fz.C, fz.cell, { owners: X.owners(d) });
    pg.text('The clues are on the facing page.', pg.x1, pg.cb - S.small * 0.2, S.small, 'sans', { align: 'right', ink: 0.8 });
    clip(pg, 'puzzle', x, { x: pg.x0, y: pg.y0, w: pg.w, h: pg.cb - refsH(S) - pg.y0 });
    var cp = L.page('clues', 'Puzzle ' + x.no + ', clues');
    cp.meta.puzzle = x.id; cp.meta.puzzles = [x.id];
    if (fz.over) cp.meta.over = true;
    cp.small(fz.s, S.b);
    cp.meta.clue = fz.s;
    puzzleHead(L, cp, x, cp.x0, cp.x1, cp.y0);
    var cy = cp.y0 + headH(S);
    cp.text('CLUES', cp.x0, cy + S.small, S.small, 'sansBold', { ls: 2 });
    cy += S.b * 1.6;
    drawClues(L, cp, cp.x0, cy, d, clues, fz);
    cp.text(refsText(L, x), cp.x1, cp.cb - S.small * 0.2, S.small, 'sans', { align: 'right', ink: 0.8 });
    clip(cp, 'clue', x, { x: cp.x0, y: cp.y0, w: cp.w, h: cp.cb - refsH(S) - cp.y0 });
  }

  // A page of lines for notes, so the next puzzle starts on a left-hand page.
  function notesPage(L) {
    var S = L.S, pg = L.page('notes', 'Notes', 'Notes'), gap = S.b * 2.2;
    for (var y = L.y + gap; y < pg.cb - S.b * 0.5; y += gap) pg.line(pg.x0, y, pg.x1, y, 0.75, 0.35);
  }

  function puzzlePages(L, list) {
    var p = L.project, mixed = P.levels(p).length > 1, prev = '';
    list.forEach(function (x) {
      var lvl = x.data ? x.data.level : P.levelOf(p, x);
      if (mixed && lvl !== prev) levelPage(L, lvl, list);
      prev = lvl;
      if (L.spread) {
        // the grid on a left-hand (even) page, so the clues face it
        if ((L.pages.length + 1) % 2 === 1) notesPage(L);
        spreadPages(L, x);
      } else puzzlePage(L, x);
    });
  }

  // The opening page of a part of the book: a title halfway up, a line under it and the ornament.
  function partPage(L, kind, title, sub, text, starCount) {
    var S = L.S, pg = L.page(kind, title), y = pg.y0 + pg.H * 0.26;
    if (starCount) { var ss = S.h1 * 1.05; stars(pg, pg.cx + starsW(ss) / 2, y, starCount, ss); y += S.b * 2; }
    var t = fit(title, 'serifBold', pg.w * 0.9, S.h1 * 1.5, S.b * 1.2, 2);
    t.lines.forEach(function (l) { y += t.size * 1.1; pg.text(l, pg.cx, y, t.size, 'serifBold', { align: 'center' }); });
    y += t.size * 0.25 + S.small * 0.75 + S.b * 0.6;
    pg.text(sub.toUpperCase(), pg.cx, y, S.small * 1.1, 'sans', { align: 'center', ls: 2.2 });
    y += S.b * 0.8;
    wrap(text, S.b, 'serif', pg.w * 0.82).forEach(function (l) { y += S.lead; pg.text(l, pg.cx, y, S.b, 'serif', { align: 'center' }); });
    if (y + S.b * 3.4 < pg.cb) ornament(pg, pg.cx, y + S.b * 2.6, Math.min(90, pg.w * 0.3));
    return pg;
  }
  function span(list) { return list.length > 1 ? 'Puzzles ' + list[0].no + ' to ' + list[list.length - 1].no : 'Puzzle ' + list[0].no; }
  function levelPage(L, id, list) {
    var lv = X.level(id), mine = list.filter(function (x) { return (x.data ? x.data.level : P.levelOf(L.project, x)) === id; });
    L.out.levels.push({ title: lv.section, page: L.pages.length + 1 });
    partPage(L, 'level', lv.section, span(mine), lv.help, lv.stars);
  }

  // ---------- front matter ----------
  /*
   * The worked example on the How to Play page: a short quote, made by the app and kept here with
   * its clues, so the page is the same in every book.
   */
  var EXAMPLE = {
    text: 'Heaven is under our feet as well as over our heads.', by: 'Henry David Thoreau', work: 'Walden',
    key: 'THOREAU', keyText: 'Thoreau', keyKind: 'last', level: 'easy',
    words: ['TOWER', 'HEARS', 'OVERHEAD', 'REFUSAL', 'EVEN', 'AUDIO', 'UNLESS'],
    clues: ['A tall, narrow building', 'Catches a sound', 'Up above', 'A firm no', 'Flat and smooth; level', 'The sound part of a TV show', 'Except if'],
    map: null
  };
  function example() {
    if (!EXAMPLE.map) EXAMPLE.map = X.deal(EXAMPLE.text, EXAMPLE.words, 'example');
    return EXAMPLE;
  }

  function titlePage(L) {
    var p = L.project, S = L.S;
    var pg = L.page('title', 'Title page');
    pg.folio = false;
    var title = P.bookTitle(p, L.draft), sub = P.bookSubtitle(p, L.draft);
    var y = pg.y0 + pg.H * 0.08;
    var t = fit(title, 'serifBold', pg.w * 0.9, Math.min(34, pg.w / 8.5), S.b * 1.3, 4, 'Acrostic');
    t.lines.forEach(function (l) { y += t.size * 1.1; pg.text(l, pg.cx, y, t.size, 'serifBold', { align: 'center' }); });
    if (sub) {
      y += S.b * 0.7;
      var ss = Math.max(S.b * 0.88, 11, S.min);
      fit(sub, 'serif', pg.w * 0.84, ss, ss, 6).lines.forEach(function (l) { y += ss * 1.38; pg.text(l, pg.cx, y, ss, 'serif', { align: 'center' }); });
    }
    // a strip of the example grid, half solved
    var ex = example(), C = 9, c = Math.min(pg.w * 0.085, 34), ay = Math.max(y + S.b * 3, pg.y0 + pg.H * 0.42), shown = {};
    X.cells(ex.text).forEach(function (q) { if (q.t === 'L' && q.no % 3 !== 1) shown[q.no] = 1; });
    var gh = Math.ceil(X.cells(ex.text).length / C) * c;
    if (ay + gh < pg.cb - S.b * 4) drawGrid(pg, pg.cx - C * c / 2, ay, ex.text, C, c, { owners: X.owners(ex), shown: shown });
    else ornament(pg, pg.cx, y + S.b * 3, 70);
    var author = (p.book.author || '').trim();
    if (author || L.draft) pg.text(author || 'Your pen name', pg.cx, pg.cb - S.b, S.b * 1.05, 'serif', { align: 'center', ink: author ? 1 : 0.45 });
  }

  function copyrightPage(L) {
    var p = L.project, S = L.S;
    var pg = L.page('copyright', 'Copyright');
    pg.folio = false;
    var size = Math.max(8.5, S.b * 0.66, S.min), lead = size * 1.5;
    var year = new Date().getFullYear(), author = (p.book.author || '').trim();
    var paras = [
      'Copyright © ' + year + (author ? ' ' + author : '') + '. All rights reserved.',
      'No part of this book may be copied or shared in any form without written permission from the author, except for short quotations in reviews.',
      'The quotations in the puzzles are taken from works in the public domain, and each is credited to its author (and translator) in the solutions.',
      'First edition'
    ];
    var lines = [];
    paras.forEach(function (t, i) { if (i) lines.push(''); Array.prototype.push.apply(lines, wrap(t, size, 'serif', pg.w * 0.85)); });
    var y = pg.cb - lines.length * lead;
    lines.forEach(function (l) { y += lead; if (l) pg.text(l, pg.cx, y - lead * 0.26, size, 'serif', { align: 'center' }); });
  }

  function ownerPage(L) {
    var S = L.S, pg = L.page('owner', 'This book belongs to'), w = Math.min(pg.w * 0.8, 340), x = pg.cx - w / 2, y = pg.y0 + pg.H * 0.24;
    pg.folio = false;
    var t = fit('This book belongs to', 'serifBold', pg.w * 0.9, S.h1 * 1.15, S.b, 2);
    t.lines.forEach(function (l) { y += t.size * 1.1; pg.text(l, pg.cx, y, t.size, 'serifBold', { align: 'center' }); });
    y += S.b * 4; pg.line(x, y, x + w, y, 1);
    [['Started on', 4], ['Finished on', 2.8]].forEach(function (r) {
      y += S.b * r[1];
      var lw = pg.text(r[0], x, y - S.b * 0.2, S.b, 'serif');
      pg.line(x + lw + S.b * 0.7, y, x + w, y, 0.9);
    });
    if (y + S.b * 5 < pg.cb) ornament(pg, pg.cx, y + S.b * 4, Math.min(90, pg.w * 0.3));
  }

  function contentsPage(L) {
    var S = L.S, f = S.b * 1.05, row = f * 1.75;
    L.page('contents', 'Contents');
    L.heading('', 'Contents');
    (L.refs.contents || []).forEach(function (s) {
      L.need(row);
      var pg = L.pg, x = pg.x0, y = L.y + f, no = String(s.page);
      var a = x + pg.text(s.title, x, y, f, 'serifBold') + f * 0.5, b = pg.x1 - pg.text(no, pg.x1, y, f, 'sans', { align: 'right' }) - f * 0.5;
      if (b - a > f) pg.line(a, y - f * 0.1, b, y - f * 0.1, 0.75, 0.5, [0.75, 3.5]);
      L.y += row;
    });
  }

  function howPage(L) {
    var p = L.project, S = L.S, refs = L.refs, has = P.levels(p), ex = example();
    L.page('how', 'How to Play', 'How to play');
    L.pg.items.length = 0; L.y = L.pg.y0;
    L.heading('', 'Welcome to Acrostics');
    var welcome = p.text.welcome.length ? p.text.welcome : P.WELCOME;
    welcome.forEach(function (t, i) { if (i) L.y += S.b * 0.5; L.para(P.countText(p, t, L.draft), 'serif', S.b, S.lead); });
    var rules = [
      'Solve the clues A, B, C... Write each answer on its blanks, one letter on each.',
      'Under every blank is a number. Copy each letter into the square of the grid with that number.',
      'The grid fills in with a famous quote, read from left to right, line after line. A black square ends a word; words may run on to the next line.',
      'Work both ways. A half-filled word in the grid often gives itself away: write it in, and copy its letters back to the clues. The small letter in each square tells you which clue it belongs to.',
      'Only letters go in the grid. Apostrophes are left out (heaven\u2019s fills HEAVENS), and a hyphen or a dash ends a word, like a space.',
      'The first letters of the answers, from A down, spell the Key: most often the author, sometimes the title of the work, or both. The note under the key on each puzzle says which.'
    ];
    L.label('How to play', L.firstBullet(rules));
    L.bullets(rules);

    // the example: the grid half filled, three clues solved
    var exText = 'Here is a short one, with three clues solved. HEARS is clue B: its letters go to squares ' + ex.map[1].join(', ') + '. With the grid filling in, the other clues get easier. The key spells THOREAU, from Walden: "Heaven is under our feet as well as over our heads."';
    var solvedClues = [1, 3, 5], shown = {}, hot = {}, sh = {}, cells = X.cells(ex.text), cols = clueColumns(L.pg.w, S);
    solvedClues.forEach(function (i) { sh[i] = ex.words[i].split('').map(function (c, j) { return j; }); ex.map[i].forEach(function (no) { shown[no] = 1; hot[no] = 1; }); });
    var items = ex.words.map(function (w, i) { return { len: w.length, clue: ex.clues[i] }; });
    // a fresh page's room under its head and the label; in large print the example shrinks to fit it
    var fresh = L.pg.cb - L.pg.y0 - S.small - S.b * 1.1 - S.b * 2.6;
    var C, cell, gH, g, ch, exH;
    [[S.b, Math.max(L.minCell, Math.min(BEST, Math.min(L.pg.w, S.b * 30) / 11))], [S.clueMin, L.minCell]].some(function (o) {
      C = 11; cell = o[1];
      if (cell * C > L.pg.w) C = Math.floor(L.pg.w / cell);
      gH = Math.ceil(cells.length / C) * cell;
      g = clueGeom(S, o[0], cols === 2 ? (L.pg.w - S.b * 1.6) / 2 : L.pg.w);
      ch = columnsHeight(g, items, cols);
      // the text, the key, the grid and the clues stay together on one page
      exH = wrap(exText, S.b, 'serif', L.pg.w).length * S.lead + S.b * 0.6 + keyHeight(S) + gH + S.b * 1.2 + ch.h;
      return exH <= fresh;
    });
    L.label('An example', exH);
    L.para(exText, 'serif', S.b, S.lead);
    L.y += S.b * 0.6;
    var pg = L.pg, d = { text: ex.text, by: ex.by, key: ex.key, keyText: ex.keyText, keyKind: ex.keyKind, words: ex.words, map: ex.map }, keyShown = {};
    solvedClues.forEach(function (i) { keyShown[i] = 1; });
    L.y += drawKey(L, pg, pg.x0, L.y, pg.w, d, { shown: keyShown });
    drawGrid(pg, pg.cx - C * cell / 2, L.y, ex.text, C, cell, { owners: X.owners(ex), shown: shown, hot: hot });
    L.y += gH + S.b * 1.2;
    var fz = { g: g, cols: cols, colsH: ch };
    L.y += drawClues(L, pg, pg.x0, L.y, d, ex.clues, fz, { shown: sh });

    var tips = [
      'Start with the clues you know at once, and copy their letters into the grid right away.',
      'Look at the grid for short words: a lone letter is A or I, and three squares often hold THE or AND.',
      'Short words of the quote, a letter or two missing, are the quickest wins. So are endings such as -ING and -ED.',
      'Fill in the key as you go: once you can guess who said it, the first letter of every clue is yours.'
    ];
    if (p.plan.hints && refs.hintsPage) tips.push('Stuck? The hints from page ' + refs.hintsPage + ' give one letter of every answer, then a second one. The full solutions start on page ' + refs.solutions + '.');
    L.label('Solving tips', L.firstBullet(tips));
    L.bullets(tips);
    if (refs.solutions && !(p.plan.hints && refs.hintsPage)) {
      L.y += S.b * 0.4;
      L.para('The solutions, with every quote and answer, start on page ' + refs.solutions + '.', 'serif', S.b, S.lead);
    }
    if (has.length > 1) {
      var lines = has.map(function (id) { var lv = X.level(id); return lv.label + ': ' + lv.help.charAt(0).toLowerCase() + lv.help.slice(1); });
      L.label(['', '', 'Two', 'Three'][has.length] + ' levels', L.firstBullet(lines));
      L.bullets(lines);
    }
  }

  // Tick off the puzzles as they are solved.
  /*
   * The puzzle log: a table to tick off each puzzle, with the day it was solved and how long it took.
   * Two tables side by side where the page is wide enough, as many pages as the book needs.
   */
  function logPage(L, list) {
    var S = L.S, P_ = P, f = Math.max(9, S.small * 1.15), rowH = f * 2.2, first = true, i = 0;
    var heads = ['No.', 'Level', 'Date', 'Time', 'Done'], share = [0.14, 0.22, 0.3, 0.2, 0.14];
    while (i < list.length) {
      L.page('log', 'Puzzle Log', 'Puzzle log');
      if (first) { L.pg.items.length = 0; L.y = L.pg.y0; L.heading('', 'Puzzle Log', 'Tick off each puzzle as you solve it, with the day and how long it took.', 'left'); L.y += f * 0.6; }
      first = false;
      var pg = L.pg, W = pg.w, tables = W >= f * 44 ? 2 : 1, gap = f * 2.2, tw = (W - (tables - 1) * gap) / tables;
      var top = L.y, rows = Math.max(1, Math.floor((pg.cb - top - rowH) / rowH));
      // the last page: the same number of rows in each table
      if (list.length - i <= rows * tables) rows = Math.ceil((list.length - i) / tables);
      for (var t = 0; t < tables && i < list.length; t++) {
        var x0 = pg.x0 + t * (tw + gap), xs = [], acc = x0;
        share.forEach(function (sh) { xs.push(acc); acc += tw * sh; });
        var y = top + f * 1.2;
        heads.forEach(function (hd, k) { pg.text(hd, k === 0 ? xs[1] - f * 0.8 : xs[k], y, f * 0.85, 'sansBold', k === 0 ? { align: 'right' } : undefined); });
        pg.line(x0, y + f * 0.55, x0 + tw, y + f * 0.55, 0.75, 0.7);
        for (var r = 0; r < rows && i < list.length; r++, i++) {
          var x = list[i], by = top + rowH * (r + 1) + f * 1.2, lvl = X.level(x.data ? x.data.level : P_.levelOf(L.project, x));
          pg.text(String(x.no), xs[1] - f * 0.8, by, f, 'sans', { align: 'right' });
          pg.text(lvl.label, xs[1], by, f, 'sans');
          pg.line(xs[2], by + f * 0.25, xs[3] - f * 0.8, by + f * 0.25, 0.75, 0.45);
          pg.line(xs[3], by + f * 0.25, xs[4] - f * 0.8, by + f * 0.25, 0.75, 0.45);
          pg.box(xs[4], by - f * 0.85, f * 1.05, f * 1.05, 0.75);
        }
      }
    }
  }

  // ---------- hints: one letter of every answer, then a second one ----------
  /*
   * Each puzzle a short block: its number, then "A 14 = E" for every answer: the clue, the square
   * and its letter. The blocks flow in two columns where the page is wide enough.
   */
  /*
   * Blocks in one or two columns, page after page: placed first, drawn after, so the last page can
   * share its blocks between the two columns instead of leaving the right one empty.
   * blocks: [{ h, draw(pg, x0, y) }]. first(): opens the first page (with its heading), next(): the others.
   */
  function flow(L, blocks, cols, colW, gap, first, next) {
    var pages = [], cur = null, col = 0;
    function open(fn) { fn(); cur = { pg: L.pg, top: L.y, cols: [[]], hs: [0] }; pages.push(cur); col = 0; }
    open(first);
    blocks.forEach(function (b) {
      if (cur.top + cur.hs[col] + b.h > cur.pg.cb && cur.cols[col].length) {
        if (cols === 2 && col === 0) { col = 1; cur.cols[1] = []; cur.hs[1] = 0; }
        else open(next);
      }
      cur.cols[col].push(b); cur.hs[col] += b.h;
    });
    var last = pages[pages.length - 1], one = last.cols[0];
    if (cols === 2 && last.cols.length === 1 && one.length > 1) {
      var tot = last.hs[0], run = 0, k = 1, best = Infinity;
      for (var i = 1; i < one.length; i++) { run += one[i - 1].h; var m = Math.max(run, tot - run); if (m < best) { best = m; k = i; } }
      last.cols = [one.slice(0, k), one.slice(k)];
    }
    pages.forEach(function (p) {
      p.cols.forEach(function (list, c) {
        var y = p.top;
        list.forEach(function (b) { b.draw(p.pg, p.pg.x0 + c * (colW + gap), y); y += b.h; });
      });
    });
    L.y = last.top + Math.max.apply(null, last.cols.map(function (l) { return l.reduce(function (n, b) { return n + b.h; }, 0); }));
  }

  /*
   * Hints, level 1 and 2: for every answer, one letter more (its square number = letter).
   */
  function hintPages(L, list, level) {
    var S = L.S, ready = list.filter(function (x) { return x.data; }), seed = L.project.seed;
    if (!ready.length) return;
    var title = level === 1 ? 'Hints, Level 1' : 'Hints, Level 2';
    var sub = level === 1 ? 'One letter of every answer. Find its square, write it in, and try again.' : 'A second letter of every answer, for the puzzles that still hold out.';
    var f = Math.max(S.min, S.b), row = f * 1.5, cols = L.W - L.m.inside - L.m.outside >= f * 34 ? 2 : 1, gap = f * 1.6;
    var colW = (L.W - L.m.inside - L.m.outside - (cols - 1) * gap) / cols;
    var itemW = wid('AA 000 = W', f, 'sans') + f * 1.1, perLine = Math.max(1, Math.floor(colW / itemW));
    var blocks = ready.map(function (x) {
      var d = x.data, hs = X.hints(d, seed), lines = Math.ceil(d.words.length / perLine);
      return { h: f * 1.3 + lines * row + f * 0.5, draw: function (pg, x0, y) {
        var at = level === 1 ? L.out.hints : L.out.hintsTwo;
        at[x.id] = at[x.id] || pg.num;
        y += f * 1.1;
        pg.text('Puzzle ' + x.no, x0, y, f * 1.05, 'serifBold');
        y += f * 0.2;
        d.words.forEach(function (w, i) {
          var j = hs[i][level - 1];
          if (j == null) j = hs[i][0];
          var r = Math.floor(i / perLine), c = i % perLine, ix = x0 + c * itemW, iy = y + (r + 1) * row - f * 0.35;
          var lx = ix + pg.text(X.label(i), ix, iy, f, 'sansBold') + f * 0.35;
          pg.text(d.map[i][j] + ' = ' + w.charAt(j), lx, iy, f, 'sans');
        });
      } };
    });
    flow(L, blocks, cols, colW, gap,
      function () { L.page('hints', title, title); L.pg.items.length = 0; L.y = L.pg.y0; L.heading('', title, sub, 'left'); },
      function () { L.page('hints', title, title); });
  }

  // ---------- solutions: the quote, who said it, the key and every answer ----------
  function solutionBlock(L, x, w, measure) {
    var S = L.S, d = x.data, f = Math.max(S.min, S.b * 0.92), lead = f * 1.32, out = [];
    var qLines = wrap('\u201c' + nested(curly(d.text)) + '\u201d', f, 'serif', w);
    var q = P.quoteOf(L.project, x), tr = q && q.tr ? ' (translated by ' + curly(q.tr) + ')' : '';
    var who = '\u2014 ' + curly(d.by) + (d.work ? ', ' + curly(d.work) : '') + tr, whoLines = wrap(who, f, 'serif', w - f);
    var ans = d.words.map(function (wd, i) { return X.label(i) + ' ' + wd; }), aw = Math.max.apply(null, ans.map(function (a) { return wid(a, f * 0.92, 'sans'); })) + f * 1.2;
    var per = Math.max(1, Math.floor(w / aw)), aLines = Math.ceil(ans.length / per);
    var h = f * 1.4 + (qLines.length + whoLines.length) * lead + f * 0.3 + aLines * f * 1.3 + f * 1.1;
    if (measure) return h;
    return { h: h, draw: function (pg, x0, y) {
      var yy = y + f * 1.1;
      pg.text('Puzzle ' + x.no, x0, yy, f * 1.05, 'serifBold');
      pg.text('Key: ' + X.clean(d.keyText).toUpperCase(), x0 + w, yy, f * 0.85, 'sansBold', { align: 'right' });
      yy += f * 0.3;
      qLines.forEach(function (l) { yy += lead; pg.text(l, x0, yy, f, 'serif'); });
      whoLines.forEach(function (l) { yy += lead; pg.text(l, x0 + f, yy, f, 'serif', { ink: 0.85 }); });
      yy += f * 0.3;
      ans.forEach(function (a, i) {
        var r = Math.floor(i / per), c = i % per, ax = x0 + c * aw, ay = yy + (r + 1) * f * 1.3;
        var lw = pg.text(X.label(i), ax, ay, f * 0.92, 'sansBold');
        pg.text(d.words[i], ax + lw + f * 0.35, ay, f * 0.92, 'sans');
      });
    } };
  }

  function solutions(L, list) {
    var S = L.S, ready = list.filter(function (x) { return x.data; });
    if (!ready.length) return;
    partPage(L, 'part', 'Solutions', span(ready), 'Every quote, who said it, and every answer. Try once more before you look!');
    var cols = L.W - L.m.inside - L.m.outside >= S.b * 34 ? 2 : 1, gap = S.b * 1.6;
    var colW = (L.W - L.m.inside - L.m.outside - (cols - 1) * gap) / cols;
    var blocks = ready.map(function (x) {
      var b = solutionBlock(L, x, colW);
      return { h: b.h, draw: function (pg, x0, y) {
        L.out.sol[x.id] = pg.num;
        b.draw(pg, x0, y);
        clip(pg, 'solution', x, { x: x0, y: y, w: colW, h: b.h });
      } };
    });
    var open = function () { L.page('solutions', 'Solutions', 'Solutions'); };
    flow(L, blocks, cols, colW, gap, open, open);
  }

  function closingPage(L) {
    var p = L.project, S = L.S;
    L.page('closing', 'Well Done', 'Well done');
    L.pg.items.length = 0; L.y = L.pg.y0;
    L.heading('', 'Well Done!');
    var t = p.text.closing.length ? p.text.closing : P.CLOSING;
    t.forEach(function (x, i) { if (i) L.y += S.b * 0.5; L.para(P.countText(p, x, L.draft), 'serif', S.b, S.lead); });
    if (L.pg.cb - L.y > S.b * 6) ornament(L.pg, L.pg.cx, (L.y + L.pg.cb) / 2, Math.min(90, L.pg.w * 0.3));
  }

  function folios(L) {
    var S = L.S;
    L.pages.forEach(function (pg) {
      if (!pg.folio) return;
      pg.text(String(pg.num), pg.cx, pg.y1 - 2, S.folio, 'serif', { align: 'center' });
    });
  }

  function pass(project, pageGuess, draft, refs) {
    fonts();
    // the preview shows every puzzle, a box for the ones not ready; the print only the ready ones
    var list = draft ? P.puzzles(project).map(function (x) {
      var st = P.status(project, x), ok = st.state === 'ok' || st.state === 'clues';
      return { id: x.id, no: x.no, index: x.index, data: ok ? project.puzzles[x.id] : null, st: st };
    }) : P.printed(project);
    var L = new Layout(project, pageGuess, draft, refs);
    var out = L.out, sections = [], pl = project.plan;
    out.levels = [];
    function part(title, make, arg) { var at = L.pages.length + 1; sections.push({ page: at, title: title }); make(L, list, arg); return at; }
    titlePage(L);
    copyrightPage(L);
    if (pl.owner) ownerPage(L);
    if (pl.contents) contentsPage(L);
    part('How to Play', howPage);
    if (pl.log) part('Puzzle Log', logPage);
    if (P.levels(project).length < 2) part('The Puzzles', puzzlePages);
    else { puzzlePages(L, list); out.levels.forEach(function (l) { sections.push(l); }); }
    var any = list.some(function (x) { return x.data; });
    if (any && pl.hints) { out.hints1 = part('Hints, Level 1', hintPages, 1); out.hints2 = part('Hints, Level 2', hintPages, 2); }
    if (any) out.solutions = part('Solutions', solutions);
    part('Well Done', closingPage);
    out.contents = sections;
    folios(L);
    return { W: L.W, H: L.H, pages: L.pages, m: L.m, S: L.S, refs: { sol: out.sol, hints: out.hints, hintsTwo: out.hintsTwo, solutions: out.solutions, contents: out.contents, hintsPage: out.hints1 }, front: [], sections: sections, minCell: L.minCell };
  }

  function refsKey(r) { return JSON.stringify({ sol: r.sol, hints: r.hints, solutions: r.solutions, contents: r.contents, hintsPage: r.hintsPage }); }

  /*
   * The whole book. opts.draft: placeholders for the puzzles not ready (the preview).
   * The inside margin grows with the page count, and forward page numbers come from the last
   * pass, so the layout runs again until both settle.
   */
  function layoutBook(project, opts) {
    opts = opts || {};
    var guess = 150, refs = {}, book = null;
    for (var i = 0; i < 6; i++) {
      book = pass(project, guess, !!opts.draft, refs);
      var same = KDP.minGutter(book.pages.length) === KDP.minGutter(guess) && refsKey(book.refs) === refsKey(refs);
      guess = book.pages.length;
      refs = book.refs;
      if (same) break;
    }
    book.pageCount = book.pages.length;
    return book;
  }

  CX.layout = { PRINT: PRINT, BEST: BEST, MIN_CELL: MIN_CELL, layoutBook: layoutBook, room: room, wrap: wrap, fit: fit, sizes: sizes, drawGrid: drawGrid, EXAMPLE: EXAMPLE, example: example, keyWhat: keyWhat };
})(typeof window !== 'undefined' ? window : globalThis);
