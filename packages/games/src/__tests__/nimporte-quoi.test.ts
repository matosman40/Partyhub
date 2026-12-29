import { afterEach, describe, expect, it } from 'vitest';
import type { GameContext, PlayerRef } from '@partyhub/shared';
import { VRAIS_BRUITS } from '../web/annonces.js';
import { setMediasWeb, type MediasWeb } from '../web/medias.js';
import { BRUITS } from '../bruitages/textes.js';
import {
  nimporteQuoi,
  POINTS_VOTE,
  POINTS_VRAI,
  TEXTE_MAX,
  trouver,
  type Epreuve,
  type NimporteQuoiPublic,
  type NimporteQuoiState,
  type Trouvaille,
} from '../nimporte-quoi/module.js';
import { IDEES } from '../nimporte-quoi/textes.js';

const ID = 'a'.repeat(24);
const FAUX: MediasWeb = {
  image: async () => ({ id: ID, video: true, source: 'KLIPY' }),
  gif: async () => null,
  son: async (t) => ({ id: ID, source: 'Freesound', solution: t.solution }),
  filmConnu: async () => null,
  vedettes: async () => [],
  voix: async () => null,
  bruit: async () => ID,
  bruitsConnus: () => [],
  film: async () => ({ titre: 'Les Limaces attaquent', annee: '1985', resume: 'Le vrai résumé du film.', image: null }),
};
afterEach(() => setMediasWeb(null));

function bench(n: number, settings: object = {}) {
  const players: PlayerRef[] = Array.from({ length: n }, (_, i) => ({ id: `p${i}`, name: `Joueur ${i}` }));
  const timers = new Map<string, number>();
  let now = 1_000_000;
  let graine = 5;
  const ctx: GameContext = {
    now: () => now,
    schedule: (key, delay) => void timers.set(key, now + delay),
    cancel: (key) => void timers.delete(key),
    random: () => (graine = (graine * 16807) % 2147483647) / 2147483647,
    connectedPlayerIds: () => players.map((p) => p.id),
  };
  const res = nimporteQuoi.start(
    nimporteQuoi.initialize({ ...nimporteQuoi.defaultSettings, ...settings }, players, ctx),
    ctx,
  );
  if (!res.ok) throw new Error(res.error);
  let s: NimporteQuoiState = res.state;
  /** Exécute le travail en attente, comme le fait la salle. */
  const travailler = async () => {
    for (let job = nimporteQuoi.pendingJob!(s); job; job = nimporteQuoi.pendingJob!(s)) {
      const value = await nimporteQuoi.runJob!(job, ctx, new AbortController().signal);
      s = nimporteQuoi.completeJob!(s, job.id, { ok: true, value }, ctx);
    }
  };
  const act = (id: string, type: string, payload: unknown) => {
    const r = nimporteQuoi.handleAction(
      s,
      players.find((p) => p.id === id)!,
      type,
      payload,
      ctx,
    );
    if (r.ok) s = r.state;
    return r.ok;
  };
  const jusqua = (phase: string) => {
    for (let i = 0; i < 4000 && s.phase !== phase; i++) {
      now += 100;
      for (const [key, at] of [...timers]) {
        if (at > now) continue;
        timers.delete(key);
        s = nimporteQuoi.onTimer(s, key, ctx);
      }
    }
    expect(s.phase).toBe(phase);
  };
  return {
    players,
    act,
    jusqua,
    travailler,
    /** Impose l’épreuve de la manche en cours. */
    imposer: (t: Trouvaille) => {
      s = { ...s, actuelle: t };
    },
    get s() {
      return s;
    },
    get pub() {
      return nimporteQuoi.getPublicState(s) as NimporteQuoiPublic;
    },
  };
}
const FILM: Trouvaille = {
  epreuve: 'film',
  film: { titre: 'Les Limaces attaquent', annee: '1985', resume: 'Le vrai résumé du film.', image: null },
};

describe('N’importe quoi', () => {
  it('attend la première trouvaille, puis prépare la suivante d’avance', async () => {
    setMediasWeb(FAUX);
    const b = bench(3);
    expect(b.pub.phase).toBe('recherche');
    await b.travailler();
    expect(b.pub.phase).toBe('montre');
    expect(b.s.reserve).not.toBeNull();
  });
  it('d’origine : trois vidéos et un seul son, et chaque nombre se règle', async () => {
    setMediasWeb(FAUX);
    const jouer = async (settings: object) => {
      const b = bench(3, settings);
      const vues: Epreuve[] = [];
      while (b.pub.phase !== 'final') {
        await b.travailler();
        vues.push(b.s.actuelle!.epreuve);
        const { manche } = b.s;
        b.jusqua('ecriture');
        b.jusqua(manche < b.pub.total ? 'montre' : 'final');
      }
      return vues.sort();
    };
    expect(await jouer({})).toEqual(['image', 'image', 'image', 'son']);
    expect(await jouer({ videos: 1, sons: 0, films: 2 })).toEqual(['film', 'film', 'image']);
    expect(await jouer({ videos: 0, sons: 0, films: 0 })).toHaveLength(4);
  });
  it('fait voter sans dire qui a écrit quoi, ni où est le vrai résumé', async () => {
    setMediasWeb(FAUX);
    const b = bench(3);
    await b.travailler();
    b.imposer(FILM);
    b.jusqua('ecriture');
    for (const { id } of b.players) expect(b.act(id, 'texte', { texte: `Faux résumé de ${id}` })).toBe(true);
    expect(b.pub.lecture!.total).toBe(4);
    b.jusqua('vote');
    expect(b.pub.propositions).toHaveLength(4);
    expect(b.pub.bilan).toEqual([]);
    expect(JSON.stringify({ ...b.pub, ranking: [], attente: [] })).not.toContain('Joueur');
    const vrai = b.s.ordre.indexOf('vrai');
    const deP2 = b.s.ordre.indexOf('p2');
    expect(b.act('p2', 'vote', { choix: deP2 })).toBe(false);
    b.act('p0', 'vote', { choix: vrai });
    b.act('p1', 'vote', { choix: deP2 });
    b.act('p2', 'vote', { choix: vrai });
    expect(b.pub.phase).toBe('bilan');
    expect(b.s.points).toEqual({ p0: POINTS_VRAI, p1: 0, p2: POINTS_VRAI + POINTS_VOTE });
    expect(b.pub.bilan[0]).toMatchObject({ vrai: true, votants: ['Joueur 0', 'Joueur 2'] });
  });
  it('ne donne la réponse du son qu’à la fin', async () => {
    setMediasWeb(FAUX);
    const b = bench(3);
    await b.travailler();
    b.imposer({ epreuve: 'son', son: { id: ID, source: 'Freesound', solution: 'un canard' } });
    b.jusqua('ecriture');
    for (const { id } of b.players) b.act(id, 'texte', { texte: `Bruit de ${id}` });
    b.jusqua('vote');
    expect(JSON.stringify(b.pub)).not.toContain('un canard');
    b.jusqua('bilan');
    expect(b.pub.solution).toBe('un canard');
  });
  it('saute une épreuve que le serveur ne sait pas fournir', async () => {
    setMediasWeb({ ...FAUX, film: async () => null });
    const b = bench(3, { videos: 3, sons: 3, films: 3 });
    const vues = new Set<Epreuve>();
    for (let i = 0; i < 9; i++) {
      await b.travailler();
      vues.add(b.s.actuelle!.epreuve);
      b.jusqua('ecriture');
      b.act('p0', 'texte', { texte: 'Une idée' });
      b.jusqua('bilan');
      if (i < 8) b.jusqua('montre');
    }
    expect([...vues].sort()).toEqual(['image', 'son']);
  });
  it('sans internet, s’arrête avec une explication au lieu de tourner dans le vide', async () => {
    const b = bench(3);
    await b.travailler();
    expect(b.pub).toMatchObject({ phase: 'final', panne: true });
    // Un service qui ne répond jamais : même issue, par la minuterie.
    const lent = bench(3);
    lent.jusqua('final');
    expect(lent.pub.panne).toBe(true);
  });
  it('personne n’écrit : la manche passe, la partie finit', async () => {
    setMediasWeb(FAUX);
    const b = bench(3, { videos: 3, sons: 0 });
    for (let i = 0; i < 3; i++) {
      await b.travailler();
      b.jusqua('ecriture');
      b.jusqua(i < 2 ? 'montre' : 'final');
    }
    expect(b.pub.panne).toBe(false);
  });
  it('propose des idées qui tiennent dans la case', async () => {
    for (const [epreuve, textes] of Object.entries(IDEES)) {
      for (const t of textes) expect(t.length, t).toBeLessThanOrEqual(TEXTE_MAX[epreuve as Epreuve]);
    }
    const b = bench(3);
    expect(await trouver('image', {} as GameContext)).toBeNull();
    expect(b.s.phase).toBe('recherche');
  });
  it('sait chercher un vrai son pour des images de Bruits de bouche qui existent', () => {
    const noms = new Set(BRUITS.map((x) => x.nom));
    for (const nom of Object.keys(VRAIS_BRUITS)) expect(noms.has(nom), nom).toBe(true);
    expect(Object.keys(VRAIS_BRUITS).length).toBeGreaterThan(60);
  });
});
