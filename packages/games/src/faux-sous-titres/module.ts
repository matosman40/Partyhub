import { z } from 'zod';
import type { GameContext, GameModule, PlayerRef } from '@partyhub/shared';
import { freshDeck, markDrawn } from '../common/deck.js';
import { addPoints, directory, everyConnectedDone, fail, ok, rankEntries, shuffle } from '../common/engine.js';
import { BANQUE } from '../doublage/decoupe.js';
import { FILMS, type FilmId } from '../doublage/films.js';
import { scenesDesFilms } from '../doublage/module.js';
import { dureeMs, SCENES, type Scene } from '../doublage/scenes.js';
import { couper, dialogue, passages, trouDe } from './dialogues.js';

/**
 * Faux sous-titres : dix secondes d’un vieux film passent deux fois, avec des sous-titres déjà écrits. Il en manque un :
 * chacun invente la réplique absente sur son téléphone. L’extrait repasse ensuite avec la réplique de chacun, sans dire
 * de qui elle est, et l’on vote pour la meilleure.
 *
 * Les films, leurs minutages et le découpage sont ceux du Doublage sauvage.
 */

export const sousTitresSettingsSchema = z.object({
  manches: z.number().int().min(1).max(8).default(3),
});
export type SousTitresSettings = z.infer<typeof sousTitresSettingsSchema>;

export type SousTitresPhase =
  'ready' | 'casting' | 'projection' | 'ecriture' | 'diffusion' | 'vote' | 'bilan' | 'final';

/** Un sous-titre tient sur une ligne. */
export const LIGNE_MAX = 70;
/** Lectures de l’extrait avant d’écrire. */
const PROJECTIONS = 2;
/** Idées par joueur : « Souffler » en propose un autre à chaque appui. */
const IDEES = 4;
const SUITE = 'suite';
const CASTING_MS = 5000;
const ECRITURE_MS = 60_000;
const CHARGE_MS = 25_000;
const VOTE_MS = 30_000;
const BILAN_MS = 9000;
const MARGE_MS = 5000;
const ECHECS_MAX = 3;
export const POINTS_VOTE = 50;

const texteSchema = z.object({ texte: z.string().trim().min(1).max(LIGNE_MAX) });
const voteSchema = z.object({ version: z.number().int().min(0).max(20) });
const cleSchema = z.object({ cle: z.number().int().min(0) });

export interface SousTitresState {
  phase: SousTitresPhase;
  settings: SousTitresSettings;
  players: Record<string, string>;
  points: Record<string, number>;
  manche: number;
  /** Le passage de dix secondes, déjà coupé. */
  scene: Scene | null;
  /** Sous-titres fournis, vide à la place de celui à inventer. */
  donnes: string[];
  trou: number;
  projections: number;
  scenes: string[];
  autos: Scene[];
  horsService: FilmId[];
  idees: Record<string, string[]>;
  dits: string[];
  versions: Record<string, string>;
  /** Ordre de passage des versions, tiré au sort : leur numéro ne dit pas qui les a écrites. */
  ordre: string[];
  rang: number;
  votes: Record<string, string>;
  /** Change à chaque lecture : une réponse tardive de la TV est ignorée. */
  cle: number;
  charge: boolean;
  echecs: number;
  panne: boolean;
  debutAt: number;
  endsAt: number;
  dureeMs: number;
  filmsJob: string | null;
}

const ids = (s: SousTitresState) => Object.keys(s.players);
const nom = (s: SousTitresState, id: string) => s.players[id] ?? '?';
/** Au moins trois répliques en dix secondes : de quoi installer la scène autour de celle qui manque. */
const convient = (x: Scene) => passages(x).some((p) => p.repliques.length >= 3);
const ECRITES = SCENES.filter(convient);
const courante = (s: SousTitresState): Scene => s.scene ?? ECRITES[0]!;

function go(s: SousTitresState, phase: SousTitresPhase, ms: number, ctx: GameContext): SousTitresState {
  ctx.cancel(SUITE);
  if (ms > 0) ctx.schedule(SUITE, ms);
  return { ...s, phase, debutAt: ctx.now(), endsAt: ms > 0 ? ctx.now() + ms : 0, dureeMs: ms };
}

function tirer(prev: SousTitresState, ctx: GameContext): SousTitresState {
  let s = prev;
  const lisible = (x: Scene) => !s.horsService.includes(x.film);
  const autos = s.autos.filter(lisible);
  let choisie = autos[0];
  if (choisie) {
    markDrawn('doublage:auto', choisie.id);
    s = { ...s, autos: autos.slice(1) };
  } else {
    const pile = [
      ...s.scenes,
      ...freshDeck(
        'soustitres:scenes',
        ECRITES.map((x) => x.id),
        ctx.random,
      ),
    ].map((id) => ECRITES.find((x) => x.id === id)!);
    choisie = pile.find(lisible) ?? pile[0]!;
    markDrawn('soustitres:scenes', choisie.id);
    const prise = choisie.id;
    s = { ...s, scenes: s.scenes.filter((id) => id !== prise) };
  }
  const scene = couper(choisie, ctx.random)!;
  const trou = trouDe(scene);
  const dits = new Set(s.dits);
  const donnes = dialogue(scene, trou, dits, ctx.random);
  // Chacun a ses propres idées : deux joueurs en panne n’écrivent pas la même chose.
  const courtes = BANQUE.repliques.filter((t) => t.length <= LIGNE_MAX);
  const pile = shuffle(courtes, ctx.random);
  const idees = Object.fromEntries(
    ids(s).map((id, i) => [id, Array.from({ length: IDEES }, (_, k) => pile[(i * IDEES + k) % pile.length]!)]),
  );
  return go(
    {
      ...s,
      scene,
      donnes,
      trou,
      projections: 0,
      idees,
      // Les répliques fournies ne reviennent pas dans les trois manches suivantes.
      dits: [...s.dits, ...donnes.filter(Boolean)].slice(-12),
      versions: {},
      ordre: [],
      rang: 0,
      votes: {},
      cle: s.cle + 1,
      charge: false,
    },
    'casting',
    CHARGE_MS,
    ctx,
  );
}

function ouvrir(s: SousTitresState, ctx: GameContext): SousTitresState {
  if (s.manche >= s.settings.manches) return go(s, 'final', 0, ctx);
  return tirer({ ...s, manche: s.manche + 1, echecs: 0 }, ctx);
}

function echec(prev: SousTitresState, ctx: GameContext, film?: FilmId): SousTitresState {
  const s = film ? { ...prev, horsService: [...prev.horsService, film] } : prev;
  if (s.echecs + 1 >= ECHECS_MAX) return go({ ...s, panne: true }, 'final', 0, ctx);
  return tirer({ ...s, echecs: s.echecs + 1 }, ctx);
}

/** La première lecture garde la clé du film qui vient de charger ; la suivante en change pour le rembobiner. */
function projeter(s: SousTitresState, ctx: GameContext): SousTitresState {
  const next = { ...s, projections: s.projections + 1, cle: s.projections > 0 ? s.cle + 1 : s.cle };
  return go(next, 'projection', dureeMs(courante(s)) + MARGE_MS, ctx);
}

function diffuser(s: SousTitresState, rang: number, ctx: GameContext): SousTitresState {
  return go({ ...s, rang, cle: s.cle + 1 }, 'diffusion', dureeMs(courante(s)) + MARGE_MS, ctx);
}

/** Tout le monde a rendu sa copie : les versions passent dans un ordre tiré au sort. */
function apresEcriture(s: SousTitresState, ctx: GameContext): SousTitresState {
  const ordre = shuffle(Object.keys(s.versions), ctx.random);
  if (ordre.length === 0) return ouvrir(s, ctx);
  return diffuser({ ...s, ordre }, 0, ctx);
}

function apresVersion(s: SousTitresState, ctx: GameContext): SousTitresState {
  if (s.rang + 1 < s.ordre.length) return diffuser(s, s.rang + 1, ctx);
  if (s.ordre.length < 2) return compter(s, ctx);
  return go(s, 'vote', VOTE_MS, ctx);
}

function compter(s: SousTitresState, ctx: GameContext): SousTitresState {
  let { points } = s;
  for (const id of Object.values(s.votes)) points = addPoints(points, id, POINTS_VOTE);
  return go({ ...s, points }, 'bilan', BILAN_MS, ctx);
}

function avance(s: SousTitresState, ctx: GameContext): SousTitresState {
  switch (s.phase) {
    case 'casting':
      return s.charge ? projeter(s, ctx) : echec(s, ctx);
    case 'projection':
      if (s.projections < PROJECTIONS) return projeter(s, ctx);
      return go(s, 'ecriture', ECRITURE_MS, ctx);
    case 'ecriture':
      return apresEcriture(s, ctx);
    case 'diffusion':
      return apresVersion(s, ctx);
    case 'vote':
      return compter(s, ctx);
    case 'bilan':
      return ouvrir(s, ctx);
    default:
      return s;
  }
}

/** Ceux qui peuvent voter : il faut au moins une version écrite par quelqu’un d’autre. */
const jury = (s: SousTitresState) => ids(s).filter((id) => s.ordre.some((auteur) => auteur !== id));
const votesPour = (s: SousTitresState, id: string) => Object.values(s.votes).filter((v) => v === id).length;

function publicView(s: SousTitresState) {
  const joue = s.phase !== 'ready' && s.phase !== 'final';
  const c = courante(s);
  const film = FILMS[c.film];
  const texteDe = (id: string | undefined) => (id ? (s.versions[id] ?? '') : '');
  const max = Math.max(0, ...s.ordre.map((id) => votesPour(s, id)));
  return {
    mode: 'faux-sous-titres' as const,
    phase: s.phase,
    manche: s.manche,
    total: s.settings.manches,
    film: joue ? { titre: film.titre, annee: film.annee } : null,
    video: joue ? { cle: s.cle, url: film.url, debut: c.debut, fin: c.fin } : null,
    charge: s.charge,
    repliques: joue
      ? c.repliques.map((r) => ({
          debut: Math.round((r[1] - c.debut) * 1000),
          fin: Math.round((r[2] - c.debut) * 1000),
        }))
      : [],
    /** Sous-titres fournis, et place de celui qui manque. */
    donnes: joue ? s.donnes : [],
    trou: s.trou,
    projection: s.projections,
    /** Version affichée : son numéro et sa réplique, jamais son auteur. */
    version: s.phase === 'diffusion' ? { numero: s.rang + 1, texte: texteDe(s.ordre[s.rang]) } : null,
    nombre: s.ordre.length,
    versions: s.phase === 'vote' ? s.ordre.map(texteDe) : [],
    rendus: Object.keys(s.versions).length,
    votants: Object.keys(s.votes).length,
    jury: s.phase === 'vote' ? jury(s).length : 0,
    joueurs: ids(s).length,
    attente:
      s.phase === 'ecriture'
        ? ids(s)
            .filter((id) => !s.versions[id])
            .map((id) => nom(s, id))
        : [],
    bilan:
      s.phase === 'bilan'
        ? s.ordre
            .map((id, i) => ({
              numero: i + 1,
              name: nom(s, id),
              votes: votesPour(s, id),
              gagnant: max > 0 && votesPour(s, id) === max,
              texte: texteDe(id),
            }))
            .sort((a, b) => b.votes - a.votes)
        : null,
    panne: s.panne,
    endsAt: s.endsAt,
    durationMs: s.dureeMs,
    ranking: rankEntries(s.players, s.points),
  };
}
export type SousTitresPublic = ReturnType<typeof publicView>;

export const fauxSousTitres: GameModule<SousTitresState, SousTitresSettings> = {
  manifest: {
    id: 'faux-sous-titres',
    name: 'Faux sous-titres',
    description:
      'Dix secondes d’un vieux film, et un sous-titre qui manque. Chacun invente la réplique, puis on vote pour la plus drôle. Réservé aux adultes.',
    icon: '💬',
    category: 'quiz',
    version: '1.0.0',
    apiVersion: 1,
    minPlayers: 3,
    maxPlayers: 8,
    durationMin: 10,
    notice: {
      goal: 'Inventer la réplique la plus drôle.',
      steps: [
        'La TV passe deux fois un extrait de dix secondes au plus. Les sous-titres sont déjà là, sauf un.',
        'Chacun invente la réplique manquante sur son téléphone, tous en même temps.',
        'L’extrait repasse une fois par réplique, sans dire qui l’a écrite.',
        'Votez pour la meilleure, sauf la vôtre : 50 points par vote.',
      ],
      tips: [
        'En panne ? Le bouton « Souffler » propose une réplique.',
        'Les autres répliques ne disent jamais de quoi l’on parle : à vous de décider.',
        'Moins vous comprenez l’anglais, mieux c’est.',
      ],
    },
  },

  settingsSchema: sousTitresSettingsSchema,
  defaultSettings: sousTitresSettingsSchema.parse({}),
  actions: { texte: texteSchema, vote: voteSchema },
  hostActions: { charge: cleSchema, refus: cleSchema, fini: cleSchema },

  handleHostAction(s, type, payload, ctx) {
    const parsed = cleSchema.safeParse(payload);
    if (!parsed.success) return fail('Données invalides');
    if (parsed.data.cle !== s.cle) return ok(s);
    if (type === 'charge') {
      if (s.phase !== 'casting' || s.charge) return ok(s);
      const reste = Math.max(1200, CASTING_MS - (ctx.now() - s.debutAt));
      return ok({ ...go(s, 'casting', reste, ctx), charge: true });
    }
    if (type === 'refus') return ok(s.phase === 'casting' && !s.charge ? echec(s, ctx, courante(s).film) : s);
    if (type === 'fini') return ok(s.phase === 'projection' || s.phase === 'diffusion' ? avance(s, ctx) : s);
    return fail('Action inconnue');
  },

  initialize(settings, players) {
    return {
      phase: 'ready',
      settings: sousTitresSettingsSchema.parse(settings),
      players: directory(players),
      points: Object.fromEntries(players.map((p) => [p.id, 0])),
      manche: 0,
      scene: null,
      donnes: [],
      trou: 1,
      projections: 0,
      scenes: [],
      autos: [],
      horsService: [],
      idees: {},
      dits: [],
      versions: {},
      ordre: [],
      rang: 0,
      votes: {},
      cle: 0,
      charge: false,
      echecs: 0,
      panne: false,
      debutAt: 0,
      endsAt: 0,
      dureeMs: 0,
      filmsJob: null,
    };
  },

  onPlayerJoin(s, p: PlayerRef) {
    if (s.phase !== 'ready') return s;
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
    return ok(ouvrir({ ...s, filmsJob: `films-${ctx.now()}` }, ctx));
  },

  handleAction(s, p, type, payload, ctx) {
    if (!(p.id in s.players)) return fail('Joueur inconnu dans cette partie');
    if (type === 'texte') {
      if (s.phase !== 'ecriture') return fail('Ce n’est pas le moment d’écrire');
      const parsed = texteSchema.safeParse(payload);
      if (!parsed.success) return fail('Réplique vide ou trop longue');
      const next = { ...s, versions: { ...s.versions, [p.id]: parsed.data.texte } };
      return ok(everyConnectedDone(ctx, ids(s), (id) => id in next.versions) ? apresEcriture(next, ctx) : next);
    }
    if (type === 'vote') {
      if (s.phase !== 'vote') return fail('Pas de vote maintenant');
      const parsed = voteSchema.safeParse(payload);
      const auteur = parsed.success ? s.ordre[parsed.data.version] : undefined;
      if (!auteur) return fail('Version inconnue');
      if (auteur === p.id) return fail('On ne vote pas pour soi');
      if (p.id in s.votes) return fail('Vote déjà enregistré');
      const next = { ...s, votes: { ...s.votes, [p.id]: auteur } };
      return ok(everyConnectedDone(ctx, jury(s), (id) => id in next.votes) ? compter(next, ctx) : next);
    }
    return fail('Action inconnue');
  },

  pendingJob: (s) =>
    s.filmsJob && s.phase !== 'final' ? { id: s.filmsJob, kind: 'doublage-films', input: null } : null,
  runJob: (_job, ctx, signal) => scenesDesFilms(ctx, signal),
  completeJob(s, jobId, outcome) {
    if (jobId !== s.filmsJob) return s;
    const autos = outcome.ok && Array.isArray(outcome.value) ? (outcome.value as Scene[]).filter(convient) : [];
    return { ...s, filmsJob: null, autos };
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
      rendu: playerId in s.versions,
      maVersion: s.phase === 'vote' ? s.ordre.indexOf(playerId) : -1,
      vote: s.votes[playerId] !== undefined ? s.ordre.indexOf(s.votes[playerId]!) : null,
    };
  },
  getHostState: () => ({}),
  isFinished: (s) => s.phase === 'final',

  suggest(s, playerId, random) {
    if (s.phase === 'ecriture' && !(playerId in s.versions))
      return {
        type: 'texte',
        payload: { texte: s.idees[playerId]?.[Math.floor(random() * IDEES)] ?? 'Aucune idée.' },
        key: `texte-${s.manche}`,
      };
    if (s.phase === 'vote' && !(playerId in s.votes)) {
      const choix = s.ordre.map((id, i) => ({ id, i })).filter((x) => x.id !== playerId);
      if (choix.length === 0) return null;
      return {
        type: 'vote',
        payload: { version: choix[Math.floor(random() * choix.length)]!.i },
        key: `vote-${s.manche}`,
      };
    }
    return null;
  },
};
