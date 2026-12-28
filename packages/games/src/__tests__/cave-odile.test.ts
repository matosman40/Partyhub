import { describe, expect, it } from 'vitest';
import type { GameContext, PlayerRef } from '@partyhub/shared';
import { caveOdile as cave, GARDIEN_MS, INDICE_MS, ORDRE, type CaveState } from '../cave-odile/module.js';
import { chaleur, couleurDominante, ecartCadran } from '../cave-odile/regles.js';

function partie(n: number, settings: object = {}, seed = 11) {
  const players: PlayerRef[] = Array.from({ length: n }, (_, i) => ({ id: `p${i}`, name: `Joueur ${i}` }));
  const timers = new Map<string, number>();
  let now = 1_000_000;
  let value = seed;
  const ici = new Set(players.map((p) => p.id));
  const photos: string[] = [];
  const ctx: GameContext = {
    now: () => now,
    schedule: (key, delay) => void timers.set(key, now + delay),
    cancel: (key) => void timers.delete(key),
    random: () => (value = (value * 16807) % 2147483647) / 2147483647,
    connectedPlayerIds: () => [...ici],
    media: { put: (d) => `/api/media-salle/${photos.push(d)}` },
  };
  const go = cave.start(cave.initialize({ ...cave.defaultSettings, ...settings } as never, players, ctx), ctx);
  if (!go.ok) throw new Error(go.error);
  let s = go.state;
  const wait = (ms: number) => {
    const end = now + ms;
    for (;;) {
      const next = [...timers].sort((a, b) => a[1] - b[1])[0];
      if (!next || next[1] > end) break;
      timers.delete(next[0]);
      now = Math.max(now, next[1]);
      s = cave.onTimer(s, next[0], ctx);
    }
    now = end;
  };
  const act = (id: string, type: string, payload: unknown = {}) => {
    cave.actions[type]!.parse(payload);
    const res = cave.handleAction(
      s,
      players.find((p) => p.id === id)!,
      type,
      payload,
      ctx,
    );
    if (res.ok) s = res.state;
    return res;
  };
  const prive = (id: string) => cave.getPlayerState(s, id) as any;
  const vue = () => cave.getPublicState(s) as any;
  return {
    ctx,
    ici,
    ids: players.map((p) => p.id),
    act,
    wait,
    prive,
    vue,
    get now() {
      return now;
    },
    get s(): CaveState {
      return s;
    },
    aller(id: (typeof ORDRE)[number]) {
      if (s.phase === 'intro') wait(12_000);
      while (ORDRE[s.etape] !== id || s.phase !== 'enigme') s = cave.nextRound(s, ctx);
    },
  };
}
type Partie = ReturnType<typeof partie>;

/** Résout l’énigme en n’utilisant que ce que montrent les téléphones et la TV, comme de vrais joueurs. */
const RESOUDRE: Record<(typeof ORDRE)[number], (p: Partie) => void> = {
  noir(p) {
    const vus = new Map<string, string>();
    for (let y = 0.05; y < 1; y += 0.12)
      for (let x = 0.03; x < 1; x += 0.06) {
        expect(p.act(p.ids[0]!, 'lampe', { x, y }).ok).toBe(true);
        for (const c of p.vue().scene.vus) vus.set(`${c.i}`, `${c.symbole}:${c.valeur}`);
      }
    expect(vus.size).toBe(7);
    const de = (x: string) => /étoile|lune|cœur|éclair/.exec(x)![0];
    const pistes: string[] = p.ids.flatMap((id) => p.prive(id).pistes);
    expect(pistes).toHaveLength(4);
    const a = de(pistes.find((t) => t.includes('commence'))!);
    const d = de(pistes.find((t) => t.includes('finit'))!);
    const [, b, c] = /après (.*), il y a (.*)\./.exec(pistes.find((t) => t.includes('après'))!)!;
    const valeur = [a, de(b!), de(c!), d]
      .map((sym) => [...vus.values()].find((v) => v.startsWith(sym))!.split(':')[1])
      .join('');
    p.act(p.ids[1]!, 'code', { valeur });
  },
  bougies(p) {
    const histoires: string[] = p.ids.flatMap((id) => p.prive(id).histoires);
    expect(histoires).toHaveLength(6);
    const tues = p.s.e.bougies!.maris.filter((m) => m.tue).map((m) => m.nom);
    for (const id of p.ids) {
      // La troisième bougie peut ouvrir la porte avant que tout le monde ait joué.
      for (const b of p.prive(id).bougies ?? []) {
        // Celui qui souffle ne connaît jamais lui-même la fin de ce mari.
        if (p.s.presents.length > 1)
          expect(p.prive(id).histoires?.some((h: string) => h.includes(b.nom)) ?? false).toBe(false);
        if (tues.includes(b.nom)) p.act(id, 'souffler', { i: b.i });
      }
    }
  },
  gardien(p) {
    for (const id of p.ids) p.act(id, 'pret');
    expect(p.vue().scene.passe).toBe(true);
    p.wait(GARDIEN_MS);
  },
  offrandes(p) {
    for (const v of p.s.e.offrandes!.voulues.map((x) => x.couleur)) {
      const ok = p.ids.some((id) => p.act(id, 'offrande', { couleur: v, image: 'data:image/jpeg;base64,AAAA' }).ok);
      expect(ok).toBe(true);
    }
  },
  coffre(p) {
    for (let k = 0; k < 3; k++) {
      const tourne = p.ids.find((id) => p.prive(id).tourne)!;
      const ecoute = p.ids.find((id) => !p.prive(id).tourne)!;
      expect(p.prive(tourne).chaleur).toBeNull();
      let v = 0;
      do {
        expect(p.act(tourne, 'cadran', { v }).ok).toBe(true);
        v++;
      } while (p.prive(ecoute).chaleur < 4 && v < 100);
      expect(p.act(tourne, 'valider').ok).toBe(true);
    }
  },
  porte(p) {
    const lettres = p.ids.flatMap((id) => p.prive(id).lettres).sort();
    const { mot } = p.s.e.porte!;
    expect(lettres.join('')).toBe([...mot].sort().join(''));
    p.act(p.ids[0]!, 'mot', { valeur: mot.toLowerCase() });
    for (const id of p.ids) p.act(id, 'cri');
  },
};

describe('La Cave d’Odile', () => {
  it.each([2, 3, 4, 5, 6])('se termine à %i joueurs avec ce que chacun voit', (n) => {
    for (const seed of [3, 77, 4242]) {
      const p = partie(n, {}, seed);
      p.wait(12_000);
      for (const [k, id] of ORDRE.entries()) {
        expect(p.vue()).toMatchObject({ phase: 'enigme', enigme: id, etape: k });
        RESOUDRE[id](p);
        if (k < ORDRE.length - 1) {
          expect(p.s.phase, id).toBe('ouvert');
          p.wait(7000);
        }
      }
      expect(p.vue().final).toMatchObject({ gagne: true, portes: 6 });
      expect(p.vue().final.album).toHaveLength(3);
      expect(cave.isFinished(p.s)).toBe(true);
      const scores = cave.calculateScores(p.s);
      expect(new Set(scores.map((e) => e.points)).size).toBe(1);
      expect(scores[0]!.points).toBeGreaterThan(1000);
    }
  });

  it('aucune réponse ne part vers la TV ni vers les téléphones', () => {
    const p = partie(3);
    p.wait(12_000);
    expect(JSON.stringify([p.vue(), p.prive('p0')])).not.toContain(p.s.e.noir!.code);
    expect(p.vue().scene.vus).toEqual([]);
    p.aller('bougies');
    expect(JSON.stringify(p.vue())).not.toContain('"tue"');
    p.aller('offrandes');
    expect(p.vue().scene.cadres.every((c: any) => c.couleur === null)).toBe(true);
    p.aller('coffre');
    expect(JSON.stringify(p.vue())).not.toContain('combinaison');
    p.aller('porte');
    expect(JSON.stringify(p.vue())).not.toContain(p.s.e.porte!.mot);
  });

  it('une erreur coûte ce qui est annoncé, sans bloquer', () => {
    const p = partie(2);
    p.aller('bougies');
    const { maris } = p.s.e.bougies!;
    const coup = (tue: boolean) => {
      for (const id of p.ids)
        for (const b of p.prive(id).bougies)
          if (b.allumee && maris[b.i]!.tue === tue) return p.act(id, 'souffler', { i: b.i });
      return null;
    };
    coup(true);
    expect(p.s.e.bougies!.maris.filter((m) => !m.allumee)).toHaveLength(1);
    coup(false);
    expect(p.s.e.bougies!.maris.every((m) => m.allumee)).toBe(true);
    p.aller('gardien');
    p.ids.forEach((id) => p.act(id, 'pret'));
    p.wait(5000);
    expect(p.vue().scene.tentation).not.toBe('');
    p.act('p1', 'bouge', { raison: 'bruit' });
    expect(p.vue().scene).toMatchObject({ passe: false, prets: [] });
    p.wait(GARDIEN_MS);
    expect(p.s.phase).toBe('enigme');
    expect(p.act('p1', 'bouge', { raison: 'bruit' }).ok).toBe(false);
  });

  it('celui qui lit une devinette ne prend pas la photo, sauf s’il est seul', () => {
    const p = partie(2);
    p.aller('offrandes');
    const { couleur } = p.s.e.offrandes!.voulues[0]!;
    expect(p.act('p0', 'offrande', { couleur }).ok).toBe(false);
    p.ici.delete('p1');
    p.wait(4000);
    expect(p.act('p0', 'offrande', { couleur }).ok).toBe(true);
  });

  it('les cris doivent se rejoindre', () => {
    const p = partie(3);
    p.aller('porte');
    expect(p.act('p0', 'cri').ok).toBe(false);
    p.act('p0', 'mot', { valeur: p.s.e.porte!.mot });
    p.act('p0', 'cri');
    p.wait(4000);
    p.act('p1', 'cri');
    p.act('p2', 'cri');
    expect(p.s.phase).toBe('enigme');
    p.act('p0', 'cri');
    expect(p.s).toMatchObject({ phase: 'final', gagne: true });
  });

  it('un téléphone éteint donne ses secrets aux autres, et les retrouve en revenant', () => {
    const p = partie(3);
    p.wait(12_000);
    p.ici.delete('p2');
    p.wait(4000);
    expect([...p.prive('p0').pistes, ...p.prive('p1').pistes]).toHaveLength(4);
    p.aller('gardien');
    p.act('p0', 'pret');
    p.act('p1', 'pret');
    expect(p.vue().scene.passe).toBe(true);
    p.aller('porte');
    p.ici.add('p2');
    p.act('p2', 'mot', { valeur: 'non' });
    expect(p.prive('p2').lettres.length).toBeGreaterThan(0);
  });

  it('un indice coûte une minute, le troisième ouvre la porte', () => {
    const p = partie(2);
    p.wait(12_000);
    const fin = p.s.finAt;
    p.act('p0', 'indice');
    expect(p.s.finAt).toBe(fin - INDICE_MS);
    expect(p.vue().indices).toHaveLength(1);
    p.act('p0', 'indice');
    p.act('p1', 'indice');
    expect(p.s.phase).toBe('ouvert');
    p.aller('porte');
    p.act('p0', 'indice');
    p.act('p0', 'indice');
    expect(p.vue().indices[1]).toContain(p.s.e.porte!.mot.slice(0, 2));
  });

  it('le chrono enferme tout le monde, et s’arrête quand une porte s’ouvre', () => {
    const p = partie(2, { minutes: 15 });
    p.wait(12_000);
    const fin = p.s.finAt;
    RESOUDRE.noir(p);
    expect(p.s.finAt).toBe(fin + 7000);
    p.wait(7000 + 15 * 60_000);
    expect(p.vue().final).toMatchObject({ gagne: false, portes: 1 });
    expect(p.vue().message.texte).not.toMatch(/\{/);

    const libre = partie(2, { minutes: 0 });
    libre.wait(3 * 3_600_000);
    expect(libre.s.phase).toBe('enigme');
    expect(libre.vue().endsAt).toBe(0);
  });

  it('des robots seuls finissent la partie', () => {
    const p = partie(4);
    p.wait(12_000);
    for (let i = 0; i < 4000 && p.s.phase !== 'final'; i++) {
      for (const id of p.ids) {
        const idee = cave.suggest!(p.s, id, p.ctx.random, p.now);
        if (idee) p.act(id, idee.type, idee.payload);
      }
      p.wait(500);
    }
    expect(p.vue().final?.gagne).toBe(true);
  });
});

describe('règles des capteurs', () => {
  const plein = (r: number, v: number, b: number) => Array.from({ length: 400 }, () => [r, v, b, 255]).flat();
  it('reconnaît une couleur franche, pas un mur gris ni une peau', () => {
    expect(couleurDominante(plein(200, 30, 35))).toBe('rouge');
    expect(couleurDominante(plein(40, 150, 60))).toBe('vert');
    expect(couleurDominante(plein(30, 80, 190))).toBe('bleu');
    expect(couleurDominante(plein(240, 210, 40))).toBe('jaune');
    expect(couleurDominante(plein(128, 126, 130))).toBeNull();
    expect(couleurDominante(plein(20, 5, 5))).toBeNull();
    expect(couleurDominante(plein(224, 172, 140))).toBeNull();
    expect(couleurDominante([])).toBeNull();
  });
  it('la serrure chauffe par le chemin le plus court', () => {
    expect(ecartCadran(98, 2)).toBe(4);
    expect([0, 1, 4, 12, 20, 40].map(chaleur)).toEqual([4, 4, 3, 2, 1, 0]);
  });
});
