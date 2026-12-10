# TANTEI BOX bonuses

Bonus tools for people who buy TANTEI BOX (Royalty Prints, launch 15 Dec 2026) through our
affiliate link. Served at `/tanteibox/` (the build makes the menu page from `apps.json`).
One `TBX-...` activate key opens every tool here.

```
apps/tanteibox/
  shared/gate.js             activate-key gate shared by every tool (holds only salted hashes)
  tools/gate-hash.js         makes a key / prints its hash          (not deployed)
  case-setting-vault/        bonus 1
    index.html, css/, js/    the page
    js/rules.js              TANTEI BOX import rules, copied from the apps
    js/vault-data.js         BUILT from tools/: never edit by hand
    tools/settings/*.js      the 36 hand-written settings, 6 collections  (not deployed)
    tools/names.js           name styles by era                           (not deployed)
    tools/build-vault.js     builds js/vault-data.js and refuses any clash (not deployed)
    tests/run.js             ~3,900 checks                                (not deployed)
```

## Commands (run in apps/tanteibox)

```bash
npm run build   # rebuild js/vault-data.js after editing tools/settings or tools/names.js
npm test        # rules, every setting at every grid size 6-26, data file up to date
```

## Activate key

```bash
node tools/gate-hash.js --new          # prints a new TBX key and its hash
node tools/gate-hash.js TBX-XXXX-...   # hash of an existing key
```

Add the hash to `HASHES` in `shared/gate.js`; keep old hashes so keys already given out keep
working. Never write a key into a file here: the repo is public. The key goes in the WarriorPlus
bonus delivery next to the link.

## Case Setting Vault: what was checked against TANTEI BOX (bowespaz.com, 10 Dec 2026)

- **One Grid · Four Answers** and **Floor Plan Alibis**: `oneValidateRecords()`. File
  `{records:[{id, theme, suspects, victim_pool, weapons, locations, words, terms?, story?}]}`,
  entries `^[A-Za-z .'-]+$`, 3–16 letters once joined, no palindromes or duplicates, ≤ 600 per
  pool, ≤ 300 records. Import adds new IDs and updates matching IDs. Kids labels go in `terms`
  (`killer, victim, weapon, location, search`). Default grids: One Grid 15 × 15, Floor Plan 12 × 12.
- **Multiple Grids · Four Answers**: `fourThemeInputIssues()`. File
  `{schema_version:1, records:[{id, theme, scenes, suspects, evidence, weapon_eligible, victim_pool, terms?}]}`,
  ID `^[a-z0-9][a-z0-9_-]{0,79}$`, scenes ≥ 4 (≤ 60 chars), suspects ≥ 6, evidence ≥ 6,
  victims ≥ 1, every eligible weapon also in evidence, terms keys `suspect, evidence, victim,
  weapon, killer` only. Import via Entries → Create / edit / import themes → JSON · multiple
  themes merges by ID. Default grid 9 × 9 (6–40), so this app gets the short single-name pools.
- **Find the ONE**: list needs ≥ 3 × evidence files × entries per file, 3 to max(rows, cols)
  letters (26 for zigzag); “Vowels removed”, “Letters sorted” and “Anagram” styles drop
  look-alikes. **Single Elimination**: 3–16 letters; needs max(count, per+5, 2·per − overlap)
  with per ≥ 30, or one per puzzle in One-word count (6+ letters, or 5 distinct).

Live trials in the apps (10 Dec 2026): One Grid “Test current setting” passed 3/3 for Christmas
Market, Viking Longhouse and Pet Show; Multiple Grids “Check input” passed the downloaded file
with no warnings and “Test generation” passed 3/3 for Christmas Market and Nutcracker Ballet
with every entry fitting 9 × 9. Floor Plan Alibis timed out even on its own built-in Airport at
default settings, so it was not trial-tested; its import format and check are the same as One Grid.

## Adding a setting

Add it to a file in `case-setting-vault/tools/settings/`, run `npm run build`. The build names
any clash (“Ticket” hides inside “Ticket Booth”) and refuses to write until it is fixed. Every
setting needs 6+ weapons of ≤ 9 letters (Multiple Grids) and a story that never names the culprit.
