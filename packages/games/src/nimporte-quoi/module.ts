import { z } from 'zod';
import type { GameContext, GameModule, PlayerRef } from '@partyhub/shared';
import { freshDeck, markDrawn } from '../common/deck.js';
import { addPoints, directory, everyConnectedDone, fail, ok, rankEntries, shuffle } from '../common/engine.js';
import { mediasWeb, type FilmWeb, type ImageWeb, type SonWeb } from '../web/medias.js';
import { IDEES, IMAGES, SONS } from './textes.js';

/**
 * N’importe quoi : internet lance un truc, à vous d’inventer la suite. Le nombre de manches de chaque épreuve se règle ;
 * d’origine, trois extraits vidéo et un son, dans le désordre.
 * - image : un GIF ou une photo sans contexte, chacun écrit la légende ;
 * - son : un bruit étrange, chacun explique ce qui se passe ;
 * - film : le titre d’un film que personne n’a vu, chacun invente le résumé, et le vrai se cache dans le lot.
 *
 * Le contenu est cherché pendant la manche d’avant. Si internet ne donne rien pour une épreuve, on passe à une autre ;
 * sans rien du tout, la partie s’arrête proprement avec une explication.
 */

export const EPREUVES = ['image', 'son', 'film'] as const;
export type Epreuve = (typeof EPREUVES)[number];

export const nimporteQuoiSettingsSchema = z.object({
  videos: z.number().int().min(0).max(6).default(3),
  sons: z.number().int().min(0).max(4).default(1),
  films: z.number().int().min(0).max(4).default(0),
});
export type NimporteQuoiSettings = z.infer<typeof nimporteQuoiSettingsSchema>;

export type NimporteQuoiPhase = 'ready' | 'recherche' | 'montre' | 'ecriture' | 'lecture' | 'vote' | 'bilan' | 'final';
export type Trouvaille =
  { epreuve: 'image'; image: ImageWeb } | { epreuve: 'son'; son: SonWeb } | { epreuve: 'film'; film: FilmWeb };

export const TEXTE_MAX: Readonly<Record<Epreuve, number>> = { image: 110, son: 110, film: 220 };
const SUITE = 'suite';
const VRAI = 'vrai';
const RECHERCHE_MS = 22_000;
const MONTRE_MS = 7000;
const ECRITURE_MS: Readonly<Record<Epreuve, number>> = { image: 60_000, son: 60_000, film: 90_000 };
const LECTURE_MS = 6500;
const VOTE_MS = 40_000;
const BILAN_MS = 11_000;
export const POINTS_VOTE = 50;
export const POINTS_VRAI = 100;
/** Recherches vides d’affilée avant de renoncer. */
const ECHECS_MAX = 6;

const texteSchema = z.object({ texte: z.string().trim().min(2).max(TEXTE_MAX.film) });
const voteSchema = z.object({ choix: z.number().int().min(0).max(12) });

export interface NimporteQuoiState {
  phase: NimporteQuoiPhase;
  settings: NimporteQuoiSettings;
  players: Record<string, string>;
  points: Record<string, number>;
  manche: number;
  /** Épreuves de la partie, dans l’ordre. */
  programme: Epreuve[];
  recherche: { id: string; epreuve: Epreuve } | null;
  /** Trouvaille prête pour la manche suivante. */
  reserve: Trouvaille | null;
  echecs: number;
  actuelle: Trouvaille | null;
  idees: Record<string, string[]>;
  textes: Record<string, string>;
  /** Ordre de lecture. `vrai` désigne le vrai résumé du film. */
  ordre: string[];
  rang: number;
  votes: Record<string, string>;
  panne: boolean;
  endsAt: number;
  dureeMs: number;
}

const ids = (s: NimporteQuoiState) => Object.keys(s.players);
const nom = (s: NimporteQuoiState, id: string) => (id === VRAI ? 'Le vrai résumé' : (s.players[id] ?? '?'));
const texteDe = (s: NimporteQuoiState, id: string) =>
  id === VRAI && s.actuelle?.epreuve === 'film' ? s.actuelle.film.resume : (s.textes[id] ?? '');
const electeurs = (s: NimporteQuoiState) => ids(s).filter((id) => s.ordre.some((x) => x !== id));
const votesPour = (s: NimporteQuoiState, id: string) => Object.values(s.votes).filter((v) => v === id).length;

function go(s: NimporteQuoiState, phase: NimporteQuoiPhase, ms: number, ctx: GameContext): NimporteQuoiState {
  ctx.cancel(SUITE);
  if (ms > 0) ctx.schedule(SUITE, ms);
  return { ...s, phase, endsAt: ms > 0 ? ctx.now() + ms : 0, dureeMs: ms };
}

/** Les épreuves demandées, mélangées. Tout à zéro : une partie ordinaire. */
function programmeDe({ videos, sons, films }: NimporteQuoiSettings, ctx: GameContext): Epreuve[] {
  const n = videos + sons + films > 0 ? { image: videos, son: sons, film: films } : { image: 3, son: 1, film: 0 };
  return shuffle(
    EPREUVES.flatMap((e) => Array.from({ length: n[e] }, () => e)),
    ctx.random,
  );
}

/** Lance la recherche de la prochaine trouvaille, sauf si elle est déjà là ou en route. */
function chercher(s: NimporteQuoiState, ctx: GameContext): NimporteQuoiState {
  if (s.reserve || s.recherche) return s;
  const voulue = s.programme[s.manche];
  if (!voulue) return s;
  // L’épreuve prévue est tentée deux fois de suite, puis les autres la remplacent.
  const essais = [voulue, voulue, ...EPREUVES.filter((e) => e !== voulue)];
  const epreuve = essais[s.echecs % essais.length]!;
  return { ...s, recherche: { id: `web-${ctx.now()}-${s.manche}-${s.echecs}`, epreuve } };
}

function ouvrir(prev: NimporteQuoiState, ctx: GameContext): NimporteQuoiState {
  if (prev.manche >= prev.programme.length) return go(prev, 'final', 0, ctx);
  if (!prev.reserve) return go(chercher(prev, ctx), 'recherche', RECHERCHE_MS, ctx);
  const { epreuve } = prev.reserve;
  const pile = freshDeck(`nimporte-quoi:${epreuve}`, [...IDEES[epreuve]], ctx.random);
  const idees = Object.fromEntries(
    ids(prev).map((id, i) => [id, [0, 1, 2].map((k) => pile[(i + k * 3) % pile.length]!)]),
  );
  const s = {
    ...prev,
    manche: prev.manche + 1,
    actuelle: prev.reserve,
    reserve: null,
    idees,
    textes: {},
    ordre: [],
    rang: 0,
    votes: {},
  };
  return go(chercher(s, ctx), 'montre', MONTRE_MS, ctx);
}

function apresEcriture(s: NimporteQuoiState, ctx: GameContext): NimporteQuoiState {
  const auteurs = Object.keys(s.textes);
  if (auteurs.length === 0) return ouvrir(s, ctx);
  const ordre = shuffle(s.actuelle?.epreuve === 'film' ? [...auteurs, VRAI] : auteurs, ctx.random);
  return go({ ...s, ordre, rang: 0 }, 'lecture', dureeLecture(s, ordre[0]!), ctx);
}
/** Un résumé de film se lit moins vite qu’une légende. */
const dureeLecture = (s: NimporteQuoiState, id: string) => LECTURE_MS + texteDe(s, id).length * 25;

function apresLecture(s: NimporteQuoiState, ctx: GameContext): NimporteQuoiState {
  if (s.rang + 1 < s.ordre.length)
    return go({ ...s, rang: s.rang + 1 }, 'lecture', dureeLecture(s, s.ordre[s.rang + 1]!), ctx);
  return s.ordre.length < 2 ? compter(s, ctx) : go(s, 'vote', VOTE_MS, ctx);
}

function compter(s: NimporteQuoiState, ctx: GameContext): NimporteQuoiState {
  let { points } = s;
  for (const [de, pour] of Object.entries(s.votes)) {
    points = pour === VRAI ? addPoints(points, de, POINTS_VRAI) : addPoints(points, pour, POINTS_VOTE);
  }
  return go({ ...s, points }, 'bilan', BILAN_MS, ctx);
}

function avance(s: NimporteQuoiState, ctx: GameContext): NimporteQuoiState {
  switch (s.phase) {
    case 'recherche':
      // Internet ne répond pas à temps : on arrête là plutôt que de laisser la TV vide.
      return s.manche > 0 ? go(s, 'final', 0, ctx) : go({ ...s, panne: true }, 'final', 0, ctx);
    case 'montre':
      return go(s, 'ecriture', ECRITURE_MS[s.actuelle!.epreuve], ctx);
    case 'ecriture':
      return apresEcriture(s, ctx);
    case 'lecture':
      return apresLecture(s, ctx);
    case 'vote':
      return compter(s, ctx);
    case 'bilan':
      return ouvrir(s, ctx);
    default:
      return s;
  }
}

/** Demande une trouvaille au serveur. Null si le service ne donne rien. */
export async function trouver(epreuve: Epreuve, ctx: GameContext): Promise<Trouvaille | null> {
  const web = mediasWeb();
  if (!web) return null;
  if (epreuve === 'film') {
    const film = await web.film();
    return film ? { epreuve, film } : null;
  }
  if (epreuve === 'image') {
    const theme = freshDeck('nimporte-quoi:gif', [...IMAGES], ctx.random)[0]!;
    markDrawn('nimporte-quoi:gif', theme);
    const image = await web.image(theme);
    return image ? { epreuve, image } : null;
  }
  const query = freshDeck('nimporte-quoi:sons', [...SONS.map(([q]) => q)], ctx.random)[0]!;
  markDrawn('nimporte-quoi:sons', query);
  const son = await web.son({ query, solution: SONS.find(([q]) => q === query)![1] });
  return son ? { epreuve, son } : null;
}

function publicView(s: NimporteQuoiState) {
  const t = s.phase === 'ready' || s.phase === 'recherche' || s.phase === 'final' ? null : s.actuelle;
  const devoile = s.phase === 'bilan';
  const max = Math.max(0, ...s.ordre.filter((id) => id !== VRAI).map((id) => votesPour(s, id)));
  return {
    mode: 'nimporte-quoi' as const,
    phase: s.phase,
    manche: s.manche,
    total: s.programme.length,
    epreuve: t?.epreuve ?? null,
    image: t?.epreuve === 'image' ? t.image : null,
    /** Sans la solution, qui n’arrive qu’au bilan. */
    son: t?.epreuve === 'son' ? { id: t.son.id, source: t.son.source } : null,
    film: t?.epreuve === 'film' ? { titre: t.film.titre, annee: t.film.annee, image: t.film.image } : null,
    solution: devoile && t?.epreuve === 'son' ? t.son.solution : null,
    /** Texte lu à l’écran, sans son auteur. */
    lecture:
      s.phase === 'lecture' ? { numero: s.rang + 1, total: s.ordre.length, texte: texteDe(s, s.ordre[s.rang]!) } : null,
    propositions: s.phase === 'vote' ? s.ordre.map((id) => texteDe(s, id)) : [],
    bilan: devoile
      ? s.ordre
          .map((id) => ({
            name: nom(s, id),
            texte: texteDe(s, id),
            vrai: id === VRAI,
            gagnant: id !== VRAI && max > 0 && votesPour(s, id) === max,
            votants: Object.entries(s.votes).flatMap(([de, pour]) => (pour === id ? [nom(s, de)] : [])),
          }))
          .sort((a, b) => Number(b.vrai) - Number(a.vrai) || b.votants.length - a.votants.length)
      : [],
    attente:
      s.phase === 'ecriture'
        ? ids(s)
            .filter((id) => !(id in s.textes))
            .map((id) => nom(s, id))
        : s.phase === 'vote'
          ? electeurs(s)
              .filter((id) => !(id in s.votes))
              .map((id) => nom(s, id))
          : [],
    panne: s.panne,
    endsAt: s.endsAt,
    durationMs: s.dureeMs,
    ranking: rankEntries(s.players, s.points),
  };
}
export type NimporteQuoiPublic = ReturnType<typeof publicView>;

export const nimporteQuoi: GameModule<NimporteQuoiState, NimporteQuoiSettings> = {
  manifest: {
    id: 'nimporte-quoi',
    name: 'N’importe quoi',
    description:
      'Internet envoie trois extraits vidéo absurdes et un bruit suspect. Inventez la légende ou l’explication, puis votez. Réservé aux adultes.',
    icon: '🌐',
    category: 'quiz',
    version: '1.0.0',
    apiVersion: 1,
    minPlayers: 3,
    maxPlayers: 10,
    durationMin: 10,
    notice: {
      goal: 'Faire rire les autres, ou leur faire croire n’importe quoi.',
      steps: [
        'Vidéo : la TV montre un court extrait sans contexte. Écrivez la pire légende.',
        'Son : la TV passe un bruit étrange. Expliquez ce qui est en train d’arriver.',
        'Film (à activer dans les réglages) : voici le titre d’un vrai film oublié. Inventez son résumé, le vrai se glisse parmi les vôtres.',
        'Tout est lu à l’écran sans dire qui a écrit quoi, puis chacun vote. 50 points par vote reçu.',
        'Pour un film, retrouver le vrai résumé rapporte 100 points.',
      ],
      tips: [
        'En panne ? « Souffler » propose une idée.',
        'Il faut internet. Des clés gratuites, dans Administration → Système, ajoutent les GIF et les films.',
        'Un bon faux résumé est un peu ennuyeux : c’est ce qui le rend crédible.',
      ],
    },
  },

  settingsSchema: nimporteQuoiSettingsSchema,
  defaultSettings: nimporteQuoiSettingsSchema.parse({}),
  actions: { texte: texteSchema, vote: voteSchema },

  initialize(settings, players) {
    return {
      phase: 'ready',
      settings: nimporteQuoiSettingsSchema.parse(settings),
      players: directory(players),
      points: Object.fromEntries(players.map((p) => [p.id, 0])),
      manche: 0,
      programme: [],
      recherche: null,
      reserve: null,
      echecs: 0,
      actuelle: null,
      idees: {},
      textes: {},
      ordre: [],
      rang: 0,
      votes: {},
      panne: false,
      endsAt: 0,
      dureeMs: 0,
    };
  },

  accueille: (s) => s.phase !== 'final',
  onPlayerJoin(s, p: PlayerRef) {
    return { ...s, players: { ...s.players, [p.id]: p.name }, points: { ...s.points, [p.id]: s.points[p.id] ?? 0 } };
  },
  onPlayerLeave(s, p: PlayerRef) {
    if (s.phase !== 'ready') return s;
    const players = { ...s.players };
    const points = { ...s.points };
    delete players[p.id];
    delete points[p.id];
    return { ...s, players, points };
  },

  start(s, ctx) {
    if (s.phase !== 'ready') return fail('La partie a déjà commencé');
    if (ids(s).length < 3) return fail('Il faut au moins trois joueurs');
    return ok(ouvrir({ ...s, programme: programmeDe(s.settings, ctx) }, ctx));
  },

  handleAction(s, p, type, payload, ctx) {
    if (!(p.id in s.players)) return fail('Joueur inconnu dans cette partie');
    if (type === 'texte') {
      if (s.phase !== 'ecriture') return fail('Ce n’est pas le moment d’écrire');
      const parsed = texteSchema.safeParse(payload);
      if (!parsed.success || parsed.data.texte.length > TEXTE_MAX[s.actuelle!.epreuve])
        return fail('Texte vide ou trop long');
      const next = { ...s, textes: { ...s.textes, [p.id]: parsed.data.texte } };
      return ok(everyConnectedDone(ctx, ids(s), (id) => id in next.textes) ? apresEcriture(next, ctx) : next);
    }
    if (type === 'vote') {
      if (s.phase !== 'vote') return fail('Pas de vote maintenant');
      if (p.id in s.votes) return fail('Vote déjà enregistré');
      const parsed = voteSchema.safeParse(payload);
      const choix = parsed.success ? s.ordre[parsed.data.choix] : undefined;
      if (!choix) return fail('Proposition inconnue');
      if (choix === p.id) return fail('On ne vote pas pour soi');
      const next = { ...s, votes: { ...s.votes, [p.id]: choix } };
      return ok(everyConnectedDone(ctx, electeurs(s), (id) => id in next.votes) ? compter(next, ctx) : next);
    }
    return fail('Action inconnue');
  },

  pendingJob: (s) =>
    s.recherche && s.phase !== 'final' ? { id: s.recherche.id, kind: 'web', input: s.recherche.epreuve } : null,
  runJob: (job, ctx) => trouver(job.input as Epreuve, ctx),
  completeJob(s, jobId, outcome, ctx) {
    if (jobId !== s.recherche?.id) return s;
    const trouvaille = outcome.ok ? (outcome.value as Trouvaille | null) : null;
    if (trouvaille) {
      const next = { ...s, recherche: null, reserve: trouvaille, echecs: 0 };
      return s.phase === 'recherche' ? ouvrir(next, ctx) : next;
    }
    const next = { ...s, recherche: null, echecs: s.echecs + 1 };
    if (next.echecs < ECHECS_MAX) return chercher(next, ctx);
    return s.phase === 'recherche' ? avance(next, ctx) : next;
  },

  onTimer: (s, key, ctx) => (key === SUITE ? avance(s, ctx) : s),
  nextRound: avance,
  calculateScores: (s) => rankEntries(s.players, s.points),
  end: (s, ctx) => go(s, 'final', 0, ctx),
  getPublicState: publicView,

  getPlayerState(s, playerId) {
    return {
      points: s.points[playerId] ?? 0,
      rank: rankEntries(s.players, s.points).find((e) => e.playerId === playerId)?.rank ?? null,
      idees: s.phase === 'ecriture' ? (s.idees[playerId] ?? []) : [],
      rendu: playerId in s.textes,
      /** Ma proposition dans la liste du vote, ou -1. */
      mien: s.phase === 'vote' ? s.ordre.indexOf(playerId) : -1,
      vote: playerId in s.votes,
    };
  },
  getHostState: () => ({}),
  isFinished: (s) => s.phase === 'final',

  suggest(s, playerId, random) {
    if (s.phase === 'ecriture' && !(playerId in s.textes))
      return { type: 'texte', payload: { texte: s.idees[playerId]?.[0] ?? 'Aucune idée' }, key: `texte-${s.manche}` };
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
