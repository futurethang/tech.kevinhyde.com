/** Where each position stands on the printed field (SVG units). */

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
