import { z } from 'zod';
import type { GameContext, GameModule, PlayerRef } from '@partyhub/shared';
import { freshDeck, markDrawn } from '../common/deck.js';
import { addPoints, directory, everyConnectedDone, fail, ok, rankEntries, shuffle } from '../common/engine.js';
import {
  cartesRecues,
  ecrireCartes,
  meler,
  nouveauTravailIa,
  travailIa,
  type RecettesIa,
} from '../common/ia-cartes.js';
import { communs, entrer, nom, passer, rang, SUITE, type EtatSoiree } from '../common/soiree.js';
import { IDEES, PHRASES } from './textes.js';

/**
 * La phrase qui tue : la TV affiche une phrase à finir, chacun écrit la suite. Les réponses passent une par une, sans
 * nom, puis tout le monde vote. Faire l’unanimité, c’est le coup fatal.
 */
export const phraseSettingsSchema = z.object({ manches: z.number().int().min(3).max(12).default(6) });
export type PhraseSettings = z.infer<typeof phraseSettingsSchema>;
export type PhrasePhase = 'ready' | 'ecriture' | 'lecture' | 'vote' | 'bilan' | 'final';

export const REPONSE_MAX = 90;
export const POINTS_VOTE = 50;
export const POINTS_FATAL = 50;
const ECRITURE_MS = 60_000;
const LECTURE_MS = 4500;
const VOTE_MS = 35_000;
const BILAN_MS = 10_000;
const IDEES_PAR_JOUEUR = 5;
const DECK = 'phrase-qui-tue:phrases';

const reponseSchema = z.object({ texte: z.string().trim().min(1).max(REPONSE_MAX) });
const voteSchema = z.object({ choix: z.number().int().min(0).max(20) });

export interface PhraseState extends EtatSoiree {
  phase: PhrasePhase;
  settings: PhraseSettings;
  manche: number;
  pile: string[];
  phrase: string;
  idees: Record<string, string[]>;
  reponses: Record<string, string>;
  /** Ordre de passage, tiré au sort : il ne dit pas qui a écrit. */
  ordre: string[];
  lue: number;
  votes: Record<string, string>;
  iaJob: string | null;
}

const RECETTES: RecettesIa = {
  phrases: {
    quoi: 'Début de phrase drôle et noir à compléter, sur la vie d’adulte (couple, famille, travail, voisins, enterrements), qui finit toujours par « c’est… » et accepte mille réponses.',
    exemples: PHRASES,
    combien: 12,
    max: 90,
    valide: (c) => /c’est ?(…|\.\.\.)$/.test(c),
  },
};

const ids = (s: PhraseState) => Object.keys(s.players);
const electeurs = (s: PhraseState) => ids(s).filter((id) => s.ordre.some((x) => x !== id));
const votesPour = (s: PhraseState, id: string) => Object.values(s.votes).filter((v) => v === id).length;
/** Tous les autres votants ont choisi cette réponse : il en faut au moins deux. */
const fatal = (s: PhraseState, id: string) => {
  const autres = Object.keys(s.votes).filter((v) => v !== id);
  return autres.length >= 2 && autres.every((v) => s.votes[v] === id);
};
const tempsLecture = (texte: string) => LECTURE_MS + texte.length * 25;

function ouvrir(s: PhraseState, ctx: GameContext): PhraseState {
  if (s.manche >= s.settings.manches) return passer(s, 'final', 0, ctx);
  const pile = s.pile.length > 0 ? s.pile : freshDeck(DECK, PHRASES, ctx.random);
  const phrase = pile[0]!;
  markDrawn(DECK, phrase);
  const melange = shuffle(IDEES, ctx.random);
  const idees = Object.fromEntries(
    ids(s).map((id, i) => [
      id,
      Array.from({ length: IDEES_PAR_JOUEUR }, (_, k) => melange[(i * IDEES_PAR_JOUEUR + k) % melange.length]!),
    ]),
  );
  return passer(
    {
      ...s,
      manche: s.manche + 1,
      pile: pile.slice(1),
      phrase,
      idees,
      reponses: {},
      ordre: [],
      lue: 0,
      votes: {},
    },
    'ecriture',
    ECRITURE_MS,
    ctx,
  );
}

function lire(s: PhraseState, lue: number, ctx: GameContext): PhraseState {
  return passer({ ...s, lue }, 'lecture', tempsLecture(s.reponses[s.ordre[lue]!]!), ctx);
}

function apresEcriture(s: PhraseState, ctx: GameContext): PhraseState {
  const ordre = shuffle(Object.keys(s.reponses), ctx.random);
  return ordre.length === 0 ? ouvrir(s, ctx) : lire({ ...s, ordre }, 0, ctx);
}

function compter(s: PhraseState, ctx: GameContext): PhraseState {
  let { points } = s;
  for (const id of Object.values(s.votes)) points = addPoints(points, id, POINTS_VOTE);
  for (const id of s.ordre) if (fatal(s, id)) points = addPoints(points, id, POINTS_FATAL);
  return passer({ ...s, points }, 'bilan', BILAN_MS, ctx);
}

function avance(s: PhraseState, ctx: GameContext): PhraseState {
  switch (s.phase) {
    case 'ecriture':
      return apresEcriture(s, ctx);
    case 'lecture':
      if (s.lue + 1 < s.ordre.length) return lire(s, s.lue + 1, ctx);
      return s.ordre.length < 2 ? compter(s, ctx) : passer(s, 'vote', VOTE_MS, ctx);
    case 'vote':
      return compter(s, ctx);
    case 'bilan':
      return ouvrir(s, ctx);
    default:
      return s;
  }
}

function publicView(s: PhraseState) {
  const max = Math.max(0, ...s.ordre.map((id) => votesPour(s, id)));
  return {
    mode: 'phrase-qui-tue' as const,
    phase: s.phase,
    manche: s.manche,
    total: s.settings.manches,
    phrase: s.phrase,
    /** Réponse lue à l’écran, sans son auteur. */
    lecture:
      s.phase === 'lecture'
        ? { numero: s.lue + 1, total: s.ordre.length, texte: s.reponses[s.ordre[s.lue]!] ?? '' }
        : null,
    reponses: s.phase === 'vote' ? s.ordre.map((id) => s.reponses[id] ?? '') : [],
    bilan:
      s.phase === 'bilan'
        ? s.ordre
            .map((id) => ({
              name: nom(s, id),
              texte: s.reponses[id] ?? '',
              votes: votesPour(s, id),
              gagnant: max > 0 && votesPour(s, id) === max,
              fatal: fatal(s, id),
            }))
            .sort((a, b) => b.votes - a.votes)
        : [],
    attente:
      s.phase === 'ecriture'
        ? ids(s)
            .filter((id) => !(id in s.reponses))
            .map((id) => nom(s, id))
        : s.phase === 'vote'
          ? electeurs(s)
              .filter((id) => !(id in s.votes))
              .map((id) => nom(s, id))
          : [],
    endsAt: s.endsAt,
    durationMs: s.dureeMs,
    ranking: rankEntries(s.players, s.points),
  };
}
export type PhrasePublic = ReturnType<typeof publicView>;

export const phraseQuiTue: GameModule<PhraseState, PhraseSettings> = {
  manifest: {
    id: 'phrase-qui-tue',
    name: 'La phrase qui tue',
    description:
      'La TV commence une phrase, chacun la finit en secret. Les réponses passent sans nom, et l’on vote pour la plus assassine. Humour noir, réservé aux adultes.',
    icon: '🗡️',
    category: 'cartes',
    version: '1.0.0',
    apiVersion: 1,
    minPlayers: 3,
    maxPlayers: 12,
    durationMin: 12,
    notice: {
      goal: 'Trouver la fin de phrase qui fait mourir de rire.',
      steps: [
        'La TV affiche une phrase à compléter.',
        'Chacun écrit la suite sur son téléphone, en une minute.',
        'Les réponses passent une par une, sans dire de qui elles viennent.',
        'Votez pour la meilleure, sauf la vôtre : 50 points par vote.',
        'Tout le monde vote pour vous ? C’est le coup fatal : 50 points de plus.',
      ],
      tips: ['Court, c’est souvent plus drôle.', 'En panne ? « Souffler » propose une réponse.'],
    },
  },

  settingsSchema: phraseSettingsSchema,
  defaultSettings: phraseSettingsSchema.parse({}),
  actions: { reponse: reponseSchema, vote: voteSchema },

  initialize(settings, players) {
    return {
      phase: 'ready',
      settings: phraseSettingsSchema.parse(settings),
      players: directory(players),
      points: Object.fromEntries(players.map((p) => [p.id, 0])),
      endsAt: 0,
      dureeMs: 0,
      manche: 0,
      pile: [],
      phrase: '',
      idees: {},
      reponses: {},
      ordre: [],
      lue: 0,
      votes: {},
      iaJob: null,
    };
  },

  ...communs<PhraseState>(),
  accueille: (s) => s.phase !== 'final',
  onPlayerJoin: (s, p: PlayerRef) => entrer(s, p),

  start(s, ctx) {
    if (s.phase !== 'ready') return fail('La partie a déjà commencé');
    if (ids(s).length < 3) return fail('Il faut au moins trois joueurs');
    return ok(ouvrir({ ...s, iaJob: nouveauTravailIa(ctx) }, ctx));
  },

  handleAction(s, p, type, payload, ctx) {
    if (!(p.id in s.players)) return fail('Joueur inconnu dans cette partie');
    if (type === 'reponse') {
      if (s.phase !== 'ecriture') return fail('Ce n’est pas le moment d’écrire');
      const parsed = reponseSchema.safeParse(payload);
      if (!parsed.success) return fail('Réponse vide ou trop longue');
      const next = { ...s, reponses: { ...s.reponses, [p.id]: parsed.data.texte } };
      return ok(everyConnectedDone(ctx, ids(s), (id) => id in next.reponses) ? apresEcriture(next, ctx) : next);
    }
    if (type === 'vote') {
      if (s.phase !== 'vote') return fail('Pas de vote maintenant');
      if (p.id in s.votes) return fail('Vote déjà enregistré');
      const parsed = voteSchema.safeParse(payload);
      const choix = parsed.success ? s.ordre[parsed.data.choix] : undefined;
      if (!choix) return fail('Réponse inconnue');
      if (choix === p.id) return fail('On ne vote pas pour soi');
      const next = { ...s, votes: { ...s.votes, [p.id]: choix } };
      return ok(everyConnectedDone(ctx, electeurs(s), (id) => id in next.votes) ? compter(next, ctx) : next);
    }
    return fail('Action inconnue');
  },

  pendingJob: (s) => travailIa(s.iaJob, s.phase),
  runJob: (_job, ctx, signal) => ecrireCartes(RECETTES, ctx, signal),
  completeJob(s, jobId, outcome) {
    if (jobId !== s.iaJob) return s;
    const nouvelles = cartesRecues(outcome).phrases ?? [];
    return { ...s, iaJob: null, pile: nouvelles.length > 0 ? meler(nouvelles, s.pile) : s.pile };
  },

  onTimer: (s, key, ctx) => (key === SUITE ? avance(s, ctx) : s),
  nextRound: avance,
  end: (s, ctx) => passer(s, 'final', 0, ctx),
  getPublicState: publicView,

  getPlayerState(s, playerId) {
    return {
      points: s.points[playerId] ?? 0,
      rank: rang(s, playerId),
      idees: s.phase === 'ecriture' ? (s.idees[playerId] ?? IDEES.slice(0, IDEES_PAR_JOUEUR)) : [],
      rendu: playerId in s.reponses,
      /** Ma réponse dans la liste du vote, ou -1. */
      mien: s.phase === 'vote' ? s.ordre.indexOf(playerId) : -1,
      vote: playerId in s.votes,
    };
  },
  getHostState: () => ({}),

  suggest(s, playerId, random) {
    if (s.phase === 'ecriture' && !(playerId in s.reponses))
      return { type: 'reponse', payload: { texte: s.idees[playerId]?.[0] ?? IDEES[0]! }, key: `reponse-${s.manche}` };
    if (s.phase === 'vote' && !(playerId in s.votes)) {
      const choix = s.ordre.flatMap((id, i) => (id === playerId ? [] : [i]));
      if (choix.length === 0) return null;
      return {
        type: 'vote',
        payload: { choix: choix[Math.floor(random() * choix.length)]! },
        key: `vote-${s.manche}`,
      };
    }
    return null;
  },
};
