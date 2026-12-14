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
6. **Print**. Tick *Answer key on a second page* for a solution sheet.

Changing the word, the count or the order makes a new crossword straight
away. Everything (settings, recent crosswords, rewording) is kept in the
browser's local storage.

### Your own words

Open *Add your own words* and add one per line, `WORD = clue` (or
`WORD: clue`, or `WORD - clue`). They are placed first when they fit, and the
status line says which were left out and why.

## How it works

- `words.js`: about 285 wintry and Christmassy answers with clues. Some have
  more than one clue and a puzzle picks one at random. Each letter of the
  alphabet appears in at least four answers, so any secret word can be built.
- `generator.js`: tries 240 random layouts per puzzle and keeps the best one.
  Words cross wherever they share a letter, with no two words touching side by
  side. While the grid doesn't yet hold the secret in reading order, each step
  favours the word that brings in more of its letters in order, measured with a
  bit-parallel longest-common-subsequence count. Then one cell per letter is
  circled, preferring a different word for each circle, spread over the grid.
  Any answer that contains the secret word is never used.
- `app.js`: controls, drawing (SVG grid), editing in place, history, print.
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
words where letters touch, the numbering is right, and the circles spell the
secret.
