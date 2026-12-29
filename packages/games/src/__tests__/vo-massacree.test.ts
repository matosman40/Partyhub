import { describe, expect, it } from 'vitest';
import type { GameContext, PlayerRef } from '@partyhub/shared';
import { FILMS } from '../doublage/films.js';
import { TOUTES } from '../doublage/module.js';
import { rolesDe } from '../doublage/scenes.js';
import { former, repartir, voMassacree, type VoMassacreePublic } from '../vo-massacree/module.js';

const SON = 'data:audio/webm;codecs=opus;base64,AAAA';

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
  const res = voMassacree.start(
    voMassacree.initialize({ ...voMassacree.defaultSettings, ...settings }, players, ctx),
    ctx,
  );
  if (!res.ok) throw new Error(res.error);
  let s = res.state;
  const act = (id: string, type: string, payload: unknown = {}) => {
    const r = voMassacree.handleAction(
      s,
      players.find((p) => p.id === id)!,
      type,
      payload,
      ctx,
    );
    if (r.ok) s = r.state;
    return r.ok;
  };
  const tv = (type: string) => {
    const r = voMassacree.handleHostAction!(s, type, { cle: s.cle }, ctx);
    if (r.ok) s = r.state;
  };
  const wait = (ms: number) => {
    const end = now + ms;
    for (;;) {
      const next = [...timers].sort((a, b) => a[1] - b[1])[0];
      if (!next || next[1] > end) break;
      timers.delete(next[0]);
      now = Math.max(now, next[1]);
      s = voMassacree.onTimer(s, next[0], ctx);
    }
    now = end;
  };
  const jusqua = (phase: string) => {
    for (let i = 0; i < 6000 && s.phase !== phase; i++) wait(100);
    expect(s.phase).toBe(phase);
  };
  const moi = (id: string) =>
    voMassacree.getPlayerState(s, id) as {
      aEcrire: Array<{ numero: number }>;
      partition: { auteurs: string[]; lignes: Array<{ moi: boolean; texte: string }> } | null;
      role: string | null;
      aNoter: { textes: boolean[]; voix: boolean[] } | null;
      points: number;
    };
  return {
    players,
    act,
    tv,
    wait,
    jusqua,
    moi,
    get s() {
      return s;
    },
    get pub() {
      return voMassacree.getPublicState(s) as VoMassacreePublic;
    },
  };
}

/** Chacun signe ses lignes, pour suivre qui a écrit quoi. */
function ecrire(b: ReturnType<typeof bench>) {
  b.tv('charge');
  b.jusqua('ecriture');
  for (const { id } of b.players) {
    b.act(id, 'lignes', { lignes: b.moi(id).aEcrire.map((l) => `${id} écrit ${l.numero}`) });
  }
  expect(b.s.phase).toBe('coulisses');
}

describe('VO massacrée', () => {
  it('forme les équipes', () => {
    const tailles = (n: number) => former(Array.from({ length: n }, (_, i) => `p${i}`)).map((e) => e.length);
    expect([1, 2, 3, 4, 5, 6, 7, 8].map(tailles)).toEqual([
      [1],
      [1, 1],
      [1, 1, 1],
      [2, 2],
      [3, 2],
      [2, 2, 2],
      [3, 2, 2],
      [3, 3, 2],
    ]);
  });
  it('donne au moins une réplique à chacun, sur toutes les scènes jouables', () => {
    for (const scene of TOUTES.filter((x) => x.repliques.length >= 4)) {
      for (const n of [1, 2, 3]) expect(new Set(repartir(scene, n)).size, `${scene.id} à ${n}`).toBe(n);
    }
  });
  it.each([2, 3, 4, 5, 8])('à %i, chaque équipe double le texte d’une autre', (n) => {
    const b = bench(n);
    ecrire(b);
    for (const { id } of b.players) {
      const { partition } = b.moi(id);
      const monEquipe = b.s.equipes.find((e) => e.includes(id))!;
      const lues = partition!.lignes.map((l) => l.texte.split(' ')[0]!);
      expect(partition!.lignes.some((l) => l.moi)).toBe(true);
      expect(lues.some((auteur) => monEquipe.includes(auteur))).toBe(false);
    }
    // Tant que personne n’a doublé, la TV ne montre aucun texte.
    expect(JSON.stringify(b.pub)).not.toContain('écrit');
    for (const { id } of b.players) b.act(id, 'pret', { micro: true });
    for (let v = 0; v < b.s.equipes.length; v++) {
      expect(b.pub).toMatchObject({ phase: 'doublage', version: v });
      const enScene = b.players.filter((p) => b.moi(p.id).role);
      expect(enScene.map((p) => p.name).sort()).toEqual([...b.pub.comediens].sort());
      b.wait(b.s.dureeMs - 200);
      for (const p of enScene) expect(b.act(p.id, 'voix', { dataUrl: SON, debut: 0 })).toBe(true);
    }
    for (let v = 0; v < b.s.equipes.length; v++) {
      expect(b.pub).toMatchObject({ phase: 'rediffusion', version: v });
      const { voix } = voMassacree.getHostState!(b.s) as { voix: object };
      expect(Object.keys(voix)).toHaveLength(b.pub.comediens.length);
      b.tv('fini');
    }
    expect(b.s.phase).toBe('vote');
    for (const { id } of b.players) {
      const { aNoter } = b.moi(id);
      const equipe = b.s.equipes.findIndex((e) => e.includes(id));
      expect(aNoter!.textes[equipe]).toBe(false);
      // Une note interdite est ignorée, jamais comptée.
      b.act(id, 'note', { textes: aNoter!.textes.map(() => 5), voix: aNoter!.voix.map(() => 3) });
      if (b.s.phase === 'vote') expect(b.s.notes[id]!.textes[equipe]).toBeNull();
    }
    expect(b.s.phase).toBe('bilan');
    for (const { id } of b.players) expect(b.moi(id).points).toBe(5 * 20 + 3 * 20);
  });
  it('se joue seul, sans vote, jusqu’au bout', () => {
    const b = bench(1, { manches: 1 });
    ecrire(b);
    b.act('p0', 'pret', { micro: false });
    expect(b.s.phase).toBe('doublage');
    b.jusqua('rediffusion');
    b.tv('fini');
    expect(b.s.phase).toBe('bilan');
    b.jusqua('final');
  });
  it('avance même si personne ne touche son téléphone', () => {
    const b = bench(3, { manches: 1 });
    b.tv('charge');
    b.jusqua('coulisses');
    expect(b.s.textes.flat().every((t) => t.length > 1)).toBe(true);
    b.jusqua('final');
    expect(b.s.panne).toBe(false);
  });
  it('un micro muet n’est pas attendu, et chacun ne parle qu’à son tour', () => {
    const b = bench(2);
    ecrire(b);
    for (const { id } of b.players) b.act(id, 'pret', { micro: true });
    const [en, hors] = b.moi('p0').role ? ['p0', 'p1'] : ['p1', 'p0'];
    expect(b.act(hors!, 'voix', { dataUrl: SON, debut: 0 })).toBe(false);
    b.wait(b.s.dureeMs - 200);
    b.act(en!, 'muet');
    expect(b.pub).toMatchObject({ phase: 'doublage', version: 1 });
  });
  it.each(['film', 'animation', 'tv'] as const)('respecte le type « %s »', (genre) => {
    const b = bench(2, { genre, manches: 4 });
    for (let i = 0; i < 4; i++) {
      expect(FILMS[b.s.scene!.film].genre).toBe(genre);
      expect(rolesDe(b.s.scene!).length).toBeGreaterThan(1);
      b.tv('charge');
      b.jusqua('bilan');
      b.wait(b.s.dureeMs);
    }
  });
  it('des robots finissent la partie', () => {
    const b = bench(4, { manches: 1 });
    for (let i = 0; i < 6000 && b.s.phase !== 'final'; i++) {
      if (b.s.phase === 'casting' && !b.s.charge) b.tv('charge');
      for (const { id } of b.players) {
        const coup = voMassacree.suggest!(b.s, id, () => 0.4, 0);
        if (coup) expect(b.act(id, coup.type, coup.payload), coup.type).toBe(true);
      }
      b.wait(100);
    }
    expect(b.s.phase).toBe('final');
    expect(b.pub.ranking[0]!.points).toBeGreaterThan(0);
  });
});
