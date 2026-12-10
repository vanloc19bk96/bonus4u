/*
 * The TANTEI BOX import rules, copied from the apps themselves (bowespaz.com, Dec 2026), so a file
 * that passes here imports there without an error:
 *
 *   One Grid · Four Answers and Floor Plan Alibis   oneValidateRecords()
 *   Multiple Grids · Four Answers                    fourThemeInputIssues() + the save button
 *   Find the ONE (Connected Elimination)             parseNames(), prepareNameBank(), namesNeeded()
 *   Single Elimination                               parseNames(), singleRequiredSourceCount()
 *
 * On top of the errors those apps raise, this file warns about what makes a case fail later or read
 * badly: an entry hidden inside another (ROSE inside ROSEMARY), an entry that is another one spelled
 * backwards, and pools too small for the number of cases.
 *
 * Plain JavaScript, no dependencies: the page and the Node build script both load it.
 */
(function (root) {
  'use strict';

  var ENTRY = /^[A-Za-z .'-]+$/;   // what the apps accept before letters are joined

  function norm(v) { return String(v).toUpperCase().replace(/[^A-Z]/g, ''); }
  function reverse(s) { return s.split('').reverse().join(''); }
  function isPalindrome(n) { return n === reverse(n); }

  // How two letter strings get in each other's way in a word search grid:
  // 'same', 'inside' (one hides inside the other) or 'reversed' (one, spelled backwards, hides in the other).
  function clash(a, b) {
    if (a === b) return 'same';
    if (a.indexOf(b) !== -1 || b.indexOf(a) !== -1) return 'inside';
    var ra = reverse(a);
    if (b.indexOf(ra) !== -1 || ra.indexOf(b) !== -1) return 'reversed';
    return '';
  }

  // ---------------------------------------------------------------------------------------------
  // One Grid · Four Answers / Floor Plan Alibis: { records: [ {id, theme, suspects, victim_pool,
  // weapons, locations, words, terms?, story?} ] }. Matching IDs replace a setting, new IDs are added.
  // ---------------------------------------------------------------------------------------------
  var ONE_POOLS = [
    ['suspects', 'Suspects'],
    ['victim_pool', 'Victims'],
    ['weapons', 'Weapons / methods'],
    ['locations', 'Locations'],
    ['words', 'Search words']
  ];
  var ONE_TERMS = { killer: 'Killer candidates', victim: 'Victim candidates', weapon: 'Method candidates', location: 'Location candidates', search: 'Combined search list' };

  // Errors exactly as the app raises them (it rejects the whole file on the first one).
  function oneRecordErrors(t) {
    var errors = [];
    var theme = typeof t.theme === 'string' && t.theme.trim() ? t.theme : 'Setting';
    if (typeof t.id !== 'string' || !t.id.trim() || typeof t.theme !== 'string' || !t.theme.trim()) errors.push('Each setting needs an ID and a name.');
    if (t.terms != null) {
      if (typeof t.terms !== 'object' || Array.isArray(t.terms)) errors.push(theme + ': printed labels must be a JSON object.');
      else Object.keys(t.terms).forEach(function (role) {
        if (!Object.prototype.hasOwnProperty.call(ONE_TERMS, role)) return;   // the app ignores unknown roles
        var label = t.terms[role];
        if (typeof label !== 'string' || label.trim().length > 40 || /[\x00-\x1f\x7f]/.test(label)) errors.push(theme + ': ' + ONE_TERMS[role] + ' label must be one line of up to 40 characters.');
      });
    }
    if (t.story !== undefined && (typeof t.story !== 'string' || t.story.length > 15000)) errors.push(theme + ': the story must be text of up to 15,000 characters.');
    ONE_POOLS.forEach(function (p) {
      var key = p[0], label = p[1], list = t[key];
      if (!Array.isArray(list) || list.length > 600) { errors.push(theme + ': ' + label + ' must be a list of up to 600 entries.'); return; }
      var seen = {};
      list.forEach(function (v) {
        if (typeof v !== 'string' || !ENTRY.test(v)) { errors.push(theme + ' / ' + label + ': “' + v + '” may use only A–Z letters, spaces, periods, apostrophes and hyphens.'); return; }
        var n = norm(v);
        if (n.length < 3 || n.length > 16) errors.push(theme + ' / ' + label + ': “' + v + '” must have 3–16 letters (it has ' + n.length + ').');
        else if (isPalindrome(n)) errors.push(theme + ' / ' + label + ': “' + v + '” reads the same backwards.');
        else if (seen[n]) errors.push(theme + ' / ' + label + ': “' + v + '” is listed twice (“' + seen[n] + '”).');
        seen[n] = v;
      });
    });
    return errors;
  }

  // Entries that cannot share one grid. Search words repeat the weapons and locations on purpose
  // (the built-in settings do the same), so an entry that is the same item in both is fine.
  function poolClashes(pools, limit) {
    var items = [];
    pools.forEach(function (p) {
      (p.list || []).forEach(function (v) { if (typeof v === 'string') items.push({ pool: p.label, shared: !!p.shared, text: v, n: norm(v) }); });
    });
    var found = [], total = 0;
    for (var i = 0; i < items.length; i++) {
      for (var j = i + 1; j < items.length; j++) {
        var x = items[i], y = items[j];
        if (x.pool === y.pool && x.n === y.n) continue;              // a duplicate: reported as an error
        var kind = clash(x.n, y.n);
        if (!kind) continue;
        if (kind === 'same' && (x.shared || y.shared)) continue;     // a weapon repeated in the search words
        total++;
        if (found.length < (limit || 200)) found.push({ a: x, b: y, kind: kind });
      }
    }
    return { list: found, total: total };
  }

  function clashText(c) {
    var a = '“' + c.a.text + '” (' + c.a.pool + ')', b = '“' + c.b.text + '” (' + c.b.pool + ')';
    if (c.kind === 'same') return a + ' and ' + b + ' are the same letters.';
    if (c.kind === 'inside') return c.a.n.length < c.b.n.length ? a + ' hides inside ' + b + '.' : b + ' hides inside ' + a + '.';
    return a + ' and ' + b + ' spell each other backwards.';
  }

  function oneRecordCheck(t, cases) {
    var errors = oneRecordErrors(t), warnings = [];
    if (errors.length) return { errors: errors, warnings: warnings, maxCases: 0 };
    var c = poolClashes([
      { label: 'Suspects', list: t.suspects }, { label: 'Victims', list: t.victim_pool },
      { label: 'Weapons', list: t.weapons }, { label: 'Locations', list: t.locations },
      { label: 'Search words', list: t.words, shared: true }
    ]);
    c.list.slice(0, 8).forEach(function (x) { warnings.push(clashText(x)); });
    if (c.total > 8) warnings.push((c.total - 8) + ' more clashes like these. Each one can make a missing answer look found.');
    if (t.weapons.length < 4) warnings.push('Add weapons: a case shows four, so at least 4 are needed (8 or more is better).');
    if (t.locations.length < 4) warnings.push('Add locations: a case shows four, so at least 4 are needed (8 or more is better).');
    var maxCases = Math.min(t.suspects.length, t.victim_pool.length);
    if (cases && maxCases < cases) warnings.push('A ' + cases + '-case book needs ' + cases + ' different killers and ' + cases + ' different victims. This setting has ' + t.suspects.length + ' suspects and ' + t.victim_pool.length + ' victims.');
    return { errors: errors, warnings: warnings, maxCases: maxCases, clashes: c.total };
  }

  // Whole-file checks the app makes before saving anything.
  function oneFileErrors(records) {
    var errors = [];
    if (!records.length || records.length > 300) errors.push('A file holds 1–300 settings.');
    var ids = {};
    records.forEach(function (r) {
      if (ids[r.id]) errors.push('Two settings share the ID “' + r.id + '”. Every setting needs its own ID.');
      ids[r.id] = true;
    });
    return errors;
  }

  // ---------------------------------------------------------------------------------------------
  // Multiple Grids · Four Answers: { schema_version: 1, records: [ {id, theme, scenes, suspects,
  // evidence, weapon_eligible, victim_pool, terms?} ] }. Saving REPLACES every setting in the app.
  // ---------------------------------------------------------------------------------------------
  var FOUR_FIELDS = [
    ['scenes', 'Scene titles', 4],
    ['suspects', 'Suspects', 6],
    ['evidence', 'Evidence items', 6],
    ['victim_pool', 'Victim identities', 1]
  ];
  var FOUR_TERMS = { suspect: 'Suspects', evidence: 'Evidence', victim: 'Victim', weapon: 'Weapon', killer: 'Killer' };

  function fourRecordCheck(r, cases) {
    var errors = [], warnings = [];
    var name = typeof r.theme === 'string' && r.theme.trim() ? r.theme : 'Setting', prefix = name + ': ';
    if (!r.theme || typeof r.theme !== 'string' || r.theme.length > 120) errors.push(prefix + 'give the setting a name of 1–120 characters.');
    if (typeof r.id !== 'string' || !/^[a-z0-9][a-z0-9_-]{0,79}$/.test(r.id)) errors.push(prefix + 'the ID must use lowercase letters, digits, hyphens or underscores (80 at most).');
    if (r.terms !== undefined) {
      if (!r.terms || typeof r.terms !== 'object' || Array.isArray(r.terms)) errors.push(prefix + 'printed labels must be a JSON object.');
      else Object.keys(r.terms).forEach(function (role) {
        if (!Object.prototype.hasOwnProperty.call(FOUR_TERMS, role)) { errors.push(prefix + 'printed labels have no role “' + role + '”.'); return; }
        var label = r.terms[role];
        if (typeof label !== 'string' || label.trim().length > 40 || /[\x00-\x1f\x7f]/.test(label)) errors.push(prefix + FOUR_TERMS[role] + ' label must be one line of up to 40 characters.');
      });
    }
    FOUR_FIELDS.forEach(function (f) {
      var field = f[0], label = f[1], min = f[2], entries = r[field];
      if (!Array.isArray(entries) || entries.length < min) { errors.push(prefix + label + ' needs at least ' + min + ' entries.'); return; }
      if (entries.length > 600) { errors.push(prefix + label + ' is limited to 600 entries.'); return; }
      var seen = {};
      entries.forEach(function (item) {
        if (typeof item !== 'string' || !item.trim()) { errors.push(prefix + label + ' has a blank entry.'); return; }
        if (field === 'scenes') {
          if (item.length > 60) errors.push(prefix + 'scene title is longer than 60 characters: ' + item);
          var key = item.trim().toLowerCase();
          if (seen[key]) errors.push(prefix + 'scene title listed twice: ' + item);
          seen[key] = item;
          return;
        }
        var word = norm(item);
        if (!ENTRY.test(item) || word.length < 3 || word.length > 16 || isPalindrome(word)) errors.push(prefix + label + ' entry “' + item + '” must have 3–16 A–Z letters and must not read the same backwards.');
        if (seen[word]) errors.push(prefix + '“' + item + '” repeats “' + seen[word] + '” once spaces and punctuation are removed.');
        seen[word] = item;
      });
      if (entries.length < (field === 'scenes' ? 6 : field === 'victim_pool' ? 3 : 8)) warnings.push(prefix + label + ' meets the minimum but offers little variety.');
    });
    var evidence = {};
    (Array.isArray(r.evidence) ? r.evidence : []).forEach(function (v) { if (typeof v === 'string') evidence[norm(v)] = true; });
    if (!Array.isArray(r.weapon_eligible) || !r.weapon_eligible.length) errors.push(prefix + 'choose at least one eligible weapon.');
    else r.weapon_eligible.forEach(function (v) {
      if (typeof v !== 'string' || !evidence[norm(v)]) errors.push(prefix + 'eligible weapon “' + String(v) + '” must also be in Evidence items.');
    });
    if (errors.length) return { errors: errors, warnings: warnings, maxCases: 0 };
    var c = poolClashes([
      { label: 'Suspects', list: r.suspects }, { label: 'Evidence', list: r.evidence }, { label: 'Victims', list: r.victim_pool }
    ]);
    c.list.slice(0, 8).forEach(function (x) { warnings.push(clashText(x)); });
    if (c.total > 8) warnings.push((c.total - 8) + ' more clashes like these.');
    var maxCases = Math.min(r.suspects.length, r.victim_pool.length);
    if (cases && maxCases < cases) warnings.push('A ' + cases + '-case book needs ' + cases + ' different killers and victims. This setting has ' + r.suspects.length + ' suspects and ' + r.victim_pool.length + ' victims.');
    return { errors: errors, warnings: warnings, maxCases: maxCases, clashes: c.total };
  }

  function fourFileErrors(records) {
    var errors = [];
    if (!records.length || records.length > 300) errors.push('A file holds 1–300 settings.');
    var ids = {};
    records.forEach(function (r) {
      if (ids[r.id]) errors.push('Two settings share the ID “' + r.id + '”.');
      ids[r.id] = true;
    });
    return errors;
  }

  // The JSON the Multiple Grids app shows in its theme box, or any file it accepts: an array or {records}.
  function readFourExport(text) {
    var value = JSON.parse(text);
    var records = Array.isArray(value) ? value : value && value.records;
    if (!Array.isArray(records)) throw new Error('This is not a Multiple Grids theme list. Copy the whole text from the app’s theme box.');
    return records;
  }

  // ---------------------------------------------------------------------------------------------
  // Name / word lists for Find the ONE and Single Elimination (.txt, one entry per line).
  // ---------------------------------------------------------------------------------------------
  var SORTED_STYLES = { 'Vowels removed': 1, 'Letters sorted': 1, 'Anagram': 1 };

  function styleKey(n, style) {
    if (style === 'Vowels removed') return n.replace(/[AEIOU]/g, '');
    return n.split('').sort().join('');
  }

  // opts.app: 'find-the-one' | 'single'
  //   find-the-one: count (10–300), perPuzzle (5–80), rows (15–26), cols (13–26), zigzag, style
  //   single: count (1–400), perPuzzle (5–100), overlap (%), oneWord
  function listNeeds(opts) {
    if (opts.app === 'single') {
      var count = Math.max(1, Number(opts.count) || 1), per = Math.max(30, Number(opts.perPuzzle) || 30);
      if (opts.oneWord) return count;
      return Math.max(count, per + 5, count > 1 ? 2 * per - Math.floor(per * (Number(opts.overlap) || 0) / 100) : 0);
    }
    return Math.max(1, 3 * (Number(opts.count) || 0) * (Number(opts.perPuzzle) || 0));
  }

  function listMaxLength(opts) {
    if (opts.app === 'single') return 16;
    return opts.zigzag ? 26 : Math.max(Number(opts.rows) || 17, Number(opts.cols) || 15);
  }

  // Letters the grid can show instead: Zoë → ZOE, Jürgen → JURGEN, Søren → SOREN, Jean-Luc → JEANLUC.
  var SPECIAL = { 'ß': 'ss', 'æ': 'ae', 'Æ': 'AE', 'œ': 'oe', 'Œ': 'OE', 'ø': 'o', 'Ø': 'O', 'ł': 'l', 'Ł': 'L', 'đ': 'd', 'Đ': 'D', 'þ': 'th', 'Þ': 'TH', 'ð': 'd', 'Ð': 'D', 'ı': 'i' };
  function plainLetters(s) {
    var out = String(s).replace(/[ßæÆœŒøØłŁđĐþÞðÐı]/g, function (c) { return SPECIAL[c]; });
    if (out.normalize) out = out.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    return out.replace(/[\s'’.\-]/g, '');
  }

  function checkList(text, opts) {
    var max = listMaxLength(opts);
    var lines = String(text || '').replace(/^﻿/, '');
    lines = lines.replace(/^"?(?:names|words)"?\s*\r?\n/i, '');   // a CSV header the apps skip
    lines = lines.split(/\r?\n/).map(function (s) { return s.trim(); }).filter(Boolean);
    var kept = [], removed = [], seen = {}, keys = {};
    var counts = { total: lines.length, letters: 0, length: 0, palindrome: 0, duplicate: 0, style: 0, oneWord: 0, fixed: 0 };
    lines.forEach(function (raw) {
      var entry = raw.replace(/^"([^"]+)"$/, '$1');
      if (opts.fix && !/^[A-Za-z]+$/.test(entry)) {
        var plain = plainLetters(entry);
        if (plain !== entry && /^[A-Za-z]+$/.test(plain)) { entry = plain; counts.fixed++; }
      }
      if (!/^[A-Za-z]+$/.test(entry)) { counts.letters++; removed.push({ text: raw, why: 'Only A–Z letters (no spaces, hyphens, accents or numbers)' }); return; }
      if (entry.length < 3 || entry.length > max) { counts.length++; removed.push({ text: raw, why: 'Needs 3–' + max + ' letters' }); return; }
      var n = entry.toUpperCase();
      if (isPalindrome(n)) { counts.palindrome++; removed.push({ text: raw, why: 'Reads the same backwards' }); return; }
      if (seen[n]) { counts.duplicate++; removed.push({ text: raw, why: 'Listed twice' }); return; }
      seen[n] = true;
      if (opts.app !== 'single' && SORTED_STYLES[opts.style]) {
        var k = styleKey(n, opts.style);
        if (keys[k]) { counts.style++; removed.push({ text: raw, why: 'Looks the same as ' + keys[k] + ' in the “' + opts.style + '” list style' }); return; }
        keys[k] = n;
      }
      if (opts.app === 'single' && opts.oneWord && !(n.length >= 6 || (n.length === 5 && new Set(n.split('')).size === 5))) {
        counts.oneWord++; removed.push({ text: raw, why: 'One-word count needs 6+ letters, or 5 different letters' }); return;
      }
      kept.push(n);
    });
    var needed = listNeeds(opts);
    return { kept: kept, removed: removed, counts: counts, needed: needed, maxLength: max, ok: kept.length >= needed };
  }

  // ---------------------------------------------------------------------------------------------
  // A vault setting as each app wants it. A setting holds: id, theme, suspects, victims, weapons,
  // locations, evidence (search words beyond the weapons and locations), scenes, story, and for
  // kids settings the printed labels (terms1 for One Grid / Floor Plan, terms4 for Multiple Grids).
  // ---------------------------------------------------------------------------------------------
  function uniqueByLetters(list) {
    var seen = {}, out = [];
    list.forEach(function (v) { var n = norm(v); if (!seen[n]) { seen[n] = true; out.push(v); } });
    return out;
  }

  // maxLength: the longest entry the book's grid can hold (the grid's longer side). Entries
  // longer than that can never be placed, so they are left out of the file.
  function fitter(maxLength) {
    var max = Number(maxLength) || 16;
    return function (v) { return norm(v).length <= max; };
  }

  function toOneGrid(s, maxLength) {
    var fit = fitter(maxLength);
    var weapons = s.weapons.filter(fit), locations = s.locations.filter(fit);
    var r = {
      id: s.id, theme: s.theme,
      suspects: s.suspects.filter(fit), victim_pool: s.victims.filter(fit),
      weapons: weapons, locations: locations,
      words: uniqueByLetters(weapons.concat(locations, s.evidence.filter(fit)))
    };
    if (s.terms1) r.terms = Object.assign({}, s.terms1);
    if (s.story) r.story = s.story;
    return r;
  }

  // Multiple Grids uses small grids (9 x 9 by default), so it gets the setting's short pools:
  // single-name suspects and victims. Evidence is every weapon plus five everyday objects, so the
  // missing weapon is not obvious.
  function toFourGrid(s, maxLength) {
    var fit = fitter(maxLength);
    var weapons = s.weapons.filter(fit);
    var r = {
      id: s.id, theme: s.theme,
      scenes: s.scenes.slice(),
      suspects: (s.suspects4 || s.suspects).filter(fit),
      evidence: uniqueByLetters(weapons.concat(s.evidence.filter(fit).slice(0, 5))),
      weapon_eligible: weapons,
      victim_pool: (s.victims4 || s.victims).filter(fit)
    };
    if (s.terms4) r.terms = Object.assign({}, s.terms4);
    return r;
  }

  root.TBXRules = {
    toOneGrid: toOneGrid, toFourGrid: toFourGrid,
    norm: norm, isPalindrome: isPalindrome, clash: clash, poolClashes: poolClashes, clashText: clashText,
    ONE_POOLS: ONE_POOLS, ONE_TERMS: ONE_TERMS, FOUR_TERMS: FOUR_TERMS,
    oneRecordErrors: oneRecordErrors, oneRecordCheck: oneRecordCheck, oneFileErrors: oneFileErrors,
    fourRecordCheck: fourRecordCheck, fourFileErrors: fourFileErrors, readFourExport: readFourExport,
    listNeeds: listNeeds, listMaxLength: listMaxLength, checkList: checkList, plainLetters: plainLetters
  };
})(typeof window !== 'undefined' ? window : globalThis);
