import { z } from 'zod';
import type { GameContext, GameModule, PlayerRef } from '@partyhub/shared';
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
import { communs, entrer, memeChose, nom, passer, rang, SUITE, type EtatSoiree } from '../common/soiree.js';
import { QUESTIONS, type QuestionBluff } from './questions.js';

/**
 * Le bluff collectif : une question improbable, dont la réponse est pourtant vraie. Chacun invente une réponse
 * crédible, la vraie se cache dans le lot, et il faut la retrouver. On gagne à trouver, et à piéger les autres.
 */
export const bluffSettingsSchema = z.object({ manches: z.number().int().min(3).max(12).default(6) });
export type BluffSettings = z.infer<typeof bluffSettingsSchema>;
export type BluffPhase = 'ready' | 'ecriture' | 'vote' | 'bilan' | 'final';

export const REPONSE_MAX = 60;
export const POINTS_VERITE = 100;
export const POINTS_PIEGE = 50;
/** Il faut de quoi hésiter, même à trois. */
const PROPOSITIONS_MIN = 5;
const ECRITURE_MS = 60_000;
const VOTE_MS = 45_000;
const BILAN_MS = 14_000;
const DECK = 'bluff-collectif:questions';
const VRAI = 'vrai';
const MAISON = 'maison:';

const reponseSchema = z.object({ texte: z.string().trim().min(1).max(REPONSE_MAX) });
const voteSchema = z.object({ choix: z.number().int().min(0).max(30) });

export interface BluffState extends EtatSoiree {
  phase: BluffPhase;
  settings: BluffSettings;
  manche: number;
  pile: string[];
  question: QuestionBluff | null;
  reponses: Record<string, string>;
  /** Propositions mélangées : un joueur, la vraie réponse, ou une invention du jeu. */
  ordre: string[];
  votes: Record<string, string>;
}

const ids = (s: BluffState) => Object.keys(s.players);
const texteDe = (s: BluffState, cle: string): string =>
  cle === VRAI
    ? s.question!.vraie
    : cle.startsWith(MAISON)
      ? s.question!.fausses[Number(cle.slice(MAISON.length))]!
      : (s.reponses[cle] ?? '');
const votants = (s: BluffState, cle: string) =>
  Object.entries(s.votes)
    .filter(([, v]) => v === cle)
    .map(([id]) => id);

/** Même allure pour tous : ni la majuscule ni le point final ne doivent trahir la vraie réponse. */
export function mettreEnForme(texte: string): string {
  const t = texte
    .replace(/\s+/g, ' ')
    .replaceAll("'", '’')
    .replace(/[.\s]+$/, '')
    .trim();
  return t.charAt(0).toLocaleUpperCase('fr') + t.slice(1);
}

function ouvrir(s: BluffState, ctx: GameContext): BluffState {
  if (s.manche >= s.settings.manches) return passer(s, 'final', 0, ctx);
  const pile =
    s.pile.length > 0
      ? s.pile
      : freshDeck(
          DECK,
          QUESTIONS.map((q) => q.question),
          ctx.random,
        );
  const question = QUESTIONS.find((q) => q.question === pile[0]) ?? QUESTIONS[0]!;
  markDrawn(DECK, question.question);
  return passer(
    { ...s, manche: s.manche + 1, pile: pile.slice(1), question, reponses: {}, ordre: [], votes: {} },
    'ecriture',
    ECRITURE_MS,
    ctx,
  );
}

function ouvrirVote(s: BluffState, ctx: GameContext): BluffState {
  const auteurs = Object.keys(s.reponses);
  const dejaDit = new Set(auteurs.map((id) => normalizeText(s.reponses[id]!)));
  const maison = shuffle(
    s.question!.fausses.map((_, i) => `${MAISON}${i}`),
    ctx.random,
  )
    .filter((cle) => !dejaDit.has(normalizeText(texteDe(s, cle))))
    .slice(0, Math.max(0, PROPOSITIONS_MIN - 1 - auteurs.length));
  return passer({ ...s, ordre: shuffle([...auteurs, VRAI, ...maison], ctx.random) }, 'vote', VOTE_MS, ctx);
}

function compter(s: BluffState, ctx: GameContext): BluffState {
  let { points } = s;
  for (const [de, pour] of Object.entries(s.votes)) {
    if (pour === VRAI) points = addPoints(points, de, POINTS_VERITE);
    else if (pour in s.players) points = addPoints(points, pour, POINTS_PIEGE);
  }
  return passer({ ...s, points }, 'bilan', BILAN_MS, ctx);
}

function avance(s: BluffState, ctx: GameContext): BluffState {
  switch (s.phase) {
    case 'ecriture':
      return ouvrirVote(s, ctx);
    case 'vote':
      return compter(s, ctx);
    case 'bilan':
      return ouvrir(s, ctx);
    default:
      return s;
  }
}

function publicView(s: BluffState) {
  return {
    mode: 'bluff-collectif' as const,
    phase: s.phase,
    manche: s.manche,
    total: s.settings.manches,
    question: s.question?.question ?? '',
    propositions: s.phase === 'vote' ? s.ordre.map((cle) => texteDe(s, cle)) : [],
    bilan:
      s.phase === 'bilan'
        ? s.ordre
            .map((cle) => ({
              texte: texteDe(s, cle),
              vrai: cle === VRAI,
              auteur: cle in s.players ? nom(s, cle) : null,
              votants: votants(s, cle).map((id) => nom(s, id)),
            }))
            // Les inventions du jeu qui n’ont trompé personne n’apprennent rien.
            .filter((b) => b.vrai || b.auteur !== null || b.votants.length > 0)
            .sort((a, b) => Number(b.vrai) - Number(a.vrai) || b.votants.length - a.votants.length)
        : [],
    attente:
      s.phase === 'ecriture'
        ? ids(s)
            .filter((id) => !(id in s.reponses))
            .map((id) => nom(s, id))
        : s.phase === 'vote'
          ? ids(s)
              .filter((id) => !(id in s.votes))
              .map((id) => nom(s, id))
          : [],
    endsAt: s.endsAt,
    durationMs: s.dureeMs,
    ranking: rankEntries(s.players, s.points),
  };
}
export type BluffPublic = ReturnType<typeof publicView>;

export const bluffCollectif: GameModule<BluffState, BluffSettings> = {
  manifest: {
    id: 'bluff-collectif',
    name: 'Le bluff collectif',
    description:
      'Une question complètement improbable, et une vraie réponse. Chacun invente la sienne, crédible si possible, puis il faut démasquer la vérité.',
    icon: '😇',
    category: 'quiz',
    version: '1.0.0',
    apiVersion: 1,
    minPlayers: 2,
    maxPlayers: 12,
    durationMin: 12,
    notice: {
      goal: 'Trouver la vraie réponse, et faire avaler la vôtre aux autres.',
      steps: [
        'La TV pose une question improbable. La réponse existe vraiment.',
        'Chacun invente une réponse crédible sur son téléphone.',
        'Toutes les réponses s’affichent, avec la vraie au milieu.',
        'Votez pour celle que vous croyez vraie : 100 points si c’est elle.',
        'Chaque joueur qui tombe dans votre piège vous rapporte 50 points.',
      ],
      tips: [
        'Un bon mensonge est court, précis et un peu décevant.',
        'En panne ? « Souffler » propose un mensonge.',
        'Vous connaissez la vraie réponse ? Écrivez-en une fausse, et raflez les 100 points.',
      ],
    },
  },

  settingsSchema: bluffSettingsSchema,
  defaultSettings: bluffSettingsSchema.parse({}),
  actions: { reponse: reponseSchema, vote: voteSchema },

  initialize(settings, players) {
    return {
      phase: 'ready',
      settings: bluffSettingsSchema.parse(settings),
      players: directory(players),
      points: Object.fromEntries(players.map((p) => [p.id, 0])),
      endsAt: 0,
      dureeMs: 0,
      manche: 0,
      pile: [],
      question: null,
      reponses: {},
      ordre: [],
      votes: {},
    };
  },

  ...communs<BluffState>(),
  accueille: (s) => s.phase !== 'final',
  onPlayerJoin: (s, p: PlayerRef) => entrer(s, p),

  start(s, ctx) {
    if (s.phase !== 'ready') return fail('La partie a déjà commencé');
    if (ids(s).length < 2) return fail('Il faut au moins deux joueurs');
    return ok(ouvrir(s, ctx));
  },

  handleAction(s, p, type, payload, ctx) {
    if (!(p.id in s.players)) return fail('Joueur inconnu dans cette partie');
    if (type === 'reponse') {
      if (s.phase !== 'ecriture') return fail('Ce n’est pas le moment d’écrire');
      const parsed = reponseSchema.safeParse(payload);
      const texte = parsed.success ? mettreEnForme(parsed.data.texte) : '';
      if (!texte) return fail('Réponse vide ou trop longue');
      if (memeChose(texte, s.question!.vraie)) return fail('Trop proche de la vérité ! Inventez autre chose.');
      const next = { ...s, reponses: { ...s.reponses, [p.id]: texte } };
      return ok(everyConnectedDone(ctx, ids(s), (id) => id in next.reponses) ? ouvrirVote(next, ctx) : next);
    }
    if (type === 'vote') {
      if (s.phase !== 'vote') return fail('Pas de vote maintenant');
      if (p.id in s.votes) return fail('Vote déjà enregistré');
      const parsed = voteSchema.safeParse(payload);
      const choix = parsed.success ? s.ordre[parsed.data.choix] : undefined;
      if (!choix) return fail('Réponse inconnue');
      if (choix === p.id) return fail('Vous savez bien que c’est faux');
      const next = { ...s, votes: { ...s.votes, [p.id]: choix } };
      return ok(everyConnectedDone(ctx, ids(s), (id) => id in next.votes) ? compter(next, ctx) : next);
    }
    return fail('Action inconnue');
  },

  onTimer: (s, key, ctx) => (key === SUITE ? avance(s, ctx) : s),
  nextRound: avance,
  end: (s, ctx) => passer(s, 'final', 0, ctx),
  getPublicState: publicView,

  getPlayerState(s, playerId) {
    const i = ids(s).indexOf(playerId);
    const fausses = s.question?.fausses ?? [];
    return {
      points: s.points[playerId] ?? 0,
      rank: rang(s, playerId),
      /** Chacun commence par une idée différente. */
      idees: s.phase === 'ecriture' ? fausses.map((_, k) => fausses[(i + k) % fausses.length]!) : [],
      rendu: playerId in s.reponses,
      mien: s.phase === 'vote' ? s.ordre.indexOf(playerId) : -1,
      vote: playerId in s.votes,
    };
  },
  getHostState: () => ({}),

  suggest(s, playerId, random) {
    const i = ids(s).indexOf(playerId);
    if (s.phase === 'ecriture' && !(playerId in s.reponses)) {
      const { fausses } = s.question!;
      return { type: 'reponse', payload: { texte: fausses[i % fausses.length]! }, key: `reponse-${s.manche}` };
    }
    if (s.phase === 'vote' && !(playerId in s.votes)) {
      const choix = s.ordre.flatMap((cle, k) => (cle === playerId ? [] : [k]));
      return {
        type: 'vote',
        payload: { choix: choix[Math.floor(random() * choix.length)]! },
        key: `vote-${s.manche}`,
      };
    }
    return null;
  },
};
