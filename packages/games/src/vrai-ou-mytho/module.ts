import { z } from 'zod';
import type { GameContext, GameModule } from '@partyhub/shared';
import { freshDeck, markDrawn } from '../common/deck.js';
import { addPoints, directory, everyConnectedDone, fail, ok, rankEntries, shuffle } from '../common/engine.js';
import { communs, nom, passer, rang, SUITE, type EtatSoiree } from '../common/soiree.js';
import { AMORCES, ROBOTS } from './textes.js';

/** Vrai ou mytho : chacun écrit une anecdote et dit en secret si elle est vraie. Les autres votent. */
export const mythoSettingsSchema = z.object({ manches: z.number().int().min(1).max(5).default(2) });
export type MythoSettings = z.infer<typeof mythoSettingsSchema>;
export type MythoPhase = 'ready' | 'ecriture' | 'vote' | 'verdict' | 'final';

export const ANECDOTE_MAX = 220;
const ECRITURE_MS = 120_000;
const VOTE_MS = 35_000;
const VERDICT_MS = 7500;
export const POINTS_JUSTE = 40;
export const POINTS_PIEGE = 30;

const anecdoteSchema = z.object({ texte: z.string().trim().min(5).max(ANECDOTE_MAX), vraie: z.boolean() });
const voteSchema = z.object({ vraie: z.boolean() });

interface Anecdote {
  texte: string;
  vraie: boolean;
}

export interface MythoState extends EtatSoiree {
  phase: MythoPhase;
  settings: MythoSettings;
  manche: number;
  anecdotes: Record<string, Anecdote>;
  amorces: Record<string, string[]>;
  ordre: string[];
  index: number;
  votes: Record<string, boolean>;
}

const ids = (s: MythoState) => Object.keys(s.players);

function ouvrir(s: MythoState, ctx: GameContext): MythoState {
  if (s.manche >= s.settings.manches) return passer(s, 'final', 0, ctx);
  const pile = freshDeck('mytho', AMORCES, ctx.random);
  const amorces = Object.fromEntries(
    ids(s).map((id, i) => [id, [0, 1, 2].map((k) => pile[(i * 3 + k) % pile.length]!)]),
  );
  Object.values(amorces).forEach((l) => markDrawn('mytho', l[0]));
  return passer({ ...s, manche: s.manche + 1, anecdotes: {}, amorces }, 'ecriture', ECRITURE_MS, ctx);
}

function raconter(s: MythoState, index: number, ctx: GameContext): MythoState {
  if (index >= s.ordre.length) return ouvrir(s, ctx);
  return passer({ ...s, index, votes: {} }, 'vote', VOTE_MS, ctx);
}

function verdict(s: MythoState, ctx: GameContext): MythoState {
  const auteur = s.ordre[s.index]!;
  const { vraie } = s.anecdotes[auteur]!;
  let { points } = s;
  for (const [id, v] of Object.entries(s.votes)) {
    points = v === vraie ? addPoints(points, id, POINTS_JUSTE) : addPoints(points, auteur, POINTS_PIEGE);
  }
  return passer({ ...s, points }, 'verdict', VERDICT_MS, ctx);
}

function avance(s: MythoState, ctx: GameContext): MythoState {
  if (s.phase === 'ecriture') return raconter({ ...s, ordre: shuffle(Object.keys(s.anecdotes), ctx.random) }, 0, ctx);
  if (s.phase === 'vote') return verdict(s, ctx);
  if (s.phase === 'verdict') return raconter(s, s.index + 1, ctx);
  return s;
}

const jury = (s: MythoState) => ids(s).filter((id) => id !== s.ordre[s.index]);

function publicView(s: MythoState) {
  const lue = s.phase === 'vote' || s.phase === 'verdict';
  const auteur = lue ? s.ordre[s.index]! : null;
  const camp = (v: boolean) => Object.entries(s.votes).flatMap(([id, x]) => (x === v ? [nom(s, id)] : []));
  return {
    mode: 'vrai-ou-mytho' as const,
    phase: s.phase,
    manche: s.manche,
    manches: s.settings.manches,
    attente:
      s.phase === 'ecriture'
        ? ids(s)
            .filter((id) => !(id in s.anecdotes))
            .map((id) => nom(s, id))
        : [],
    anecdote: auteur
      ? { name: nom(s, auteur), texte: s.anecdotes[auteur]!.texte, numero: s.index + 1, total: s.ordre.length }
      : null,
    verdict:
      s.phase === 'verdict' && auteur
        ? { vraie: s.anecdotes[auteur]!.vraie, vrai: camp(true), faux: camp(false) }
        : null,
    votants: Object.keys(s.votes).length,
    electeurs: s.phase === 'vote' ? jury(s).length : 0,
    endsAt: s.endsAt,
    durationMs: s.dureeMs,
    ranking: rankEntries(s.players, s.points),
  };
}
export type MythoPublic = ReturnType<typeof publicView>;

function privateView(s: MythoState, id: string) {
  return {
    points: s.points[id] ?? 0,
    rank: rang(s, id),
    amorces: s.phase === 'ecriture' ? (s.amorces[id] ?? []) : [],
    rendu: id in s.anecdotes,
    auteur: (s.phase === 'vote' || s.phase === 'verdict') && s.ordre[s.index] === id,
    vote: s.votes[id] ?? null,
  };
}
export type MythoPrivate = ReturnType<typeof privateView>;

export const vraiOuMytho: GameModule<MythoState, MythoSettings> = {
  manifest: {
    id: 'vrai-ou-mytho',
    name: 'Vrai ou mytho',
    description:
      'Racontez une anecdote, vraie ou totalement inventée. Les autres votent, et vous découvrez à quel point ils vous croient capable de tout.',
    icon: '🤥',
    category: 'quiz',
    version: '1.0.0',
    apiVersion: 1,
    minPlayers: 3,
    maxPlayers: 10,
    durationMin: 12,
    notice: {
      goal: 'Faire avaler ses mensonges, et repérer ceux des autres.',
      steps: [
        'Chacun écrit une anecdote sur son téléphone, puis coche en secret « Vraie » ou « Inventée ».',
        'La TV les montre une par une. Racontez la vôtre à voix haute, avec les détails.',
        'Les autres votent : 40 points pour une bonne réponse.',
        'L’auteur gagne 30 points par personne trompée.',
      ],
      tips: [
        'Une vraie histoire incroyable vaut mieux qu’un mensonge prudent.',
        'On peut poser des questions. On peut aussi y répondre n’importe quoi.',
      ],
    },
  },
  settingsSchema: mythoSettingsSchema,
  defaultSettings: mythoSettingsSchema.parse({}),
  actions: { anecdote: anecdoteSchema, vote: voteSchema },

  initialize: (settings, players) => ({
    phase: 'ready',
    settings: mythoSettingsSchema.parse(settings),
    players: directory(players),
    points: Object.fromEntries(players.map((p) => [p.id, 0])),
    manche: 0,
    anecdotes: {},
    amorces: {},
    ordre: [],
    index: 0,
    votes: {},
    endsAt: 0,
    dureeMs: 0,
  }),
  ...communs<MythoState>(),

  start(s, ctx) {
    if (s.phase !== 'ready') return fail('La partie a déjà commencé');
    if (ids(s).length < 3) return fail('Il faut au moins trois joueurs');
    return ok(ouvrir(s, ctx));
  },

  handleAction(s, p, type, payload, ctx) {
    if (!(p.id in s.players)) return fail('Joueur inconnu dans cette partie');
    if (type === 'anecdote') {
      if (s.phase !== 'ecriture') return fail('Ce n’est pas le moment d’écrire');
      if (p.id in s.anecdotes) return fail('Votre anecdote est déjà rendue');
      const parsed = anecdoteSchema.safeParse(payload);
      if (!parsed.success) return fail('Écrivez une anecdote de 5 à 220 caractères');
      const next = { ...s, anecdotes: { ...s.anecdotes, [p.id]: parsed.data } };
      return ok(everyConnectedDone(ctx, ids(s), (id) => id in next.anecdotes) ? avance(next, ctx) : next);
    }
    if (type === 'vote') {
      if (s.phase !== 'vote') return fail('Pas de vote maintenant');
      if (!jury(s).includes(p.id)) return fail('C’est votre anecdote');
      if (p.id in s.votes) return fail('Vote déjà enregistré');
      const parsed = voteSchema.safeParse(payload);
      if (!parsed.success) return fail('Vote invalide');
      const next = { ...s, votes: { ...s.votes, [p.id]: parsed.data.vraie } };
      return ok(everyConnectedDone(ctx, jury(s), (id) => id in next.votes) ? verdict(next, ctx) : next);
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
    const key = `${s.phase}-${s.manche}-${s.index}`;
    if (s.phase === 'ecriture' && !(id in s.anecdotes))
      return {
        type: 'anecdote',
        payload: { texte: ROBOTS[Math.floor(random() * ROBOTS.length)]!, vraie: random() < 0.5 },
        key,
      };
    if (s.phase === 'vote' && jury(s).includes(id) && !(id in s.votes))
      return { type: 'vote', payload: { vraie: random() < 0.5 }, key };
    return null;
  },
};
