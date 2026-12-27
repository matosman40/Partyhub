import { afterEach, describe, expect, it } from 'vitest';
import { findGame } from '@partyhub/games';
import type { GameModule } from '@partyhub/shared';
import { allGames, resolveGame, setCustomGames, sourceOf } from '../games-registry.js';

/** Ancien paquet d'un jeu, tel qu'il reste installé après la mise à jour de l'application. */
function ancien(id: string): GameModule {
  const game = findGame(id)!;
  return { ...game, manifest: { ...game.manifest, version: '0.0.1' } };
}

describe('jeux devenus intégrés', () => {
  afterEach(() => {
    setCustomGames('code', []);
    setCustomGames('packages', []);
  });

  it.each([
    ['code', 'karaoke'],
    ['packages', 'humour-noir'],
  ] as const)('un ancien paquet (%s) ne masque pas le jeu intégré « %s » et ne le double pas', (source, id) => {
    setCustomGames(source, [ancien(id)]);
    expect(resolveGame(id)).toBe(findGame(id));
    expect(sourceOf(id)).toBe('builtin');
    expect(allGames().filter((game) => game.manifest.id === id)).toEqual([findGame(id)]);
  });

  it('un jeu migré vers le magasin reste servi par son paquet de code', () => {
    const paquet = ancien('reflexe');
    setCustomGames('code', [paquet]);
    expect(resolveGame('reflexe')).toBe(paquet);
    expect(sourceOf('reflexe')).toBe('code');
  });
});
