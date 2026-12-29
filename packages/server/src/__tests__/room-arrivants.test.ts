import { describe, expect, it, vi } from 'vitest';
import { cinemaInteractif, bruitages, setMediasWeb } from '@partyhub/games';
import type { GameModule } from '@partyhub/shared';
import { Room, type RoomEnv } from '../rooms/room.js';

/** Arriver pendant une partie : on joue tout de suite si le jeu le permet, sinon dès la partie suivante. */
function salle(jeu: GameModule, noms: string[]) {
  setMediasWeb(null);
  const logger = { info: vi.fn(), debug: vi.fn(), warn: vi.fn(), error: vi.fn() };
  const env: RoomEnv = {
    now: () => Date.now(),
    random: () => 0.5,
    logger: logger as unknown as RoomEnv['logger'],
    maxPlayers: () => 12,
    graceMs: () => 60_000,
    notice: () => ({ goal: '', steps: [], tips: [] }),
  };
  const room = new Room('ABCDE', jeu, env, { onChange() {}, onGameStarted() {}, onGameEnded() {} });
  noms.forEach((n, i) => room.join(n, undefined, `s${i}`));
  expect(room.start()).toEqual({ ok: true });
  const entrer = (nom: string) => {
    const r = room.join(nom, undefined, `s-${nom}`);
    if (!r.ok) throw new Error(r.error);
    return r;
  };
  return { room, entrer };
}
const noms = (room: Room) =>
  (room.hostView().game!.public as { ranking: Array<{ name: string }> }).ranking.map((r) => r.name);

describe('arrivée en cours de partie', () => {
  it('entre tout de suite dans un jeu qui accueille', () => {
    const { room, entrer } = salle(cinemaInteractif as GameModule, ['Ana', 'Bob']);
    const { playerId } = entrer('Zoé');
    expect(noms(room)).toContain('Zoé');
    expect(room.playerView(playerId)!.game!.player).not.toBeNull();
    expect(room.hostView().lobby.players.some((p) => p.attend)).toBe(false);
    room.destroy();
  });

  it('attend sinon, sans bloquer la manche ni pouvoir jouer, puis joue la partie suivante', () => {
    const { room, entrer } = salle(bruitages as GameModule, ['Ana', 'Bob', 'Cid']);
    const { playerId, token } = entrer('Zoé');
    expect(noms(room)).not.toContain('Zoé');
    const vue = room.playerView(playerId)!;
    expect(vue.game!.player).toBeNull();
    expect(vue.lobby.players.find((p) => p.id === playerId)!.attend).toBe(true);
    expect(room.handleAction(playerId, 'c1', 'pret', {})).toMatchObject({
      ok: false,
      error: expect.stringMatching(/prochaine/),
    });
    // Les trois joueurs ont fini : la manche avance sans attendre le retardataire.
    for (const p of [...room.players.values()].filter((x) => x.id !== playerId))
      room.handleAction(p.id, `c-${p.id}`, 'pret', {});
    expect((room.hostView().game!.public as { phase: string }).phase).not.toBe('studio');
    // Un téléphone rechargé retrouve la même place d’attente.
    expect(room.join('Zoé', token, 's-bis')).toMatchObject({ ok: true, playerId });
    room.end();
    expect(room.replay()).toEqual({ ok: true });
    expect(room.start()).toEqual({ ok: true });
    expect(noms(room)).toContain('Zoé');
    expect(room.hostView().lobby.players.some((p) => p.attend)).toBe(false);
    room.destroy();
  });

  it('un retardataire qui repart ne touche pas à la partie', () => {
    const { room, entrer } = salle(bruitages as GameModule, ['Ana', 'Bob', 'Cid']);
    const { playerId } = entrer('Zoé');
    const avant = room.hostView().game!.public;
    room.leave(playerId);
    expect(room.players.size).toBe(3);
    expect(room.hostView().game!.public).toEqual(avant);
    room.destroy();
  });
});
