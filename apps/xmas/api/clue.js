// GET /api/clue?slug=<team slug>
// The only thing a team page ever calls. Returns that one team's clue.
import { PLACEHOLDER } from '../xmas.config.mjs';
import { preflight, send, query, teamBySlug, loadTeam, checkKey, authFailure, fail } from './_lib.js';

export default async function handler(req, res) {
  if (preflight(req, res, 'GET')) return;
  if (req.method !== 'GET') return send(res, 405, { error: 'GET only.' });

  const q = query(req);
  const entry = teamBySlug(q.get('slug') || '');
  if (!entry) return send(res, 404, { error: 'No such page.' });

  try {
    // Preview shows the real clue while it is unpublished, but only to the editor.
    let preview = false;
    if (q.get('preview') === '1') {
      const result = await checkKey(req);
      if (result !== 'ok') return authFailure(res, result);
      preview = true;
    }

    const record = await loadTeam(entry.team);
    if (!record.published && !preview) {
      return send(res, 200, {
        team: entry.team,
        title: '',
        body: PLACEHOLDER,
        photo: null,
        effect: record.effect,
        published: false,
      });
    }
    return send(res, 200, {
      team: entry.team,
      title: record.title,
      body: record.body || (preview ? '(No clue text yet.)' : PLACEHOLDER),
      photo: record.photo,
      effect: record.effect,
      published: record.published,
    });
  } catch (err) {
    return fail(res, err);
  }
}
