import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { dessinDe, SCENES_BRUIT, SCENES_DESSINEES } from '@partyhub/games';

it('chaque dessin de scène correspond à une scène et à un fichier', () => {
  const ids = new Set(SCENES_BRUIT.map((s) => s.id));
  for (const id of SCENES_DESSINEES) {
    expect(ids.has(id), id).toBe(true);
    expect(existsSync(join(__dirname, '../../public', dessinDe(id)!)), id).toBe(true);
  }
  expect(dessinDe('inconnue')).toBeNull();
});
