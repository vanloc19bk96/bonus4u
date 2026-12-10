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
 * the text and the numbers on the board are at least its text size wherever the squares are big
 * enough; a page where they cannot be notes it (pg.meta.small) and the checklist says so. The
 * solutions are printed smaller on purpose (SOL_MIN).
 *
 * A puzzle page: its number and level and the board (the squares to fill are white, the numbers
 * given and the signs stand on gray); or several puzzles a page in a grid of slots, as many as
 * the buyer asks for while the squares stay big enough to write in. Every board of a book has the
 * same size, so the pages look alike.
 *
 * Book order: title, copyright, welcome and how to play with an example, the puzzle log, the
 * puzzles (a divider before each level in a mixed book), solutions and the closing note.
 * Page numbers that point forward come from the previous pass.
 */
(function (root) {
  'use strict';
  var CX = root.CX = root.CX || {};
  var KDP = CX.kdp, P = CX.plan, X = CX.cross;
  var PT = 72;
  var F = null;

  var PRINT = {
    regular: { base: 12, label: 'Regular (12 pt text)' },
    large: { base: 16, label: 'Large print (16 pt text)' }
  };
  // The smallest numbers in the solutions: regular books, large print books.
  var SOL_MIN = { regular: 7.5, large: 11 };

  var NUM = 0.46;           // a number in a square, as a share of the square (two digits fit)
  var SIGN = 0.56;          // a sign in a square
  var AXIS = 0.27;         // the middle of + − × ÷ = above the baseline, as a share of the size
  var SHADE = 0.14;         // the gray of the squares that are given (numbers and signs)
  var MIN_CELL = 20;        // the smallest square a two-digit number can be written in (0.28 in)
  // ... except on these boards (squares across: points). 13 x 13 goes to 0.27 in, so four fit on
  // an 8.5 x 11 in page, even in a 500-puzzle book with its wider inside margin.
  var MIN_CELL_BY = { 13: 19.2 };
  var SOL = 0.46;           // a number in a solution board
  var MAX_PER = 12;         // the most puzzles a page the app offers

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

  // A strip of squares, + and = on gray, between two rules: the ornament of the book.
  function ornament(pg, cx, y, half) {
    var s = Math.min(11, half / 4.5), w = 5 * s, x = cx - w / 2, signs = ['', '+', '', '=', ''];
    for (var i = 0; i < 5; i++) {
      if (signs[i]) {
        pg.fill(x + i * s, y - s / 2, s, s, 0.25);
        pg.text(signs[i], x + i * s + s / 2, y + s * 0.3, s * 0.85, 'sansBold', { align: 'center', ink: 0.85 });
      }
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
     * Every number of puzzles a page whose squares stay big enough to write two digits in (in
     * large print: big enough for 16 pt numbers). The book uses the buyer's choice, or the most
     * that fit under it.
     */
    var min = minCell(this.S, project.plan.size), self = this, want = project.book.perPage;
    this.min = min;
    this.options = [];
    for (var per = 1; per <= MAX_PER; per++) {
      var g = per === 1 ? geometry(this) : geometryN(this, per, min);
      if (per === 1 || g.cell >= min - 0.01) this.options.push(g);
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

  Layout.prototype.label = function (str) {
    var S = this.S;
    this.need(S.b * 2.6);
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

  // ---------- the board ----------
  /*
   * A board at (x, y). d: the puzzle; o: { cell, solved (every number in; the ones the solver
   * wrote in bold) }. The squares to fill are white; the numbers given and the signs stand on gray.
   */
  function drawBoard(pg, x, y, d, o) {
    var n = d.n, c = o.cell, kind = {}, sign = {}, blank = {};
    d.blank.forEach(function (i) { blank[i] = 1; });
    d.eqs.forEach(function (e) {
      for (var k = 0; k < 5; k++) {
        var i = X.cellOf(e, k, n);
        if (k % 2) { kind[i] = 's'; sign[i] = k === 1 ? X.SIGN[e[3]] : '='; }
        else kind[i] = blank[i] ? 'b' : 'g';
      }
    });
    var cells = Object.keys(kind).map(Number).sort(function (a, b) { return a - b; });
    var lw = Math.max(0.75, Math.min(1.3, c * 0.045)), ns = Math.max(KDP.MIN_FONT_PT, c * (o.solved ? SOL : NUM)), ss = Math.max(KDP.MIN_FONT_PT, c * SIGN);
    var capN = F.sansBold.capHeight * ns / 2;
    cells.forEach(function (i) {
      var cx = x + (i % n) * c, cy = y + Math.floor(i / n) * c;
      if (kind[i] !== 'b') pg.fill(cx, cy, c, c, SHADE);
    });
    cells.forEach(function (i) {
      var cx = x + (i % n) * c, cy = y + Math.floor(i / n) * c, mid = cx + c / 2;
      if (kind[i] === 's') {
        // signs are centered on the font's math axis, not on the capitals
        pg.text(sign[i], mid, cy + c / 2 + ss * AXIS, ss, 'sansBold', { align: 'center' });
      } else if (kind[i] === 'g') {
        pg.text(String(d.vals[i]), mid, cy + c / 2 + capN, ns, o.solved ? 'sans' : 'sansBold', { align: 'center', ink: o.solved ? 0.75 : 1 });
      } else if (o.solved) {
        pg.text(String(d.vals[i]), mid, cy + c / 2 + capN, ns, 'sansBold', { align: 'center' });
      }
    });
    cells.forEach(function (i) { pg.box(x + (i % n) * c, y + Math.floor(i / n) * c, c, c, lw); });
    return ns;
  }

  // ---------- puzzle geometry ----------
  function headH(S) { return S.h2 * 1.25 + S.b * 0.8; }
  function refsH(S) { return S.small * 1.8; }
  function labelSize(S) { return Math.max(8, S.small, S.b * 0.8) * 1.05; }
  // The smallest square: room for two written digits, or for 16 pt numbers in large print.
  function minCell(S, n) { var m = MIN_CELL_BY[n] || MIN_CELL; return S.large ? Math.max(m, S.min / NUM) : m; }

  // One puzzle a page: the board as big as the page allows.
  function geometry(L) {
    var S = L.S, n = L.project.plan.size;
    var w = L.W - L.m.inside - L.m.outside, h = L.H - L.m.top - L.m.bottom - L.foot - headH(S) - refsH(S);
    var cell = Math.min(w / n, h / n);
    return { per: 1, n: n, w: w, cell: cell, gridW: cell * n, num: Math.max(KDP.MIN_FONT_PT, cell * NUM) };
  }

  /*
   * per puzzles a page, in cols x rows slots (only the last row may be short): of every
   * arrangement, the one with the biggest squares. A slot: the head, the board, the solution page.
   * The gap between two boards side by side narrows a little when that keeps the squares at min.
   */
  function slotHead(S, per) { return per <= 2 ? S.h2 : Math.max(S.b, S.small * 1.2); }
  function geometryN(L, per, min) {
    var wide = arrange(L, per, L.S.b * 1.4);
    if (wide.cell >= min - 0.01) return wide;
    var narrow = arrange(L, per, L.S.b * 1.1);
    return narrow.cell > wide.cell ? narrow : wide;
  }
  function arrange(L, per, gapX) {
    var S = L.S, n = L.project.plan.size, best = null;
    var w = L.W - L.m.inside - L.m.outside, h = L.H - L.m.top - L.m.bottom - L.foot;
    var hs = slotHead(S, per), head = hs * 1.15 + S.b * 0.4, foot = S.small * 1.7, gapY = S.b * 1.2;
    for (var cols = 1; cols <= per; cols++) {
      var rows = Math.ceil(per / cols);
      if (cols * rows - per >= cols) continue;
      var slotW = (w - (cols - 1) * gapX) / cols, slotH = (h - (rows - 1) * gapY) / rows;
      var cell = Math.min(slotW / n, (slotH - head - foot) / n);
      if (!best || cell > best.cell + 0.01) best = { per: per, n: n, w: w, h: h, cols: cols, rows: rows, cell: cell, gridW: cell * n, slotW: slotW, gapX: gapX, gapY: gapY, hs: hs, head: head, foot: foot };
    }
    best.num = Math.max(KDP.MIN_FONT_PT, best.cell * NUM);
    return best;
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
  function noteSmall(pg, S, G) { pg.small(G.num, S.min); pg.meta.gridNum = G.num; }

  function puzzlePage(L, x) {
    var S = L.S, G = L.G, d = x.data;
    var pg = L.page('puzzle', 'Puzzle ' + x.no);
    pg.meta.puzzle = x.id; pg.meta.puzzles = [x.id];
    L.out.pages[x.id] = pg.num;
    puzzleHead(L, pg, x, pg.x0, pg.x1, pg.y0);
    var top = pg.y0 + headH(S), gx = pg.cx - G.gridW / 2;
    // the board sits a little above the middle of the room under the head
    top += Math.max(0, (pg.cb - refsH(S) - top - G.gridW) * 0.4);
    if (!d) {
      if (L.draft) placeholder(pg, S, gx, top, G.gridW, G.gridW, 'Puzzle ' + x.no, 'Click “Make the puzzles” in step 2. Every puzzle is made and checked by the app.');
      return;
    }
    noteSmall(pg, S, G);
    drawBoard(pg, gx, top, d, { cell: G.cell });
    pg.text(refsText(L, x), pg.x1, pg.cb - S.small * 0.2, S.small, 'sans', { align: 'right', ink: 0.8 });
    clip(pg, 'puzzle', x, { x: pg.x0, y: pg.y0, w: pg.w, h: top + G.gridW - pg.y0 });
  }

  /*
   * The puzzles of one page in their slots: rows of G.cols, a short last row centered, the spare
   * height shared out between the rows. Thin rules between the rows and between boards side by side.
   */
  function slotPage(L, chunk) {
    var S = L.S, G = L.G, n = chunk.length;
    var pg = L.page('puzzle', n > 1 ? 'Puzzles ' + chunk[0].no + '–' + chunk[n - 1].no : 'Puzzle ' + chunk[0].no);
    pg.meta.puzzle = chunk[0].id; pg.meta.puzzles = chunk.map(function (x) { return x.id; });
    var rows = Math.ceil(n / G.cols), slotH = G.head + G.gridW + G.foot;
    var spare = Math.max(0, G.h - G.rows * slotH - (G.rows - 1) * G.gapY), gapY = G.gapY + spare / (G.rows + 1);
    var y0 = pg.y0 + spare / (G.rows + 1) * 0.6;
    chunk.forEach(function (x, k) {
      var row = Math.floor(k / G.cols), col = k % G.cols, inRow = Math.min(G.cols, n - row * G.cols);
      var rowW = inRow * G.slotW + (inRow - 1) * G.gapX, sx = pg.cx - rowW / 2 + col * (G.slotW + G.gapX), sy = y0 + row * (slotH + gapY);
      if (row > 0 && col === 0) pg.line(pg.x0, sy - gapY / 2, pg.x1, sy - gapY / 2, 0.75, 0.35);
      // a thin rule between two boards side by side, so each reads as its own puzzle
      if (col > 0) pg.line(sx - G.gapX / 2, sy + G.head * 0.3, sx - G.gapX / 2, sy + G.head + G.gridW, 0.75, 0.35);
      L.out.pages[x.id] = pg.num;
      var gx = sx + (G.slotW - G.gridW) / 2, bx0 = Math.max(sx, gx - G.cell * 0.5), bx1 = Math.min(sx + G.slotW, gx + G.gridW + G.cell * 0.5);
      puzzleHead(L, pg, x, bx0, bx1, sy, G.hs);
      var gy = sy + G.head;
      if (!x.data) {
        if (L.draft) placeholder(pg, S, gx, gy, G.gridW, G.gridW, 'Puzzle ' + x.no, 'Make the puzzles in step 2.');
        return;
      }
      noteSmall(pg, S, G);
      drawBoard(pg, gx, gy, x.data, { cell: G.cell });
      pg.text(refsText(L, x), gx + G.gridW, gy + G.gridW + S.small * 1.35, S.small, 'sans', { align: 'right', ink: 0.8 });
      clip(pg, 'puzzle', x, { x: bx0, y: sy, w: bx1 - bx0, h: G.head + G.gridW });
    });
    return rows;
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
    pg.text(lv.label.toUpperCase() + ' CROSS MATH', pg.cx, y, S.small * 1.1, 'sans', { align: 'center', ls: 2.2 });
    y += S.b * 0.8;
    wrap(lv.help, S.b, 'serif', pg.w * 0.82).forEach(function (l) { y += S.lead; pg.text(l, pg.cx, y, S.b, 'serif', { align: 'center' }); });
    ornament(pg, pg.cx, y + S.b * 2.6, Math.min(90, pg.w * 0.3));
  }

  // ---------- front matter ----------

  /*
   * A small made-up board: 3 + 4 = 7 across the top, 3 × 2 = 6 down the left, 7 − 5 = 2 down the
   * right and 6 − 4 = 2 across the bottom. Used on the title page.
   */
  var MINI = { n: 5, eqs: [[0, 0, 0, '+'], [1, 0, 0, 'x'], [1, 0, 4, '-'], [0, 4, 0, '-']], vals: [], blank: [2, 14] };
  (function () { var v = MINI.vals; for (var i = 0; i < 25; i++) v.push(0); v[0] = 3; v[2] = 4; v[4] = 7; v[10] = 2; v[14] = 5; v[20] = 6; v[22] = 4; v[24] = 2; })();

  function titlePage(L) {
    var p = L.project, S = L.S;
    var pg = L.page('title', 'Title page');
    pg.folio = false;
    var title = P.bookTitle(p, L.draft), sub = P.bookSubtitle(p, L.draft);
    var y = pg.y0 + pg.H * 0.08;
    var t = fit(title, 'serifBold', pg.w * 0.9, Math.min(34, pg.w / 8.5), S.b * 1.3, 4, 'Cross Math');
    t.lines.forEach(function (l) { y += t.size * 1.1; pg.text(l, pg.cx, y, t.size, 'serifBold', { align: 'center' }); });
    if (sub) {
      y += S.b * 0.7;
      var ss = Math.max(S.b * 0.88, 11, S.min);
      fit(sub, 'serif', pg.w * 0.84, ss, ss, 6).lines.forEach(function (l) { y += ss * 1.38; pg.text(l, pg.cx, y, ss, 'serif', { align: 'center' }); });
    }
    var c = Math.min(pg.w * 0.09, 34), ay = Math.max(y + S.b * 3, pg.y0 + pg.H * 0.4);
    if (ay + c * 5 < pg.cb - S.b * 4) drawBoard(pg, pg.cx - c * 2.5, ay, MINI, { cell: c });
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

  /*
   * The worked example: 4 + ? = 9 across, and down from its empty square ? − 2 = ?.
   * Three stages: the start, the sum across solved, the sum down solved.
   */
  var EXAMPLE = { n: 5, eqs: [[0, 0, 0, '+'], [1, 0, 2, '-']], vals: [], blanks: [[2, 22], [22], []] };
  (function () { var v = EXAMPLE.vals; for (var i = 0; i < 25; i++) v.push(0); v[0] = 4; v[2] = 5; v[4] = 9; v[12] = 2; v[22] = 3; })();
  var EXAMPLE_TEXT = [
    'Two sums share the empty square where they cross. Start with the sum that has only one empty square: 4 + ? = 9.',
    '4 + 5 = 9, so write 5. That 5 is also the first number of the sum going down: 5 − 2 = ?.',
    '5 − 2 = 3, so write 3. Every sum is true: the puzzle is solved.'
  ];
  // The example board, cropped to the squares it uses (5 across, 5 down).
  function exampleBoard(pg, x, y, c, stage) {
    var d = { n: 5, eqs: EXAMPLE.eqs, vals: EXAMPLE.vals, blank: EXAMPLE.blanks[0] };
    drawBoard(pg, x, y, d, { cell: c });
    // the numbers written in so far, in bold
    var ns = Math.max(KDP.MIN_FONT_PT, c * NUM);
    EXAMPLE.blanks[0].forEach(function (i) {
      if (EXAMPLE.blanks[stage].indexOf(i) >= 0) return;
      pg.text(String(EXAMPLE.vals[i]), x + (i % 5) * c + c / 2, y + Math.floor(i / 5) * c + c / 2 + F.sansBold.capHeight * ns / 2, ns, 'sansBold', { align: 'center' });
    });
    return ns;
  }

  function howPage(L) {
    var p = L.project, S = L.S, pl = p.plan, refs = L.refs;
    L.page('how', 'How to Play', 'How to play');
    L.pg.items.length = 0; L.y = L.pg.y0;
    L.heading('', 'Welcome to Cross Math');
    var welcome = p.text.welcome.length ? p.text.welcome : P.WELCOME;
    welcome.forEach(function (t, i) { if (i) L.y += S.b * 0.5; L.para(P.countText(p, t, L.draft), 'serif', S.b, S.lead); });
    L.label('How to play');
    var b = [
      'Write a whole number in every white square so that every sum is true, across and down.',
      'Read each sum from left to right, or from top to bottom. Each sum has one sign only, so there is no order of operations to worry about.',
      'A number where two sums cross belongs to both of them.',
      'All numbers are whole numbers from 1 to ' + P.maxNumber(p) + ': no zero, no negative numbers, and every division comes out even.'
    ];
    b.push('Start with a sum that has only one empty square. Each number you find helps with the sums that cross it.');
    L.bullets(b);
    // the example: the same board three times, a step further each time
    var c = Math.min(Math.max(S.b * 1.9, S.large ? S.min / NUM : 0), L.pg.w / 9), bw = c * 5, gap = S.b * 1.4;
    var lines = EXAMPLE_TEXT.map(function (t) { return wrap(t, S.b, 'serif', L.pg.w - bw - gap); });
    var heights = lines.map(function (l) { return Math.max(bw + S.b * 0.9, l.length * S.lead + S.b * 0.6); });
    // the example stays in one piece: on the next page if it does not fit under the rules
    L.need(S.b * 3.1 + heights.reduce(function (x, y) { return x + y; }, 0));
    L.label('An example');
    L.y += S.b * 0.5;
    EXAMPLE_TEXT.forEach(function (t, i) {
      var h = heights[i];
      L.need(h);
      var ns = exampleBoard(L.pg, L.pg.x0, L.y, c, i);
      L.pg.small(ns, S.min);
      var ty = L.y + Math.max(0, (bw - lines[i].length * S.lead) / 2);
      lines[i].forEach(function (l) { ty += S.lead; L.pg.text(l, L.pg.x0 + bw + gap, ty - S.lead * 0.26, S.b, 'serif'); });
      L.y += h;
    });
    var more = [];
    if (refs.solutions) more.push('The solutions start on page ' + refs.solutions + '. Every puzzle has one answer only, and it can be found one sure step at a time: no guessing needed.');
    more.forEach(function (t) { L.y += S.b * 0.4; L.para(t, 'serif', S.b, S.lead); });
    if (pl.level === 'mixed') {
      L.label('Three levels');
      L.bullets(X.LEVELS.map(function (lv) { return lv.label + ': ' + lv.help.charAt(0).toLowerCase() + lv.help.slice(1); }));
      L.y += S.b * 0.4;
      L.para('Within each level, the puzzles get a little harder as you go.', 'serif', S.b, S.lead);
    } else {
      L.y += S.b * 0.4;
      L.para('The puzzles get a little harder as you go.', 'serif', S.b, S.lead);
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
      if (cell * SOL < min - 0.01 && !(cols === 1 && rows === 1)) continue;
      var per = cols * rows, b = by[per];
      if (!b || cell > b.cell) by[per] = { cols: cols, rows: rows, per: per, cell: Math.min(cell, 30), lab: lab, gx: gx, gy: gy };
    }
    return Object.keys(by).map(Number).sort(function (a, b) { return a - b; }).map(function (k) { return by[k]; });
  }
  function solutionGrid(L) {
    var opts = solutionOptions(L), want = +L.project.book.solPer || 0, best = opts[opts.length - 1];
    if (want) best = opts.filter(function (o) { return o.per <= want; }).pop() || opts[0];
    return Object.assign({}, best, { options: opts.map(function (o) { return o.per; }), most: opts[opts.length - 1].per });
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
    return { W: L.W, H: L.H, pages: L.pages, m: L.m, S: L.S, G: L.G, per: L.G.per, minCell: L.min, fits: L.fits, options: L.options.map(function (g) { return { per: g.per, cell: g.cell }; }), refs: out, front: front, sections: sections, sol: solutionGrid(L) };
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

  CX.layout = { PRINT: PRINT, SOL_MIN: SOL_MIN, MIN_CELL: MIN_CELL, MAX_PER: MAX_PER, layoutBook: layoutBook, wrap: wrap, fit: fit, sizes: sizes, drawBoard: drawBoard, MINI: MINI };
})(typeof window !== 'undefined' ? window : globalThis);
