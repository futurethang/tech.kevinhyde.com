import steam from './steam.js';
import frost from './frost.js';
import scratch from './scratch.js';
import candle from './candle.js';

export const EFFECTS = { steam, frost, scratch, candle };

// Colours of the page underneath each cover. The CSS in team.css uses the same values.
export const THEMES = {
  steam: { bg: '#10242b', ink: '#fff3d6' },
  frost: { bg: '#0c1d33', ink: '#eaf6ff' },
  scratch: { bg: '#fbf6e9', ink: '#1d2a24' },
  candle: { bg: '#f1e3bf', ink: '#4a2a12' },
};

// Christmas lights outside the two windows. The shaders bloom these through
// fog and ice and bend them in water; team.js paints the same ones into the
// page background so that cleared glass shows exactly what the water showed.
// x, y: position (0..1 from the top left), r: radius in px, w: strength.
export const LIGHTS = [
  { x: 0.16, y: 0.12, r: 46, w: 0.5, color: '#ff5a3c' },
  { x: 0.80, y: 0.08, r: 60, w: 0.45, color: '#ffc45a' },
  { x: 0.52, y: 0.27, r: 36, w: 0.4, color: '#5fe08a' },
  { x: 0.93, y: 0.44, r: 52, w: 0.45, color: '#ff6a4a' },
  { x: 0.07, y: 0.60, r: 56, w: 0.4, color: '#ffd070' },
  { x: 0.42, y: 0.78, r: 44, w: 0.4, color: '#58b8ff' },
  { x: 0.84, y: 0.84, r: 62, w: 0.45, color: '#ff5a3c' },
  { x: 0.22, y: 0.94, r: 40, w: 0.4, color: '#5fe08a' },
];
