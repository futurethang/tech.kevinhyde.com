/*
 * Password crossword: the page. Reads the controls, asks the generator for a
 * puzzle, draws the sheet and remembers everything in localStorage: the
 * settings, the last dozen crosswords, and any rewording of titles and clues.
 */
{
  const { generate, breaksRules, lettersOnly, MAX_SECRET } = window.CrosswordGen;
  const BANK = window.CROSSWORD_WORDS;
  const STORE = 'xmas-crossword:v1';
  const HISTORY_MAX = 12;
  const DEFAULT_TITLE = 'A Merry Little Crossword';
  const INTRO = {
    ordered: 'Solve the crossword, then read the circled letters from left to right, top to bottom. They spell the password.',
    scrambled: 'Solve the crossword, then unscramble the circled letters to find the password.',
  };

  const $ = (id) => document.getElementById(id);
  const el = {
    secret: $('secret'), secretHint: $('secret-hint'),
    count: $('count'), countOut: $('count-out'),
    custom: $('custom'), own: $('own'),
    make: $('make'), print: $('print'),
    prev: $('prev'), next: $('next'), pos: $('history-pos'),
    showBoxes: $('show-boxes'), showKey: $('show-key'),
    status: $('status'),
    title: $('title'), intro: $('intro'),
    grid: $('grid'), boxes: $('boxes'), across: $('across'), down: $('down'),
    key: $('key'), keyGrid: $('key-grid'), keyPassword: $('key-password'),
  };

  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  /* ---------- State ---------- */

  let state = {
    settings: {
      secret: 'SNOWBALL', count: 12, order: 'ordered', custom: '',
      title: DEFAULT_TITLE, intro: null, showBoxes: true, showKey: false,
    },
    history: [],
    index: -1,
  };

  try {
    const saved = JSON.parse(localStorage.getItem(STORE) || 'null');
    if (saved && saved.settings) {
      state.settings = { ...state.settings, ...saved.settings };
      if (Array.isArray(saved.history)) {
        // Crosswords saved before a rule change may break it (say, a clue
        // that gives away an escape-room answer): those are dropped.
        const kept = saved.history.map((p) => (p && p.grid && p.words && !breaksRules(p) ? p : null));
        const was = kept[Number(saved.index) || 0];
        state.history = kept.filter(Boolean);
        state.index = was ? state.history.indexOf(was) : state.history.length - 1;
      }
    }
  } catch { /* storage unavailable or corrupt: start fresh */ }

  let saveTimer = 0;
  function save() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      try { localStorage.setItem(STORE, JSON.stringify(state)); } catch { /* full or blocked */ }
    }, 200);
  }

  const current = () => state.history[state.index] || null;

  /* ---------- Controls ---------- */

  function readControls() {
    const s = state.settings;
    s.secret = el.secret.value;
    s.count = Number(el.count.value);
    s.order = document.querySelector('input[name=order]:checked').value;
    s.custom = el.custom.value;
    s.showBoxes = el.showBoxes.checked;
    s.showKey = el.showKey.checked;
  }

  function writeControls() {
    const s = state.settings;
    el.secret.value = s.secret;
    el.count.value = s.count;
    el.countOut.textContent = s.count;
    $('order-' + s.order).checked = true;
    el.custom.value = s.custom;
    if (s.custom.trim()) el.own.open = true;
    el.showBoxes.checked = s.showBoxes;
    el.showKey.checked = s.showKey;
    secretHint();
  }

  function secretHint() {
    const raw = el.secret.value;
    const letters = lettersOnly(raw);
    let hint = 'Letters only.';
    if (letters.length > MAX_SECRET) hint = `Too long: keep it to ${MAX_SECRET} letters.`;
    else if (letters && letters !== raw.toUpperCase()) hint = `Uses ${letters}: ${letters.length} letters.`;
    else if (letters) hint = `${letters.length} letters.`;
    el.secretHint.textContent = hint;
  }

  /* ---------- Making a crossword ---------- */

  function setStatus(text, isError) {
    el.status.textContent = text;
    el.status.classList.toggle('error', !!isError);
  }

  function make() {
    readControls();
    const s = state.settings;
    const letters = lettersOnly(s.secret);
    if (!letters) return setStatus('Type a secret word to make a crossword.', true);
    if (letters.length > MAX_SECRET) return setStatus(`Keep the secret word to ${MAX_SECRET} letters or fewer.`, true);
    setStatus('Making a crossword…');
    el.make.disabled = true;
    // Let the status paint before the generator takes the main thread.
    setTimeout(() => {
      const opts = { secret: letters, count: s.count, order: s.order, custom: s.custom };
      let res;
      for (let tries = 0; tries < 4; tries++) {
        res = generate(BANK, opts, (Math.random() * 2 ** 31) >>> 0);
        if (!res.error) break;
      }
      el.make.disabled = false;
      if (res.error) {
        setStatus(res.error, true);
        return;
      }
      const puzzle = res.puzzle;
      puzzle.settings = { secret: s.secret, count: s.count, order: s.order, custom: s.custom };
      puzzle.skipped = res.skipped;
      state.history = state.history.slice(0, state.index + 1);
      state.history.push(puzzle);
      if (state.history.length > HISTORY_MAX) state.history.shift();
      state.index = state.history.length - 1;
      save();
      render();
    }, 30);
  }

  let makeTimer = 0;
  function makeSoon(delay) {
    clearTimeout(makeTimer);
    makeTimer = setTimeout(make, delay);
  }

  /* ---------- Drawing ---------- */

  const S = 36;   // cell size in SVG units
  const PAD = 1.5;

  function gridSVG(p, answers) {
    const circled = new Set(p.circles.map(([r, c]) => r + ',' + c));
    const numbers = new Map(p.words.map((w) => [w.r + ',' + w.c, w.num]));
    const W = p.cols * S + PAD * 2;
    const H = p.rows * S + PAD * 2;
    let cells = '';
    let marks = '';
    const edges = new Set(); // each grid line once, so shared edges aren't drawn twice
    for (let r = 0; r < p.rows; r++) {
      for (let c = 0; c < p.cols; c++) {
        const ch = p.grid[r][c];
        if (!ch) continue;
        const x = PAD + c * S;
        const y = PAD + r * S;
        const k = r + ',' + c;
        const hot = circled.has(k);
        cells += `<rect class="cell${hot && answers ? ' hot-cell' : ''}" x="${x}" y="${y}" width="${S}" height="${S}"/>`;
        edges.add(`M${x} ${y}h${S}`).add(`M${x} ${y + S}h${S}`).add(`M${x} ${y}v${S}`).add(`M${x + S} ${y}v${S}`);
        if (hot) marks += `<circle class="ring" cx="${x + S / 2}" cy="${y + S / 2}" r="${S / 2 - 2.2}"/>`;
        if (numbers.has(k)) marks += `<text class="num" x="${x + 2.6}" y="${y + 10}">${numbers.get(k)}</text>`;
        if (answers) marks += `<text class="ans${hot ? ' hot' : ''}" x="${x + S / 2}" y="${y + S / 2 + 7.5}">${ch}</text>`;
      }
    }
    const label = `Crossword grid, ${p.cols} squares wide and ${p.rows} tall${answers ? ', with answers' : ''}`;
    return `<svg viewBox="0 0 ${W} ${H}" style="--cols:${p.cols};--rows:${p.rows}" role="img" aria-label="${label}">` +
      `${cells}<path class="lines" d="${[...edges].join('')}"/>${marks}</svg>`;
  }

  function clueItems(p, dir) {
    return p.words
      .map((w, i) => ({ w, i }))
      .filter(({ w }) => w.dir === dir)
      .map(({ w, i }) => `<li><b>${w.num}</b><span data-word="${i}" data-placeholder="Add a clue">${esc(w.clue)}</span></li>`)
      .join('');
  }

  function render() {
    const p = current();
    const s = state.settings;

    el.title.textContent = s.title;
    el.intro.textContent = s.intro ?? INTRO[p ? p.order : s.order];

    el.prev.disabled = state.index <= 0;
    el.next.disabled = state.index >= state.history.length - 1;
    el.pos.textContent = state.history.length ? `Crossword ${state.index + 1} of ${state.history.length}` : 'No crosswords yet';

    if (!p) {
      el.grid.innerHTML = el.across.innerHTML = el.down.innerHTML = el.boxes.innerHTML = '';
      return;
    }

    el.grid.innerHTML = gridSVG(p, false);
    el.across.innerHTML = clueItems(p, 'across');
    el.down.innerHTML = clueItems(p, 'down');
    for (const span of document.querySelectorAll('.clues span[data-word]')) editable(span);

    el.boxes.hidden = !s.showBoxes;
    el.boxes.innerHTML = '<span class="label">Password</span>' + '<span class="box"></span>'.repeat(p.secret.length);

    el.key.hidden = !s.showKey;
    el.keyGrid.innerHTML = gridSVG(p, true);
    el.keyPassword.textContent = 'Password: ' + p.secret;

    const across = p.words.filter((w) => w.dir === 'across').length;
    let status = `${p.words.length} words (${across} across, ${p.words.length - across} down) on a ${p.cols} × ${p.rows} grid. `;
    status += p.sharedCircles
      ? `${p.sharedCircles === 1 ? 'Two circles share a word' : 'Some circles share a word'}.`
      : 'Every circle is in a different word.';
    if (p.skipped && p.skipped.length) {
      status += ' Left out: ' + p.skipped.map((x) => `${x.line} (${x.why})`).join('; ') + '.';
    }
    const placedOwn = p.words.filter((w) => w.custom).length;
    if (p.settings && p.settings.custom && p.settings.custom.trim()) {
      status += ` ${placedOwn} of your words fit.`;
    }
    setStatus(status);
  }

  /* ---------- Editing in place ---------- */

  function editable(node) {
    node.contentEditable = 'plaintext-only';
    if (node.contentEditable !== 'plaintext-only') node.contentEditable = 'true';
    node.spellcheck = true;
  }

  function onEdit(node) {
    const text = node.textContent.replace(/\s+/g, ' ').trim();
    if (node === el.title) state.settings.title = text;
    else if (node === el.intro) state.settings.intro = text;
    else if (node.dataset.word !== undefined) {
      const p = current();
      const w = p && p.words[Number(node.dataset.word)];
      if (w) {
        w.clue = text;
        w.edited = true;
        if (breaksRules({ words: [{ answer: w.answer, clue: text }] })) {
          setStatus('Careful: that clue points at one of the escape-room answers.', true);
        }
      }
    }
    save();
  }

  editable(el.title);
  editable(el.intro);
  const sheet = $('sheet');
  sheet.addEventListener('input', (e) => {
    if (e.target.isContentEditable) onEdit(e.target);
  });
  sheet.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target.isContentEditable) {
      e.preventDefault();
      e.target.blur();
    }
  });
  sheet.addEventListener('paste', (e) => {
    if (!e.target.isContentEditable || e.target.contentEditable === 'plaintext-only') return;
    e.preventDefault();
    document.execCommand('insertText', false, (e.clipboardData.getData('text/plain') || '').replace(/\s+/g, ' '));
  });
  sheet.addEventListener('focusout', (e) => {
    if (e.target.isContentEditable) e.target.textContent = e.target.textContent.replace(/\s+/g, ' ').trim();
  });

  /* ---------- Wiring ---------- */

  el.secret.addEventListener('input', () => { secretHint(); makeSoon(700); });
  el.secret.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); clearTimeout(makeTimer); make(); }
  });
  el.count.addEventListener('input', () => { el.countOut.textContent = el.count.value; });
  el.count.addEventListener('change', () => makeSoon(0));
  for (const radio of document.querySelectorAll('input[name=order]')) {
    radio.addEventListener('change', () => {
      state.settings.intro = null; // the instructions depend on the order
      makeSoon(0);
    });
  }
  el.custom.addEventListener('change', () => makeSoon(0));
  el.make.addEventListener('click', () => { clearTimeout(makeTimer); make(); });

  for (const box of [el.showBoxes, el.showKey]) {
    box.addEventListener('change', () => { readControls(); save(); render(); });
  }

  function go(delta) {
    const i = state.index + delta;
    if (i < 0 || i >= state.history.length) return;
    state.index = i;
    const p = current();
    if (p.settings) {
      // Bring back the word, count and order this crossword was made with.
      // Your own words stay as they are: they're a list you keep adding to.
      if (p.settings.order !== state.settings.order) state.settings.intro = null;
      const { custom, ...made } = p.settings;
      Object.assign(state.settings, made);
      writeControls();
    }
    save();
    render();
  }
  el.prev.addEventListener('click', () => go(-1));
  el.next.addEventListener('click', () => go(1));

  el.print.addEventListener('click', () => {
    if (document.activeElement && document.activeElement.isContentEditable) document.activeElement.blur();
    window.print();
    // Some embedded previews silently refuse to print.
    if (window.self !== window.top && !document.querySelector('.framed-note')) {
      const note = document.createElement('p');
      note.className = 'framed-note';
      note.textContent = 'If no print dialog opened, this preview blocks printing. Open the page on its own to print.';
      el.print.closest('.actions').after(note);
    }
  });

  /* ---------- Start ---------- */

  writeControls();
  if (current()) render();
  else make();
}
