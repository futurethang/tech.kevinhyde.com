// Checks the generator against many secret words and seeds.
// Run: node apps/xmas-crossword/test.mjs
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const here = new URL('.', import.meta.url);
const ctx = { window: {} };
vm.createContext(ctx);
vm.runInContext(readFileSync(new URL('words.js', here), 'utf8'), ctx);
vm.runInContext(readFileSync(new URL('generator.js', here), 'utf8'), ctx);
const bank = ctx.window.CROSSWORD_WORDS;
const { generate } = ctx.window.CrosswordGen;

let failures = 0;
const fail = (msg) => { failures++; console.log('FAIL', msg); };

// The bank itself: no duplicates, sane answers, every letter covered.
const seen = new Set();
const letters = {};
for (const [w, c] of bank) {
  if (seen.has(w)) fail(`duplicate answer ${w}`);
  seen.add(w);
  if (!/^[A-Z]{3,15}$/.test(w)) fail(`bad answer ${w}`);
  for (const clue of [].concat(c)) if (!clue || /\s$/.test(clue)) fail(`bad clue for ${w}`);
  for (const ch of new Set(w)) letters[ch] = (letters[ch] || 0) + 1;
}
for (const ch of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ') {
  if ((letters[ch] || 0) < 4) fail(`only ${letters[ch] || 0} words contain ${ch}`);
}

function checkPuzzle(p, opts, label) {
  const { grid, rows, cols, words, circles } = p;
  if (words.length !== opts.count) fail(`${label}: ${words.length} words, wanted ${opts.count}`);
  if (rows > 15 || cols > 15) fail(`${label}: grid ${rows}x${cols}`);
  // Every word sits in the grid as placed.
  const runs = new Set();
  for (const w of words) {
    const [dr, dc] = w.dir === 'across' ? [0, 1] : [1, 0];
    let s = '';
    for (let i = 0; i < w.answer.length; i++) s += grid[w.r + i * dr]?.[w.c + i * dc] ?? '.';
    if (s !== w.answer) fail(`${label}: ${w.answer} reads ${s}`);
    if (p.secret.length >= 2 && w.answer.includes(p.secret)) fail(`${label}: ${w.answer} gives away ${p.secret}`);
    runs.add(`${w.dir}:${w.r},${w.c}:${w.answer}`);
  }
  // Every run of 2+ letters in the grid is one of the words (no accidental words).
  const found = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (!grid[r][c]) continue;
      if (!grid[r][c - 1] && grid[r][c + 1]) {
        let s = ''; let k = c; while (grid[r][k]) s += grid[r][k++];
        found.push(`across:${r},${c}:${s}`);
      }
      if (!grid[r - 1]?.[c] && grid[r + 1]?.[c]) {
        let s = ''; let k = r; while (grid[k]?.[c]) s += grid[k++][c];
        found.push(`down:${r},${c}:${s}`);
      }
    }
  }
  for (const f of found) if (!runs.has(f)) fail(`${label}: stray run ${f}`);
  if (found.length !== runs.size) fail(`${label}: ${found.length} runs for ${runs.size} words`);
  // Numbering is 1..n in reading order.
  const nums = [...new Set(words.map((w) => w.num))].sort((a, b) => a - b);
  nums.forEach((n, i) => { if (n !== i + 1) fail(`${label}: numbering gap at ${n}`); });
  // Circles.
  const circled = circles.map(([r, c]) => grid[r][c]);
  if (opts.order === 'ordered') {
    const sorted = circles.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const read = sorted.map(([r, c]) => grid[r][c]).join('');
    if (read !== p.secret) fail(`${label}: circles read ${read}`);
  } else if (circled.slice().sort().join('') !== p.secret.split('').sort().join('')) {
    fail(`${label}: circles hold ${circled.join('')}`);
  }
  if (new Set(circles.map(String)).size !== circles.length) fail(`${label}: duplicate circle`);
}

const secrets = ['SNOWBALL', 'JINGLE', 'NORTHPOLE', 'QUIZ', 'JAZZ', 'XYLOPHONE', 'MISTLETOE',
  'ELF', 'FIGGYPUDDING', 'WALRUS', 'KRAMPUS', 'JUKEBOX', 'BUZZWORD', 'GO', 'CHIMNEYSWEEP', 'MERRYCHRISTMAS'];
const stats = { ms: [], shared: 0, puzzles: 0, errors: [] };
for (const secret of secrets) {
  for (const count of [8, 12, 17]) {
    for (const order of ['ordered', 'scrambled']) {
      for (let seed = 1; seed <= 3; seed++) {
        const opts = { secret, count, order, custom: '' };
        const t = performance.now();
        const res = generate(bank, opts, seed * 7919 + count);
        stats.ms.push(performance.now() - t);
        const label = `${secret}/${count}/${order}/${seed}`;
        if (res.error) { stats.errors.push(`${label}: ${res.error}`); continue; }
        stats.puzzles++;
        stats.shared += res.puzzle.sharedCircles ? 1 : 0;
        checkPuzzle(res.puzzle, opts, label);
      }
    }
  }
}

// Custom words: included, and skipped with a reason when unusable.
{
  const custom = 'BISCUIT = The dog\nGRANDMA: Bakes the best pie\nNO\nSNOWBALLFIGHT - contains the secret\nJUSTAWORD';
  const res = generate(bank, { secret: 'SNOWBALL', count: 12, order: 'ordered', custom }, 42);
  if (res.error) fail(`custom: ${res.error}`);
  else {
    const answers = res.puzzle.words.map((w) => w.answer);
    for (const w of ['BISCUIT', 'GRANDMA']) if (!answers.includes(w)) fail(`custom: ${w} not placed (${answers})`);
    if (res.skipped.length !== 3) fail(`custom: skipped ${JSON.stringify(res.skipped)}`);
  }
}

// Same seed, same puzzle.
{
  const opts = { secret: 'COCOA', count: 12, order: 'ordered', custom: '' };
  const a = JSON.stringify(generate(bank, opts, 99).puzzle);
  const b = JSON.stringify(generate(bank, opts, 99).puzzle);
  if (a !== b) fail('same seed gave different puzzles');
}

const ms = stats.ms.sort((a, b) => a - b);
console.log(`${stats.puzzles} puzzles checked, ${stats.errors.length} could not be made`);
for (const e of stats.errors) console.log('  ', e);
console.log(`circles sharing a word in ${stats.shared} puzzles`);
console.log(`time per puzzle: median ${ms[ms.length >> 1].toFixed(0)} ms, max ${ms[ms.length - 1].toFixed(0)} ms`);
console.log(failures ? `${failures} failures` : 'all checks passed');
process.exit(failures ? 1 : 0);
