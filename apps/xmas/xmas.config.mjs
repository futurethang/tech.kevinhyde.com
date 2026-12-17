// Single source of truth for the Christmas escape room.
//
// Read at BUILD time by the Astro pages (site/src/pages/xmas) and at RUN time
// by the Vercel API (apps/xmas/api). It must never be imported from code that
// runs in the browser: team pages are not allowed to learn each other's slugs.
//
// The slugs and the edit path are printed on QR cards. DO NOT CHANGE THEM.

export const TEAMS = [
  { team: 'A', slug: 'a-tpu4cq' },
  { team: 'B', slug: 'b-u4pg84' },
  { team: 'C', slug: 'c-p3v8m2' },
  { team: 'D', slug: 'd-jn225b' },
];

// The editor lives at /xmas/<EDIT_PATH>/edit
export const EDIT_PATH = 'p6qnsp3sp239tgzj75b8dyqd';

// Where the pages are served (GitHub Pages).
export const SITE_ORIGIN = 'https://tech.kevinhyde.com';

// Where the clue API is served (the Vercel project whose root is apps/xmas).
// This is the one line to change if the Vercel project gets a different
// domain. Changing it does not affect the printed QR codes.
export const API_BASE = 'https://kh-xmas-clues.vercel.app';

export const EFFECTS = ['steam', 'frost', 'scratch', 'candle'];

// Each team's page always uses its own effect (set in game.mjs): A misty
// window, B frosty pane, C scratch-off, D lemon-juice paper and flame.
import { REVEAL } from './game.mjs';
export const DEFAULT_EFFECT = Object.fromEntries(Object.entries(REVEAL).map(([team, r]) => [team, r.fx]));

export const PLACEHOLDER = 'The elves are still writing this clue.';
