import { z } from 'zod';
import type { GameContext, GameModule } from '@partyhub/shared';
import { freshDeck, markDrawn } from '../common/deck.js';
import { addPoints, directory, everyConnectedDone, fail, ok, rankEntries, shuffle } from '../common/engine.js';
import { communs, nom, passer, rang, SUITE, type EtatSoiree } from '../common/soiree.js';
import { BRUITS } from './textes.js';

/**
 * Bruits de bouche. Chacun reçoit un lot d’images et enregistre leur bruit sur son téléphone, tous en même temps.
 * Première manche : la TV montre l’image et passe le bruit, on vote pour le meilleur. Seconde manche : la TV ne passe
 * que le bruit, et il faut retrouver l’image.
 */
export const bruitagesSettingsSchema = z.object({
  images: z.number().int().min(1).max(4).default(3),
  mysteres: z.number().int().min(1).max(3).default(2),
});
export type BruitagesSettings = z.infer<typeof bruitagesSettingsSchema>;
export type BruitagesPhase =
  'ready' | 'studio' | 'ecoute' | 'vote' | 'bilan' | 'entracte' | 'devine' | 'solution' | 'final';

export const BRUIT_MS = 4000;
export const BRUIT_MAX_CHARS = 220_000;
const SON = /^data:audio\/(webm|ogg|mp4)(;codecs=[A-Za-z0-9.,-]+)?;base64,[A-Za-z0-9+/]+={0,2}$/;
const PAR_BRUIT_MS = 25_000;
const ECOUTE_MS = 6500;
const VOTE_MS = 20_000;
const BILAN_MS = 6000;
const DEVINE_MS = 18_000;
const SOLUTION_MS = 5500;
const CHOIX = 6;
export const POINTS_VOTE = 50;
export const POINTS_TROUVE = 40;
export const POINTS_RECONNU = 20;

const bruitSchema = z.object({
  n: z.number().int().min(0).max(8),
  son: z.string().max(BRUIT_MAX_CHARS).regex(SON, 'Son invalide'),
});
const voteSchema = z.object({ choix: z.number().int().min(0).max(12) });
const videSchema = z.object({}).strict();

interface Mystere {
  auteur: string;
  n: number;
  choix: string[];
}

export interface BruitagesState extends EtatSoiree {
  phase: BruitagesPhase;
  settings: BruitagesSettings;
  /** Images de chacun : d’abord celles de la première manche, puis les mystères. */
  lots: Record<string, string[]>;
  sons: Record<string, Record<number, string>>;
  prets: string[];
  /** Première manche : numéro d’image, puis passage dans la liste. */
  tour: number;
  ordre: string[];
  index: number;
  mysteres: Mystere[];
  mystere: number;
  votes: Record<string, number>;
}

const bruit = (id: string) => BRUITS.find((b) => b.id === id) ?? BRUITS[0]!;
const ids = (s: BruitagesState) => Object.keys(s.players);

function tour(prev: BruitagesState, n: number, ctx: GameContext): BruitagesState {
  if (n >= prev.settings.images) return passer(prev, 'entracte', 7000, ctx);
  const ordre = shuffle(
    ids(prev).filter((id) => prev.sons[id]?.[n]),
    ctx.random,
  );
  const s = { ...prev, tour: n, ordre, index: 0, votes: {} };
  return ordre.length === 0 ? tour(s, n + 1, ctx) : passer(s, 'ecoute', ECOUTE_MS, ctx);
}

function preparerMysteres(s: BruitagesState, ctx: GameContext): Mystere[] {
  const liste: Mystere[] = [];
  for (const auteur of ids(s)) {
    for (let k = 0; k < s.settings.mysteres; k++) {
      const n = s.settings.images + k;
      const bon = s.lots[auteur]![n]!;
      if (!s.sons[auteur]?.[n]) continue;
      const autres = shuffle(
        BRUITS.filter((b) => b.id !== bon),
        ctx.random,
      ).slice(0, CHOIX - 1);
      liste.push({ auteur, n, choix: shuffle([bon, ...autres.map((b) => b.id)], ctx.random) });
    }
  }
  return shuffle(liste, ctx.random);
}

function mystere(s: BruitagesState, n: number, ctx: GameContext): BruitagesState {
  if (n >= s.mysteres.length) return passer(s, 'final', 0, ctx);
  return passer({ ...s, mystere: n, votes: {} }, 'devine', DEVINE_MS, ctx);
}

const solution = (m: Mystere, s: BruitagesState) => m.choix.indexOf(s.lots[m.auteur]![m.n]!);

function compter(s: BruitagesState, ctx: GameContext): BruitagesState {
  let { points } = s;
  if (s.phase === 'vote') {
    for (const v of Object.values(s.votes)) points = addPoints(points, s.ordre[v]!, POINTS_VOTE);
    return passer({ ...s, points }, 'bilan', BILAN_MS, ctx);
  }
  const m = s.mysteres[s.mystere]!;
  const bon = solution(m, s);
  for (const [id, v] of Object.entries(s.votes)) {
    if (v !== bon) continue;
    points = addPoints(addPoints(points, id, POINTS_TROUVE), m.auteur, POINTS_RECONNU);
  }
  return passer({ ...s, points }, 'solution', SOLUTION_MS, ctx);
}

function avance(s: BruitagesState, ctx: GameContext): BruitagesState {
  switch (s.phase) {
    case 'studio':
      return tour({ ...s, mysteres: preparerMysteres(s, ctx) }, 0, ctx);
    case 'ecoute':
      if (s.index + 1 < s.ordre.length) return passer({ ...s, index: s.index + 1 }, 'ecoute', ECOUTE_MS, ctx);
      return s.ordre.length < 2 ? tour(s, s.tour + 1, ctx) : passer(s, 'vote', VOTE_MS, ctx);
    case 'vote':
    case 'devine':
      return compter(s, ctx);
    case 'bilan':
      return tour(s, s.tour + 1, ctx);
    case 'entracte':
      return mystere(s, 0, ctx);
    case 'solution':
      return mystere(s, s.mystere + 1, ctx);
    default:
      return s;
  }
}

const votants = (s: BruitagesState): string[] => {
  if (s.phase === 'devine') return ids(s).filter((id) => id !== s.mysteres[s.mystere]!.auteur);
  return ids(s).filter((id) => s.ordre.some((o) => o !== id));
};

function publicView(s: BruitagesState) {
  const lecture = s.phase === 'ecoute' || s.phase === 'vote' || s.phase === 'bilan';
  const m = s.phase === 'devine' || s.phase === 'solution' ? s.mysteres[s.mystere]! : null;
  const voix = s.ordre.map((_, i) => Object.values(s.votes).filter((v) => v === i).length);
  const max = Math.max(0, ...voix);
  const actuel = s.phase === 'ecoute' ? s.ordre[s.index] : undefined;
  return {
    mode: 'bruitages' as const,
    phase: s.phase,
    tour: s.tour + 1,
    tours: s.settings.images,
    attente:
      s.phase === 'studio'
        ? ids(s)
            .filter((id) => !s.prets.includes(id))
            .map((id) => nom(s, id))
        : [],
    actuel: actuel ? { name: nom(s, actuel), image: bruit(s.lots[actuel]![s.tour]!) } : null,
    candidats: lecture
      ? s.ordre.map((id, i) => ({
          name: nom(s, id),
          image: bruit(s.lots[id]![s.tour]!),
          voix: s.phase === 'bilan' ? voix[i]! : 0,
          gagnant: s.phase === 'bilan' && max > 0 && voix[i] === max,
        }))
      : [],
    mystere: m
      ? {
          numero: s.mystere + 1,
          total: s.mysteres.length,
          name: nom(s, m.auteur),
          choix: m.choix.map(bruit),
          bon: s.phase === 'solution' ? solution(m, s) : null,
          trouveurs:
            s.phase === 'solution'
              ? Object.entries(s.votes).flatMap(([id, v]) => (v === solution(m, s) ? [nom(s, id)] : []))
              : [],
        }
      : null,
    votants: Object.keys(s.votes).length,
    electeurs: s.phase === 'vote' || s.phase === 'devine' ? votants(s).length : 0,
    endsAt: s.endsAt,
    durationMs: s.dureeMs,
    ranking: rankEntries(s.players, s.points),
  };
}
export type BruitagesPublic = ReturnType<typeof publicView>;

function privateView(s: BruitagesState, id: string) {
  const m = s.phase === 'devine' ? s.mysteres[s.mystere] : undefined;
  return {
    points: s.points[id] ?? 0,
    rank: rang(s, id),
    lot: s.phase === 'studio' ? (s.lots[id] ?? []).map(bruit) : [],
    mysteresDes: s.settings.images,
    faits: Object.keys(s.sons[id] ?? {}).map(Number),
    pret: s.prets.includes(id),
    vote: s.votes[id] ?? null,
    moi: s.phase === 'vote' ? s.ordre.indexOf(id) : -1,
    auteur: m?.auteur === id,
  };
}
export type BruitagesPrivate = ReturnType<typeof privateView>;

export const bruitages: GameModule<BruitagesState, BruitagesSettings> = {
  manifest: {
    id: 'bruitages',
    name: 'Bruits de bouche',
    description:
      'Une image, un micro, aucune honte : imitez le cochon, la chasse d’eau ou la roulette du dentiste. On vote pour le meilleur, puis on retrouve les images à l’oreille.',
    icon: '📢',
    category: 'quiz',
    version: '1.0.0',
    apiVersion: 1,
    minPlayers: 3,
    maxPlayers: 8,
    durationMin: 12,
    notice: {
      goal: 'Faire les meilleurs bruits, puis reconnaître ceux des autres.',
      steps: [
        'Chacun reçoit un lot d’images et enregistre leur bruit sur son téléphone, quatre secondes par bruit.',
        'Manche 1 : la TV montre l’image et passe le bruit. Votez pour le meilleur : 50 points par vote.',
        'Manche 2 : la TV ne passe que le bruit. Touchez la bonne image : 40 points, et 20 pour le bruiteur.',
      ],
      tips: [
        'Tenez le téléphone près de la bouche, et éloignez-vous des autres bruiteurs.',
        'Sans les mots : dire « cochon » en faisant le cochon, c’est tricher.',
      ],
    },
  },
  settingsSchema: bruitagesSettingsSchema,
  defaultSettings: bruitagesSettingsSchema.parse({}),
  actions: { bruit: bruitSchema, pret: videSchema, vote: voteSchema },

  initialize: (settings, players) => ({
    phase: 'ready',
    settings: bruitagesSettingsSchema.parse(settings),
    players: directory(players),
    points: Object.fromEntries(players.map((p) => [p.id, 0])),
    lots: {},
    sons: {},
    prets: [],
    tour: 0,
    ordre: [],
    index: 0,
    mysteres: [],
    mystere: 0,
    votes: {},
    endsAt: 0,
    dureeMs: 0,
  }),
  ...communs<BruitagesState>(),

  start(s, ctx) {
    if (s.phase !== 'ready') return fail('La partie a déjà commencé');
    if (ids(s).length < 3) return fail('Il faut au moins trois joueurs');
    const taille = s.settings.images + s.settings.mysteres;
    const pile = freshDeck(
      'bruitages',
      BRUITS.map((b) => b.id),
      ctx.random,
    );
    const lots = Object.fromEntries(ids(s).map((id, i) => [id, pile.slice(i * taille, (i + 1) * taille)]));
    Object.values(lots)
      .flat()
      .forEach((id) => markDrawn('bruitages', id));
    return ok(passer({ ...s, lots }, 'studio', taille * PAR_BRUIT_MS, ctx));
  },

  handleAction(s, p, type, payload, ctx) {
    if (!(p.id in s.players)) return fail('Joueur inconnu dans cette partie');
    if (type === 'bruit') {
      if (s.phase !== 'studio' || s.prets.includes(p.id)) return fail('Les enregistrements sont terminés');
      const parsed = bruitSchema.safeParse(payload);
      if (!parsed.success || !s.lots[p.id]?.[parsed.data.n]) return fail('Enregistrement invalide');
      return ok({
        ...s,
        sons: { ...s.sons, [p.id]: { ...s.sons[p.id], [parsed.data.n]: parsed.data.son } },
      });
    }
    if (type === 'pret') {
      if (s.phase !== 'studio') return fail('Les enregistrements sont terminés');
      if (s.prets.includes(p.id)) return ok(s);
      const next = { ...s, prets: [...s.prets, p.id] };
      return ok(everyConnectedDone(ctx, ids(s), (id) => next.prets.includes(id)) ? avance(next, ctx) : next);
    }
    if (type === 'vote') {
      if (s.phase !== 'vote' && s.phase !== 'devine') return fail('Pas de vote maintenant');
      const parsed = voteSchema.safeParse(payload);
      if (!parsed.success) return fail('Choix inconnu');
      const { choix } = parsed.data;
      if (p.id in s.votes) return fail('Réponse déjà enregistrée');
      if (!votants(s).includes(p.id)) return fail('Ce bruit est le vôtre');
      if (choix >= (s.phase === 'vote' ? s.ordre.length : CHOIX)) return fail('Choix inconnu');
      if (s.phase === 'vote' && s.ordre[choix] === p.id) return fail('On ne vote pas pour soi');
      const next = { ...s, votes: { ...s.votes, [p.id]: choix } };
      return ok(everyConnectedDone(ctx, votants(s), (id) => id in next.votes) ? compter(next, ctx) : next);
    }
    return fail('Action inconnue');
  },

  onTimer: (s, key, ctx) => (key === SUITE ? avance(s, ctx) : s),
  nextRound: avance,
  end: (s, ctx) => passer(s, 'final', 0, ctx),
  sonsPourTous: true,
  getPublicState: publicView,
  getPlayerState: privateView,
  /** Le son ne va qu’à la TV, un seul à la fois. */
  getHostState(s) {
    if (s.phase === 'ecoute') return { cle: `e${s.tour}-${s.index}`, son: s.sons[s.ordre[s.index]!]![s.tour] ?? null };
    if (s.phase === 'devine' || s.phase === 'solution') {
      const m = s.mysteres[s.mystere]!;
      return { cle: `m${s.mystere}`, son: s.sons[m.auteur]![m.n] ?? null };
    }
    return { cle: '', son: null };
  },

  suggest(s, id, random) {
    if (s.phase === 'studio' && !s.prets.includes(id)) return { type: 'pret', payload: {}, key: 'pret' };
    if ((s.phase === 'vote' || s.phase === 'devine') && !(id in s.votes) && votants(s).includes(id)) {
      const choix = (s.phase === 'vote' ? s.ordre : s.mysteres[s.mystere]!.choix)
        .map((_, i) => i)
        .filter((i) => s.phase !== 'vote' || s.ordre[i] !== id);
      return {
        type: 'vote',
        payload: { choix: choix[Math.floor(random() * choix.length)]! },
        key: `${s.phase}-${s.tour}-${s.mystere}`,
      };
    }
    return null;
  },
};
