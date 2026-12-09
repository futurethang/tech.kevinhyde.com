import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { CUE_IDS } from '../audio/cueIds';
import { RECIPES } from '../audio/cues';
import { CUE_SHEET } from '../audio/cueSheet';

const doc = readFileSync(fileURLToPath(new URL('../../../../docs/SOUND-CUE-SHEET.md', import.meta.url)), 'utf8');

describe('sound cue sheet', () => {
  it('every cue has a placeholder recipe and a brief', () => {
    for (const id of CUE_IDS) {
      expect(RECIPES[id], id).toBeDefined();
      expect(CUE_SHEET[id]?.prompt, id).toBeTruthy();
    }
  });

  it('docs/SOUND-CUE-SHEET.md lists every cue with its current prompt', () => {
    for (const id of CUE_IDS) {
      expect(doc, id).toContain(`### \`${id}\``);
      expect(doc, id).toContain(CUE_SHEET[id].prompt);
    }
  });
});
