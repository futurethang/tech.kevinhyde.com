// The game plan behind the editor's "Four paths to the lock" diagram: what
// each team does from its puzzle piece to the shared 4-digit lock.
//
// Used by the editor in the browser and by the API (which validates saves
// against it). It holds no slugs, clues or keys, so it is safe to bundle.

export const LETTERS = ['A', 'B', 'C', 'D'];

// Each team's QR code opens a page with its own reveal effect, fixed for the
// game: whatever is written for a team in the editor shows under that effect.
export const REVEAL = {
  A: { fx: 'steam', name: 'Misty window' },
  B: { fx: 'frost', name: 'Frosty window pane' },
  C: { fx: 'scratch', name: 'Lottery scratch-off' },
  D: { fx: 'candle', name: 'Lemon-juice paper and flame' },
};

export const TWELVE_DAYS = [
  'a partridge in a pear tree',
  'two turtle doves',
  'three French hens',
  'four calling birds',
  'five gold rings',
  'six geese a-laying',
  'seven swans a-swimming',
  'eight maids a-milking',
  'nine ladies dancing',
  'ten lords a-leaping',
  'eleven pipers piping',
  'twelve drummers drumming',
];

// One row of the diagram per step. `fields` are what can be written in for
// each team at that step; every step also has a free-text note
// (`note_<id>`). Field limits are characters.
export const STEPS = [
  { id: 'piece', label: 'Start: your puzzle piece', sub: 'Handed out at kickoff',
    fields: [{ id: 'pic1', label: 'Picture 1, on the front of the piece', max: 300,
      hint: 'The less telling half of the rebus.' }] },
  { id: 'app', label: 'Scan the QR', sub: 'Opens the team’s rub-off page', clue: true, fields: [] },
  { id: 'spot', label: 'Rub off the screen', sub: 'The hidden text names a spot', site: true,
    fields: [{ id: 'crosswordSpot', label: 'Where the crossword is hidden', max: 300,
      hint: 'The rub-off clue should lead here.' }] },
  { id: 'crossword', label: 'Solve the crossword', sub: 'The answer is a password',
    fields: [{ id: 'password', label: 'Password', max: 60 }] },
  { id: 'check', label: 'Trade the password', sub: 'Lanes meet here', shared: true,
    fields: [{ id: 'check', label: 'What the facilitators do', max: 600 }] },
  { id: 'uv', label: 'Black light on your piece', sub: 'Back to the piece from the start', uv: true,
    fields: [{ id: 'uvClue', label: 'Written in UV marker on the piece', max: 300,
      hint: 'Names where picture 2 is hidden.' }] },
  { id: 'pic2', label: 'Go to that location', sub: 'Second half of the rebus', site: true,
    fields: [
      { id: 'pic2Spot', label: 'Where picture 2 is hidden', max: 300 },
      { id: 'pic2', label: 'Picture 2', max: 300, hint: 'The more telling half.' },
    ] },
  { id: 'rebus', label: 'Solve the rebus', sub: 'Picture 1 + picture 2', rebus: true,
    fields: [
      { id: 'w1', label: 'Word from picture 1', max: 40 },
      { id: 'w2', label: 'Word from picture 2', max: 40 },
      { id: 'phrase', label: 'The phrase they make', max: 80 },
    ] },
  { id: 'digit', label: 'Count it in the song', sub: 'The Twelve Days of Christmas', digit: true,
    fields: [{ id: 'day', label: 'Day of Christmas', day: true }] },
  { id: 'lock', label: 'Open the lock', sub: 'All four digits, in team order', shared: true,
    fields: [{ id: 'lock', label: 'The lock', max: 600, hint: 'Where it is, what it opens.' }] },
];

const TEAM_STEPS = STEPS.filter((s) => !s.shared);
const SHARED_STEPS = STEPS.filter((s) => s.shared);

const fieldsOf = (steps) => {
  const out = {};
  for (const s of steps) {
    for (const f of s.fields) out[f.id] = f;
    out[`note_${s.id}`] = { id: `note_${s.id}`, max: 2000 };
  }
  return out;
};
export const TEAM_FIELDS = fieldsOf(TEAM_STEPS);
export const SHARED_FIELDS = fieldsOf(SHARED_STEPS);

// The plan as first drawn: one Twelve Days rebus per team, giving 3-4-2-8.
// Each lane reads straight across: picture 1 on the piece is one half of the
// gift, picture 2 at the end of the lane is the other half.
const START = {
  A: { pic1: 'French flag', pic2: 'Hens', w1: 'FRENCH', w2: 'HENS', phrase: 'French hens', day: 3 },
  B: { pic1: 'Birds', pic2: 'Someone calling', w1: 'BIRDS', w2: 'CALLING', phrase: 'Calling birds', day: 4 },
  C: { pic1: 'Turtle', pic2: 'Doves', w1: 'TURTLE', w2: 'DOVES', phrase: 'Turtle doves', day: 2 },
  D: { pic1: 'Man milking a cow', pic2: 'Maids', w1: 'MILKING', w2: 'MAIDS', phrase: 'Maids a-milking', day: 8 },
};

export function defaultGame() {
  const blank = (fields) => Object.fromEntries(Object.keys(fields).map((k) => [k, fields[k].day ? null : '']));
  const teams = {};
  for (const L of LETTERS) teams[L] = { ...blank(TEAM_FIELDS), ...START[L] };
  return {
    teams,
    shared: { ...blank(SHARED_FIELDS), check: 'Facilitators check the password and lend the black light. One light, shared by all teams. Wrong password, no light.' },
    updatedAt: null,
  };
}

/** Stored game (or nothing) laid over the defaults, dropping unknown keys. */
export function mergeGame(stored) {
  const game = defaultGame();
  if (!stored || typeof stored !== 'object') return game;
  for (const L of LETTERS) {
    for (const k of Object.keys(TEAM_FIELDS)) {
      if (stored.teams?.[L] && k in stored.teams[L]) game.teams[L][k] = stored.teams[L][k];
    }
  }
  for (const k of Object.keys(SHARED_FIELDS)) {
    if (stored.shared && k in stored.shared) game.shared[k] = stored.shared[k];
  }
  game.updatedAt = stored.updatedAt || null;
  return game;
}

/**
 * Applies `{ "A.password": "SNOW", "shared.check": "…" }` to a game.
 * Returns an error message, or null when every change was applied.
 */
export function applyChanges(game, set) {
  if (!set || typeof set !== 'object' || Array.isArray(set)) return 'Nothing to save.';
  const entries = Object.entries(set);
  if (!entries.length || entries.length > 100) return 'Nothing to save.';
  for (const [path, value] of entries) {
    const [scope, key] = path.split('.');
    const fields = scope === 'shared' ? SHARED_FIELDS : LETTERS.includes(scope) ? TEAM_FIELDS : null;
    const field = fields && Object.hasOwn(fields, key) ? fields[key] : null;
    if (!field) return `Unknown field ${path}.`;
    let clean;
    if (field.day) {
      if (value === null || value === '') clean = null;
      else if (Number.isInteger(value) && value >= 1 && value <= 12) clean = value;
      else return 'Day must be 1 to 12.';
    } else {
      if (typeof value !== 'string') return `${path} must be text.`;
      clean = value.replace(/\r\n?/g, '\n');
      if (clean.length > field.max) return `${field.label || 'Note'} is over ${field.max} characters.`;
    }
    (scope === 'shared' ? game.shared : game.teams[scope])[key] = clean;
  }
  return null;
}
