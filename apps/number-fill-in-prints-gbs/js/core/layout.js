/*
 * Page layout: turns the project into pages of simple drawing items, measured with the real font
 * metrics, so the SVG preview and the PDF place every word identically.
 *
 * Items (lengths in points, y down):
 *   { t:'text', x, y, str, font, size, ink?, ls? }
 *   { t:'line', x1, y1, x2, y2, w, ink?, dash? }
 *   { t:'rect', x, y, w, h, mode:'fill'|'stroke', ink?, lw?, dash? }
 *   { t:'poly', pts:[x,y,...], closed, mode, ink?, lw? }
 * ink is the gray level (1 = black, default). Nothing is lighter than 10% gray, no line is thinner
 * than 0.75 pt and no text is smaller than 7 pt: the KDP rules. A large print book goes further:
 * the text, the number lists and the numbers in the grid are at least its text size wherever the
 * page is big enough; a page where they cannot be notes it (pg.meta.small) and the checklist says
 * so. The solutions are printed smaller on purpose (SOL_MIN).
 *
 * A puzzle page: its number and level, the grid, and the list of numbers sorted by how many digits
 * they have (under the grid, or beside it when that leaves more room); or up to four puzzles a
 * page. Grid and list share the page: both grow together until one of them is as big as is useful.
 * Every grid of a book has the same size and every list the same print, so the pages look alike.
 *
 * Book order: title, copyright, welcome and how to play with an example, the puzzle log, the
 * puzzles (a divider before each level in a mixed book), solutions and the closing note.
 * Page numbers that point forward come from the previous pass.
 */
(function (root) {
  'use strict';
  var CX = root.CX = root.CX || {};
  var KDP = CX.kdp, P = CX.plan, X = CX.fill;
  var PT = 72;
  var F = null;

  var PRINT = {
    regular: { base: 12, label: 'Regular (12 pt text)' },
    large: { base: 16, label: 'Large print (16 pt text)' }
  };
  // The smallest numbers in the solutions: regular books, large print books.
  var SOL_MIN = { regular: 7.5, large: 11 };

  var NUM = 0.64;          // a digit in a square, as a share of the square
  var SHADE = 0.16;        // the gray behind the number that is filled in at the start
  var MIN_CELL = 18;       // the smallest square to write a digit in (0.25 in)
  var MIN_LIST = 10;       // the smallest print of the number lists in a regular book
  var BEST = { regular: { cell: 34, list: 15 }, large: { cell: 34, list: 20 } };   // as big as is useful
  var ROW = { regular: 1.34, large: 1.26 };          // the line height of the number lists
  var MAX_PER = 4;         // the most puzzles a page the app offers
  // Numbers of 3, 4, 5... digits in a typical puzzle: room for the list before any puzzle is made.
  var TYPICAL = { 9: { 3: 14, 4: 6, 5: 8, 6: 2, 7: 2 }, 11: { 3: 18, 4: 10, 5: 10, 6: 6, 7: 4 }, 13: { 3: 28, 4: 12, 5: 12, 6: 8, 7: 4, 8: 4 }, 15: { 3: 34, 4: 18, 5: 14, 6: 8, 7: 6, 8: 4, 9: 4 } };

  function r2(v) { return Math.round(v * 100) / 100; }
  function fonts() { return F || (F = CX.metrics.load()); }
  function txt(str, font) { return CX.metrics.printable(String(str == null ? '' : str), fonts()[font]); }
  function wid(str, size, font, ls) { return fonts()[font].width(txt(str, font), size, ls || 0); }

  function wrap(str, size, font, maxW) {
    var words = String(str).split(/\s+/).filter(Boolean), lines = [], cur = '';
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

  // ---------- small drawings (gray only) ----------
  function starPts(cx, cy, r) {
    var pts = [];
    for (var i = 0; i < 10; i++) { var a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? r * 0.45 : r; pts.push(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr); }
    return pts;
  }
  function diamond(pg, cx, cy, r, ink) { pg.poly([cx, cy - r, cx + r, cy, cx, cy + r, cx - r, cy], ink); }

  // A strip of squares, two black ones and three digits: the ornament of the book.
  function ornament(pg, cx, y, half) {
    var s = Math.min(11, half / 4.5), w = 5 * s, x = cx - w / 2, cells = ['3', '#', '7', '#', '5'];
    for (var i = 0; i < 5; i++) {
      if (cells[i] === '#') pg.fill(x + i * s, y - s / 2, s, s, 0.8);
      else pg.text(cells[i], x + i * s + s / 2, y + F.sansBold.capHeight * s * 0.72 / 2, s * 0.72, 'sansBold', { align: 'center', ink: 0.85 });
      pg.box(x + i * s, y - s / 2, s, s, 0.75, 0.7);
    }
    if (half > w / 2 + s) {
      pg.line(cx - half, y, x - s * 0.7, y, 0.75, 0.55);
      pg.line(x + w + s * 0.7, y, cx + half, y, 0.75, 0.55);
    }
  }

  function stars(pg, xRight, y, n, size) {
    for (var i = 0; i < 3; i++) {
      var cx = xRight - size * 0.5 - (2 - i) * size * 1.15, cy = y - size * 0.36;
      if (i < n) pg.poly(starPts(cx, cy, size * 0.52));
      else pg.path(starPts(cx, cy, size * 0.48), 0.75, 1, true);
    }
  }

  // ---------- the layout state ----------
  function sizes(b, large) {
    var fl = large ? b : 0;
    return {
      b: b, lead: b * 1.36, h1: b * 1.85, h2: b * 1.3,
      small: Math.max(8, b * 0.62, fl), folio: Math.max(8.5, b * 0.68, fl),
      large: !!large, min: large ? b : 7
    };
  }
  function printSizes(project) { var pr = PRINT[project.book.print] || PRINT.regular; return sizes(pr.base, project.book.print === 'large'); }

  function Layout(project, pages, draft, refs) {
    var t = KDP.trim(project.book.trim);
    this.project = project;
    this.draft = draft;
    this.refs = refs || {};
    this.out = { sol: {}, pages: {} };
    this.W = t.w * PT; this.H = t.h * PT;
    var m = KDP.margins(pages);
    this.m = { inside: m.inside * PT, outside: m.outside * PT, top: m.top * PT, bottom: m.bottom * PT };
    this.safe = { inside: m.safe.inside * PT, outside: m.safe.outside * PT, top: m.safe.top * PT, bottom: m.safe.bottom * PT };
    this.S = printSizes(project);
    this.foot = this.S.folio + 12;
    this.pages = [];
    this.flow = null;
    this.pg = null; this.y = 0;
    /*
     * Every number of puzzles a page whose squares and lists stay big enough (in large print:
     * 16 pt numbers). The book uses the buyer's choice, or the most that fit under it.
     */
    var self = this, want = project.book.perPage, S = this.S;
    this.min = S.large ? Math.max(MIN_CELL, S.min / NUM) : MIN_CELL;
    this.minList = S.large ? S.min : MIN_LIST;
    this.counts = listCounts(project);
    this.countsKey = CX.util.hashHex(JSON.stringify(this.counts));
    this.options = [];
    for (var per = 1; per <= MAX_PER; per++) {
      var g = per === 1 ? geometry(this) : geometryN(this, per);
      if (per === 1 || (g.cell >= this.min - 0.01 && g.f >= this.minList - 0.01)) this.options.push(g);
    }
    this.G = this.options.filter(function (g) { return g.per <= want; }).pop() || this.options[0];
    this.fits = {};
    this.options.forEach(function (g) { self.fits[g.per] = true; });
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

  // A small heading; it moves to the next page with the lines under it (room: their height).
  Layout.prototype.label = function (str, room) {
    var S = this.S;
    this.need(S.b * 2.6 + (room || S.lead * 2));
    this.y += S.b * 1.5;
    this.pg.text(str.toUpperCase(), this.pg.x0, this.y, S.small * 1.05, 'sansBold', { ls: 2 });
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

  // ---------- the grid ----------
  /*
   * A grid at (x, y). d: the puzzle ({ n, grid, start } or the small example); o: { cell, solved
   * (every digit in, the number given at the start in bold), w, h (when not n x n) }.
   */
  function drawBoard(pg, x, y, d, o) {
    var n = o.w || d.n, rows = o.h || d.n, c = o.cell, start = o.startCells || X.startCells(d), i, N = n * rows;
    var lw = Math.max(0.75, Math.min(1.1, c * 0.035)), ns = Math.max(KDP.MIN_FONT_PT, c * NUM), cap = F.sansBold.capHeight * ns / 2;
    function px(k) { return x + (k % n) * c; }
    function py(k) { return y + Math.floor(k / n) * c; }
    for (i = 0; i < N; i++) if (start[i] && !o.solved) pg.fill(px(i), py(i), c, c, SHADE);
    for (i = 0; i < N; i++) if (d.grid[i] !== '#') pg.box(px(i), py(i), c, c, lw);
    // a run of black squares is one shape, so no hairline shows between them
    for (i = 0; i < N; i++) {
      if (d.grid[i] !== '#' || (i % n && d.grid[i - 1] === '#')) continue;
      var len = 1;
      while ((i + len) % n && d.grid[i + len] === '#') len++;
      pg.fill(px(i), py(i), c * len, c);
    }
    for (i = 0; i < N; i++) {
      if (d.grid[i] !== '#' || (i >= n && d.grid[i - n] === '#')) continue;
      var tall = 1;
      while (d.grid[i + tall * n] === '#') tall++;
      if (tall > 1) pg.fill(px(i), py(i), c, c * tall);
    }
    for (i = 0; i < N; i++) if (d.grid[i] !== '#' && (start[i] || o.solved || (o.written && o.written[i]))) {
      pg.text(d.grid[i], px(i) + c / 2, py(i) + c / 2 + cap, ns, o.solved && !start[i] ? 'sans' : 'sansBold', { align: 'center' });
    }
    if (!o.open) pg.box(x, y, c * n, c * rows, Math.max(1, lw * 1.8));
    return ns;
  }

  // ---------- the number list ----------
  // The different shapes of the lists in the book: how many numbers of 3, 4, 5... digits each has.
  var countCache = typeof WeakMap === 'function' ? new WeakMap() : null;
  function countsOf(d) {
    var c = countCache && countCache.get(d);
    if (c) return c;
    c = {};
    X.slots(d).forEach(function (s) { c[s.len] = (c[s.len] || 0) + 1; });
    if (countCache) countCache.set(d, c);
    return c;
  }
  function listCounts(project) {
    var seen = {}, out = [];
    P.printed(project).forEach(function (x) {
      var c = countsOf(x.data), k = JSON.stringify(c);
      if (!seen[k]) { seen[k] = 1; out.push(c); }
    });
    return out.length ? out : [TYPICAL[project.plan.size] || TYPICAL[13]];
  }
  /*
   * How a list is set in width w at size f. mode 'side': "3 digits" to the left of its rows;
   * 'top': on a line above them. Numbers stand in columns, the same for every puzzle of the book.
   */
  function listSpec(L, w, f, mode) {
    var large = L.S.large, hs = Math.max(f * 0.82, large ? L.S.min : 0), label = mode === 'side' ? wid('9 digits', hs, 'sansBold') + f * 1.1 : 0, gap = f * (large ? 0.95 : 1.15);
    return {
      w: w, f: f, mode: mode, hs: hs, label: label, row: f * (large ? ROW.large : ROW.regular), group: f * (large ? 0.42 : 0.55), head: mode === 'side' ? 0 : hs * 1.3,
      cols: function (len) { return Math.max(1, Math.floor((w - label + gap) / (wid('0', f, 'sans') * len + gap))); },
      step: function (len) { return wid('0', f, 'sans') * len + gap; }
    };
  }
  function listHeight(sp, counts) {
    var h = 0, k = 0;
    for (var len in counts) { h += sp.head + Math.ceil(counts[len] / sp.cols(+len)) * sp.row + (k++ ? sp.group : 0); }
    return h;
  }
  function worst(L, sp) { var h = 0; L.counts.forEach(function (c) { h = Math.max(h, listHeight(sp, c)); }); return h; }

  // The list of puzzle d with its top left corner at (x, y); returns its bottom.
  function drawList(pg, x, y, d, sp) {
    var f = sp.f, cap = F.sans.capHeight * f;
    X.lists(d).forEach(function (g, k) {
      if (k) { y += sp.group; pg.line(x, y - sp.group * 0.45, x + sp.w, y - sp.group * 0.45, 0.75, 0.3); }
      var cols = sp.cols(g.len), step = sp.step(g.len), base = y + sp.head + (sp.row + cap) / 2;
      pg.text(g.len + ' digits', x, sp.mode === 'side' ? base : y + sp.hs, sp.hs, 'sansBold');
      g.items.forEach(function (it, i) {
        var ix = x + sp.label + (i % cols) * step, iy = base + Math.floor(i / cols) * sp.row, w = wid(it.word, f, 'sans');
        pg.text(it.word, ix, iy, f, 'sans', { ink: it.start ? 0.6 : 1 });
        if (it.start) pg.line(ix - f * 0.12, iy - cap / 2, ix + w + f * 0.12, iy - cap / 2, 1);   // already in the grid
      });
      y += sp.head + Math.ceil(g.items.length / cols) * sp.row;
    });
    return y;
  }

  // ---------- puzzle geometry ----------
  function headH(S) { return S.h2 * 1.25 + S.b * 0.8; }
  function refsH(S) { return S.small * 1.8; }
  function labelSize(S) { return Math.max(8, S.small, S.b * 0.8) * 1.05; }

  /*
   * The grid and the list in a space of w x h: for each print size of the list, the biggest grid
   * that still leaves room for the longest list of the book, under the grid or beside it. Kept:
   * the pair whose weaker half is the best (a share of the sizes in BEST).
   */
  // The same question comes up again and again (passes, previews), so the answers are kept.
  var shares = {}, shareCount = 0;
  function share(L, w, h) {
    var key = [L.project.plan.size, L.project.book.print, r2(w), r2(h), L.countsKey].join('|');
    if (!shares[key]) {
      if (++shareCount > 400) { shares = {}; shareCount = 1; }
      shares[key] = findShare(L, w, h);
    }
    return Object.assign({}, shares[key]);
  }
  function findShare(L, w, h) {
    var n = L.project.plan.size, best = null, want = BEST[L.S.large ? 'large' : 'regular'], gap = L.S.b * (L.S.large ? 0.75 : 0.95), floor = Math.max(8, L.S.large ? L.S.min : 0);
    function offer(cell, sp, side, listH) {
      cell = Math.min(cell, want.cell * 1.12);
      var a = cell / want.cell, b = sp.f / want.list, score = Math.min(a, b) + 0.15 * (Math.min(a, 1) + Math.min(b, 1));
      if (cell > 8 && (!best || score > best.score + 1e-6)) best = { score: score, cell: cell, f: sp.f, sp: sp, side: side, listH: listH, gap: gap };
    }
    for (var f = want.list; f >= floor - 0.01; f -= 0.5) {
      ['side', 'top'].forEach(function (mode) {
        var sp = listSpec(L, w, f, mode), lh = worst(L, sp);
        offer(Math.min(w / n, (h - lh - gap) / n), sp, false, lh);
      });
      // beside: the widest grid whose list still fits next to it, and is not much taller (a list
      // that runs on below the grid leaves a hole in the corner of the page)
      var hi = Math.min(h / n, want.cell * 1.12, (w - gap * 1.3 - wid('000000000', f, 'sans')) / n);
      for (var c = hi; c > 12; c -= 0.75) {
        var s2 = listSpec(L, w - n * c - gap * 1.3, f, 'top'), h2 = worst(L, s2);
        if (h2 <= h && h2 <= n * c * 1.08) { offer(c, s2, true, h2); break; }
      }
    }
    if (!best) { var sp0 = listSpec(L, w, floor, 'side'); best = { score: 0, cell: 8, f: floor, sp: sp0, side: false, listH: worst(L, sp0), gap: gap }; }
    best.gridW = best.cell * n;
    best.num = Math.max(KDP.MIN_FONT_PT, best.cell * NUM);
    best.n = n; best.w = w; best.h = h;
    return best;
  }

  // One puzzle a page.
  function geometry(L) {
    var S = L.S, w = L.W - L.m.inside - L.m.outside, h = L.H - L.m.top - L.m.bottom - L.foot - headH(S) - refsH(S);
    return Object.assign(share(L, w, h), { per: 1 });
  }

  /*
   * per puzzles a page, in cols x rows slots (only the last row may be short): the arrangement
   * whose grids and lists come out best. A slot: the head, the grid and list, the solution page.
   */
  function slotHead(S, per) { return per <= 2 ? S.h2 : Math.max(S.b, S.small * 1.2); }
  function geometryN(L, per) {
    var S = L.S, best = null, w = L.W - L.m.inside - L.m.outside, h = L.H - L.m.top - L.m.bottom - L.foot;
    var hs = slotHead(S, per), head = hs * 1.15 + S.b * 0.5, foot = S.small * 1.7, gapY = S.b * 1.2, gapX = S.b * 1.8;
    for (var cols = 1; cols <= per; cols++) {
      var rows = Math.ceil(per / cols);
      if (cols * rows - per >= cols) continue;
      var slotW = (w - (cols - 1) * gapX) / cols, slotH = (h - (rows - 1) * gapY) / rows, g = share(L, slotW, slotH - head - foot);
      if (!best || g.score > best.score + 1e-6) best = Object.assign(g, { per: per, cols: cols, rows: rows, slotW: slotW, slotH: slotH, gapX: gapX, gapY: gapY, hs: hs, head: head, foot: foot });
    }
    return best;
  }

  /*
   * The grid and list of puzzle x in the space (x0, top) of G.w x G.h. The spare height goes
   * above the grid and between grid and list, so short lists do not leave one big hole.
   */
  function drawPuzzle(L, pg, x, x0, top) {
    var G = L.G, d = x.data, sp = G.sp, lh = d ? listHeight(sp, countsOf(d)) : G.listH;
    var gx, gy, lx, ly;
    if (G.side) {
      var both = G.gridW + G.gap * 1.3 + sp.w;
      gx = x0 + (G.w - both) / 2; gy = top; lx = gx + G.gridW + G.gap * 1.3; ly = top;
    } else {
      var spare = Math.max(0, G.h - G.gridW - G.gap - lh);
      gx = x0 + (G.w - G.gridW) / 2; gy = top + Math.min(spare * 0.25, G.cell);
      lx = x0; ly = gy + G.gridW + G.gap + Math.min(spare * 0.25, G.cell);
    }
    if (!d) {
      if (L.draft) {
        placeholder(pg, L.S, gx, gy, G.gridW, G.gridW, 'Puzzle ' + x.no, 'Click “Make the puzzles” in step 2. Every puzzle is made and checked by the app.');
        if (!G.side) placeholder(pg, L.S, lx, ly, sp.w, G.listH, 'Number list', 'Every number of the puzzle, sorted by length.');
      }
      return;
    }
    pg.small(Math.min(G.num, G.f), L.S.min); pg.meta.gridNum = G.num; pg.meta.listNum = G.f;
    drawBoard(pg, gx, gy, d, { cell: G.cell });
    drawList(pg, lx, ly, d, sp);
  }

  // ---------- the puzzle pages ----------
  /*
   * A puzzle's head between x0 and x1: its level on the left, its number centered, stars on the
   * right. A narrow slot leaves out the level word, then the stars.
   */
  function puzzleHead(L, pg, x, x0, x1, top, size) {
    var S = L.S, d = x.data, lvl = X.level(d ? d.level : P.levelOf(L.project, x)), h2 = size || S.h2;
    var ty = top + h2, ls = size ? Math.max(Math.min(labelSize(S), h2 * 0.8), S.large ? S.min : 0) : labelSize(S);
    var small = size ? Math.max(Math.min(S.small, h2 * 0.75), S.min) : S.small, title = 'Puzzle ' + x.no;
    var tw = wid(title, h2, 'serifBold'), starW = ls * 3.5, lw = wid(lvl.label.toUpperCase(), small, 'sans', 1.4), room = (x1 - x0 - tw) / 2 - h2 * 0.4;
    var showStars = L.project.plan.stars && starW <= room, showLevel = lw <= room;
    pg.text(title, (x0 + x1) / 2, ty, h2, 'serifBold', { align: 'center' });
    if (showLevel) pg.text(lvl.label.toUpperCase(), x0, ty - (h2 - small) * 0.15, small, 'sans', { ls: 1.4 });
    if (showStars) stars(pg, x1, ty - (h2 - ls) * 0.15, lvl.stars, ls);
  }
  function refsText(L, x) {
    var sol = L.refs.sol && L.refs.sol[x.id];
    return sol ? 'Solution: page ' + sol : 'Solutions at the back';
  }
  // Where a puzzle or a solution sits on its page, for the pictures of single puzzles (PNG).
  function clip(pg, kind, x, box) { (pg.meta.clips = pg.meta.clips || []).push({ kind: kind, id: x.id, no: x.no, x: r2(box.x), y: r2(box.y), w: r2(box.w), h: r2(box.h) }); }

  function puzzlePage(L, x) {
    var S = L.S;
    var pg = L.page('puzzle', 'Puzzle ' + x.no);
    pg.meta.puzzle = x.id; pg.meta.puzzles = [x.id];
    L.out.pages[x.id] = pg.num;
    puzzleHead(L, pg, x, pg.x0, pg.x1, pg.y0);
    drawPuzzle(L, pg, x, pg.x0, pg.y0 + headH(S));
    if (!x.data) return;
    pg.text(refsText(L, x), pg.x1, pg.cb - S.small * 0.2, S.small, 'sans', { align: 'right', ink: 0.8 });
    clip(pg, 'puzzle', x, { x: pg.x0, y: pg.y0, w: pg.w, h: pg.cb - refsH(S) - pg.y0 });
  }

  /*
   * The puzzles of one page in their slots: rows of G.cols, a short last row centered. Thin
   * rules between the rows and between puzzles side by side.
   */
  function slotPage(L, chunk) {
    var S = L.S, G = L.G, n = chunk.length;
    var pg = L.page('puzzle', n > 1 ? 'Puzzles ' + chunk[0].no + '–' + chunk[n - 1].no : 'Puzzle ' + chunk[0].no);
    pg.meta.puzzle = chunk[0].id; pg.meta.puzzles = chunk.map(function (x) { return x.id; });
    chunk.forEach(function (x, k) {
      var row = Math.floor(k / G.cols), col = k % G.cols, inRow = Math.min(G.cols, n - row * G.cols);
      var rowW = inRow * G.slotW + (inRow - 1) * G.gapX, sx = pg.cx - rowW / 2 + col * (G.slotW + G.gapX), sy = pg.y0 + row * (G.slotH + G.gapY);
      if (row > 0 && col === 0) pg.line(pg.x0, sy - G.gapY * 0.55, pg.x1, sy - G.gapY * 0.55, 0.75, 0.5);
      if (col > 0) pg.line(sx - G.gapX / 2, sy + G.head * 0.3, sx - G.gapX / 2, sy + G.slotH, 0.75, 0.5);
      L.out.pages[x.id] = pg.num;
      puzzleHead(L, pg, x, sx, sx + G.slotW, sy, G.hs);
      drawPuzzle(L, pg, x, sx, sy + G.head);
      if (!x.data) return;
      pg.text(refsText(L, x), sx + G.slotW, sy + G.slotH - S.small * 0.3, S.small, 'sans', { align: 'right', ink: 0.8 });
      clip(pg, 'puzzle', x, { x: sx, y: sy, w: G.slotW, h: G.slotH - G.foot });
    });
  }

  // The puzzles in order; several a page keeps each level on its own pages (a level divider between).
  function puzzlePages(L, list) {
    var p = L.project, mixed = p.plan.level === 'mixed', prev = '', chunk = [], per = L.G.per;
    function flush() { if (chunk.length) slotPage(L, chunk); chunk = []; }
    list.forEach(function (x) {
      var lvl = x.data ? x.data.level : P.levelOf(p, x), fresh = mixed && lvl !== prev;
      if (fresh) { flush(); levelPage(L, lvl); }
      prev = lvl;
      if (per === 1) { puzzlePage(L, x); return; }
      chunk.push(x);
      if (chunk.length === per) flush();
    });
    flush();
  }

  function levelPage(L, id) {
    var S = L.S, lv = X.level(id), pg = L.page('level', lv.section);
    var y = pg.y0 + pg.H * 0.26;
    stars(pg, pg.cx + S.h1 * 1.8, y, lv.stars, S.h1 * 1.05);
    y += S.b * 2;
    var t = fit(lv.section, 'serifBold', pg.w * 0.9, S.h1 * 1.5, S.b * 1.2, 2);
    t.lines.forEach(function (l) { y += t.size * 1.1; pg.text(l, pg.cx, y, t.size, 'serifBold', { align: 'center' }); });
    y += S.b * 1.6;
    pg.text(lv.label.toUpperCase() + ' NUMBER FILL-INS', pg.cx, y, S.small * 1.1, 'sans', { align: 'center', ls: 2.2 });
    y += S.b * 0.8;
    wrap(lv.help, S.b, 'serif', pg.w * 0.82).forEach(function (l) { y += S.lead; pg.text(l, pg.cx, y, S.b, 'serif', { align: 'center' }); });
    ornament(pg, pg.cx, y + S.b * 2.6, Math.min(90, pg.w * 0.3));
  }

  // ---------- front matter ----------

  /*
   * The worked example, also the picture on the title page: four numbers on 4 x 4 squares.
   * Across 472 (filled in) and 6508, down 4196 and 2730.
   */
  var EXAMPLE = { w: 4, h: 4, grid: '472#1#7#9#3#6508', start: [0, 1, 2], written: [[], [4, 8, 12], [4, 8, 12, 6, 10, 14], [4, 8, 12, 6, 10, 14, 13, 15]] };
  var EXAMPLE_LIST = [['3 digits', '472'], ['4 digits', '2730   4196   6508']];
  function exampleText(project) {
    return [
      (project.plan.start === 'number' ? '472 is filled in to start you off.' : 'Say 472 is already in.') + ' Going down from its 4 there are four squares, so that place takes a 4-digit number that starts with 4. Only 4196 does.',
      'Write 4196 and cross it off the list. Going down from the 2, the number must start with 2: that is 2730.',
      'The last number is 6508. It shares its 6 with 4196 and its 0 with 2730, so everything agrees: solved.'
    ];
  }
  function exampleBoard(pg, x, y, c, stage) {
    var st = {}, wr = {};
    EXAMPLE.start.forEach(function (i) { st[i] = 1; });
    EXAMPLE.written[stage].forEach(function (i) { wr[i] = 1; });
    return drawBoard(pg, x, y, EXAMPLE, { cell: c, w: 4, h: 4, startCells: st, written: wr });
  }

  function titlePage(L) {
    var p = L.project, S = L.S;
    var pg = L.page('title', 'Title page');
    pg.folio = false;
    var title = P.bookTitle(p, L.draft), sub = P.bookSubtitle(p, L.draft);
    var y = pg.y0 + pg.H * 0.08;
    var t = fit(title, 'serifBold', pg.w * 0.9, Math.min(34, pg.w / 8.5), S.b * 1.3, 4, 'Number Fill-In');
    t.lines.forEach(function (l) { y += t.size * 1.1; pg.text(l, pg.cx, y, t.size, 'serifBold', { align: 'center' }); });
    if (sub) {
      y += S.b * 0.7;
      var ss = Math.max(S.b * 0.88, 11, S.min);
      fit(sub, 'serif', pg.w * 0.84, ss, ss, 6).lines.forEach(function (l) { y += ss * 1.38; pg.text(l, pg.cx, y, ss, 'serif', { align: 'center' }); });
    }
    var c = Math.min(pg.w * 0.1, 40), ay = Math.max(y + S.b * 3, pg.y0 + pg.H * 0.4);
    if (ay + c * 4 < pg.cb - S.b * 4) exampleBoard(pg, pg.cx - c * 2, ay, c, 1);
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
      'First edition'
    ];
    var lines = [];
    paras.forEach(function (t, i) { if (i) lines.push(''); Array.prototype.push.apply(lines, wrap(t, size, 'serif', pg.w * 0.85)); });
    var y = pg.cb - lines.length * lead;
    lines.forEach(function (l) { y += lead; if (l) pg.text(l, pg.cx, y - lead * 0.26, size, 'serif', { align: 'center' }); });
  }

  function howPage(L) {
    var p = L.project, S = L.S, pl = p.plan, refs = L.refs;
    L.page('how', 'How to Play', 'How to play');
    L.pg.items.length = 0; L.y = L.pg.y0;
    L.heading('', 'Welcome to Number Fill-Ins');
    var welcome = p.text.welcome.length ? p.text.welcome : P.WELCOME;
    welcome.forEach(function (t, i) { if (i) L.y += S.b * 0.5; L.para(P.countText(p, t, L.draft), 'serif', S.b, S.lead); });
    L.label('How to play');
    var number = pl.start === 'number';
    L.bullets([
      'Fit every number from the list into the grid, one digit in each white square. Numbers run across, left to right, and down, top to bottom.',
      'The list is sorted by length. A place with five white squares in a row takes a 5-digit number.',
      'Where two numbers cross, they share the digit in that square.',
      'Every number is used exactly once. Cross it off the list when you write it in.',
      number ? 'One number is filled in on gray squares and crossed off the list, to start you off.' : 'Nothing is filled in. Start with a length that has only a few numbers, and try how they would cross.'
    ]);
    // the example: the same grid three times, a step further each time
    var EX = exampleText(p), c = Math.max(S.b * 1.75, S.large ? S.min / NUM : 0), bw = c * 4, gap = S.b * 1.4;
    var lines = EX.map(function (t) { return wrap(t, S.b, 'serif', L.pg.w - bw - gap); });
    var heights = lines.map(function (l) { return Math.max(bw + S.b * 0.9, l.length * S.lead + S.b * 0.6); });
    // the example stays in one piece: on the next page if it does not fit under the rules
    // its two lists stand on one line, or under each other on a narrow page
    var wide = EXAMPLE_LIST.reduce(function (a, g) { return a + wid(g[0], S.b, 'sansBold') + wid(g[1], S.b, 'sans') + S.b * 2.3; }, -S.b * 1.6) <= L.pg.w;
    L.need(S.b * 3.1 + S.lead * (wide ? 1.3 : 2.3) + heights.reduce(function (x, y) { return x + y; }, 0));
    L.label('An example');
    L.y += S.lead;
    var lx = L.pg.x0;
    EXAMPLE_LIST.forEach(function (g, k) {
      if (k && !wide) { lx = L.pg.x0; L.y += S.lead; }
      lx += L.pg.text(g[0], lx, L.y - S.lead * 0.26, S.b, 'sansBold') + S.b * 0.7;
      var ly = L.y - S.lead * 0.26, gw = L.pg.text(g[1], lx, ly, S.b, 'sans', { ink: k ? 1 : 0.6 });
      // 472 is in the grid already, so it is crossed off, as on the puzzle pages
      if (!k) L.pg.line(lx - S.b * 0.12, ly - F.sans.capHeight * S.b / 2, lx + gw + S.b * 0.12, ly - F.sans.capHeight * S.b / 2, 1);
      lx += gw + S.b * 1.6;
    });
    L.y += S.lead * 0.3;
    EX.forEach(function (t, i) {
      var h = heights[i];
      L.need(h);
      var ns = exampleBoard(L.pg, L.pg.x0, L.y, c, i === 2 ? 3 : i);
      L.pg.small(ns, S.min);
      var ty = L.y + Math.max(0, (bw - lines[i].length * S.lead) / 2);
      lines[i].forEach(function (l) { ty += S.lead; L.pg.text(l, L.pg.x0 + bw + gap, ty - S.lead * 0.26, S.b, 'serif'); });
      L.y += h;
    });
    L.label('Solving tips');
    L.bullets([
      'Look for the rare lengths. When a length has only two or three numbers left, there is little to choose from.',
      'Work out from what you have. Every digit you write is a clue for the number that crosses it.',
      'Stuck? Take a place with two or three possible numbers and look at the squares they would share. If no number in the list could cross there, that choice is out.'
    ]);
    var more = [];
    if (refs.solutions) more.push('The solutions start on page ' + refs.solutions + '. Every puzzle has one answer only, and it can be found one sure step at a time: no guessing needed.' + (P.ordered(p) ? (pl.level === 'mixed' ? ' Within each level, the' : ' The') + ' puzzles get a little harder as you go.' : ''));
    more.forEach(function (t) { L.y += S.b * 0.4; L.para(t, 'serif', S.b, S.lead); });
    if (pl.level === 'mixed') {
      L.label('Three levels');
      L.bullets(X.LEVELS.map(function (lv) { return lv.label + ': ' + lv.help.charAt(0).toLowerCase() + lv.help.slice(1); }));
    }
  }

  // Tick off the puzzles as they are solved.
  function logPage(L, list) {
    var S = L.S;
    L.page('log', 'Puzzle Log', 'Puzzle log');
    L.pg.items.length = 0; L.y = L.pg.y0;
    L.heading('', 'Puzzle Log', 'Tick off each puzzle as you solve it.', 'left');
    var ns = Math.max(8, S.small * 1.1), bs = ns * 1.25, nw = wid(String(list.length), ns, 'sans') + ns * 0.5;
    var cw = nw + bs + S.b * 0.9, cols = Math.max(1, Math.min(10, Math.floor(L.pg.w / cw))), rowH = bs * 1.5;
    cw = L.pg.w / cols;
    for (var i = 0; i < list.length; i += cols) {
      L.need(rowH);
      var pg = L.pg;
      for (var c = 0; c < cols && i + c < list.length; c++) {
        var x = pg.x0 + c * cw;
        pg.text(String(list[i + c].no), x + nw - ns * 0.3, L.y + bs * 0.88, ns, 'sans', { align: 'right' });
        pg.box(x + nw, L.y + bs * 0.1, bs * 0.9, bs * 0.9, 0.75);
      }
      L.y += rowH;
    }
  }

  // ---------- solutions: whole boards, as many a page as keep the numbers readable ----------
  /*
   * Every number of solutions a page that keeps the numbers readable (SOL_MIN), each with its
   * biggest arrangement: [{ cols, rows, per, cell, ... }] by per. The book uses the buyer's choice
   * (book.solPer; the next smaller one that fits if it does not), or as many as fit (0).
   */
  function solutionOptions(L) {
    var S = L.S, n = L.project.plan.size, w = L.W - L.m.inside - L.m.outside;
    var top = S.small + S.b * 1.1, h = L.H - L.m.top - L.m.bottom - L.foot - top;
    var min = SOL_MIN[L.project.book.print] || SOL_MIN.regular, gx = S.b * 1.4, gy = S.b * 0.9, lab = labelSize(S) * 1.5, by = {};
    for (var cols = 1; cols <= 4; cols++) for (var rows = 1; rows <= 5; rows++) {
      var cell = Math.min((w - (cols - 1) * gx) / cols, (h - rows * lab - (rows - 1) * gy) / rows) / n;
      if (cell * NUM < min - 0.01 && !(cols === 1 && rows === 1)) continue;
      var per = cols * rows, b = by[per];
      if (!b || cell > b.cell) by[per] = { cols: cols, rows: rows, per: per, cell: Math.min(cell, 30), lab: lab, gx: gx, gy: gy };
    }
    var all = Object.keys(by).map(Number).sort(function (a, b) { return a - b; }).map(function (k) { return by[k]; });
    // a count that prints no bigger than a larger one is no choice at all (3 a page is as small as 6)
    return all.filter(function (o, i) { return all.slice(i + 1).every(function (q) { return q.cell < o.cell - 0.05; }); });
  }
  function solutionGrid(L) {
    var opts = solutionOptions(L), want = +L.project.book.solPer || 0, best = opts[opts.length - 1];
    if (want) best = opts.filter(function (o) { return o.per <= want; }).pop() || opts[0];
    var digits = {};
    opts.forEach(function (o) { digits[o.per] = Math.round(Math.max(KDP.MIN_FONT_PT, o.cell * NUM) * 10) / 10; });
    return Object.assign({}, best, { digits: digits, options: opts.map(function (o) { return o.per; }), most: opts[opts.length - 1].per });
  }

  function solutions(L, list) {
    var S = L.S, ready = list.filter(function (x) { return x.data; });
    if (!ready.length) return;
    var g = solutionGrid(L), n = L.project.plan.size, size = g.cell * n;
    for (var i = 0; i < ready.length; i += g.per) {
      var pg = L.page('solutions', 'Solutions', 'Solutions');
      var top = L.y, slotW = (pg.w - (g.cols - 1) * g.gx) / g.cols, slotH = size + g.lab;
      var blockH = g.rows * slotH + (g.rows - 1) * g.gy, y0 = top + Math.max(0, (pg.cb - top - blockH) / 2 * 0.35);
      ready.slice(i, i + g.per).forEach(function (x, j) {
        var col = j % g.cols, row = Math.floor(j / g.cols);
        var sx = pg.x0 + col * (slotW + g.gx) + (slotW - size) / 2, sy = y0 + row * (slotH + g.gy);
        L.out.sol[x.id] = pg.num;
        var ls = labelSize(S);
        pg.text('Puzzle ' + x.no, sx, sy + ls, ls, 'sansBold');
        drawBoard(pg, sx, sy + g.lab, x.data, { cell: g.cell, solved: true });
        clip(pg, 'solution', x, { x: sx, y: sy, w: size, h: g.lab + size });
      });
    }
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
    // the preview shows every puzzle, a box for the ones still to make; the print only the made ones
    var list = draft ? P.puzzles(project).map(function (x) { return { id: x.id, no: x.no, index: x.index, data: P.status(project, x) === 'ok' ? project.puzzles[x.id] : null }; }) : P.printed(project);
    var L = new Layout(project, pageGuess, draft, refs);
    var out = L.out, sections = [], pl = project.plan;
    titlePage(L);
    copyrightPage(L);
    var front = [{ page: 1, title: 'Title page' }];
    sections.push({ page: L.pages.length + 1, title: 'How to Play' });
    howPage(L);
    if (pl.log) { sections.push({ page: L.pages.length + 1, title: 'Puzzle Log' }); logPage(L, list); }
    sections.push({ page: L.pages.length + 1, title: 'The Puzzles' });
    puzzlePages(L, list);
    if (list.some(function (x) { return x.data; })) {
      out.solutions = L.pages.length + 1;
      sections.push({ page: out.solutions, title: 'Solutions' });
      solutions(L, list);
    }
    sections.push({ page: L.pages.length + 1, title: 'Well Done' });
    closingPage(L);
    folios(L);
    return { W: L.W, H: L.H, pages: L.pages, m: L.m, S: L.S, G: L.G, per: L.G.per, minCell: L.min, minList: L.minList, fits: L.fits, options: L.options.map(function (g) { return { per: g.per, cell: g.cell, f: g.f }; }), refs: out, front: front, sections: sections, sol: solutionGrid(L) };
  }

  function refsKey(r) { return JSON.stringify({ sol: r.sol, solutions: r.solutions }); }

  /*
   * The whole book. opts.draft: placeholders for missing puzzles (the preview).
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

  CX.layout = { PRINT: PRINT, SOL_MIN: SOL_MIN, MIN_CELL: MIN_CELL, MIN_LIST: MIN_LIST, MAX_PER: MAX_PER, layoutBook: layoutBook, wrap: wrap, fit: fit, sizes: sizes, drawBoard: drawBoard, EXAMPLE: EXAMPLE };
})(typeof window !== 'undefined' ? window : globalThis);
