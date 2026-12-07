'use strict';

/*
 * The ChatGPT prompts. The book is written in batches of puzzles
 * (puzzles 1–8, 9–16, …); each prompt asks for one batch, with a sub-theme
 * per puzzle, and tells ChatGPT which sub-themes the book already has.
 */

const BATCH = 8;
const WORDS_PER_PUZZLE = 16;
const CHATGPT_URL = 'https://chatgpt.com/';

const AUDIENCES = {
  boomers: {
    label: 'Baby boomers',
    note: 'Born 1946 to 1964, love the 50s, 60s and 70s',
    text: 'baby boomers aged 60 to 80 in the US, who grew up in the 1950s, 60s and 70s and love remembering them',
  },
  seniors: {
    label: 'Seniors 75+',
    note: 'Gentle, relaxing puzzles',
    text: 'seniors aged 75 and over who do puzzles to relax and keep their mind active',
  },
  adults: {
    label: 'Adults of any age',
    note: 'Relaxing everyday puzzles',
    text: 'adults of any age who enjoy relaxing word puzzles',
  },
};

const LEVELS = {
  easy: { label: 'Easy', text: 'Easy: plain, friendly definitions the reader solves without looking anything up' },
  medium: { label: 'Medium', text: 'Medium: still fair and plain, but not the first definition that comes to mind' },
  hard: {
    label: 'Hard',
    text: 'Hard: fair but indirect: less obvious definitions, light trivia and references to the era that make the reader think (still no cryptic wordplay)',
  },
};

const THEME_IDEAS = [
  'Growing up in the 1950s and 60s',
  'Classic TV, movies and music',
  'Rock and roll and Motown',
  'Cars, diners and road trips',
  'Life in the 1970s',
  'Home and kitchen in the 60s',
];

/** Prompts for a book of `count` puzzles when `filled` puzzles are written. */
function promptList(count, filled) {
  const list = [];
  for (let from = 1, no = 1; from <= count; from += BATCH, no++) {
    const to = Math.min(count, from + BATCH - 1);
    list.push({ no, from, to, done: filled >= to });
  }
  return list;
}

function nextPrompt(list) {
  const i = list.findIndex((p) => !p.done);
  return i < 0 ? Math.max(0, list.length - 1) : i;
}

function promptText(settings, range, usedTitles) {
  const aud = AUDIENCES[settings.audience] || AUDIENCES.boomers;
  const lvl = LEVELS[settings.level] || LEVELS.easy;
  const theme = (settings.theme || '').trim() || THEME_IDEAS[0];
  const n = range.to - range.from + 1;
  const used = (usedTitles || []).filter(Boolean);
  const avoid = used.length
    ? `\nThe book already has these sub-themes. Do not repeat them or come close to them:\n${used.map((t) => `- ${t}`).join('\n')}\n`
    : '';

  return `You are writing a large-print crossword puzzle book for Amazon KDP.

BOOK THEME: ${theme}
READERS: ${aud.text}
CLUE LEVEL: ${lvl.text}

Write puzzles ${range.from} to ${range.to} (${n} puzzle${n === 1 ? '' : 's'}). Give each puzzle its own sub-theme
that fits the book theme, is instantly familiar to these readers, and does not overlap with the others.
${avoid}
For each puzzle write exactly ${WORDS_PER_PUZZLE} answer words, each with a clue.

ANSWER WORDS (they must cross each other on one small grid):
- One word, letters A-Z only: no spaces, hyphens, apostrophes or numbers (write DRIVEIN, not DRIVE-IN).
- 3 to 8 letters. Most should be 4 to 6 letters; at most 2 may be longer than 7.
- Everyday words or very well-known names these readers remember. No trademarks.
- No word twice in the same puzzle.
- Favor common letters (A E I O R S T N L); avoid J Q X Z unless the word is short and on theme.

CLUES:
- At most 55 characters, one line each.
- Plain descriptive clues, no cryptic wordplay.
- Never use the answer word, or any part of it, in its clue.
- Plain characters only: no accents, no ellipsis character.

REPLY FORMAT. Put the whole reply in ONE code block, exactly like this, with nothing before or after it:

PUZZLE ${range.from}: <sub-theme title, 2 to 6 words>
WORD | Clue
WORD | Clue
(${WORDS_PER_PUZZLE} lines)

PUZZLE ${range.from + 1 <= range.to ? range.from + 1 : range.from}: <sub-theme title>
...

Write all ${n} puzzles. Do not stop early.`;
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    BATCH,
    WORDS_PER_PUZZLE,
    CHATGPT_URL,
    AUDIENCES,
    LEVELS,
    THEME_IDEAS,
    promptList,
    nextPrompt,
    promptText,
  };
}
