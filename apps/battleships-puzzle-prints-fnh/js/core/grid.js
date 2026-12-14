/*
 * grid.js: drawing commands for Battleships puzzle grids, solution grids, fleet keys, the
 * small diagrams of the Solving Tips page, two-player game grids and placeholders.
 *
 * Commands are plain objects in inches (line weights and font sizes in points) that both
 * renderers understand:
 *   { t: 'line', x1, y1, x2, y2, w, ink, cap }
 *   { t: 'path', pts: [x0, y0, x1, y1, ...], closed, w, ink, dash: [on, off] | null }
 *   { t: 'poly', pts: [x0, y0, ...], fill }          (a filled closed shape, no outline)
 *   { t: 'rect', x, y, w, h, fill }
 *   { t: 'disc', cx, cy, r, fill }
 *   { t: 'text', x, y, text, face, size, ink }      (y is the baseline, text starts at x)
 * `ink` is the amount of black: 1 = black, 0 = white. A command with `preview: true` is
 * shown on screen only and never printed.
 *
 * A puzzle of n x n cells is drawn inside a square of side `size`: the grid in the top
 * left, the row numbers in a column on its right and the column numbers in a row under it,
 * each COUNTS cells wide.
 */
(function () {
  'use strict';
  window.KS = window.KS || {};
  var T = KS.Text;

  var COUNTS = 1.15;                    // room for the numbers, in cells
  var FRAME = { w: 1.5, ink: 1 };
  var RULE = { w: 0.75, ink: 0.55 };    // the lines between cells
  var NUM_FACE = 'sans';
  var SOLUTION_NUM_INK = 0.6;
  var DEDUCED = 0.45;                   // gray for "what you can work out" in the tip diagrams
  var PIECE_PAD = 0.14;                 // ship pieces sit this far (in cells) inside their cell

  function lattice(x, y, size, n, counts) {
    var cell = size / (n + (counts === false ? 0 : COUNTS));
    return { cell: cell, ox: x, oy: y, cellPt: cell * 72, n: n };
  }

  function numSize(cellPt) {
    return Math.max(KS.KDP.MIN_FONT_PT, Math.min(20, Math.round(cellPt * 0.56 * 2) / 2));
  }

  // ---------------------------------------------------------------- puzzle data
  var cache = typeof WeakMap === 'function' ? new WeakMap() : null;

  function dataOf(pz) {
    var hit = cache && cache.get(pz);
    if (hit) return hit;
    var w = KS.engine.fromWire(pz);
    var d = { n: w.n, hints: w.hints, shapes: w.shapes, rows: w.rows, cols: w.cols, fleet: w.fleet };
    if (cache) cache.set(pz, d);
    return d;
  }

  // ---------------------------------------------------------------- pieces
  // A semicircle from angle a0 to a1 (radians, y down) around (cx, cy).
  function arc(pts, cx, cy, r, a0, a1) {
    var steps = 14;
    for (var k = 0; k <= steps; k++) {
      var a = a0 + (a1 - a0) * k / steps;
      pts.push(cx + r * Math.cos(a), cy + r * Math.sin(a));
    }
  }

  // One ship piece in the cell at (x, y) of side s: 'S' round, 'M' square, 'L'/'R'/'T'/'B'
  // rounded on that side, 'X' a ship square whose shape is not known yet.
  function piece(out, kind, x, y, s, fill) {
    var p = s * PIECE_PAD, a = x + p, b = y + p, w = s - 2 * p, r = w / 2, cx = a + r, cy = b + r, pts = [];
    fill = fill == null ? 1 : fill;
    if (kind === 'S') { out.push({ t: 'disc', cx: cx, cy: cy, r: r, fill: fill }); return; }
    if (kind === 'M') { out.push({ t: 'rect', x: a, y: b, w: w, h: w, fill: fill }); return; }
    if (kind === 'X') {
      var q = w * 0.12;
      out.push({ t: 'rect', x: a + q, y: b + q, w: w - 2 * q, h: w - 2 * q, fill: fill });
      return;
    }
    // Rounded on one side, square on the other (where the rest of the ship is).
    if (kind === 'L') { pts.push(cx, b, a + w, b, a + w, b + w, cx, b + w); arc(pts, cx, cy, r, Math.PI / 2, Math.PI * 1.5); }
    else if (kind === 'R') { pts.push(cx, b + w, a, b + w, a, b, cx, b); arc(pts, cx, cy, r, -Math.PI / 2, Math.PI / 2); }
    else if (kind === 'T') { pts.push(a + w, cy, a + w, b + w, a, b + w, a, cy); arc(pts, cx, cy, r, Math.PI, Math.PI * 2); }
    else if (kind === 'B') { pts.push(a, cy, a, b, a + w, b, a + w, cy); arc(pts, cx, cy, r, 0, Math.PI); }
    out.push({ t: 'poly', pts: pts, fill: fill });
  }

  // Water: a small wave across the middle of the cell.
  function wave(out, x, y, s, ink) {
    var pts = [], w = s * 0.56, h = s * 0.11, x0 = x + (s - w) / 2, cy = y + s / 2, steps = 24;
    for (var k = 0; k <= steps; k++) {
      var t = k / steps;
      pts.push(x0 + w * t, cy - h * Math.sin(t * Math.PI * 4));
    }
    out.push({ t: 'path', pts: pts, closed: false, w: Math.max(0.9, Math.min(1.8, s * 72 * 0.06)), ink: ink == null ? 1 : ink, dash: null });
  }

  function gridLines(out, L, rows, cols, frame) {
    var w = cols * L.cell, h = rows * L.cell, i;
    for (i = 1; i < cols; i++) out.push({ t: 'line', x1: L.ox + i * L.cell, y1: L.oy, x2: L.ox + i * L.cell, y2: L.oy + h, w: RULE.w, ink: RULE.ink, cap: 'butt' });
    for (i = 1; i < rows; i++) out.push({ t: 'line', x1: L.ox, y1: L.oy + i * L.cell, x2: L.ox + w, y2: L.oy + i * L.cell, w: RULE.w, ink: RULE.ink, cap: 'butt' });
    if (frame !== false) out.push({ t: 'path', pts: [L.ox, L.oy, L.ox + w, L.oy, L.ox + w, L.oy + h, L.ox, L.oy + h], closed: true, w: FRAME.w, ink: FRAME.ink, dash: null });
  }

  function centred(out, text, cx, cy, face, size, ink) {
    out.push({ t: 'text', x: cx - T.width(text, face, size) / 2, y: cy + T.capHeight(face, size) / 2, text: text, face: face, size: size, ink: ink == null ? 1 : ink });
  }

  // The row numbers on the right, the column numbers underneath.
  function numbers(out, L, rows, cols, ink) {
    var size = numSize(L.cellPt), n = L.n, gx = L.ox + n * L.cell + COUNTS * L.cell * 0.5, gy = L.oy + n * L.cell + COUNTS * L.cell * 0.5;
    for (var k = 0; k < n; k++) {
      if (rows[k] != null) centred(out, String(rows[k]), gx, L.oy + (k + 0.5) * L.cell, NUM_FACE, size, ink);
      if (cols[k] != null) centred(out, String(cols[k]), L.ox + (k + 0.5) * L.cell, gy, NUM_FACE, size, ink);
    }
  }

  // ---------------------------------------------------------------- puzzle grid
  function puzzle(out, pz, x, y, size) {
    var d = dataOf(pz), n = d.n, L = lattice(x, y, size, n);
    gridLines(out, L, n, n);
    numbers(out, L, d.rows, d.cols);
    for (var i = 0; i < n * n; i++) {
      var h = d.hints[i];
      if (h === '.') continue;
      var cx = L.ox + (i % n) * L.cell, cy = L.oy + ((i / n) | 0) * L.cell;
      if (h === 'W') wave(out, cx, cy, L.cell);
      else piece(out, h, cx, cy, L.cell);
    }
  }

  // ---------------------------------------------------------------- solution grid
  // The whole fleet drawn in; the numbers in gray (opts.clues, default true).
  function solution(out, pz, x, y, size, opts) {
    opts = opts || {};
    var d = dataOf(pz), n = d.n, clues = opts.clues !== false, L = lattice(x, y, size, n, clues);
    gridLines(out, L, n, n);
    if (clues) numbers(out, L, d.rows, d.cols, SOLUTION_NUM_INK);
    for (var i = 0; i < n * n; i++) {
      if (d.shapes[i] === '.') continue;
      piece(out, d.shapes[i], L.ox + (i % n) * L.cell, L.oy + ((i / n) | 0) * L.cell, L.cell);
    }
  }

  // ---------------------------------------------------------------- fleet key
  // "1 × [ship]  2 × [ship] ..." on one line, longest ship first. Returns the width used;
  // `dry` only measures. unit: inches per ship square; size: text size in points.
  function fleetGroups(fleet) {
    var groups = [];
    fleet.forEach(function (L) {
      var g = groups[groups.length - 1];
      if (g && g.len === L) g.count++; else groups.push({ len: L, count: 1 });
    });
    return groups;
  }
  var KEY_GAP = 0.13, KEY_TEXT_GAP = 0.04;

  function fleetKeyWidth(fleet, unit, size) {
    var w = 0;
    fleetGroups(fleet).forEach(function (g, k) {
      w += (k ? KEY_GAP : 0) + T.width(g.count + ' ×', 'sans', size) + KEY_TEXT_GAP + g.len * unit;
    });
    return w;
  }

  function shipGlyph(out, len, x, y, unit, fill) {
    for (var k = 0; k < len; k++) {
      var kind = len === 1 ? 'S' : k === 0 ? 'L' : k === len - 1 ? 'R' : 'M';
      piece(out, kind, x + k * unit, y, unit, fill);
    }
  }

  // Draws the key centred on cx with its middle at cy.
  function fleetKey(out, fleet, cx, cy, unit, size) {
    var w = fleetKeyWidth(fleet, unit, size), x = cx - w / 2;
    fleetGroups(fleet).forEach(function (g, k) {
      if (k) x += KEY_GAP;
      var label = g.count + ' ×';
      out.push({ t: 'text', x: x, y: cy + T.capHeight('sans', size) / 2, text: label, face: 'sans', size: size, ink: 1 });
      x += T.width(label, 'sans', size) + KEY_TEXT_GAP;
      shipGlyph(out, g.len, x, cy - unit / 2, unit);
      x += g.len * unit;
    });
    return w;
  }

  // ---------------------------------------------------------------- tip diagrams
  // spec: { rows, cols, cells: [[r, c, kind, deduced]], rowNums: [..], colNums: [..] }
  // kind: a piece letter, 'X' (ship, shape unknown) or 'W' (water). Deduced cells are gray.
  // Drawn with `cell` inches per cell; returns the size used.
  function diagramSize(spec, cell) {
    return { w: (spec.cols + (spec.rowNums ? COUNTS : 0)) * cell, h: (spec.rows + (spec.colNums ? COUNTS : 0)) * cell };
  }

  function diagram(out, spec, x, y, cell) {
    var L = { cell: cell, ox: x, oy: y, cellPt: cell * 72, n: Math.max(spec.rows, spec.cols) };
    var sz = diagramSize(spec, cell);
    gridLines(out, L, spec.rows, spec.cols);
    var size = numSize(L.cellPt);
    (spec.rowNums || []).forEach(function (v, r) {
      if (v != null) centred(out, String(v), x + spec.cols * cell + COUNTS * cell / 2, y + (r + 0.5) * cell, NUM_FACE, size);
    });
    (spec.colNums || []).forEach(function (v, c) {
      if (v != null) centred(out, String(v), x + (c + 0.5) * cell, y + spec.rows * cell + COUNTS * cell / 2, NUM_FACE, size);
    });
    (spec.cells || []).forEach(function (s) {
      var cx = x + s[1] * cell, cy = y + s[0] * cell, ink = s[3] ? DEDUCED : 1;
      if (s[2] === 'W') wave(out, cx, cy, cell, ink);
      else piece(out, s[2], cx, cy, cell, ink);
    });
    return sz;
  }

  // ---------------------------------------------------------------- two-player grid
  // A 10 x 10 grid with column letters above and row numbers on the left. `size` is the
  // side of the square holding the grid and its labels.
  var GAME_LABELS = 0.9;
  function gameGrid(out, x, y, size) {
    var cell = size / (10 + GAME_LABELS), gx = x + GAME_LABELS * cell, gy = y + GAME_LABELS * cell;
    var L = { cell: cell, ox: gx, oy: gy, cellPt: cell * 72, n: 10 };
    gridLines(out, L, 10, 10);
    var fs = Math.max(KS.KDP.MIN_FONT_PT, Math.min(14, Math.round(cell * 72 * 0.45 * 2) / 2));
    for (var k = 0; k < 10; k++) {
      centred(out, 'ABCDEFGHIJ'.charAt(k), gx + (k + 0.5) * cell, y + GAME_LABELS * cell / 2, 'sansBold', fs);
      centred(out, String(k + 1), x + GAME_LABELS * cell / 2, gy + (k + 0.5) * cell, 'sansBold', fs);
    }
    return cell;
  }

  // ---------------------------------------------------------------- placeholder
  // Same outer geometry as the real thing (so layout checks see the same extent), plus a
  // screen-only note. It can never be printed: Download waits for every puzzle.
  function placeholder(out, x, y, size, n, counts) {
    var L = lattice(x, y, size, n, counts);
    gridLines(out, L, n, n);
    var note = 'Creating puzzle…', fs = Math.max(8, Math.min(12, size * 72 / 22));
    var w = T.width(note, 'sans', fs), mid = n * L.cell / 2;
    out.push({ t: 'rect', x: x + mid - w / 2 - 0.08, y: y + mid - 0.18, w: w + 0.16, h: 0.3, fill: 0, preview: true });
    out.push({ t: 'text', x: x + mid - w / 2, y: y + mid + T.capHeight('sans', fs) / 2 - 0.03, text: note, face: 'sans', size: fs, ink: 0.55, preview: true });
  }

  KS.Grid = {
    COUNTS: COUNTS,
    // The frame is stroked on the grid edge, so half of it lies outside `size` on each
    // side. Layout keeps this much room around every grid.
    STROKE_PAD: 2.5 / 72,
    cellPt: function (size, n, counts) { return size / (n + (counts === false ? 0 : COUNTS)) * 72; },
    numSize: numSize,
    dataOf: dataOf,
    puzzle: puzzle,
    solution: solution,
    piece: piece,
    wave: wave,
    shipGlyph: shipGlyph,
    fleetGroups: fleetGroups,
    fleetKey: fleetKey,
    fleetKeyWidth: fleetKeyWidth,
    diagram: diagram,
    diagramSize: diagramSize,
    gameGrid: gameGrid,
    placeholder: placeholder
  };
})();
