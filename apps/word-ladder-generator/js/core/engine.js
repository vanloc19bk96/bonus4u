/*
 * The ladder rules the app can prove without a word list: every word the same length and letters
 * only, exactly one letter changed on each step and in the same place, the number of steps the
 * level asks for, no word twice, start and end words far enough apart, and a clue for every word to
 * find that does not give its word away. Whether each word is a real, everyday word is the writer's
 * job: the prompts ask for it, the check prompt tests it, and the warnings catch the plain slips.
 */
(function (root) {
  'use strict';
  var CX = root.CX = root.CX || {};

  var MAX_CLUE = 64;   // characters: a clue longer than this is worth a look

  // How many letters differ, place by place, between two words of the same length.
  function lettersApart(a, b) {
    var n = Math.abs(a.length - b.length);
    for (var i = 0; i < Math.min(a.length, b.length); i++) if (a[i] !== b[i]) n++;
    return n;
  }
  // Where the letter changes between two neighbouring words (its place, from 0); -1 if none.
  function changedAt(a, b) {
    for (var i = 0; i < a.length; i++) if (a[i] !== b[i]) return i;
    return -1;
  }
  // The place that changes on each row to find: shade[i] is for words[i + 1].
  function shade(words) {
    var out = [];
    for (var i = 1; i < words.length - 1; i++) out.push(changedAt(words[i - 1], words[i]));
    return out;
  }

  // A word without a plain ending, when at least 3 letters stay: CORDS -> CORD, HEALED -> HEAL.
  function stem(w) {
    w = String(w || '').toUpperCase();
    var m = /^(.{3,}?)(?:ING|ED|ES|S)$/.exec(w);
    return m ? m[1] : w;
  }
  // Does a clue use its own word (or a plain form of it)? COLD in "a cold drink", CORDS for CORD.
  function givesAway(clue, word) {
    var words = String(clue || '').toUpperCase().split(/[^A-Z]+/).filter(Boolean);
    return words.some(function (x) { return x === word || (word.length >= 4 && stem(x) === stem(word)); });
  }

  /*
   * Things that keep a ladder out of the book, in plain words. d: { words, clues }; sp: { length,
   * steps } (what the settings ask of this ladder); clues: the book prints clues.
   */
  function problems(d, sp, clues) {
    var w = (d && d.words) || [], out = [];
    if (!w.length) return ['it has no words yet'];
    if (w.length < 3) return ['it needs a start word, the words to find and an end word'];
    var n = w[0].length;
    if (w.some(function (x) { return !/^[A-Z]+$/.test(x); })) out.push('every word must be letters only');
    if (w.some(function (x) { return x.length !== n; })) out.push('every word must have the same number of letters');
    else if (n !== sp.length) out.push('the words have ' + n + ' letters, not ' + sp.length);
    if (w.length - 1 !== sp.steps) out.push('it has ' + (w.length - 1) + ' steps, not ' + sp.steps);
    var seen = {};
    w.forEach(function (x) { if (seen[x]) out.push(x + ' is in it twice'); seen[x] = 1; });
    for (var i = 1; i < w.length; i++) {
      var diff = lettersApart(w[i - 1], w[i]);
      if (diff !== 1) out.push(w[i - 1] + ' to ' + w[i] + ' changes ' + diff + ' letters, not 1');
    }
    if (w[0].length === w[w.length - 1].length && lettersApart(w[0], w[w.length - 1]) < 2) out.push('the start and end words are too close');
    if (clues) {
      var c = (d && d.clues) || [];
      w.slice(1, -1).forEach(function (x, k) {
        var clue = String(c[k] || '').trim();
        if (!clue) out.push(x + ' has no clue');
        else if (givesAway(clue, x)) out.push('the clue for ' + x + ' uses the word itself');
      });
    }
    return out.filter(function (x, k, a) { return a.indexOf(x) === k; });
  }

  // Slips worth a look that still print: a word with no vowel, a clue too long for its row.
  function warnings(d, clues) {
    var out = [], w = (d && d.words) || [];
    w.forEach(function (x) { if (x.length >= 3 && !/[AEIOUY]/.test(x)) out.push(x + ' has no vowel: is it a real word?'); });
    if (clues) {
      w.slice(1, -1).forEach(function (x, k) {
        var clue = String((d.clues || [])[k] || '');
        if (clue.length > MAX_CLUE) out.push('the clue for ' + x + ' is long (' + clue.length + ' characters)');
      });
    }
    return out;
  }

  CX.engine = { problems: problems, warnings: warnings, lettersApart: lettersApart, changedAt: changedAt, shade: shade, givesAway: givesAway, MAX_CLUE: MAX_CLUE };
})(typeof window !== 'undefined' ? window : globalThis);
