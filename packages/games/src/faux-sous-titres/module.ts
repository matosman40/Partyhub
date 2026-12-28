import { z } from 'zod';
import type { GameContext, GameModule, PlayerRef } from '@partyhub/shared';
import { freshDeck, markDrawn } from '../common/deck.js';
import { addPoints, directory, everyConnectedDone, fail, ok, rankEntries, shuffle } from '../common/engine.js';
import { BANQUE, souffler } from '../doublage/decoupe.js';
import { FILMS, type FilmId } from '../doublage/films.js';
import { scenesDesFilms } from '../doublage/module.js';
import { dureeMs, SCENES, type Scene } from '../doublage/scenes.js';

/**
 * Faux sous-titres : un extrait passe en version originale, sans traduction. Chacun écrit ses propres sous-titres sur
 * son téléphone, tous en même temps. L’extrait repasse ensuite avec les sous-titres de chacun, sans dire de qui ils
 * sont, et l’on vote pour les meilleurs.
 *
 * Les films, leurs minutages et le découpage sont ceux du Doublage sauvage.
 */

export const sousTitresSettingsSchema = z.object({
  manches: z.number().int().min(1).max(8).default(3),
});
export type SousTitresSettings = z.infer<typeof sousTitresSettingsSchema>;

export type SousTitresPhase =
  'ready' | 'casting' | 'projection' | 'ecriture' | 'diffusion' | 'vote' | 'bilan' | 'final';

export const LIGNE_MAX = 90;
/** Au-delà, écrire devient un devoir de vacances. */
const LIGNES_MAX = 6;
const DUREE_MAX_MS = 27_000;
/** Jeux d’idées par joueur : « Souffler » en propose un autre à chaque appui. */
const IDEES = 3;
const SUITE = 'suite';
const CASTING_MS = 5000;
const CHARGE_MS = 25_000;
const VOTE_MS = 30_000;
const BILAN_MS = 9000;
const MARGE_MS = 5000;
const ECHECS_MAX = 3;
export const POINTS_VOTE = 50;

const lignesSchema = z.object({ lignes: z.array(z.string().trim().max(LIGNE_MAX)).max(LIGNES_MAX) });
const voteSchema = z.object({ version: z.number().int().min(0).max(20) });
const cleSchema = z.object({ cle: z.number().int().min(0) });

export interface SousTitresState {
  phase: SousTitresPhase;
  settings: SousTitresSettings;
  players: Record<string, string>;
  points: Record<string, number>;
  manche: number;
  scene: Scene | null;
  scenes: string[];
  autos: Scene[];
  horsService: FilmId[];
  idees: Record<string, string[][]>;
  dits: string[];
  versions: Record<string, string[]>;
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
const convient = (x: Scene) => x.repliques.length <= LIGNES_MAX && dureeMs(x) <= DUREE_MAX_MS;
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
  // Chacun a ses propres idées, en plusieurs jeux : deux joueurs en panne n’écrivent pas la même chose.
  const patron = choisie.repliques.map((r) => [r[0], r[1], r[2], r[3].endsWith('?') ? '?' : ''] as const);
  const dits = new Set(s.dits);
  const idees: Record<string, string[][]> = {};
  for (let jeu = 0; jeu < IDEES; jeu++) {
    for (const id of ids(s)) {
      const textes = souffler(patron, BANQUE, dits, ctx.random);
      for (const t of textes) dits.add(t);
      (idees[id] ??= []).push(textes.map((t) => t.slice(0, LIGNE_MAX)));
    }
  }
  return go(
    {
      ...s,
      scene: choisie,
      idees,
      // La banque n’est pas sans fin : on n’évite que les idées de la manche précédente.
      dits: Object.values(idees).flat(2),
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

const tempsEcriture = (s: SousTitresState) => 45_000 + courante(s).repliques.length * 15_000;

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
      return s.charge ? go(s, 'projection', dureeMs(courante(s)) + MARGE_MS, ctx) : echec(s, ctx);
    case 'projection':
      return go(s, 'ecriture', tempsEcriture(s), ctx);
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
  const lignesDe = (id: string | undefined) => (id ? (s.versions[id] ?? []) : []);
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
    /** Version affichée : son numéro et ses lignes, jamais son auteur. */
    version: s.phase === 'diffusion' ? { numero: s.rang + 1, lignes: lignesDe(s.ordre[s.rang]) } : null,
    nombre: s.ordre.length,
    versions: s.phase === 'vote' ? s.ordre.map(lignesDe) : [],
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
              lignes: lignesDe(id).filter(Boolean),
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
      'Un vieux film passe en version originale, et chacun écrit les sous-titres qu’il veut. L’extrait repasse avec chaque version, et l’on vote pour la plus drôle. Réservé aux adultes.',
    icon: '💬',
    category: 'quiz',
    version: '1.0.0',
    apiVersion: 1,
    minPlayers: 3,
    maxPlayers: 8,
    durationMin: 15,
    notice: {
      goal: 'Écrire les sous-titres les plus drôles.',
      steps: [
        'La TV passe un extrait de film avec son vrai son, sans traduction.',
        'Chacun écrit ses sous-titres sur son téléphone, tous en même temps.',
        'L’extrait repasse une fois par version, toujours avec le vrai son, sans dire qui l’a écrite.',
        'Votez pour la meilleure, sauf la vôtre : 50 points par vote.',
      ],
      tips: [
        'En panne ? Le bouton « Souffler » propose une réplique.',
        'Une ligne vide, c’est aussi une réponse : le silence peut être très drôle.',
        'Moins vous comprenez l’anglais, mieux c’est.',
      ],
    },
  },

  settingsSchema: sousTitresSettingsSchema,
  defaultSettings: sousTitresSettingsSchema.parse({}),
  actions: { lignes: lignesSchema, vote: voteSchema },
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
    if (type === 'lignes') {
      if (s.phase !== 'ecriture') return fail('Ce n’est pas le moment d’écrire');
      const parsed = lignesSchema.safeParse(payload);
      if (!parsed.success) return fail('Sous-titre trop long');
      const lignes = courante(s).repliques.map((_, i) => parsed.data.lignes[i] ?? '');
      if (lignes.every((l) => l === '')) return fail('Écrivez au moins un sous-titre');
      const next = { ...s, versions: { ...s.versions, [p.id]: lignes } };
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
        type: 'lignes',
        payload: {
          lignes: shuffle(
            BANQUE.repliques.filter((r) => r.length <= 40),
            random,
          ).slice(0, courante(s).repliques.length),
        },
        key: `lignes-${s.manche}`,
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
