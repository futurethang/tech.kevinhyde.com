/**
 * Balance simulator: plays full games through the real turn path and reports
 * how the engine behaves. Research tool only; it changes nothing at runtime.
 *
 * Every game goes through the same functions a real game uses:
 * teamService.createTeam/updateRoster (as POST /api/teams/from-club does),
 * gameService.createCpuGame (POST /api/games/cpu) or createGame + joinGame
 * (human vs human), then gameService.playTurn until the game is over, all on
 * the in-memory store. Seeded and repeatable.
 *
 * Run (from apps/dice-baseball/backend):
 *   npx tsx src/scripts/balance-sim.ts                      # all scenarios, 10,000 games each
 *   npx tsx src/scripts/balance-sim.ts --games 2000 --scenario mirror-nyy-cpu
 *   npx tsx src/scripts/balance-sim.ts --rng xorshift       # the game's own seeded mode
 *   npx tsx src/scripts/balance-sim.ts --tune dice15        # a tuning option, see TUNINGS
 *   npx tsx src/scripts/balance-sim.ts --analyze            # dice vs stats, per-roll tables
 *   npx tsx src/scripts/balance-sim.ts --json out.json      # also write raw numbers
 *
 * --rng math (default) is what production does: the game runs in default mode
 * and every roll comes from Math.random, which this script replaces with a
 * seeded generator so runs repeat. --rng xorshift runs the game's own
 * deterministic mode (simulation-rng.ts) with one seed per game.
 */

// Must be set before the services load: the repositories pick their store at import
process.env.DATA_STORE = 'memory';
delete process.env.SUPABASE_URL;
delete process.env.SUPABASE_SERVICE_KEY;
if (process.env.NODE_ENV === 'production') process.env.NODE_ENV = 'development';

type Outcome = 'homeRun' | 'triple' | 'double' | 'single' | 'walk' | 'strikeout' | 'groundOut' | 'flyOut';
const OUTCOME_LIST: Outcome[] = ['strikeout', 'walk', 'single', 'double', 'triple', 'homeRun', 'groundOut', 'flyOut'];
const DICE_TOTALS = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
const DICE_PROB: Record<number, number> = Object.fromEntries(DICE_TOTALS.map((t) => [t, (6 - Math.abs(t - 7)) / 36]));

// ============================================
// ARGUMENTS
// ============================================

function arg(name: string, fallback?: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  if (i === -1) return fallback;
  const next = process.argv[i + 1];
  return next && !next.startsWith('--') ? next : 'true';
}

const GAMES = Number(arg('games', '10000'));
const SEED = arg('seed', 'balance')!;
const RNG_MODE = arg('rng', 'math') as 'math' | 'xorshift';
const ONLY = arg('scenario');
const TUNE = arg('tune');
const ANALYZE = arg('analyze') === 'true';
const JSON_OUT = arg('json');

// ============================================
// SEEDED Math.random (production's default mode draws from it)
// ============================================

function hashSeed(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return h >>> 0;
}

/** sfc32: a small, well-tested PRNG, so results don't hinge on generator quality. */
function sfc32(seed: number): () => number {
  let a = 0x9e3779b9, b = 0x243f6a88, c = 0xb7e15162, d = seed >>> 0;
  const next = () => {
    a |= 0; b |= 0; c |= 0; d |= 0;
    const t = (((a + b) | 0) + d) | 0;
    d = (d + 1) | 0;
    a = b ^ (b >>> 9);
    b = (c + (c << 3)) | 0;
    c = (c << 21) | (c >>> 11);
    c = (c + t) | 0;
    return (t >>> 0) / 4294967296;
  };
  for (let i = 0; i < 12; i++) next();
  return next;
}

// ============================================
// SYNTHETIC CLUBS
// ============================================

type Tier = 'avg' | 'strong' | 'weak';

const HITTERS: Record<Tier, { avg: number; obp: number; slg: number; ops: number; walks: number; strikeouts: number; homeRuns: number }> = {
  // Matches the engine's LEAGUE_AVG and its 8% BB / 20% K per AB reference, so every modifier is 1.0
  avg: { avg: 0.245, obp: 0.32, slg: 0.4, ops: 0.72, walks: 40, strikeouts: 100, homeRuns: 18 },
  strong: { avg: 0.285, obp: 0.37, slg: 0.51, ops: 0.88, walks: 60, strikeouts: 95, homeRuns: 30 },
  weak: { avg: 0.225, obp: 0.285, slg: 0.345, ops: 0.63, walks: 28, strikeouts: 125, homeRuns: 8 },
};

const PITCHERS: Record<Tier, { era: number; whip: number; kPer9: number; bbPer9: number; hrPer9: number }> = {
  avg: { era: 4.0, whip: 1.3, kPer9: 8.5, bbPer9: 3.0, hrPer9: 1.2 },
  strong: { era: 3.0, whip: 1.08, kPer9: 10.0, bbPer9: 2.4, hrPer9: 0.9 },
  weak: { era: 5.2, whip: 1.5, kPer9: 7.0, bbPer9: 3.8, hrPer9: 1.5 },
};

const POSITIONS = ['C', 'SS', 'CF', '2B', '3B', 'RF', 'LF', '1B', 'DH'];

function syntheticPlayers(tier: Tier, teamName: string, idBase: number): unknown[] {
  const h = HITTERS[tier];
  const hitters = POSITIONS.map((pos, i) => ({
    mlbId: idBase + i,
    fullName: `${tier} hitter ${pos}`,
    firstName: tier,
    lastName: pos,
    primaryPosition: pos,
    currentTeam: teamName,
    isActive: true,
    battingStats: {
      gamesPlayed: 140, atBats: 500, runs: 70, hits: Math.round(h.avg * 500), doubles: 25, triples: 2,
      homeRuns: h.homeRuns, rbi: 70, walks: h.walks, strikeouts: h.strikeouts, stolenBases: 5,
      avg: h.avg, obp: h.obp, slg: h.slg, ops: h.ops,
    },
    pitchingStats: null,
  }));
  const p = PITCHERS[tier];
  const pitcher = {
    mlbId: idBase + 9,
    fullName: `${tier} starter`,
    firstName: tier,
    lastName: 'starter',
    primaryPosition: 'SP',
    currentTeam: teamName,
    isActive: true,
    battingStats: null,
    pitchingStats: {
      gamesPlayed: 30, gamesStarted: 30, wins: 10, losses: 10, era: p.era, inningsPitched: 180,
      hits: 160, runs: 80, earnedRuns: 80, homeRuns: Math.round((p.hrPer9 * 180) / 9),
      walks: Math.round((p.bbPer9 * 180) / 9), strikeouts: Math.round((p.kPer9 * 180) / 9),
      whip: p.whip, kPer9: p.kPer9, bbPer9: p.bbPer9, hrPer9: p.hrPer9,
    },
  };
  return [...hitters, pitcher];
}

// ============================================
// TUNING OPTIONS (runtime patches of the OUTCOMES registry, this process only)
// ============================================

type Registry = Record<Outcome, {
  baseProbability: number;
  batterModifier: (ctx: any) => number;
  pitcherModifier: (ctx: any) => number;
  advanceRunners: (bases: [boolean, boolean, boolean]) => { newBases: [boolean, boolean, boolean]; runsScored: number };
}>;

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** Singles score from second; doubles score from first. Real MLB rates are roughly 60% and 40%. */
function aggressiveRunning(r: Registry): void {
  r.single.advanceRunners = (b) => ({
    newBases: [true, b[0], false],
    runsScored: (b[2] ? 1 : 0) + (b[1] ? 1 : 0),
  });
  r.double.advanceRunners = (b) => ({
    newBases: [false, true, false],
    runsScored: (b[2] ? 1 : 0) + (b[1] ? 1 : 0) + (b[0] ? 1 : 0),
  });
}

/** Strikeouts fall, not rise, for hitters with a good eye (fixes the double inversion). */
function fixStrikeoutDirection(r: Registry): void {
  r.strikeout.batterModifier = (ctx) => clamp(ctx.disciplineModifier || 1, 0.5, 2.0);
}

/** Base rates re-fit so league-average vs league-average lands on 2026 MLB per-PA rates. */
function mlbBaseRates(r: Registry): void {
  // Divided by the pitcher-side constants the engine applies at league average
  // (triple x1.25, double x1.11), so the effective rates match MLB.
  r.homeRun.baseProbability = 0.030;
  r.triple.baseProbability = 0.0037 / 1.25;
  r.double.baseProbability = 0.0407 / (1 / 0.9);
  r.single.baseProbability = 0.142;
  r.walk.baseProbability = 0.106; // BB + HBP
  r.strikeout.baseProbability = 0.2215;
  r.groundOut.baseProbability = 0.25;
  r.flyOut.baseProbability = 0.2063;
}

/**
 * Shrinks every batter and pitcher modifier toward 1.0 (m -> m^power), so stats
 * still matter but a great hitter facing a bad pitcher doesn't compound into a rout.
 */
function dampStats(power: number) {
  return (r: Registry): void => {
    for (const def of Object.values(r)) {
      const batter = def.batterModifier;
      const pitcher = def.pitcherModifier;
      def.batterModifier = (ctx) => batter(ctx) ** power;
      def.pitcherModifier = (ctx) => pitcher(ctx) ** power;
    }
  };
}

const TUNINGS: Record<string, { describe: string; apply: (r: Registry) => void }> = {
  running: { describe: 'Aggressive base running only', apply: aggressiveRunning },
  kfix: { describe: 'Strikeout direction fix only', apply: fixStrikeoutDirection },
  mlb: {
    describe: 'MLB base rates (walks include HBP) + aggressive running + strikeout fix',
    apply: (r) => { mlbBaseRates(r); aggressiveRunning(r); fixStrikeoutDirection(r); },
  },
  calibrated: {
    describe: 'Strikeout fix + aggressive running + stats damped to the 0.4 power + walks without HBP',
    apply: (r) => {
      fixStrikeoutDirection(r);
      dampStats(0.4)(r);
      mlbBaseRates(r);
      r.walk.baseProbability = 0.0888;
      r.single.baseProbability = 0.135;
      aggressiveRunning(r);
    },
  },
};

// ============================================
// STATISTICS
// ============================================

function wilson(k: number, n: number): [number, number, number] {
  if (n === 0) return [0, 0, 0];
  const z = 1.96, p = k / n;
  const den = 1 + (z * z) / n;
  const centre = (p + (z * z) / (2 * n)) / den;
  const half = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / den;
  return [p, centre - half, centre + half];
}

class Mean {
  n = 0; sum = 0; sq = 0;
  add(x: number) { this.n++; this.sum += x; this.sq += x * x; }
  get mean() { return this.n ? this.sum / this.n : 0; }
  get sd() { return this.n > 1 ? Math.sqrt((this.sq - (this.sum * this.sum) / this.n) / (this.n - 1)) : 0; }
  get ci() { return 1.96 * this.sd / Math.sqrt(this.n || 1); }
}

const pct = (x: number, d = 1) => `${(x * 100).toFixed(d)}%`;
const fmtP = ([p, lo, hi]: [number, number, number], d = 1) => `${pct(p, d)} [${pct(lo, d)}–${pct(hi, d)}]`;
const fmtM = (m: Mean, d = 2) => `${m.mean.toFixed(d)} ±${m.ci.toFixed(d)}`;

/** Two-proportion z statistic. */
function zTwo(k1: number, n1: number, k2: number, n2: number): number {
  const p = (k1 + k2) / (n1 + n2);
  const se = Math.sqrt(p * (1 - p) * (1 / n1 + 1 / n2));
  return se ? (k1 / n1 - k2 / n2) / se : 0;
}

// ============================================
// SCENARIO RESULTS
// ============================================

interface SideStats {
  runs: Mean;
  shutouts: number;
  wins: number;
  pa: number;
  outcomes: Record<Outcome, number>;
}

function emptySide(): SideStats {
  return { runs: new Mean(), shutouts: 0, wins: 0, pa: 0, outcomes: Object.fromEntries(OUTCOME_LIST.map((o) => [o, 0])) as Record<Outcome, number> };
}

interface Result {
  name: string;
  label: string;
  games: number;
  sides: [SideStats, SideStats]; // [visitor, home]
  byDice: Record<number, Record<Outcome, number>>;
  paPerGame: Mean;
  leadChanges: Mean;
  comebacks: number;
  comebacks3: number;
  oneRun: number;
  extras: number;
  blowouts: number;
  bottomNinthLeading: number;
  bottomNinthLeadingRuns: number;
  runsPerInning: Mean;
  scorelessHalves: number;
  halves: number;
}

// ============================================
// MAIN
// ============================================

async function main() {
  const fixtureModule = await import('../fixtures/club-rosters.json', { with: { type: 'json' } });
  const fixtures = fixtureModule.default as unknown[];
  const engine = await import('../services/game-engine.js');
  const gameService = await import('../services/game-service.js');
  const teamService = await import('../services/team-service.js');
  const clubs = await import('../services/clubs.js');

  const tuning = TUNE ? TUNINGS[TUNE] : undefined;
  if (TUNE && !tuning) throw new Error(`Unknown --tune ${TUNE}; one of ${Object.keys(TUNINGS).join(', ')}`);
  if (tuning) tuning.apply(engine.OUTCOMES as unknown as Registry);

  // Synthetic clubs join the fixture rosters, which is where clubs.ts looks without a database
  const synthetic: Record<Tier, { id: string; name: string; nickname: string; league: 'AL'; division: 'East'; colors: [string, string] }> = {
    avg: { id: 'AVG', name: 'Synthetic Average', nickname: 'Average', league: 'AL', division: 'East', colors: ['#000', '#fff'] },
    strong: { id: 'STR', name: 'Synthetic Strong', nickname: 'Strong', league: 'AL', division: 'East', colors: ['#000', '#fff'] },
    weak: { id: 'WEK', name: 'Synthetic Weak', nickname: 'Weak', league: 'AL', division: 'East', colors: ['#000', '#fff'] },
  };
  fixtures.push(...syntheticPlayers('avg', synthetic.avg.name, 9_000_000));
  fixtures.push(...syntheticPlayers('strong', synthetic.strong.name, 9_000_100));
  fixtures.push(...syntheticPlayers('weak', synthetic.weak.name, 9_000_200));

  const club = (id: string) => clubs.findClub(id) ?? Object.values(synthetic).find((c) => c.id === id)!;

  /** A human's team, made the way POST /api/teams/from-club makes it. */
  async function teamFromClub(userId: string, clubId: string): Promise<string> {
    const lineup = await clubs.getClubLineup(club(clubId));
    if (!lineup) throw new Error(`No lineup for ${clubId}`);
    const team = await teamService.createTeam(userId, clubId);
    const saved = await teamService.updateRoster(team.id, clubs.lineupToRoster(lineup));
    if (!saved.rosterComplete) throw new Error(`Roster for ${clubId} is incomplete`);
    return team.id;
  }

  interface Scenario { name: string; label: string; home: string; visitor: string; mode: 'cpu' | 'pvp' }
  const scenarios: Scenario[] = [
    { name: 'mirror-avg-cpu', label: 'Mirror: league-average vs itself (CPU game)', home: 'AVG', visitor: 'AVG', mode: 'cpu' },
    { name: 'mirror-nyy-cpu', label: 'Mirror: NYY vs NYY (CPU game)', home: 'NYY', visitor: 'NYY', mode: 'cpu' },
    { name: 'mirror-nyy-pvp', label: 'Mirror: NYY vs NYY (human vs human)', home: 'NYY', visitor: 'NYY', mode: 'pvp' },
    { name: 'nyy-human-vs-sea-cpu', label: 'Human NYY (home) vs CPU SEA', home: 'NYY', visitor: 'SEA', mode: 'cpu' },
    { name: 'sea-human-vs-nyy-cpu', label: 'Human SEA (home) vs CPU NYY', home: 'SEA', visitor: 'NYY', mode: 'cpu' },
    { name: 'strong-human-vs-weak-cpu', label: 'Human strong (home) vs CPU weak', home: 'STR', visitor: 'WEK', mode: 'cpu' },
    { name: 'weak-human-vs-strong-cpu', label: 'Human weak (home) vs CPU strong', home: 'WEK', visitor: 'STR', mode: 'cpu' },
  ];

  const realRandom = Math.random;
  const results: Result[] = [];
  const quiet = console.log;

  for (const sc of scenarios.filter((s) => !ONLY || ONLY.split(',').includes(s.name))) {
    const started = Date.now();
    const homeUser = `${sc.name}-home`;
    const visitorUser = `${sc.name}-visitor`;
    const homeTeamId = await teamFromClub(homeUser, sc.home);
    const visitorTeamId = sc.mode === 'pvp' ? await teamFromClub(visitorUser, sc.visitor) : '';

    const r: Result = {
      name: sc.name, label: sc.label, games: 0, sides: [emptySide(), emptySide()],
      byDice: Object.fromEntries(DICE_TOTALS.map((t) => [t, Object.fromEntries(OUTCOME_LIST.map((o) => [o, 0]))])) as Result['byDice'],
      paPerGame: new Mean(), leadChanges: new Mean(), comebacks: 0, comebacks3: 0, oneRun: 0, extras: 0, blowouts: 0,
      bottomNinthLeading: 0, bottomNinthLeadingRuns: 0, runsPerInning: new Mean(), scorelessHalves: 0, halves: 0,
    };

    for (let i = 0; i < GAMES; i++) {
      const gameSeed = `${SEED}:${sc.name}:${i}`;
      const sim = RNG_MODE === 'xorshift' ? { mode: 'deterministic' as const, seed: gameSeed } : undefined;
      if (RNG_MODE === 'math') Math.random = sfc32(hashSeed(gameSeed));

      console.log = () => {};
      let game;
      if (sc.mode === 'cpu') {
        game = await gameService.createCpuGame(homeUser, homeTeamId, club(sc.visitor), 'arcade', sim);
      } else {
        const created = await gameService.createGame(homeUser, homeTeamId, sim, 'arcade');
        game = await gameService.joinGame(created.id, visitorUser, visitorTeamId);
      }
      console.log = quiet;

      let leader = 0; // sign of home - visitor, last non-tied
      let changes = 0;
      const worstDeficit = [0, 0]; // most each side trailed by
      let pas = 0;
      let halfRuns = 0;
      let halfKey = '1T';

      while (game.status === 'active') {
        const before = game.state!;
        const roller = sc.mode === 'cpu' || !before.isTopOfInning ? homeUser : visitorUser;
        const { play, game: next } = await gameService.playTurn(game.id, roller);
        game = next;
        pas++;

        const side = play.playContext.isTopOfInning ? 0 : 1;
        const key = `${play.playContext.inning}${play.playContext.isTopOfInning ? 'T' : 'B'}`;
        if (key !== halfKey) {
          r.halves++; r.runsPerInning.add(halfRuns); if (halfRuns === 0) r.scorelessHalves++;
          halfKey = key; halfRuns = 0;
        }
        halfRuns += play.runsScored;

        const s = r.sides[side];
        s.pa++;
        s.outcomes[play.outcome as Outcome]++;
        r.byDice[play.diceRolls[0] + play.diceRolls[1]][play.outcome as Outcome]++;

        if (!before.isTopOfInning && before.inning >= 9 && before.scores[1] > before.scores[0]) {
          r.bottomNinthLeading++;
          r.bottomNinthLeadingRuns += play.runsScored;
        }

        const [v, h] = play.newState.scores;
        const sign = Math.sign(h - v);
        if (sign !== 0) {
          if (leader !== 0 && sign !== leader) changes++;
          leader = sign;
        }
        worstDeficit[0] = Math.max(worstDeficit[0], h - v);
        worstDeficit[1] = Math.max(worstDeficit[1], v - h);
      }
      r.halves++; r.runsPerInning.add(halfRuns); if (halfRuns === 0) r.scorelessHalves++;

      const [v, h] = game.state!.scores;
      const winner = h > v ? 1 : 0;
      r.games++;
      r.sides[winner].wins++;
      r.sides[0].runs.add(v);
      r.sides[1].runs.add(h);
      if (v === 0) r.sides[0].shutouts++;
      if (h === 0) r.sides[1].shutouts++;
      r.paPerGame.add(pas);
      r.leadChanges.add(changes);
      if (worstDeficit[winner] > 0) r.comebacks++;
      if (worstDeficit[winner] >= 3) r.comebacks3++;
      if (Math.abs(h - v) === 1) r.oneRun++;
      if (Math.abs(h - v) >= 5) r.blowouts++;
      if (game.state!.inning > 9) r.extras++;

      await gameService.clearAllGames();
    }
    Math.random = realRandom;
    results.push(r);
    report(r, Date.now() - started);
  }

  const analysis = ANALYZE ? analyze(engine, fixtures, clubs) : undefined;
  if (JSON_OUT) {
    const { writeFileSync } = await import('fs');
    writeFileSync(JSON_OUT, JSON.stringify({ games: GAMES, seed: SEED, rng: RNG_MODE, tune: TUNE ?? null, results, analysis }, (k, v) =>
      v instanceof Mean ? { n: v.n, mean: v.mean, sd: v.sd, ci95: v.ci } : v, 2));
  }
}

// ============================================
// REPORTING
// ============================================

function report(r: Result, ms: number) {
  const [vis, home] = r.sides;
  const out: string[] = [];
  out.push(`\n=== ${r.label} [${r.name}] — ${r.games} games, rng=${RNG_MODE}${TUNE ? `, tune=${TUNE}` : ''} (${(ms / 1000).toFixed(1)}s)`);
  out.push(`Home win rate      ${fmtP(wilson(home.wins, r.games))}`);
  out.push(`Runs/game          visitor ${fmtM(vis.runs)}   home ${fmtM(home.runs)}`);
  out.push(`Shut out           visitor ${fmtP(wilson(vis.shutouts, r.games))}   home ${fmtP(wilson(home.shutouts, r.games))}`);
  out.push(`PA per game ${r.paPerGame.mean.toFixed(1)}  lead changes ${r.leadChanges.mean.toFixed(2)}  comebacks ${pct(r.comebacks / r.games)} (from 3+ down ${pct(r.comebacks3 / r.games)})  one-run ${pct(r.oneRun / r.games)}  5+ run margin ${pct(r.blowouts / r.games)}  extras ${pct(r.extras / r.games)}`);
  out.push(`Half-innings scoreless ${pct(r.scorelessHalves / r.halves)}; bottom-9+ PAs played with home already ahead: ${r.bottomNinthLeading} (${r.bottomNinthLeadingRuns} runs)`);
  out.push(`Per PA              ${OUTCOME_LIST.map((o) => o.padStart(9)).join(' ')}       z(home-vis)`);
  for (const [name, s] of [['visitor', vis], ['home', home]] as const) {
    out.push(`  ${name.padEnd(8)} n=${String(s.pa).padStart(7)} ${OUTCOME_LIST.map((o) => pct(s.outcomes[o] / s.pa).padStart(9)).join(' ')}`);
  }
  out.push(`  z(home-vis)        ${OUTCOME_LIST.map((o) => zTwo(home.outcomes[o], home.pa, vis.outcomes[o], vis.pa).toFixed(2).padStart(9)).join(' ')}`);
  console.log(out.join('\n'));
}

// ============================================
// DICE VS STATS (calls the real resolveAtBat across a grid of uniform draws)
// ============================================

const WOBA: Record<Outcome, number> = { walk: 0.69, single: 0.88, double: 1.25, triple: 1.58, homeRun: 2.0, strikeout: 0, groundOut: 0, flyOut: 0 };

function analyze(engine: any, fixtures: any[], clubs: any) {
  const GRID = 20000;
  const dist = (batter: any, pitcher: any, total: number): Record<Outcome, number> => {
    const counts = Object.fromEntries(OUTCOME_LIST.map((o) => [o, 0])) as Record<Outcome, number>;
    const dice: [number, number] = [Math.min(6, total - 1), total - Math.min(6, total - 1)];
    for (let k = 0; k < GRID; k++) counts[engine.resolveAtBat(batter, pitcher, dice, (k + 0.5) / GRID) as Outcome]++;
    for (const o of OUTCOME_LIST) counts[o] /= GRID;
    return counts;
  };
  const value = (d: Record<Outcome, number>) => OUTCOME_LIST.reduce((s, o) => s + d[o] * WOBA[o], 0);
  const onBase = (d: Record<Outcome, number>) => d.walk + d.single + d.double + d.triple + d.homeRun;

  const toBatter = (b: any) => ({ avg: b.avg, obp: b.obp, slg: b.slg, ops: b.ops, bb: b.walks, so: b.strikeouts, ab: b.atBats });
  const toPitcher = (p: any) => ({ era: p.era, whip: p.whip, kPer9: p.kPer9, bbPer9: p.bbPer9, hrPer9: p.hrPer9 });
  const avgBatter = { avg: 0.245, obp: 0.32, slg: 0.4, ops: 0.72, bb: 40, so: 100, ab: 500 };
  const avgPitcher = PITCHERS.avg;

  const out: string[] = ['\n=== Outcome by dice total: league-average batter vs league-average pitcher (exact, from resolveAtBat)'];
  out.push(`total  P(roll) ${OUTCOME_LIST.map((o) => o.padStart(9)).join(' ')}  on-base  wOBA`);
  const byTotal: Record<number, Record<Outcome, number>> = {};
  for (const t of DICE_TOTALS) {
    const d = dist(avgBatter, avgPitcher, t);
    byTotal[t] = d;
    out.push(`${String(t).padStart(5)}  ${pct(DICE_PROB[t]).padStart(6)} ${OUTCOME_LIST.map((o) => pct(d[o]).padStart(9)).join(' ')}  ${pct(onBase(d)).padStart(7)}  ${value(d).toFixed(3)}`);
  }

  // Population of real matchups: every fixture-lineup hitter against both fixture starters
  const hitters: any[] = [];
  const starters: any[] = [];
  for (const id of ['NYY', 'SEA']) {
    const players = fixtures.filter((p) => p.currentTeam === clubs.findClub(id).name);
    const lineup = clubs.buildClubLineup(players);
    for (const e of lineup) {
      const p = players.find((x) => x.mlbId === e.mlbPlayerId);
      if (e.position === 'SP') starters.push(p);
      else hitters.push(p);
    }
  }
  // Variance decomposition of the PA's wOBA value: luck (the uniform draw) + dice + stats
  let mean = 0, second = 0, diceVar = 0, statsVar = 0;
  const matchupMeans: number[] = [];
  const diceMeans: Record<number, number> = Object.fromEntries(DICE_TOTALS.map((t) => [t, 0]));
  const cells: { m: number; t: number; v: number; v2: number }[] = [];
  const matchups = hitters.flatMap((h) => starters.map((s) => [toBatter(h.battingStats), toPitcher(s.pitchingStats)]));
  matchups.forEach(([b, p], m) => {
    let mm = 0;
    for (const t of DICE_TOTALS) {
      const d = dist(b, p, t);
      const v = value(d);
      const v2 = OUTCOME_LIST.reduce((s, o) => s + d[o] * WOBA[o] ** 2, 0);
      cells.push({ m, t, v, v2 });
      mm += DICE_PROB[t] * v;
      diceMeans[t] += v / matchups.length;
    }
    matchupMeans.push(mm);
  });
  for (const c of cells) {
    const w = DICE_PROB[c.t] / matchups.length;
    mean += w * c.v;
    second += w * c.v2;
  }
  const total = second - mean * mean;
  for (const t of DICE_TOTALS) diceVar += DICE_PROB[t] * (diceMeans[t] - mean) ** 2;
  for (const mm of matchupMeans) statsVar += (mm - mean) ** 2 / matchups.length;
  const systematic = cells.reduce((s, c) => s + (DICE_PROB[c.t] / matchups.length) * (c.v - mean) ** 2, 0);

  out.push(`\n=== Where a PA's value comes from (${matchups.length} real matchups: NYY+SEA lineups vs both starters, wOBA weights)`);
  out.push(`Total variance ${total.toFixed(4)}: stats ${pct(statsVar / total)}, dice ${pct(diceVar / total)}, interaction ${pct((systematic - statsVar - diceVar) / total)}, the uniform draw (pure luck) ${pct(1 - systematic / total)}`);
  out.push(`Of the part the dice and stats explain: stats ${pct(statsVar / systematic)}, dice ${pct(diceVar / systematic)}`);
  out.push(`Expected wOBA: dice 2 → ${diceMeans[2].toFixed(3)}, dice 7 → ${diceMeans[7].toFixed(3)}, dice 12 → ${diceMeans[12].toFixed(3)}; matchups range ${Math.min(...matchupMeans).toFixed(3)}–${Math.max(...matchupMeans).toFixed(3)}`);

  // Archetypes: how much a good or bad batter and pitcher move the result
  const arche: string[] = [];
  for (const bt of ['weak', 'avg', 'strong'] as Tier[]) {
    for (const pt of ['weak', 'avg', 'strong'] as Tier[]) {
      const h = HITTERS[bt];
      const b = { avg: h.avg, obp: h.obp, slg: h.slg, ops: h.ops, bb: h.walks, so: h.strikeouts, ab: 500 };
      let v = 0, ob = 0, k = 0;
      for (const t of DICE_TOTALS) {
        const d = dist(b, PITCHERS[pt], t);
        v += DICE_PROB[t] * value(d); ob += DICE_PROB[t] * onBase(d); k += DICE_PROB[t] * d.strikeout;
      }
      arche.push(`  ${bt.padEnd(6)} batter vs ${pt.padEnd(6)} pitcher: on-base ${pct(ob)}  K ${pct(k)}  wOBA ${v.toFixed(3)}`);
    }
  }
  out.push('\n=== Archetype matchups (averaged over 2d6)');
  out.push(...arche);

  // Strikeout direction: two hitters alike except for plate discipline
  const disciplined = { ...avgBatter, bb: 80, so: 70 };
  const freeSwinger = { ...avgBatter, bb: 25, so: 150 };
  const kOf = (b: any) => DICE_TOTALS.reduce((s, t) => s + DICE_PROB[t] * dist(b, avgPitcher, t).strikeout, 0);
  out.push(`\n=== Strikeout direction: disciplined hitter (80 BB / 70 K per 500 AB) K rate ${pct(kOf(disciplined))}; free swinger (25 BB / 150 K) K rate ${pct(kOf(freeSwinger))}; average ${pct(kOf(avgBatter))}`);

  console.log(out.join('\n'));
  return { byTotal, diceMeans, matchupMeans, varianceShares: { stats: statsVar / total, dice: diceVar / total, luck: 1 - systematic / total } };
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
