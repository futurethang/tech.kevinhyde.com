// Vercel Function: every /api/* request is rewritten here (see vercel.json)
// and handled by the Express app, bundled from ../backend at build time.
export { default } from '../../backend/dist/app.js';
