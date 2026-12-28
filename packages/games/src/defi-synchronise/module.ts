import { z } from 'zod';
import type { GameContext, GameModule } from '@partyhub/shared';
import { freshDeck, markDrawn } from '../common/deck.js';
import { addPoints, directory, everyConnectedDone, fail, ok, rankEntries } from '../common/engine.js';
import { communs, memeChose, nom, passer, rang, SUITE, type EtatSoiree } from '../common/soiree.js';
import { CONSIGNES, type Consigne, type Genre } from './consignes.js';

/**
 * Le défi synchronisé : une consigne pour tous, chacun répond en secret, et la TV révèle tout d’un coup. Selon la
 * consigne, il faut penser comme les autres, être le seul, ou plaire au groupe.
 */
export const defiSettingsSchema = z.object({
  manches: z.number().int().min(3).max(20).default(8),
  camera: z.boolean().default(true),
});
export type DefiSettings = z.infer<typeof defiSettingsSchema>;
export type DefiPhase = 'ready' | 'reponse' | 'roulement' | 'revelation' | 'vote' | 'bilan' | 'final';

export const REPONSE_MAX = 60;
export const DEFI_PHOTO_CHARS = 120_000;
const TEMPS: Record<Genre, number> = { meme: 25_000, unique: 25_000, vote: 50_000, photo: 45_000 };
const ROULEMENT_MS = 3000;
const REVELATION_MS = 8000;
const VOTE_MS = 20_000;
const BILAN_MS = 6000;
export const POINTS_MEME = 30;
export const POINTS_UNIQUE = 50;
export const POINTS_VOTE = 50;

const texteSchema = z.object({ texte: z.string().trim().min(1).max(REPONSE_MAX) });
const photoSchema = z.object({
  image: z
    .string()
    .max(DEFI_PHOTO_CHARS)
    .regex(/^data:image\/(jpeg|webp|png);base64,[A-Za-z0-9+/]+={0,2}$/, 'Photo invalide'),
});
const voteSchema = z.object({ choix: z.number().int().min(0).max(12) });

export interface DefiState extends EtatSoiree {
  phase: DefiPhase;
  settings: DefiSettings;
  manche: number;
  pile: Consigne[];
  consigne: Consigne | null;
  /** Texte, ou photo. */
  reponses: Record<string, string>;
  ordre: string[];
  votes: Record<string, number>;
  gains: Record<string, number>;
}

const ids = (s: DefiState) => Object.keys(s.players);
const CYCLE: readonly Genre[] = ['meme', 'photo', 'unique', 'vote'];

function ouvrir(s: DefiState, ctx: GameContext): DefiState {
  if (s.manche >= s.settings.manches) return passer({ ...s, reponses: {} }, 'final', 0, ctx);
  const cycle = CYCLE.filter((g) => g !== 'photo' || s.settings.camera);
  const genre = cycle[s.manche % cycle.length]!;
  const consigne = s.pile.find((c) => c.genre === genre) ?? CONSIGNES.find((c) => c.genre === genre)!;
  markDrawn('defi', consigne);
  return passer(
    {
      ...s,
      manche: s.manche + 1,
      consigne,
      pile: s.pile.filter((c) => c !== consigne),
      reponses: {},
      ordre: [],
      votes: {},
      gains: {},
    },
    'reponse',
    TEMPS[genre],
    ctx,
  );
}

/** Joueurs qui ont donné la même réponse que `id`, sans lui. */
export function jumeaux(reponses: Record<string, string>, id: string): string[] {
  const a = reponses[id];
  if (!a) return [];
  return Object.keys(reponses).filter((x) => x !== id && (memeChose(a, reponses[x]!) || memeChose(reponses[x]!, a)));
}

function reveler(s: DefiState, ctx: GameContext): DefiState {
  const { genre } = s.consigne!;
  const gains: Record<string, number> = {};
  if (genre === 'meme' || genre === 'unique') {
    for (const id of Object.keys(s.reponses)) {
      const n = jumeaux(s.reponses, id).length;
      if (genre === 'meme' && n > 0) gains[id] = n * POINTS_MEME;
      if (genre === 'unique' && n === 0) gains[id] = POINTS_UNIQUE;
    }
  }
  const points = Object.entries(gains).reduce((p, [id, g]) => addPoints(p, id, g), s.points);
  return passer({ ...s, gains, points }, 'revelation', REVELATION_MS, ctx);
}

const jury = (s: DefiState) => ids(s).filter((id) => s.ordre.some((x) => x !== id));

function compter(s: DefiState, ctx: GameContext): DefiState {
  const gains: Record<string, number> = {};
  for (const v of Object.values(s.votes)) gains[s.ordre[v]!] = (gains[s.ordre[v]!] ?? 0) + POINTS_VOTE;
  const points = Object.entries(gains).reduce((p, [id, g]) => addPoints(p, id, g), s.points);
  return passer({ ...s, gains, points }, 'bilan', BILAN_MS, ctx);
}

function avance(s: DefiState, ctx: GameContext): DefiState {
  switch (s.phase) {
    case 'reponse': {
      const ordre = ids(s).filter((id) => id in s.reponses);
      return ordre.length === 0 ? ouvrir(s, ctx) : passer({ ...s, ordre }, 'roulement', ROULEMENT_MS, ctx);
    }
    case 'roulement':
      return reveler(s, ctx);
    case 'revelation': {
      const aVoter = s.consigne!.genre === 'vote' || s.consigne!.genre === 'photo';
      return aVoter && s.ordre.length > 1 ? passer(s, 'vote', VOTE_MS, ctx) : ouvrir(s, ctx);
    }
    case 'vote':
      return compter(s, ctx);
    case 'bilan':
      return ouvrir(s, ctx);
    default:
      return s;
  }
}

function publicView(s: DefiState) {
  const montre = s.phase === 'revelation' || s.phase === 'vote' || s.phase === 'bilan';
  const c = s.phase === 'ready' || s.phase === 'final' ? null : s.consigne;
  return {
    mode: 'defi-synchronise' as const,
    phase: s.phase,
    manche: s.manche,
    total: s.settings.manches,
    consigne: c ? { genre: c.genre, texte: c.texte, choix: c.choix } : null,
    prets: ids(s).map((id) => ({ name: nom(s, id), pret: id in s.reponses })),
    reponses: montre
      ? s.ordre.map((id) => ({
          name: nom(s, id),
          texte: c?.genre === 'photo' ? null : s.reponses[id]!,
          gain: s.gains[id] ?? 0,
          jumeaux: c?.genre === 'meme' || c?.genre === 'unique' ? jumeaux(s.reponses, id).length : 0,
        }))
      : [],
    votants: Object.keys(s.votes).length,
    electeurs: s.phase === 'vote' ? jury(s).length : 0,
    endsAt: s.endsAt,
    durationMs: s.dureeMs,
    ranking: rankEntries(s.players, s.points),
  };
}
export type DefiPublic = ReturnType<typeof publicView>;

function privateView(s: DefiState, id: string) {
  return {
    points: s.points[id] ?? 0,
    rank: rang(s, id),
    rendu: id in s.reponses,
    gain: s.gains[id] ?? 0,
    vote: s.votes[id] ?? null,
    moi: s.ordre.indexOf(id),
  };
}
export type DefiPrivate = ReturnType<typeof privateView>;

export const defiSynchronise: GameModule<DefiState, DefiSettings> = {
  manifest: {
    id: 'defi-synchronise',
    name: 'Le défi synchronisé',
    description:
      'Tous la même consigne, en même temps, en secret. Puis la TV révèle tout d’un coup : jumeaux improbables, réponses honteuses et grimaces synchronisées.',
    icon: '🫵',
    category: 'quiz',
    version: '1.0.0',
    apiVersion: 1,
    minPlayers: 3,
    maxPlayers: 10,
    durationMin: 10,
    notice: {
      goal: 'Penser comme les autres, ou surtout pas, selon la consigne.',
      steps: [
        'La consigne apparaît sur la TV. Chacun répond en secret, par un mot, un choix ou une photo.',
        'Tout est révélé en même temps.',
        '« Tous pareils » : 30 points par joueur qui a dit comme vous. « Soyez unique » : 50 points si vous êtes seul.',
        '« Au vote » et « Devant la caméra » : 50 points par voix.',
      ],
      tips: ['On ne parle pas pendant les réponses. Les regards comptent comme parler.'],
    },
  },
  settingsSchema: defiSettingsSchema,
  defaultSettings: defiSettingsSchema.parse({}),
  actions: { texte: texteSchema, photo: photoSchema, vote: voteSchema },

  initialize: (settings, players) => ({
    phase: 'ready',
    settings: defiSettingsSchema.parse(settings),
    players: directory(players),
    points: Object.fromEntries(players.map((p) => [p.id, 0])),
    manche: 0,
    pile: [],
    consigne: null,
    reponses: {},
    ordre: [],
    votes: {},
    gains: {},
    endsAt: 0,
    dureeMs: 0,
  }),
  ...communs<DefiState>(),

  start(s, ctx) {
    if (s.phase !== 'ready') return fail('La partie a déjà commencé');
    if (ids(s).length < 3) return fail('Il faut au moins trois joueurs');
    return ok(ouvrir({ ...s, pile: freshDeck('defi', CONSIGNES, ctx.random) }, ctx));
  },

  handleAction(s, p, type, payload, ctx) {
    if (!(p.id in s.players)) return fail('Joueur inconnu dans cette partie');
    if (type === 'vote') {
      if (s.phase !== 'vote') return fail('Pas de vote maintenant');
      const parsed = voteSchema.safeParse(payload);
      const auteur = parsed.success ? s.ordre[parsed.data.choix] : undefined;
      if (!parsed.success || !auteur) return fail('Réponse inconnue');
      if (auteur === p.id) return fail('On ne vote pas pour soi');
      if (p.id in s.votes) return fail('Vote déjà enregistré');
      const next = { ...s, votes: { ...s.votes, [p.id]: parsed.data.choix } };
      return ok(everyConnectedDone(ctx, jury(s), (id) => id in next.votes) ? compter(next, ctx) : next);
    }
    if (type !== 'texte' && type !== 'photo') return fail('Action inconnue');
    if (s.phase !== 'reponse' || !s.consigne) return fail('Trop tard');
    if (p.id in s.reponses) return fail('Votre réponse est déjà envoyée');
    if ((s.consigne.genre === 'photo') !== (type === 'photo')) return fail('Ce n’est pas ce qui est demandé');
    let reponse: string;
    if (type === 'photo') {
      const parsed = photoSchema.safeParse(payload);
      if (!parsed.success) return fail('Photo illisible ou trop lourde');
      reponse = parsed.data.image;
    } else {
      const parsed = texteSchema.safeParse(payload);
      if (!parsed.success) return fail('Écrivez une réponse courte');
      reponse = parsed.data.texte;
      if (s.consigne.choix.length > 0 && !s.consigne.choix.includes(reponse)) return fail('Choisissez dans la liste');
    }
    const next = { ...s, reponses: { ...s.reponses, [p.id]: reponse } };
    return ok(everyConnectedDone(ctx, ids(s), (id) => id in next.reponses) ? avance(next, ctx) : next);
  },

  onTimer: (s, key, ctx) => (key === SUITE ? avance(s, ctx) : s),
  nextRound: avance,
  end: (s, ctx) => passer({ ...s, reponses: {} }, 'final', 0, ctx),
  getPublicState: publicView,
  getPlayerState: privateView,
  /** Les photos ne vont qu’à la TV, et seulement une fois révélées. */
  getHostState(s) {
    const montre = s.phase === 'revelation' || s.phase === 'vote' || s.phase === 'bilan';
    return { photos: montre && s.consigne?.genre === 'photo' ? s.ordre.map((id) => s.reponses[id]!) : [] };
  },

  suggest(s, id, random) {
    const key = `${s.phase}-${s.manche}`;
    if (s.phase === 'reponse' && s.consigne && !(id in s.reponses)) {
      if (s.consigne.genre === 'photo') return { type: 'photo', payload: { image: PIXEL }, key };
      const mots = s.consigne.choix.length > 0 ? s.consigne.choix : ['Une saucisse', 'Mamie', 'Un canard', 'Le voisin'];
      return { type: 'texte', payload: { texte: mots[Math.floor(random() * mots.length)]! }, key };
    }
    if (s.phase === 'vote' && !(id in s.votes) && jury(s).includes(id)) {
      const choix = s.ordre.flatMap((x, i) => (x === id ? [] : [i]));
      return { type: 'vote', payload: { choix: choix[Math.floor(random() * choix.length)]! }, key };
    }
    return null;
  },
};

const PIXEL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkaGj4DwADhQGAOr/3tAAAAABJRU5ErkJggg==';
