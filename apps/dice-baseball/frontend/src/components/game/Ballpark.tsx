/**
 * The stage every show plays on: the linescore, the crowd meter and the field
 * with the dice, the stamp and the bumper on top. Shared by the game and the
 * FX Lab, so what you audition is what you play.
 *
 * Tapping the field skips the rest of a show (GAME-FEEL R1).
 */

import type { GameState } from '../../types';
import { useShowStore } from '../../fx/showStore';
import { Field, Linescore } from '../riso';
import { DiceStage } from './DiceReel';
import { FieldFx } from './FieldFx';
import { CrowdMeter, InningBumper, OutcomeStamp, TensionBanner } from './ShowLayer';

interface BallparkProps {
  state: GameState | null;
  visitorName: string;
  homeName: string;
  /** The viewer's team is at bat (the tension banner speaks to them) */
  viewerBatting: boolean;
  /** Name on the batter's box when no play is running */
  batterName?: string;
}

const INK = ['var(--color-blue)', 'var(--color-pink)'] as const;

export function Ballpark({ state, visitorName, homeName, viewerBatting, batterName }: BallparkProps) {
  const current = useShowStore((s) => s.current);
  const phase = useShowStore((s) => s.phase);

  return (
    <>
      {state && <Linescore state={state} visitorName={visitorName} homeName={homeName} live />}
      <CrowdMeter />
      <div
        className="@container relative mt-3"
        onPointerDown={() => {
          if (phase === 'stop' || phase === 'reveal' || phase === 'bumper') useShowStore.getState().skip();
        }}
        data-testid="game-field"
      >
        <Field
          mode="game"
          bases={state?.bases ?? [false, false, false]}
          runnerColor={INK[state?.isTopOfInning ? 0 : 1]}
          batter={current ? undefined : batterName}
        >
          {current && <FieldFx key={current.id} show={current} runnerColor={INK[current.battingSide]} />}
        </Field>
        <TensionBanner viewerBatting={viewerBatting} />
        <OutcomeStamp />
        <DiceStage />
        <InningBumper />
      </div>
    </>
  );
}
