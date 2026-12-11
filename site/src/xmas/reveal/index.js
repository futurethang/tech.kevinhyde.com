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
