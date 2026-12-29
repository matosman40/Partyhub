import { beforeEach, describe, expect, it } from 'vitest';
import type { GameContext, PlayerRef } from '@partyhub/shared';
import { forgetDrawn } from '../common/deck.js';
import { SCENES } from '../doublage/scenes.js';
import { CHUTES, EXTRAIT_MAX_S, OUVERTURES, passages, QUESTIONS } from '../faux-sous-titres/dialogues.js';
import { fauxSousTitres as jeu, LIGNE_MAX, POINTS_VOTE } from '../faux-sous-titres/module.js';

function bench(n: number, settings: object = {}) {
  const players: PlayerRef[] = Array.from({ length: n }, (_, i) => ({ id: `p${i}`, name: `Joueur ${i}` }));
  const timers = new Map<string, number>();
  let now = 1_000_000;
  let graine = 11;
  const ctx: GameContext = {
    now: () => now,
    schedule: (key, delay) => void timers.set(key, now + delay),
    cancel: (key) => void timers.delete(key),
    random: () => (graine = (graine * 16807) % 2147483647) / 2147483647,
    connectedPlayerIds: () => players.map((p) => p.id),
  };
  const res = jeu.start(jeu.initialize({ ...jeu.defaultSettings, ...settings }, players, ctx), ctx);
  if (!res.ok) throw new Error(res.error);
  let s = res.state;
  const act = (id: string, type: string, payload: unknown = {}) => {
    const r = jeu.handleAction(
      s,
      players.find((p) => p.id === id)!,
      type,
      payload,
      ctx,
    );
    if (r.ok) s = r.state;
    return r.ok;
  };
  const tv = (type: string, cle = s.cle) => {
    const r = jeu.handleHostAction!(s, type, { cle }, ctx);
    if (r.ok) s = r.state;
  };
  const wait = (ms: number) => {
    const end = now + ms;
    for (;;) {
      const next = [...timers].sort((a, b) => a[1] - b[1])[0];
      if (!next || next[1] > end) break;
      timers.delete(next[0]);
      now = Math.max(now, next[1]);
      s = jeu.onTimer(s, next[0], ctx);
    }
    now = end;
  };
  return {
    act,
    tv,
    wait,
    players,
    ctx,
    ecriture() {
      tv('charge');
      wait(5100);
      expect(s.phase).toBe('projection');
      const { cle } = s;
      tv('fini');
      expect(s.phase).toBe('projection');
      expect(s.cle).not.toBe(cle);
      tv('fini');
      expect(s.phase).toBe('ecriture');
    },
    get s() {
      return s;
    },
    get pub() {
      return jeu.getPublicState(s) as Record<string, any>;
    },
  };
}

beforeEach(forgetDrawn);

describe('Faux sous-titres', () => {
  it('passe les versions sans dire de qui elles sont, puis vote et compte', () => {
    const b = bench(3);
    b.ecriture();
    for (const p of b.players) expect(b.act(p.id, 'texte', { texte: `texte de ${p.id}` })).toBe(true);
    expect(b.s.phase).toBe('diffusion');
    for (let k = 0; k < 3; k++) {
      expect(b.pub.version.texte).toBe(`texte de ${b.s.ordre[k]}`);
      expect(JSON.stringify({ ...b.pub, ranking: [], attente: [] })).not.toContain('Joueur');
      b.tv('fini');
    }
    expect(b.s.phase).toBe('vote');
    const [a, c, d] = b.s.ordre as [string, string, string];
    expect(b.act(a, 'vote', { version: 0 })).toBe(false);
    b.act(a, 'vote', { version: 1 });
    b.act(c, 'vote', { version: 0 });
    b.act(d, 'vote', { version: 1 });
    expect(b.s.phase).toBe('bilan');
    expect(b.s.points[c]).toBe(2 * POINTS_VOTE);
    expect(b.pub.bilan[0].gagnant).toBe(true);
  });

  it('souffle des idées différentes à chacun', () => {
    const b = bench(4);
    b.ecriture();
    const idees = b.players.map((p) => (jeu.getPlayerState(b.s, p.id) as { idees: string[] }).idees);
    for (const i of idees) expect(i).toHaveLength(4);
    expect(new Set(idees.flat()).size).toBe(16);
  });

  it('coupe dix secondes dans la plupart des scènes fournies, sans mordre sur les voisines', () => {
    const avec = SCENES.filter((x) => passages(x).some((p) => p.repliques.length >= 3));
    expect(avec.length).toBeGreaterThanOrEqual(8);
    for (const scene of avec) {
      for (const p of passages(scene)) {
        expect(p.fin - p.debut).toBeLessThanOrEqual(EXTRAIT_MAX_S);
        const i = scene.repliques.indexOf(p.repliques[0]!);
        if (i > 0) expect(p.debut).toBeGreaterThanOrEqual(scene.repliques[i - 1]![2]);
      }
    }
  });

  it('les répliques fournies tiennent sur une ligne et ne se répètent pas', () => {
    const toutes = [...OUVERTURES, ...QUESTIONS, ...CHUTES];
    expect(new Set(toutes).size).toBe(toutes.length);
    for (const t of toutes) expect(t.length, t).toBeLessThanOrEqual(LIGNE_MAX);
  });

  it('ignore une fin de lecture en retard', () => {
    const b = bench(3);
    b.ecriture();
    for (const p of b.players) b.act(p.id, 'texte', { texte: 'a' });
    const cle = b.s.cle;
    b.tv('fini');
    b.tv('fini', cle);
    expect(b.s.rang).toBe(1);
  });

  it('avance sans les retardataires, et saute le vote s’il n’y a qu’une version', () => {
    const b = bench(3);
    b.ecriture();
    b.act('p0', 'texte', { texte: 'seul au monde' });
    b.wait(200_000 - 1);
    expect(b.s.manche >= 1 && b.s.phase !== 'ecriture').toBe(true);
    const c = bench(3);
    c.ecriture();
    c.act('p0', 'texte', { texte: 'seul au monde' });
    c.wait(c.s.dureeMs);
    expect(c.s.phase).toBe('diffusion');
    c.tv('fini');
    expect(c.s.phase).toBe('bilan');
  });

  it('refuse un texte vide ou trop long', () => {
    const b = bench(3);
    b.ecriture();
    expect(b.act('p0', 'texte', { texte: '   ' })).toBe(false);
    expect(b.act('p0', 'texte', { texte: 'x'.repeat(LIGNE_MAX + 1) })).toBe(false);
  });

  it('renonce proprement si la TV ne lit aucun film', () => {
    const b = bench(3);
    for (let i = 0; i < 3; i++) b.tv('refus');
    expect(b.s.phase).toBe('final');
    expect(b.pub.panne).toBe(true);
  });

  it.each([3, 5, 8])('va au bout à %i joueurs, sans répéter une scène', (n) => {
    const b = bench(n, { manches: 6 });
    const vues: string[] = [];
    for (let i = 0; i < 3000 && b.s.phase !== 'final'; i++) {
      if (b.s.phase === 'casting' && !b.s.charge) {
        vues.push(b.s.scene!.id);
        const { fin, debut, repliques } = b.s.scene!;
        expect(fin - debut).toBeLessThanOrEqual(EXTRAIT_MAX_S);
        expect(b.s.donnes).toHaveLength(repliques.length);
        expect(b.s.donnes.filter((t) => t === '')).toHaveLength(1);
        expect(b.s.donnes[b.s.trou]).toBe('');
        expect(b.s.trou).toBeGreaterThan(0);
        b.tv('charge');
      }
      for (const p of b.players) {
        const m = jeu.suggest!(b.s, p.id, b.ctx.random, b.ctx.now());
        if (m) expect(b.act(p.id, m.type, m.payload)).toBe(true);
      }
      b.wait(1000);
    }
    expect(b.s.phase).toBe('final');
    expect(vues).toHaveLength(6);
    expect(new Set(vues).size).toBe(6);
  });
});
