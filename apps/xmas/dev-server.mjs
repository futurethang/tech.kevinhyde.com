// Local stand-in for Vercel: serves the two API routes on :3939.
//
//   XMAS_EDIT_KEY=test XMAS_DEV_MEMORY=1 node apps/xmas/dev-server.mjs
//
// XMAS_DEV_MEMORY=1 keeps clues in memory instead of Redis. Leave it off and
// set KV_REST_API_URL / KV_REST_API_TOKEN to talk to the real store.
import http from 'node:http';
import clue from './api/clue.js';
import admin from './api/admin.js';

const routes = { '/api/clue': clue, '/api/admin': admin };
const port = Number(process.env.PORT) || 3939;

http
  .createServer((req, res) => {
    const handler = routes[new URL(req.url, 'http://x').pathname];
    if (!handler) {
      res.statusCode = 404;
      return res.end('not found');
    }
    handler(req, res);
  })
  .listen(port, () => console.log(`xmas API on http://localhost:${port}`));
