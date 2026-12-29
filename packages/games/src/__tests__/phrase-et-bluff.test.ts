import { beforeEach, describe, expect, it } from 'vitest';
import type { GameContext, GameModule, PlayerRef } from '@partyhub/shared';
import { forgetDrawn } from '../common/deck.js';
import { memeChose } from '../common/soiree.js';
import {
  bluffCollectif,
  mettreEnForme,
  POINTS_PIEGE,
  POINTS_VERITE,
  REPONSE_MAX as BLUFF_MAX,
  type BluffState,
} from '../bluff-collectif/module.js';
import { QUESTIONS } from '../bluff-collectif/questions.js';
import { phraseQuiTue, POINTS_FATAL, POINTS_VOTE, REPONSE_MAX, type PhraseState } from '../phrase-qui-tue/module.js';
import { IDEES, PHRASES } from '../phrase-qui-tue/textes.js';

function bench<S extends { phase: string }, C extends object>(jeu: GameModule<S, C>, n: number, settings: object = {}) {
  const players: PlayerRef[] = Array.from({ length: n }, (_, i) => ({ id: `p${i}`, name: `Joueur ${i}` }));
  const timers = new Map<string, number>();
  let now = 1_000_000;
  let graine = 9;
  const ctx: GameContext = {
    now: () => now,
    schedule: (key, delay) => void timers.set(key, now + delay),
    cancel: (key) => void timers.delete(key),
    random: () => (graine = (graine * 16807) % 2147483647) / 2147483647,
    connectedPlayerIds: () => players.map((p) => p.id),
  };
  const res = jeu.start(jeu.initialize({ ...jeu.defaultSettings, ...settings } as C, players, ctx), ctx);
  if (!res.ok) throw new Error(res.error);
  let s = res.state;
  return {
    players,
    act(id: string, type: string, payload: unknown) {
      const r = jeu.handleAction(
        s,
        players.find((p) => p.id === id)!,
        type,
        payload,
        ctx,
      );
      if (r.ok) s = r.state;
      return r.ok;
    },
    jusqua(phase: string) {
      for (let i = 0; i < 5000 && s.phase !== phase; i++) {
        now += 100;
        for (const [key, at] of [...timers]) {
          if (at > now) continue;
          timers.delete(key);
          s = jeu.onTimer(s, key, ctx);
        }
      }
      expect(s.phase).toBe(phase);
    },
    robots() {
      for (const p of players) {
        const m = jeu.suggest!(s, p.id, ctx.random, now);
        if (m) expect(this.act(p.id, m.type, m.payload)).toBe(true);
      }
    },
    recevoir(value: unknown) {
      s = jeu.completeJob!(s, jeu.pendingJob!(s)?.id ?? 'x', { ok: true, value }, ctx);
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

describe('La phrase qui tue', () => {
  it('lit les réponses sans nom, puis fait voter ; l’unanimité vaut le coup fatal', () => {
    const b = bench<PhraseState, object>(phraseQuiTue as unknown as GameModule<PhraseState, object>, 4);
    expect(PHRASES).toContain(b.pub.phrase);
    for (const { id } of b.players) expect(b.act(id, 'reponse', { texte: `réponse de ${id}` })).toBe(true);
    expect(b.pub.phase).toBe('lecture');
    expect(JSON.stringify({ ...b.pub, ranking: [] })).not.toContain('Joueur');
    b.jusqua('vote');
    expect(b.pub.reponses).toHaveLength(4);
    const p0 = b.s.ordre.indexOf('p0');
    expect(b.act('p0', 'vote', { choix: p0 })).toBe(false);
    b.act('p0', 'vote', { choix: b.s.ordre.indexOf('p1') });
    for (const id of ['p1', 'p2', 'p3']) b.act(id, 'vote', { choix: p0 });
    expect(b.pub.phase).toBe('bilan');
    expect(b.s.points).toEqual({ p0: 3 * POINTS_VOTE + POINTS_FATAL, p1: POINTS_VOTE, p2: 0, p3: 0 });
    expect(b.pub.bilan[0]).toMatchObject({ name: 'Joueur 0', fatal: true, gagnant: true });
  });

  it('personne n’écrit, ou une seule réponse : la partie continue et finit', () => {
    const b = bench<PhraseState, object>(phraseQuiTue as unknown as GameModule<PhraseState, object>, 3, { manches: 3 });
    b.act('p0', 'reponse', { texte: 'seul au monde' });
    b.jusqua('bilan');
    b.jusqua('final');
    expect(b.s.manche).toBe(3);
  });

  it('des phrases ouvertes, sans doublon, et des idées qui tiennent', () => {
    expect(new Set(PHRASES).size).toBe(PHRASES.length);
    expect(PHRASES.length).toBeGreaterThanOrEqual(60);
    for (const p of [...PHRASES, ...IDEES]) expect(p).not.toContain("'");
    for (const p of PHRASES) expect(p.endsWith('…'), p).toBe(true);
    for (const i of IDEES) expect(i.length).toBeLessThanOrEqual(REPONSE_MAX);
  });
});

describe('Le bluff collectif', () => {
  const ouvrir = (n: number, settings: object = {}) =>
    bench<BluffState, object>(bluffCollectif as unknown as GameModule<BluffState, object>, n, settings);

  it('cache la vraie réponse parmi les mensonges, et paie la vérité comme les pièges', () => {
    const b = ouvrir(4);
    const vraie = b.s.question!.vraie;
    expect(JSON.stringify(b.pub)).not.toContain(vraie);
    expect(b.act('p0', 'reponse', { texte: vraie.toUpperCase() })).toBe(false);
    for (const { id } of b.players) expect(b.act(id, 'reponse', { texte: `mensonge bidon ${id}.` })).toBe(true);
    expect(b.pub.phase).toBe('vote');
    expect(b.pub.propositions).toContain(vraie);
    expect(b.pub.propositions).toContain('Mensonge bidon p0');
    expect(JSON.stringify({ ...b.pub, ranking: [], attente: [] })).not.toContain('Joueur');
    const rang = (cle: string) => b.s.ordre.indexOf(cle);
    expect(b.act('p0', 'vote', { choix: rang('p0') })).toBe(false);
    b.act('p0', 'vote', { choix: rang('vrai') });
    b.act('p1', 'vote', { choix: rang('p0') });
    b.act('p2', 'vote', { choix: rang('p0') });
    b.act('p3', 'vote', { choix: rang('vrai') });
    expect(b.s.points).toEqual({ p0: POINTS_VERITE + 2 * POINTS_PIEGE, p1: 0, p2: 0, p3: POINTS_VERITE });
    expect(b.pub.bilan[0]).toMatchObject({ vrai: true, votants: ['Joueur 0', 'Joueur 3'] });
  });

  it('à peu de joueurs, complète la liste avec des mensonges de la maison, sans doublon', () => {
    const b = ouvrir(2);
    b.robots();
    expect(b.pub.phase).toBe('vote');
    expect(b.pub.propositions.length).toBeGreaterThanOrEqual(4);
    expect(new Set(b.pub.propositions).size).toBe(b.pub.propositions.length);
  });

  it.each([2, 3, 7, 12])('va au bout à %i joueurs, sans répéter une question', (n) => {
    const b = ouvrir(n);
    const vues = new Set<string>();
    for (let i = 0; i < 200 && b.s.phase !== 'final'; i++) {
      vues.add(b.pub.question);
      const { phase } = b.s;
      b.robots();
      if (b.s.phase === 'bilan' && phase !== 'bilan') b.jusqua(b.s.manche < 6 ? 'ecriture' : 'final');
    }
    expect(b.s.phase).toBe('final');
    expect(vues.size).toBe(6);
  });

  it('la forme ne trahit personne', () => {
    expect(mettreEnForme("  l'ours  blanc... ")).toBe('L’ours blanc');
    for (const q of QUESTIONS) {
      for (const r of [q.vraie, ...q.fausses]) {
        expect(mettreEnForme(r), r).toBe(r);
        expect(r.length, r).toBeLessThanOrEqual(BLUFF_MAX);
      }
      // Un mensonge soufflé ne doit pas être refusé comme trop proche de la vérité.
      for (const f of q.fausses) expect(memeChose(f, q.vraie), f).toBe(false);
      expect(q.question).toMatch(/[?…]$/);
    }
    expect(new Set(QUESTIONS.map((q) => q.question)).size).toBe(QUESTIONS.length);
  });
});
