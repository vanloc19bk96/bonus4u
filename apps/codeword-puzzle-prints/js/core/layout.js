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
 * the text, the numbers in the squares, the number key and the letter list are at least its text
 * size wherever the squares are big enough; a page where they cannot be notes it (pg.meta.small)
 * and the checklist says so. The solutions are printed smaller on purpose (SOL_MIN).
 *
 * A puzzle page: its number and level, the grid (every white square with its number in the top
 * left corner, the starter letters printed in), the number key (one box per number, the starter
 * letters filled in) and the letters the puzzle uses, to cross off. Every grid of a book has the
 * same size, so the pages look alike.
 *
 * Book order: title, copyright, welcome and how to play with an example, the puzzle log, the
 * puzzles (a divider before each level in a mixed book), hints, solutions and the closing note.
 * Page numbers that point forward come from the previous pass.
 */
(function (root) {
  'use strict';
  var CX = root.CX = root.CX || {};
  var KDP = CX.kdp, P = CX.plan, M = CX.make;
  var PT = 72;
  var F = null;

  var PRINT = {
    regular: { base: 12, label: 'Regular (12 pt text)' },
    large: { base: 16, label: 'Large print (16 pt text)' }
  };
  // The smallest letters in the solutions: regular books, large print books.
  var SOL_MIN = { regular: 7.5, large: 11 };

  var KEY_COLS = 13;        // boxes in a row of the number key and the letter list (fewer on small large print pages)
  var KEY_H = 1.3;          // a key box: its height as a share of its width (number band + letter)
  var ALPHA_H = 0.8;        // a letter box of the letter list
  var NUM = 0.28;           // a number in a square, as a share of the square
  var NUM_MAX = 0.45;       // the most a number may take of the square (room left to write the letter)
  var GIVEN = 0.52;         // a starter letter in a square
  var MIN_CELL = 16;        // the smallest square that still takes a number and a written letter
  var SOL = 0.62;           // a letter in a solution grid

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

  // A strip of five grid squares, one of them black, between two rules: the ornament of the book.
  function ornament(pg, cx, y, half) {
    var s = Math.min(11, half / 4.5), w = 5 * s, x = cx - w / 2;
    for (var i = 0; i < 5; i++) {
      if (i === 1 || i === 3) pg.fill(x + i * s, y - s / 2, s, s, i === 1 ? 0.85 : 0.35);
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
    this.out = { sol: {}, hint: {}, pages: {} };
    this.W = t.w * PT; this.H = t.h * PT;
    var m = KDP.margins(pages);
    this.m = { inside: m.inside * PT, outside: m.outside * PT, top: m.top * PT, bottom: m.bottom * PT };
    this.safe = { inside: m.safe.inside * PT, outside: m.safe.outside * PT, top: m.safe.top * PT, bottom: m.safe.bottom * PT };
    this.S = printSizes(project);
    this.foot = this.S.folio + 12;
    this.pages = [];
    this.flow = null;
    this.pg = null; this.y = 0;
    // two puzzles a page when asked for and the squares stay big enough (never in large print)
    var g2 = this.S.large ? null : geometry2(this);
    this.twoFits = !!g2 && g2.cell >= MIN_CELL;
    this.G = project.book.perPage === 2 && this.twoFits ? g2 : geometry(this);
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
  Layout.prototype.placeholder = function (title, note, h) {
    var S = this.S;
    this.need(h);
    placeholder(this.pg, S, this.pg.x0, this.y + S.b * 0.4, this.pg.w, h - S.b * 0.8, title, note);
    this.y += h;
  };

  // ---------- the puzzle page ----------

  // The head of a puzzle page: its title line and the gap under it.
  function headH(S) { return S.h2 * 1.25 + S.b * 0.8; }
  function refsH(S) { return S.small * 1.8; }
  function labelSize(S) { return Math.max(8, S.small, S.b * 0.8) * 1.05; }

  /*
   * The grid size of the book: as big as the page allows with the number key and the letter list
   * (two rows each, the most a puzzle needs) under it. Every page of the book uses it.
   */
  function geometry(L) {
    var S = L.S, n = L.project.plan.size, big = S.large;
    var w = L.W - L.m.inside - L.m.outside, h = L.H - L.m.top - L.m.bottom - L.foot - headH(S) - refsH(S);
    var gap1 = S.b * 1.1, gap2 = S.b * 0.7;
    /*
     * A small page in large print leaves little room for the grid. Tried in turn: the key and the
     * letter list at the text size; the key alone (no letter list); the key at the regular size.
     * The first that gives squares of MIN_CELL or more is used (the last one otherwise).
     */
    var tries = big ? [{ big: true, alpha: true }, { big: true, alpha: false }, { big: false, alpha: false }] : [{ big: false, alpha: true }, { big: false, alpha: false }];
    var g = null;
    for (var t = 0; t < tries.length; t++) {
      g = measure(tries[t]);
      if (g.cell >= MIN_CELL) break;
    }
    return g;
    function measure(o) {
      // a key box is as wide as the page allows, and wide enough for "26" at the key's number size
      var keyNum = o.big ? S.min : Math.max(7, Math.min((w / KEY_COLS) * 0.36, S.b * 0.9));
      var cols = Math.max(7, Math.min(KEY_COLS, Math.floor(w / (keyNum * 1.6)))), kc = w / cols, rows = Math.ceil(26 / cols);
      var band = Math.max(keyNum * 1.35, kc * 0.36);
      var keyBoxH = Math.max(kc * KEY_H, band + (o.big ? S.min / 0.7 : kc * 0.8));
      var ah = o.alpha ? Math.max(kc * ALPHA_H, o.big ? S.min / 0.62 : 0) : 0;
      var keyH = rows * keyBoxH, alphaH = rows * ah;
      var gridW = Math.min(w, h - keyH - alphaH - gap1 - (o.alpha ? gap2 : 0) - S.b * 0.4);
      var cell = gridW / n;
      // the numbers in the squares: as big as the square allows, up to the text size in large print
      var num = big ? Math.min(cell * NUM_MAX, Math.max(cell * NUM, S.min)) : cell * NUM;
      num = Math.max(KDP.MIN_FONT_PT, num);
      return { n: n, w: w, cell: cell, gridW: cell * n, cols: cols, rows: rows, kc: kc, band: band, keyBoxH: keyBoxH, ah: ah, alpha: o.alpha, keyH: keyH, alphaH: alphaH, gap1: gap1, gap2: gap2, num: num, keyNum: keyNum };
    }
  }

  /*
   * Two puzzles a page: each in half the page, the number key (two columns, 1-13 and 14-26) and
   * the letter list (two columns) in boxes beside the grid, a row of each as tall as the grid / 13.
   * A narrow page leaves out the letter list first. Too small squares (MIN_CELL): not offered.
   */
  var SIDE_ROWS = 13, SIDE_KEY = 1.7, SIDE_ALPHA = 0.95, SIDE_AGAP = 0.35;
  function twoHeadH(S) { return S.h2 * 1.2 + S.b * 0.7; }
  function geometry2(L) {
    var S = L.S, n = L.project.plan.size;
    var w = L.W - L.m.inside - L.m.outside, mid = S.b * 1.8;
    var slotH = (L.H - L.m.top - L.m.bottom - L.foot - mid) / 2, hMax = slotH - twoHeadH(S) - refsH(S);
    function measure(alpha) {
      var units = 2 * SIDE_KEY + (alpha ? SIDE_AGAP + 2 * SIDE_ALPHA : 0), gap = S.b * 1.1;
      var gridW = Math.min(hMax, (w - gap) / (1 + units / SIDE_ROWS)), row = gridW / SIDE_ROWS, cell = gridW / n;
      return {
        two: true, n: n, w: w, cell: cell, gridW: gridW, row: row, kw: row * SIDE_KEY, aw: row * SIDE_ALPHA, agap: row * SIDE_AGAP,
        gap: gap, alpha: alpha, slotH: slotH, mid: mid, panelW: row * units,
        num: Math.max(KDP.MIN_FONT_PT, cell * NUM), keyNum: Math.max(KDP.MIN_FONT_PT, Math.min(row * 0.42, S.b * 0.9))
      };
    }
    var g = measure(true);
    return g.cell >= MIN_CELL ? g : measure(false);
  }

  // The key and the letter list beside a grid (two a page).
  function drawSideKey(pg, x, y, d, G) {
    var K = d.key.length, row = G.row, kw = G.kw, nw = kw * 0.45, given = {}, startL = {};
    (d.given || []).forEach(function (g) { given[g] = 1; startL[d.key[g - 1]] = 1; });
    var ls = row * 0.58, ns = G.keyNum;
    for (var i = 0; i < K; i++) {
      var bx = x + Math.floor(i / SIDE_ROWS) * kw, by = y + (i % SIDE_ROWS) * row;
      pg.fill(bx, by, nw, row, 0.12);
      pg.box(bx, by, kw, row, 0.9);
      pg.line(bx + nw, by, bx + nw, by + row, 0.75);
      pg.text(String(i + 1), bx + nw / 2, by + row / 2 + F.sans.capHeight * ns / 2, ns, 'sans', { align: 'center' });
      if (given[i + 1]) pg.text(d.key[i], bx + nw + (kw - nw) / 2, by + row / 2 + F.sansBold.capHeight * ls / 2, ls, 'sansBold', { align: 'center' });
    }
    if (!G.alpha) return;
    var ax = x + 2 * kw + G.agap, as = Math.min(row * 0.55, G.aw * 0.62);
    d.key.split('').sort().forEach(function (l, j) {
      var bx = ax + Math.floor(j / SIDE_ROWS) * G.aw, by = y + (j % SIDE_ROWS) * row;
      pg.box(bx, by, G.aw, row, 0.75, 0.75);
      pg.text(l, bx + G.aw / 2, by + row / 2 + F.sans.capHeight * as / 2, as, 'sans', { align: 'center' });
      if (startL[l]) pg.line(bx + G.aw * 0.2, by + row * 0.8, bx + G.aw * 0.8, by + row * 0.2, 1.1, 0.75);
    });
  }

  /*
   * A grid. d: the puzzle; o: { solved (every letter, no numbers), show (starter letters), cell,
   * num (number size), letter (letter size) }.
   */
  function drawGrid(pg, x, y, d, o) {
    var n = d.n, c = o.cell, nums = P.numbers(d), given = {}, line = Math.max(0.75, Math.min(1.1, c * 0.035));
    (d.given || []).forEach(function (g) { given[g] = d.key[g - 1]; });
    for (var r = 0; r < n; r++) for (var k = 0; k < n; k++) {
      var i = r * n + k, cx = x + k * c, cy = y + r * c;
      if (d.rows[i] === '#') { pg.fill(cx, cy, c, c); continue; }
      if (o.solved) {
        pg.text(d.rows[i], cx + c / 2, cy + c / 2 + F.sans.capHeight * o.letter / 2, o.letter, 'sans', { align: 'center' });
        continue;
      }
      pg.text(String(nums[i]), cx + c * 0.08, cy + c * 0.07 + F.sans.capHeight * o.num, o.num, 'sans');
      if (o.show && given[nums[i]]) {
        var ls = o.letter;
        pg.text(given[nums[i]], cx + c * 0.57, cy + c * 0.9, ls, 'sansBold', { align: 'center' });
      }
    }
    // the lines on top of the squares: the inner ones, then the frame
    for (var j = 1; j < n; j++) {
      pg.line(x + j * c, y, x + j * c, y + n * c, line);
      pg.line(x, y + j * c, x + n * c, y + j * c, line);
    }
    pg.box(x, y, n * c, n * c, line * 1.8);
  }

  /*
   * The number key: a box per number (1 to K), its number in a band on top and room for the
   * letter under it; starter letters printed in. Then the letters the puzzle uses, to cross off.
   */
  function drawKey(pg, x, y, d, G, S, show) {
    var K = d.key.length, kc = G.kc, cols = G.cols, rows = Math.ceil(K / cols), band = G.band, bh = G.keyBoxH;
    var given = {};
    (d.given || []).forEach(function (g) { given[g] = 1; });
    var ls = Math.min(kc * 0.62, (bh - band) * 0.72);
    pg.small(ls, S.min);
    for (var i = 0; i < K; i++) {
      var col = i % cols, row = Math.floor(i / cols), bx = x + col * kc, by = y + row * bh;
      pg.fill(bx, by, kc, band, 0.12);
      pg.box(bx, by, kc, bh, 0.9);
      pg.line(bx, by + band, bx + kc, by + band, 0.75);
      pg.text(String(i + 1), bx + kc / 2, by + band / 2 + F.sans.capHeight * G.keyNum / 2, G.keyNum, 'sans', { align: 'center' });
      if (show !== false && given[i + 1]) pg.text(d.key[i], bx + kc / 2, by + band + (bh - band) / 2 + F.sansBold.capHeight * ls / 2, ls, 'sansBold', { align: 'center' });
    }
    pg.small(G.keyNum, S.min);
    if (!G.alpha) return y + rows * bh;
    var y2 = y + rows * bh + G.gap2;
    // the letters used, in A to Z order; the starters crossed off already
    var letters = d.key.split('').sort(), startL = {};
    (d.given || []).forEach(function (g) { startL[d.key[g - 1]] = 1; });
    var ah = G.ah, as = Math.min(ah * 0.62, kc * 0.62);
    pg.small(as, S.min);
    letters.forEach(function (l, i) {
      var col = i % cols, row = Math.floor(i / cols), bx = x + col * kc, by = y2 + row * ah;
      pg.box(bx, by, kc, ah, 0.75, 0.75);
      pg.text(l, bx + kc / 2, by + ah / 2 + F.sans.capHeight * as / 2, as, 'sans', { align: 'center' });
      if (startL[l]) pg.line(bx + kc * 0.2, by + ah * 0.8, bx + kc * 0.8, by + ah * 0.2, 1.1, 0.75);
    });
    return y2 + Math.ceil(letters.length / cols) * ah;
  }

  // A puzzle's head between x0 and x1: its level on the left, its number centered, stars on the right.
  function puzzleHead(L, pg, x, x0, x1, top) {
    var S = L.S, d = x.data, lvl = d ? M.level(d.level) : M.level(P.levelOf(L.project, x));
    var ty = top + S.h2, ls = labelSize(S);
    pg.text('Puzzle ' + x.no, (x0 + x1) / 2, ty, S.h2, 'serifBold', { align: 'center' });
    pg.text(lvl.label.toUpperCase(), x0, ty - (S.h2 - S.small) * 0.15, S.small, 'sans', { ls: 1.8 });
    if (L.project.plan.stars) stars(pg, x1, ty - (S.h2 - ls) * 0.15, lvl.stars, ls);
  }
  function refsText(L, x) {
    var refs = [], sol = L.refs.sol && L.refs.sol[x.id], hint = L.refs.hint && L.refs.hint[x.id];
    if (hint) refs.push('Hint: page ' + hint);
    refs.push(sol ? 'Solution: page ' + sol : 'Solutions at the back');
    return refs.join('   ·   ');
  }
  function givenSize(S, G) { return Math.max(KDP.MIN_FONT_PT, G.cell * GIVEN, S.large ? Math.min(S.min, G.cell * 0.6) : 0); }
  // Where a puzzle or a solution sits on its page, for the pictures of single puzzles (PNG).
  function clip(pg, kind, x, box) { (pg.meta.clips = pg.meta.clips || []).push({ kind: kind, id: x.id, no: x.no, x: r2(box.x), y: r2(box.y), w: r2(box.w), h: r2(box.h) }); }

  function puzzlePage(L, x) {
    var p = L.project, S = L.S, G = L.G, pl = p.plan, d = x.data;
    var pg = L.page('puzzle', 'Puzzle ' + x.no);
    pg.meta.puzzle = x.id; pg.meta.puzzles = [x.id];
    L.out.pages[x.id] = pg.num;
    puzzleHead(L, pg, x, pg.x0, pg.x1, pg.y0);
    var top = pg.y0 + headH(S), gx = pg.cx - G.gridW / 2;
    var keyW = G.kc * G.cols, kx = pg.cx - keyW / 2;
    if (!d) {
      if (!L.draft) return;
      placeholder(pg, S, gx, top, G.gridW, G.gridW, 'Puzzle ' + x.no, 'Click “Make the puzzles” in step 2. Every puzzle is made and checked by the app.');
      return;
    }
    var given = givenSize(S, G);
    if (pl.show) pg.small(given, S.min);
    if (!G.alpha) pg.meta.noAlpha = true;
    pg.meta.gridNum = G.num;
    drawGrid(pg, gx, top, d, { cell: G.cell, num: G.num, letter: given, show: pl.show });
    var bottom = drawKey(pg, kx, top + G.gridW + G.gap1, d, G, S, true);
    pg.text(refsText(L, x), pg.x1, pg.cb - S.small * 0.2, S.small, 'sans', { align: 'right', ink: 0.8 });
    clip(pg, 'puzzle', x, { x: pg.x0, y: pg.y0, w: pg.w, h: bottom - pg.y0 });
  }

  // One of two puzzles on a page: k = 0 (top half) or 1 (bottom half).
  function puzzleSlot(L, pg, x, k) {
    var p = L.project, S = L.S, G = L.G, pl = p.plan, d = x.data;
    var top = pg.y0 + k * (G.slotH + G.mid);
    if (k === 0) { pg.meta.puzzle = x.id; pg.meta.puzzles = []; pg.label = 'Puzzle ' + x.no; }
    else { pg.label = 'Puzzles ' + pg.label.replace(/^Puzzle /, '') + '–' + x.no; pg.line(pg.x0, top - G.mid / 2, pg.x1, top - G.mid / 2, 0.75, 0.35); }
    pg.meta.puzzles.push(x.id);
    L.out.pages[x.id] = pg.num;
    var groupW = G.panelW + G.gap + G.gridW, px = pg.cx - groupW / 2, gx = px + G.panelW + G.gap, gy = top + twoHeadH(S);
    puzzleHead(L, pg, x, px, px + groupW, top);
    if (!d) {
      if (L.draft) placeholder(pg, S, px, gy, groupW, G.gridW, 'Puzzle ' + x.no, 'Click “Make the puzzles” in step 2. Every puzzle is made and checked by the app.');
      return;
    }
    if (!G.alpha) pg.meta.noAlpha = true;
    pg.meta.gridNum = G.num;
    drawGrid(pg, gx, gy, d, { cell: G.cell, num: G.num, letter: givenSize(S, G), show: pl.show });
    drawSideKey(pg, px, gy, d, G);
    pg.text(refsText(L, x), px + groupW, gy + G.gridW + S.small * 1.5, S.small, 'sans', { align: 'right', ink: 0.8 });
    clip(pg, 'puzzle', x, { x: px, y: top, w: groupW, h: gy + G.gridW - top });
  }

  // The puzzles in order; two a page keeps each level on its own pages (a level divider between).
  function puzzlePages(L, list) {
    var p = L.project, mixed = p.plan.level === 'mixed', prev = '', pg = null, k = 0;
    list.forEach(function (x) {
      var lvl = x.data ? x.data.level : P.levelOf(p, x), fresh = mixed && lvl !== prev;
      if (fresh) levelPage(L, lvl);
      prev = lvl;
      if (!L.G.two) { puzzlePage(L, x); return; }
      if (fresh || !pg || k === 2) { pg = L.page('puzzle', 'Puzzle ' + x.no); k = 0; }
      puzzleSlot(L, pg, x, k++);
    });
  }

  function levelPage(L, id) {
    var S = L.S, lv = M.level(id), pg = L.page('level', lv.section);
    var y = pg.y0 + pg.H * 0.26;
    stars(pg, pg.cx + S.h1 * 1.8, y, lv.stars, S.h1 * 1.05);
    y += S.b * 2;
    var t = fit(lv.section, 'serifBold', pg.w * 0.9, S.h1 * 1.5, S.b * 1.2, 2);
    t.lines.forEach(function (l) { y += t.size * 1.1; pg.text(l, pg.cx, y, t.size, 'serifBold', { align: 'center' }); });
    y += S.b * 1.6;
    pg.text(lv.label.toUpperCase() + ' CODEWORDS', pg.cx, y, S.small * 1.1, 'sans', { align: 'center', ls: 2.2 });
    y += S.b * 0.8;
    wrap(lv.help, S.b, 'serif', pg.w * 0.82).forEach(function (l) { y += S.lead; pg.text(l, pg.cx, y, S.b, 'serif', { align: 'center' }); });
    ornament(pg, pg.cx, y + S.b * 2.6, Math.min(90, pg.w * 0.3));
  }

  // ---------- front matter ----------

  // A small made-up grid for the title page: squares, a few black, a few numbers and letters.
  var TITLE_ART = ['C O D E #', 'O # # A #', 'D E C O Y', 'E # O # E', '# # D O S'];
  function titleArt(pg, cx, y, c) {
    var rows = TITLE_ART.map(function (r) { return r.split(' '); }), n = rows.length, x = cx - n * c / 2;
    var shown = { '0,0': 1, '2,2': 1, '4,4': 1 }, nums = { C: 4, O: 1, D: 9, E: 2, A: 7, Y: 5, S: 3 };
    for (var r = 0; r < n; r++) for (var k = 0; k < n; k++) {
      var ch = rows[r][k], bx = x + k * c, by = y + r * c;
      if (ch === '#') { pg.fill(bx, by, c, c, 0.8); continue; }
      var ns = Math.max(7, c * 0.26);
      pg.text(String(nums[ch]), bx + c * 0.08, by + c * 0.07 + F.sans.capHeight * ns, ns, 'sans', { ink: 0.7 });
      if (shown[r + ',' + k]) pg.text(ch, bx + c * 0.56, by + c * 0.86, c * 0.56, 'sansBold', { align: 'center' });
    }
    for (var j = 0; j <= n; j++) { pg.line(x + j * c, y, x + j * c, y + n * c, 1, 0.8); pg.line(x, y + j * c, x + n * c, y + j * c, 1, 0.8); }
    return n * c;
  }

  function titlePage(L) {
    var p = L.project, S = L.S;
    var pg = L.page('title', 'Title page');
    pg.folio = false;
    var title = P.bookTitle(p, L.draft), sub = P.bookSubtitle(p, L.draft);
    var y = pg.y0 + pg.H * 0.08;
    var t = fit(title, 'serifBold', pg.w * 0.9, Math.min(34, pg.w / 8.5), S.b * 1.3, 4, 'Codeword');
    t.lines.forEach(function (l) { y += t.size * 1.1; pg.text(l, pg.cx, y, t.size, 'serifBold', { align: 'center' }); });
    if (sub) {
      y += S.b * 0.7;
      var ss = Math.max(S.b * 0.88, 11, S.min);
      fit(sub, 'serif', pg.w * 0.84, ss, ss, 6).lines.forEach(function (l) { y += ss * 1.38; pg.text(l, pg.cx, y, ss, 'serif', { align: 'center' }); });
    }
    var c = Math.min(pg.w * 0.09, 32), ay = Math.max(y + S.b * 3, pg.y0 + pg.H * 0.4);
    if (ay + c * 5 < pg.cb - S.b * 4) titleArt(pg, pg.cx, ay, c);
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
    lines.forEach(function (l) { y += lead; if (l) pg.text(l, pg.cx, y - lead * 0.3, size, 'serif', { align: 'center' }); });
  }

  /*
   * The worked example: one word, 14 5 5 20, in three stages. 5 = E is given (?EE?), a crossing
   * word gives 20 = T (?EET), another gives 14 = F: FEET.
   */
  var EXAMPLE = { nums: [14, 5, 5, 20], word: 'FEET', stages: [[1, 2], [1, 2, 3], [0, 1, 2, 3]] };
  var EXAMPLE_TEXT = [
    'You know that 5 is E: the word reads ?EE?. It could be BEEF, DEER, FEET, MEET, SEED…',
    'A word crossing the last square gives you 20 = T: ?EET. Now only BEET, FEET and MEET fit.',
    'Another crossing word gives you 14 = F: the word is FEET. Write F in every square numbered 14.'
  ];
  function exampleRow(pg, x, y, c, show, S) {
    var num = Math.max(c * 0.28, S.large ? Math.min(S.min, c * NUM_MAX) : 7), ls = c * 0.56;
    EXAMPLE.nums.forEach(function (n, i) {
      var bx = x + i * c;
      pg.box(bx, y, c, c, 1);
      pg.text(String(n), bx + c * 0.08, y + c * 0.07 + F.sans.capHeight * num, num, 'sans');
      if (show.indexOf(i) >= 0) pg.text(EXAMPLE.word[i], bx + c * 0.56, y + c * 0.86, ls, 'sansBold', { align: 'center' });
    });
    pg.small(num, S.min);
  }

  function howPage(L) {
    var p = L.project, S = L.S, pl = p.plan, refs = L.refs;
    L.page('how', 'How to Play', 'How to play');
    L.pg.items.length = 0; L.y = L.pg.y0;
    L.heading('', 'Welcome to Codewords');
    var welcome = p.text.welcome.length ? p.text.welcome : P.WELCOME;
    welcome.forEach(function (t, i) { if (i) L.y += S.b * 0.5; L.para(P.countText(p, t, L.draft), 'serif', S.b, S.lead); });
    L.label('How to play');
    var b = [
      'Every square has a number, and every number stands for one letter of the alphabet. The same number is always the same letter, and no two numbers share a letter.',
      'Some letters are given to start you off. Write each one in every square with its number, and in the number key under the grid.',
      'Look for words you can guess from the letters you have. Each letter you find goes into every square with its number, and helps with the words that cross it.',
      'Cross each letter off the list under the key as you use it. Every word in the grid is a real English word, read across or down.'
    ];
    L.bullets(b);
    // the example: the same word three times, a step further each time
    var c = Math.min(S.b * 2.6, L.pg.w / 9), rowH = c + S.b * 0.9;
    var lines = EXAMPLE_TEXT.map(function (t) { return wrap(t, S.b, 'serif', L.pg.w - c * 4 - S.b * 1.4); });
    var heights = lines.map(function (l) { return Math.max(rowH, l.length * S.lead + S.b * 0.6); });
    // the label stays with the first stage; each stage keeps its squares and words together
    L.need(S.b * 2.6 + heights[0]);
    L.label('An example');
    L.y += S.b * 0.5;
    EXAMPLE.stages.forEach(function (st, i) {
      var h = heights[i];
      L.need(h);
      exampleRow(L.pg, L.pg.x0, L.y, c, st, S);
      var ty = L.y + Math.max(0, (c - lines[i].length * S.lead) / 2);
      lines[i].forEach(function (l) { ty += S.lead; L.pg.text(l, L.pg.x0 + c * 4 + S.b * 1.4, ty - S.lead * 0.26, S.b, 'serif'); });
      L.y += h;
    });
    var more = [];
    if (pl.hints && refs.hints) more.push('Stuck? The hints start on page ' + refs.hints + ': they give two more letters for every puzzle.');
    if (refs.solutions) more.push('The solutions start on page ' + refs.solutions + '. Every puzzle has one answer only.');
    more.forEach(function (t) { L.y += S.b * 0.4; L.para(t, 'serif', S.b, S.lead); });
    if (pl.level === 'mixed') {
      L.label('Three levels');
      L.bullets(M.LEVELS.map(function (lv) { return lv.label + ': ' + lv.help.charAt(0).toLowerCase() + lv.help.slice(1); }));
    }
  }

  // Tick off the puzzles as they are solved.
  function logPage(L, list) {
    var S = L.S;
    L.page('log', 'Puzzle Log', 'Puzzle log');
    L.pg.items.length = 0; L.y = L.pg.y0;
    L.heading('', 'Puzzle Log', 'Tick off each codeword as you crack it.', 'left');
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

  // ---------- hints: two more letters for every puzzle ----------
  function hintsSection(L, list) {
    var S = L.S, ready = list.filter(function (x) { return x.data; });
    if (!ready.length) return;
    L.page('hints', 'Hints', 'Hints');
    L.pg.items.length = 0; L.y = L.pg.y0;
    L.heading('', 'Hints', 'Two more letters for every puzzle. Write them in, then carry on.', 'left');
    var size = Math.max(9, S.b * 0.9, S.min), lead = size * 1.65, nw = wid(String(ready[ready.length - 1].no), size, 'sansBold') + size * 0.8;
    var ew = nw + wid('00 = W   00 = W', size, 'sans') + size * 1.8, cols = Math.max(1, Math.min(4, Math.floor((L.pg.w + size * 1.8) / ew))), cw = L.pg.w / cols;
    for (var i = 0; i < ready.length; i += cols) {
      L.need(lead);
      var pg = L.pg;
      for (var c = 0; c < cols && i + c < ready.length; c++) {
        var x = ready[i + c], px = pg.x0 + c * cw;
        L.out.hint[x.id] = pg.num;
        pg.text(String(x.no), px + nw - size * 0.8, L.y + lead * 0.7, size, 'sansBold', { align: 'right' });
        var h = P.hintNumbers(x.data, 2).map(function (n) { return n + ' = ' + x.data.key[n - 1]; }).join('   ');
        pg.text(h, px + nw, L.y + lead * 0.7, size, 'sans');
      }
      L.y += lead;
    }
  }

  // ---------- solutions: solved grids, as many a page as keep the letters readable ----------
  /*
   * Every number of solutions a page that keeps the letters readable (SOL_MIN), each with its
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
    var g = solutionGrid(L), n = L.project.plan.size, size = g.cell * n, letter = g.cell * SOL;
    for (var i = 0; i < ready.length; i += g.per) {
      var pg = L.page('solutions', 'Solutions', 'Solutions');
      var top = L.y, slotW = (pg.w - (g.cols - 1) * g.gx) / g.cols, slotH = size + g.lab;
      // the block of grids sits centered under the head
      var blockH = g.rows * slotH + (g.rows - 1) * g.gy, y0 = top + Math.max(0, (pg.cb - top - blockH) / 2 * 0.35);
      ready.slice(i, i + g.per).forEach(function (x, j) {
        var col = j % g.cols, row = Math.floor(j / g.cols);
        var sx = pg.x0 + col * (slotW + g.gx) + (slotW - size) / 2, sy = y0 + row * (slotH + g.gy);
        L.out.sol[x.id] = pg.num;
        var ls = labelSize(S);
        pg.text('Puzzle ' + x.no, sx, sy + ls, ls, 'sansBold');
        drawGrid(pg, sx, sy + g.lab, x.data, { cell: g.cell, solved: true, letter: letter });
        clip(pg, 'solution', x, { x: sx, y: sy, w: size, h: g.lab + size });
      });
    }
  }

  function closingPage(L) {
    var p = L.project, S = L.S;
    L.page('closing', 'Well Done', 'Well done');
    L.pg.items.length = 0; L.y = L.pg.y0;
    L.heading('', 'Code Cracked!');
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
    var L = new Layout(project, pageGuess, draft, refs);
    // the preview shows every puzzle, a box for the ones still to make; the print only the made ones
    var out = L.out, sections = [], pl = project.plan;
    var list = draft ? P.puzzles(project).map(function (x) { return { id: x.id, no: x.no, index: x.index, data: P.status(project, x) === 'ok' ? project.puzzles[x.id] : null }; }) : P.printed(project);
    titlePage(L);
    copyrightPage(L);
    var front = [{ page: 1, title: 'Title page' }];
    sections.push({ page: L.pages.length + 1, title: 'How to Play' });
    howPage(L);
    if (pl.log) { sections.push({ page: L.pages.length + 1, title: 'Puzzle Log' }); logPage(L, list); }
    sections.push({ page: L.pages.length + 1, title: 'The Puzzles' });
    puzzlePages(L, list);
    var ready = list.some(function (x) { return x.data; });
    if (pl.hints && ready) {
      out.hints = L.pages.length + 1;
      sections.push({ page: out.hints, title: 'Hints' });
      hintsSection(L, list);
    }
    if (ready) {
      out.solutions = L.pages.length + 1;
      sections.push({ page: out.solutions, title: 'Solutions' });
      solutions(L, list);
    }
    sections.push({ page: L.pages.length + 1, title: 'Code Cracked' });
    closingPage(L);
    folios(L);
    return { W: L.W, H: L.H, pages: L.pages, m: L.m, S: L.S, G: L.G, two: !!L.G.two, twoFits: L.twoFits, refs: out, front: front, sections: sections, sol: solutionGrid(L) };
  }

  function refsKey(r) { return JSON.stringify({ sol: r.sol, hint: r.hint, hints: r.hints, solutions: r.solutions }); }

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

  CX.layout = { PRINT: PRINT, SOL_MIN: SOL_MIN, layoutBook: layoutBook, wrap: wrap, fit: fit, sizes: sizes, drawGrid: drawGrid, geometry: geometry };
})(typeof window !== 'undefined' ? window : globalThis);
