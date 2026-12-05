/**
 * TeamEditor: build a lineup on the field. Tap a position to see the players
 * who play it, tap a player to put them there. Every change saves itself.
 */

import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { Button } from '../common';
import { Header } from '../layout/Header';
import { Field, FIELD_SPOTS } from '../riso';
import { useClubs } from '../../hooks/useClubs';
import { Sheet } from '../riso/Sheet';
import { useTeamStore } from '../../stores/teamStore';
import * as api from '../../services/api';
import type { MLBPlayer, Position, RosterSlot, Team } from '../../types';

const POSITIONS: Position[] = ['C', '1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF', 'DH', 'SP'];

type HitterSort = 'ops' | 'hr' | 'avg';
type PitcherSort = 'era' | 'wins' | 'whip';

const SORT_LABELS: Record<HitterSort | PitcherSort, string> = {
  ops: 'OPS',
  hr: 'Home runs',
  avg: 'Average',
  era: 'ERA',
  wins: 'Wins',
  whip: 'WHIP',
};

/** Below these, a stat line is too small a sample to rank by */
const MIN_AT_BATS = 60;
const MIN_INNINGS = 20;

function isComplete(roster: RosterSlot[]): boolean {
  return (
    POSITIONS.every((pos) => roster.some((slot) => slot.position === pos)) &&
    roster.filter((slot) => slot.position !== 'SP').every((slot) => slot.battingOrder !== null)
  );
}

function nextBattingOrder(roster: RosterSlot[]): number {
  const used = new Set(roster.map((slot) => slot.battingOrder));
  for (let i = 1; i <= 9; i++) if (!used.has(i)) return i;
  return 9;
}

function rate(value: number | undefined, digits: number): string {
  return (value ?? 0).toFixed(digits).replace(/^0(?=\.)/, '');
}

function statLine(player: MLBPlayer, pitcher: boolean): string {
  if (pitcher) {
    const p = player.pitchingStats;
    return p ? `${rate(p.era, 2)} ERA · ${p.wins}-${p.losses} · ${p.strikeouts} K` : 'No stats';
  }
  const b = player.battingStats;
  return b ? `${rate(b.avg, 3)} · ${b.homeRuns} HR · ${rate(b.ops, 3)} OPS` : 'No stats';
}

function shortTeam(name: string | null | undefined): string {
  if (!name) return '';
  const parts = name.split(' ');
  return parts[parts.length - 1];
}

export function TeamEditor({ teamId }: { teamId: string }) {
  const navigate = useNavigate();
  const updateTeamInStore = useTeamStore((s) => s.updateTeam);
  const { clubs } = useClubs();

  const [team, setTeam] = useState<Team | null>(null);
  const [players, setPlayers] = useState<Record<number, MLBPlayer>>({});
  const [picking, setPicking] = useState<Position | null>(null);
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [starting, setStarting] = useState(false);

  // Player browser
  const [query, setQuery] = useState('');
  const [club, setClub] = useState('');
  const [sort, setSort] = useState<HitterSort | PitcherSort>('ops');
  const [results, setResults] = useState<MLBPlayer[]>([]);
  const [searching, setSearching] = useState(false);

  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const loaded = await api.getTeamById(teamId);
        if (cancelled) return;
        setTeam(loaded);
        const found = await Promise.all(
          (loaded.roster ?? []).map((slot) => api.getPlayerById(slot.mlbPlayerId).catch(() => null))
        );
        if (cancelled) return;
        setPlayers(Object.fromEntries(found.filter((p): p is MLBPlayer => !!p).map((p) => [p.mlbId, p])));
      } catch {
        toast.error('Could not load that team');
        navigate('/teams');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [teamId, navigate]);

  useEffect(() => () => {
    if (saveTimer.current) clearTimeout(saveTimer.current);
  }, []);

  /** Saves shortly after the last change; a complete lineup is validated by the server. */
  const persist = useCallback(
    (next: Team) => {
      if (saveTimer.current) clearTimeout(saveTimer.current);
      setSaveState('saving');
      saveTimer.current = setTimeout(async () => {
        const slots = next.roster.map(({ position, mlbPlayerId, battingOrder }) => ({ position, mlbPlayerId, battingOrder }));
        try {
          if (isComplete(next.roster)) {
            await api.updateTeamRoster(next.id, slots);
          } else {
            await api.saveTeamDraft(next.id, slots);
          }
          updateTeamInStore(next.id, next);
          setSaveState('saved');
        } catch (err) {
          setSaveState('error');
          toast.error((err as { message?: string })?.message || 'Could not save the lineup');
        }
      }, 350);
    },
    [updateTeamInStore]
  );

  function applyRoster(roster: RosterSlot[]) {
    if (!team) return;
    const next = { ...team, roster, rosterComplete: isComplete(roster) };
    setTeam(next);
    persist(next);
  }

  // Load the browser whenever the position, sort, club or search changes
  useEffect(() => {
    if (!picking) return;
    const pitcher = picking === 'SP';
    let cancelled = false;
    setSearching(true);
    const timer = setTimeout(async () => {
      try {
        const { players } = await api.getPlayers({
          position: picking === 'DH' ? undefined : picking,
          team: club || undefined,
          search: query.trim() || undefined,
          sort,
          order: sort === 'era' || sort === 'whip' ? 'asc' : 'desc',
          limit: 100,
        });
        if (cancelled) return;
        // DH: anyone but pitchers. Rate stats: skip tiny samples unless searching by name
        const filtered = players.filter((p) => {
          if (!pitcher && ['SP', 'RP', 'P'].includes(p.primaryPosition)) return false;
          if (query.trim()) return true;
          if (pitcher) return sort === 'wins' || (p.pitchingStats?.inningsPitched ?? 0) >= MIN_INNINGS;
          return sort === 'hr' || (p.battingStats?.atBats ?? 0) >= MIN_AT_BATS;
        });
        setResults(filtered.slice(0, 50));
      } catch {
        if (!cancelled) setResults([]);
      } finally {
        if (!cancelled) setSearching(false);
      }
    }, query ? 250 : 0);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [picking, club, sort, query]);

  function openPicker(position: Position) {
    setPicking(position);
    setQuery('');
    setSort(position === 'SP' ? 'era' : 'ops');
  }

  function choose(player: MLBPlayer) {
    if (!team || !picking) return;
    const position = picking;
    // A player can only hold one spot: moving them frees the old one
    const without = team.roster.filter((slot) => slot.position !== position && slot.mlbPlayerId !== player.mlbId);
    const previous = team.roster.find((slot) => slot.position === position);
    const battingOrder =
      position === 'SP' ? null : previous?.battingOrder ?? nextBattingOrder(without);
    setPlayers((all) => ({ ...all, [player.mlbId]: player }));
    applyRoster([...without, { position, mlbPlayerId: player.mlbId, battingOrder }]);
    setPicking(null);
  }

  function clearPosition(position: Position) {
    if (!team) return;
    applyRoster(team.roster.filter((slot) => slot.position !== position));
    setPicking(null);
  }

  function move(index: number, delta: -1 | 1) {
    if (!team) return;
    const order = lineup.map((slot) => slot.mlbPlayerId);
    const target = index + delta;
    if (target < 0 || target >= order.length) return;
    [order[index], order[target]] = [order[target], order[index]];
    applyRoster(
      team.roster.map((slot) =>
        slot.position === 'SP' ? slot : { ...slot, battingOrder: order.indexOf(slot.mlbPlayerId) + 1 || slot.battingOrder }
      )
    );
  }

  async function playComputer() {
    if (!team) return;
    setStarting(true);
    try {
      // Make sure the last change is on the server before the game snapshots it
      const slots = team.roster.map(({ position, mlbPlayerId, battingOrder }) => ({ position, mlbPlayerId, battingOrder }));
      if (saveTimer.current) clearTimeout(saveTimer.current);
      await api.updateTeamRoster(team.id, slots);
      const game = await api.createCpuGame(team.id);
      navigate(`/game/${game.id}`);
    } catch (err) {
      toast.error((err as { message?: string })?.message || 'Could not start the game');
      setStarting(false);
    }
  }

  const byPosition = useMemo(() => {
    const map: Partial<Record<Position, RosterSlot>> = {};
    for (const slot of team?.roster ?? []) map[slot.position] = slot;
    return map;
  }, [team]);

  const lineup = useMemo(
    () =>
      (team?.roster ?? [])
        .filter((slot) => slot.position !== 'SP' && slot.battingOrder !== null)
        .sort((a, b) => (a.battingOrder ?? 0) - (b.battingOrder ?? 0)),
    [team]
  );

  if (!team) {
    return (
      <div className="min-h-screen flex flex-col">
        <Header title="Loading…" showBack backTo="/teams" />
        <div className="max-w-xl w-full mx-auto px-4 py-6">
          <div className="aspect-[400/348] plate animate-pulse" />
        </div>
      </div>
    );
  }

  const filled = Object.fromEntries(
    POSITIONS.flatMap((pos) => {
      const slot = byPosition[pos];
      const name = slot && players[slot.mlbPlayerId]?.fullName;
      return name ? [[pos, name]] : slot ? [[pos, `#${slot.mlbPlayerId}`]] : [];
    })
  ) as Partial<Record<Position, string>>;
  const open = POSITIONS.filter((pos) => !byPosition[pos]).length;
  const current = picking ? byPosition[picking] : undefined;
  const currentPlayer = current ? players[current.mlbPlayerId] : undefined;
  const pitcherPick = picking === 'SP';
  const sorts: (HitterSort | PitcherSort)[] = pitcherPick ? ['era', 'wins', 'whip'] : ['ops', 'hr', 'avg'];

  return (
    <div className="min-h-screen flex flex-col">
      <Header
        title={team.name}
        showBack
        backTo="/teams"
        rightAction={
          <span
            className="font-cond font-extrabold uppercase text-sm whitespace-nowrap"
            aria-live="polite"
            data-testid="team-save-state"
          >
            {saveState === 'saving' ? 'Saving…' : saveState === 'saved' ? 'Saved ✓' : saveState === 'error' ? 'Not saved' : ''}
          </span>
        }
      />

      <main className="flex-1 max-w-xl w-full mx-auto px-4 pt-5 pb-32">
        <div className="flex items-center justify-between gap-3 mb-3">
          <p className="font-cond font-extrabold uppercase text-lg">
            {open === 0 ? (
              <span className="text-[var(--color-green-deep)]">Lineup set · ready to play</span>
            ) : (
              <span>
                {open} {open === 1 ? 'spot' : 'spots'} open · tap the field
              </span>
            )}
          </p>
        </div>

        <Field mode="picker" filled={filled} selected={picking} onSelect={openPicker} />

        {/* Batting order */}
        <section className="mt-8">
          <h2 className="text-2xl mb-3">Batting order</h2>
          {lineup.length === 0 ? (
            <p className="text-[var(--color-ink-soft)]">Hitters show up here as you add them.</p>
          ) : (
            <ol className="grid gap-2" data-testid="batting-order">
              {lineup.map((slot, index) => {
                const player = players[slot.mlbPlayerId];
                return (
                  <li
                    key={slot.mlbPlayerId}
                    className="flex items-center gap-3 bg-[var(--color-paper-light)] border-[2.5px] border-[var(--color-ink)] pl-3"
                  >
                    <span className="w-6 font-varsity text-xl text-[var(--color-pink-deep)]">{index + 1}</span>
                    <span className="w-9 font-cond font-extrabold text-sm border-2 border-[var(--color-ink)] text-center py-0.5">
                      {slot.position}
                    </span>
                    <span className="flex-1 min-w-0">
                      <span className="block font-semibold truncate">{player?.fullName ?? `Player #${slot.mlbPlayerId}`}</span>
                      {player && (
                        <span className="block text-xs text-[var(--color-ink-soft)] tabular truncate">{statLine(player, false)}</span>
                      )}
                    </span>
                    <span className="flex border-l-[2.5px] border-[var(--color-ink)]">
                      <button
                        type="button"
                        onClick={() => move(index, -1)}
                        disabled={index === 0}
                        aria-label={`Move ${player?.fullName ?? 'player'} up`}
                        className="h-12 w-11 grid place-items-center font-varsity disabled:opacity-25 hover:bg-[var(--color-yellow)]"
                      >
                        ▲
                      </button>
                      <button
                        type="button"
                        onClick={() => move(index, 1)}
                        disabled={index === lineup.length - 1}
                        aria-label={`Move ${player?.fullName ?? 'player'} down`}
                        className="h-12 w-11 grid place-items-center font-varsity border-l-2 border-[var(--color-ink)] disabled:opacity-25 hover:bg-[var(--color-yellow)]"
                      >
                        ▼
                      </button>
                    </span>
                  </li>
                );
              })}
            </ol>
          )}
        </section>
      </main>

      <div className="fixed bottom-0 inset-x-0 z-30 bg-[var(--color-paper)] border-t-[2.5px] border-[var(--color-ink)] pb-[env(safe-area-inset-bottom)]">
        <div className="max-w-xl mx-auto px-4 py-3">
          <Button
            variant="roll"
            size="lg"
            className="w-full"
            onClick={playComputer}
            disabled={!team.rosterComplete}
            isLoading={starting}
            data-testid="team-play-cpu"
          >
            {team.rosterComplete ? 'Play the computer' : `Fill ${open} more to play`}
          </Button>
        </div>
      </div>

      <Sheet
        open={picking !== null}
        onClose={() => setPicking(null)}
        labelledBy="picker-title"
        title={
          picking && (
            <div>
              <p className="font-cond font-bold uppercase text-sm tracking-wide text-[var(--color-ink-soft)]">Choose a player</p>
              <h2 id="picker-title" className="font-varsity text-2xl leading-none" style={{ textTransform: 'none' }}>
                {FIELD_SPOTS[picking].label}
              </h2>
            </div>
          )
        }
      >
        {picking && (
          <div className="grid gap-4">
            {current && (
              <div className="flex items-center gap-3 p-3 bg-[var(--color-yellow)] border-[2.5px] border-[var(--color-ink)]">
                <span className="flex-1 min-w-0">
                  <span className="block font-cond font-bold uppercase text-xs">Playing now</span>
                  <span className="block font-semibold truncate">{currentPlayer?.fullName ?? `#${current.mlbPlayerId}`}</span>
                </span>
                <Button variant="ghost" size="sm" onClick={() => clearPosition(picking)}>
                  Remove
                </Button>
              </div>
            )}

            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search by name"
              aria-label="Search players by name"
              className="w-full px-4 py-3 bg-[var(--color-paper-light)] border-[2.5px] border-[var(--color-ink)] focus:outline-none focus:shadow-[4px_4px_0_var(--color-blue)]"
            />

            <div className="flex flex-wrap gap-2 items-center">
              {sorts.map((key) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setSort(key)}
                  aria-pressed={sort === key}
                  className={`px-3 h-9 font-cond font-extrabold uppercase text-sm border-[2.5px] border-[var(--color-ink)] ${
                    sort === key ? 'bg-[var(--color-ink)] text-[var(--color-paper-light)]' : 'bg-[var(--color-paper-light)]'
                  }`}
                >
                  {SORT_LABELS[key]}
                </button>
              ))}
              <select
                value={club}
                onChange={(event) => setClub(event.target.value)}
                aria-label="Filter by club"
                className="ml-auto h-9 px-2 font-cond font-extrabold uppercase text-sm bg-[var(--color-paper-light)] border-[2.5px] border-[var(--color-ink)]"
              >
                <option value="">All clubs</option>
                {clubs.map((c) => (
                  <option key={c.id} value={c.name}>
                    {c.nickname}
                  </option>
                ))}
              </select>
            </div>

            {searching && results.length === 0 ? (
              <div className="grid gap-2">
                {Array.from({ length: 6 }, (_, i) => (
                  <div key={i} className="h-14 bg-[var(--color-paper-dark)] animate-pulse" />
                ))}
              </div>
            ) : results.length === 0 ? (
              <p className="text-[var(--color-ink-soft)]">No players match.</p>
            ) : (
              <ul className={`grid gap-2 ${searching ? 'opacity-60' : ''}`} data-testid="player-results">
                {results.map((player) => {
                  const elsewhere = team.roster.find((slot) => slot.mlbPlayerId === player.mlbId && slot.position !== picking);
                  const here = current?.mlbPlayerId === player.mlbId;
                  return (
                    <li key={player.mlbId}>
                      <button
                        type="button"
                        onClick={() => choose(player)}
                        disabled={here}
                        className="press w-full text-left flex items-center gap-3 px-3 py-2.5 bg-[var(--color-paper-light)] border-[2.5px] border-[var(--color-ink)] disabled:bg-[var(--color-yellow)]"
                        style={{ '--plate': 'var(--color-pink)', boxShadow: '3px 3px 0 var(--color-ink)' } as CSSProperties}
                      >
                        <span className="flex-1 min-w-0">
                          <span className="block font-semibold truncate">
                            {player.fullName}
                            {elsewhere && (
                              <span className="ml-2 font-cond font-extrabold text-xs uppercase text-[var(--color-blue)]">
                                now {elsewhere.position}
                              </span>
                            )}
                          </span>
                          <span className="block text-sm text-[var(--color-ink-soft)] tabular truncate">
                            {statLine(player, pitcherPick)}
                          </span>
                        </span>
                        <span className="shrink-0 font-cond font-extrabold uppercase text-sm text-right leading-tight">
                          {shortTeam(player.currentTeam)}
                          <span className="block text-xs text-[var(--color-ink-soft)]">{player.primaryPosition}</span>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        )}
      </Sheet>
    </div>
  );
}
