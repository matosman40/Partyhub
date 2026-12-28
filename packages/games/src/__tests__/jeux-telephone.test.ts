import { beforeEach, describe, expect, it } from 'vitest';
import type { GameContext, GameModule, PlayerRef } from '@partyhub/shared';
import { FlipDetector, faceOf } from '../client/sensors-core.js';
import { surLeFront as front } from '../sur-le-front/module.js';
import { patateChaude as patate } from '../patate-chaude/module.js';
import { ethylotest, oublierMesures } from '../ethylotest/module.js';
import { CIBLES, Plateau, Statue, noteDoigt, palier } from '../ethylotest/mesures.js';

function bench<S, C>(jeu: GameModule<S, C>, n: number, settings: object = {}, seed = 3) {
  const players: PlayerRef[] = Array.from({ length: n }, (_, i) => ({ id: `p${i}`, name: `Joueur ${i}` }));
  const timers = new Map<string, number>();
  let now = 1_000_000;
  let value = seed;
  const here = new Set(players.map((p) => p.id));
  const ctx: GameContext = {
    now: () => now,
    schedule: (key, delay) => void timers.set(key, now + delay),
    cancel: (key) => void timers.delete(key),
    random: () => (value = (value * 16807) % 2147483647) / 2147483647,
    connectedPlayerIds: () => [...here],
  };
  const started = jeu.start(
    jeu.initialize({ ...(jeu.defaultSettings as object), ...settings } as C, players, ctx),
    ctx,
  );
  if (!started.ok) throw new Error(started.error);
  let s = started.state;
  const act = (id: string, type: string, payload: unknown = {}) => {
    const res = jeu.handleAction(
      s,
      players.find((p) => p.id === id)!,
      type,
      payload,
      ctx,
    );
    if (res.ok) s = res.state;
    return res.ok;
  };
  /** Laisse passer `ms`, en déclenchant chaque minuteur à son heure. */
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
    ctx,
    players,
    here,
    timers,
    act,
    wait,
    get s() {
      return s;
    },
    /** Joue avec les robots jusqu’à la fin. */
    robots() {
      for (let i = 0; i < 20_000 && !jeu.isFinished(s); i++) {
        for (const p of players) {
          const m = jeu.suggest!(s, p.id, ctx.random, now);
          if (m && !act(p.id, m.type, m.payload)) throw new Error(`refus ${m.type}`);
        }
        wait(250);
      }
      return jeu.isFinished(s);
    },
  };
}

describe('Bascule du téléphone', () => {
  it('ne dépend pas du sens de tenue', () => {
    expect(faceOf(0, 0)).toBeCloseTo(1);
    expect(faceOf(90, 0)).toBeCloseTo(0);
    expect(faceOf(0, 90)).toBeCloseTo(0);
    expect(faceOf(0, -90)).toBeCloseTo(0);
    expect(faceOf(180, 0)).toBeCloseTo(-1);
  });
  it('attend la pose droite, compte un geste, puis demande de redresser', () => {
    const flip = new FlipDetector();
    expect(flip.feed(1, 0)).toBeNull();
    expect(flip.feed(0.1, 1000)).toBeNull();
    expect(flip.feed(-0.9, 2000)).toBe('bas');
    expect(flip.feed(-0.9, 4000)).toBeNull();
    expect(flip.feed(0, 5000)).toBeNull();
    expect(flip.feed(0.9, 6000)).toBe('haut');
  });
});

describe('Sur le front', () => {
  const jeu = () => {
    const b = bench(front, 3, { tours: 1 });
    b.act(b.s.acteur, 'pret', { capteur: true });
    b.wait(5000);
    return b;
  };
  it('cache le mot à la TV, et le montre aux téléphones', () => {
    const b = jeu();
    expect(b.s.phase).toBe('jeu');
    const mot = b.s.mots[0]!;
    expect(JSON.stringify(front.getPublicState(b.s))).not.toContain(mot);
    expect(JSON.stringify(front.getHostState(b.s))).not.toContain(mot);
    expect(front.getPlayerState(b.s, 'p0')).toMatchObject({ mot });
  });
  it('compte chaque geste une seule fois', () => {
    const b = jeu();
    const { acteur, numero } = b.s;
    b.act(acteur, 'mot', { n: numero, ok: true });
    b.act(acteur, 'mot', { n: numero, ok: true });
    expect(b.s.faits).toHaveLength(1);
    expect(b.s.points[acteur]).toBe(100);
    b.act(acteur, 'mot', { n: numero + 1, ok: false });
    expect(b.s.points[acteur]).toBe(100);
  });
  it('laisse les autres valider seulement si le téléphone ne sent rien', () => {
    const b = jeu();
    const autre = b.players.find((p) => p.id !== b.s.acteur)!.id;
    expect(b.act(autre, 'mot', { n: b.s.numero, ok: true })).toBe(false);
    const c = bench(front, 3, { tours: 1 });
    c.act(c.s.acteur, 'pret', { capteur: false });
    c.wait(5000);
    const aide = c.players.find((p) => p.id !== c.s.acteur)!.id;
    expect(c.act(aide, 'mot', { n: c.s.numero, ok: true })).toBe(true);
    expect(c.s.points[c.s.acteur]).toBe(100);
  });
  it('récompense un complice, jamais soi-même, une seule fois', () => {
    const b = jeu();
    b.wait(60_000);
    expect(b.s.phase).toBe('bilan');
    const autre = b.players.find((p) => p.id !== b.s.acteur)!.id;
    expect(b.act(b.s.acteur, 'aide', { choix: b.s.acteur })).toBe(false);
    expect(b.act(b.s.acteur, 'aide', { choix: autre })).toBe(true);
    expect(b.act(b.s.acteur, 'aide', { choix: autre })).toBe(false);
    expect(b.s.points[autre]).toBe(100);
  });
  it('saute un joueur parti, et finit sans personne', () => {
    const b = bench(front, 3, { tours: 1 });
    b.here.delete(b.s.file[0]!);
    b.wait(51_000);
    expect(b.s.passage).toBe(3);
    b.wait(200_000);
    expect(b.s.phase).toBe('final');
  });
  it.each([2, 4, 12])('va au bout à %i joueurs', (n) => {
    expect(bench(front, n).robots()).toBe(true);
  });
});

describe('La Patate chaude', () => {
  const jeu = (n = 4) => {
    const b = bench(patate, n);
    b.wait(6000);
    b.act(b.s.proprio, 'allumer');
    return b;
  };
  it('ne dit jamais quand elle explose', () => {
    const b = jeu();
    const vues = JSON.stringify([
      patate.getPublicState(b.s),
      patate.getHostState(b.s),
      ...b.players.map((p) => patate.getPlayerState(b.s, p.id)),
    ]);
    expect(vues).not.toContain(String(b.s.boumAt));
    expect(vues).not.toContain(String(b.s.dureeMeche));
    expect(vues).not.toMatch(/boumAt|dureeMeche/);
    expect(patate.getPublicState(b.s)).toMatchObject({ endsAt: 0 });
  });
  it('se passe après un temps de réponse, à la personne annoncée', () => {
    const b = jeu();
    const { proprio, prise, suivant } = b.s;
    expect(b.act(proprio, 'passer', { n: prise })).toBe(false);
    b.wait(1600);
    expect(b.act(proprio, 'passer', { n: prise })).toBe(true);
    expect(b.s.porteur).toBe(suivant);
    expect(b.s.suivant).not.toBe(suivant);
    b.act(proprio, 'passer', { n: prise });
    expect(b.s.prise).toBe(prise + 1);
  });
  it('brûle plus vite quand on souffle, une fois par joueur, ou quand on la secoue', () => {
    const b = jeu();
    const autre = b.players.find((p) => p.id !== b.s.proprio)!.id;
    const avant = b.s.boumAt;
    expect(b.act(b.s.proprio, 'souffler')).toBe(false);
    expect(b.act(autre, 'souffler')).toBe(true);
    expect(b.act(autre, 'souffler')).toBe(false);
    b.act(b.s.proprio, 'bruler', { n: b.s.prise, cause: 'secousse' });
    expect(avant - b.s.boumAt).toBe(6000);
    expect(b.act(autre, 'bruler', { n: b.s.prise, cause: 'secousse' })).toBe(false);
  });
  it('chauffe, explose, et paye les survivants', () => {
    const b = jeu();
    const vues = new Set<number>();
    while (b.s.phase === 'jeu') {
      vues.add(b.s.chaleur);
      b.wait(200);
    }
    expect([...vues]).toEqual([1, 2, 3]);
    expect(b.s.phase).toBe('boum');
    expect(b.s.points[b.s.porteur]).toBe(0);
    expect(Object.values(b.s.points).filter((v) => v === 100)).toHaveLength(3);
    b.act(b.s.proprio, 'gage', { fait: true });
    expect(b.s.points[b.s.porteur]).toBe(50);
  });
  it.each([3, 5, 12])('va au bout à %i joueurs', (n) => {
    const b = bench(patate, n);
    expect(b.robots()).toBe(true);
    expect(b.s.manche).toBe(6);
    expect(b.timers.size).toBe(0);
  });
  it('se termine même si personne ne touche le téléphone', () => {
    const b = bench(patate, 3, { manches: 2 });
    b.wait(600_000);
    expect(b.s.phase).toBe('final');
  });
});

describe('L’Éthylotest de la honte', () => {
  beforeEach(oublierMesures);

  it('note la statue sur le tremblement', () => {
    const calme = new Statue();
    const secoue = new Statue();
    for (let i = 0; i < 200; i++) {
      calme.feed(0.01 * Math.sin(i), 0, 0.1);
      secoue.feed(0.4 * Math.sin(i / 5), 0.3 * Math.cos(i / 4), 3);
    }
    expect(calme.note()).toBeGreaterThan(90);
    expect(secoue.note()).toBeLessThan(15);
  });
  it('vide le verre quand il penche, et plafonne celui qui n’a pas tourné', () => {
    const droit = new Plateau();
    const penche = new Plateau();
    for (let t = 0; t <= 15_000; t += 50) {
      droit.feed(0.998, t);
      penche.feed(0.8, t);
    }
    expect(droit.note(350)).toBe(100);
    expect(droit.note(20)).toBe(40);
    expect(droit.note(null)).toBe(100);
    expect(penche.note(350)).toBe(0);
  });
  it('note le doigt sur la vitesse et les ratés', () => {
    expect(noteDoigt(CIBLES, 5000, 0)).toBe(100);
    expect(noteDoigt(CIBLES, 5000, 4)).toBe(80);
    expect(noteDoigt(3, 20_000, 0)).toBeLessThan(20);
    expect(noteDoigt(0, 20_000, 9)).toBe(0);
    expect([100, 70, 50, 30, 0].map(palier)).toEqual([0, 1, 2, 3, 4]);
  });
  it('garde les mesures d’une partie à l’autre', () => {
    const jouer = () => {
      const b = bench(ethylotest, 2, { phrase: false });
      expect(b.robots()).toBe(true);
      return (ethylotest.getPublicState(b.s) as { resultats: Array<{ courbe: number[] }> }).resultats[0]!.courbe;
    };
    expect(jouer()).toHaveLength(1);
    expect(jouer()).toHaveLength(2);
  });
  it('ignore un téléphone sans capteur au lieu de le punir', () => {
    const b = bench(ethylotest, 2, { phrase: false });
    for (const [a, z] of [
      [null, 50],
      [null, 50],
      [80, 50],
    ] as const) {
      b.wait(8000);
      b.act('p0', 'note', { note: a });
      b.act('p1', 'note', { note: z });
      b.wait(7000);
    }
    expect(b.s.phase).toBe('final');
    expect(ethylotest.calculateScores(b.s)[0]).toMatchObject({ playerId: 'p0', points: 80 });
  });
  it.each([2, 4, 10])('va au bout à %i joueurs', (n) => {
    expect(bench(ethylotest, n).robots()).toBe(true);
  });
  it('se termine même sans aucune réponse', () => {
    const b = bench(ethylotest, 3);
    b.wait(600_000);
    expect(b.s.phase).toBe('final');
  });
});
