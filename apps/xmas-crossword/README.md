# Password Crossword

A crossword maker with a light Christmas and winter theme. Type a secret word
and it builds a small printable crossword (17 words at most) whose circled
squares spell that word. Every click makes a different puzzle.

## Usage

1. Type the **secret word**. Letters only; spaces and punctuation are dropped,
   so `North Pole` becomes `NORTHPOLE`. Up to 20 letters.
2. Pick the **number of words** (6 to 17).
3. Choose how the circles **spell it**:
   - *In reading order*: read the circled letters left to right, top to
     bottom.
   - *Scrambled*: the circles hold the right letters; solvers unscramble them.
4. Press **New crossword** until you like one. **‹ ›** steps back and forward
   through the last 12.
5. Click the title, the instructions or any clue to reword it.
6. **Print**, or save as PDF from the print dialog. The puzzle always comes
   out as **one US Letter page** with the grid and every clue together. Tick
   *Answer key on a second page* for a solution sheet.

### Printing on one page

What prints is not the sheet on screen but a copy laid out for US Letter
(7.5 × 10 in inside half-inch margins), kept off screen so it can be
measured. After every change the app sizes the grid squares to the room the
title, instructions, password boxes and clues leave, up to 0.42 in. If the
squares would drop below 0.3 in, the clue text steps down from 10.5pt (to 8pt
at the smallest) first. The status line ends with "Prints on one Letter page",
or says what to shorten if the text could never fit.

Changing the word, the count or the order makes a new crossword straight
away. Everything (settings, recent crosswords, rewording) is kept in the
browser's local storage.

### Your own words

Open *Add your own words* and add one per line, `WORD = clue` (or
`WORD: clue`, or `WORD - clue`). They are placed first when they fit, and the
status line says which were left out and why.

## Rules: what a puzzle never contains

Four of the Twelve Days of Christmas gifts are rebus answers in the escape
room: **French hens, calling birds, turtle doves and maids a-milking**. No
answer and no clue may point at them, including blanked-out clues such as
"Three French ___". Other Twelve Days references (partridge, golden rings,
geese, swans, ladies, lords, pipers, the number twelve) are allowed, but at
most one per puzzle.

- The rules live in `CROSSWORD_RULES` at the top of `words.js`. They apply to
  the word bank and to *Add your own words*: a word of yours that breaks them
  is left out, and the status line says so.
- Bank entries that refer to the song carry a `"twelve-days"` tag. Among your
  own words, the generator spots one from its answer or clue (best effort).
- Crosswords saved in the browser before a rule change are dropped on load if
  they break it. A clue you reworded by hand is yours and doesn't count, but
  the page warns you as you type if it points at one of the four gifts.
- `test.mjs` checks the bank and hundreds of generated puzzles against a
  plain list of the gifts' words, separate from the patterns in `words.js`.

## How it works

- `words.js`: about 280 wintry and Christmassy answers with clues. Some have
  more than one clue and a puzzle picks one at random. Each letter of the
  alphabet appears in at least four answers, so any secret word can be built.
- `generator.js`: tries 240 random layouts per puzzle and keeps the best one.
  Words cross wherever they share a letter, with no two words touching side by
  side. While the grid doesn't yet hold the secret in reading order, each step
  favours the word that brings in more of its letters in order, measured with a
  bit-parallel longest-common-subsequence count. Then one cell per letter is
  circled, preferring a different word for each circle, spread over the grid.
  Any answer that contains the secret word is never used.
- `app.js`: controls, drawing (SVG grid), editing in place, history, and the
  one-page print copy.
- If a word can't be fitted in reading order (very long, or few words), the
  page retries with new seeds and then suggests more words or scrambled order.

## Development

Static app, no build step. Serve the folder (`python3 -m http.server`) and open
it. To check the generator against a spread of secret words, settings and
seeds:

```bash
node apps/xmas-crossword/test.mjs
```

It checks that every word reads correctly in the grid, there are no stray
words where letters touch, the numbering is right, the circles spell the
secret, and the rules above hold.
