/*
 * Page layout: turns the project into pages of simple drawing items, measured with the real font
 * metrics, so the SVG preview and the PDF place every word identically.
 *
 * Items (lengths in points, y down):
 *   { t:'text', x, y, str, font, size, ink?, ls? }
 *   { t:'line', x1, y1, x2, y2, w, ink?, dash? }
 *   { t:'rect', x, y, w, h, mode:'fill'|'stroke', ink?, lw?, dash? }
 *   { t:'ellipse', cx, cy, rx, ry, mode, ink?, lw? }
 *   { t:'poly', pts:[x,y,...], closed, mode, ink?, lw? }
 * ink is the gray level (1 = black, default). Nothing is lighter than 10% gray, no line is thinner
 * than 0.75 pt and no text is smaller than 7 pt: the KDP rules. A large print book goes further:
 * no text is smaller than its text size (S.min), letters in the squares and clues included, unless
 * a clue cannot fit its row at that size; the checklist then says so.
 *
 * A ladder is a column of letter squares between two rails: the start word on top, the end word at
 * the bottom, empty rows between. Every ladder of a book has the same square size, so the pages
 * look alike.
 *
 * Book order: title, copyright, welcome and how to play with a worked example, the puzzle log, the
 * ladders (a divider before each level in a mixed book), hints, solutions and the closing note.
 * Page numbers that point forward come from the previous pass.
 */
(function (root) {
  'use strict';
  var CX = root.CX = root.CX || {};
  var KDP = CX.kdp, P = CX.plan;
  var PT = 72;
  var F = null;

  var PRINT = {
    regular: { base: 12, label: 'Regular (12 pt text)' },
    large: { base: 14, label: 'Easy to read (14 pt text)' },
    xl: { base: 16, label: 'Large print (16 pt text)' }
  };

  // Ladder geometry, as shares of the square size c.
  var ROW_GAP = 0.3;     // between two rows of squares
  var RAIL_PAD = 0.42;   // from the rail to the squares
  var RAIL_EXT = 0.42;   // the rails stand out above the top row and below the bottom one
  var LETTER = 0.6;      // letter size in a square
  var SHADE = 0.22;      // the hint square: 22% gray, above KDP's 10% and light enough to write on
  var COL_GAP = 24, ROW_SLOT_GAP = 22, CLUE_GAP = 14;
  // Ladders a page and how they sit: [columns, rows], best first.
  var ARRANGE = { 1: [[1, 1]], 2: [[2, 1], [1, 2]], 3: [[3, 1], [1, 3]], 4: [[2, 2], [4, 1], [1, 4]], 6: [[3, 2], [2, 3]] };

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
    if (o.align === 'center' || o.align === 'right') it.align = o.align; // kept for the editable (.pptx) copy
    if (o.ink != null && o.ink !== 1) it.ink = o.ink;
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

  // ---------- small drawings (gray only) ----------
  function rrectPts(x, y, w, h, r) {
    r = Math.max(0, Math.min(r, w / 2, h / 2));
    var pts = [], c = [[x + w - r, y + r, -90], [x + w - r, y + h - r, 0], [x + r, y + h - r, 90], [x + r, y + r, 180]];
    c.forEach(function (k) { for (var i = 0; i <= 6; i++) { var a = (k[2] + i * 15) * Math.PI / 180; pts.push(k[0] + Math.cos(a) * r, k[1] + Math.sin(a) * r); } });
    return pts;
  }
  function starPts(cx, cy, r) {
    var pts = [];
    for (var i = 0; i < 10; i++) { var a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? r * 0.45 : r; pts.push(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr); }
    return pts;
  }
  function diamond(pg, cx, cy, r, ink) { pg.poly([cx, cy - r, cx + r, cy, cx, cy + r, cx - r, cy], ink); }

  // Four squares climbing like steps, in four grays, between two rules: the ornament of the book.
  function ornament(pg, cx, y, half) {
    var s = Math.min(11, half / 4), gap = s * 0.35, w = 4 * s + 3 * gap, x = cx - w / 2;
    [0.2, 0.38, 0.58, 0.8].forEach(function (ink, i) { pg.fill(x + i * (s + gap), y + s / 2 - (i + 1) * s * 0.3, s, s, ink); });
    if (half > w / 2 + s) {
      pg.line(cx - half, y, x - s * 0.6, y, 0.75, 0.55);
      pg.line(x + w + s * 0.6, y, cx + half, y, 0.75, 0.55);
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
  // large: a large print book, where the small labels, page numbers and notes are the text size too
  function sizes(b, large) {
    var fl = large ? b : 0;
    return {
      b: b, lead: b * 1.36, h1: b * 1.85, h2: b * 1.3,
      small: Math.max(8, b * 0.62, fl), folio: Math.max(8.5, b * 0.68, fl),
      large: !!large, min: large ? b : 7
    };
  }
  function printSizes(project) { return sizes(PRINT[project.book.print] ? PRINT[project.book.print].base : 14, project.book.print !== 'regular'); }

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
    this.grid = grid(this);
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
    var ns = S.small * 1.1, lines = wrap(note, ns, 'sans', w * 0.86), ts = Math.min(S.b * 0.95, Math.max(7, w / 9));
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

  // ---------- the ladder ----------
  function ladderW(c, n) { return c * (n + 2 * RAIL_PAD); }
  function ladderH(c, rows) { return c * (rows + ROW_GAP * (rows - 1) + 2 * RAIL_EXT); }
  function rowTop(y, c, r) { return y + c * RAIL_EXT + r * c * (1 + ROW_GAP); }
  function minC(S) { return Math.max(20, S.min / LETTER); }
  function maxC(S) { return S.large ? 64 : 56; }

  /*
   * One ladder, its top-left at x, y. o: { solved (fill every row), shade (the place to shade on each
   * row to find) }. The start and end words are always printed.
   */
  function drawLadder(pg, x, y, c, words, o, S) {
    o = o || {};
    var n = words[0].length, rows = words.length, w = ladderW(c, n), h = ladderH(c, rows);
    var rail = Math.max(1.2, c * 0.05), inset = c * RAIL_PAD * 0.4;
    pg.line(x + inset, y, x + inset, y + h, rail, 0.6);
    pg.line(x + w - inset, y, x + w - inset, y + h, rail, 0.6);
    var size = c * LETTER;
    if (size < S.min - 0.01) pg.meta.small = Math.min(pg.meta.small || 99, size);
    for (var r = 0; r < rows; r++) {
      var ry = rowTop(y, c, r), given = r === 0 || r === rows - 1;
      // the rungs: short bars from each rail to the squares
      pg.line(x + inset, ry + c / 2, x + c * RAIL_PAD, ry + c / 2, rail, 0.6);
      pg.line(x + w - c * RAIL_PAD, ry + c / 2, x + w - inset, ry + c / 2, rail, 0.6);
      for (var k = 0; k < n; k++) {
        var bx = x + c * RAIL_PAD + k * c;
        if (!given && o.shade && o.shade[r - 1] === k) pg.fill(bx, ry, c, c, SHADE);
        pg.box(bx, ry, c, c, given ? 1.4 : 1);
        if (given || o.solved) {
          pg.text(words[r][k], bx + c / 2, ry + c / 2 + F.sansBold.capHeight * size / 2, size, given ? 'sansBold' : 'sans', { align: 'center', ink: given ? 1 : 0.8 });
        }
      }
    }
    return { w: w, h: h };
  }

  /*
   * A clue beside its row, at the biggest size from max down to 7 pt whose lines fit the row's
   * height (pitch: from one row to the next) and width. Below the text size the page notes it.
   * Its lines sit centered on cy.
   */
  function drawClue(pg, S, clue, x, cy, w, maxSize, pitch) {
    var ft = null;
    for (var s = maxSize; s >= KDP.MIN_FONT_PT - 0.001 && !ft; s -= 0.5) {
      var l = wrap(clue, s, 'serif', w), most = Math.max(1, Math.floor((pitch - 1 - s * 0.95) / (s * 1.15)) + 1);   // n lines stand (n - 1) leads + 0.95 size tall
      if (l.length <= most && l.every(function (z) { return wid(z, s, 'serif') <= w; })) ft = { size: s, lines: l };
    }
    if (!ft) { var t = KDP.MIN_FONT_PT; ft = { size: t, lines: [CX.text.shortenAtWord(clue, Math.floor(w / (t * 0.5))) + '…'] }; }
    if (ft.size < S.min - 0.01) pg.meta.small = Math.min(pg.meta.small || 99, ft.size);
    var lead = ft.size * 1.15, base = cy - (ft.lines.length - 1) * lead / 2 + ft.size * 0.33;
    ft.lines.forEach(function (l, i) { pg.text(l, x, base + i * lead, ft.size, 'serif'); });
  }

  // ---------- ladders a page ----------
  function labelSize(S) { return Math.max(8, S.small, S.b * 0.8) * 1.05; }
  function labelH(S) { return labelSize(S) * 1.7; }
  function clueMinW(S) { return S.large ? 180 : 150; }
  function footH(S) { return S.small * 1.6; }

  function instructions(project) {
    var pl = project.plan, kid = P.audience(pl.audience).kid;
    return [
      kid ? 'Change one letter on each step to go from the top word to the bottom word. Every step must be a real word.'
        : 'Change one letter on each row to turn the top word into the bottom word. Every row must be a real word.',
      pl.shade ? 'The shaded square is the letter to change.' : '',
      pl.clues ? 'The clues help you find each word.' : ''
    ].filter(Boolean).join(' ');
  }
  // The head of a puzzle page: the level and stars, then the rules. Every puzzle page has the same one.
  function headOf(L) {
    var S = L.S, w = L.W - L.m.inside - L.m.outside, size = Math.max(S.min, S.b * 0.85);
    var lines = wrap(instructions(L.project), size, 'serif', w);
    return { size: size, lines: lines, h: labelSize(L.S) * 1.5 + lines.length * size * 1.35 + S.b * 0.9 };
  }

  // The square size and slots for per ladders a page; c is 0 when a ladder does not fit at all.
  function arrange(L, per, head) {
    var S = L.S, shp = P.bookShape(L.project), clues = L.project.plan.clues;
    var w = L.W - L.m.inside - L.m.outside, h = L.H - L.m.bottom - L.foot - L.m.top - head.h - footH(S);
    var best = null;
    (clues ? [[1, per]] : ARRANGE[per]).forEach(function (a) {
      var slotW = (w - (a[0] - 1) * COL_GAP) / a[0], slotH = (h - (a[1] - 1) * ROW_SLOT_GAP) / a[1];
      // with clues the ladder keeps at least 45% of the width, so a narrow page still gets a ladder
      var room = clues ? Math.max(slotW - CLUE_GAP - clueMinW(S), slotW * 0.45) : slotW;
      var c = Math.min(maxC(S), room / (shp.letters + 2 * RAIL_PAD), (slotH - labelH(S)) / (shp.rows + ROW_GAP * (shp.rows - 1) + 2 * RAIL_EXT));
      if (c > 0 && (!best || c > best.c + 0.01)) best = { per: per, cols: a[0], rows: a[1], c: c, slotW: slotW, slotH: slotH };
    });
    return best;
  }
  /*
   * The grid of the book: the ladders a page chosen, or the most that keep the letters at the text
   * size (and at least 20 pt squares), never more than chosen.
   */
  function grid(L) {
    var choices = L.project.plan.clues ? P.CLUE_PER_PAGE : P.PER_PAGE, want = L.project.plan.perPage, head = headOf(L), g = null;
    choices.filter(function (n) { return n <= want; }).reverse().some(function (n) {
      var a = arrange(L, n, head);
      if (a && a.c >= minC(L.S) - 0.01) { g = a; return true; }
      return false;
    });
    g = g || arrange(L, 1, head);
    g.head = head;
    return g;
  }
  // The ladders a page that fit, for step 2: [n].
  function allowedPerPage(project) {
    var L = new Layout(project, 150, false, {}), head = L.grid.head;
    return (project.plan.clues ? P.CLUE_PER_PAGE : P.PER_PAGE).filter(function (n) { var a = arrange(L, n, head); return a && a.c >= minC(L.S) - 0.01; });
  }

  // One ladder in its slot: its number on top, the ladder, and the clues to its right.
  function slot(L, pg, pz, x, y, w, h) {
    var p = L.project, S = L.S, G = L.grid, res = CX.puzzles.get(p, pz), clues = p.plan.clues;
    var hs = labelSize(S), lbl = 'PUZZLE ' + pz.no;
    if (!res || !res.ok) {
      if (!L.draft) return;
      var why = res && res.problems.length ? 'Not ready: ' + res.problems[0] + '. Until it is fixed, the PDF leaves it out and numbers the rest.' : 'Copy the prompt in step 3 and paste the reply back.';
      placeholder(pg, S, x, y, w, Math.min(h, labelH(S) + ladderH(G.c, P.spec(p, pz).steps + 1)), 'Puzzle ' + pz.no, why);
      return;
    }
    var c = G.c, lw = ladderW(c, res.length), lh = ladderH(c, res.words.length), blockH = labelH(S) + lh;
    var top = y + Math.max(0, h - blockH) * (clues ? 0.2 : 0.5);
    var lx = clues ? x : x + (w - lw) / 2;
    var ls = Math.min(hs, wid(lbl, 1, 'sansBold', 0.1) ? w / wid(lbl, 1, 'sansBold', 0.1) : hs);
    if (ls < S.min - 0.01) { lbl = String(pz.no); ls = hs; }
    pg.text(lbl, clues ? x : x + w / 2, top + ls, ls, 'sansBold', { align: clues ? null : 'center', ls: ls * 0.1 });
    var ly = top + labelH(S);
    drawLadder(pg, lx, ly, c, res.words, { shade: p.plan.shade ? res.shade : null }, S);
    if (clues) {
      var cx = lx + lw + CLUE_GAP, cw = x + w - cx, pitch = c * (1 + ROW_GAP), cs = Math.max(S.min, Math.min(S.b * 0.95, c * 0.5));
      res.clues.forEach(function (clue, i) { drawClue(pg, S, clue, cx, rowTop(ly, c, i + 1) + c / 2, cw, cs, pitch); });
    }
  }

  function puzzlePage(L, take, lvl) {
    var p = L.project, S = L.S, G = L.grid, head = G.head;
    var pg = L.page('puzzle', take.length > 1 ? 'Puzzles ' + take[0].no + '–' + take[take.length - 1].no : 'Puzzle ' + take[0].no);
    pg.meta.puzzles = take.map(function (x) { return x.id; });
    var hs = labelSize(S), y = pg.y0 + hs;
    pg.text(P.level(lvl).label.toUpperCase(), pg.x0, y, S.small, 'sans', { ls: 1.8 });
    if (p.plan.stars) stars(pg, pg.x1, y, P.level(lvl).stars, hs);
    y = pg.y0 + hs * 1.5;
    head.lines.forEach(function (l) { y += head.size * 1.35; pg.text(l, pg.x0, y - head.size * 0.3, head.size, 'serif'); });
    y = pg.y0 + head.h - S.b * 0.45;
    pg.line(pg.x0, y, pg.x1, y, 0.75, 0.45);
    var top = pg.y0 + head.h;
    take.forEach(function (pz, j) {
      L.out.pages[pz.id] = pg.num;
      var col = j % G.cols, row = Math.floor(j / G.cols);
      slot(L, pg, pz, pg.x0 + col * (G.slotW + COL_GAP), top + row * (G.slotH + ROW_SLOT_GAP), G.slotW, G.slotH);
    });
    var refs = [], first = take[0].id, sol = L.refs.sol && L.refs.sol[first], hint = L.refs.hint && L.refs.hint[first], many = take.length > 1;
    if (hint) refs.push((many ? 'Hints' : 'Hint') + ': page ' + hint);
    refs.push(sol ? (many ? 'Solutions' : 'Solution') + ': page ' + sol : 'Solutions at the back');
    pg.text(refs.join('   ·   '), pg.x1, pg.cb - S.small * 0.3, S.small, 'sans', { align: 'right', ink: 0.8 });
  }

  function puzzlePages(L, list) {
    var p = L.project, per = L.grid.per, mixed = p.plan.level === 'mixed', prev = '', i = 0;
    while (i < list.length) {
      var lvl = P.levelOf(p, list[i]);
      if (mixed && lvl !== prev) levelPage(L, lvl);
      prev = lvl;
      // a page holds ladders of one level only
      var take = [];
      while (take.length < per && i < list.length && P.levelOf(p, list[i]) === lvl) take.push(list[i++]);
      puzzlePage(L, take, lvl);
    }
  }

  function levelPage(L, id) {
    var S = L.S, lv = P.level(id), pg = L.page('level', lv.section);
    var y = pg.y0 + pg.H * 0.26;
    stars(pg, pg.cx + S.h1 * 1.8, y, lv.stars, S.h1 * 1.05);
    y += S.b * 2;
    var t = fit(lv.section, 'serifBold', pg.w * 0.9, S.h1 * 1.5, S.b * 1.2, 2);
    t.lines.forEach(function (l) { y += t.size * 1.1; pg.text(l, pg.cx, y, t.size, 'serifBold', { align: 'center' }); });
    y += S.b * 1.6;
    pg.text(lv.label.toUpperCase() + ' LADDERS', pg.cx, y, S.small * 1.1, 'sans', { align: 'center', ls: 2.2 });
    y += S.b * 0.8;
    wrap(lv.help, S.b, 'serif', pg.w * 0.82).forEach(function (l) { y += S.lead; pg.text(l, pg.cx, y, S.b, 'serif', { align: 'center' }); });
    ornament(pg, pg.cx, y + S.b * 2.6, Math.min(90, pg.w * 0.3));
  }

  // ---------- front matter ----------
  function titlePage(L) {
    var p = L.project, S = L.S;
    var pg = L.page('title', 'Title page');
    pg.folio = false;
    var title = P.bookTitle(p, L.draft), sub = P.bookSubtitle(p, L.draft);
    var y = pg.y0 + pg.H * 0.08;
    var t = fit(title, 'serifBold', pg.w * 0.9, Math.min(34, pg.w / 8.5), S.b * 1.3, 4, 'Word Ladder');
    t.lines.forEach(function (l) { y += t.size * 1.1; pg.text(l, pg.cx, y, t.size, 'serifBold', { align: 'center' }); });
    if (sub) {
      y += S.b * 0.7;
      var ss = Math.max(S.b * 0.88, 11, S.min);
      fit(sub, 'serif', pg.w * 0.84, ss, ss, 6).lines.forEach(function (l) { y += ss * 1.38; pg.text(l, pg.cx, y, ss, 'serif', { align: 'center' }); });
    }
    // a little ladder of empty squares, the top and bottom rows shaded
    var c = Math.min(pg.w * 0.09, 30), n = 4, rows = 5, lw = ladderW(c, n), lh = ladderH(c, rows), ly = Math.max(y + S.b * 3, pg.y0 + pg.H * 0.4);
    if (ly + lh < pg.cb - S.b * 4) {
      var lx = pg.cx - lw / 2, inset = c * RAIL_PAD * 0.4;
      pg.line(lx + inset, ly, lx + inset, ly + lh, 1.5, 0.6);
      pg.line(lx + lw - inset, ly, lx + lw - inset, ly + lh, 1.5, 0.6);
      for (var r = 0; r < rows; r++) for (var k = 0; k < n; k++) {
        var bx = lx + c * RAIL_PAD + k * c, by = rowTop(ly, c, r);
        if (r === 0 || r === rows - 1) pg.fill(bx, by, c, c, 0.3);
        else if (k === r - 1) pg.fill(bx, by, c, c, 0.12);
        pg.box(bx, by, c, c, 1, 0.75);
      }
    } else ornament(pg, pg.cx, y + S.b * 3, 70);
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

  // ---------- a solved ladder as text: 12  COLD → CORD → WORD → WARD → WARM ----------
  var ARROW = ' → ';
  // The lines of a chain no wider than w: [[word index]]. The words to find are bold.
  function chainLines(words, size, w) {
    var out = [], cur = [], cw = 0, aw = wid(ARROW, size, 'sans');
    words.forEach(function (x, i) {
      var ww = wid(x, size, i && i < words.length - 1 ? 'sansBold' : 'sans');
      if (cur.length && cw + aw + ww > w) { out.push(cur); cur = []; cw = wid('→ ', size, 'sans'); }
      cw += (cur.length ? aw : 0) + ww;
      cur.push(i);
    });
    if (cur.length) out.push(cur);
    return out;
  }
  function chainWidth(words, size) {
    var w = 0;
    words.forEach(function (x, i) { w += wid(x, size, i && i < words.length - 1 ? 'sansBold' : 'sans') + (i ? wid(ARROW, size, 'sans') : 0); });
    return w;
  }
  function drawChain(pg, words, lines, x, y, size, lead) {
    lines.forEach(function (ln, li) {
      var cx = x;
      ln.forEach(function (i, k) {
        if (k || li) cx += pg.text(k ? ARROW : '→ ', cx, y + li * lead, size, 'sans', { ink: 0.7 });
        cx += pg.text(words[i], cx, y + li * lead, size, i && i < words.length - 1 ? 'sansBold' : 'sans');
      });
    });
  }

  function howPage(L) {
    var p = L.project, S = L.S, pl = p.plan, refs = L.refs, kid = P.audience(pl.audience).kid;
    L.page('how', 'How to Play', 'How to play');
    L.pg.items.length = 0; L.y = L.pg.y0;
    L.heading('', 'Welcome to Word Ladders');
    var welcome = p.ai.welcome.length ? p.ai.welcome : ['Every puzzle in this book is a ladder of words. Climb from the top word to the bottom word one letter at a time, and every step on the way is a real word.'];
    welcome.forEach(function (t, i) { if (i) L.y += S.b * 0.5; L.para(P.countText(p, t, L.draft), 'serif', S.b, S.lead); });
    L.label('How to play');
    var b = kid ? [
      'Start with the word at the top. Change just one letter to make a new word, and write it on the next row.',
      'Keep going, one letter on each row, until you reach the word at the bottom.',
      'Every row must be a real word. The letters stay in their places: you only swap one.'
    ] : [
      'Start with the word at the top. Change exactly one letter to make a new word, and write it on the next row.',
      'Keep going, one letter a row, until the last word you write turns into the bottom word.',
      'Every row must be a real word, and the other letters stay in their places. You never add, remove or swap letters.'
    ];
    if (pl.shade) b.push('The shaded square on each row shows which letter to change.');
    if (pl.clues) b.push('Each row has a clue to the word that goes there.');
    b.push('Stuck? Work up from the bottom word too: the two ends often meet in the middle.');
    L.bullets(b);
    // the worked example: the ladder, then the same ladder solved
    var ex = P.example(p), n = ex.words[0].length, rows = ex.words.length, w = L.pg.w, gap = S.b * 2;
    var side = !pl.clues && Math.min(maxC(S) * 0.8, (w * 0.94 - gap) / (2 * (n + 2 * RAIL_PAD)), L.H * 0.26 / ladderH(1, rows));
    var exRes = { words: ex.words, clues: ex.clues, shade: CX.engine.shade(ex.words) }, o = { shade: pl.shade ? exRes.shade : null };
    if (side && side >= minC(S) - 0.01) {
      var c = side, lw = ladderW(c, n), lh = ladderH(c, rows), x0 = L.pg.cx - lw - gap / 2;
      L.need(S.b * 2.6 + labelH(S) + lh + S.b);
      L.label('An example');
      var y = L.y + S.b * 0.4, ls = labelSize(S);
      L.pg.text('THE PUZZLE', x0 + lw / 2, y + ls, S.small, 'sans', { align: 'center', ls: 1.4 });
      L.pg.text('SOLVED', x0 + lw + gap + lw / 2, y + ls, S.small, 'sans', { align: 'center', ls: 1.4 });
      drawLadder(L.pg, x0, y + labelH(S), c, ex.words, o, S);
      drawLadder(L.pg, x0 + lw + gap, y + labelH(S), c, ex.words, Object.assign({ solved: true }, o), S);
      L.y = y + labelH(S) + lh + S.b * 0.4;
    } else {
      // the ladder with its clues, the answer under it as the solutions print it
      var room = pl.clues ? w - CLUE_GAP - Math.min(w * 0.55, clueMinW(S) * 1.2) : w;
      var c2 = Math.max(minC(S), Math.min(maxC(S) * 0.8, room / (n + 2 * RAIL_PAD), L.H * 0.3 / ladderH(1, rows)));
      var lw2 = ladderW(c2, n), lh2 = ladderH(c2, rows);
      L.need(S.b * 2.6 + lh2 + S.b);
      L.label('An example');
      var y2 = L.y + S.b * 0.4, lx = pl.clues ? L.pg.x0 : L.pg.cx - lw2 / 2;
      drawLadder(L.pg, lx, y2, c2, ex.words, o, S);
      if (pl.clues) {
        var cxx = lx + lw2 + CLUE_GAP, cs = Math.max(S.min, Math.min(S.b * 0.95, c2 * 0.5));
        ex.clues.forEach(function (clue, i) { drawClue(L.pg, S, clue, cxx, rowTop(y2, c2, i + 1) + c2 / 2, L.pg.x1 - cxx, cs, c2 * (1 + ROW_GAP)); });
      }
      L.y = y2 + lh2;
      var size = Math.max(S.min, S.b * 0.9), lines = chainLines(ex.words, size, w - wid('Solved: ', size, 'sansBold'));
      L.need(lines.length * size * 1.4 + S.b);
      L.y += S.b * 0.6 + size;
      var sx = L.pg.x0 + L.pg.text('Solved: ', L.pg.x0, L.y, size, 'sansBold');
      drawChain(L.pg, ex.words, lines, sx, L.y, size, size * 1.4);
      L.y += (lines.length - 1) * size * 1.4 + S.b * 0.4;
    }
    var more = [];
    if (pl.hints && refs.hints) more.push('Need a push? The hints start on page ' + refs.hints + ': they give the first word of each ladder.');
    if (refs.solutions) more.push('All the solutions start on page ' + refs.solutions + '. Some ladders can be solved more than one way: any ladder of real words that changes one letter a row is right too.');
    more.forEach(function (t) { L.y += S.b * 0.4; L.para(t, 'serif', S.b, S.lead); });
    if (pl.level === 'mixed') {
      L.label('Three levels');
      L.bullets(P.LEVELS.map(function (lv) { return lv.label + ': ' + lv.help.charAt(0).toLowerCase() + lv.help.slice(1); }));
    }
  }

  // Tick off the puzzles as they are solved.
  function logPage(L, list) {
    var S = L.S;
    L.page('log', 'Puzzle Log', 'Puzzle log');
    L.pg.items.length = 0; L.y = L.pg.y0;
    L.heading('', 'Puzzle Log', 'Tick off each ladder as you solve it.', 'left');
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

  // ---------- hints: the first word to find on each ladder ----------
  function hintsSection(L, list) {
    var p = L.project, S = L.S, ready = list.filter(function (x) { return x.res && x.res.ok; });
    if (!ready.length) return;
    L.page('hints', 'Hints', 'Hints');
    L.pg.items.length = 0; L.y = L.pg.y0;
    L.heading('', 'Hints', 'The first word to find on each ladder: the word under the top word.', 'left');
    var size = Math.max(9, S.b * 0.9, S.min), lead = size * 1.6, nw = wid(String(ready[ready.length - 1].pz.no), size, 'sansBold') + size * 0.6;
    var ew = nw + wid('WWWWW', size, 'sans') + size * 1.6, cols = Math.max(1, Math.min(6, Math.floor((L.pg.w + size * 1.6) / ew))), cw = L.pg.w / cols;
    for (var i = 0; i < ready.length; i += cols) {
      L.need(lead);
      var pg = L.pg;
      for (var c = 0; c < cols && i + c < ready.length; c++) {
        var x = ready[i + c], px = pg.x0 + c * cw;
        L.out.hint[x.pz.id] = pg.num;
        pg.text(String(x.pz.no), px + nw - size * 0.6, L.y + lead * 0.7, size, 'sansBold', { align: 'right' });
        pg.text(x.res.words[1], px + nw, L.y + lead * 0.7, size, 'sans');
      }
      L.y += lead;
    }
  }

  // ---------- solutions: chains that flow down one to three columns ----------
  function solutions(L, list) {
    var S = L.S, ready = list.filter(function (x) { return x.res && x.res.ok; });
    if (!ready.length) return;
    L.page('solutions', 'Solutions', 'Solutions');
    L.pg.items.length = 0; L.y = L.pg.y0;
    L.heading('', 'Solutions', 'The words to find are in bold.');
    var size = Math.max(S.min, Math.min(S.b * 0.85, 11)), lead = size * 1.35, gapX = S.b * 1.4;
    var nw = wid(String(ready[ready.length - 1].pz.no), size, 'sansBold') + size * 0.7;
    var widest = Math.max.apply(null, ready.map(function (x) { return chainWidth(x.res.words, size); })) + nw;
    var cols = Math.max(1, Math.min(3, Math.floor((L.pg.w + gapX) / (widest + gapX)))), cw = (L.pg.w - gapX * (cols - 1)) / cols, col = 0, top = L.y;
    ready.forEach(function (x) {
      var lines = chainLines(x.res.words, size, cw - nw), h = lines.length * lead + size * 0.45;
      if (L.y + h > L.pg.cb) {
        if (++col >= cols) { L.page('solutions', 'Solutions', 'Solutions'); col = 0; top = L.y; }
        L.y = top;
      }
      var pg = L.pg, x0 = pg.x0 + col * (cw + gapX);
      L.out.sol[x.pz.id] = pg.num;
      pg.text(String(x.pz.no), x0 + nw - size * 0.7, L.y + lead * 0.8, size, 'sansBold', { align: 'right' });
      drawChain(pg, x.res.words, lines, x0 + nw, L.y + lead * 0.8, size, lead);
      L.y += h;
    });
    L.y = L.pg.cb;
  }

  function closingPage(L) {
    var p = L.project, S = L.S;
    L.page('closing', 'You Made It', 'You made it');
    L.pg.items.length = 0; L.y = L.pg.y0;
    L.heading('', 'You Made It!');
    if (p.ai.closing.length) p.ai.closing.forEach(function (t, i) { if (i) L.y += S.b * 0.5; L.para(P.countText(p, t, L.draft), 'serif', S.b, S.lead); });
    else if (L.draft) L.placeholder('Your closing note', 'It appears here after you paste the reply to the last prompt in step 3.', S.b * 7);
    else L.para('Every ladder climbed, one letter at a time. Thank you for spending your puzzle time with this book. We hope you had as much fun solving these as we had making them.', 'serif', S.b, S.lead);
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
    // the preview shows every ladder with what it still needs; the print only the ones it can print
    var out = L.out, sections = [], all = draft ? P.puzzles(project) : CX.puzzles.printed(project), pl = project.plan;
    var list = all.map(function (pz) { return { pz: pz, res: CX.puzzles.get(project, pz) }; });
    titlePage(L);
    copyrightPage(L);
    var front = [{ page: 1, title: 'Title page' }];
    sections.push({ page: L.pages.length + 1, title: 'How to Play' });
    howPage(L);
    if (pl.log) { sections.push({ page: L.pages.length + 1, title: 'Puzzle Log' }); logPage(L, all); }
    sections.push({ page: L.pages.length + 1, title: 'The Ladders' });
    puzzlePages(L, all);
    var ready = list.some(function (x) { return x.res && x.res.ok; });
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
    sections.push({ page: L.pages.length + 1, title: 'You Made It' });
    closingPage(L);
    folios(L);
    return { W: L.W, H: L.H, pages: L.pages, m: L.m, S: L.S, grid: L.grid, refs: out, front: front, sections: sections };
  }

  function refsKey(r) { return JSON.stringify({ sol: r.sol, hint: r.hint, hints: r.hints, solutions: r.solutions }); }

  /*
   * The whole book. opts.draft: placeholders for missing content (the preview).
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

  CX.layout = {
    PRINT: PRINT, layoutBook: layoutBook, wrap: wrap, fit: fit, sizes: sizes, rrectPts: rrectPts, allowedPerPage: allowedPerPage,
    ladderW: ladderW, ladderH: ladderH, LETTER: LETTER
  };
})(typeof window !== 'undefined' ? window : globalThis);
