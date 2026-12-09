/**
 * FX Lab: stage any moment of a game on demand and audition every sound.
 *
 * Pick a moment (a grand slam, a walk-off, a strikeout to escape a jam), then
 * roll: the real show plays on the real ballpark, from the same director, with
 * a play simulated the way the server would report it. Below, every sound cue
 * with its brief from the cue sheet (docs/SOUND-CUE-SHEET.md).
 *
 * No sign-in, no server: for designing and reviewing the game's feel.
 */

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Ballpark, FxOverlay, GameOver, ReelPair, RollButton, SoundToggle } from '../components/game';
import { MomentOverlay } from '../components/manager';
import type { Moment as ManagerCall } from '../types';
import { audio } from '../fx/audio/engine';
import { CUE_IDS, type CueId } from '../fx/audio/cueIds';
import { CUE_SHEET } from '../fx/audio/cueSheet';
import { useShowStore } from '../fx/showStore';
import { simPlay, simState } from '../fx/sim';
import { usePressSlip } from '../fx/usePressSlip';
import { speak } from '../fx/voice';
import type { GameState, OutcomeType } from '../types';

const TEAMS: [string, string] = ['Mariners', 'Yankees'];
/** The viewer is the home side, as in a CPU game */
const VIEWER = 1;
/** Pretend round trip to the server, so the spin has something to hide */
const LATENCY_MS = 380;

interface Moment {
  id: string;
  label: string;
  group: 'You bat' | 'They bat';
  outcome: OutcomeType;
  dice: [number, number];
  batter: string;
  prev: GameState;
}

function linescore(innings: Array<[number, number]>, extra: Partial<GameState> = {}): GameState {
  const scores = innings.reduce<[number, number]>((sum, [v, h]) => [sum[0] + v, sum[1] + h], [0, 0]);
  return simState({
    inning: innings.length,
    scores,
    inningScores: innings,
    teamStats: [
      { hits: 4, homeRuns: 0, walks: 1, strikeouts: 3 },
      { hits: 5, homeRuns: 1, walks: 2, strikeouts: 4 },
    ],
    ...extra,
  });
}

const MOMENTS: Moment[] = [
  // The viewer at bat (bottom halves)
  { id: 'walkoff', label: 'Walk-off homer', group: 'You bat', outcome: 'homeRun', dice: [6, 6], batter: 'Aaron Judge',
    prev: linescore([[0, 1], [1, 0], [0, 0], [2, 0], [0, 1], [0, 0], [0, 1], [0, 0], [0, 0]], { outs: 2, bases: [true, false, false] }) },
  { id: 'slam', label: 'Grand slam', group: 'You bat', outcome: 'homeRun', dice: [6, 5], batter: 'Giancarlo Stanton',
    prev: linescore([[1, 0], [0, 1], [2, 0], [0, 0], [0, 0]], { outs: 1, bases: [true, true, true] }) },
  { id: 'homer', label: 'Solo homer', group: 'You bat', outcome: 'homeRun', dice: [6, 6], batter: 'Aaron Judge',
    prev: linescore([[1, 0], [1, 0], [0, 0]]) },
  { id: 'goahead', label: 'Go-ahead double, late', group: 'You bat', outcome: 'double', dice: [5, 5], batter: 'Jazz Chisholm Jr.',
    prev: linescore([[0, 0], [1, 0], [0, 1], [0, 0], [1, 0], [0, 1], [0, 0], [0, 0]], { outs: 1, bases: [false, true, false] }) },
  { id: 'twoRun', label: 'Two-run single', group: 'You bat', outcome: 'single', dice: [4, 4], batter: 'Ben Rice',
    prev: linescore([[1, 0], [0, 0], [0, 0], [0, 0]], { outs: 1, bases: [false, true, true] }) },
  { id: 'triple', label: 'Triple', group: 'You bat', outcome: 'triple', dice: [5, 6], batter: 'Anthony Volpe',
    prev: linescore([[0, 0], [0, 1], [1, 0], [0, 0], [0, 0], [0, 0]], { bases: [true, false, false] }) },
  { id: 'lucky', label: 'Lucky single', group: 'You bat', outcome: 'single', dice: [1, 2], batter: 'Austin Wells',
    prev: linescore([[0, 0], [0, 0]]) },
  { id: 'walk', label: 'Bases-loaded walk', group: 'You bat', outcome: 'walk', dice: [4, 3], batter: 'Cody Bellinger',
    prev: linescore([[1, 0], [0, 0], [0, 0]], { outs: 2, bases: [true, true, true] }) },
  { id: 'nearMiss', label: 'Robbed at the wall', group: 'You bat', outcome: 'flyOut', dice: [6, 5], batter: 'Aaron Judge',
    prev: linescore([[0, 0], [1, 0], [0, 0], [0, 0], [1, 1], [0, 0]], { outs: 1, bases: [false, true, false] }) },
  { id: 'k', label: 'Strikeout', group: 'You bat', outcome: 'strikeout', dice: [1, 1], batter: 'Giancarlo Stanton',
    prev: linescore([[0, 0], [0, 0], [0, 0]], { outs: 1 }) },
  { id: 'endInning', label: 'Inning-ending out', group: 'You bat', outcome: 'groundOut', dice: [2, 3], batter: 'Ben Rice',
    prev: linescore([[0, 1], [0, 0], [1, 0], [0, 0]], { outs: 2, bases: [true, false, false] }) },
  // The viewer in the field (top halves)
  { id: 'escape', label: 'Strikeout to escape', group: 'They bat', outcome: 'strikeout', dice: [2, 1], batter: 'Cal Raleigh',
    prev: linescore([[0, 1], [1, 0], [0, 1], [0, 0], [1, 0], [0, 1], [0, 0]], { isTopOfInning: true, outs: 2, bases: [true, true, true] }) },
  { id: 'stretch', label: 'Seventh-inning stretch', group: 'They bat', outcome: 'groundOut', dice: [3, 2], batter: 'Josh Naylor',
    prev: linescore([[0, 0], [1, 0], [0, 1], [0, 0], [0, 2], [0, 0], [0, 0]], { isTopOfInning: true, outs: 2 }) },
  { id: 'oneTwoThree', label: '1-2-3 inning', group: 'They bat', outcome: 'strikeout', dice: [2, 2], batter: 'J.P. Crawford',
    prev: linescore([[0, 1], [0, 0], [0, 0]], { isTopOfInning: true, outs: 2 }) },
  { id: 'side', label: 'Side retired', group: 'They bat', outcome: 'flyOut', dice: [3, 3], batter: 'Julio Rodríguez',
    prev: linescore([[0, 0], [0, 0]], { isTopOfInning: true, outs: 2, bases: [false, true, false] }) },
  { id: 'theirHomer', label: 'Their homer', group: 'They bat', outcome: 'homeRun', dice: [6, 6], batter: 'Cal Raleigh',
    prev: linescore([[0, 1], [0, 0], [0, 0], [0, 0]], { isTopOfInning: true, bases: [true, false, false] }) },
  { id: 'theirSingle', label: 'Their single', group: 'They bat', outcome: 'single', dice: [4, 3], batter: 'Randy Arozarena',
    prev: linescore([[0, 0], [0, 0], [0, 0], [0, 0], [0, 0]], { isTopOfInning: true, outs: 1 }) },
];

const CUE_GROUPS: [string, CueId[]][] = [
  ['Dice', CUE_IDS.filter((id) => id.startsWith('dice.') || id.startsWith('reel.') || id === 'total.pop')],
  ['Contact', CUE_IDS.filter((id) => /^(bat|mitt|ump|ball|throw)\./.test(id))],
  ['Crowd', CUE_IDS.filter((id) => id.startsWith('crowd.'))],
  ['Organ', CUE_IDS.filter((id) => id.startsWith('organ.'))],
  ['Big moments & pay-out', CUE_IDS.filter((id) => ['horn.homer', 'fireworks', 'chime.run', 'score.flip', 'stamp.thud', 'heartbeat', 'ui.tap'].includes(id))],
];

const BED_LEVELS: [string, number][] = [
  ['Off', 0],
  ['Murmur', 0.15],
  ['Buzz', 0.45],
  ['On its feet', 0.9],
];

/** One of each manager's call, to try the puzzles and their sounds (docs/ARCADE-MANAGER.md) */
const CALLS: Array<{ label: string; moment: Omit<ManagerCall, 'id' | 'seed'> }> = [
  { label: 'Green light', moment: { kind: 'greenLight', side: 'batting', reason: 'Ducks on the pond', level: 2, ease: 0 } },
  { label: 'Flash the signs', moment: { kind: 'signs', side: 'batting', reason: 'Two-out rally', level: 2, ease: 0 } },
  { label: 'Mound visit', moment: { kind: 'moundVisit', side: 'fielding', reason: 'Two-out jam', level: 2, ease: 0 } },
  { label: 'Set the defence', moment: { kind: 'shift', side: 'fielding', reason: 'Runner in scoring position', level: 2, ease: 0 } },
  { label: 'Set the defence (hard)', moment: { kind: 'shift', side: 'fielding', reason: 'Late and close', level: 5, ease: 0 } },
];

function Chip({ active, onClick, children, testId }: { active: boolean; onClick: () => void; children: ReactNode; testId?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`h-10 px-3 border-[2.5px] border-[var(--color-ink)] font-cond font-extrabold uppercase text-sm ${
        active ? 'bg-[var(--color-yellow)]' : 'bg-[var(--color-paper-light)]'
      }`}
      style={{ boxShadow: active ? '3px 3px 0 var(--color-pink)' : undefined }}
      aria-pressed={active}
      data-testid={testId}
    >
      {children}
    </button>
  );
}

export function Lab() {
  const [momentId, setMomentId] = useState(MOMENTS[0].id);
  const [fast, setFast] = useState(false);
  const [final, setFinal] = useState<'win' | 'loss' | null>(null);
  const [call, setCall] = useState<ManagerCall | null>(null);
  const [bed, setBed] = useState(BED_LEVELS[0][0]);
  const moment = MOMENTS.find((m) => m.id === momentId) ?? MOMENTS[0];
  const momentRef = useRef(moment);
  const turn = useRef(1);
  const ran = useRef(false);
  const mainRef = usePressSlip<HTMLElement>();

  const display = useShowStore((s) => s.display);
  const busy = useShowStore((s) => s.busy);
  const dice = useShowStore((s) => s.dice);
  const hype = useShowStore((s) => s.hype);

  useEffect(() => {
    momentRef.current = moment;
  });

  useEffect(() => {
    useShowStore.getState().init({ state: MOMENTS[0].prev, viewerSide: VIEWER, teamNames: TEAMS, batterFor: () => momentRef.current.batter });
    return () => {
      useShowStore.getState().reset();
      audio.stopBed();
    };
  }, []);

  // After each play, set the moment up again so the next roll replays it
  useEffect(() => {
    if (busy || !ran.current) return;
    const timer = setTimeout(() => {
      ran.current = false;
      useShowStore.getState().syncDisplay(momentRef.current.prev);
    }, 1400);
    return () => clearTimeout(timer);
  }, [busy]);

  function choose(m: Moment) {
    setMomentId(m.id);
    momentRef.current = m;
    ran.current = false;
    useShowStore.setState({ stamp: null });
    useShowStore.getState().syncDisplay(m.prev);
  }

  /** The server's answer, after a believable round trip */
  function answer() {
    const m = momentRef.current;
    ran.current = true;
    setTimeout(() => {
      useShowStore.getState().enqueue(simPlay(m.prev, m.outcome, { dice: m.dice, turnIndex: turn.current++, batter: m.batter }));
    }, LATENCY_MS);
  }

  /** The first pitch of a game, then back to the chosen moment */
  function playBall() {
    if (useShowStore.getState().busy) return;
    useShowStore.getState().syncDisplay(simState({ inning: 1, isTopOfInning: true, outs: 0, bases: [false, false, false], scores: [0, 0], inningScores: [], currentBatterIndex: 0, lineupIndex: [0, 0] }));
    ran.current = true;
    useShowStore.getState().playBall();
  }

  function theirAtBat() {
    if (useShowStore.getState().busy) return;
    audio.unlock();
    useShowStore.getState().launch(fast ? 'fast' : 'theirs');
    answer();
  }

  function audition(id: CueId) {
    audio.unlock();
    audio.play(id, id === 'reel.tease' ? { duration: 1.1 } : {});
  }

  function chooseBed(label: string, level: number) {
    audio.unlock();
    setBed(label);
    if (level === 0) audio.stopBed();
    else audio.startBed(level);
  }

  const state = display ?? moment.prev;
  const youBat = moment.group === 'You bat';

  if (final) {
    // The walk-off moment, finished: the home side by two, or the visitors
    const prev = MOMENTS[0].prev;
    const innings = (prev.inningScores ?? []).map((pair) => [...pair] as [number, number]);
    innings[innings.length - 1][final === 'win' ? 1 : 0] += 2;
    const scores: [number, number] = final === 'win' ? [prev.scores[0], prev.scores[1] + 2] : [prev.scores[0] + 2, prev.scores[1]];
    return (
      <div className="min-h-screen flex flex-col" data-testid="lab-final">
        <GameOver
          state={{ ...prev, scores, inningScores: innings, isGameOver: true }}
          visitorName={TEAMS[0]}
          homeName={TEAMS[1]}
          didWin={final === 'win'}
          cpuWon={final === 'loss'}
          isCpuGame
          rematching={false}
          onRematch={() => setFinal(null)}
        />
        <FxOverlay />
      </div>
    );
  }

  return (
    <div className="min-h-[100dvh] flex flex-col" data-testid="lab-screen">
      <header className="sticky top-0 z-30 bg-[var(--color-paper)] border-b-[2.5px] border-[var(--color-ink)]">
        <div className="max-w-xl mx-auto h-14 px-2 flex items-center justify-between">
          <Link to="/" aria-label="Home" className="h-11 w-11 grid place-items-center">
            <svg className="w-6 h-6" fill="none" stroke="currentColor" strokeWidth={3} viewBox="0 0 24 24">
              <path strokeLinecap="square" d="M15 19l-7-7 7-7" />
            </svg>
          </Link>
          <h1 className="font-varsity text-2xl" style={{ textTransform: 'none' }}>
            FX Lab
          </h1>
          <SoundToggle />
        </div>
      </header>

      <main ref={mainRef} className="flex-1 max-w-xl w-full mx-auto px-4 pt-4 pb-40">
        <Ballpark state={state} visitorName={TEAMS[0]} homeName={TEAMS[1]} viewerBatting={!state.isTopOfInning} batterName={moment.batter} />

        <section className="mt-5">
          {(['You bat', 'They bat'] as const).map((group) => (
            <div key={group} className="mt-3">
              <h2 className="font-cond font-extrabold uppercase text-xs tracking-[0.18em] text-[var(--color-ink-soft)]">{group}</h2>
              <div className="mt-2 flex flex-wrap gap-2">
                {MOMENTS.filter((m) => m.group === group).map((m) => (
                  <Chip key={m.id} active={m.id === momentId} onClick={() => !busy && choose(m)} testId={`lab-moment-${m.id}`}>
                    {m.label}
                  </Chip>
                ))}
              </div>
            </div>
          ))}
          <div className="mt-4 flex flex-wrap gap-2">
            <Chip active={false} onClick={() => !busy && playBall()} testId="lab-play-ball">
              Play ball! (the opener)
            </Chip>
            <Chip active={hype >= 100} onClick={() => useShowStore.setState({ hype: 100 })} testId="lab-fill-crowd">
              Fill the crowd (Charge! on your wind-up)
            </Chip>
            <Chip active={false} onClick={() => setFinal('win')} testId="lab-final-win">
              Final: win
            </Chip>
            <Chip active={false} onClick={() => setFinal('loss')}>
              Final: loss
            </Chip>
          </div>
        </section>

        <section className="mt-5" data-testid="lab-calls">
          <h2 className="font-cond font-extrabold uppercase text-xs tracking-[0.18em] text-[var(--color-ink-soft)]">Manager&rsquo;s calls</h2>
          <div className="mt-2 flex flex-wrap gap-2">
            {CALLS.map((c, i) => (
              <Chip
                key={c.label}
                active={false}
                onClick={() => !busy && setCall({ ...c.moment, id: Date.now(), seed: Math.floor(Math.random() * 1e6) })}
                testId={`lab-call-${i}`}
              >
                {c.label}
              </Chip>
            ))}
          </div>
        </section>

        <section className="mt-8" data-testid="lab-sounds">
          <h2 className="font-varsity text-3xl" style={{ textTransform: 'none' }}>
            Sounds
          </h2>
          <p className="mt-1 text-sm text-[var(--color-ink-soft)]">
            Synthesized placeholders. Each brief is in docs/SOUND-CUE-SHEET.md, with a prompt for producing the real thing.
          </p>

          <h3 className="mt-4 font-cond font-extrabold uppercase text-xs tracking-[0.18em] text-[var(--color-ink-soft)]">Crowd bed</h3>
          <div className="mt-2 flex flex-wrap gap-2">
            {BED_LEVELS.map(([label, level]) => (
              <Chip key={label} active={bed === label} onClick={() => chooseBed(label, level)}>
                {label}
              </Chip>
            ))}
          </div>

          <h3 className="mt-4 font-cond font-extrabold uppercase text-xs tracking-[0.18em] text-[var(--color-ink-soft)]">Voices</h3>
          <div className="mt-2 flex flex-wrap gap-2">
            <Chip active={false} onClick={() => speak({ text: 'Swung on and belted! Deep to left… gone!', excitement: 2 })}>
              Booth: big call
            </Chip>
            <Chip active={false} onClick={() => speak('Now batting… number ninety-nine… Aaron Judge!', 'pa')}>
              PA: walk-up
            </Chip>
          </div>

          {CUE_GROUPS.map(([title, ids]) => (
            <div key={title} className="mt-5">
              <h3 className="font-cond font-extrabold uppercase text-xs tracking-[0.18em] text-[var(--color-ink-soft)]">{title}</h3>
              <ul className="mt-2 grid gap-2">
                {ids.map((id) => (
                  <li key={id} className="flex items-start gap-3 p-2 border-[2.5px] border-[var(--color-ink)] bg-[var(--color-paper-light)]">
                    <button
                      type="button"
                      onClick={() => audition(id)}
                      className="shrink-0 h-9 w-9 grid place-items-center bg-[var(--color-yellow)] border-[2.5px] border-[var(--color-ink)]"
                      aria-label={`Play ${id}`}
                      data-testid={`lab-cue-${id}`}
                    >
                      ▶
                    </button>
                    <details className="min-w-0 flex-1">
                      <summary className="cursor-pointer">
                        <span className="font-mono text-sm font-bold">{id}</span>
                        <span className="block text-xs text-[var(--color-ink-soft)]">{CUE_SHEET[id].when}</span>
                      </summary>
                      <div className="pt-2 text-sm grid gap-1">
                        <p>{CUE_SHEET[id].brief}</p>
                        <p className="text-[var(--color-ink-soft)]">Length: {CUE_SHEET[id].length}</p>
                        <p className="text-[var(--color-ink-soft)] italic">“{CUE_SHEET[id].prompt}”</p>
                      </div>
                    </details>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </section>
      </main>

      <div className="fixed bottom-0 inset-x-0 z-30 bg-[var(--color-paper)] border-t-[2.5px] border-[var(--color-ink)] pb-[env(safe-area-inset-bottom)]">
        <div className="max-w-xl mx-auto px-4 py-3 flex items-center gap-5">
          <ReelPair size={52} hidden={dice.stage} />
          <div className="flex-1 grid gap-2 min-w-0">
            {youBat ? (
              <RollButton myTurn waitingLabel="" onThrow={answer} />
            ) : (
              <button
                type="button"
                onClick={theirAtBat}
                disabled={busy}
                className="w-full min-h-[60px] px-4 font-cond font-extrabold uppercase text-2xl border-[2.5px] border-[var(--color-ink)] bg-[var(--color-blue)] text-[var(--color-paper-light)] disabled:opacity-60"
                style={{ boxShadow: '4px 4px 0 var(--color-ink)' } as CSSProperties}
                data-testid="lab-their-at-bat"
              >
                {busy ? '· · ·' : `${moment.batter.split(' ').pop()} bats`}
              </button>
            )}
            {!youBat && (
              <button
                type="button"
                onClick={() => setFast((f) => !f)}
                aria-pressed={fast}
                className="self-center font-cond font-extrabold uppercase text-sm underline decoration-2 underline-offset-4 decoration-[var(--color-pink)]"
              >
                Their pace: {fast ? 'Fast ⏩' : 'Normal'}
              </button>
            )}
          </div>
        </div>
      </div>

      <FxOverlay />

      {call && <MomentOverlay key={call.id} moment={call} onDone={() => setCall(null)} />}
    </div>
  );
}
