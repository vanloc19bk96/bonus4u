/*
 * Page layout: turns the project into pages of simple drawing items, measured with the real font
 * metrics, so the SVG preview and the PDF place every word identically.
 *
 * Items (lengths in points, y down):
 *   { t:'text', x, y, str, font, size, ink?, ls? }
 *   { t:'line', x1, y1, x2, y2, w, ink?, dash? }
 *   { t:'rect', x, y, w, h, mode:'fill'|'stroke', ink?, lw?, dash? }
 *   { t:'poly', pts:[x,y,...], closed, mode, ink?, lw? }
 * ink is the gray level (1 = black, default; 0 = white, only for clues on black squares). Nothing
 * else is lighter than 10% gray, no line is thinner than 0.75 pt and no text is smaller than 7 pt:
 * the KDP rules. A large print book goes further: the text and the sums in the grid are at least
 * its text size wherever the page is big enough; a page where they cannot be notes it
 * (pg.meta.small) and the checklist says so. The solutions are printed smaller on purpose (SOL_MIN).
 *
 * A puzzle page: its number and level, and the grid as big as is useful; or up to four puzzles a
 * page. Every grid of a book has the same size, so the pages look alike; only a last page of a level
 * that is not full prints its puzzles as big as its own number of puzzles allows.
 *
 * Book order: title, copyright, "this book belongs to", contents, welcome and how to play with an
 * example, the combination tables, the puzzle log, the puzzles (an opening page before each level in
 * a mixed book), the solutions behind their own opening page, and the closing note.
 * Page numbers that point forward come from the previous pass.
 */
(function (root) {
  'use strict';
  var CX = root.CX = root.CX || {};
  var KDP = CX.kdp, P = CX.plan, X = CX.kakuro;
  var PT = 72;
  var F = null;

  var PRINT = {
    regular: { base: 12, label: 'Regular (12 pt text)' },
    large: { base: 16, label: 'Large print (16 pt text)' }
  };
  // The smallest digits in the solutions: regular books, large print books.
  var SOL_MIN = { regular: 7.5, large: 11 };

  var NUM = 0.62;          // a digit in a white square, as a share of the square
  var CLUE = 0.41;         // a sum in a clue square, as a share of the square
  var SHADE = 0.16;        // the clue squares when they are printed gray
  var MIN_CELL = 21.6;     // the smallest square to write a digit in (0.3 in)
  var BEST = 48;           // as big as is useful
  var MAX_PER = 4;         // the most puzzles a page the app offers

  function r2(v) { return Math.round(v * 100) / 100; }
  function fonts() { return F || (F = CX.metrics.load()); }
  // A no-break space (in 1 + 2) keeps a sum on one line; it prints as a space.
  function txt(str, font) { return CX.metrics.printable(String(str == null ? '' : str).replace(/\u00a0/g, ' '), fonts()[font]); }
  function sumsTogether(s) { return String(s).replace(/(\d) ([+=]) (?=\d)/g, '$1\u00a0$2\u00a0'); }
  function wid(str, size, font, ls) { return fonts()[font].width(txt(str, font), size, ls || 0); }

  function wrap(str, size, font, maxW) {
    var words = sumsTogether(str).split(/[ \t\r\n]+/).filter(Boolean), lines = [], cur = '';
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

  // A strip of squares, a clue square and its three digits: the ornament of the book.
  function ornament(pg, cx, y, half) {
    var s = Math.min(12, half / 3.6), w = 4 * s, x = cx - w / 2, cells = ['6', '1', '2', '3'];
    cells.forEach(function (d, i) {
      var b = x + i * s;
      if (!i) { pg.fill(b, y - s / 2, s, s, 0.85); pg.line(b, y - s / 2, b + s, y + s / 2, 0.75, 0); }
      else pg.text(d, b + s / 2, y + F.sansBold.capHeight * s * 0.72 / 2, s * 0.72, 'sansBold', { align: 'center', ink: 0.85 });
      pg.box(b, y - s / 2, s, s, 0.75, 0.7);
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
     * Every number of puzzles a page whose squares stay big enough (in large print: 16 pt sums).
     * The book uses the buyer's choice, or the most that fit under it.
     */
    var self = this, want = project.book.perPage, S = this.S;
    this.min = S.large ? Math.max(MIN_CELL, S.min / CLUE) : MIN_CELL;
    this.options = [];
    for (var per = 1; per <= MAX_PER; per++) {
      var g = per === 1 ? geometry(this) : geometryN(this, per);
      if (per === 1 || g.cell >= this.min - 0.01) this.options.push(g);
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
    str = str.toUpperCase();
    // spaced out, as far as the page is wide enough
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

  // ---------- the grid ----------
  var clueCache = typeof WeakMap === 'function' ? new WeakMap() : null;
  function cluesOf(d) {
    var c = clueCache && clueCache.get(d);
    if (!c) { c = X.clues(d); if (clueCache) clueCache.set(d, c); }
    return c;
  }
  /*
   * A grid at (x, y). d: the puzzle ({ n, grid } or the small example); o: { cell, clue ('black',
   * 'gray' or 'white' clue squares), solved (every digit in), written ({ square: 1 }: these digits
   * in), hot ({ square: 1 }: the digits just written, in bold on gray) }. Sums that would be under 7 pt (in
   * the solutions) are left out. Returns the size of the sums.
   */
  function drawBoard(pg, x, y, d, o) {
    var n = d.n, N = n * n, c = o.cell, style = o.clue || 'black', dark = style === 'black', clues = cluesOf(d), i, k;
    var lw = Math.max(0.75, Math.min(1.1, c * 0.03)), cs = c * CLUE, ds = Math.max(KDP.MIN_FONT_PT, c * NUM), cap = F.sansBold.capHeight;
    var sums = cs >= KDP.MIN_FONT_PT - 0.01;
    function px(q) { return x + (q % n) * c; }
    function py(q) { return y + Math.floor(q / n) * c; }
    function block(q) { return d.grid[q] === '#'; }
    for (i = 0; i < N; i++) if (o.hot && o.hot[i] && style !== 'gray') pg.fill(px(i), py(i), c, c, SHADE);
    for (i = 0; i < N; i++) if (!block(i) || !dark) pg.box(px(i), py(i), c, c, lw);
    // a run of clue squares is one shape, so no hairline shows between them
    if (style !== 'white') for (i = 0; i < N; i++) {
      if (!block(i) || (i % n && block(i - 1))) continue;
      for (k = 1; (i + k) % n && block(i + k); k++);
      pg.fill(px(i), py(i), c * k, c, dark ? 1 : SHADE);
    }
    if (dark) for (i = 0; i < N; i++) {
      if (!block(i) || (i >= n && block(i - n))) continue;
      for (k = 1; i + k * n < N && block(i + k * n); k++);
      if (k > 1) pg.fill(px(i), py(i), c, c * k);
    }
    else for (i = 0; i < N; i++) if (block(i)) pg.box(px(i), py(i), c, c, lw);
    for (i = 0; i < N; i++) {
      if (!block(i)) continue;
      var q = clues[i], bx = px(i), by = py(i), ink = dark ? 0 : 1;
      // white squares need the diagonal everywhere, so no empty clue square looks like one to fill in
      if (q || style === 'white') pg.line(bx, by, bx + c, by + c, lw, dark ? 0 : 0.75);
      if (!q || !sums) continue;
      // clue squares side by side: a thin white frame keeps their sums apart
      if (dark) {
        if (i % n < n - 1 && block(i + 1)) pg.line(bx + c, by, bx + c, by + c, 0.75, 0);
        if (i % n && block(i - 1)) pg.line(bx, by, bx, by + c, 0.75, 0);
        if (i + n < N && block(i + n)) pg.line(bx, by + c, bx + c, by + c, 0.75, 0);
        if (i >= n && block(i - n)) pg.line(bx, by, bx + c, by, 0.75, 0);
      }
      if (q.across) pg.text(q.across, bx + c * 0.94, by + c * 0.07 + cap * cs, cs, 'sansBold', { align: 'right', ink: ink });
      if (q.down) pg.text(q.down, bx + c * 0.06, by + c * 0.93, cs, 'sansBold', { ink: ink });
    }
    for (i = 0; i < N; i++) if (!block(i) && (o.solved || (o.written && o.written[i]))) {
      pg.text(d.grid[i], px(i) + c / 2, py(i) + c / 2 + cap * ds / 2, ds, o.solved || (o.hot && !o.hot[i]) ? 'sans' : 'sansBold', { align: 'center' });
    }
    pg.box(x, y, c * n, c * n, Math.max(1, lw * 1.8));
    return sums ? cs : 0;
  }

  // ---------- puzzle geometry ----------
  function headH(S) { return S.h2 * 1.25 + S.b * 0.8; }
  function refsH(S) { return S.small * 1.8; }
  function labelSize(S) { return Math.max(8, S.small, S.b * 0.8) * 1.05; }

  // The biggest useful grid in a space of w x h.
  function share(L, w, h) {
    var n = L.project.plan.size, cell = Math.min(w / n, h / n, BEST);
    return { cell: cell, gridW: cell * n, num: cell * CLUE, n: n, w: w, h: h };
  }
  // One puzzle a page.
  function geometry(L) {
    var S = L.S, w = L.W - L.m.inside - L.m.outside, h = L.H - L.m.top - L.m.bottom - L.foot - headH(S) - refsH(S);
    return Object.assign(share(L, w, h), { per: 1 });
  }

  /*
   * per puzzles a page, in cols x rows slots (only the last row may be short): the arrangement
   * with the biggest squares. A slot: the head, the grid, the solution page.
   */
  function slotHead(S, per) { return per <= 2 ? S.h2 : Math.max(S.b, S.small * 1.2); }
  function geometryN(L, per) {
    var S = L.S, best = null, w = L.W - L.m.inside - L.m.outside, h = L.H - L.m.top - L.m.bottom - L.foot;
    var hs = slotHead(S, per), head = hs * 1.15 + S.b * 0.5, foot = S.small * 1.7, gapY = S.b * 1.2, gapX = S.b * 1.8;
    for (var cols = 1; cols <= per; cols++) {
      var rows = Math.ceil(per / cols);
      if (cols * rows - per >= cols) continue;
      var slotW = (w - (cols - 1) * gapX) / cols, slotH = (h - (rows - 1) * gapY) / rows, g = share(L, slotW, slotH - head - foot);
      if (!best || g.cell > best.cell + 1e-6) best = Object.assign(g, { per: per, cols: cols, rows: rows, slotW: slotW, slotH: slotH, gapX: gapX, gapY: gapY, hs: hs, head: head, foot: foot });
    }
    return best;
  }

  // The grid of puzzle x in the space (x0, top) of G.w x G.h, a little above the middle.
  function drawPuzzle(L, pg, x, x0, top, G) {
    var d = x.data, gx = x0 + (G.w - G.gridW) / 2, gy = top + Math.max(0, G.h - G.gridW) * 0.4;
    if (!d) {
      if (L.draft) placeholder(pg, L.S, gx, gy, G.gridW, G.gridW, 'Puzzle ' + x.no, 'Click “Make the puzzles” in step 2. Every puzzle is made and checked by the app.');
      return;
    }
    pg.small(G.num, L.S.min); pg.meta.gridNum = G.num;
    drawBoard(pg, gx, gy, d, { cell: G.cell, clue: L.project.book.clue });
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
    var tw = wid(title, h2, 'serifBold'), starW = starsW(ls), lw = wid(lvl.label.toUpperCase(), small, 'sans', 1.4), room = (x1 - x0 - tw) / 2 - h2 * 0.4;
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
    drawPuzzle(L, pg, x, pg.x0, pg.y0 + headH(S), L.options[0]);
    if (!x.data) return;
    pg.text(refsText(L, x), pg.x1, pg.cb - S.small * 0.2, S.small, 'sans', { align: 'right', ink: 0.8 });
    clip(pg, 'puzzle', x, { x: pg.x0, y: pg.y0, w: pg.w, h: pg.cb - refsH(S) - pg.y0 });
  }

  /*
   * The puzzles of one page in their slots: rows of G.cols, a short last row centered. Thin
   * rules between the rows and between puzzles side by side.
   */
  function slotPage(L, chunk) {
    var S = L.S, n = chunk.length, G = L.options.filter(function (g) { return g.per === n; })[0] || L.G;
    if (n === 1) { puzzlePage(L, chunk[0]); return; }
    var pg = L.page('puzzle', n > 1 ? 'Puzzles ' + chunk[0].no + '–' + chunk[n - 1].no : 'Puzzle ' + chunk[0].no);
    pg.meta.puzzle = chunk[0].id; pg.meta.puzzles = chunk.map(function (x) { return x.id; });
    chunk.forEach(function (x, k) {
      var row = Math.floor(k / G.cols), col = k % G.cols, inRow = Math.min(G.cols, n - row * G.cols);
      var rowW = inRow * G.slotW + (inRow - 1) * G.gapX, sx = pg.cx - rowW / 2 + col * (G.slotW + G.gapX), sy = pg.y0 + row * (G.slotH + G.gapY);
      if (row > 0 && col === 0) pg.line(pg.x0, sy - G.gapY * 0.55, pg.x1, sy - G.gapY * 0.55, 0.75, 0.5);
      if (col > 0) pg.line(sx - G.gapX / 2, sy + G.head * 0.3, sx - G.gapX / 2, sy + G.slotH, 0.75, 0.5);
      L.out.pages[x.id] = pg.num;
      puzzleHead(L, pg, x, sx, sx + G.slotW, sy, G.hs);
      drawPuzzle(L, pg, x, sx, sy + G.head, G);
      if (!x.data) return;
      pg.text(refsText(L, x), sx + G.slotW, sy + G.slotH - S.small * 0.3, S.small, 'sans', { align: 'right', ink: 0.8 });
      clip(pg, 'puzzle', x, { x: sx, y: sy, w: G.slotW, h: G.slotH - G.foot });
    });
  }

  // The puzzles in order; several a page keeps each level on its own pages (a level divider between).
  function puzzlePages(L, list) {
    var p = L.project, mixed = P.levels(p).length > 1, prev = '', chunk = [], per = L.G.per;
    function flush() { if (chunk.length) slotPage(L, chunk); chunk = []; }
    list.forEach(function (x) {
      var lvl = x.data ? x.data.level : P.levelOf(p, x), fresh = mixed && lvl !== prev;
      if (fresh) { flush(); levelPage(L, lvl, list); }
      prev = lvl;
      if (per === 1) { puzzlePage(L, x); return; }
      chunk.push(x);
      if (chunk.length === per) flush();
    });
    flush();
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
   * The worked example, also the picture on the title page. Sums across 3, 6 and 9; down 4, 7 and 7.
   * stages: the digits in after each step.
   */
  var EXAMPLE = { n: 4, grid: '#####12##312##45', stages: [[], [5, 6, 9], [5, 6, 9, 10, 11], [5, 6, 9, 10, 11, 14, 15]] };
  var EXAMPLE_TEXT = [
    '3 in two squares is always 1 + 2, and 4 in two squares is always 1 + 3. They cross in the top left square, and only 1 is in both. Write 1, then 2 beside it and 3 under it.',
    'The next row adds up to 6 in three squares: 1 + 2 + 3. The 3 is in. The middle column already has a 2, so the middle square is 1 and the last one is 2.',
    'Now subtract. The middle column is 7 and has 2 + 1, so 4 is missing. The bottom row is 9, so its last square is 5. Check the last column: 2 + 5 = 7. Solved!'
  ];
  function exampleBoard(L, pg, x, y, c, stage, plain) {
    var wr = {}, hot = {};
    EXAMPLE.stages[stage].forEach(function (i) { wr[i] = 1; if (stage && EXAMPLE.stages[stage - 1].indexOf(i) < 0) hot[i] = 1; });
    return drawBoard(pg, x, y, EXAMPLE, { cell: c, clue: L.project.book.clue, written: wr, hot: plain ? null : hot });
  }

  function titlePage(L) {
    var p = L.project, S = L.S;
    var pg = L.page('title', 'Title page');
    pg.folio = false;
    var title = P.bookTitle(p, L.draft), sub = P.bookSubtitle(p, L.draft);
    var y = pg.y0 + pg.H * 0.08;
    var t = fit(title, 'serifBold', pg.w * 0.9, Math.min(34, pg.w / 8.5), S.b * 1.3, 4, 'Kakuro');
    t.lines.forEach(function (l) { y += t.size * 1.1; pg.text(l, pg.cx, y, t.size, 'serifBold', { align: 'center' }); });
    if (sub) {
      y += S.b * 0.7;
      var ss = Math.max(S.b * 0.88, 11, S.min);
      fit(sub, 'serif', pg.w * 0.84, ss, ss, 6).lines.forEach(function (l) { y += ss * 1.38; pg.text(l, pg.cx, y, ss, 'serif', { align: 'center' }); });
    }
    var c = Math.min(pg.w * 0.11, 46), ay = Math.max(y + S.b * 3, pg.y0 + pg.H * 0.4);
    if (ay + c * 4 < pg.cb - S.b * 4) exampleBoard(L, pg, pg.cx - c * 2, ay, c, 2, true);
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

  // "This book belongs to": a name, and when it was started and finished.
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

  // The parts of the book and their pages (from the last pass).
  function contentsPage(L) {
    var S = L.S, f = S.b * 1.05, row = f * 1.75;
    L.page('contents', 'Contents');
    L.heading('', 'Contents');
    (L.refs.contents || []).forEach(function (s) {
      L.need(row);
      var pg = L.pg, x = pg.x0 + (s.sub ? S.b * 1.5 : 0), y = L.y + f, no = String(s.page);
      var a = x + pg.text(s.title, x, y, f, s.sub ? 'serif' : 'serifBold') + f * 0.5, b = pg.x1 - pg.text(no, pg.x1, y, f, 'sans', { align: 'right' }) - f * 0.5;
      if (b - a > f) pg.line(a, y - f * 0.1, b, y - f * 0.1, 0.75, 0.5, [0.75, 3.5]);
      L.y += row;
    });
  }

  // The height of the first bullet, so a heading never stands alone at the foot of a page.
  Layout.prototype.firstBullet = function (items) { var S = this.S; return wrap(items[0], S.b, 'serif', this.pg.w - S.b * 1.2).length * S.lead + S.b * 0.35; };

  // A figure on the left with lines of text beside it, centered on each other; kept on one page.
  // On a narrow page the text goes under the figure.
  Layout.prototype.besideH = function (figW, figH, text) {
    var S = this.S, w = this.pg.w - figW - S.b * 1.4;
    return w < S.b * 12 ? figH + S.b * 0.4 + wrap(text, S.b, 'serif', this.pg.w).length * S.lead : Math.max(figH, wrap(text, S.b, 'serif', w).length * S.lead);
  };
  Layout.prototype.beside = function (figW, figH, text, draw) {
    var S = this.S, gap = S.b * 1.4;
    if (this.pg.w - figW - gap < S.b * 12) {
      this.need(this.besideH(figW, figH, text));
      draw(this.pg, this.pg.x0, this.y);
      this.y += figH + S.b * 0.4;
      this.para(text, 'serif', S.b, S.lead);
      this.y += S.b * 0.9;
      return;
    }
    var lines = wrap(text, S.b, 'serif', this.pg.w - figW - gap), h = Math.max(figH, lines.length * S.lead);
    this.need(h);
    draw(this.pg, this.pg.x0, this.y + (h - figH) / 2);
    var ty = this.y + (h - lines.length * S.lead) / 2, self = this;
    lines.forEach(function (l) { ty += S.lead; self.pg.text(l, self.pg.x0 + figW + gap, ty - S.lead * 0.26, S.b, 'serif'); });
    this.y += h + S.b * 0.75;
  };

  function howPage(L) {
    var p = L.project, S = L.S, pl = p.plan, refs = L.refs, has = P.levels(p);
    L.page('how', 'How to Play', 'How to play');
    L.pg.items.length = 0; L.y = L.pg.y0;
    L.heading('', 'Welcome to Kakuro');
    var welcome = p.text.welcome.length ? p.text.welcome : P.WELCOME;
    welcome.forEach(function (t, i) { if (i) L.y += S.b * 0.5; L.para(P.countText(p, t, L.draft), 'serif', S.b, S.lead); });
    var rules = [
      'Write one digit from 1 to 9 in every white square. There is no zero.',
      'The digits in a row or column of white squares must add up to the clue at its start.',
      'Never use the same digit twice in one sum. 4 in two squares is 1 + 3, never 2 + 2.',
      'Every white square belongs to two sums, one across and one down. Its digit must suit both.'
    ];
    L.label('How to play', L.firstBullet(rules));
    L.bullets(rules);
    // the clues and the example: the same small grid, a step further each time
    var c = Math.max(S.b * 1.7, S.large ? S.min / CLUE : 0), bw = c * 4;
    function board(stage) { return function (pg, x, y) { pg.small(exampleBoard(L, pg, x, y, c, stage), S.min); }; }
    var reading = 'A clue square is split by a diagonal line. The number above the line is the sum of the white squares to its right. The number below the line is the sum of the white squares under it. Here the top row adds up to 3 and the first column to 4.';
    L.label('Reading the clues', L.besideH(bw, bw, reading) + S.b * 0.5);
    L.y += S.b * 0.5;
    L.beside(bw, bw, reading, board(0));
    L.label('An example', L.besideH(bw, bw, '1. ' + EXAMPLE_TEXT[0]) + S.b * 0.5);
    L.y += S.b * 0.5;
    EXAMPLE_TEXT.forEach(function (t, i) { L.beside(bw, bw, (i + 1) + '. ' + t, board(i + 1)); });
    var tips = [
      'Start with the sums that can be made in one way only. In two squares these are 3 = 1 + 2, 4 = 1 + 3, 16 = 7 + 9 and 17 = 8 + 9.' + (pl.chart && refs.chart ? ' The others are on page ' + refs.chart + '.' : ''),
      'Look where two sums cross. The shared square can only hold a digit that both sums can use.',
      'Pencil the possible digits small in the corner of a square, and rub them out as you go.',
      'When one square of a sum is left, subtract: the clue minus the digits you have is the answer.',
      'If two squares of a sum can only hold the same two digits, no other square of that sum can hold them.'
    ].concat(has.indexOf('expert') >= 0 ? ['Stuck on an expert puzzle? Pick a square with two possible digits, try one lightly in pencil and follow it. If a sum breaks, the other digit is right.'] : []);
    L.label('Solving tips', L.firstBullet(tips));
    L.bullets(tips);
    if (refs.solutions) {
      L.y += S.b * 0.4;
      L.para('Every puzzle has one answer only. The solutions start on page ' + refs.solutions + '.' + (P.ordered(p) ? (has.length > 1 ? ' Within each level, the' : ' The') + ' puzzles get a little harder as you go.' : ''), 'serif', S.b, S.lead);
    }
    if (has.length > 1) {
      var lines = has.map(function (id) { var lv = X.level(id); return lv.label + ': ' + lv.help.charAt(0).toLowerCase() + lv.help.slice(1); });
      L.label(['', '', 'Two', 'Three', 'Four'][has.length] + ' levels', L.firstBullet(lines));
      L.bullets(lines);
    }
  }

  // ---------- the combination tables ----------
  // Every sum of 2 to 8 squares with the digits that make it; the sums with one way only come first.
  function chartPages(L) {
    var S = L.S, f = Math.max(9, S.b * 0.78, S.min), row = f * 1.42, len, s;
    L.page('chart', 'Combination Tables', 'Combination tables');
    L.pg.items.length = 0; L.y = L.pg.y0;
    L.heading('', 'Combination Tables', 'The digits that make each sum. 124 means 1 + 2 + 4, in any order.', 'left');
    /*
     * rows: [[sum, [digits]]]; laid out in columns as wide as the longest row needs (a long row
     * runs on under itself in a narrow column).
     */
    function table(title, rows) {
      var sw = wid('00', f, 'sansBold') + f * 0.8, gap = f * 0.75, w1 = wid('0', f, 'sans') * rows[0][1][0].length + gap, gx = f * 1.6;
      var most = Math.max.apply(null, rows.map(function (r) { return r[1].length; })), cols = 1;
      for (var k = 2; k <= 5; k++) if ((L.pg.w - (k - 1) * gx) / k - sw + gap >= w1 * Math.min(most, most > 6 ? 6 : most)) cols = k;
      var colW = (L.pg.w - (cols - 1) * gx) / cols, fitIn = Math.max(1, Math.floor((colW - sw + gap) / w1));
      // a sum and its rows stay together: in one column, on one page
      var groups = rows.map(function (r) {
        var g = { sum: r[0], lines: [] };
        for (var i = 0; i < r[1].length; i += fitIn) g.lines.push(r[1].slice(i, i + fitIn));
        return g;
      });
      // where each column starts when it holds at most h lines: [group index], the last one is where they end
      function columns(at, h) {
        var cut = [at];
        for (var c = 0; c < cols; c++) { for (var used = 0; at < groups.length && used + groups[at].lines.length <= h; at++) used += groups[at].lines.length; cut.push(at); }
        return cut;
      }
      L.label(title, row * Math.max(groups[0].lines.length, Math.min(3, Math.ceil(groups.length / cols))) + f * 0.2);
      L.y += f * 0.2;
      for (var at = 0; at < groups.length;) {
        var can = Math.floor((L.pg.cb - L.y) / row + 0.001), h = 1;
        while (h < can && columns(at, h)[cols] < groups.length) h++;   // the shortest columns that hold the rest
        var cut = columns(at, h), used = 0;
        for (var c = 0; c < cols; c++) {
          var x = L.pg.x0 + c * (colW + gx), y = L.y - f * 0.4, k = 0;
          groups.slice(cut[c], cut[c + 1]).forEach(function (g) {
            L.pg.text(g.sum, x + sw - f * 0.8, y + (k + 1) * row, f, 'sansBold', { align: 'right' });
            g.lines.forEach(function (ln) { k++; ln.forEach(function (t, j) { L.pg.text(t, x + sw + j * w1, y + k * row, f, 'sans'); }); });
          });
          used = Math.max(used, k);
        }
        at = cut[cols];
        L.y += used * row;
        if (at < groups.length) { L.need(L.pg.H); L.label(title.split(',')[0] + ', continued', row); L.y += f * 0.2; }
      }
    }
    var one = {};
    for (len = 2; len <= 8; len++) for (s = 3; s <= 44; s++) { var c = X.combos(len, s); if (c.length === 1) (one[len] = one[len] || []).push([String(s), c]); }
    L.para('Learn these first. Each of these sums can be made in one way only, so its digits are certain.', 'serif', S.b, S.lead);
    for (len = 2; len <= 7; len++) table(len + ' squares, one way only', one[len]);
    L.y += S.b * 0.8;
    L.para('In eight squares every digit but one is used: the missing digit is 45 minus the clue. Nine squares always use all the digits and add up to 45.', 'serif', S.b, S.lead);
    for (len = 2; len <= 7; len++) {
      var rows = [];
      for (s = 3; s <= 45; s++) if (X.combos(len, s).length > 1) rows.push([String(s), X.combos(len, s)]);
      table(len + ' squares, every other sum', rows);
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
    var digits = {}, sums = {};
    opts.forEach(function (o) { digits[o.per] = Math.round(Math.max(KDP.MIN_FONT_PT, o.cell * NUM) * 10) / 10; sums[o.per] = o.cell * CLUE >= KDP.MIN_FONT_PT - 0.01; });
    return Object.assign({}, best, { digits: digits, sums: sums, options: opts.map(function (o) { return o.per; }), most: opts[opts.length - 1].per });
  }

  function solutions(L, list) {
    var S = L.S, ready = list.filter(function (x) { return x.data; });
    if (!ready.length) return;
    partPage(L, 'part', 'Solutions', span(ready), 'One answer for every puzzle. Try once more before you look!');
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
        drawBoard(pg, sx, sy + g.lab, x.data, { cell: g.cell, clue: L.project.book.clue, solved: true });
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
    out.levels = [];
    function part(title, make) { var at = L.pages.length + 1; sections.push({ page: at, title: title }); make(L, list); return at; }
    titlePage(L);
    copyrightPage(L);
    if (pl.owner) ownerPage(L);
    var front = [{ page: 1, title: 'Title page' }];
    if (pl.contents) { front.push({ page: L.pages.length + 1, title: 'Contents' }); contentsPage(L); }
    part('How to Play', howPage);
    if (pl.chart) out.chart = part('Combination Tables', chartPages);
    if (pl.log) part('Puzzle Log', logPage);
    if (P.levels(project).length < 2) part('The Puzzles', puzzlePages);
    else { puzzlePages(L, list); out.levels.forEach(function (l) { sections.push(l); }); }
    if (list.some(function (x) { return x.data; })) out.solutions = part('Solutions', solutions);
    part('Well Done', closingPage);
    out.contents = sections;
    folios(L);
    return { W: L.W, H: L.H, pages: L.pages, m: L.m, S: L.S, G: L.G, per: L.G.per, minCell: L.min, fits: L.fits, options: L.options.map(function (g) { return { per: g.per, cell: g.cell, num: g.num }; }), refs: out, front: front, sections: sections, sol: solutionGrid(L) };
  }

  function refsKey(r) { return JSON.stringify({ sol: r.sol, solutions: r.solutions, chart: r.chart, contents: r.contents }); }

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

  CX.layout = { PRINT: PRINT, SOL_MIN: SOL_MIN, MIN_CELL: MIN_CELL, MAX_PER: MAX_PER, CLUE: CLUE, layoutBook: layoutBook, wrap: wrap, fit: fit, sizes: sizes, drawBoard: drawBoard, EXAMPLE: EXAMPLE };
})(typeof window !== 'undefined' ? window : globalThis);
