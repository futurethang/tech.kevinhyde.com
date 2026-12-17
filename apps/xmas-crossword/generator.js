/*
 * Crossword generator: no DOM, no dependencies, so it also runs under Node for
 * tests (`node apps/xmas-crossword/test.mjs`).
 *
 * It makes a freeform crossword (words cross wherever they share a letter;
 * there is no fixed symmetric grid) and then circles one cell for each letter
 * of the secret word. Many random layouts are tried and the best one is kept:
 * the right number of words, compact, well interlocked, and with the circles
 * spread across as many different words as possible.
 *
 * Every attempt draws from one seeded random stream, so the same seed and the
 * same settings always give the same puzzle.
 */
(function (root) {
  'use strict';

  const MIN_LEN = 3;
  const MAX_DIM = 15;        // the grid never grows past 15 x 15
  const ATTEMPTS = 240;      // layouts tried per puzzle
  const WINDOW = 10;         // candidate words weighed at each step
  const CIRCLE_TRIES = 30;   // circle assignments tried per layout
  const MAX_SECRET = 20;     // letters; the in-order check packs them into one 32-bit int

  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  const key = (r, c) => r + ',' + c;
  const lettersOnly = (s) => String(s || '').toUpperCase().replace(/[^A-Z]/g, '');

  function shuffle(arr, rand) {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }

  function pickWeighted(items, weights, rand) {
    let total = 0;
    for (const w of weights) total += w;
    let x = rand() * total;
    for (let i = 0; i < items.length; i++) {
      x -= weights[i];
      if (x <= 0) return items[i];
    }
    return items[items.length - 1];
  }

  /* "WORD = clue", "WORD - clue" or "WORD: clue", one per line. */
  function parseCustom(text) {
    const out = [];
    for (const raw of String(text || '').split(/\r?\n/)) {
      const line = raw.trim();
      if (!line) continue;
      const m = line.match(/^(.+?)\s*(?:=|:|\s[-–—]\s)\s*(.+)$/);
      const word = lettersOnly(m ? m[1] : line);
      const clue = m ? m[2].trim() : '';
      out.push({ word, clue, line });
    }
    return out;
  }

  /*
   * The rules (see CROSSWORD_RULES in words.js): an answer or clue that points
   * at an off-limits answer is never used, and words in a group (Twelve Days
   * references) may appear at most once per puzzle.
   */
  function isOffLimits(rules, word, clues) {
    const off = rules && rules.offLimits;
    if (!off) return false;
    return (off.answer && off.answer.test(word)) || (off.clue && clues.some((c) => off.clue.test(c)));
  }

  function groupOf(rules, word, clues, tag) {
    if (tag) return tag;
    const t = rules && rules.twelveDays;
    if (t && ((t.answer && t.answer.test(word)) || (t.clue && clues.some((c) => t.clue.test(c))))) return 'twelve-days';
    return '';
  }

  /*
   * Why a finished puzzle breaks the rules, or '' if it doesn't. A clue the
   * person reworded by hand (`edited`) is theirs, so only its answer counts.
   */
  function breaksRules(puzzle, rules) {
    rules = rules || root.CROSSWORD_RULES;
    const groups = {};
    for (const w of puzzle.words) {
      const clues = w.edited ? [] : [w.clue];
      if (isOffLimits(rules, w.answer, clues)) return `${w.answer} is off limits`;
      const g = w.group || groupOf(rules, w.answer, clues, '');
      if (g && (groups[g] = (groups[g] || 0) + 1) > 1) return `more than one ${g} word`;
    }
    return '';
  }

  /*
   * The words this puzzle may use. Custom words come first and win over a
   * built-in word with the same answer. Anything containing the secret word is
   * dropped, as is anything off limits, too short, too long or unclued.
   */
  function buildPool(bank, secret, customText, rules) {
    const seen = new Set();
    const pool = [];
    const skipped = [];
    const add = (word, clues, custom, line, tag) => {
      if (seen.has(word)) return;
      let why = '';
      if (isOffLimits(rules, word, clues)) why = 'it points at an escape-room answer';
      else if (word.length < MIN_LEN) why = 'shorter than 3 letters';
      else if (word.length > MAX_DIM) why = 'longer than 15 letters';
      else if (secret.length >= 2 && word.includes(secret)) why = 'it contains the secret word';
      else if (!clues.length) why = 'it has no clue';
      if (why) {
        if (custom) skipped.push({ line, why });
        return;
      }
      seen.add(word);
      pool.push({ word, clues, custom, group: groupOf(rules, word, clues, tag) });
    };
    for (const c of parseCustom(customText)) add(c.word, c.clue ? [c.clue] : [], true, c.line);
    for (const [word, clue, tag] of bank) {
      add(lettersOnly(word), Array.isArray(clue) ? clue : [clue], false, word, tag);
    }
    return { pool, skipped };
  }

  /*
   * The order words are offered to the layout in: custom words first, then,
   * for each letter of the secret, a random word containing it (so rare
   * letters like Q or Z make it into the grid), then everything else.
   */
  function orderPool(pool, secret, rand) {
    const custom = shuffle(pool.filter((p) => p.custom), rand);
    const rest = shuffle(pool.filter((p) => !p.custom), rand);
    const used = new Set();
    const front = [];
    for (const ch of shuffle(secret.split(''), rand)) {
      if (custom.some((p) => p.word.includes(ch))) continue;
      const pick = rest.find((p) => !used.has(p) && p.word.includes(ch));
      if (pick) {
        used.add(pick);
        front.push(pick);
      }
    }
    return custom.concat(front, rest.filter((p) => !used.has(p)));
  }

  /* ---------- Layout ---------- */

  const ACROSS = 0;
  const DOWN = 1;
  const STEP = [[0, 1], [1, 0]]; // [dr, dc] per direction

  // The board is a dense 48 x 48 array with the first word at (0, 0). Because
  // the grid never grows past 15 x 15, every cell stays between -14 and 28,
  // plus one cell of margin for neighbour checks.
  const SIZE = 48;
  const ORIGIN = 16;
  const at = (r, c) => (r + ORIGIN) * SIZE + (c + ORIGIN);

  function popcount(x) {
    x -= (x >>> 1) & 0x55555555;
    x = (x & 0x33333333) + ((x >>> 2) & 0x33333333);
    return (((x + (x >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24;
  }

  function makeBoard(secret, ordered) {
    // Bit masks for a bit-parallel longest-common-subsequence count against
    // the secret: how many of its letters the grid already holds in order.
    const masks = new Int32Array(26);
    for (let i = 0; i < secret.length; i++) masks[secret.charCodeAt(i) - 65] |= 1 << i;
    return {
      ch: new Uint8Array(SIZE * SIZE),           // char code, 0 = empty
      w: [new Int8Array(SIZE * SIZE).fill(-1),   // across word index per cell
        new Int8Array(SIZE * SIZE).fill(-1)],    // down word index per cell
      byLetter: Array.from({ length: 26 }, () => []), // letter -> [r, c] list
      words: [],                                 // { entry, r, c, dir }
      filled: 0,
      minR: 0, maxR: -1, minC: 0, maxC: -1,
      groups: new Set(),                         // groups already in the grid
      secretLen: ordered ? secret.length : 0,
      masks,
      full: secret.length >= 31 ? -1 : (1 << secret.length) - 1,
      lcs: 0,
    };
  }

  /* Letters of the secret, in order, the grid holds with this word added. */
  function lcsWith(board, word, r0, c0, dir, minR, maxR, minC, maxC) {
    const { ch, masks, full } = board;
    const len = word.length;
    let V = full;
    for (let r = minR; r <= maxR; r++) {
      for (let c = minC; c <= maxC; c++) {
        let code = ch[at(r, c)];
        if (!code) {
          const i = dir === ACROSS ? (r === r0 ? c - c0 : -1) : (c === c0 ? r - r0 : -1);
          if (i < 0 || i >= len) continue;
          code = word.charCodeAt(i);
        }
        const m = masks[code - 65];
        if (!m) continue;
        const u = V & m;
        V = ((V + u) | (V - u)) & full;
      }
    }
    return board.secretLen - popcount(V);
  }

  function check(board, word, r0, c0, dir) {
    const [dr, dc] = STEP[dir];
    const len = word.length;
    const ch = board.ch;
    const w = board.w[dir];
    if (ch[at(r0 - dr, c0 - dc)] || ch[at(r0 + len * dr, c0 + len * dc)]) return -1;
    let crossings = 0;
    for (let i = 0; i < len; i++) {
      const r = r0 + i * dr;
      const c = c0 + i * dc;
      const k = at(r, c);
      const code = ch[k];
      if (code) {
        if (code !== word.charCodeAt(i) || w[k] !== -1) return -1;
        crossings++;
      } else if (ch[at(r + dc, c + dr)] || ch[at(r - dc, c - dr)]) {
        return -1; // would touch a parallel word side-on
      }
    }
    if (crossings === 0 || crossings === len) return -1;
    return crossings;
  }

  function place(board, entry, r0, c0, dir) {
    const [dr, dc] = STEP[dir];
    const idx = board.words.length;
    const word = entry.word;
    board.words.push({ entry, r: r0, c: c0, dir });
    if (entry.group) board.groups.add(entry.group);
    for (let i = 0; i < word.length; i++) {
      const r = r0 + i * dr;
      const c = c0 + i * dc;
      const k = at(r, c);
      if (!board.ch[k]) {
        board.ch[k] = word.charCodeAt(i);
        board.byLetter[board.ch[k] - 65].push([r, c]);
        board.filled++;
      }
      board.w[dir][k] = idx;
    }
    const endR = r0 + (word.length - 1) * dr;
    const endC = c0 + (word.length - 1) * dc;
    if (board.maxR < board.minR) {
      board.minR = r0; board.minC = c0; board.maxR = endR; board.maxC = endC;
    } else {
      board.minR = Math.min(board.minR, r0);
      board.minC = Math.min(board.minC, c0);
      board.maxR = Math.max(board.maxR, endR);
      board.maxC = Math.max(board.maxC, endC);
    }
    if (board.secretLen) {
      board.lcs = lcsWith(board, '', 0, 0, ACROSS, board.minR, board.maxR, board.minC, board.maxC);
    }
  }

  /*
   * Best place for one word on the current board, or null. Geometry decides
   * (more crossings, a compact and squarish grid) until the grid holds the
   * secret in reading order; before then, a placement that brings in more of
   * the secret's letters in order wins.
   */
  function bestPlacement(board, entry, rand) {
    const word = entry.word;
    const len = word.length;
    const rows = board.maxR - board.minR + 1;
    const cols = board.maxC - board.minC + 1;
    const spots = [];
    for (let i = 0; i < len; i++) {
      for (const [r, c] of board.byLetter[word.charCodeAt(i) - 65]) {
        const k = at(r, c);
        for (const dir of [ACROSS, DOWN]) {
          if (board.w[dir][k] !== -1) continue;
          const [dr, dc] = STEP[dir];
          const r0 = r - i * dr;
          const c0 = c - i * dc;
          const minR = Math.min(board.minR, r0);
          const minC = Math.min(board.minC, c0);
          const maxR = Math.max(board.maxR, r0 + (len - 1) * dr);
          const maxC = Math.max(board.maxC, c0 + (len - 1) * dc);
          const nr = maxR - minR + 1;
          const nc = maxC - minC + 1;
          if (nr > MAX_DIM || nc > MAX_DIM) continue;
          const crossings = check(board, word, r0, c0, dir);
          if (crossings < 0) continue;
          const score =
            crossings * 14 -
            (nr * nc - rows * cols) * 0.7 -
            Math.abs(nr - nc) * 2.5 +
            rand() * 8;
          spots.push({ r0, c0, dir, score, minR, maxR, minC, maxC });
        }
      }
    }
    if (!spots.length) return null;
    spots.sort((a, b) => b.score - a.score);
    if (board.secretLen && board.lcs < board.secretLen) {
      for (let s = 0; s < Math.min(3, spots.length); s++) {
        const p = spots[s];
        const gain = lcsWith(board, word, p.r0, p.c0, p.dir, p.minR, p.maxR, p.minC, p.maxC) - board.lcs;
        p.score += gain * 30;
      }
      spots.sort((a, b) => b.score - a.score);
    }
    return spots[0];
  }

  function layout(order, target, secret, ordered, rand) {
    const board = makeBoard(secret, ordered);
    const queue = order.slice();
    // Start from the longest of the first few words: a long spine lets more
    // words hang off it. A custom word, if there is one, goes down first.
    let firstIdx = 0;
    if (!queue[0].custom) {
      for (let i = 1; i < Math.min(5, queue.length); i++) {
        if (queue[i].word.length > queue[firstIdx].word.length) firstIdx = i;
      }
    }
    const first = queue.splice(firstIdx, 1)[0];
    place(board, first, 0, 0, rand() < 0.5 ? ACROSS : DOWN);

    const retried = new Set();
    while (board.words.length < target && queue.length) {
      let best = null;
      let bestIdx = -1;
      const n = Math.min(WINDOW, queue.length);
      for (let k = 0; k < n; k++) {
        if (queue[k].group && board.groups.has(queue[k].group)) continue; // one per puzzle
        const p = bestPlacement(board, queue[k], rand);
        if (!p) continue;
        // Words are offered in a useful order, so lean towards the front.
        const s = p.score + (queue[k].custom ? 100 : 0) - k * 1.5;
        if (!best || s > best.s) { best = p; best.s = s; bestIdx = k; }
      }
      if (best) {
        place(board, queue[bestIdx], best.r0, best.c0, best.dir);
        queue.splice(bestIdx, 1);
      } else {
        // Nothing in the window fits yet. Custom words get one more go later;
        // the rest are dropped.
        const dropped = queue.splice(0, n);
        for (const e of dropped) {
          if (e.custom && !retried.has(e)) { retried.add(e); queue.push(e); }
        }
      }
    }
    return board;
  }

  /* Filled cells in reading order (row by row, left to right). */
  function readingCells(board) {
    const cells = [];
    for (let r = board.minR; r <= board.maxR; r++) {
      for (let c = board.minC; c <= board.maxC; c++) {
        const k = at(r, c);
        const code = board.ch[k];
        if (!code) continue;
        const w = [];
        if (board.w[ACROSS][k] !== -1) w.push(board.w[ACROSS][k]);
        if (board.w[DOWN][k] !== -1) w.push(board.w[DOWN][k]);
        cells.push({ r, c, ch: String.fromCharCode(code), w });
      }
    }
    return cells;
  }

  /* ---------- Circles ---------- */

  /*
   * Pick one cell per letter of the secret. In "ordered" mode the circled
   * cells, read row by row, spell the secret; in "scrambled" mode they only
   * hold its letters. Either way, prefer circles that each sit in a different
   * word, are spread across the grid and don't touch one another.
   */
  function assignCircles(board, secret, mode, rand) {
    const cells = readingCells(board);
    const n = cells.length;
    const L = secret.length;
    if (!L || L > n) return null;

    // last[j]: latest cell that can hold letter j and still leave room, in
    // reading order, for the letters after it.
    let last = null;
    if (mode === 'ordered') {
      last = new Array(L);
      let i = n - 1;
      for (let j = L - 1; j >= 0; j--) {
        while (i >= 0 && cells[i].ch !== secret[j]) i--;
        if (i < 0) return null;
        last[j] = i;
        i--;
      }
    } else {
      const need = {};
      for (const ch of secret) need[ch] = (need[ch] || 0) + 1;
      const have = {};
      for (const cell of cells) have[cell.ch] = (have[cell.ch] || 0) + 1;
      for (const ch in need) if ((have[ch] || 0) < need[ch]) return null;
    }

    let best = null;
    for (let t = 0; t < CIRCLE_TRIES; t++) {
      const pick = new Array(L);
      const taken = new Set();
      const perWord = {};
      let prev = -1;
      const letterOrder = mode === 'ordered'
        ? [...Array(L).keys()]
        : shuffle([...Array(L).keys()], rand);
      let ok = true;
      for (const j of letterOrder) {
        const lo = mode === 'ordered' ? prev + 1 : 0;
        const hi = mode === 'ordered' ? last[j] : n - 1;
        const cand = [];
        const wts = [];
        const ideal = ((j + 0.5) / L) * n;
        for (let i = lo; i <= hi; i++) {
          if (cells[i].ch !== secret[j] || taken.has(i)) continue;
          let w = 1;
          for (const wi of cells[i].w) if (perWord[wi]) w *= 0.06;
          if (mode === 'ordered') w /= 1 + Math.abs(i - ideal) / Math.max(1, n / L);
          cand.push(i);
          wts.push(w);
        }
        if (!cand.length) { ok = false; break; }
        const i = pickWeighted(cand, wts, rand);
        pick[j] = i;
        taken.add(i);
        prev = i;
        for (const wi of cells[i].w) perWord[wi] = (perWord[wi] || 0) + 1;
      }
      if (!ok) continue;

      let shared = 0;
      for (const wi in perWord) shared += perWord[wi] - 1;
      let touching = 0;
      const spots = new Set(pick.map((i) => key(cells[i].r, cells[i].c)));
      for (const i of pick) {
        const { r, c } = cells[i];
        if (spots.has(key(r, c + 1))) touching++;
        if (spots.has(key(r + 1, c))) touching++;
      }
      const penalty = shared * 10 + touching * 3;
      if (!best || penalty < best.penalty) {
        best = { penalty, shared, cells: pick.map((i) => [cells[i].r, cells[i].c]) };
        if (penalty === 0) break;
      }
    }
    return best;
  }

  /* ---------- Putting it together ---------- */

  function scoreLayout(board, circles, target) {
    const rows = board.maxR - board.minR + 1;
    const cols = board.maxC - board.minC + 1;
    let crossings = 0;
    for (let k = 0; k < board.ch.length; k++) if (board.w[0][k] !== -1 && board.w[1][k] !== -1) crossings++;
    const customPlaced = board.words.filter((w) => w.entry.custom).length;
    return (
      -(target - board.words.length) * 80 +
      customPlaced * 60 +
      crossings * 3 +
      (board.filled / (rows * cols)) * 60 -
      Math.abs(rows - cols) * 2 -
      Math.max(rows, cols) * 1.5 -
      circles.penalty * 6
    );
  }

  function finish(board, circles, opts, seed, rand) {
    const rows = board.maxR - board.minR + 1;
    const cols = board.maxC - board.minC + 1;
    const grid = Array.from({ length: rows }, () => Array(cols).fill(null));
    for (const cell of readingCells(board)) grid[cell.r - board.minR][cell.c - board.minC] = cell.ch;
    const starts = new Map();
    for (const w of board.words) starts.set(key(w.r - board.minR, w.c - board.minC), [w.r - board.minR, w.c - board.minC]);
    const numbered = [...starts.values()].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const numberAt = new Map(numbered.map(([r, c], i) => [key(r, c), i + 1]));
    const words = board.words.map((w) => {
      const r = w.r - board.minR;
      const c = w.c - board.minC;
      const clues = w.entry.clues;
      return {
        answer: w.entry.word,
        clue: clues[Math.floor(rand() * clues.length)],
        dir: w.dir === ACROSS ? 'across' : 'down',
        r, c,
        num: numberAt.get(key(r, c)),
        custom: !!w.entry.custom,
        group: w.entry.group || '',
      };
    });
    words.sort((a, b) => a.num - b.num);
    return {
      seed,
      secret: opts.secret,
      order: opts.order,
      rows, cols, grid,
      circles: circles.cells.map(([r, c]) => [r - board.minR, c - board.minC]),
      sharedCircles: circles.shared,
      words,
    };
  }

  /*
   * opts: { secret, count, order: 'ordered' | 'scrambled', custom, rules }
   * rules defaults to window.CROSSWORD_RULES from words.js.
   * Returns { puzzle, skipped } or { error, skipped }.
   */
  function generate(bank, opts, seed) {
    const secret = lettersOnly(opts.secret);
    const order = opts.order === 'scrambled' ? 'scrambled' : 'ordered';
    const target = Math.max(2, Math.min(17, Math.round(opts.count) || 12));
    const rand = mulberry32(seed);
    const rules = opts.rules || root.CROSSWORD_RULES || null;
    const { pool, skipped } = buildPool(bank, secret, opts.custom, rules);
    if (!secret) return { error: 'Type a secret word to make a crossword.', skipped };
    if (secret.length > MAX_SECRET) return { error: `Keep the secret word to ${MAX_SECRET} letters or fewer.`, skipped };
    if (pool.length < target) return { error: 'Not enough words to choose from.', skipped };

    let best = null;
    for (let a = 0; a < ATTEMPTS; a++) {
      const board = layout(orderPool(pool, secret, rand), target, secret, order === 'ordered', rand);
      const circles = assignCircles(board, secret, order, rand);
      if (!circles) continue;
      const score = scoreLayout(board, circles, target);
      if (!best || score > best.score) best = { board, circles, score };
    }
    if (!best) {
      return {
        error: order === 'ordered'
          ? `Couldn't fit ${secret} in reading order. Try again, use more words, or switch to scrambled.`
          : `Couldn't fit the letters of ${secret}. Try again or use more words.`,
        skipped,
      };
    }
    return { puzzle: finish(best.board, best.circles, { secret, order }, seed, rand), skipped };
  }

  root.CrosswordGen = { generate, breaksRules, lettersOnly, parseCustom, MAX_DIM, MAX_SECRET };
})(typeof window !== 'undefined' ? window : globalThis);
