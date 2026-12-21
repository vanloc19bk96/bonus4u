/*
 * Reads what the AI chat sent back. It is forgiving on purpose: people paste the whole reply, with
 * or without the code block, and chat models drift from the format (bold marks, numbered lists,
 * "quote" — Author on one line). What does not read as a quote or a clue is left out, and the app
 * says which puzzles or words are still missing.
 */
(function (root) {
  'use strict';
  var CX = root.CX = root.CX || {};

  // Plain lines without chat formatting.
  function lines(text) {
    var t = String(text || '').replace(/\r\n?/g, '\n').replace(/\\n/g, '\n');
    t = t.replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/\u00a0/g, ' ');
    return t.split('\n').map(function (l) {
      return l.replace(/^\s*```.*$/, '').replace(/^\s{0,3}#{1,6}\s*/, '').replace(/\*\*/g, '').replace(/^\s*>\s?/, '').replace(/^\s*[-*\u2022]\s+(?=\S)/, '').trim();
    });
  }

  var RE_PUZZLE = /^(?:puzzle|acrostic|quote)\s*(?:no\.?\s*|#\s*)?(\d{1,3})\b\s*(?:\([^)]*\))?\s*(?:[:.\-\u2013\u2014]\s*(.*))?$/i;
  var RE_TEXT = /^(?:quote|quotation|text|verse|line)\s*[:\-\u2013\u2014]\s*(.*)$/i;
  var RE_BY = /^(?:author|by|reference|ref|said\s+by|name)\s*[:\-\u2013\u2014]\s*(.*)$/i;
  var RE_WORK = /^(?:work|source|from|book|title)\s*[:\-\u2013\u2014]\s*(.*)$/i;
  var RE_TR = /^(?:translator|translated\s+by|translation|trans\.?|tr\.)\s*[:\-\u2013\u2014]?\s*(.*)$/i;
  var RE_CHECK = /^(?:check|key|letters)\s*[:\-\u2013\u2014]/i;
  var RE_NUM = /^(\d{1,3})\s*[.):]\s+(.+)$/;

  // '"Well done..." — Benjamin Franklin, Poor Richard' -> { text, by, work }.
  function inline(s) {
    s = String(s || '').trim();
    var m = /^"(.+)"\s*(?:[-\u2013\u2014~]+|,)\s*(.+)$/.exec(s) || /^(.+?)\s+[-\u2013\u2014~]{1,2}\s+([^\u2013\u2014]+)$/.exec(s);
    if (!m) return { text: s, by: '', work: '' };
    var who = m[2].split(/\s*,\s*/);
    return { text: m[1], by: who[0] || '', work: who.slice(1).join(', ') };
  }

  /*
   * A quotes reply: { quotes: [{ no (0 when the reply has no numbers), text, by, work }], structured }.
   */
  function readQuotes(text) {
    var out = [], cur = null, structured = false, open = false;
    function start(no) { cur = { no: no, text: '', by: '', work: '', tr: '' }; out.push(cur); open = false; }
    lines(text).forEach(function (l) {
      var m;
      if (!l) { open = false; return; }
      if ((m = RE_PUZZLE.exec(l)) && !RE_TEXT.test(l)) {
        structured = true; start(+m[1]);
        if (m[2] && m[2].trim()) { var x = inline(m[2]); cur.text = x.text; cur.by = x.by; cur.work = x.work; open = true; }
        return;
      }
      if (RE_CHECK.test(l)) { open = false; return; }
      if ((m = RE_BY.exec(l))) { if (cur) { cur.by = m[1].trim(); open = false; } return; }
      if ((m = RE_TR.exec(l)) && /[:\-\u2013\u2014]/.test(l)) { if (cur) { cur.tr = m[1].trim(); open = false; } return; }
      if ((m = RE_WORK.exec(l))) { if (cur) { cur.work = m[1].trim(); open = false; } return; }
      if ((m = RE_TEXT.exec(l))) {
        structured = true;
        if (!cur || cur.text) start(0);
        var y = inline(m[1]);
        cur.text = y.text; if (y.by && !cur.by) { cur.by = y.by; cur.work = y.work; }
        open = true;
        return;
      }
      if ((m = RE_NUM.exec(l))) {
        structured = true; start(+m[1]);
        var z = inline(m[2]); cur.text = z.text; cur.by = z.by; cur.work = z.work; open = true;
        return;
      }
      if (cur && open) cur.text += ' ' + l;
    });
    var res = out.filter(function (q) { return q.text.trim(); });
    res.forEach(function (q) { q.text = CX.content && CX.content.unquote ? CX.content.unquote(q.text) : q.text.trim(); q.work = q.work.replace(/^\(?none\)?$|^n\/?a$|^unknown$|^-+$/i, '').replace(/^"|"$/g, ''); q.tr = (q.tr || '').replace(/^\(?none\)?$|^n\/?a$|^unknown$|^-+$|^\(?not translated\)?$|^original(?: english)?$/i, ''); });
    return { quotes: res, structured: structured };
  }

  /*
   * A clues reply: [{ word, clue }]. Lines like "WORD: clue", "1. WORD - clue", "WORD (5): clue".
   */
  function readClues(text) {
    var out = [];
    lines(text).forEach(function (l) {
      var m = /^(?:\d{1,3}\s*[.)]\s*)?([A-Za-z]{2,20})\s*(?:\(\d+\))?\s*(?::|\s[-\u2013\u2014]\s|=)\s*(.+)$/.exec(l);
      if (!m) return;
      var w = m[1].toUpperCase();
      // "Note: ..." is the chat talking; "NOTE: ..." in capitals, as the prompt asks, is an answer
      // (and "WORD: clue" is the prompt's own format line, copied back)
      if (/^(?:WORD|ANSWER|CLUE|NOTE|PUZZLE)$/.test(w) && (m[1] !== w || /^clue$/i.test(m[2].trim()))) return;
      out.push({ word: w, clue: m[2].trim() });
    });
    return out;
  }

  // Which kind of reply this looks like: 'quotes', 'clues' or 'unknown'.
  function kind(text) {
    var q = readQuotes(text);
    if (q.quotes.length && q.structured && q.quotes.some(function (x) { return x.by; })) return 'quotes';
    var c = readClues(text);
    if (c.length) return 'clues';
    if (q.quotes.length) return 'quotes';
    return 'unknown';
  }

  CX.reader = { lines: lines, readQuotes: readQuotes, readClues: readClues, kind: kind, inline: inline };
})(typeof window !== 'undefined' ? window : globalThis);
