/**
 * The ballpark, printed: halftone grass, a dirt infield, ink base paths.
 *
 * - Picker mode: every position is a tappable token; tap one to choose who
 *   plays there. Filled positions show the player's last name.
 * - Game mode: shows the runners on base and who is at the plate.
 */

import type { Position } from '../../types';

export const FIELD_SPOTS: Record<Position, { x: number; y: number; label: string }> = {
  C: { x: 200, y: 382, label: 'Catcher' },
  '1B': { x: 296, y: 266, label: 'First base' },
  '2B': { x: 254, y: 194, label: 'Second base' },
  SS: { x: 146, y: 194, label: 'Shortstop' },
  '3B': { x: 104, y: 266, label: 'Third base' },
  LF: { x: 80, y: 140, label: 'Left field' },
  CF: { x: 200, y: 92, label: 'Center field' },
  RF: { x: 320, y: 140, label: 'Right field' },
  SP: { x: 200, y: 282, label: 'Pitcher' },
  DH: { x: 356, y: 382, label: 'Designated hitter' },
};

const HOME = { x: 200, y: 350 };
const FIRST = { x: 271, y: 279 };
const SECOND = { x: 200, y: 208 };
const THIRD = { x: 129, y: 279 };

interface FieldProps {
  mode: 'picker' | 'game';
  /** Picker: last names by position */
  filled?: Partial<Record<Position, string>>;
  selected?: Position | null;
  onSelect?: (position: Position) => void;
  /** Game: runners on first, second, third */
  bases?: [boolean, boolean, boolean];
  /** Game: ink for the runners (batting side) */
  runnerColor?: string;
  /** Game: short label for the batter, e.g. a last name */
  batter?: string;
  className?: string;
}

function lastName(name: string): string {
  const parts = name.trim().split(/\s+/);
  const last = parts.length > 1 && /^(jr\.?|sr\.?|ii|iii|iv)$/i.test(parts[parts.length - 1])
    ? parts[parts.length - 2]
    : parts[parts.length - 1];
  return last.length > 11 ? `${last.slice(0, 10)}.` : last;
}

export function Field({
  mode,
  filled = {},
  selected = null,
  onSelect,
  bases = [false, false, false],
  runnerColor = 'var(--color-pink)',
  batter,
  className = '',
}: FieldProps) {
  const positions = Object.keys(FIELD_SPOTS) as Position[];

  return (
    <svg
      viewBox="0 62 400 376"
      className={`w-full h-auto select-none ${className}`}
      role={mode === 'picker' ? 'group' : 'img'}
      aria-label={mode === 'picker' ? 'Field: choose a position' : 'Field'}
    >
      <defs>
        <pattern id="grass-dots" width="7" height="7" patternUnits="userSpaceOnUse">
          <circle cx="3.5" cy="3.5" r="1.6" fill="#00804a" />
        </pattern>
        <pattern id="dirt-dots" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <circle cx="3" cy="3" r="1.3" fill="#ff6c2f" />
        </pattern>
      </defs>

      {/* Off-register shadow of the whole park */}
      <path d="M200 350 L10 160 A 269 269 0 0 1 390 160 Z" fill="var(--color-blue)" transform="translate(6 6)" />
      {/* Outfield grass */}
      <path d="M200 350 L10 160 A 269 269 0 0 1 390 160 Z" fill="var(--color-green)" stroke="var(--color-ink)" strokeWidth="3" />
      <path d="M200 350 L10 160 A 269 269 0 0 1 390 160 Z" fill="url(#grass-dots)" opacity="0.55" />
      {/* Warning track */}
      <path d="M28 160 A 251 251 0 0 1 372 160" fill="none" stroke="var(--color-paper)" strokeWidth="3" strokeDasharray="2 7" />

      {/* Infield dirt */}
      <circle cx="200" cy="268" r="98" fill="var(--color-paper-light)" stroke="var(--color-ink)" strokeWidth="2.5" />
      <circle cx="200" cy="268" r="98" fill="url(#dirt-dots)" opacity="0.7" />
      {/* Infield grass */}
      <polygon
        points="200,232 241,279 200,322 159,279"
        fill="var(--color-green)"
        stroke="var(--color-ink)"
        strokeWidth="2"
      />
      {/* Home plate dirt */}
      <circle cx={HOME.x} cy={HOME.y} r="22" fill="var(--color-paper-light)" stroke="var(--color-ink)" strokeWidth="2.5" />
      <circle cx={HOME.x} cy={HOME.y} r="22" fill="url(#dirt-dots)" opacity="0.7" />

      {/* Base paths and foul lines */}
      <polyline
        points={`${HOME.x},${HOME.y} ${FIRST.x},${FIRST.y} ${SECOND.x},${SECOND.y} ${THIRD.x},${THIRD.y} ${HOME.x},${HOME.y}`}
        fill="none"
        stroke="var(--color-ink)"
        strokeWidth="3"
      />
      <line x1={FIRST.x} y1={FIRST.y} x2="390" y2="160" stroke="var(--color-paper-light)" strokeWidth="3" />
      <line x1={THIRD.x} y1={THIRD.y} x2="10" y2="160" stroke="var(--color-paper-light)" strokeWidth="3" />

      {/* Bases */}
      {[FIRST, SECOND, THIRD].map((base, i) => (
        <g key={i} transform={`translate(${base.x} ${base.y}) rotate(45)`}>
          <rect x="-9" y="-9" width="18" height="18" fill="var(--color-paper-light)" stroke="var(--color-ink)" strokeWidth="3" />
        </g>
      ))}
      <polygon
        points={`${HOME.x - 9},${HOME.y - 6} ${HOME.x + 9},${HOME.y - 6} ${HOME.x + 9},${HOME.y + 3} ${HOME.x},${HOME.y + 11} ${HOME.x - 9},${HOME.y + 3}`}
        fill="var(--color-paper-light)"
        stroke="var(--color-ink)"
        strokeWidth="3"
      />
      {/* Mound */}
      <circle cx="200" cy="279" r="11" fill="var(--color-paper-light)" stroke="var(--color-ink)" strokeWidth="2.5" />

      {mode === 'game' && (
        <g data-testid="field-runners">
          {[FIRST, SECOND, THIRD].map((base, i) =>
            bases[i] ? (
              <g key={i} className="animate-run-in" style={{ transformOrigin: `${base.x}px ${base.y - 16}px` }}>
                <circle cx={base.x + 3} cy={base.y - 13} r="13" fill="var(--color-ink)" />
                <circle cx={base.x} cy={base.y - 16} r="13" fill={runnerColor} stroke="var(--color-ink)" strokeWidth="3" />
              </g>
            ) : null
          )}
          {batter && (
            <g>
              <rect x={HOME.x - 58} y={HOME.y + 22} width="116" height="26" fill="var(--color-ink)" transform="translate(3 3)" />
              <rect
                x={HOME.x - 58}
                y={HOME.y + 22}
                width="116"
                height="26"
                fill="var(--color-yellow)"
                stroke="var(--color-ink)"
                strokeWidth="2.5"
              />
              <text
                x={HOME.x}
                y={HOME.y + 40}
                textAnchor="middle"
                fontFamily="var(--font-cond)"
                fontWeight="800"
                fontSize="15"
                fill="var(--color-ink)"
                style={{ textTransform: 'uppercase' }}
              >
                {lastName(batter)}
              </text>
            </g>
          )}
        </g>
      )}

      {mode === 'picker' &&
        positions.map((position) => {
          const spot = FIELD_SPOTS[position];
          const name = filled[position];
          const isSelected = selected === position;
          const fill = isSelected ? 'var(--color-pink)' : name ? 'var(--color-yellow)' : 'var(--color-paper-light)';
          return (
            <g
              key={position}
              role="button"
              tabIndex={0}
              aria-label={`${spot.label}${name ? `: ${name}` : ', empty'}`}
              aria-pressed={isSelected}
              data-testid={`field-pos-${position}`}
              className="cursor-pointer outline-none [&:focus-visible>circle:nth-child(2)]:stroke-[var(--color-blue)]"
              onClick={() => onSelect?.(position)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault();
                  onSelect?.(position);
                }
              }}
            >
              <circle cx={spot.x + 3.5} cy={spot.y + 3.5} r="21" fill={isSelected ? 'var(--color-blue)' : 'var(--color-ink)'} />
              <circle cx={spot.x} cy={spot.y} r="21" fill={fill} stroke="var(--color-ink)" strokeWidth="3" />
              <text
                x={spot.x}
                y={spot.y + 6}
                textAnchor="middle"
                fontFamily="var(--font-cond)"
                fontWeight="800"
                fontSize="17"
                fill="var(--color-ink)"
              >
                {position}
              </text>
              {name ? (
                <g>
                  <rect
                    x={spot.x - 41}
                    y={spot.y + 23}
                    width="82"
                    height="19"
                    fill="var(--color-paper-light)"
                    stroke="var(--color-ink)"
                    strokeWidth="2"
                  />
                  <text
                    x={spot.x}
                    y={spot.y + 37}
                    textAnchor="middle"
                    fontFamily="var(--font-cond)"
                    fontWeight="700"
                    fontSize="13"
                    fill="var(--color-ink)"
                    style={{ textTransform: 'uppercase' }}
                  >
                    {lastName(name)}
                  </text>
                </g>
              ) : (
                <text
                  x={spot.x}
                  y={spot.y + 37}
                  textAnchor="middle"
                  fontFamily="var(--font-cond)"
                  fontWeight="700"
                  fontSize="12"
                  fill={spot.y > 300 ? 'var(--color-ink-soft)' : 'var(--color-paper-light)'}
                  style={{ textTransform: 'uppercase', letterSpacing: '0.06em' }}
                >
                  + add
                </text>
              )}
            </g>
          );
        })}
    </svg>
  );
}
