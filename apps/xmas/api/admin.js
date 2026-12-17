// The editor's API. Every request must carry the passphrase.
//   GET /api/admin            -> all four teams, with their page URLs
//   PUT /api/admin?team=A     -> save one team's clue
//   PUT /api/admin?game=1     -> change fields of the game plan:
//                                { set: { "A.password": "SNOW", ... } }
import { TEAMS, SITE_ORIGIN, EFFECTS } from '../xmas.config.mjs';
import {
  preflight, send, query, readJson, checkKey, authFailure, fail,
  teamByLetter, loadTeam, saveTeam, loadGame, saveGame, isEffect, MAX_TITLE, MAX_BODY, MAX_PHOTO,
} from './_lib.js';
import { applyChanges } from '../game.mjs';

const PHOTO = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;

export default async function handler(req, res) {
  if (preflight(req, res, 'GET, PUT')) return;

  try {
    const result = await checkKey(req);
    if (result !== 'ok') return authFailure(res, result);

    if (req.method === 'GET') {
      const teams = await Promise.all(
        TEAMS.map(async ({ team, slug }) => ({
          team,
          slug,
          url: `${SITE_ORIGIN}/xmas/${slug}`,
          ...(await loadTeam(team)),
        })),
      );
      return send(res, 200, { teams, effects: EFFECTS, game: await loadGame() });
    }

    if (req.method === 'PUT' && query(req).get('game') === '1') {
      let input;
      try { input = await readJson(req); } catch { return send(res, 400, { error: 'Could not read the request.' }); }
      // Each save names only the fields it changes, so two phones editing
      // different steps do not overwrite each other.
      const game = await loadGame();
      const problem = applyChanges(game, input.set);
      if (problem) return send(res, 400, { error: problem });
      return send(res, 200, { ok: true, game: await saveGame(game) });
    }

    if (req.method === 'PUT') {
      const entry = teamByLetter(query(req).get('team') || '');
      if (!entry) return send(res, 404, { error: 'No such team.' });

      let input;
      try { input = await readJson(req); } catch { return send(res, 400, { error: 'Could not read the request.' }); }

      const title = String(input.title ?? '').trim();
      const body = String(input.body ?? '').replace(/\r\n?/g, '\n').trimEnd();
      if (title.length > MAX_TITLE) return send(res, 400, { error: `Title is over ${MAX_TITLE} characters.` });
      if (body.length > MAX_BODY) return send(res, 400, { error: `Clue is over ${MAX_BODY} characters.` });
      if (!isEffect(input.effect)) return send(res, 400, { error: 'Unknown effect.' });

      let photo; // undefined = leave the stored photo alone
      if (input.photo === null) photo = null;
      else if (typeof input.photo === 'string') {
        if (input.photo.length > MAX_PHOTO) return send(res, 413, { error: 'Photo is too large.' });
        if (!PHOTO.test(input.photo)) return send(res, 400, { error: 'Photo is not an image.' });
        photo = input.photo;
      }

      const saved = await saveTeam(entry.team, { title, body, effect: input.effect, published: input.published === true }, photo);
      return send(res, 200, { ok: true, team: entry.team, ...saved });
    }

    return send(res, 405, { error: 'GET or PUT only.' });
  } catch (err) {
    return fail(res, err);
  }
}
