/*
 * Page layout: turns the project into pages of simple drawing items, measured with the real font
 * metrics, so the SVG preview and the PDF place every word identically.
 *
 * Items (lengths in points, y down):
 *   { t:'text', x, y, str, font, size, ink?, ls? }
 *   { t:'line', x1, y1, x2, y2, w, ink?, dash? }
 *   { t:'rect', x, y, w, h, mode:'fill'|'stroke', ink?, lw?, dash? }
 *   { t:'ellipse', cx, cy, rx, ry, mode, ink?, lw? }
 *   { t:'poly', pts:[x,y,...], closed, mode, ink?, lw?, round? }
 * ink is the gray level (1 = black, default). Nothing is lighter than 10% gray, no line is
 * thinner than 0.75 pt and no text is smaller than 7 pt: the KDP rules.
 *
 * Book order: title, copyright, "this book belongs to", contents, welcome and how to play, then
 * one part per decade (an opener page with the intro, the decade at a glance and fun facts, one
 * page per puzzle and the "Remember When?" memory page), then the solutions. In draft mode (the
 * preview) missing content shows as a dashed box that says which prompt fills it, so the page
 * count is the same as the finished book's; the print layout leaves empty parts out.
 */
(function (root) {
  'use strict';
  var CX = root.CX = root.CX || {};
  var KDP = CX.kdp, P = CX.plan;
  var PT = 72;
  var F = null;

  var PRINT = {
    regular: { base: 12, label: 'Regular (12 pt)' },
    large: { base: 14, label: 'Large print (14 pt)' },
    xl: { base: 16, label: 'Extra large (16 pt)' }
  };

  function r2(v) { return Math.round(v * 100) / 100; }
  function txt(str, font) { return CX.metrics.printable(String(str == null ? '' : str), F[font]); }
  function wid(str, size, font, ls) { return F[font].width(txt(str, font), size, ls || 0); }

  function wrap(str, size, font, maxW) {
    var words = String(str).split(/\s+/).filter(Boolean), lines = [], cur = '';
    words.forEach(function (w) {
      var t = cur ? cur + ' ' + w : w;
      if (cur && wid(t, size, font) > maxW) { lines.push(cur); cur = w; } else cur = t;
    });
    if (cur) lines.push(cur);
    // a single word wider than the line is cut so nothing runs into the margin
    return lines.map(function (l) {
      if (wid(l, size, font) <= maxW) return l;
      var s = l;
      while (s.length > 2 && wid(s + '…', size, font) > maxW) s = s.slice(0, -1);
      return s + '…';
    });
  }

  // The largest size (down to min) at which str fits in maxLines lines of maxW.
  function fit(str, font, maxW, maxSize, minSize, maxLines) {
    for (var s = maxSize; s > minSize; s -= 0.5) {
      var l = wrap(str, s, font, maxW);
      if (l.length <= maxLines && l.every(function (x) { return wid(x, s, font) <= maxW; })) return { size: s, lines: l };
    }
    return { size: minSize, lines: wrap(str, minSize, font, maxW) };
  }

  // Shortens a label with an ellipsis until it fits maxW.
  function clip(s, size, font, maxW) {
    var t = s;
    while (t.length > 4 && wid(t, size, font) > maxW) t = t.slice(0, -2).replace(/\s+$/, '') + '…';
    return t;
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
  Page.prototype.ring = function (cx, cy, r, lw, ink) {
    var it = { t: 'ellipse', cx: r2(cx), cy: r2(cy), rx: r2(r), ry: r2(r), mode: 'stroke', lw: Math.max(KDP.MIN_LINE_PT, lw || 1) };
    if (ink != null && ink !== 1) it.ink = ink;
    this.items.push(it);
  };
  Page.prototype.poly = function (pts, ink) {
    var it = { t: 'poly', pts: pts.map(r2), closed: true, mode: 'fill' };
    if (ink != null && ink !== 1) it.ink = ink;
    this.items.push(it);
  };

  function star(pg, cx, cy, r, ink) {
    var pts = [];
    for (var i = 0; i < 10; i++) {
      var a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? r * 0.45 : r;
      pts.push(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
    }
    pg.poly(pts, ink);
  }

  function diamond(pg, cx, cy, r, ink) { pg.poly([cx, cy - r, cx + r, cy, cx, cy + r, cx - r, cy], ink); }

  // A short rule with a diamond in the middle.
  function ornament(pg, cx, y, half) {
    pg.line(cx - half, y, cx - 7, y, 0.9);
    pg.line(cx + 7, y, cx + half, y, 0.9);
    diamond(pg, cx, y, 3.4);
  }

  // ---------- the layout state ----------
  function sizes(b) {
    return { b: b, lead: b * 1.36, fact: Math.max(9, b * 0.8), h1: b * 1.85, h2: b * 1.3, small: Math.max(8, b * 0.62), folio: Math.max(8.5, b * 0.68) };
  }

  function Layout(project, pages, draft) {
    var t = KDP.trim(project.book.trim);
    this.project = project;
    this.draft = draft;
    this.W = t.w * PT; this.H = t.h * PT;
    var m = KDP.margins(pages);
    this.m = { inside: m.inside * PT, outside: m.outside * PT, top: m.top * PT, bottom: m.bottom * PT };
    this.S = sizes(PRINT[project.book.print] ? PRINT[project.book.print].base : 14);
    this.foot = this.S.folio + 12;
    this.pages = [];
    this.flow = null;
    this.pg = null; this.y = 0;
  }

  // A new page; head is the running head printed at the top of continued pages.
  Layout.prototype.page = function (kind, label, head) {
    var pg = new Page(this, kind, label);
    this.pg = pg; this.y = pg.y0;
    this.flow = { kind: kind, label: label, head: head };
    if (head) {
      var S = this.S;
      pg.text(clip(head.toUpperCase(), S.small, 'sans', pg.w / 1.1), pg.cx, pg.y0 + S.small, S.small, 'sans', { align: 'center', ls: 1.1 });
      this.y = pg.y0 + S.small + S.b * 1.1;
    }
    return pg;
  };

  // The first page of a part: no running head on it.
  Layout.prototype.opening = function (kind, label, head) {
    var pg = this.page(kind, label, head);
    pg.items.length = 0; this.y = pg.y0;
    return pg;
  };

  // Room for h more points on this page, or a fresh continued page.
  Layout.prototype.need = function (h) {
    if (this.y + h <= this.pg.cb + 0.01) return false;
    var f = this.flow;
    this.page(f.kind, f.label, f.head);
    return true;
  };

  // Section title block at the top of a page: small label, big title, optional subtitle, ornament.
  Layout.prototype.heading = function (eyebrow, title, sub) {
    var S = this.S, pg = this.pg, y = this.y + S.b * 0.6;
    if (eyebrow) { y += S.small; pg.text(clip(eyebrow.toUpperCase(), S.small * 1.05, 'sansBold', pg.w / 1.15), pg.cx, y, S.small * 1.05, 'sansBold', { align: 'center', ls: 2 }); y += S.b * 0.9; }
    var t = fit(title, 'serifBold', pg.w * 0.92, S.h1, S.b * 1.2, 2);
    t.lines.forEach(function (l) { y += t.size * 1.05; pg.text(l, pg.cx, y, t.size, 'serifBold', { align: 'center' }); y += t.size * 0.12; });
    if (sub) {
      wrap(sub, S.b * 0.95, 'serif', pg.w * 0.85).forEach(function (l) { y += S.b * 1.3; pg.text(l, pg.cx, y, S.b * 0.95, 'serif', { align: 'center' }); });
    }
    y += S.b * 1.1;
    ornament(pg, pg.cx, y, Math.min(70, pg.w * 0.22));
    this.y = y + S.b * 1.6;
  };

  // A left-aligned subheading with a rule under it, kept with the first lines that follow.
  Layout.prototype.subhead = function (str, keep) {
    var S = this.S;
    this.need(S.h2 * 2 + S.b * 0.9 + (keep || S.lead * 2));
    this.y += S.b * 0.7 + S.h2;
    var pg = this.pg;
    pg.text(clip(str, S.h2, 'serifBold', pg.w), pg.x0, this.y, S.h2, 'serifBold');
    this.y += S.b * 0.45;
    pg.line(pg.x0, this.y, pg.x1, this.y, 0.8);
    this.y += S.b * 0.2;
  };

  // A paragraph that may run onto the next page, line by line.
  Layout.prototype.para = function (text, font, size, lead, indent) {
    var self = this;
    indent = indent || 0;
    wrap(text, size, font, this.pg.w - indent).forEach(function (l) {
      self.need(lead);
      self.y += lead;
      self.pg.text(l, self.pg.x0 + indent, self.y - lead * 0.26, size, font);
    });
  };

  // A dashed box that tells the user what fills this space (preview only).
  Layout.prototype.placeholder = function (title, note, h) {
    var S = this.S;
    this.need(h);
    var pg = this.pg, y = this.y + S.b * 0.4;
    pg.box(pg.x0, y, pg.w, h - S.b * 0.8, 0.9, 0.35, [5, 4]);
    var ty = y + (h - S.b * 0.8) / 2 - S.b * 0.4;
    pg.text(clip(title, S.b * 0.95, 'sansBold', pg.w * 0.9), pg.cx, ty, S.b * 0.95, 'sansBold', { align: 'center', ink: 0.55 });
    wrap(note, S.small * 1.15, 'sans', pg.w * 0.8).forEach(function (l, i) {
      pg.text(l, pg.cx, ty + S.b * 1.2 + i * S.small * 1.5, S.small * 1.15, 'sans', { align: 'center', ink: 0.55 });
    });
    this.y += h;
  };

  // Bullets (a small diamond) or a numbered list.
  function bulletList(L, items, numbered) {
    var S = L.S;
    items.forEach(function (t, i) {
      var label = numbered ? (i + 1) + '.' : '';
      var ind = numbered ? wid('00.', S.b, 'sansBold') + S.b * 0.5 : S.b * 1.2;
      var lines = wrap(t, S.b, 'serif', L.pg.w - ind);
      L.need(lines.length * S.lead + S.b * 0.45);
      L.y += S.b * 0.45;
      var pg = L.pg;
      if (numbered) pg.text(label, pg.x0, L.y + S.lead * 0.74, S.b, 'sansBold');
      else diamond(pg, pg.x0 + S.b * 0.4, L.y + S.lead * 0.74 - S.b * 0.32, S.b * 0.24);
      lines.forEach(function (l) { L.y += S.lead; pg.text(l, pg.x0 + ind, L.y - S.lead * 0.26, S.b, 'serif'); });
    });
  }

  function writingLines(L, n, gap) {
    var pg = L.pg;
    for (var i = 0; i < n; i++) { L.y += gap; pg.line(pg.x0, L.y, pg.x1, L.y, 0.75, 0.6); }
  }

  // ---------- what goes in the book ----------
  // Per decade: its puzzle slots (with the puzzle when it is in) and its decade page content.
  function contentOf(project) {
    return P.decades(project).map(function (d) {
      var ps = P.slotsOf(project, d.id).map(function (s) { return { s: s, z: CX.puzzles.isFull(project, s) ? CX.puzzles.get(project, s.id) : null }; });
      var e = project.eras[d.id] || { intro: [], timeline: [], facts: [], memories: [] };
      return { d: d, puzzles: ps, era: e, n: ps.filter(function (x) { return x.z; }).length };
    });
  }

  function promptNo(project, slotId) {
    var l = CX.prompts.list(project);
    for (var i = 0; i < l.length; i++) {
      if (l[i].kind === 'puzzles' && l[i].slots.some(function (s) { return s.id === slotId; })) return l[i].no;
    }
    return 1;
  }
  function erasNo(project) {
    var l = CX.prompts.list(project);
    for (var i = 0; i < l.length; i++) if (l[i].kind === 'eras') return l[i].no;
    return l.length;
  }
  function extrasNo(project) { return CX.prompts.list(project).length; }

  /*
   * The parts of the book, in order. Each has the toc entries it adds: { title (as listed),
   * label (the label of the page it starts on), no (part number), sub }. Puzzles are numbered in
   * the order they are printed.
   */
  function parts(project, draft) {
    var e = project.extras, out = [], no = 0;
    out.push({ type: 'welcome', toc: [{ title: 'Welcome', label: 'Welcome' }] });
    contentOf(project).forEach(function (c, i) {
      var hasEra = e.eras && (c.era.intro.length || c.era.timeline.length || c.era.facts.length);
      if (!draft && !c.n && !hasEra) return;
      out.push({ type: 'era', c: c, toc: [{ title: c.d.title, label: c.d.title, no: i + 1 }] });
      c.puzzles.forEach(function (x) {
        if (!draft && !x.z) return;
        x.no = ++no;
        var t = x.z ? x.z.t : x.s.theme.title;
        out.push({ type: 'puzzle', c: c, x: x, toc: [{ title: x.no + '. ' + t, label: 'Puzzle ' + x.no + ' · ' + t, sub: true }] });
      });
      if (e.memories && (draft || c.era.memories.length)) out.push({ type: 'memories', c: c, toc: [{ title: 'Remember When?', label: 'Remember When? · ' + c.d.id, sub: true }] });
    });
    if (no) out.push({ type: 'solutions', toc: [{ title: 'Solutions', label: 'Solutions' }] });
    return out;
  }

  // ---------- front matter ----------
  function titlePage(L) {
    var p = L.project, S = L.S;
    var pg = L.page('title', 'Title page');
    pg.folio = false;
    var title = P.bookTitle(p), sub = P.bookSubtitle(p);
    var y = pg.y0 + pg.H * 0.1;
    [-1, 0, 1].forEach(function (k) { star(pg, pg.cx + k * 18, y + (k ? 3 : 0), k ? 4.5 : 6.5); });
    y += S.b * 2.2;
    var t = fit(title, 'serifBold', pg.w * 0.9, Math.min(34, pg.w / 9), S.b * 1.3, 4);
    t.lines.forEach(function (l) { y += t.size * 1.08; pg.text(l, pg.cx, y, t.size, 'serifBold', { align: 'center' }); });
    if (sub) {
      y += S.b * 0.6;
      var ss = Math.max(S.b * 0.9, 11);
      wrap(sub, ss, 'serif', pg.w * 0.82).forEach(function (l) { y += ss * 1.35; pg.text(l, pg.cx, y, ss, 'serif', { align: 'center' }); });
    }
    var rad = Math.min(pg.w * 0.2, 62), cy = Math.min(Math.max(y + rad + S.b * 2.4, pg.y0 + pg.H * 0.5), pg.cb - S.b * 3 - rad);
    if (cy - rad > y + S.b) emblem(pg, cy, rad, P.hero(p), P.range(p));
    var author = (p.book.author || '').trim();
    if (author || L.draft) pg.text(clip(author || 'Your pen name', S.b * 1.05, 'serif', pg.w), pg.cx, pg.cb - S.b, S.b * 1.05, 'serif', { align: 'center', ink: author ? 1 : 0.45 });
  }

  // A double ring with the cover word across it and WORD SEARCH (and the decades) under it.
  function emblem(pg, cy, rad, word, range) {
    pg.ring(pg.cx, cy, rad, 1.6);
    pg.ring(pg.cx, cy, rad - 5, 0.8);
    var lines = word.indexOf(' ') !== -1 ? word.split(/\s+/).slice(0, 3) : [word];
    var maxW = rad * 1.45, size = Math.min(rad * 0.5, rad * 0.95 / lines.length);
    lines.forEach(function (l) { size = Math.min(size, maxW / Math.max(1, wid(l, 1, 'serifBold'))); });
    size = Math.max(7, size);
    var h = lines.length * size * 0.72 + (lines.length - 1) * size * 0.28, y = cy - h / 2 - rad * 0.08;
    lines.forEach(function (l, i) { y += size * 0.72; pg.text(l, pg.cx, y, size, 'serifBold', { align: 'center' }); if (i < lines.length - 1) y += size * 0.28; });
    var ts = Math.max(7.5, Math.min(rad * 0.15, rad * 1.05 / Math.max(1, wid('WORD SEARCH', 1, 'sansBold', 0.1))));
    pg.text('WORD SEARCH', pg.cx, cy + rad * 0.62, ts, 'sansBold', { align: 'center', ls: ts * 0.1 });
    if (range && range !== word) {
      var rs = Math.max(7, Math.min(ts * 0.9, rad * 1.1 / Math.max(1, wid(range, 1, 'sans'))));
      pg.text(range, pg.cx, cy - rad * 0.5, rs, 'sans', { align: 'center' });
    }
  }

  function copyrightPage(L) {
    var b = L.project.book, S = L.S;
    var pg = L.page('copyright', 'Copyright');
    pg.folio = false;
    var size = Math.max(8.5, S.b * 0.66), lead = size * 1.5;
    var year = new Date().getFullYear(), author = (b.author || '').trim();
    var paras = [
      'Copyright © ' + year + (author ? ' ' + author : '') + '. All rights reserved.',
      'No part of this book may be copied or shared in any form without written permission from the author, except for short quotations in reviews.',
      'This book is for entertainment only. The memories and facts were checked with care, but dates and details are given as they are commonly remembered and may differ from place to place.',
      'The names of people, songs, films, shows, products and companies are used only to identify them, as words to find. All trademarks belong to their owners; no sponsorship or endorsement is implied.',
      'First edition'
    ];
    var lines = [];
    paras.forEach(function (p, i) { if (i) lines.push(''); Array.prototype.push.apply(lines, wrap(p, size, 'serif', pg.w * 0.85)); });
    var y = pg.cb - lines.length * lead;
    lines.forEach(function (l) { y += lead; if (l) pg.text(l, pg.cx, y - lead * 0.3, size, 'serif', { align: 'center' }); });
  }

  // "This book belongs to", with lines for the name, who gave it and when.
  function belongsPage(L) {
    var S = L.S;
    var pg = L.page('belongs', 'This Book Belongs To');
    pg.folio = false;
    var top = pg.y0, bot = pg.y1, inner = pg.w - S.b * 2.6;
    pg.box(pg.x0, top, pg.w, bot - top, 2);
    pg.box(pg.x0 + 5, top + 5, pg.w - 10, bot - top - 10, 0.8);
    [[pg.x0 + 5, top + 5], [pg.x1 - 5, top + 5], [pg.x0 + 5, bot - 5], [pg.x1 - 5, bot - 5]].forEach(function (c) { diamond(pg, c[0], c[1], 4.2); });
    var y = top + (bot - top) * 0.22;
    [-1, 0, 1].forEach(function (k) { star(pg, pg.cx + k * 18, y + (k ? 3 : 0), k ? 4.5 : 6.5); });
    var hs = Math.min(S.h1 * 1.2, inner / Math.max(1, wid('This Book', 1, 'serifBold')));
    y += S.b * 1.4 + hs * 0.75;
    pg.text('This Book', pg.cx, y, hs, 'serifBold', { align: 'center' });
    y += hs * 1.1;
    pg.text('Belongs To', pg.cx, y, hs, 'serifBold', { align: 'center' });
    y += S.b * 1.8;
    ornament(pg, pg.cx, y, Math.min(70, inner * 0.3));
    y += S.b * 3.6;
    pg.line(pg.cx - inner * 0.42, y, pg.cx + inner * 0.42, y, 0.9);
    var ls = Math.max(7.5, S.small);
    [['A gift from', 0.42], ['Date', 0.3]].forEach(function (row) {
      y += S.b * 3.4;
      pg.line(pg.cx - inner * row[1], y, pg.cx + inner * row[1], y, 0.9);
      pg.text(row[0].toUpperCase(), pg.cx, y + ls * 1.5, ls, 'sansBold', { align: 'center', ls: 0.8 });
    });
  }

  /*
   * Reserves the contents pages; they are drawn once every page number is known. Parts are main
   * rows, rounds and the decade's other pages are smaller indented rows under them.
   */
  function rowH(S, e) { return e.sub ? S.lead * 1.02 : S.lead * 1.3; }
  function contentsPages(L, entries) {
    var S = L.S;
    var first = L.page('contents', 'Contents');
    var headH = S.b * 0.6 + S.h1 * 1.17 + S.b * 2.7;
    var pages = [first], counts = [0], y = first.y0 + headH, pg = first;
    entries.forEach(function (e) {
      var h = rowH(S, e);
      if (y + h > pg.cb + 0.01 && counts[counts.length - 1]) { pg = L.page('contents', 'Contents'); pages.push(pg); counts.push(0); y = pg.y0 + S.b; }
      y += h;
      counts[counts.length - 1]++;
    });
    return { pages: pages, counts: counts };
  }

  function drawContents(L, res, entries) {
    var S = L.S, i = 0;
    res.pages.forEach(function (pg, k) {
      var y;
      if (k === 0) {
        L.pg = pg; L.y = pg.y0;
        L.heading('', 'Contents');
        y = L.y - S.b * 0.6;
      } else y = pg.y0 + S.b;
      // the rows reserved for this page, so the page count never changes after the reservation
      for (var end = i + res.counts[k]; i < end;) {
        var e = entries[i++], h = rowH(S, e);
        y += h;
        var by = y - h * 0.3, size = e.sub ? S.b * 0.92 : S.b, font = e.sub ? 'serif' : 'serifBold';
        var x = pg.x0 + (e.sub ? S.b * 2.2 : 0);
        if (e.no) { pg.text(String(e.no), pg.x0, by, S.b * 0.85, 'sansBold'); x += wid('00', S.b * 0.85, 'sansBold') + S.b * 0.6; }
        else if (!e.sub && res.numbered) x += wid('00', S.b * 0.85, 'sansBold') + S.b * 0.6;
        var num = String(e.page), nw = wid(num, size, 'serif');
        var lw = pg.text(clip(e.title, size, font, pg.x1 - nw - S.b * 1.2 - x), x, by, size, font);
        pg.text(num, pg.x1, by, size, 'serif', { align: 'right' });
        var d0 = x + lw + S.b * 0.4, d1 = pg.x1 - nw - S.b * 0.4;
        if (d1 - d0 > 10) pg.line(d0, by - 1, d1, by - 1, 0.9, 0.7, [0.9, 3.2]);
      }
    });
  }

  function welcome(L) {
    var p = L.project, S = L.S, e = p.extras;
    L.opening('welcome', 'Welcome', 'Welcome');
    L.heading('Welcome', 'Welcome to Memory Lane!');
    var paras = p.ai.welcome;
    if (paras.length) {
      paras.forEach(function (t, i) { if (i) L.y += S.b * 0.55; L.para(t, 'serif', S.b, S.lead); });
    } else if (L.draft) {
      L.placeholder('Your welcome letter', 'It appears here after you paste the reply to prompt ' + extrasNo(p) + ' in step 3.', S.b * 8);
    }
    var lv = p.plan.level;
    var tips = ['Every puzzle starts with a little memory. Read it, then look for the words of the list hidden in the grid of letters.'];
    tips.push(lv === 'easy' ? 'The words run across (left to right) and down (top to bottom).'
      : lv === 'hard' ? 'The words can run in all eight directions: across, down, diagonally and backward too.'
        : 'The words run across, down and diagonally, but never backward.');
    tips.push('Spaces and marks are left out in the grid: POODLE SKIRT is hidden as POODLESKIRT.');
    tips.push('Circle each word you find and tick it off the list.');
    tips.push('Stuck? The solutions are at the back of the book.');
    tips.push('When a word brings back a memory, stop and share the story. That is half the fun!');
    if (e.memories) tips.push('Use the Remember When? pages to write down your own memories of each decade.');
    L.y += S.b * 1.2;
    L.need(S.h2 * 1.6 + S.lead * 2);
    L.y += S.h2;
    L.pg.text('How to play', L.pg.x0, L.y, S.h2, 'serifBold');
    L.y += S.b * 0.5;
    tips.forEach(function (t) {
      var ind = S.b * 1.2, lines = wrap(t, S.b, 'serif', L.pg.w - ind);
      L.need(lines.length * S.lead + S.b * 0.3);
      L.y += S.b * 0.3;
      star(L.pg, L.pg.x0 + S.b * 0.4, L.y + S.lead * 0.74 - S.b * 0.34, S.b * 0.33);
      lines.forEach(function (l) { L.y += S.lead; L.pg.text(l, L.pg.x0 + ind, L.y - S.lead * 0.26, S.b, 'serif'); });
    });
  }

  // ---------- the decades ----------
  // The decade's opener: part number, the decade and its nickname, then the decade pages.
  function eraOpener(L, c) {
    var p = L.project, S = L.S, d = c.d, e = c.era;
    L.opening('era', d.title, d.title);
    L.heading('Part ' + (P.NUM[d.n] || d.n), d.title, d.nick);
    if (!p.extras.eras) return;
    if (e.intro.length) e.intro.forEach(function (t, i) { if (i) L.y += S.b * 0.55; L.para(t, 'serif', S.b, S.lead); });
    else if (L.draft) L.placeholder('About the ' + d.id, 'A short intro appears here after you paste the reply to prompt ' + erasNo(p) + ' in step 3.', S.b * 6);
    // a block under a subheading stays together when it takes up to half a page
    var half = (L.pg.cb - L.pg.y0) * 0.5;
    var yw = wid('0000', S.b, 'sansBold') + S.b * 0.8;
    function moment(m) {
      var parts = m.split('|'), yr = parts.length > 1 ? parts[0] : '', t = parts.length > 1 ? parts.slice(1).join('|') : m;
      return { yr: yr, lines: wrap(t, S.b, 'serif', L.pg.w - (yr ? yw : 0)) };
    }
    if (e.timeline.length || L.draft) {
      var tH = e.timeline.reduce(function (sum, m) { return sum + moment(m).lines.length * S.lead + S.b * 0.25; }, 0);
      L.subhead(d.id + ' at a Glance', Math.min(half, tH || S.b * 6));
      if (!e.timeline.length) L.placeholder('At a glance', 'Year-by-year moments of the ' + d.id + ' from prompt ' + erasNo(p) + '.', S.b * 6);
      e.timeline.forEach(function (m) {
        var mm = moment(m), yr = mm.yr, ind = yr ? yw : 0, lines = mm.lines;
        L.need(lines.length * S.lead + S.b * 0.25);
        L.y += S.b * 0.25;
        var pg = L.pg;
        if (yr) pg.text(yr, pg.x0, L.y + S.lead * 0.74, S.b, 'sansBold');
        lines.forEach(function (l) { L.y += S.lead; pg.text(l, pg.x0 + ind, L.y - S.lead * 0.26, S.b, 'serif'); });
      });
    }
    if (e.facts.length || L.draft) {
      var fH = e.facts.reduce(function (sum, t) { return sum + wrap(t, S.b, 'serif', L.pg.w - S.b * 1.2).length * S.lead + S.b * 0.45; }, 0);
      L.subhead('Did You Know?', Math.min(half, fH || S.b * 5));
      if (e.facts.length) bulletList(L, e.facts, false);
      else L.placeholder('Fun facts', 'Fun facts about the ' + d.id + ' from prompt ' + erasNo(p) + '.', S.b * 5);
    }
  }

  // ---------- the puzzles ----------
  var G = CX.grid;

  // A word's outline on a grid: a stadium around its first and last cells (closed polygon).
  function capsule(x0, y0, x1, y1, r) {
    var dx = x1 - x0, dy = y1 - y0, len = Math.sqrt(dx * dx + dy * dy);
    var ux = len ? dx / len : 1, uy = len ? dy / len : 0, a0 = Math.atan2(uy, ux), pts = [], n = 8;
    for (var i = 0; i <= n; i++) { var a = a0 - Math.PI / 2 + Math.PI * i / n; pts.push(x1 + Math.cos(a) * r, y1 + Math.sin(a) * r); }
    for (i = 0; i <= n; i++) { a = a0 + Math.PI / 2 + Math.PI * i / n; pts.push(x0 + Math.cos(a) * r, y0 + Math.sin(a) * r); }
    return pts;
  }

  // The letters of a grid with their top-left corner at (x, y), cell c. strong: cells drawn bold
  // and black (the solution), the others light.
  function letters(pg, rows, x, y, c, size, strong) {
    var ls = Math.max(KDP.MIN_FONT_PT, c * (strong ? 0.6 : 0.62));
    rows.forEach(function (row, r) {
      for (var k = 0; k < row.length; k++) {
        var on = !strong || strong[r * row.length + k];
        pg.text(row[k], x + (k + 0.5) * c, y + (r + 0.5) * c + ls * 0.35, ls, on ? 'sansBold' : 'sans', { align: 'center', ink: on ? 1 : 0.42 });
      }
    });
  }

  // The word list under the grid: in columns, read down, each word with a box to tick.
  function listMetrics(L, words, size, maxW) {
    var box = size * 0.62, pad = size * 0.55, widest = 0;
    words.forEach(function (w) { widest = Math.max(widest, wid(w, size, 'sans')); });
    var item = box + pad + widest, gap = size * 1.4, cols = 1;
    for (var n = 4; n >= 1; n--) if (n * item + (n - 1) * gap <= maxW) { cols = n; break; }
    var rows = Math.ceil(words.length / cols);
    return { size: size, box: box, pad: pad, item: item, gap: gap, cols: cols, rows: rows, lead: size * 1.5, h: rows * size * 1.5 };
  }
  function drawList(pg, m, words, y) {
    var colW = Math.min(m.item + m.gap, pg.w / m.cols), x0 = pg.cx - (colW * m.cols - (colW - m.item)) / 2;
    words.forEach(function (w, i) {
      var col = Math.floor(i / m.rows), row = i % m.rows, x = x0 + col * colW, base = y + (row + 1) * m.lead - m.lead * 0.3;
      pg.box(x, base - m.box * 0.92, m.box, m.box, 0.8, 0.7);
      pg.text(clip(w, m.size, 'sans', colW - m.box - m.pad), x + m.box + m.pad, base, m.size, 'sans');
    });
  }

  /*
   * One puzzle, one page: the puzzle number, decade and theme, the title, the "Remember when..."
   * memory, the grid and the word list. The grid takes the room that is left; when that is too
   * small the memory and list get smaller first.
   */
  function puzzlePage(L, x) {
    var p = L.project, S = L.S, s = x.s, z = x.z, n = p.plan.size;
    var title = z ? z.t : 'Puzzle ' + x.no;
    var pg = L.opening('puzzle', 'Puzzle ' + x.no + ' · ' + title, '');
    var g = z ? CX.puzzles.grid(p, s) : null;
    var words = g && g.ok ? g.words : [];
    var eyebrow = ('Puzzle ' + x.no + ' · ' + s.decade.id + ' · ' + s.theme.title).toUpperCase();
    var minCell = Math.max(14, S.b * 1.25), best = null;
    [1, 0.92, 0.84, 0.76].some(function (f) {
      var y = pg.y0 + S.small * 1.05;
      var ts = fit(title, 'serifBold', pg.w * 0.94, S.h1 * f, S.b * 1.1, 2);
      y += S.b * 0.45 + ts.lines.length * ts.size * 1.1;
      var ms = Math.max(S.b * 0.84 * f, 9.5), memo = z && z.m ? wrap(z.m, ms, 'serif', pg.w * 0.94) : [];
      if (memo.length) y += S.b * 0.5 + memo.length * ms * 1.36;
      var gridTop = y + S.b * 0.8;
      var lm = listMetrics(L, words.length ? words : ['WORD'], Math.max(S.b * f, 10), pg.w);
      if (!words.length) lm.h = Math.ceil(p.plan.words / lm.cols) * lm.lead;
      var room = pg.cb - gridTop - S.b * 0.9 - lm.h;
      var cell = Math.min(pg.w / (n + 0.4), room / (n + 0.4), S.b * 2.6);
      best = { f: f, ts: ts, ms: ms, memo: memo, gridTop: gridTop, lm: lm, cell: cell };
      return cell >= minCell;
    });
    var b = best, y = pg.y0 + S.small * 1.05;
    pg.text(clip(eyebrow, S.small * 1.05, 'sansBold', pg.w), pg.cx, y, S.small * 1.05, 'sansBold', { align: 'center', ls: 1.4 });
    y += S.b * 0.45;
    b.ts.lines.forEach(function (l) { y += b.ts.size * 1.1; pg.text(l, pg.cx, y - b.ts.size * 0.18, b.ts.size, 'serifBold', { align: 'center' }); });
    if (b.memo.length) {
      y += S.b * 0.5;
      b.memo.forEach(function (l) { y += b.ms * 1.36; pg.text(l, pg.cx, y - b.ms * 0.3, b.ms, 'serif', { align: 'center' }); });
    }
    var c = b.cell, side = c * (n + 0.4), gx = pg.cx - side / 2, gy = b.gridTop;
    if (g && g.ok) {
      pg.box(gx, gy, side, side, 1.3);
      letters(pg, g.built.rows, gx + c * 0.2, gy + c * 0.2, c, n, null);
      drawList(pg, b.lm, words, gy + side + S.b * 0.9);
    } else if (L.draft) {
      var note = z ? 'The words of this puzzle do not fit a ' + n + ' × ' + n + ' grid: give it new words (step 3) or a bigger grid (step 2).'
        : 'The grid and its words appear here after you paste the reply to prompt ' + promptNo(p, s.id) + ' in step 3.';
      pg.box(gx, gy, side, side, 0.9, 0.35, [5, 4]);
      var ty = gy + side / 2 - S.b * 0.4;
      pg.text(clip(z ? 'This grid could not be made' : s.theme.title + ' puzzle goes here', S.b * 0.95, 'sansBold', side * 0.9), pg.cx, ty, S.b * 0.95, 'sansBold', { align: 'center', ink: 0.55 });
      wrap(note, S.small * 1.15, 'sans', side * 0.8).forEach(function (l, i) { pg.text(l, pg.cx, ty + S.b * 1.2 + i * S.small * 1.5, S.small * 1.15, 'sans', { align: 'center', ink: 0.55 }); });
    }
    pg.meta.puzzle = { id: s.id, no: x.no, cell: c, fit: b.f };
  }

  // Memory prompts of one decade, each with lines to write on.
  function memories(L, c) {
    var p = L.project, S = L.S, d = c.d, list = c.era.memories;
    L.opening('memories', 'Remember When? · ' + d.id, 'Remember when? · ' + d.id);
    L.heading(d.title, 'Remember When?', 'Write down your own memories of the ' + d.id + ', or ask someone who was there to share theirs.');
    if (!list.length) {
      if (L.draft) L.placeholder('Memory prompts', 'They appear here after you paste the reply to prompt ' + erasNo(p) + ' in step 3.', S.b * 9);
      return;
    }
    var gap = S.b * 2.1;
    list.forEach(function (t) {
      var lines = wrap(t, S.b, 'sansBold', L.pg.w);
      L.need(lines.length * S.lead + 4 * gap + S.b * 1.6);
      L.y += S.b * 0.6;
      lines.forEach(function (l) { L.y += S.lead; L.pg.text(l, L.pg.x0, L.y - S.lead * 0.26, S.b, 'sansBold'); });
      writingLines(L, 4, gap);
      L.y += S.b;
    });
  }

  // ---------- the solutions ----------
  /*
   * How the solution grids tile a page: the most grids a page holds with letters of at least
   * 7.2 pt, then the biggest cell. full: the content height of a page without a heading.
   */
  function solutionTiles(L, pg, n) {
    var S = L.S, gap = S.b * 1.1, label = Math.max(8.5, S.small * 1.05), labH = label * 1.7;
    var full = pg.cb - pg.y0 - S.small - S.b * 1.1, best = null;     // under the running head
    for (var cols = 1; cols <= 4; cols++) {
      for (var rows = 1; rows <= 5; rows++) {
        var tw = (pg.w - (cols - 1) * gap) / cols, th = (full + gap) / rows - gap;
        var c = Math.min(tw / (n + 0.4), (th - labH) / (n + 0.4), 18);
        if (c * 0.6 < 7.2) continue;
        var per = cols * rows;
        if (!best || per > best.per || (per === best.per && c > best.c)) best = { cols: cols, rows: rows, per: per, c: c, gap: gap, label: label, labH: labH, tw: tw };
      }
    }
    return best || { cols: 1, rows: 1, per: 1, c: Math.min(pg.w, full - labH) / (n + 0.4), gap: gap, label: label, labH: labH, tw: pg.w };
  }

  function solutionTile(L, pg, t, x, y, item) {
    var p = L.project, n = p.plan.size, c = t.c, side = c * (n + 0.4);
    var gx = x + (t.tw - side) / 2, label = item.no + '. ' + (item.z ? item.z.t : item.s.theme.title);
    pg.text(clip(label, t.label, 'sansBold', t.tw), x + t.tw / 2, y + t.label, t.label, 'sansBold', { align: 'center' });
    var gy = y + t.labH, g = item.z ? CX.puzzles.grid(p, item.s) : null;
    if (!g || !g.ok) {
      if (L.draft) pg.box(gx, gy, side, side, 0.9, 0.35, [5, 4]);
      return;
    }
    pg.box(gx, gy, side, side, 1);
    var ox = gx + c * 0.2, oy = gy + c * 0.2, strong = new Uint8Array(n * n);
    g.built.places.forEach(function (pl) {
      G.cells(pl, n).forEach(function (ci) { strong[ci] = 1; });
      var d = G.DIRS[pl.d], r1 = pl.r + d[0] * (pl.len - 1), c1 = pl.c + d[1] * (pl.len - 1);
      var it = { t: 'poly', pts: capsule(ox + (pl.c + 0.5) * c, oy + (pl.r + 0.5) * c, ox + (c1 + 0.5) * c, oy + (r1 + 0.5) * c, c * 0.42).map(r2), closed: true, mode: 'stroke', lw: Math.max(KDP.MIN_LINE_PT, c * 0.06), round: true };
      pg.items.push(it);
    });
    letters(pg, g.built.rows, ox, oy, c, n, strong);
  }

  // Every printed puzzle's grid with its words outlined, as many to a page as stay readable.
  function solutions(L, list) {
    L.opening('solutions', 'Solutions', 'Solutions');
    L.heading('', 'Solutions');
    var t = solutionTiles(L, L.pg, L.project.plan.size), th = t.labH + t.c * (L.project.plan.size + 0.4);
    var i = 0;
    while (i < list.length) {
      var pg = L.pg, rows = Math.max(0, Math.floor((pg.cb - L.y + t.gap) / (th + t.gap)));
      if (!rows) { L.page('solutions', 'Solutions', 'Solutions'); continue; }
      for (var r = 0; r < rows && i < list.length; r++) {
        for (var col = 0; col < t.cols && i < list.length; col++, i++) {
          solutionTile(L, pg, t, pg.x0 + col * (t.tw + t.gap), L.y + r * (th + t.gap), list[i]);
        }
      }
      if (i < list.length) L.page('solutions', 'Solutions', 'Solutions');
    }
  }

  function folios(L) {
    var S = L.S;
    L.pages.forEach(function (pg) {
      if (!pg.folio) return;
      pg.text(String(pg.num), pg.cx, pg.y1 - 2, S.folio, 'serif', { align: 'center' });
    });
  }

  function pass(project, pageGuess, draft) {
    F = CX.metrics.load();
    var L = new Layout(project, pageGuess, draft);
    var list = parts(project, draft);
    titlePage(L);
    copyrightPage(L);
    if (project.extras.belongs) belongsPage(L);
    var entries = [];
    list.forEach(function (pt) { pt.toc.forEach(function (e) { entries.push(Object.assign({ page: 0 }, e)); pt.entry = entries[entries.length - 1]; }); });
    var toc = contentsPages(L, entries);
    toc.numbered = entries.some(function (e) { return e.no; });
    var printed = list.filter(function (pt) { return pt.type === 'puzzle'; }).map(function (pt) { return pt.x; });
    list.forEach(function (pt) {
      var start = L.pages.length + 1;
      if (pt.type === 'welcome') welcome(L);
      else if (pt.type === 'era') eraOpener(L, pt.c);
      else if (pt.type === 'puzzle') puzzlePage(L, pt.x);
      else if (pt.type === 'memories') memories(L, pt.c);
      else if (pt.type === 'solutions') solutions(L, printed);
      pt.entry.page = start;
    });
    drawContents(L, toc, entries);
    folios(L);
    var front = [{ page: 1, title: 'Title page' }];
    if (project.extras.belongs) front.push({ page: 3, title: 'This Book Belongs To' });
    front.push({ page: toc.pages[0].num, title: 'Contents' });
    return {
      W: L.W, H: L.H, pages: L.pages, m: L.m, S: L.S,
      front: front,
      sections: entries.map(function (e) { return { page: e.page, title: e.label, sub: !!e.sub }; })
    };
  }

  /*
   * The whole book. opts.draft: placeholders for missing content (the preview).
   * The inside margin grows with the page count, so the layout runs again when the count crosses
   * one of KDP's steps.
   */
  function layoutBook(project, opts) {
    opts = opts || {};
    var guess = 120, book = null;
    for (var i = 0; i < 4; i++) {
      book = pass(project, guess, !!opts.draft);
      if (KDP.minGutter(book.pages.length) === KDP.minGutter(guess)) break;
      guess = book.pages.length;
    }
    book.pageCount = book.pages.length;
    return book;
  }

  CX.layout = { PRINT: PRINT, layoutBook: layoutBook, wrap: wrap, fit: fit, parts: parts, sizes: sizes, capsule: capsule };
})(typeof window !== 'undefined' ? window : globalThis);
