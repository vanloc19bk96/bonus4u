/*
 * Reads what the AI chat sent back. It is forgiving on purpose: people paste the whole reply, with
 * or without the code block, and chat models drift from the format (bold marks, arrows instead of
 * commas, numbered lines, the clues as a list, JSON). Nothing is guessed: what does not read as a
 * ladder is left out, and the app says which ladders are not ready.
 */
(function (root) {
  'use strict';
  var CX = root.CX = root.CX || {};
  var T = CX.text, P = CX.plan;

  // Plain lines without chat formatting.
  function lines(text) {
    var t = String(text || '').replace(/\r\n?/g, '\n').replace(/\\n/g, '\n');
    t = t.replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/ /g, ' ');
    return t.split('\n').map(function (l) {
      return l.replace(/^\s*```.*$/, '').replace(/^\s{0,3}#{1,6}\s*/, '').replace(/\*\*|__/g, '').replace(/^\s*>\s?/, '').replace(/^\s*[-*•]\s+/, '').replace(/`/g, '').trim();
    });
  }

  function cleanClue(s) {
    var t = T.cleanLine(String(s || '').replace(/^\s*["'“‘]+|["'”’]+\s*$/g, '')).trim();
    return t.charAt(0).toUpperCase() + t.slice(1);
  }

  // The prompt itself, pasted by mistake: it holds the example in the reply format.
  function isPrompt(text) { return /Reply with one code block in (?:exactly this|the same) format/.test(String(text)); }

  var RE_PUZZLE = /^(?:puzzle|ladder|no\.?)\s*(?:#\s*)?(\d{1,3})\b\s*(?:\([^)]*\))?\s*(?:[:.\-–—]\s*(.*))?$/i;
  var RE_NUMBERED = /^#?\s*(\d{1,3})\s*[.):]\s*(.+)$/;
  var RE_LADDER = /^(?:ladder|words|answer|solution|chain)\s*[:\-–—=]\s*(.+)$/i;
  var RE_CLUES = /^clues?\s*[:\-–—]\s*(.+)$/i;
  var RE_CLUE_N = /^clue\s*#?\s*(\d)\s*(?:\(([A-Za-z]+)\))?\s*[:.\-–—]\s*(.+)$/i;
  var RE_WORD_CLUE = /^([A-Za-z]{2,8})\s*(?:\(\d\)\s*)?[:=–—\-]\s*(.+)$/;
  var SEP = /\s*(?:,|;|→|->|=>|⇒|>|›|»|\||\/|–|—|\s-\s)\s*/;

  /*
   * The words of a ladder line, or null: "COLD, CORD, WORD", "cold → cord → word", "COLD CORD WORD".
   * Separated words may be any case; words with only spaces between must be capitals, so a sentence
   * is never read as a ladder.
   */
  function chain(s) {
    s = String(s || '').replace(/\([^)]*\)/g, ' ').replace(/[.!]+\s*$/, '').trim();
    if (!s) return null;
    var parts;
    if (SEP.test(s)) {
      parts = s.split(SEP).map(function (x) { return x.trim(); }).filter(Boolean);
      if (!parts.every(function (x) { return /^[A-Za-z]{2,8}$/.test(x); })) return null;
    } else {
      parts = s.split(/\s+/);
      if (!parts.every(function (x) { return /^[A-Z]{2,8}$/.test(x); })) return null;
    }
    return parts.length >= 3 ? parts.map(P.cleanWord) : null;
  }

  // Clues from one line: "a | b | c" or "a; b; c".
  function clueList(s) { return String(s).split(/\s*(?:\||;)\s*/).map(cleanClue).filter(Boolean); }

  function readText(text) {
    var out = [], cur = null;
    function start(no) { cur = { no: no, words: [], clues: [] }; out.push(cur); }
    function setWords(words) {
      if (!cur || cur.words.length) start(0);
      cur.words = words;
    }
    lines(text).forEach(function (l) {
      if (!l) return;
      var m, w;
      if ((m = RE_PUZZLE.exec(l))) {
        start(+m[1]);
        if (m[2] && (w = chain(m[2].replace(RE_LADDER, '$1')))) cur.words = w;
        return;
      }
      if ((m = RE_LADDER.exec(l))) { if ((w = chain(m[1]))) setWords(w); return; }
      if ((m = RE_CLUE_N.exec(l))) { if (cur && cur.words.length) cur.clues[+m[1] - 1] = cleanClue(m[3]); return; }
      if (/^clues?\s*:?\s*$/i.test(l)) { if (cur) cur.list = true; return; }   // "CLUES:", then a numbered list
      if ((m = RE_CLUES.exec(l))) { if (cur && cur.words.length) cur.clues = clueList(m[1]); return; }
      if (cur && cur.list && cur.words.length && (m = RE_NUMBERED.exec(l)) && !chain(m[2])) { cur.clues[+m[1] - 1] = cleanClue(m[2]); return; }
      if (cur && cur.words.length && (m = RE_WORD_CLUE.exec(l))) {
        var k = cur.words.slice(1, -1).indexOf(P.cleanWord(m[1]));
        if (k >= 0) { cur.clues[k] = cleanClue(m[2]); return; }
      }
      if ((m = RE_NUMBERED.exec(l)) && (w = chain(m[2]))) { start(+m[1]); cur.words = w; return; }
      if ((w = chain(l))) { setWords(w); return; }
    });
    return out;
  }

  // ---------- JSON, for replies that ignore the asked-for format ----------
  function jsonChunks(text) {
    var out = [], i = 0;
    while (i < text.length) {
      var ch = text.charAt(i);
      if (ch !== '{' && ch !== '[') { i++; continue; }
      var depth = 0, inStr = false, esc = false, j = i;
      for (; j < text.length; j++) {
        var c = text.charAt(j);
        if (inStr) { if (esc) esc = false; else if (c === '\\') esc = true; else if (c === '"') inStr = false; continue; }
        if (c === '"') inStr = true;
        else if (c === '{' || c === '[') depth++;
        else if (c === '}' || c === ']') { depth--; if (!depth) break; }
      }
      try { out.push(JSON.parse(text.slice(i, j + 1))); } catch (e) { /* not JSON */ }
      i = j + 1;
    }
    return out;
  }
  function asWords(v) {
    if (Array.isArray(v)) return v.map(function (x) { return P.cleanWord(String(x == null ? '' : x)); }).filter(Boolean);
    if (typeof v === 'string') return v.split(/[^A-Za-z]+/).map(P.cleanWord).filter(Boolean);
    return [];
  }
  function readJson(text) {
    var out = [];
    jsonChunks(String(text)).forEach(function (j) {
      var items = Array.isArray(j) ? j : j && (j.ladders || j.puzzles || j.items);
      if (!Array.isArray(items)) return;
      items.forEach(function (o) {
        if (!o || typeof o !== 'object' || Array.isArray(o)) { var aw = asWords(o); if (aw.length >= 3) out.push({ no: 0, words: aw, clues: [] }); return; }
        var words = asWords(o.words || o.ladder || o.steps);
        if (words.length < 3) return;
        var clues = [], rows = words.slice(1, -1);
        if (Array.isArray(o.clues)) clues = o.clues.map(cleanClue);
        else if (o.clues && typeof o.clues === 'object') {
          var by = {};
          Object.keys(o.clues).forEach(function (k) { by[P.cleanWord(k)] = cleanClue(o.clues[k]); });
          clues = rows.map(function (w) { return by[w] || ''; });
        }
        if (clues.length === words.length) clues = clues.slice(1, -1);   // a clue for every word: keep the rows'
        var no = Math.round(+(o.no || o.number || o.puzzle)) || 0;
        out.push({ no: no > 0 ? no : 0, words: words, clues: clues });
      });
    });
    return out;
  }

  /*
   * A ladders reply: { puzzles: [{ no (0 when the reply has no number), words, clues }] }.
   */
  function readPuzzles(text) {
    if (isPrompt(text)) return { puzzles: [] };
    var got = /"(?:ladders|words)"\s*:/.test(text) ? readJson(text) : [];
    if (!got.length) got = readText(text);
    return { puzzles: got.filter(function (p) { return p.words.length; }).map(function (p) { return { no: p.no, words: p.words, clues: Array.from(p.clues, function (c) { return c || ''; }) }; }) };
  }

  var SECTIONS = [
    { key: 'welcome', re: /^(?:welcome|intro(?:duction)?|opening(?:\s+note)?)\s*(?:note)?\s*(?::\s*(.*))?$/i },
    { key: 'closing', re: /^(?:closing|thank\s*you|last\s+page)\s*(?:note)?\s*(?::\s*(.*))?$/i },
    { key: 'blurb', re: /^(?:back\s+cover(?:\s+(?:text|description|blurb))?|blurb|book\s+description)\s*(?::\s*(.*))?$/i }
  ];

  // The extras reply: { welcome: [paragraphs], closing: [paragraphs], blurb: '' }.
  function readExtras(text) {
    var buf = { welcome: [], closing: [], blurb: [] }, key = null;
    if (isPrompt(text)) return { welcome: [], closing: [], blurb: '' };
    lines(text).forEach(function (l) {
      for (var i = 0; i < SECTIONS.length; i++) {
        var m = SECTIONS[i].re.exec(l);
        if (!m) continue;
        key = SECTIONS[i].key;
        if (m[1]) buf[key].push(m[1]);
        return;
      }
      if (key) buf[key].push(l);
    });
    return { welcome: T.cleanParagraphs(buf.welcome.join('\n')), closing: T.cleanParagraphs(buf.closing.join('\n')), blurb: T.cleanParagraphs(buf.blurb.join('\n')).join('\n') };
  }

  // Which kind of reply this looks like.
  function kind(text) {
    if (isPrompt(text)) return 'prompt';
    var e = readExtras(text);
    if (e.welcome.length || e.closing.length || e.blurb) return 'extras';
    if (readPuzzles(text).puzzles.length) return 'puzzles';
    return 'unknown';
  }

  CX.reader = { lines: lines, chain: chain, readPuzzles: readPuzzles, readExtras: readExtras, kind: kind, isPrompt: isPrompt };
})(typeof window !== 'undefined' ? window : globalThis);
