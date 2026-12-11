/*
 * Reads what the AI chat sent back. It is forgiving on purpose: people paste the whole reply,
 * with or without the code block, and chat models drift from the format (bold marks, numbered
 * words, one word a line instead of commas). Puzzles it cannot use are counted and explained,
 * never guessed at.
 */
(function (root) {
  'use strict';
  var CX = root.CX = root.CX || {};
  var T = CX.text;

  // Plain lines without chat formatting.
  function lines(text) {
    var t = String(text || '').replace(/\r\n?/g, '\n').replace(/\\n/g, '\n');
    t = t.replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/ /g, ' ');
    return t.split('\n').map(function (l) {
      return l.replace(/^\s*```.*$/, '').replace(/^\s{0,3}#{1,6}\s*/, '').replace(/\*\*|__/g, '').replace(/^\s*>\s?/, '').trim();
    });
  }

  function clean(s) { return T.cleanLine(String(s || '').replace(/^\s*[*_]+|[*_]+\s*$/g, '')); }

  // A puzzle starts with "PUZZLE: 1950s – Music & Dance 2" (or THEME:, ROUND:, a bare "Puzzle 3").
  var RE_HEAD = /^(?:puzzle|theme|round|topic|category|section)\s*#?\s*\d*\s*(?:[:.\-–—]\s*(.*))?$/i;
  var RE_TITLE = /^(?:title|puzzle\s+title|name)\s*[:\-–—]\s*(.*)$/i;
  var RE_MEMO = /^(?:remember(?:\s+when)?|memory|memo|blurb|description|story)\s*[:\-–—]\s*(.*)$/i;
  var RE_WORDS = /^(?:words?(?:\s+list)?|word\s+bank|list|hidden\s+words)\s*(?:\(\d+\))?\s*[:\-–—]\s*(.*)$/i;

  // "JUKEBOX, POODLE SKIRT; Sock hop" -> ['JUKEBOX', 'POODLE SKIRT', 'Sock hop']. Numbers in front
  // ("1. Jukebox") and notes in brackets ("Hula Hoop (toy)") are dropped.
  function splitWords(s) {
    return String(s || '').split(/\s*(?:[,;•·|\t]|\s[-–—]\s)\s*/).map(function (w) {
      return w.replace(/^\s*(?:[-*+]|\d{1,2}[.)])\s*/, '').replace(/\s*[(\[][^)\]]*[)\]]\s*/g, ' ').replace(/^["'“‘]+|["'”’.]+$/g, '').replace(/\s+/g, ' ').trim();
    }).filter(Boolean);
  }

  /*
   * Puzzles from a reply. Returns {
   *   puzzles: [{ head, title, memo, words: [as written] }],
   *   skipped: [{ title, why }]
   * }
   */
  function readPuzzles(text) {
    var out = [], skipped = [], cur = null, field = null;
    function finish() {
      if (!cur) return;
      var title = T.cleanTitle(cur.title), memo = T.cleanParagraphs(cur.memo.join('\n')).join(' ');
      if (!title && !cur.words.length && !memo) { cur = null; return; }
      var why = !title ? 'it had no TITLE' : !cur.words.length ? 'it had no WORDS' : '';
      if (why) skipped.push({ title: title || cur.head || '(no title)', why: why });
      else out.push({ head: clean(cur.head), title: title, memo: memo, words: cur.words });
      cur = null; field = null;
    }
    function open(head) { finish(); cur = { head: head || '', title: '', memo: [], words: [] }; }
    lines(text).forEach(function (l) {
      if (!l) { if (field === 'words' || field === 'memo') field = null; return; }
      var m;
      if ((m = RE_TITLE.exec(l))) {
        if (!cur || cur.title || cur.words.length) open(cur && !cur.title && !cur.words.length ? cur.head : '');
        cur.title = m[1]; field = 'title'; return;
      }
      if ((m = RE_MEMO.exec(l))) { if (!cur) open(''); cur.memo = m[1] ? [m[1]] : []; field = 'memo'; return; }
      if ((m = RE_WORDS.exec(l))) { if (!cur) open(''); Array.prototype.push.apply(cur.words, splitWords(m[1])); field = 'words'; return; }
      if ((m = RE_HEAD.exec(l))) { open(m[1] || ''); return; }
      if (!cur) return;
      if (field === 'words') Array.prototype.push.apply(cur.words, splitWords(l));
      else if (field === 'memo') cur.memo.push(l);
      else if (field === 'title') { cur.memo.push(l); field = 'memo'; }
    });
    finish();
    return { puzzles: out, skipped: skipped };
  }

  // A header is the label alone on its line, or the label, a colon and the first item.
  var SECTIONS = [
    { key: 'welcome', re: /^(?:welcome(?:\s+letter)?|welcome\s+to\s+the\s+book)\s*(?::\s*(.*))?$/i },
    { key: 'blurb', re: /^(?:back\s+cover(?:\s+(?:text|description|blurb))?|blurb|book\s+description)\s*(?::\s*(.*))?$/i }
  ];

  function items(arr) {
    return arr.filter(Boolean).map(function (l) { return clean(l.replace(/^(?:[-*•–]|\d{1,2}[.)])\s+/, '')); }).filter(Boolean);
  }

  // The extras reply: { welcome: [paragraphs], blurb: '' }.
  function readExtras(text) {
    var out = { welcome: [], blurb: '' }, buf = { welcome: [], blurb: [] };
    var key = null;
    lines(text).forEach(function (l) {
      if (!l) { if (key) buf[key].push(''); return; }
      for (var i = 0; i < SECTIONS.length; i++) {
        var m = SECTIONS[i].re.exec(l);
        if (m) { key = SECTIONS[i].key; if (m[1]) buf[key].push(m[1]); return; }
      }
      if (key) buf[key].push(l);
    });
    out.welcome = T.cleanParagraphs(buf.welcome.join('\n'));
    out.blurb = T.cleanParagraphs(buf.blurb.join('\n')).join('\n');
    return out;
  }

  // ---------- the decade pages ----------
  var WORDS = { forties: '1940s', fifties: '1950s', sixties: '1960s', seventies: '1970s', eighties: '1980s', nineties: '1990s', noughties: '2000s', aughts: '2000s' };

  // "1950s", "the '50s", "50s", "Fifties" -> "1950s" (null when the text names no decade).
  function decadeIn(s) {
    var m = /(?:^|[^0-9])((?:19|20)\d0|['’]?\d0)['’]?s\b/i.exec(s);
    if (m) {
      var d = m[1].replace(/['’]/g, '');
      if (d.length === 2) d = (d === '00' ? '20' : '19') + d;
      return d + 's';
    }
    var w = /\b(forties|fifties|sixties|seventies|eighties|nineties|noughties|aughts)\b/i.exec(s);
    return w ? WORDS[w[1].toLowerCase()] : null;
  }

  // A decade heading: "DECADE: 1950s", "The 1950s", "1950s – Rock 'n' Roll" (a line that is not a list item).
  var RE_DECADE_LABEL = /^(?:decade|era|part|chapter)\s*\d*\s*[:.\-–—]\s*(.+)$/i;
  var RE_DECADE_LINE = /^(?:the\s+)?(?:(?:19|20)\d0|['’]\d0)['’]?s\b\s*(?:[:\-–—]\s*[^:]{0,60})?:?$/i;
  var ERA_SECTIONS = [
    { key: 'intro', re: /^(?:intro(?:duction)?|opening|about\s+the\s+decade)$/i },
    { key: 'timeline', re: /^(?:(?:decade\s+)?at\s+a\s+glance|timeline|mini\s+timeline|key\s+moments|moments)$/i },
    { key: 'facts', re: /^(?:did\s+you\s+know\??|fun\s+facts|facts)$/i },
    { key: 'memories', re: /^(?:memory\s+prompts|memories|remember\s+when\??|your\s+memories|writing\s+prompts)$/i }
  ];

  // "1955: Disneyland opens." -> "1955|Disneyland opens."; a line without a year keeps "|text".
  function moment(l) {
    var m = /^(?:in\s+)?((?:19|20)\d\d)\s*(?:[:\-–—.)]|,)?\s+(.+)$/i.exec(l);
    return m ? m[1] + '|' + clean(m[2]) : '|' + clean(l);
  }

  /*
   * The decade pages reply: { '1950s': { intro: [paragraphs], timeline: ['1955|text'], facts: [], memories: [] } }.
   * A section header may carry its decade ("The 1950s at a glance:") and its first item after a colon.
   */
  function readEras(text) {
    var out = {}, buf = {}, cur = null, key = null;
    function open(id) {
      if (!buf[id]) buf[id] = { intro: [], timeline: [], facts: [], memories: [] };
      cur = id; key = null;
    }
    lines(text).forEach(function (l) {
      if (!l) { if (cur && key === 'intro') buf[cur].intro.push(''); return; }
      var m, d;
      if ((m = RE_DECADE_LABEL.exec(l)) && (d = decadeIn(m[1])) && !/^\s*[-*•]/.test(l)) { open(d); return; }
      if (RE_DECADE_LINE.test(l) && (d = decadeIn(l))) { open(d); return; }
      // "AT A GLANCE:", "The 1950s at a glance: first item"
      var h = /^(?:(?:the\s+)?(?:(?:19|20)\d0|['’]\d0)['’]?s\s+)?([a-z][a-z\s?']{2,30}?)\s*(?::\s*(.*))?$/i.exec(l);
      if (h && (h[2] != null || /^[A-Z\s?']+$/.test(h[1]) || !/[.!]$/.test(l))) {
        for (var i = 0; i < ERA_SECTIONS.length; i++) {
          if (!ERA_SECTIONS[i].re.test(h[1].trim())) continue;
          d = decadeIn(l.slice(0, l.length - (h[2] || '').length));
          if (d) open(d);
          if (!cur) open('?');
          key = ERA_SECTIONS[i].key;
          if (h[2]) buf[cur][key].push(h[2]);
          return;
        }
      }
      if (cur && key) buf[cur][key].push(l);
    });
    Object.keys(buf).forEach(function (id) {
      if (id === '?' || !CX.plan.decade(id)) return;
      var b = buf[id], e = {
        intro: T.cleanParagraphs(b.intro.join('\n')),
        timeline: b.timeline.filter(Boolean).map(function (l) { return moment(l.replace(/^(?:[-*•–]|\d{1,2}[.)])\s+/, '')); }).filter(function (s) { return s.split('|')[1]; }),
        facts: items(b.facts),
        memories: items(b.memories)
      };
      if (e.intro.length || e.timeline.length || e.facts.length || e.memories.length) out[id] = e;
    });
    return out;
  }

  // Which kind of reply this looks like: 'puzzles', 'eras', 'extras' or 'unknown'.
  function kind(text) {
    var r = readPuzzles(text);
    if (r.puzzles.length) return 'puzzles';
    if (Object.keys(readEras(text)).length) return 'eras';
    var e = readExtras(text);
    if (e.welcome.length || e.blurb) return 'extras';
    return r.skipped.length ? 'puzzles' : 'unknown';
  }

  CX.reader = { lines: lines, splitWords: splitWords, readPuzzles: readPuzzles, readExtras: readExtras, readEras: readEras, decadeIn: decadeIn, kind: kind };
})(typeof window !== 'undefined' ? window : globalThis);
