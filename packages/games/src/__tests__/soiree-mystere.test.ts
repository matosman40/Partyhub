import { afterEach, describe, expect, it } from 'vitest';
import type { GameContext, GameModule, PlayerRef } from '@partyhub/shared';
import { forgetDrawn } from '../common/deck.js';
import { AFFAIRES, NOMS_TRAITS, TRACES, TRAITS } from '../enquete-impossible/affaires.js';
import {
  enqueteImpossible,
  monterAffaire,
  POINTS_ARRESTATION,
  POINTS_BON_VOTE,
  POINTS_COMPLICE,
  POINTS_EVASION,
  type EnquetePrivate,
  type EnqueteState,
} from '../enquete-impossible/module.js';
import {
  combienDeRepliques,
  grandDoublage,
  POINTS_JOUE,
  POINTS_VOTE,
  type GrandDoublagePublic,
  type GrandDoublageState,
} from '../grand-doublage/module.js';
import { CONSIGNES, SCENES } from '../grand-doublage/scenes.js';
import { PERSONNAGES_FILM } from '../qui-suis-je-cinema/identites.js';
import {
  bonneIdentite,
  flouDe,
  identiteDe,
  PERTE_PAR_TOUR,
  POINTS_MENTEUR,
  POINTS_TROUVE,
  PRIX_INDICE,
  quiSuisJeCinema,
  type QuiSuisJePrivate,
  type QuiSuisJePublic,
  type QuiSuisJeState,
} from '../qui-suis-je-cinema/module.js';
import { setMediasWeb, type MediasWeb } from '../web/medias.js';
import { TOUS_LES_BRUITS } from '../web/sons.js';

const FAUX: MediasWeb = {
  image: async () => null,
  gif: async () => null,
  son: async () => null,
  film: async () => null,
  filmConnu: async () => null,
  vedettes: async (n) =>
    Array.from({ length: n }, (_, i) => ({
      nom: `Vedette Numéro${i}`,
      films: ['Film A', 'Film B'],
      femme: i % 2 === 0,
      photo: `photo${i}`,
    })),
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

const SON = `data:audio/webm;base64,${'A'.repeat(40)}`;
const joueurs = (s: { players: Record<string, string> }) => Object.keys(s.players);

describe('Le grand doublage', () => {
  it('a des scènes complètes, avec des bruits que le serveur sait trouver', () => {
    expect(new Set(SCENES.map((s) => s.id)).size).toBe(SCENES.length);
    for (const s of SCENES) {
      expect(TOUS_LES_BRUITS, s.bruit).toHaveProperty([s.bruit]);
      expect(s.repliques, s.titre).toHaveLength(8);
      for (const r of s.repliques) {
        expect(r.qui.length, r.qui).toBeGreaterThan(1);
        // Six secondes de micro : au-delà, la réplique serait coupée.
        expect(r.texte.length, r.texte).toBeLessThanOrEqual(95);
      }
    }
    expect(CONSIGNES.length).toBeGreaterThanOrEqual(8);
  });

  it('partage les répliques, passe les voix dans l’ordre et paie les votes', async () => {
    setMediasWeb(FAUX);
    for (const n of [3, 5, 10]) {
      const b = salle<GrandDoublageState>(grandDoublage, n, { scenes: 1 });
      await b.jusqua((s) => s.phase === 'studio', false);
      expect(b.s.distribution).toHaveLength(combienDeRepliques(n));
      expect(
        Math.max(...joueurs(b.s).map((id) => b.s.distribution.filter((x) => x === id).length)),
      ).toBeLessThanOrEqual(2);
      const autre = joueurs(b.s).find((id) => id !== b.s.distribution[0])!;
      expect(b.act(autre, 'prise', { n: 0, son: SON })).not.toBeNull();
      // La réplique 2 manque : la scène saute par-dessus.
      b.s.distribution.forEach((id, i) => i !== 2 && expect(b.act(id, 'prise', { n: i, son: SON })).toBeNull());
      for (const id of new Set(b.s.distribution)) b.act(id, 'pret');
      const vues: number[] = [];
      while (b.s.phase === 'projection') {
        vues.push(b.pub<GrandDoublagePublic>().replique!.n);
        expect(grandDoublage.getHostState(b.s)).toEqual({ son: SON });
        expect(JSON.stringify(b.pub())).not.toContain('base64');
        b.minuteur();
      }
      expect(vues).toEqual(b.s.distribution.map((_, i) => i).filter((i) => i !== 2));
      expect(b.s.phase).toBe('vote');
      const liste = b.pub<GrandDoublagePublic>().doubleurs.map((d) => d.name);
      const elu = joueurs(b.s).find((id) => b.s.players[id] === liste[0])!;
      expect(b.act(elu, 'vote', { choix: 0 })).toMatch(/pour soi/);
      for (const id of joueurs(b.s).filter((x) => x !== elu)) b.act(id, 'vote', { choix: 0 });
      if (b.s.phase === 'vote') b.minuteur();
      const prises = b.s.distribution.filter((x, i) => x === elu && i !== 2).length;
      expect(b.s.points[elu]).toBe((n - 1) * POINTS_VOTE + prises * POINTS_JOUE);
      await b.jusqua((s) => s.phase === 'final');
    }
  });

  it('avance quand personne n’enregistre', async () => {
    const b = salle<GrandDoublageState>(grandDoublage, 3);
    await b.jusqua((s) => s.phase === 'final');
    expect(b.s.numero).toBe(3);
  });
});

describe('Qui suis-je ? Version cinéma', () => {
  it('a des personnages uniques, avec trois indices qui ne donnent pas le nom', () => {
    expect(new Set(PERSONNAGES_FILM.map((p) => p.nom)).size).toBe(PERSONNAGES_FILM.length);
    expect(PERSONNAGES_FILM.length).toBeGreaterThan(50);
    for (const p of PERSONNAGES_FILM) {
      expect(p.indices, p.nom).toHaveLength(3);
      for (const i of p.indices) expect(bonneIdentite(i, p.nom), `${p.nom} : ${i}`).toBe(false);
    }
  });

  it('reconnaît un nom incomplet, mais pas un mot trop vague', () => {
    expect(bonneIdentite('vador', 'Dark Vador')).toBe(true);
    expect(bonneIdentite('Rose', 'Rose de Titanic')).toBe(true);
    expect(bonneIdentite('le parrain', 'Le Parrain')).toBe(true);
    expect(bonneIdentite('Titanic', 'Rose de Titanic')).toBe(false);
    expect(bonneIdentite('de', 'Rose de Titanic')).toBe(false);
    expect(bonneIdentite('Batman', 'Superman')).toBe(false);
  });

  it('ne dit jamais son identité au joueur, ni sur la TV', async () => {
    setMediasWeb(FAUX);
    const b = salle<QuiSuisJeState>(quiSuisJeCinema, 4);
    await b.jusqua((s) => s.phase === 'questions', false);
    const moi = b.s.ordre[0]!;
    const secret = b.s.identites[moi]!.nom;
    const vue = quiSuisJeCinema.getPlayerState(b.s, moi) as QuiSuisJePrivate;
    expect(vue.aMoi).toBe(true);
    expect(JSON.stringify(vue)).not.toContain(secret);
    expect(JSON.stringify(b.pub())).not.toContain(secret);
    const voisin = quiSuisJeCinema.getPlayerState(b.s, b.s.ordre[1]!) as QuiSuisJePrivate;
    expect(voisin.autres.find((a) => a.enCours)!.identite).toBe(secret);
    // Mode mixte : la moitié sont des vedettes, avec leur photo.
    expect(Object.values(b.s.identites).filter((i) => i.photo)).toHaveLength(2);
  });

  it('compte les réponses, puis paie celui qui trouve', async () => {
    const b = salle<QuiSuisJeState>(quiSuisJeCinema, 4, { qui: 'personnages' });
    await b.jusqua((s) => s.phase === 'questions', false);
    const moi = b.s.ordre[0]!;
    const [x, y, z] = joueurs(b.s).filter((id) => id !== moi) as [string, string, string];
    expect(joueurs(b.s).filter((id) => id !== moi)).toContain(b.s.menteur);
    b.act(x, 'reponse', { rep: 'oui' });
    // On peut changer d’avis tant que les autres n’ont pas répondu.
    b.act(x, 'reponse', { rep: 'non' });
    b.act(y, 'reponse', { rep: 'non' });
    expect(b.pub<QuiSuisJePublic>().dernier).toBeNull();
    b.act(z, 'reponse', { rep: 'bof' });
    expect(b.pub<QuiSuisJePublic>()).toMatchObject({ question: 1, dernier: { oui: 0, non: 2, bof: 1 }, ontRepondu: 0 });
    expect(b.act(moi, 'reponse', { rep: 'oui' })).not.toBeNull();
    b.act(moi, 'indice');
    expect(b.act(moi, 'indice')).toMatch(/Un seul/);
    b.act(moi, 'essai', { texte: 'Personne' });
    expect(b.pub<QuiSuisJePublic>().rates).toEqual(['Personne']);
    b.act(moi, 'essai', { texte: b.s.identites[moi]!.nom });
    expect(b.s.phase).toBe('trouve');
    expect(b.s.points[moi]).toBe(POINTS_TROUVE - PRIX_INDICE);
  });

  it('paie le menteur quand le tour échoue, et baisse la prime ensuite', async () => {
    const b = salle<QuiSuisJeState>(quiSuisJeCinema, 3, { qui: 'personnages', tours: 2 });
    await b.jusqua((s) => s.phase === 'questions', false);
    const moi = b.s.ordre[0]!;
    const menteur = b.s.menteur!;
    for (const id of joueurs(b.s)) if (id !== moi) b.act(id, 'reponse', { rep: 'oui' });
    b.act(moi, 'essai', { texte: 'Personne' });
    b.act(moi, 'essai', { texte: 'Toujours pas' });
    expect(b.s.points[menteur]).toBe(POINTS_MENTEUR);
    await b.jusqua((s) => s.phase === 'questions' && s.tour === 2 && s.ordre[s.index] === moi, false);
    const avant = b.s.points[moi]!;
    b.act(moi, 'essai', { texte: b.s.identites[moi]!.nom });
    expect(b.s.points[moi]! - avant).toBe(POINTS_TROUVE - PERTE_PAR_TOUR);
    await b.jusqua((s) => s.phase === 'final');
  });

  it('va au bout avec des robots, et la photo s’éclaircit', async () => {
    setMediasWeb(FAUX);
    const b = salle<QuiSuisJeState>(quiSuisJeCinema, 6, { qui: 'acteurs' });
    await b.jusqua((s) => s.phase === 'final');
    expect([1, 2, 3, 4, 5].map(flouDe)).toEqual([26, 17, 8, 4, 4]);
    const v = identiteDe({ nom: 'Zoé Martin', films: ['X'], femme: true, photo: null });
    expect(v.indices).toEqual(['une actrice', 'j’ai joué dans « X »', 'mes initiales : Z. M.']);
  });
});

describe('L’enquête impossible', () => {
  it('a des affaires et des traces sans prénom, avec des bruits connus', () => {
    for (const a of AFFAIRES) expect(TOUS_LES_BRUITS, a.bruit).toHaveProperty([a.bruit]);
    for (const t of NOMS_TRAITS) for (const v of TRAITS[t].valeurs) expect(TRACES[t](v)).toContain(v);
  });

  it('n’a toujours qu’une réponse : seul le coupable a les trois traces', () => {
    let graine = 3;
    const random = () => (graine = (graine * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 300; i++) {
      const n = 3 + (i % 8);
      const ids = Array.from({ length: n }, (_, k) => `p${k}`);
      const a = monterAffaire(ids, random);
      const communs = (id: string) => a.traces.filter((t) => a.fiches[id]![t] === a.fiches[a.coupable]![t]).length;
      for (const id of ids) {
        if (id === a.coupable) expect(communs(id)).toBe(3);
        else expect([1, 2]).toContain(communs(id));
      }
      expect(a.complice !== null).toBe(n >= 6);
      expect(a.complice).not.toBe(a.coupable);
    }
  });

  it('donne des témoignages vrais, dont un innocent qui a vu le coupable', async () => {
    const b = salle<EnqueteState>(enqueteImpossible, 5);
    await b.jusqua((s) => s.phase === 'vote', false);
    const vus = joueurs(b.s)
      .filter((id) => id !== b.s.coupable)
      .flatMap((id) => b.s.temoignages[id]!);
    expect(vus.some((t) => t.sur === b.s.coupable && b.s.traces.includes(t.trait))).toBe(true);
    for (const id of joueurs(b.s)) {
      const vue = enqueteImpossible.getPlayerState(b.s, id) as EnquetePrivate;
      expect(vue.temoignages).toHaveLength(3);
      expect(new Set(vue.temoignages.map((t) => `${t.name}${t.trait}`)).size).toBe(3);
      expect(b.s.temoignages[id]!.every((t) => t.sur !== id)).toBe(true);
    }
  });

  it('garde le rôle secret, sauf entre complices', async () => {
    const b = salle<EnqueteState>(enqueteImpossible, 7);
    await b.jusqua((s) => s.phase === 'debat', false);
    const vue = (id: string) => enqueteImpossible.getPlayerState(b.s, id) as EnquetePrivate;
    const innocent = joueurs(b.s).find((id) => id !== b.s.coupable && id !== b.s.complice)!;
    expect(vue(innocent)).toMatchObject({ role: 'innocent', partenaire: null, trahis: [] });
    expect(vue(b.s.complice!).partenaire).toBe(b.s.players[b.s.coupable]);
    expect(vue(b.s.coupable).trahis).toHaveLength(1);
    expect(JSON.stringify(b.pub())).not.toContain('"coupable"');
  });

  it('paie les innocents si le vote est bon, le coupable et son complice sinon', async () => {
    for (const bon of [true, false]) {
      const b = salle<EnqueteState>(enqueteImpossible, 6);
      await b.jusqua((s) => s.phase === 'vote', false);
      const { coupable, complice } = b.s;
      const innocents = joueurs(b.s).filter((id) => id !== coupable && id !== complice);
      const cible = bon ? coupable : innocents[0]!;
      const n = (id: string) => ({ choix: joueurs(b.s).indexOf(id) });
      expect(b.act(cible, 'vote', n(cible))).toMatch(/soi-même/);
      for (const id of joueurs(b.s)) b.act(id, 'vote', n(id === cible ? innocents[1]! : cible));
      expect(b.s.attrape).toBe(bon);
      expect(b.s.points[innocents[2]!]).toBe(bon ? POINTS_BON_VOTE + POINTS_ARRESTATION : 0);
      expect(b.s.points[coupable]).toBe(bon ? 0 : POINTS_EVASION);
      expect(b.s.points[complice!]).toBe(bon ? 0 : POINTS_COMPLICE);
    }
  });

  it('une égalité laisse filer le coupable, et la partie va au bout', async () => {
    setMediasWeb(FAUX);
    const b = salle<EnqueteState>(enqueteImpossible, 3, { affaires: 2 });
    await b.jusqua((s) => s.phase === 'vote', false);
    b.minuteur();
    expect(b.s).toMatchObject({ phase: 'verdict', attrape: false, accuse: null });
    await b.jusqua((s) => s.phase === 'final');
    expect(b.s.numero).toBe(2);
  });
});
