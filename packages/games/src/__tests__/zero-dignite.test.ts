import { describe, expect, it } from 'vitest';
import type { GameContext, PlayerRef } from '@partyhub/shared';
import { EPREUVES, zeroDignite as jeu, type DigniteState, type Epreuve } from '../zero-dignite/module.js';

function bench(n: number, seed = 1, connected?: string[]) {
  const players: PlayerRef[] = Array.from({ length: n }, (_, i) => ({ id: `p${i}`, name: `Joueur ${i}` }));
  let now = 1_000_000;
  let value = seed;
  let at = Infinity;
  const ctx: GameContext = {
    now: () => now,
    schedule: (_key, delay) => void (at = now + delay),
    cancel: () => void (at = Infinity),
    random: () => (value = (value * 16807) % 2147483647) / 2147483647,
    connectedPlayerIds: () => connected ?? players.map((p) => p.id),
  };
  const tick = (s: DigniteState) => {
    now = at;
    at = Infinity;
    return jeu.onTimer(s, 'suite', ctx);
  };
  const must = (s: DigniteState, id: string, type: string, payload: unknown = {}) => {
    const res = jeu.handleAction(
      s,
      players.find((p) => p.id === id)!,
      type,
      payload,
      ctx,
    );
    if (!res.ok) throw new Error(res.error);
    return res.state;
  };
  const start = jeu.start(jeu.initialize({ manches: 10 }, players, ctx), ctx);
  if (!start.ok) throw new Error(start.error);
  /** Avance jusqu’à l’épreuve voulue, règle déjà lue. */
  const until = (epreuve: Epreuve) => {
    let s = start.state;
    while (s.epreuve !== epreuve || s.phase === 'annonce') s = tick(s);
    return s;
  };
  return { players, ctx, tick, must, until, state: start.state };
}

describe('Zéro Dignité', () => {
  it('demande au moins trois joueurs', () => {
    const { ctx, players } = bench(3);
    expect(jeu.start(jeu.initialize({ manches: 10 }, players.slice(0, 2), ctx), ctx).ok).toBe(false);
  });

  it.each([3, 4, 6, 10])('va jusqu’au bout à %i joueurs, avec les cinq épreuves', (n) => {
    const { ctx, players, must, tick, state } = bench(n, 7 + n);
    let s = state;
    const seen: string[] = [];
    for (let i = 0; i < 600 && !jeu.isFinished(s); i++) {
      if (s.phase === 'annonce') seen.push(s.epreuve);
      const move = players
        .map((p) => ({ p, m: jeu.suggest!(s, p.id, ctx.random, ctx.now()) }))
        .find((x) => x.m !== null);
      s = move ? must(s, move.p.id, move.m!.type, move.m!.payload) : tick(s);
    }
    expect(s.phase).toBe('final');
    expect(new Set(seen.slice(0, 5))).toEqual(new Set(EPREUVES));
    expect(seen).toHaveLength(10);
    expect(seen.some((e, i) => e === seen[i + 1])).toBe(false);
    expect(Math.max(...Object.values(s.points))).toBeGreaterThan(0);
  });

  it('se termine même si personne ne touche son téléphone, sans distribuer de points', () => {
    const { tick, state } = bench(4, 3);
    let s = state;
    for (let i = 0; i < 100 && !jeu.isFinished(s); i++) s = tick(s);
    expect(s.phase).toBe('final');
    expect(Object.values(s.points)).toEqual([0, 0, 0, 0]);
  });

  it('aveu : seul le total sort, jamais qui a dit quoi', () => {
    const { must, until, players } = bench(4, 5);
    let s = until('aveu');
    s = must(s, 'p0', 'choix', { choix: 'oui' });
    s = must(s, 'p1', 'choix', { choix: 'non' });
    s = must(s, 'p2', 'choix', { choix: 'joker' });
    s = must(s, 'p3', 'choix', { choix: 'oui' });
    const leak = (viewer: string) =>
      JSON.stringify([jeu.getPublicState(s), jeu.getHostState(s), jeu.getPlayerState(s, viewer)]);
    expect(leak('p1')).not.toMatch(/"oui"|"joker"/);
    for (const [i, pari] of ['2', '3', '0', '2'].entries()) s = must(s, `p${i}`, 'pari', { choix: pari });
    expect(s.phase).toBe('revele');
    expect(s.gains).toEqual({ p0: 300, p1: 100, p3: 300 });
    expect(leak('p1')).not.toMatch(/"oui"|"joker"/);
    expect((jeu.getPublicState(s) as { verdict: string }).verdict).toContain('2 « oui » sur 3');
    expect(players).toHaveLength(4);
  });

  it('enchère : le moins cher y passe, et peut refuser sans rien perdre', () => {
    const { must, until } = bench(3, 9);
    let s = until('enchere');
    s = must(s, 'p0', 'choix', { choix: '300' });
    s = must(s, 'p1', 'choix', { choix: '100' });
    s = must(s, 'p2', 'choix', { choix: 'non' });
    expect([s.phase, s.sujet]).toEqual(['scene', 'p1']);
    expect(() => must(s, 'p0', 'fini')).toThrow();
    expect(must(s, 'p1', 'refus').points).toEqual(s.points);
    s = must(s, 'p1', 'fini');
    s = must(s, 'p0', 'choix', { choix: 'oui' });
    s = must(s, 'p2', 'choix', { choix: 'non' });
    expect(s.gains).toEqual({ p1: 100 });
  });

  it('mytho : la vérité reste secrète jusqu’au vote', () => {
    const { must, until } = bench(3, 11);
    let s = until('mytho');
    const [a, b] = ['p0', 'p1', 'p2'].filter((id) => id !== s.sujet) as [string, string];
    const conteur = s.sujet;
    expect(() => must(s, conteur, 'fini')).toThrow();
    s = must(s, conteur, 'secret', { choix: 'mytho' });
    s = must(s, conteur, 'fini');
    expect(JSON.stringify(jeu.getPlayerState(s, a))).not.toContain('mytho');
    s = must(s, a, 'choix', { choix: 'vrai' });
    s = must(s, b, 'choix', { choix: 'mytho' });
    expect(s.gains).toEqual({ [conteur]: 150, [b]: 150 });
  });

  it('vanne : anonyme pendant le choix de la cible', () => {
    const { must, until } = bench(3, 13);
    let s = until('vanne');
    const attaquants = ['p0', 'p1', 'p2'].filter((id) => id !== s.sujet);
    for (const id of attaquants) s = must(s, id, 'choix', { choix: '0' });
    const pub = jeu.getPublicState(s) as { options: Array<{ id: string; text: string; auteur: string | null }> };
    expect(pub.options).toHaveLength(2);
    expect(pub.options.every((o) => o.auteur === null && !o.text.includes('{nom}'))).toBe(true);
    s = must(s, s.sujet, 'choix', { choix: '1' });
    expect(Object.values(s.gains).sort()).toEqual([100, 300]);
  });
});
