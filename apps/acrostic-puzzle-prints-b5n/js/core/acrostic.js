/*
 * The acrostic engine: turns a quote into a puzzle.
 *
 * A puzzle: the quote, written into a grid of numbered squares (a black square between words), and
 * a list of clues A, B, C... Every answer is a real word, and the letters of all the answers
 * together are exactly the letters of the quote: each answer letter has the number of one square of
 * the grid, so solving a clue fills squares of the quote and the quote fills letters of the clues.
 * The first letters of the answers, read down, spell the KEY: the author's name, or the author and
 * the work the quote comes from.
 *
 * The app makes the answers itself (from SCOWL word lists, js/data/words.js) and proves them: the
 * letter counts match exactly, every first letter is right, and no square is used twice. An AI chat
 * only writes the clue for each word.
 *
 * The whole engine is one function so the background workers can run it too (ui/pool.js):
 * AcrosticEngine(words) -> the engine for those word lists.
 */
(function (root) {
  'use strict';
  var CX = root.CX = root.CX || {};

  function AcrosticEngine(WORDS) {
    var A = 65;

    var LEVELS = [
      { id: 'easy', label: 'Easy', section: 'Easy Puzzles', stars: 1, tier: 0, ideal: 4.6, letters: [45, 75],
        help: 'Shorter quotes and everyday words.' },
      { id: 'medium', label: 'Medium', section: 'Medium Puzzles', stars: 2, tier: 1, ideal: 5.4, letters: [65, 100],
        help: 'Longer quotes and a wider choice of words.' },
      { id: 'hard', label: 'Hard', section: 'Hard Puzzles', stars: 3, tier: 1, ideal: 6.4, letters: [85, 125],
        help: 'The longest quotes and longer answers.' }
    ];
    function level(id) { for (var i = 0; i < LEVELS.length; i++) if (LEVELS[i].id === id) return LEVELS[i]; return LEVELS[1]; }

    // The average answer length a puzzle may have: shorter is a pile of three-letter words, longer
    // has too few words to choose from.
    var AVG = [3.6, 7.9];
    var LEEWAY = 10;                 // letters a quote may be under (medium, hard) or over (easy, medium) its level
    var MIN_KEY = 3, MIN_WORD = 3, MAX_WORD = 14;
    var WORK = 30e6;   // the most words a puzzle may look at (about 2.5 s on an ordinary laptop)
    var PUNCT = /[,.;:!?\u2013]/;

    // ---------- text ----------
    // Plain text: no accents, straight apostrophes, one kind of dash, single spaces.
    function clean(s) {
      var t = String(s == null ? '' : s);
      if (t.normalize) t = t.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
      return t.replace(/[\u2018\u2019\u02bc`]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/\s*[\u2013\u2014]\s*|\s+--\s+/g, ' \u2013 ')
        .replace(/\u2026/g, '...').replace(/[\u00a0\s]+/g, ' ').trim();
    }
    function letters(s) { return clean(s).toUpperCase().replace(/[^A-Z]/g, ''); }

    /*
     * The squares of the grid, in reading order: { t: 'L', ch, no } for a letter (no: 1, 2, 3...)
     * and { t: 'B', p } for the black square between words, p: the punctuation shown in it (',' '.').
     * Apostrophes are left out (DONT), a hyphen or dash ends a word, quotation marks are dropped.
     * A last black square holds the closing punctuation.
     */
    function cells(text) {
      var s = clean(text).toUpperCase(), out = [], inWord = false, gap = false, punct = '', no = 0;
      for (var i = 0; i < s.length; i++) {
        var ch = s.charAt(i);
        if (ch >= 'A' && ch <= 'Z') {
          if (gap) { out.push({ t: 'B', p: punct }); punct = ''; gap = false; }
          out.push({ t: 'L', ch: ch, no: ++no });
          inWord = true;
        } else if (ch === "'") {
          continue;
        } else if (ch === ' ' || ch === '-' || ch === '/' || PUNCT.test(ch)) {
          if (inWord) { gap = true; inWord = false; }
          // the first mark between two words is shown; three dots stay an ellipsis
          if (PUNCT.test(ch) && no) { if (!punct) punct = ch; else if (punct === '.' && ch === '.') punct = '\u2026'; }
        }
      }
      if (punct) out.push({ t: 'B', p: punct });
      return out;
    }

    function counts(s) { var c = new Int16Array(26); for (var i = 0; i < s.length; i++) c[s.charCodeAt(i) - A]++; return c; }

    // ---------- the key ----------
    function nameWords(by) {
      return clean(by).replace(/\([^)]*\)/g, ' ').split(/[\s,]+/).filter(function (w) { return /[A-Za-z]/.test(w) && !/^(?:jr|sr|ii|iii|iv)\.?$/i.test(w); });
    }
    /*
     * The keys a quote can have, best first: the name, the name and the work, the last name and the
     * work, the last name, the work. { kind, text } (text as printed in the solutions).
     */
    var ONES = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
    var TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
    // 1 to 199 in words: "One Hundred Nineteen".
    function numberWords(n) {
      n = +n;
      if (!(n > 0 && n < 200)) return '';
      var h = n >= 100 ? 'One Hundred' : '', r = n % 100;
      var t = r < 20 ? ONES[r] : TENS[Math.floor(r / 10)] + (r % 10 ? ' ' + ONES[r % 10] : '');
      return (h && t ? h + ' ' + t : h || t);
    }
    // "Psalm 23:1-2" -> { book: 'Psalm', chapter: 23 }; "1 Corinthians 13:4" -> 'First Corinthians'.
    function bibleRef(by) {
      var m = /^\s*([123])?\s*([A-Za-z][A-Za-z ]*?)\s+(\d{1,3})(?::\d{1,3}(?:\s*[-\u2013]\s*\d{1,3})?)?\s*$/.exec(clean(by));
      if (!m) return null;
      return { book: (m[1] ? ['', 'First', 'Second', 'Third'][+m[1]] + ' ' : '') + m[2], chapter: +m[3] };
    }

    /*
     * The keys a quote can have, best first: the name, the name and the work, the first and last
     * name, the last name and the work, the last name, the work. For a Bible verse: the book, and
     * the book and chapter in words (PSALM TWENTY THREE). { kind, text } (text as printed in the
     * solutions).
     */
    function keyChoices(by, work) {
      var ref = bibleRef(by), w = clean(work).replace(/[^A-Za-z' ,]/g, ' ').replace(/\s+/g, ' ').trim(), out = [], seen = {};
      function add(kind, text) {
        var k = letters(text);
        if (!k || seen[k]) return;
        seen[k] = 1;
        out.push({ kind: kind, text: text });
      }
      if (ref) {
        add('name', ref.book);
        add('name+work', ref.book + ' ' + numberWords(ref.chapter));
        return out;
      }
      var words = nameWords(by), name = words.join(' ');
      var real = words.filter(function (x) { return x.replace(/[^A-Za-z]/g, '').length > 1; });
      var last = real.length > 1 ? real[real.length - 1] : '';
      var firstLast = real.length > 2 ? real[0] + ' ' + last : '';
      if (name) add('name', name);
      if (name && w) add('name+work', name + ', ' + w);
      if (firstLast) add('first+last', firstLast);
      if (last && w) add('last+work', last + ', ' + w);
      if (last) add('last', last);
      if (w) add('work', w);
      return out;
    }
    var KIND_COST = { name: 0, 'name+work': 0.35, 'first+last': 0.3, 'last+work': 0.6, last: 0.9, work: 1.2 };

    /*
     * The key for this quote: { kind, text, key (letters), n, avg } or { fail, why }.
     * room: { clues, letters } the most the page holds.
     */
    function chooseKey(text, by, work, lvl, room) {
      var Q = letters(text), T = Q.length, QC = counts(Q), lv = level(lvl), choices = keyChoices(by, work);
      room = room || {};
      if (/\d/.test(text)) return { fail: 'digits', why: 'The quote has a number in digits: write it in words (seven, not 7), so every square holds a letter.' };
      if (T < 12) return { fail: 'short', why: 'The quote is too short: it needs at least 12 letters.' };
      if (room.letters && T > room.letters) return { fail: 'room', why: 'The quote has ' + T + ' letters; the page has room for ' + room.letters + '. Choose a shorter quote (or a bigger page).' };
      // the level: a hard puzzle is a long quote, an easy one a short one (a little leeway either way)
      var top = Math.min(lv.letters[1], room.letters ? Math.floor(room.letters * 0.95) : lv.letters[1]), low = Math.min(lv.letters[0], Math.floor(top * 0.7));
      if (lv.id !== 'easy' && T < low - LEEWAY) return { fail: 'level', why: 'The quote has ' + T + ' letters: short for a ' + lv.id + ' puzzle, which has ' + low + ' to ' + top + '. Choose a longer quote.' };
      if (lv.id !== 'hard' && T > top + LEEWAY) return { fail: 'level', why: 'The quote has ' + T + ' letters: long for ' + (lv.id === 'easy' ? 'an ' : 'a ') + lv.id + ' puzzle, which has ' + low + ' to ' + top + '. Choose a shorter quote.' };
      if (!choices.length) return { fail: 'name', why: 'The quote needs the name of its author (or the work it comes from): its letters make the key.' };
      var best = null, why = [];
      choices.forEach(function (c) {
        var K = letters(c.text), n = K.length, KC = counts(K), missing = [];
        for (var i = 0; i < 26; i++) if (KC[i] > QC[i]) missing.push(String.fromCharCode(A + i));
        if (missing.length) { why.push({ c: c, m: 'letters', missing: missing }); return; }
        var avg = T / n;
        if (n < MIN_KEY) { why.push({ c: c, m: 'few' }); return; }
        if (room.clues && n > room.clues) { why.push({ c: c, m: 'clues', n: n }); return; }
        if (room.per && room.per[n] != null && T > room.per[n]) { why.push({ c: c, m: 'room', n: n, most: room.per[n] }); return; }
        if (avg < AVG[0]) { why.push({ c: c, m: 'shortq', avg: avg }); return; }
        if (avg > AVG[1]) { why.push({ c: c, m: 'longq', avg: avg }); return; }
        var cost = KIND_COST[c.kind] + Math.abs(avg - lv.ideal) * 0.45;
        if (!best || cost < best.cost) best = { kind: c.kind, text: c.text, key: K, n: n, avg: Math.round(avg * 100) / 100, cost: cost };
      });
      if (best) { delete best.cost; return best; }
      // the most useful reason: missing letters of the name first
      var nm = why.filter(function (x) { return x.c.kind === 'name'; })[0] || why[0];
      if (nm.m === 'letters') return { fail: 'letters', missing: nm.missing, why: 'The quote has no ' + nm.missing.join(', ') + ' for the key “' + nm.c.text + '”' + (why.length > 1 ? ', and no other key fits (name and work, last name)' : '') + '. Every letter of the key must be in the quote. Choose another quote, or add the work it comes from.' };
      if (nm.m === 'shortq') return { fail: 'shortq', why: 'The quote is short for the key “' + nm.c.text + '” (' + letters(nm.c.text).length + ' letters, one clue each). Choose a longer quote.' };
      if (nm.m === 'longq') return { fail: 'longq', why: 'The quote is long for the key “' + nm.c.text + '”: the answers would be very long words. Add the work it comes from (more clues), or choose a shorter quote.' };
      if (nm.m === 'room') return { fail: 'room', why: 'With the key “' + nm.c.text + '” (' + nm.n + ' clues) the page has room for a quote of ' + nm.most + ' letters; this one has ' + T + '. Choose a shorter quote (or a bigger page).' };
      if (nm.m === 'clues') return { fail: 'clues', why: 'The key “' + nm.c.text + '” needs ' + nm.n + ' clues; the page has room for ' + room.clues + '. Choose a quote by a shorter name (or a bigger page).' };
      return { fail: 'few', why: 'The key is too short: it needs at least ' + MIN_KEY + ' letters.' };
    }

    // ---------- the word lists ----------
    var lexCache = {};
    function lexicon(tier) {
      if (lexCache[tier]) return lexCache[tier];
      var parts = tier ? ['core', 'us_core', 'common', 'us_common'] : ['core', 'us_core'];
      var H = [], hs = 2463534242;
      for (var c = 0; c < 26; c++) { hs ^= hs << 13; hs >>>= 0; hs ^= hs >>> 17; hs ^= hs << 5; hs >>>= 0; H.push((hs % 1048573) * 1024 + c + 1); }
      var byFirst = [], ana = {}, freq = new Float64Array(26), all = 0;
      for (c = 0; c < 26; c++) byFirst.push([]);
      parts.forEach(function (part) {
        var t = /common/.test(part) ? 1 : 0, d = WORDS && WORDS[part];
        if (!d) return;
        Object.keys(d).forEach(function (k) {
          var n = +k, s = d[k];
          if (n < MIN_WORD || n > MAX_WORD) return;
          for (var i = 0; i < s.length; i += n) {
            var w = s.substr(i, n);
            if (BLOCK[w]) continue;
            var cnt = new Int8Array(26), h = 0;
            for (var j = 0; j < n; j++) { var x = w.charCodeAt(j) - A; cnt[x]++; h += H[x]; freq[x]++; all++; }
            var o = { w: w, cnt: cnt, h: h, len: n, f: w.charCodeAt(0) - A, tier: t };
            byFirst[o.f].push(o);
            (ana[h] || (ana[h] = [])).push(o);
          }
        });
      });
      for (c = 0; c < 26; c++) freq[c] /= Math.max(1, all);
      lexCache[tier] = { byFirst: byFirst, ana: ana, H: H, freq: freq };
      return lexCache[tier];
    }
    // Words that make poor answers: hard to clue kindly, or odd forms.
    var BLOCK = {};
    ('PRIVIES PRIVY TOILET TOILETS URINE URINAL ENEMA DIARRHEA LAXATIVE CORPSES CORPSE COFFIN COFFINS GALLOWS NOOSE CANCER TUMOR TUMORS DEATHS DYING ' +
      'GUNS GUNMAN GUNMEN BOMB BOMBS BOMBER BOMBERS BOMBED TERROR TERRORS DRUNK DRUNKS DRUNKEN BOOZE WHISKY WHISKEY VODKA BEER BEERS TOBACCO CIGAR CIGARS ' +
      'BLOODY GOD GODS DEVIL DEVILS SATAN DAMN JESUS CHRIST ALLAH BIBLE BIBLES CHURCH ' +
      'REV REVS AHA AHH AAH BAH BRR HMM PST SHH TSK UGH UMM ZZZ ETC VIZ ' +
      'SPECIFIER SPECIFIERS ACCESSOR LOCATER ' +
      // death, harm and illness: not for a relaxing book (the quotes themselves may still say them)
      'DEATH DEAD DIE DIED DIES KILL KILLS KILLED KILLER KILLERS KILLING MURDER MURDERS MURDERED MURDERER SLAY SLAYS SLAIN SUICIDE ' +
      'GRAVE GRAVES TOMB TOMBS BURIAL BURIALS BURY BURIES BURIED INTER INTERS INTERRED EMBALM EMBALMS EMBALMED FUNERAL FUNERALS ' +
      'DOOM DOOMS DOOMED MORGUE AUTOPSY LOBOTOMY SKULL SKULLS CARCASS GORE GORY BLOODSHED MASSACRE MASSACRES EXECUTION HANGED ' +
      'WIDOW WIDOWS WIDOWED ORPHAN ORPHANS HORROR HORRORS HATRED PLAGUE PLAGUES LEPER LEPERS INFECT INFECTS INFECTED DISEASE DISEASES ' +
      'RIFLE RIFLES PISTOL PISTOLS GUNFIRE AMBUSH AMBUSHED STAB STABS STABBED ASSAULT RAPE RAPED RAVISH RAVISHED RAVISHES TORTURE TORTURED ' +
      'BIRCHED FLOG FLOGS FLOGGED EXHUME EXHUMES EXHUMED ATHEIST ATHEISTS RUTTING AMPUTATE AMPUTATES AMPUTATED AMPUTATION DRUG DRUGS OPIUM HEROIN COCAINE OVERDOSE OVERDOSES MACHETE MACHETES ABDUCT ABDUCTS ABDUCTED DROWN DROWNS DROWNED ' +
      'ABORT ABORTS ABORTED ABORTION NUTTED RETCH RETCHES RETCHED PHLEGM VOMIT OUTHOUSE OUTHOUSES RUM RUMS ALE ALES GIN ' +
      // words that hurt, embarrass or take sides
      'SENILE SENILITY DIKE DIKES GHETTO GHETTOS ETHNIC ETHNICS SLAVE SLAVES GAY GAYS QUEER MANHOOD BOSOM BOSOMS BREASTS NUDE NUDES SEX SEXY PIMP NAZI NAZIS THATCHER THATCHERS ' +
      // odd forms the word list has
      'HIDED OUTPUTTED INPUTTED'
    ).split(' ').forEach(function (w) { if (w) BLOCK[w] = 1; });

    // ---------- random numbers (seeded, the same in the page and the workers) ----------
    function hash(str) {
      var h = 2166136261 >>> 0;
      str = String(str);
      for (var i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
      return h >>> 0;
    }
    function rng(seed) {
      var a = hash(seed) || 1;
      return function () {
        a = (a + 0x6D2B79F5) >>> 0;
        var t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      };
    }

    // ---------- the search ----------
    var VOWELS = [0, 4, 8, 14, 20], EXCESS = 10;
    function fits(cnt, R) { for (var i = 0; i < 26; i++) if (cnt[i] > R[i]) return false; return true; }
    // Two answers too close to each other (TREE and TREES, BAKE and BAKER).
    function related(a, b) {
      var n = Math.min(a.length, b.length);
      if (n >= 4 && a.slice(0, n) === b.slice(0, n)) return true;
      return n >= 5 && a.slice(0, 5) === b.slice(0, 5);
    }

    /*
     * The answers for one key: words[i] starts with key[i], and all the words together use exactly
     * the letters of the quote. Random but sure-footed: the slots with the fewest words go first,
     * each word is picked among the best few (length near the average still needed, letters the
     * rest has too many of), and the last three slots are searched through in full with an anagram
     * index. Gives up after ms milliseconds.
     */
    /*
     * The work is measured in words looked at, not in time, so the same seed makes the same
     * puzzle on a fast computer and a slow one. ms only stops a search that runs far too long.
     */
    function search(Q, K, avoid, tier, coreBias, seed, budget, ms) {
      var lex = lexicon(tier), F = lex.freq, rand = rng(seed);
      var n = K.length, T = Q.length, R0 = counts(Q), KC = counts(K), keyIdx = [], i;
      for (i = 0; i < n; i++) keyIdx.push(K.charCodeAt(i) - A);
      var order = keyIdx.map(function (f, s) { return s; }).sort(function (a, b) { return lex.byFirst[keyIdx[a]].length - lex.byFirst[keyIdx[b]].length || a - b; });
      var h0 = 0;
      for (i = 0; i < 26; i++) h0 += R0[i] * lex.H[i];
      var start = Date.now(), tries = 0, phase1 = Math.max(0, n - 3);
      function free(o, used) {
        if (avoid[o.w] || avoid[o.w.slice(0, -1)] && /S$/.test(o.w)) return false;
        for (var u = 0; u < used.length; u++) if (used[u] === o.w || related(used[u], o.w)) return false;
        return true;
      }
      var meter = { n: 0 };
      while ((meter.n < budget && Date.now() - start < ms) || tries < 3) {
        tries++;
        var R = Int16Array.from(R0), Rt = T, h = h0, used = [], ans = new Array(n), need = Int16Array.from(KC), ok = true;
        for (var s = 0; s < phase1 && ok; s++) {
          var slot = order[s], f = keyIdx[slot], left = n - s - 1;
          need[f]--;
          var target = Rt / (left + 1), cands = [];
          var list = lex.byFirst[f];
          meter.n += list.length;
          for (var j = 0; j < list.length; j++) {
            var o = list[j], rest = Rt - o.len;
            if (rest < MIN_WORD * left || rest > MAX_WORD * left) continue;
            if (Math.abs(o.len - target) > 3.5) continue;
            if (!fits(o.cnt, R)) continue;
            var bad = false;
            for (var x = 0; x < 26; x++) if (R[x] - o.cnt[x] < need[x]) { bad = true; break; }
            if (bad || !free(o, used)) continue;
            // the rest must still read like English: not too few or too many vowels
            if (left > 1) {
              var vw = 0;
              for (var v = 0; v < VOWELS.length; v++) vw += R[VOWELS[v]] - o.cnt[VOWELS[v]];
              vw += (R[24] - o.cnt[24]) * 0.5;
              if (vw / rest < 0.27 || vw / rest > 0.58) continue;
            }
            var sc = -Math.abs(o.len - target) * 0.6 - o.tier * coreBias - (o.len === 3 ? 0.5 : 0);
            for (x = 0; x < 26; x++) if (o.cnt[x]) sc += o.cnt[x] * (R[x] / Rt - F[x]) * EXCESS;
            cands.push([sc + rand() * 1.2, o]);
          }
          if (!cands.length) { ok = false; break; }
          cands.sort(function (a, b) { return b[0] - a[0]; });
          var pick = cands[Math.floor(rand() * Math.min(6, cands.length))][1];
          ans[slot] = pick.w; used.push(pick.w);
          for (x = 0; x < 26; x++) R[x] -= pick.cnt[x];
          Rt -= pick.len; h -= pick.h;
        }
        if (!ok) continue;
        var rest3 = order.slice(phase1), done = finish(rest3, keyIdx, R, Rt, h, used, lex, rand, free, meter);
        if (done) {
          rest3.forEach(function (slot, k) { ans[slot] = done[k]; });
          return { words: ans, tries: tries, looked: meter.n };
        }
      }
      return null;
    }

    // The last slots (up to three), searched in full: two loops and an anagram look-up.
    function finish(slots, keyIdx, R, Rt, h, used, lex, rand, free, meter) {
      var m = slots.length;
      // The word that is exactly the letters left (R minus the words in extra): the hash finds the
      // candidates, the letter counts decide.
      function last(f, len, hh, extra) {
        if (len < MIN_WORD || len > MAX_WORD) return null;
        var a = lex.ana[hh];
        if (!a) return null;
        for (var i = 0; i < a.length; i++) {
          var o = a[i];
          if (o.f !== f || o.len !== len || !free(o, used.concat(extra.map(function (e) { return e.w; })))) continue;
          var same = true;
          for (var x = 0; x < 26 && same; x++) {
            var left = R[x];
            for (var e = 0; e < extra.length; e++) left -= extra[e].cnt[x];
            if (o.cnt[x] !== left) same = false;
          }
          if (same) return o;
        }
        return null;
      }
      function options(f, R, Rt, left, extra) {
        var out = [], list = lex.byFirst[f], all = used.concat(extra);
        meter.n += list.length;
        for (var i = 0; i < list.length; i++) {
          var o = list[i], r = Rt - o.len;
          if (r < MIN_WORD * left || r > MAX_WORD * left) continue;
          if (fits(o.cnt, R) && free(o, all)) out.push(o);
        }
        for (i = out.length - 1; i > 0; i--) { var j = Math.floor(rand() * (i + 1)), t = out[i]; out[i] = out[j]; out[j] = t; }
        return out;
      }
      if (m === 0) return Rt === 0 ? [] : null;
      if (m === 1) { var one = last(keyIdx[slots[0]], Rt, h, []); return one ? [one.w] : null; }
      var As = options(keyIdx[slots[0]], R, Rt, m - 1, []).slice(0, 700);
      for (var a = 0; a < As.length; a++) {
        var wa = As[a];
        if (m === 2) { var o2 = last(keyIdx[slots[1]], Rt - wa.len, h - wa.h, [wa]); if (o2) return [wa.w, o2.w]; continue; }
        var R1 = new Int16Array(26);
        for (var x = 0; x < 26; x++) R1[x] = R[x] - wa.cnt[x];
        var Bs = options(keyIdx[slots[1]], R1, Rt - wa.len, 1, [wa.w]).slice(0, 450);
        for (var b = 0; b < Bs.length; b++) {
          var wb = Bs[b], o3 = last(keyIdx[slots[2]], Rt - wa.len - wb.len, h - wa.h - wb.h, [wa, wb]);
          if (o3) return [wa.w, wb.w, o3.w];
        }
      }
      return null;
    }

    /*
     * Which square each answer letter goes to: map[i][j] is the number of the square of letter j of
     * answer i. Every square is used once; the squares of a letter are dealt out at random, so an
     * answer's letters lie all over the quote.
     */
    function deal(text, words, seed) {
      var rand = rng(seed + '|deal'), by = {};
      cells(text).forEach(function (c) { if (c.t === 'L') (by[c.ch] = by[c.ch] || []).push(c.no); });
      Object.keys(by).forEach(function (ch) {
        var a = by[ch];
        for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(rand() * (i + 1)), t = a[i]; a[i] = a[j]; a[j] = t; }
      });
      return words.map(function (w) { return w.split('').map(function (ch) { return by[ch].pop(); }); });
    }

    /*
     * Makes a puzzle. job: { text, by, work, level, seed, room: { clues, letters }, avoid?: [words], budget?, ms? }.
     * Returns { text, by, work, level, key, keyText, keyKind, words, map, tries } or { fail, why }.
     */
    function puzzle(job) {
      var text = clean(job.text), by = clean(job.by), work = clean(job.work || ''), lvl = level(job.level).id;
      var k = chooseKey(text, by, work, lvl, job.room);
      if (k.fail) return k;
      var avoid = {};
      clean(text).toUpperCase().split(/[^A-Z']+/).forEach(function (w) { w = w.replace(/'/g, ''); if (w) { avoid[w] = 1; avoid[w + 'S'] = 1; } });
      // the answers of the book's other puzzles, so the same word does not come back puzzle after puzzle
      (job.avoid || []).forEach(function (w) { avoid[w] = 1; });
      // easy: everyday words first, then the wider list with a strong pull to everyday words
      var plan = lvl === 'easy' ? [[0, 0, 0.5], [1, 1.4, 0.5]] : [[1, lvl === 'medium' ? 0.9 : 0.25, 1]], budget = job.budget || WORK, ms = job.ms || 10000, found = null;
      for (var t = 0; t < plan.length && !found; t++) found = search(letters(text), k.key, avoid, plan[t][0], plan[t][1], job.seed + '|' + k.key + '|' + t, budget * plan[t][2], ms * plan[t][2]);
      if (!found) return { fail: 'words', why: 'The app found no set of answer words for this quote and key this time. Try again, or choose another quote.' };
      return {
        text: text, by: by, work: work, level: lvl, key: k.key, keyText: k.text, keyKind: k.kind,
        words: found.words, map: deal(text, found.words, job.seed), tries: found.tries, looked: found.looked
      };
    }

    /*
     * The checks a stored puzzle must pass (a project file can be hand-edited): [] when all is well.
     * The first letters spell the key, every square of the quote is used once by a letter of the
     * same kind, and nothing else.
     */
    function check(pz) {
      var out = [];
      if (!pz || typeof pz !== 'object') return ['not a puzzle'];
      if (!Array.isArray(pz.words) || !Array.isArray(pz.map) || pz.words.length !== pz.map.length || typeof pz.key !== 'string') return ['damaged'];
      if (pz.words.length !== pz.key.length) return ['the key and the answers do not match'];
      var cs = cells(pz.text), lettersAt = {}, total = 0, seen = {};
      cs.forEach(function (c) { if (c.t === 'L') { lettersAt[c.no] = c.ch; total++; } });
      var used = 0;
      pz.words.forEach(function (w, i) {
        if (typeof w !== 'string' || !/^[A-Z]{1,20}$/.test(w)) { out.push('answer ' + (i + 1) + ' is not a word'); return; }
        if (w.charAt(0) !== pz.key.charAt(i)) out.push('answer ' + (i + 1) + ' does not start with the key letter');
        var m = pz.map[i];
        if (!Array.isArray(m) || m.length !== w.length) { out.push('answer ' + (i + 1) + ' has no squares'); return; }
        m.forEach(function (no, j) {
          if (seen[no]) out.push('square ' + no + ' is used twice');
          seen[no] = 1; used++;
          if (lettersAt[no] !== w.charAt(j)) out.push('square ' + no + ' does not hold ' + w.charAt(j));
        });
      });
      if (!out.length && used !== total) out.push('the answers use ' + used + ' of the ' + total + ' letters');
      return out;
    }

    // The clue letter of answer i: A to Z, then AA, BB...
    function label(i) { return i < 26 ? String.fromCharCode(A + i) : String.fromCharCode(A + i % 26) + String.fromCharCode(A + i % 26); }

    // For the grid: square number -> clue label.
    function owners(pz) {
      var o = {};
      pz.map.forEach(function (m, i) { m.forEach(function (no) { o[no] = label(i); }); });
      return o;
    }

    /*
     * The two hint letters of every answer: [[j1, j2]] (positions in the word, never the first
     * letter, which the key gives away). Seeded, so a puzzle always has the same hints.
     */
    function hints(pz, seed) {
      var rand = rng((seed || '') + '|' + pz.key + '|' + pz.words.join(''));
      return pz.words.map(function (w) {
        var pos = [];
        for (var j = 1; j < w.length; j++) pos.push(j);
        for (var i = pos.length - 1; i > 0; i--) { var k = Math.floor(rand() * (i + 1)), t = pos[i]; pos[i] = pos[k]; pos[k] = t; }
        return pos.slice(0, 2).sort(function (a, b) { return a - b; });
      });
    }

    function fingerprint(pz) { return hash(letters(pz.text) + '|' + pz.words.join(',')).toString(36); }

    return {
      LEVELS: LEVELS, AVG: AVG, MIN_KEY: MIN_KEY, MAX_WORD: MAX_WORD,
      level: level, clean: clean, letters: letters, cells: cells, keyChoices: keyChoices, chooseKey: chooseKey,
      puzzle: puzzle, check: check, label: label, owners: owners, hints: hints, fingerprint: fingerprint, deal: deal, hash: hash, rng: rng
    };
  }

  CX.AcrosticEngine = AcrosticEngine;
  CX.acrostic = AcrosticEngine(root.CW_WORDS);
})(typeof window !== 'undefined' ? window : globalThis);
