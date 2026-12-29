import { describe, expect, it, vi } from 'vitest';
import { enqueteImpossible, grandDoublage, sonsImpossibles } from '@partyhub/games';
import type { GameModule } from '@partyhub/shared';
import { Room, type RoomEnv } from '../rooms/room.js';

function demarrer(jeu: GameModule<never>) {
  const logger = { info: vi.fn(), debug: vi.fn(), warn: vi.fn(), error: vi.fn() };
  const env: RoomEnv = {
    now: () => Date.now(),
    random: () => 0.5,
    logger: logger as unknown as RoomEnv['logger'],
    maxPlayers: () => 12,
    graceMs: () => 60_000,
    notice: () => ({ goal: '', steps: [], tips: [] }),
  };
  const room = new Room('ABCDE', jeu as never, env, { onChange() {}, onGameStarted() {}, onGameEnded() {} });
  ['Ana', 'Bob', 'Cléo'].forEach((n, i) => room.join(n, undefined, `s${i}`));
  expect(room.start()).toEqual({ ok: true });
  return room;
}

describe('Ce que voit la TV dans le téléphone', () => {
  it('reçoit les sons des joueurs dans les jeux de voix', () => {
    for (const jeu of [grandDoublage, sonsImpossibles]) {
      const vue = demarrer(jeu as never).observerView();
      expect(vue.game, jeu.id).toHaveProperty('host');
    }
  });

  it('ne reçoit jamais l’état secret de l’hôte dans les autres jeux', () => {
    expect(demarrer(enqueteImpossible as never).observerView().game).not.toHaveProperty('host');
  });
});
