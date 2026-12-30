import { describe, expect, it } from 'vitest';
import { PROGRAMME_MAX, type CatalogGame } from '@partyhub/shared';
import { auHasard, basculer } from '../catalog/bordel.js';
import { championshipPill } from '../components/Championship.js';

const jeu = (id: string, minPlayers = 2, listed = true) =>
  ({ id, minPlayers, maxPlayers: 8, enabled: true, listed }) as CatalogGame;

describe('grand bordel', () => {
  it('garde l’ordre des choix, retire au second appui, et s’arrête au maximum', () => {
    expect(basculer(['a', 'b'], 'c')).toEqual(['a', 'b', 'c']);
    expect(basculer(['a', 'b', 'c'], 'a')).toEqual(['b', 'c']);
    const plein = Array.from({ length: PROGRAMME_MAX }, (_, i) => `j${i}`);
    expect(basculer(plein, 'de-trop')).toEqual(plein);
  });

  it('tire au hasard des jeux jouables, sans doublon', () => {
    const jeux = [jeu('a'), jeu('b'), jeu('c'), jeu('trop', 6), jeu('cache', 2, false), jeu('outils')];
    expect(auHasard(jeux, 5, 4).sort()).toEqual(['a', 'b', 'c']);
  });

  it('annonce le jeu en cours et les points doublés', () => {
    const lobby = (double: boolean) =>
      ({
        evening: { played: 1, next: [], programme: { jeux: [{}, {}, {}], rang: 2, double, suiteA: null } },
      }) as unknown as Parameters<typeof championshipPill>[0];
    expect(championshipPill(lobby(false))).toBe('Grand bordel : jeu 3 sur 3');
    expect(championshipPill(lobby(true))).toContain('points doublés');
  });
});
