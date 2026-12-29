import { afterEach, describe, expect, it } from 'vitest';
import type { GameContext, GameModule, PlayerRef } from '@partyhub/shared';
import { cinemaInteractif, POINTS_VIVANT, type CinemaInteractifState } from '../cinema-interactif/module.js';
import { HISTOIRES } from '../cinema-interactif/histoires.js';
import { forgetDrawn } from '../common/deck.js';
import { outils, type OutilsPublic, type OutilsState } from '../outils/module.js';
import {
  POINTS_FILM,
  POINTS_OSCAR,
  realisateurFou,
  repliqueDe,
  type RealisateurFouPublic,
  type RealisateurFouState,
} from '../realisateur-fou/module.js';
import {
  POINTS_AUTEUR,
  POINTS_TROUVE,
  preparer,
  sonsImpossibles,
  type SonsImpossiblesPublic,
  type SonsImpossiblesState,
} from '../sons-impossibles/module.js';
import { setMediasWeb, type MediasWeb } from '../web/medias.js';
import { familleDe, TOUS_LES_BRUITS } from '../web/sons.js';

const FAUX: MediasWeb = {
  image: async () => null,
  gif: async () => null,
  son: async () => null,
  film: async () => null,
  filmConnu: async () => ({ titre: 'Film connu', annee: '1999', resume: '', image: null }),
  vedettes: async () => [],
  voix: async (t) => `voix-${t.length}`,
  bruit: async (n) => `son-${n}`,
  bruitsConnus: () => Object.keys(TOUS_LES_BRUITS),
};
afterEach(() => {
  setMediasWeb(null);
  forgetDrawn();
});

/** Une salle miniature : minuteurs, travaux et robots. */
function salle<S>(jeu: GameModule<S>, n: number, settings: object = {}) {
  const players: PlayerRef[] = Array.from({ length: n }, (_, i) => ({ id: `p${i}`, name: `Joueur ${i}` }));
  const timers = new Map<string, number>();
  let now = 1_000_000;
  let graine = 11;
  const ctx: GameContext = {
    now: () => now,
    schedule: (k, d) => void timers.set(k, now + d),
    cancel: (k) => void timers.delete(k),
    random: () => (graine = (graine * 16807) % 2147483647) / 2147483647,
    connectedPlayerIds: () => players.map((p) => p.id),
  };
  const r = jeu.start(jeu.initialize({ ...jeu.defaultSettings, ...settings }, players, ctx), ctx);
  if (!r.ok) throw new Error(r.error);
  let s = r.state;
  let dernier = '';
  const b = {
    ctx,
    get s() {
      return s;
    },
    pub: <P>() => jeu.getPublicState(s) as P,
    act(id: string, type: string, payload: unknown = {}): string | null {
      const x = jeu.handleAction(s, { id, name: `Joueur ${id.slice(1)}` }, type, payload, ctx);
      if (x.ok) s = x.state;
      return x.ok ? null : x.error;
    },
    async travailler() {
      for (let j = jeu.pendingJob?.(s); j && j.id !== dernier; j = jeu.pendingJob?.(s)) {
        dernier = j.id;
        const value = await jeu.runJob!(j, ctx, new AbortController().signal);
        s = jeu.completeJob!(s, j.id, { ok: true, value }, ctx);
      }
    },
    minuteur() {
      const [k, t] = [...timers].sort((x, y) => x[1] - y[1])[0]!;
      timers.delete(k);
      now = Math.max(now, t);
      s = jeu.onTimer(s, k, ctx);
    },
    attendre: (ms: number) => void (now += ms),
    /** Les robots jouent tout ce qu’ils peuvent, puis le temps passe. */
    async tour(robots = true) {
      await b.travailler();
      if (robots)
        for (const p of players)
          for (let i = 0; i < 6; i++) {
            const g = jeu.suggest?.(s, p.id, ctx.random, now);
            if (!g || b.act(p.id, g.type, g.payload)) break;
          }
      await b.travailler();
      if (!jeu.isFinished(s) && timers.size > 0) b.minuteur();
    },
    async jusqua(fini: (x: S) => boolean, robots = true) {
      for (let i = 0; i < 400 && !fini(s); i++) await b.tour(robots);
      expect(fini(s)).toBe(true);
    },
  };
  return b;
}

describe('Les sons impossibles', () => {
  it('prépare chaque épreuve avec une seule bonne réponse', async () => {
    setMediasWeb(FAUX);
    const { ctx } = salle(sonsImpossibles, 3);
    for (let i = 0; i < 30; i++) {
      const quoi = (await preparer('quoi', ctx))!;
      expect(quoi.choix[quoi.bon]).toBe(quoi.noms[0]);
      expect(new Set(quoi.choix).size).toBe(4);
      const mix = (await preparer('melange', ctx))!;
      expect(mix.choix[mix.bon]).toBe(mix.noms.join(' + '));
      expect(new Set(mix.choix).size).toBe(4);
      expect(mix.sons).toHaveLength(2);
      const intrus = (await preparer('intrus', ctx))!;
      const familles = intrus.noms.map(familleDe);
      expect(familles.filter((f) => f === intrus.famille)).toHaveLength(2);
      expect(familles[intrus.bon]).not.toBe(intrus.famille);
      expect((await preparer('vitesse', ctx))!.vitesse).not.toBe(1);
    }
  });

  it('mêle les bruits des joueurs aux sons d’internet et va au bout', async () => {
    setMediasWeb(FAUX);
    const b = salle<SonsImpossiblesState>(sonsImpossibles, 4);
    const son = `data:audio/webm;base64,${'A'.repeat(40)}`;
    for (let i = 0; i < 4; i++) expect(b.act(`p${i}`, 'bruit', { son })).toBeNull();
    expect(b.act('p0', 'bruit', { son: 'http://ailleurs/x.mp3' })).not.toBeNull();
    const types = new Set<string>();
    await b.jusqua((s) => {
      if (s.actuelle && s.phase === 'reponse') types.add(s.actuelle.type);
      return s.phase === 'reponse' && s.actuelle!.type === 'joueur';
    });
    const auteur = b.s.actuelle!.auteur!;
    expect(sonsImpossibles.getHostState(b.s)).toEqual({ son });
    expect(JSON.stringify(b.pub())).not.toContain('base64');
    expect(b.act(auteur, 'reponse', { choix: 0 })).toMatch(/votre bruit/);
    const avant = { ...b.s.points };
    for (const id of Object.keys(b.s.players)) if (id !== auteur) b.act(id, 'reponse', { choix: b.s.actuelle!.bon });
    expect(b.s.phase).toBe('solution');
    expect(b.s.points[auteur]! - avant[auteur]!).toBe(3 * POINTS_AUTEUR);
    const autre = Object.keys(b.s.players).find((id) => id !== auteur)!;
    expect(b.s.points[autre]! - avant[autre]!).toBeGreaterThanOrEqual(POINTS_TROUVE);
    await b.jusqua((s) => {
      if (s.actuelle) types.add(s.actuelle.type);
      return s.phase === 'final';
    });
    expect([...types].sort()).toEqual(['intrus', 'joueur', 'melange', 'quoi', 'vitesse']);
    expect(b.s.manche).toBe(10);
  });

  it('ne donne pas la réponse avant la fin', async () => {
    setMediasWeb(FAUX);
    const b = salle<SonsImpossiblesState>(sonsImpossibles, 3, { micro: false });
    await b.jusqua((s) => s.phase === 'reponse', false);
    const p = b.pub<SonsImpossiblesPublic>();
    expect([p.bon, p.noms, p.trouveurs]).toEqual([null, [], []]);
  });

  it('sans internet, joue les bruits des joueurs ; sans rien, s’arrête en le disant', async () => {
    const b = salle<SonsImpossiblesState>(sonsImpossibles, 3);
    b.act('p0', 'bruit', { son: `data:audio/webm;base64,${'A'.repeat(40)}` });
    await b.jusqua((s) => s.phase === 'final');
    expect([b.s.manche, b.s.panne]).toEqual([1, false]);
    const vide = salle<SonsImpossiblesState>(sonsImpossibles, 3, { micro: false });
    await vide.jusqua((s) => s.phase === 'final');
    expect(vide.s.panne).toBe(true);
  });
});

describe('Le cinéma interactif', () => {
  it('a des histoires complètes, avec des bruits que le serveur sait trouver', () => {
    for (const h of HISTOIRES) {
      expect(h.milieu.length, h.id).toBeGreaterThanOrEqual(5);
      expect(h.fins).toHaveLength(4);
      for (const e of [h.debut, ...h.milieu, h.climax]) {
        expect(TOUS_LES_BRUITS, e.bruit).toHaveProperty([e.bruit]);
        expect(e.choix, e.texte).toHaveLength(4);
        // Voix enregistrée une seule fois : pas de prénom dans une situation.
        expect(e.texte).not.toContain('{j}');
        for (const c of e.choix) {
          expect(c.texte.length, c.texte).toBeLessThanOrEqual(60);
          expect(c.mal, c.mal).toContain('{j}');
          expect(c.bien.length, c.bien).toBeGreaterThan(10);
        }
      }
    }
  });

  it('joue une partie entière, à deux comme à huit, sans tuer deux fois', async () => {
    setMediasWeb(FAUX);
    for (const n of [2, 8]) {
      const b = salle<CinemaInteractifState>(cinemaInteractif, n, { scenes: 7 });
      await b.jusqua((s) => {
        expect(new Set(s.morts).size).toBe(s.morts.length);
        expect(s.issue?.texte ?? '').not.toContain('{j}');
        return s.phase === 'fin';
      });
      expect(Object.values(b.s.audio).every((a) => a.voix)).toBe(true);
      const survivants = n - b.s.morts.length;
      expect(b.s.fin).toBe(
        HISTOIRES.find((h) => h.id === b.s.histoire)!.fins[
          survivants === n ? 0 : survivants > 1 ? 1 : survivants === 1 ? 2 : 3
        ],
      );
      for (const id of Object.keys(b.s.players))
        if (!b.s.morts.includes(id)) expect(b.s.points[id]).toBeGreaterThanOrEqual(POINTS_VIVANT);
    }
  });

  it('suit la majorité, et prend la victime parmi ceux qui ont voté pour', async () => {
    for (let essai = 0; essai < 12; essai++) {
      const b = salle<CinemaInteractifState>(cinemaInteractif, 4);
      for (let i = 0; i < essai; i++) b.ctx.random();
      await b.jusqua((s) => s.phase === 'vote', false);
      b.act('p0', 'vote', { choix: 1 });
      expect(b.act('p0', 'vote', { choix: 2 })).toMatch(/déjà/);
      b.act('p1', 'vote', { choix: 3 });
      b.act('p2', 'vote', { choix: 3 });
      b.act('p3', 'vote', { choix: 0 });
      expect(b.s.issue!.choix).toBe(3);
      if (!b.s.issue!.bien) expect(['p1', 'p2']).toContain(b.s.issue!.joueur);
      expect(b.s.points.p0).toBe(0);
    }
  });

  it('continue sans voix ni internet', async () => {
    const b = salle<CinemaInteractifState>(cinemaInteractif, 3);
    await b.jusqua((s) => s.phase === 'final');
    expect(b.s.index).toBe(5);
  });
});

describe('Le réalisateur fou', () => {
  it('répartit les missions sans surcharger personne', async () => {
    setMediasWeb(FAUX);
    for (const n of [3, 4, 5, 6, 7, 12]) {
      const b = salle<RealisateurFouState>(realisateurFou, n);
      await b.jusqua((s) => s.phase === 'ecriture', false);
      const parJoueur = Object.keys(b.s.players).map((id) => b.s.plans.filter((p) => p.auteur === id).length);
      expect(Math.max(...parJoueur) - Math.min(...parJoueur)).toBeLessThanOrEqual(1);
      expect(Math.max(...parJoueur)).toBeLessThanOrEqual(4);
      expect(b.s.film!.titre).toBe('Film connu');
      for (const bande of new Set(b.s.plans.map((p) => p.bande)))
        expect(new Set(b.s.plans.filter((p) => p.bande === bande).map((p) => p.auteur)).size).toBeGreaterThan(1);
    }
  });

  it('projette les idées, paie la bande gagnante puis l’Oscar', async () => {
    setMediasWeb(FAUX);
    const b = salle<RealisateurFouState>(realisateurFou, 3, { films: 1 });
    await b.jusqua((s) => s.phase === 'projection');
    const p = b.pub<RealisateurFouPublic>().projection!;
    expect(p.replique).toContain(p.texte);
    expect(p.voix).toMatch(/^voix-/);
    expect(p.bruit).toMatch(/^son-/);
    await b.jusqua((s) => s.phase === 'vote', false);
    for (const id of ['p0', 'p1', 'p2']) b.act(id, 'vote', { choix: 1 });
    expect(b.s.gagnante).toBe(1);
    const plans = b.s.plans.filter((x) => x.bande === 1);
    expect(Object.values(b.s.points).reduce((x, y) => x + y)).toBe(plans.length * POINTS_FILM);
    const auteur = plans[0]!.auteur;
    expect(b.act(auteur, 'vote', { choix: 0 })).toMatch(/pour soi/);
    const avant = b.s.points[auteur]!;
    // Les auteurs restent secrets pendant le vote.
    expect(b.pub<RealisateurFouPublic>().plans.every((x) => x.auteur === null)).toBe(true);
    for (const id of ['p0', 'p1', 'p2'].filter((x) => x !== auteur)) b.act(id, 'vote', { choix: 0 });
    b.minuteur();
    expect(b.s.points[auteur]! - avant).toBe(2 * POINTS_OSCAR);
    await b.jusqua((s) => s.phase === 'final');
  });

  it('comble les blancs sans donner de points, et marche sans internet', async () => {
    const b = salle<RealisateurFouState>(realisateurFou, 4, { films: 2 });
    const titres = new Set<string>();
    await b.jusqua((s) => {
      if (s.film) titres.add(s.film.titre);
      return s.phase === 'final';
    }, false);
    expect(titres.size).toBe(2);
    expect(Object.values(b.s.points)).toEqual([0, 0, 0, 0]);
  });

  it('ne double pas la ponctuation', () => {
    expect(repliqueDe({ phrase: 'Voici : {x}.', texte: 'Au secours !' })).toBe('Voici : Au secours !');
    expect(repliqueDe({ phrase: 'Voici : {x}.', texte: 'Un chat.' })).toBe('Voici : Un chat.');
  });
});

describe('La boîte à outils', () => {
  const boite = () => salle<OutilsState>(outils, 2);
  it('lance des dés dans les bornes et garde les derniers', () => {
    const b = boite();
    for (let i = 0; i < 9; i++) b.act('p0', 'lancer', { nombre: 6, faces: 20 });
    const p = b.pub<OutilsPublic>();
    expect(p.lancer).toMatchObject({ n: 9, par: 'Joueur 0', faces: 20 });
    expect(p.lancer!.des.every((d) => d >= 1 && d <= 20)).toBe(true);
    expect(p.historique).toHaveLength(5);
    expect(b.act('p0', 'lancer', { nombre: 2, faces: 7 })).not.toBeNull();
  });
  it('compte le temps, avec pause et rallonge', () => {
    const b = boite();
    b.act('p0', 'minuteur', { geste: 'regler', secondes: 30 });
    b.act('p0', 'minuteur', { geste: 'lancer' });
    b.attendre(10_000);
    b.act('p1', 'minuteur', { geste: 'pause' });
    expect(b.s.minuteur).toMatchObject({ reste: 20_000, fin: 0 });
    b.act('p1', 'minuteur', { geste: 'lancer' });
    b.act('p1', 'minuteur', { geste: 'ajouter', secondes: 30 });
    expect(b.s.minuteur.reste).toBe(50_000);
    b.act('p0', 'outil', { outil: 'des' });
    b.minuteur();
    expect(b.s).toMatchObject({ outil: 'minuteur', minuteur: { reste: 0, fin: 0, sonne: 1 } });
  });
  it('tient les scores, invités compris, jusqu’au podium', () => {
    const b = boite();
    expect(b.act('p0', 'ajouter', { nom: 'Mamie' })).toBeNull();
    expect(b.act('p0', 'ajouter', { nom: 'Mamie' })).toMatch(/déjà/);
    b.act('p1', 'points', { id: 'invite-1', delta: 50 });
    b.act('p1', 'points', { id: 'p0', delta: -5 });
    expect(b.pub<OutilsPublic>().scores.map((x) => [x.name, x.points])).toEqual([
      ['Mamie', 50],
      ['Joueur 1', 0],
      ['Joueur 0', -5],
    ]);
    expect(b.act('p0', 'retirer', { id: 'p1' })).not.toBeNull();
    b.act('p0', 'terminer');
    expect(outils.isFinished(b.s)).toBe(true);
    expect(outils.calculateScores(b.s).map((x) => x.playerId)).toEqual(['p1', 'p0']);
  });
  it('classe les buzzers et les réarme', () => {
    const b = boite();
    b.act('p1', 'buzz');
    b.attendre(120);
    b.act('p0', 'buzz');
    expect(b.act('p0', 'buzz')).toMatch(/déjà/);
    expect(b.pub<OutilsPublic>().buzz).toEqual([
      { nom: 'Joueur 1', ecart: 0 },
      { nom: 'Joueur 0', ecart: 120 },
    ]);
    b.act('p0', 'rearmer');
    expect(b.s.buzz).toEqual([]);
  });
  it('tire au sort sans oublier personne', () => {
    const b = boite();
    for (const nom of ['A', 'B', 'C']) b.act('p0', 'ajouter', { nom });
    b.act('p0', 'tirer', { quoi: 'equipes2' });
    expect(b.s.tirage!.groupes.map((g) => g.length)).toEqual([3, 2]);
    expect(new Set(b.s.tirage!.groupes.flat()).size).toBe(5);
    b.act('p0', 'tirer', { quoi: 'nombre', max: 10 });
    expect(Number(b.s.tirage!.groupes[0]![0])).toBeLessThanOrEqual(10);
  });
  it('laisse entrer un joueur en cours de route', () => {
    const b = boite();
    const s = outils.onPlayerJoin(b.s, { id: 'z', name: 'Zoé' }, b.ctx);
    expect(s.lignes.z).toBe('Zoé');
  });
});
