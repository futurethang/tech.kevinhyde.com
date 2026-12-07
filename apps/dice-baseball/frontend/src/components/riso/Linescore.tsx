/**
 * The linescore, printed as an ink block with yellow numerals: runs by
 * inning, then R and H.
 */

import type { GameState } from '../../types';

/** A number that flips like a scoreboard card whenever it changes */
function Flip({ value }: { value: number | string }) {
  return (
    <span key={value} className="animate-flip">
      {value}
    </span>
  );
}

interface LinescoreProps {
  state: GameState;
  visitorName: string;
  homeName: string;
  /** Highlight the half-inning in progress */
  live?: boolean;
}

export function Linescore({ state, visitorName, homeName, live = false }: LinescoreProps) {
  const played = state.inningScores?.length ?? state.inning;
  const innings = Math.max(9, played);
  const hits = [state.teamStats?.[0]?.hits ?? 0, state.teamStats?.[1]?.hits ?? 0];

  const cell = (team: 0 | 1, inning: number) => {
    const runs = state.inningScores?.[inning - 1]?.[team];
    const current = live && inning === state.inning && (team === 0) === state.isTopOfInning;
    // The home half of an inning that hasn't started yet stays blank
    const notYet = inning > played || (inning === state.inning && team === 1 && state.isTopOfInning);
    return (
      <td
        key={inning}
        className={`w-7 text-center tabular ${current ? 'bg-[var(--color-pink)] text-[var(--color-ink)]' : ''}`}
      >
        {notYet && !current ? '' : <Flip value={runs ?? 0} />}
      </td>
    );
  };

  return (
    <div className="bg-[var(--color-ink)] text-[var(--color-paper-light)] border-[2.5px] border-[var(--color-ink)] shadow-[4px_4px_0_var(--color-blue)] overflow-x-auto">
      <table className="w-full font-cond font-bold text-lg leading-none" data-testid="linescore">
        <thead>
          <tr className="text-[var(--color-ink-faint)] text-sm">
            <th className="text-left px-2 py-1.5 font-bold">&nbsp;</th>
            {Array.from({ length: innings }, (_, i) => (
              <th key={i} className="w-7 font-bold">
                {i + 1}
              </th>
            ))}
            <th className="w-9 text-[var(--color-yellow)]">R</th>
            <th className="w-9 pr-1">H</th>
          </tr>
        </thead>
        <tbody>
          {([0, 1] as const).map((team) => (
            <tr key={team} className="border-t border-[var(--color-ink-soft)]">
              <td className="px-2 py-1.5 uppercase whitespace-nowrap max-w-[7rem] truncate">
                {team === 0 ? visitorName : homeName}
              </td>
              {Array.from({ length: innings }, (_, i) => cell(team, i + 1))}
              <td className="w-9 text-center tabular font-extrabold text-2xl text-[var(--color-yellow)]" data-runs-cell={team}>
                <Flip value={state.scores[team]} />
              </td>
              <td className="w-9 pr-1 text-center tabular">
                <Flip value={hits[team]} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
