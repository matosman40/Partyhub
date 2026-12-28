import { z } from 'zod';
import type { GameContext, GameModule } from '@partyhub/shared';
import { freshDeck, markDrawn } from '../common/deck.js';
import { addPoints, directory, everyConnectedDone, fail, ok, rankEntries, shuffle } from '../common/engine.js';
import { communs, nom, passer, rang, SUITE, type EtatSoiree } from '../common/soiree.js';
import { SCENES } from './scenes.js';

/**
 * La photo impossible : le maître du jeu annonce une scène, les autres ont soixante secondes pour la photographier.
 * La TV expose les photos sans les signer, puis tout le monde vote. La voix du maître compte double.
 */
export const photoSettingsSchema = z.object({
  tours: z.number().int().min(1).max(3).default(1),
  secondes: z.number().int().min(30).max(120).default(60),
});
export type PhotoSettings = z.infer<typeof photoSettingsSchema>;
export type PhotoPhase = 'ready' | 'choix' | 'photo' | 'expo' | 'vote' | 'bilan' | 'final';

export const PHOTO_CHARS = 400_000;
export const SCENE_MAX = 80;
const CHOIX_MS = 35_000;
/** Le temps que la photo arrive, quand le chronomètre tombe à zéro. */
const GRACE_MS = 6000;
const EXPO_MS = 5000;
const VOTE_MS = 25_000;
const BILAN_MS = 9000;
export const POINTS_VOTE = 50;

const sceneSchema = z.object({ texte: z.string().trim().min(2).max(SCENE_MAX) });
const photoSchema = z.object({
  image: z
    .string()
    .max(PHOTO_CHARS)
    .regex(/^data:image\/(jpeg|webp|png);base64,[A-Za-z0-9+/]+={0,2}$/, 'Photo invalide'),
});
const voteSchema = z.object({ photo: z.number().int().min(0).max(12) });

export interface PhotoState extends EtatSoiree {
  phase: PhotoPhase;
  settings: PhotoSettings;
  ordre: string[];
  tour: number;
  pile: string[];
  propositions: string[];
  scene: string;
  photos: Record<string, string>;
  /** Ordre d’exposition : le numéro ne dit pas qui a pris la photo. */
  expo: string[];
  index: number;
  votes: Record<string, number>;
}

const ids = (s: PhotoState) => Object.keys(s.players);
const maitre = (s: PhotoState) => s.ordre[s.tour % s.ordre.length]!;
const photographes = (s: PhotoState) => ids(s).filter((id) => id !== maitre(s));

function tour(s: PhotoState, n: number, ctx: GameContext): PhotoState {
  if (n >= s.ordre.length * s.settings.tours) return passer({ ...s, photos: {} }, 'final', 0, ctx);
  const propositions = s.pile.slice(0, 3);
  propositions.forEach((x) => markDrawn('photo:scenes', x));
  return passer(
    {
      ...s,
      tour: n,
      propositions,
      pile: [...s.pile.slice(3), ...propositions],
      scene: '',
      photos: {},
      expo: [],
      index: 0,
      votes: {},
    },
    'choix',
    CHOIX_MS,
    ctx,
  );
}

const lancer = (s: PhotoState, scene: string, ctx: GameContext) =>
  passer({ ...s, scene }, 'photo', s.settings.secondes * 1000 + GRACE_MS, ctx);

function exposer(s: PhotoState, ctx: GameContext): PhotoState {
  const expo = shuffle(Object.keys(s.photos), ctx.random);
  // Personne n’a rien envoyé : on le constate, et on passe.
  if (expo.length === 0) return passer({ ...s, expo }, 'bilan', BILAN_MS / 2, ctx);
  return passer({ ...s, expo, index: 0 }, 'expo', EXPO_MS, ctx);
}

const jury = (s: PhotoState) => ids(s).filter((id) => s.expo.some((x) => x !== id));
const voix = (s: PhotoState, i: number) =>
  Object.entries(s.votes).reduce((n, [id, v]) => n + (v === i ? (id === maitre(s) ? 2 : 1) : 0), 0);

function compter(s: PhotoState, ctx: GameContext): PhotoState {
  let { points } = s;
  s.expo.forEach((id, i) => {
    const n = voix(s, i);
    if (n > 0) points = addPoints(points, id, n * POINTS_VOTE);
  });
  return passer({ ...s, points }, 'bilan', BILAN_MS, ctx);
}

function avance(s: PhotoState, ctx: GameContext): PhotoState {
  switch (s.phase) {
    case 'choix':
      return lancer(s, s.propositions[0]!, ctx);
    case 'photo':
      return exposer(s, ctx);
    case 'expo':
      if (s.index + 1 < s.expo.length) return passer({ ...s, index: s.index + 1 }, 'expo', EXPO_MS, ctx);
      return s.expo.length < 2 ? compter(s, ctx) : passer(s, 'vote', VOTE_MS, ctx);
    case 'vote':
      return compter(s, ctx);
    case 'bilan':
      return tour(s, s.tour + 1, ctx);
    default:
      return s;
  }
}

function publicView(s: PhotoState) {
  const enJeu = s.phase !== 'ready' && s.phase !== 'final';
  const max = Math.max(0, ...s.expo.map((_, i) => voix(s, i)));
  return {
    mode: 'photo-impossible' as const,
    phase: s.phase,
    tour: s.tour + 1,
    tours: s.ordre.length * s.settings.tours,
    maitre: enJeu ? nom(s, maitre(s)) : null,
    scene: s.scene,
    secondes: s.settings.secondes,
    graceMs: GRACE_MS,
    attente:
      s.phase === 'photo'
        ? photographes(s)
            .filter((id) => !(id in s.photos))
            .map((id) => nom(s, id))
        : [],
    index: s.index,
    nombre: s.expo.length,
    votants: Object.keys(s.votes).length,
    electeurs: s.phase === 'vote' ? jury(s).length : 0,
    bilan:
      s.phase === 'bilan'
        ? s.expo.map((id, i) => ({ name: nom(s, id), voix: voix(s, i), gagnant: max > 0 && voix(s, i) === max }))
        : [],
    endsAt: s.endsAt,
    durationMs: s.dureeMs,
    ranking: rankEntries(s.players, s.points),
  };
}
export type PhotoPublic = ReturnType<typeof publicView>;

function privateView(s: PhotoState, id: string) {
  const chef = s.phase !== 'ready' && s.phase !== 'final' && maitre(s) === id;
  return {
    points: s.points[id] ?? 0,
    rank: rang(s, id),
    maitre: chef,
    propositions: chef && s.phase === 'choix' ? s.propositions : [],
    envoyee: id in s.photos,
    vote: s.votes[id] ?? null,
    maPhoto: s.phase === 'vote' ? s.expo.indexOf(id) : -1,
  };
}
export type PhotoPrivate = ReturnType<typeof privateView>;

export const photoImpossible: GameModule<PhotoState, PhotoSettings> = {
  manifest: {
    id: 'photo-impossible',
    name: 'La photo impossible',
    description:
      'Le maître du jeu annonce une scène : une chaussette rouge, un poil, la cuvette des toilettes. Vous avez soixante secondes pour la prendre en photo. Courez.',
    icon: '📷',
    category: 'quiz',
    version: '1.0.0',
    apiVersion: 1,
    minPlayers: 3,
    maxPlayers: 10,
    durationMin: 12,
    notice: {
      goal: 'Prendre la meilleure photo de la scène annoncée, en soixante secondes.',
      steps: [
        'Le maître du jeu choisit une scène, ou en invente une. Il change à chaque tour.',
        'Les autres ont soixante secondes pour la photographier, où qu’ils soient dans la maison.',
        'La TV expose les photos, sans dire de qui elles sont.',
        'Votez : 50 points par voix. Celle du maître compte double.',
      ],
      tips: [
        'Demandez avant de photographier quelqu’un, surtout son nez.',
        'Les photos disparaissent du serveur à la scène suivante.',
      ],
    },
  },
  settingsSchema: photoSettingsSchema,
  defaultSettings: photoSettingsSchema.parse({}),
  actions: { scene: sceneSchema, photo: photoSchema, vote: voteSchema },

  initialize: (settings, players) => ({
    phase: 'ready',
    settings: photoSettingsSchema.parse(settings),
    players: directory(players),
    points: Object.fromEntries(players.map((p) => [p.id, 0])),
    ordre: [],
    tour: 0,
    pile: [],
    propositions: [],
    scene: '',
    photos: {},
    expo: [],
    index: 0,
    votes: {},
    endsAt: 0,
    dureeMs: 0,
  }),
  ...communs<PhotoState>(),

  start(s, ctx) {
    if (s.phase !== 'ready') return fail('La partie a déjà commencé');
    if (ids(s).length < 3) return fail('Il faut au moins trois joueurs');
    const next = { ...s, ordre: shuffle(ids(s), ctx.random), pile: freshDeck('photo:scenes', SCENES, ctx.random) };
    return ok(tour(next, 0, ctx));
  },

  handleAction(s, p, type, payload, ctx) {
    if (!(p.id in s.players)) return fail('Joueur inconnu dans cette partie');
    if (type === 'scene') {
      if (s.phase !== 'choix') return fail('La scène est déjà annoncée');
      if (p.id !== maitre(s)) return fail('C’est au maître du jeu de choisir');
      const parsed = sceneSchema.safeParse(payload);
      return parsed.success ? ok(lancer(s, parsed.data.texte, ctx)) : fail('Décrivez la scène en quelques mots');
    }
    if (type === 'photo') {
      if (s.phase !== 'photo') return fail('Trop tard pour cette photo');
      if (p.id === maitre(s)) return fail('Le maître du jeu regarde les autres courir');
      const parsed = photoSchema.safeParse(payload);
      if (!parsed.success) return fail('Photo illisible ou trop lourde');
      const next = { ...s, photos: { ...s.photos, [p.id]: parsed.data.image } };
      return ok(everyConnectedDone(ctx, photographes(s), (id) => id in next.photos) ? exposer(next, ctx) : next);
    }
    if (type === 'vote') {
      if (s.phase !== 'vote') return fail('Pas de vote maintenant');
      const parsed = voteSchema.safeParse(payload);
      const auteur = parsed.success ? s.expo[parsed.data.photo] : undefined;
      if (!parsed.success || !auteur) return fail('Photo inconnue');
      if (auteur === p.id) return fail('On ne vote pas pour soi');
      if (p.id in s.votes) return fail('Vote déjà enregistré');
      const next = { ...s, votes: { ...s.votes, [p.id]: parsed.data.photo } };
      return ok(everyConnectedDone(ctx, jury(s), (id) => id in next.votes) ? compter(next, ctx) : next);
    }
    return fail('Action inconnue');
  },

  onTimer: (s, key, ctx) => (key === SUITE ? avance(s, ctx) : s),
  nextRound: avance,
  end: (s, ctx) => passer({ ...s, photos: {} }, 'final', 0, ctx),
  getPublicState: publicView,
  getPlayerState: privateView,
  /** Les photos ne vont qu’à la TV. */
  getHostState(s) {
    if (s.phase === 'expo') return { photos: [s.photos[s.expo[s.index]!]!] };
    if (s.phase === 'vote' || s.phase === 'bilan') return { photos: s.expo.map((id) => s.photos[id]!) };
    return { photos: [] };
  },

  suggest(s, id, random) {
    const key = `${s.phase}-${s.tour}`;
    if (s.phase === 'choix' && maitre(s) === id)
      return { type: 'scene', payload: { texte: s.propositions[Math.floor(random() * 3)]! }, key };
    if (s.phase === 'photo' && id !== maitre(s) && !(id in s.photos))
      return { type: 'photo', payload: { image: PIXEL }, key };
    if (s.phase === 'vote' && !(id in s.votes) && jury(s).includes(id)) {
      const choix = s.expo.flatMap((x, i) => (x === id ? [] : [i]));
      return { type: 'vote', payload: { photo: choix[Math.floor(random() * choix.length)]! }, key };
    }
    return null;
  },
};

/** Photo d’un robot : un carré gris. Il a oublié d’enlever son doigt. */
const PIXEL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkaGj4DwADhQGAOr/3tAAAAABJRU5ErkJggg==';
