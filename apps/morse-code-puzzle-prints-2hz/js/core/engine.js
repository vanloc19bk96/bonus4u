/*
 * The Morse code rules. Every letter A to Z and every digit 0 to 9 has its International Morse
 * code, a short run of dots and dashes (ITU-R M.1677-1). A puzzle is a sentence written in that
 * code, one code per letter; punctuation is printed as it is. The code is the same in every puzzle
 * and every book, so any sentence with enough letters makes a fair puzzle: the only things that
 * keep a puzzle out of the book are no text, too few letters, or too much text for a page (the
 * layout checks that).
 */
(function (root) {
  'use strict';
  var CX = root.CX = root.CX || {};

  var ABC = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  var DIGITS = '0123456789';
  var MIN_LETTERS = 12;     // fewer letters is not much of a message
  var MAX_TEXT = 600;       // characters kept of one sentence (a page never holds more)
  var MARKS = '.,;:!?\'"-—–()&/%$#@*+=…';

  // International Morse code: '.' a dot, '-' a dash.
  var MORSE = {
    A: '.-', B: '-...', C: '-.-.', D: '-..', E: '.', F: '..-.', G: '--.', H: '....', I: '..', J: '.---', K: '-.-', L: '.-..', M: '--',
    N: '-.', O: '---', P: '.--.', Q: '--.-', R: '.-.', S: '...', T: '-', U: '..-', V: '...-', W: '.--', X: '-..-', Y: '-.--', Z: '--..',
    0: '-----', 1: '.----', 2: '..---', 3: '...--', 4: '....-', 5: '.....', 6: '-....', 7: '--...', 8: '---..', 9: '----.'
  };
  // Punctuation in Morse, for the chart page only (puzzles print punctuation as it is).
  var MARKS_MORSE = [['.', '.-.-.-'], [',', '--..--'], ['?', '..--..'], ["'", '.----.'], ['!', '-.-.--'], ['/', '-..-.'], ['(', '-.--.'], [')', '-.--.-'],
    ['&', '.-...'], [':', '---...'], [';', '-.-.-.'], ['=', '-...-'], ['+', '.-.-.'], ['-', '-....-'], ['"', '.-..-.'], ['@', '.--.-.']];

  // Letters outside A to Z that plain capitals can stand in for.
  var SPELL = { 'ß': 'SS', 'Æ': 'AE', 'æ': 'ae', 'Œ': 'OE', 'œ': 'oe', 'Ø': 'O', 'ø': 'o', 'Ł': 'L', 'ł': 'l', 'Đ': 'D', 'đ': 'd', 'Þ': 'Th', 'þ': 'th' };

  function isCoded(c) { return (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9'); }

  /*
   * A sentence as the book prints it in the solutions: chat formatting gone, straight quotes,
   * single spaces, no quotation marks around the whole of it.
   */
  function clean(s) {
    var t = String(s == null ? '' : s).replace(/\r\n?/g, '\n').replace(/\\n/g, ' ');
    t = t.replace(/[‘’‚‛′`´]/g, "'").replace(/[“”„‟″«»]/g, '"');
    t = t.replace(/<\/?[a-z][^>]*>/gi, '').replace(/\*{1,3}|_{2,}|~~|#+\s/g, '');
    t = t.replace(/\s*—\s*|\s+--?\s+|\s*---?\s*(?=\S)/g, ' — ').replace(/–/g, '-');
    t = t.replace(/\.\s?\.\s?\./g, '…');
    t = t.replace(/[ \t\n ]+/g, ' ').trim();
    // quotation marks around the whole sentence
    for (var i = 0; i < 2; i++) {
      var m = /^["'](.*)["']$/.exec(t);
      if (m && m[1].indexOf('"') < 0) t = m[1].trim();
    }
    t = t.replace(/^[-–—•*\s]+/, '').replace(/\s+([,.;:!?])/g, '$1');
    if (t.length > MAX_TEXT) t = CX.text.shortenAtWord(t, MAX_TEXT);
    return t;
  }

  // A name or reference under a sentence: no leading dash, no quotes, no trailing full stop.
  function cleanBy(s) {
    var t = clean(s).replace(/^(?:by|author|source|from)\s*[:\-–—]\s*/i, '').replace(/^[-–—\s]+/, '').replace(/^["']+|["']+$/g, '').trim();
    t = t.replace(/\s*\.$/, '');
    return t.slice(0, 80).trim();
  }

  // The capitals a puzzle is coded from: accents and odd letters spelled plainly, unknown signs out.
  function upper(s) {
    var t = String(s || '').replace(/[ßÆæŒœØøŁłĐđÞþ]/g, function (c) { return SPELL[c]; });
    t = t.normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase();
    var out = '';
    for (var i = 0; i < t.length; i++) {
      var c = t[i];
      if (isCoded(c) || c === ' ' || MARKS.indexOf(c) >= 0) out += c;
    }
    return out.replace(/\s+/g, ' ').trim();
  }

  // Letters and digits: the characters that are put in Morse.
  function letterCount(s) { var n = 0, t = upper(s); for (var i = 0; i < t.length; i++) if (isCoded(t[i])) n++; return n; }

  function freq(s) {
    var f = {}, t = upper(s);
    for (var i = 0; i < t.length; i++) { var c = t[i]; if (c >= 'A' && c <= 'Z') f[c] = (f[c] || 0) + 1; }
    return f;
  }

  /*
   * The words of a coded text, ready for the layout: [{ cells: [{ k: 'L' | 'P', ch }], glue }].
   * 'L' cells (letters and digits) are printed in Morse, 'P' cells (punctuation) as they are.
   * A word may break after a hyphen or a dash: the piece that follows has glue (no space before it).
   */
  function units(s) {
    var out = [];
    upper(s).split(' ').forEach(function (w) {
      if (!w) return;
      // pieces end after each hyphen or dash ("SELF-", "HELP"); no lookbehind, for older Safari
      var pieces = [], cur = '';
      for (var j0 = 0; j0 < w.length; j0++) {
        cur += w[j0];
        if ((w[j0] === '-' || w[j0] === '—') && j0 < w.length - 1) { pieces.push(cur); cur = ''; }
      }
      if (cur) pieces.push(cur);
      pieces.forEach(function (pc, i) {
        var cells = [];
        for (var j = 0; j < pc.length; j++) cells.push({ k: isCoded(pc[j]) ? 'L' : 'P', ch: pc[j] });
        out.push({ cells: cells, glue: i > 0 });
      });
    });
    return out;
  }

  // Letters most used in the sentence first; ties go by the alphabet, so the choice never moves.
  function ranked(s) {
    var f = freq(s);
    return Object.keys(f).sort(function (a, b) { return f[b] - f[a] || (a < b ? -1 : 1); });
  }

  /*
   * The letters printed for the solver at the start: the most used ones, but always leaving at
   * least four different letters to find.
   */
  function given(s, n) {
    var r = ranked(s);
    return r.slice(0, Math.max(0, Math.min(n, r.length - 4)));
  }

  /*
   * The hint at the back: one whole word of the message, the longest one that still has a letter
   * to find (ties: the first). Null when no word of three or more letters is left.
   */
  function hint(s, givenList) {
    var g = {}, best = null;
    (givenList || []).forEach(function (c) { g[c] = 1; });
    upper(s).split(/[\s—]+/).forEach(function (w) {
      var word = w.replace(/^[^A-Z0-9]+|[^A-Z0-9]+$/g, '');
      if (word.replace(/[^A-Z0-9]/g, '').length < 3) return;
      var open = word.split('').some(function (c) { return isCoded(c) && !g[c]; });
      if (open && (!best || word.length > best.length)) best = word;
    });
    return best;
  }

  // The Morse form of a text, for the check prompt and the tests: letters split by spaces, words by " / ".
  function encode(s) {
    return upper(s).split(' ').map(function (w) {
      return w.split('').map(function (c) { return MORSE[c] || c; }).join(' ');
    }).join(' / ');
  }

  // The plain text of a Morse string written as encode() writes it.
  function decode(m) {
    var inv = {};
    Object.keys(MORSE).forEach(function (k) { inv[MORSE[k]] = k; });
    return String(m).trim().split(/\s*\/\s*/).map(function (w) {
      return w.split(/\s+/).map(function (c) { return inv[c] || c; }).join('');
    }).join(' ');
  }

  // Things that keep a puzzle out of the book, in plain words.
  function problems(d) {
    var text = String((d && d.text) || '').trim();
    if (!text) return ['it has no text yet'];
    var n = letterCount(text);
    if (n < MIN_LETTERS) return ['it is too short (' + n + ' letters; a puzzle needs at least ' + MIN_LETTERS + ')'];
    return [];
  }

  // A text as a key for spotting the same sentence twice.
  function sameKey(s) { return upper(s).replace(/[^A-Z0-9]/g, ''); }

  CX.engine = {
    ABC: ABC, DIGITS: DIGITS, MORSE: MORSE, MARKS_MORSE: MARKS_MORSE, MIN_LETTERS: MIN_LETTERS, isCoded: isCoded,
    clean: clean, cleanBy: cleanBy, upper: upper, letterCount: letterCount, freq: freq, units: units,
    ranked: ranked, given: given, hint: hint, encode: encode, decode: decode, problems: problems, sameKey: sameKey
  };
})(typeof window !== 'undefined' ? window : globalThis);
