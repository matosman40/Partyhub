import { z } from 'zod';
import type { GameContext, GameModule } from '@partyhub/shared';
import { croquisSchema, type Trait } from '../common/croquis.js';
import { freshDeck, markDrawn } from '../common/deck.js';
import {
  addPoints,
  directory,
  everyConnectedDone,
  fail,
  normalizeText,
  ok,
  rankEntries,
  shuffle,
} from '../common/engine.js';
import { communs, nom, passer, rang, SUITE, type EtatSoiree } from '../common/soiree.js';
import { PHRASES } from './textes.js';

/**
 * Le téléphone dessiné : chacun écrit une phrase, le voisin la dessine, le suivant devine le dessin, et ainsi de
 * suite. Les carnets tournent tous en même temps. À la fin, la TV déroule chaque carnet et l’on vote pour sa page la
 * plus drôle.
 */
export const telephoneSettingsSchema = z.object({
  manches: z.number().int().min(1).max(3).default(1),
  dessin: z.number().int().min(45).max(120).default(75),
});
export type TelephoneSettings = z.infer<typeof telephoneSettingsSchema>;
export type TelephonePhase = 'ready' | 'ecrire' | 'dessiner' | 'deviner' | 'lecture' | 'vote' | 'bilan' | 'final';

export const PHRASE_MAX = 90;
/** Au-delà de sept pages, tout le monde a oublié le début. */
const PAGES_MAX = 7;
const ECRIRE_MS = 70_000;
const DEVINER_MS = 45_000;
const VOTE_MS = 20_000;
const BILAN_MS = 6000;
export const POINTS_VOTE = 50;
export const POINTS_MIRACLE = 30;

export interface Page {
  auteur: string;
  texte: string | null;
  dessin: Trait[] | null;
}

const texteSchema = z.object({ texte: z.string().trim().min(1).max(PHRASE_MAX) });
const dessinSchema = z.object({ traits: croquisSchema, fini: z.boolean() });
const voteSchema = z.object({ page: z.number().int().min(0).max(PAGES_MAX) });

export interface TelephoneState extends EtatSoiree {
  phase: TelephonePhase;
  settings: TelephoneSettings;
  manche: number;
  /** Ordre de la ronde : le carnet passe toujours au suivant. */
  ronde: string[];
  /** Un carnet par joueur, dans l’ordre de la ronde. */
  carnets: Page[][];
  /** Page en cours d’écriture, la même pour tous les carnets. */
  etape: number;
  rendus: Record<string, Page>;
  /** Dessins en cours : ils sont gardés si le temps s’arrête. */
  brouillons: Record<string, Trait[]>;
  idees: Record<string, string[]>;
  lu: number;
  page: number;
  votes: Record<string, number>;
}

/** Nombre impair, pour finir sur une devinette, et jamais deux fois la même personne sur un carnet. */
export function nombreDePages(joueurs: number): number {
  const n = Math.min(joueurs, PAGES_MAX);
  return n % 2 === 0 ? n - 1 : n;
}

const total = (s: TelephoneState) => nombreDePages(s.ronde.length);
/** Carnet que ce joueur a en main à l’étape en cours. */
const enMain = (s: TelephoneState, id: string) => {
  const n = s.ronde.length;
  return (((s.ronde.indexOf(id) - s.etape) % n) + n) % n;
};

function ouvrirManche(prev: TelephoneState, ctx: GameContext): TelephoneState {
  if (prev.manche >= prev.settings.manches) return passer(prev, 'final', 0, ctx);
  const ronde = shuffle(Object.keys(prev.players), ctx.random);
  const pile = freshDeck('telephone:phrases', PHRASES, ctx.random);
  const idees = Object.fromEntries(ronde.map((id, i) => [id, pile.slice(i * 3, i * 3 + 3)]));
  Object.values(idees).forEach((l) => markDrawn('telephone:phrases', l[0]));
  return passer(
    {
      ...prev,
      manche: prev.manche + 1,
      ronde,
      carnets: ronde.map(() => []),
      etape: 0,
      rendus: {},
      brouillons: {},
      idees,
    },
    'ecrire',
    ECRIRE_MS,
    ctx,
  );
}

/** Tout le monde a fini, ou le temps est passé : les pages entrent dans les carnets, qui passent au voisin. */
function tourner(prev: TelephoneState, ctx: GameContext): TelephoneState {
  const carnets = prev.carnets.map((c) => [...c]);
  for (const id of prev.ronde) {
    const secours: Page = {
      auteur: id,
      texte:
        prev.phase === 'dessiner' ? null : prev.phase === 'ecrire' ? (prev.idees[id]?.[0] ?? 'Rien') : 'Aucune idée',
      dessin: prev.phase === 'dessiner' ? (prev.brouillons[id] ?? []) : null,
    };
    carnets[enMain(prev, id)]!.push(prev.rendus[id] ?? secours);
  }
  const s = { ...prev, carnets, etape: prev.etape + 1, rendus: {}, brouillons: {} };
  if (s.etape >= total(s)) return lire(s, 0, 0, ctx);
  return s.etape % 2 === 1
    ? passer(s, 'dessiner', s.settings.dessin * 1000, ctx)
    : passer(s, 'deviner', DEVINER_MS, ctx);
}

function lire(s: TelephoneState, lu: number, page: number, ctx: GameContext): TelephoneState {
  const carnet = s.carnets[lu];
  if (!carnet) return ouvrirManche(s, ctx);
  if (page >= carnet.length) return passer({ ...s, votes: {} }, 'vote', VOTE_MS, ctx);
  return passer({ ...s, lu, page }, 'lecture', carnet[page]!.dessin ? 7500 : 5000, ctx);
}

/** La phrase est revenue intacte. */
const miracle = (carnet: Page[]) =>
  normalizeText(carnet[0]?.texte ?? '') === normalizeText(carnet[carnet.length - 1]?.texte ?? ' ');

function compter(s: TelephoneState, ctx: GameContext): TelephoneState {
  const carnet = s.carnets[s.lu]!;
  let { points } = s;
  for (const page of Object.values(s.votes)) points = addPoints(points, carnet[page]!.auteur, POINTS_VOTE);
  if (miracle(carnet)) for (const p of carnet) points = addPoints(points, p.auteur, POINTS_MIRACLE);
  return passer({ ...s, points }, 'bilan', BILAN_MS, ctx);
}

function avance(s: TelephoneState, ctx: GameContext): TelephoneState {
  switch (s.phase) {
    case 'ecrire':
    case 'dessiner':
    case 'deviner':
      return tourner(s, ctx);
    case 'lecture':
      return lire(s, s.lu, s.page + 1, ctx);
    case 'vote':
      return compter(s, ctx);
    case 'bilan':
      return lire(s, s.lu + 1, 0, ctx);
    default:
      return s;
  }
}

function rendre(s: TelephoneState, page: Page, ctx: GameContext): TelephoneState {
  const next = { ...s, rendus: { ...s.rendus, [page.auteur]: page } };
  return everyConnectedDone(ctx, s.ronde, (id) => id in next.rendus) ? tourner(next, ctx) : next;
}

function publicView(s: TelephoneState) {
  const lecture = s.phase === 'lecture' || s.phase === 'vote' || s.phase === 'bilan';
  const carnet = lecture ? (s.carnets[s.lu] ?? []) : [];
  const travail = s.phase === 'ecrire' || s.phase === 'dessiner' || s.phase === 'deviner';
  const voix = carnet.map((_, i) => Object.values(s.votes).filter((v) => v === i).length);
  const max = Math.max(0, ...voix);
  return {
    mode: 'telephone-dessine' as const,
    phase: s.phase,
    manche: s.manche,
    manches: s.settings.manches,
    etape: s.etape + 1,
    etapes: s.ronde.length > 0 ? total(s) : 0,
    attente: travail ? s.ronde.filter((id) => !(id in s.rendus)).map((id) => nom(s, id)) : [],
    carnet: lecture
      ? {
          numero: s.lu + 1,
          total: s.carnets.length,
          proprietaire: nom(s, s.ronde[s.lu]!),
          page: s.page,
          // Pendant la lecture, une page n’existe que quand la TV l’a tournée.
          pages: carnet
            .slice(0, s.phase === 'lecture' ? s.page + 1 : undefined)
            .map((p) => ({ auteur: nom(s, p.auteur), texte: p.texte, dessin: p.dessin })),
          miracle: s.phase === 'bilan' && miracle(carnet),
          voix: s.phase === 'bilan' ? voix : [],
          gagnantes: s.phase === 'bilan' && max > 0 ? voix.flatMap((v, i) => (v === max ? [i] : [])) : [],
        }
      : null,
    votants: Object.keys(s.votes).length,
    joueurs: Object.keys(s.players).length,
    endsAt: s.endsAt,
    durationMs: s.dureeMs,
    ranking: rankEntries(s.players, s.points),
  };
}
export type TelephonePublic = ReturnType<typeof publicView>;

function privateView(s: TelephoneState, id: string) {
  const travail = s.phase === 'dessiner' || s.phase === 'deviner';
  const carnet = travail && s.ronde.includes(id) ? s.carnets[enMain(s, id)] : undefined;
  const avant = carnet?.[carnet.length - 1];
  return {
    points: s.points[id] ?? 0,
    rank: rang(s, id),
    rendu: id in s.rendus,
    idees: s.phase === 'ecrire' ? (s.idees[id] ?? []) : [],
    /** La page d’avant, et elle seule. */
    recu: avant ? { texte: avant.texte, dessin: avant.dessin } : null,
    vote: s.votes[id] ?? null,
    mesPages: s.phase === 'vote' ? (s.carnets[s.lu] ?? []).flatMap((p, i) => (p.auteur === id ? [i] : [])) : [],
  };
}
export type TelephonePrivate = ReturnType<typeof privateView>;

export const telephoneDessine: GameModule<TelephoneState, TelephoneSettings> = {
  manifest: {
    id: 'telephone-dessine',
    name: 'Le téléphone dessiné',
    description:
      'Écrivez une phrase, votre voisin la dessine, le suivant devine le dessin. À l’arrivée, plus rien ne ressemble à rien, et la TV montre qui a tout cassé.',
    icon: '☎️',
    category: 'quiz',
    version: '1.0.0',
    apiVersion: 1,
    minPlayers: 3,
    maxPlayers: 10,
    durationMin: 12,
    notice: {
      goal: 'Faire passer une phrase de main en main, un dessin sur deux.',
      steps: [
        'Chacun écrit une phrase sur son téléphone.',
        'Le carnet passe au voisin, qui dessine la phrase. Le suivant ne voit que le dessin, et devine.',
        'La TV déroule chaque carnet, page après page.',
        'Votez pour la page la plus drôle : 50 points par vote pour son auteur.',
      ],
      tips: [
        'En panne d’idée ? Le bouton « Souffler » en propose une.',
        'Une phrase qui revient intacte rapporte 30 points à toute la chaîne. Ça n’arrive jamais.',
      ],
    },
  },
  settingsSchema: telephoneSettingsSchema,
  defaultSettings: telephoneSettingsSchema.parse({}),
  actions: { texte: texteSchema, dessin: dessinSchema, vote: voteSchema },

  initialize: (settings, players) => ({
    phase: 'ready',
    settings: telephoneSettingsSchema.parse(settings),
    players: directory(players),
    points: Object.fromEntries(players.map((p) => [p.id, 0])),
    manche: 0,
    ronde: [],
    carnets: [],
    etape: 0,
    rendus: {},
    brouillons: {},
    idees: {},
    lu: 0,
    page: 0,
    votes: {},
    endsAt: 0,
    dureeMs: 0,
  }),
  ...communs<TelephoneState>(),

  start(s, ctx) {
    if (s.phase !== 'ready') return fail('La partie a déjà commencé');
    if (Object.keys(s.players).length < 3) return fail('Il faut au moins trois joueurs');
    return ok(ouvrirManche(s, ctx));
  },

  handleAction(s, p, type, payload, ctx) {
    if (!(p.id in s.players)) return fail('Joueur inconnu dans cette partie');
    if (type === 'vote') {
      if (s.phase !== 'vote') return fail('Pas de vote maintenant');
      const parsed = voteSchema.safeParse(payload);
      const page = parsed.success ? s.carnets[s.lu]?.[parsed.data.page] : undefined;
      if (!parsed.success || !page) return fail('Page inconnue');
      if (page.auteur === p.id) return fail('On ne vote pas pour soi');
      if (p.id in s.votes) return fail('Vote déjà enregistré');
      const next = { ...s, votes: { ...s.votes, [p.id]: parsed.data.page } };
      return ok(everyConnectedDone(ctx, s.ronde, (id) => id in next.votes) ? compter(next, ctx) : next);
    }
    if (p.id in s.rendus) return fail('Votre page est déjà rendue');
    if (type === 'texte') {
      if (s.phase !== 'ecrire' && s.phase !== 'deviner') return fail('Ce n’est pas le moment d’écrire');
      const parsed = texteSchema.safeParse(payload);
      if (!parsed.success) return fail('Écrivez quelque chose, en 90 caractères au plus');
      return ok(rendre(s, { auteur: p.id, texte: parsed.data.texte, dessin: null }, ctx));
    }
    if (type === 'dessin') {
      if (s.phase !== 'dessiner') return fail('Ce n’est pas le moment de dessiner');
      const parsed = dessinSchema.safeParse(payload);
      if (!parsed.success) return fail('Dessin trop chargé');
      if (!parsed.data.fini) return ok({ ...s, brouillons: { ...s.brouillons, [p.id]: parsed.data.traits } });
      return ok(rendre(s, { auteur: p.id, texte: null, dessin: parsed.data.traits }, ctx));
    }
    return fail('Action inconnue');
  },

  onTimer: (s, key, ctx) => (key === SUITE ? avance(s, ctx) : s),
  nextRound: avance,
  end: (s, ctx) => passer(s, 'final', 0, ctx),
  getPublicState: publicView,
  getPlayerState: privateView,
  getHostState: () => ({}),

  suggest(s, id, random) {
    const key = `${s.phase}-${s.manche}-${s.etape}-${s.lu}`;
    if (id in s.rendus) return null;
    if (s.phase === 'ecrire' || s.phase === 'deviner')
      return { type: 'texte', payload: { texte: PHRASES[Math.floor(random() * PHRASES.length)]! }, key };
    if (s.phase === 'dessiner') {
      // Le robot gribouille : c’est souvent plus clair que les vrais joueurs.
      const p = Array.from({ length: 24 }, () => Math.round(150 + random() * 700));
      return { type: 'dessin', payload: { traits: [{ c: Math.floor(random() * 7), l: 18, p }], fini: true }, key };
    }
    if (s.phase === 'vote' && !(id in s.votes)) {
      const choix = (s.carnets[s.lu] ?? []).flatMap((p, i) => (p.auteur === id ? [] : [i]));
      return choix.length > 0
        ? { type: 'vote', payload: { page: choix[Math.floor(random() * choix.length)]! }, key }
        : null;
    }
    return null;
  },
};
