import { z } from 'zod';
import type { GameContext, GameJob, GameModule, JobOutcome, PlayerRef } from '@partyhub/shared';
import { CHANSONS } from './chansons.js';
import { validSongId, type KaraokeSource } from './source.js';
import { addPoints, directory, everyConnectedDone, fail, ok, rankEntries, shuffle } from '../common/engine.js';

/**
 * Karaoké : chacun chante à tour de rôle un passage d’une vidéo Dailymotion, YouTube ou de la médiathèque,
 * choisie depuis le téléphone. L’écran principal lance la vidéo ; le passage ne commence que lorsqu’elle joue
 * vraiment (une publicité peut passer avant). Une vidéo refusée ramène le chanteur au choix, avec d’autres versions
 * de la même chanson. Le téléphone enregistre la voix, rejouée ensuite sur l’écran avec l’image muette. Les autres
 * joueurs notent la prestation de 1 à 5 étoiles.
 */

export const karaokeSettingsSchema = z.object({
  segmentSeconds: z.number().int().min(6).max(25).default(20),
  pickSeconds: z.number().int().min(20).max(180).default(90),
});

export type KaraokeSettings = z.infer<typeof karaokeSettingsSchema>;

/** Vingt-cinq secondes de voix. Un iPhone n’enregistre pas en dessous de 64 à 128 kbit/s : la marge est pour lui. */
export const KARAOKE_CLIP_MAX_CHARS = 480_000;
const SOUND_URL = /^data:audio\/(webm|ogg|mp4)(;codecs=[A-Za-z0-9.,-]+)?;base64,[A-Za-z0-9+/]+={0,2}$/;

const VOTE_SECONDS = 20;
/** Marge accordée à l’envoi de l’enregistrement après la fin du passage. */
const SING_GRACE_MS = 8000;
const REPLAY_PAUSE_MS = 400;
const REVEAL_MS = 8000;
const POINTS_PER_STAR = 10;
/** Une publicité peut passer avant la chanson : au-delà, la vidéo est considérée comme refusée. */
const LOAD_MS = 75_000;
/** Après une vidéo refusée, le chanteur retrouve au moins ce temps pour en choisir une autre. */
const REPICK_MS = 60_000;
/** Vidéos refusées pendant un même passage : au-delà, on passe au chanteur suivant. */
const MAX_REFUSALS = 5;
/** Vidéos de la médiathèque proposées au chanteur. */
export const KARAOKE_MAX_FILES = 40;
/** Recherches et vérifications par passage : plafond, pour ménager les services de vidéo. */
const LOOKUPS_PER_TURN = 12;

const PICK_TIMEOUT = 'pick-timeout';
const LOAD_TIMEOUT = 'load-timeout';
const SING_TIMEOUT = 'sing-timeout';
const REPLAY_NEXT = 'replay-next';
const VOTE_TIMEOUT = 'vote-timeout';
const REVEAL_NEXT = 'reveal-next';
const ALL_TIMERS = [PICK_TIMEOUT, LOAD_TIMEOUT, SING_TIMEOUT, REPLAY_NEXT, VOTE_TIMEOUT, REVEAL_NEXT];

const songId = {
  source: z.enum(['dailymotion', 'youtube', 'fichier']),
  videoId: z.string().max(40),
};
const knownId = (song: { source: KaraokeSource; videoId: string }) => validSongId(song.source, song.videoId);

const singSchema = z
  .object({
    ...songId,
    title: z.string().trim().min(1).max(100),
    channel: z.string().trim().max(60).default(''),
    startSec: z.number().int().min(0).max(36_000),
  })
  .refine(knownId, 'Vidéo invalide');

const recordingSchema = z.object({
  dataUrl: z.string().max(KARAOKE_CLIP_MAX_CHARS).regex(SOUND_URL, 'Son invalide'),
});

const ratingSchema = z.object({ stars: z.number().int().min(1).max(5) });

/** Recherche de chanson : deux caractères au moins, 80 au plus (comme la zone de saisie). */
const searchSchema = z.object({ query: z.string().trim().min(2).max(80) });
const checkSchema = z.object(songId).refine(knownId, 'Vidéo invalide');

/** Action sans contenu : arrêter, passer son tour, commencer, changer de chanson. */
const emptySchema = z.object({}).strict();

/** L’écran principal dit si la vidéo joue ou si elle est refusée. `key` : lecture concernée, une réponse tardive est ignorée. */
const playbackSchema = z.object({ key: z.number().int().min(0) });

export type KaraokePhase = 'ready' | 'pick' | 'load' | 'sing' | 'replay' | 'vote' | 'reveal' | 'final';

export interface KaraokeSong {
  source: KaraokeSource;
  videoId: string;
  title: string;
  channel: string;
  startSec: number;
}

/** Résultat d’une recherche ou d’une vérification. Le serveur répond toujours, sans lever d’erreur. */
export type KaraokeLookup<T> = { ok: true; value: T } | { ok: false; code: string; message: string };

export interface KaraokeHit {
  source: KaraokeSource;
  videoId: string;
  title: string;
  channel: string;
}

export interface KaraokeVideo extends KaraokeHit {
  /** Durée en secondes ; null quand le serveur ne vérifie pas les vidéos (pas de clé). */
  durationSec: number | null;
}

/** Accès aux vidéos, branché par le serveur : la médiathèque, Dailymotion et YouTube (sa clé reste chez lui). */
export interface KaraokeVideos {
  search(query: string): Promise<KaraokeLookup<KaraokeHit[]>>;
  video(source: KaraokeSource, videoId: string): Promise<KaraokeLookup<KaraokeVideo>>;
  /** Vidéos de la médiathèque, proposées avant les autres. */
  files(): KaraokeHit[];
}

let provider: KaraokeVideos | null = null;

/** Le serveur branche ici son accès aux vidéos. Sans fournisseur, les recherches répondent « désactivé ». */
export function setKaraokeVideos(next: KaraokeVideos | null): void {
  provider = next;
}

/** Recherche ou vérification en attente, pour le chanteur d’un passage. */
interface KaraokeRequest {
  id: string;
  kind: 'karaoke-search' | 'karaoke-check' | 'karaoke-files';
  /** Vide pour la liste de la médiathèque : elle ne répond à personne en particulier. */
  playerId: string;
  /** Passage où la demande a été faite : une réponse qui arrive après ce passage est ignorée. */
  turn: number;
  query: string | null;
  source: KaraokeSource | null;
  videoId: string | null;
}

/** Dernière réponse à un joueur : résultats, vidéo vérifiée, ou erreur à afficher. */
export type KaraokeAnswer =
  { kind: 'search'; hits: KaraokeHit[] } | { kind: 'check'; video: KaraokeVideo } | { kind: 'error'; message: string };

export interface KaraokeState {
  name: string;
  icon: string;
  settings: KaraokeSettings;
  phase: KaraokePhase;
  /** Ordre de passage, tiré au lancement. Chacun chante une fois. */
  order: string[];
  index: number;
  endsAt: number;
  players: Record<string, string>;
  points: Record<string, number>;
  /** Passage choisi par le chanteur en cours. */
  song: KaraokeSong | null;
  /** Numéro de lecture : change à chaque lancement de vidéo, le lecteur de l’écran repart alors de zéro. */
  playback: number;
  /** Vidéos refusées pendant ce passage : elles ne sont plus proposées. */
  refused: string[];
  /** Explication donnée au chanteur quand sa vidéo vient d’être refusée. */
  notice: string | null;
  /** Vidéos de la médiathèque, lues au début de chaque passage. */
  files: KaraokeHit[];
  /** Voix du chanteur, rejouée sur l’écran principal. Jamais envoyée aux téléphones. */
  clip: string | null;
  /** auditeur -> nombre d’étoiles (1 à 5). */
  ratings: Record<string, number>;
  /** Points gagnés pendant le passage, révélés à la fin. */
  gains: Record<string, number>;
  /** Moyenne des étoiles du passage, révélée à la fin. */
  average: number | null;
  /** Passage arrêté par le chanteur : aucun vote, aucun point. Remis à faux à chaque nouveau tour. */
  abandoned: boolean;
  /** Recherches et vérifications en attente, dans l’ordre : le serveur les traite une à une. */
  requests: KaraokeRequest[];
  /** Dernière réponse à chaque joueur. */
  answers: Record<string, KaraokeAnswer>;
  /** Recherches et vérifications faites pendant le passage en cours. */
  lookups: number;
  /** Numéro de la prochaine demande : identifiant unique dans la salle. */
  nextJob: number;
}

function clearTimers(ctx: GameContext): void {
  for (const key of ALL_TIMERS) ctx.cancel(key);
}

function singerOf(s: KaraokeState): string | undefined {
  return s.order[s.index];
}

function listenersOf(s: KaraokeState): string[] {
  const singer = singerOf(s);
  return Object.keys(s.players).filter((id) => id !== singer);
}

function finish(s: KaraokeState, ctx: GameContext): KaraokeState {
  clearTimers(ctx);
  return { ...s, phase: 'final', endsAt: 0 };
}

function openPick(s: KaraokeState, ctx: GameContext): KaraokeState {
  clearTimers(ctx);
  const singer = singerOf(s);
  if (singer === undefined) return finish(s, ctx);
  // Un chanteur qui n’est plus dans la salle passe son tour.
  if (!(singer in s.players)) return nextSinger(s, ctx);
  const ms = s.settings.pickSeconds * 1000;
  ctx.schedule(PICK_TIMEOUT, ms);
  // La médiathèque est relue à chaque passage : une vidéo ajoutée en cours de soirée apparaît au tour suivant.
  const files: KaraokeRequest = {
    id: `k-${s.nextJob}`,
    kind: 'karaoke-files',
    playerId: '',
    turn: s.index,
    query: null,
    source: null,
    videoId: null,
  };
  return {
    ...s,
    phase: 'pick',
    song: null,
    clip: null,
    ratings: {},
    gains: {},
    average: null,
    abandoned: false,
    refused: [],
    notice: null,
    requests: [files],
    nextJob: s.nextJob + 1,
    answers: {},
    lookups: 0,
    endsAt: ctx.now() + ms,
  };
}

function nextSinger(s: KaraokeState, ctx: GameContext): KaraokeState {
  clearTimers(ctx);
  if (s.index + 1 < s.order.length) return openPick({ ...s, index: s.index + 1 }, ctx);
  return finish(s, ctx);
}

/** La chanson est choisie : l’écran principal lance la vidéo. Le passage attend qu’elle joue vraiment. */
function openLoad(s: KaraokeState, song: KaraokeSong, ctx: GameContext): KaraokeState {
  ctx.cancel(PICK_TIMEOUT);
  ctx.schedule(LOAD_TIMEOUT, LOAD_MS);
  return { ...s, phase: 'load', song, playback: s.playback + 1, notice: null, endsAt: ctx.now() + LOAD_MS };
}

/** La vidéo joue : le passage et l’enregistrement commencent. */
function openSing(s: KaraokeState, ctx: GameContext): KaraokeState {
  ctx.cancel(LOAD_TIMEOUT);
  const segment = s.settings.segmentSeconds * 1000;
  ctx.schedule(SING_TIMEOUT, segment + SING_GRACE_MS);
  return { ...s, phase: 'sing', endsAt: ctx.now() + segment };
}

/** Retour au choix après une vidéo qui ne se lance pas. `refused` : on cherche d’autres versions de la chanson. */
function backToPick(s: KaraokeState, refused: boolean, ctx: GameContext): KaraokeState {
  ctx.cancel(LOAD_TIMEOUT);
  ctx.cancel(SING_TIMEOUT);
  const song = s.song;
  const singer = singerOf(s);
  if (!song || singer === undefined) return reveal(s, ctx);
  const list = refused ? [...s.refused, song.videoId] : s.refused;
  if (list.length >= MAX_REFUSALS) return reveal({ ...s, clip: null, abandoned: true }, ctx);
  ctx.schedule(PICK_TIMEOUT, REPICK_MS);
  const next: KaraokeState = {
    ...s,
    phase: 'pick',
    song: null,
    refused: list,
    notice: refused
      ? `« ${song.title} » ne se lance pas sur l’écran. Prenez une autre version ou une autre chanson.`
      : null,
    answers: {},
    endsAt: ctx.now() + REPICK_MS,
  };
  if (!refused) return next;
  // Ce sont des propositions du jeu : elles ne comptent pas dans les recherches du chanteur.
  const lookups = next.lookups;
  const request = { kind: 'karaoke-search' as const, playerId: singer, query: song.title, source: null, videoId: null };
  return { ...queueLookup(next, request), lookups };
}

function openReplay(s: KaraokeState, clip: string, ctx: GameContext): KaraokeState {
  ctx.cancel(SING_TIMEOUT);
  const segment = s.settings.segmentSeconds * 1000;
  ctx.schedule(REPLAY_NEXT, segment + REPLAY_PAUSE_MS);
  return { ...s, phase: 'replay', clip, endsAt: ctx.now() + segment };
}

function openVote(s: KaraokeState, ctx: GameContext): KaraokeState {
  ctx.cancel(SING_TIMEOUT);
  ctx.cancel(REPLAY_NEXT);
  // Seul le chanteur est encore là : personne à qui demander une note.
  if (listenersOf(s).length === 0) return reveal(s, ctx);
  const ms = VOTE_SECONDS * 1000;
  ctx.schedule(VOTE_TIMEOUT, ms);
  return { ...s, phase: 'vote', endsAt: ctx.now() + ms };
}

function reveal(s: KaraokeState, ctx: GameContext): KaraokeState {
  for (const key of [PICK_TIMEOUT, LOAD_TIMEOUT, SING_TIMEOUT, REPLAY_NEXT, VOTE_TIMEOUT]) ctx.cancel(key);
  const values = Object.values(s.ratings);
  const average = values.length > 0 ? values.reduce((total, stars) => total + stars, 0) / values.length : null;
  const singer = singerOf(s);
  // Moyenne des étoiles : 10 points par étoile, 50 au maximum. Un passage sans note ne rapporte rien.
  const gained = average !== null && singer !== undefined ? Math.round(average * POINTS_PER_STAR) : 0;
  const gains: Record<string, number> = singer !== undefined && gained > 0 ? { [singer]: gained } : {};
  const points = singer !== undefined && gained > 0 ? addPoints(s.points, singer, gained) : s.points;
  ctx.schedule(REVEAL_NEXT, REVEAL_MS);
  return { ...s, phase: 'reveal', points, gains, average, endsAt: ctx.now() + REVEAL_MS };
}

/** Ajoute une demande à la file, et retire la réponse précédente de ce joueur. */
function queueLookup(s: KaraokeState, request: Omit<KaraokeRequest, 'id' | 'turn'>): KaraokeState {
  const answers = { ...s.answers };
  delete answers[request.playerId];
  return {
    ...s,
    nextJob: s.nextJob + 1,
    lookups: s.lookups + 1,
    requests: [...s.requests, { ...request, id: `k-${s.nextJob}`, turn: s.index }],
    answers,
  };
}

/** Recherche ou vérification en cours pour ce joueur, s’il en a une. */
function pendingLookupOf(s: KaraokeState, playerId: string): 'search' | 'check' | null {
  const request = s.requests.find((r) => r.playerId === playerId);
  if (!request) return null;
  return request.kind === 'karaoke-search' ? 'search' : 'check';
}

/** Transforme le résultat du serveur en réponse pour le joueur. Un résultat illisible devient une erreur. */
function answerOf(request: KaraokeRequest, outcome: JobOutcome, refused: string[]): KaraokeAnswer {
  const unreachable: KaraokeAnswer = {
    kind: 'error',
    message: 'La recherche ne répond pas pour le moment. Réessayez dans un instant.',
  };
  if (!outcome.ok) return unreachable;
  const result = outcome.value as { ok?: unknown; value?: unknown; code?: unknown; message?: unknown } | null;
  if (!result || typeof result !== 'object' || typeof result.ok !== 'boolean') return unreachable;
  if (!result.ok) {
    return { kind: 'error', message: typeof result.message === 'string' ? result.message : 'La recherche a échoué.' };
  }
  if (request.kind === 'karaoke-search') {
    const hits = Array.isArray(result.value) ? (result.value as KaraokeHit[]) : [];
    return { kind: 'search', hits: hits.filter((hit) => !refused.includes(hit.videoId)) };
  }
  if (!result.value || typeof result.value !== 'object') return unreachable;
  return { kind: 'check', video: result.value as KaraokeVideo };
}

/** Travail de la salle : lire la médiathèque, chercher une chanson ou vérifier une vidéo. Fait par le serveur. */
export async function runKaraokeJob(job: GameJob): Promise<KaraokeLookup<unknown>> {
  if (job.kind === 'karaoke-files') {
    return { ok: true, value: (provider?.files() ?? []).slice(0, KARAOKE_MAX_FILES) };
  }
  const input = (job.input ?? {}) as { query?: unknown; source?: unknown; videoId?: unknown };
  // Chanson de la liste : déjà vérifiée, elle se choisit même quand le serveur n’a pas accès à internet.
  const known =
    job.kind === 'karaoke-check'
      ? CHANSONS.find((song) => song.source === input.source && song.videoId === input.videoId)
      : undefined;
  if (known) {
    const { source, videoId, title, channel } = known;
    return { ok: true, value: { source, videoId, title, channel, durationSec: null } satisfies KaraokeVideo };
  }
  if (!provider) {
    return { ok: false, code: 'disabled', message: 'La recherche n’est pas disponible sur ce serveur.' };
  }
  if (job.kind === 'karaoke-search') return provider.search(String(input.query ?? ''));
  if (job.kind === 'karaoke-check') return provider.video(input.source as KaraokeSource, String(input.videoId ?? ''));
  return { ok: false, code: 'unknown', message: 'Travail inconnu.' };
}

function noticeFor() {
  return {
    goal: 'Chanter un passage de chanson, à tour de rôle, avec l’écran principal.',
    steps: [
      'Le chanteur choisit une chanson dans la liste, en cherche une, ou colle un lien Dailymotion ou YouTube.',
      'La vidéo se lance sur l’écran principal, parfois après une publicité : chantez dès qu’elle joue.',
      'Le téléphone enregistre votre voix pendant le passage.',
      'La voix est rejouée sur l’écran, pendant que le clip est muet. Les autres joueurs notent de 1 à 5 étoiles.',
      'Chaque étoile de moyenne vaut 10 points, soit 50 points au maximum.',
    ],
    tips: [
      'Le micro capte aussi la musique de la salle : tenez le téléphone près de la bouche.',
      'Les enregistrements ne sont pas conservés : chaque voix disparaît au passage suivant.',
      'Vos propres vidéos de karaoké (MP4 ou WebM) se chantent aussi : ajoutez-les dans la médiathèque de l’administration.',
      'Une vidéo qui refuse de se lancer ? Le jeu propose aussitôt d’autres versions de la chanson.',
    ],
  };
}

function publicView(s: KaraokeState) {
  const singer = singerOf(s);
  const base = {
    mode: 'karaoke' as const,
    phase: s.phase,
    kindLabel: 'Karaoké',
    prompt: 'Chantez à tour de rôle',
    name: s.name,
    icon: s.icon,
    index: s.index,
    total: s.order.length,
    playerCount: Object.keys(s.players).length,
    ranking: rankEntries(s.players, s.points),
    segmentSeconds: s.settings.segmentSeconds,
    singerName: singer !== undefined ? (s.players[singer] ?? '?') : '',
    song: s.song ? { title: s.song.title, channel: s.song.channel } : null,
    endsAt: s.endsAt,
  };

  if (s.phase === 'vote') {
    return {
      ...base,
      ratedCount: Object.keys(s.ratings).length,
      listenerCount: listenersOf(s).length,
    };
  }

  if (s.phase === 'reveal') {
    return {
      ...base,
      average: s.average,
      abandoned: s.abandoned,
      gained: singer !== undefined ? (s.gains[singer] ?? 0) : 0,
    };
  }

  return base;
}

function mediaSource(song: KaraokeSong) {
  if (song.source === 'fichier') return { type: 'asset' as const, assetId: song.videoId, mediaKind: 'video' as const };
  return { type: song.source, videoId: song.videoId };
}

/** Vue de l’écran principal seulement : la source du passage et la voix à rejouer ne vont jamais aux téléphones. */
function hostView(s: KaraokeState) {
  const singer = singerOf(s);
  const onScreen = s.phase === 'load' || s.phase === 'sing' || s.phase === 'replay';
  const pending =
    s.phase === 'pick' && singer !== undefined
      ? [s.players[singer] ?? '?']
      : s.phase === 'vote'
        ? listenersOf(s)
            .filter((id) => !(id in s.ratings))
            .map((id) => s.players[id] ?? '?')
        : [];
  // Même clé du lancement au rejeu : le lecteur revient au début du passage sans recharger la vidéo ni sa publicité.
  const media =
    s.song && onScreen
      ? {
          key: s.playback,
          source: mediaSource(s.song),
          startSec: s.song.startSec,
          durationSec: s.settings.segmentSeconds,
        }
      : null;
  return {
    media,
    muted: s.phase === 'replay',
    clip: s.phase === 'replay' ? s.clip : null,
    pending,
  };
}

export const karaoke: GameModule<KaraokeState, KaraokeSettings> = {
  manifest: {
    id: 'karaoke',
    name: 'Karaoké',
    description:
      'Choisissez une chanson et massacrez-en un passage : l’écran joue la musique, votre voix est rejouée devant tout le monde, et les autres notent.',
    icon: '🎤',
    category: 'quiz',
    version: '1.2.0',
    apiVersion: 1,
    // Il faut quelqu’un pour chanter et quelqu’un pour noter.
    minPlayers: 2,
    maxPlayers: 12,
    // Environ une minute par passage (choix, chant, rejeu, notes) : une partie à quatre dure à peu près cinq minutes.
    durationMin: 10,
    notice: noticeFor(),
  },

  settingsSchema: karaokeSettingsSchema,
  defaultSettings: karaokeSettingsSchema.parse({}),

  actions: {
    sing: singSchema,
    recording: recordingSchema,
    /** La musique joue, mais l’écran ne l’a pas signalé : le chanteur commence lui-même. */
    commencer: emptySchema,
    /** La vidéo ne se lance pas : le chanteur revient au choix. */
    changer: emptySchema,
    /** Le chanteur laisse son tour, sans chanter. */
    passer: emptySchema,
    abandon: emptySchema,
    rate: ratingSchema,
    search: searchSchema,
    check: checkSchema,
  },

  hostActions: {
    'video-joue': playbackSchema,
    'video-refusee': playbackSchema,
  },

  handleHostAction(s, type, payload, ctx) {
    const parsed = playbackSchema.safeParse(payload);
    if (!parsed.success) return fail('Données invalides');
    // Réponse d’une lecture précédente, ou passage déjà commencé : rien à faire.
    if (parsed.data.key !== s.playback) return ok(s);
    if (type === 'video-joue') return ok(s.phase === 'load' ? openSing(s, ctx) : s);
    if (type === 'video-refusee') return ok(s.phase === 'load' ? backToPick(s, true, ctx) : s);
    return fail('Action inconnue');
  },

  initialize(settings, players) {
    return {
      name: 'Karaoké',
      icon: '🎤',
      settings: karaokeSettingsSchema.parse(settings),
      phase: 'ready',
      order: [],
      index: 0,
      endsAt: 0,
      players: directory(players),
      points: Object.fromEntries(players.map((p) => [p.id, 0])),
      song: null,
      playback: 0,
      refused: [],
      notice: null,
      files: [],
      clip: null,
      ratings: {},
      gains: {},
      average: null,
      abandoned: false,
      requests: [],
      answers: {},
      lookups: 0,
      nextJob: 1,
    };
  },

  onPlayerJoin(s, p: PlayerRef) {
    if (s.phase !== 'ready') return s;
    return {
      ...s,
      players: { ...s.players, [p.id]: p.name },
      points: { ...s.points, [p.id]: s.points[p.id] ?? 0 },
    };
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
    if (Object.keys(s.players).length < 2) return fail('Il faut au moins deux joueurs');
    const order = shuffle(Object.keys(s.players), ctx.random);
    return ok(openPick({ ...s, order, index: 0 }, ctx));
  },

  handleAction(s, p, type, payload, ctx) {
    if (!(p.id in s.players)) return fail('Joueur inconnu dans cette partie');
    const singer = singerOf(s);

    if (type === 'sing') {
      if (s.phase !== 'pick') return fail('Ce n’est pas le moment de choisir une chanson');
      if (p.id !== singer) return fail('Ce n’est pas votre tour de chanter');
      const parsed = singSchema.safeParse(payload);
      if (!parsed.success) return fail('Chanson invalide');
      if (parsed.data.source === 'fichier' && !s.files.some((file) => file.videoId === parsed.data.videoId)) {
        return fail('Cette vidéo n’est plus dans la médiathèque');
      }
      return ok(openLoad(s, parsed.data, ctx));
    }

    if (type === 'commencer') {
      if (s.phase !== 'load') return fail('Rien à lancer maintenant');
      if (p.id !== singer) return fail('Seul le chanteur lance son passage');
      return ok(openSing(s, ctx));
    }

    if (type === 'changer') {
      if (s.phase !== 'load' && s.phase !== 'sing') return fail('Aucune vidéo à changer');
      if (p.id !== singer) return fail('Seul le chanteur change de chanson');
      return ok(backToPick(s, true, ctx));
    }

    if (type === 'passer') {
      if (s.phase !== 'pick') return fail('Rien à passer maintenant');
      if (p.id !== singer) return fail('Ce n’est pas votre tour');
      return ok(reveal({ ...s, clip: null, abandoned: true }, ctx));
    }

    if (type === 'recording') {
      if (s.phase !== 'sing') return fail('L’enregistrement n’est pas attendu maintenant');
      if (p.id !== singer) return fail('Seul le chanteur envoie sa voix');
      const parsed = recordingSchema.safeParse(payload);
      if (!parsed.success) return fail('Enregistrement invalide');
      return ok(openReplay(s, parsed.data.dataUrl, ctx));
    }

    if (type === 'abandon') {
      if (s.phase !== 'sing' && s.phase !== 'load') return fail('Rien à interrompre maintenant');
      if (p.id !== singer) return fail('Seul le chanteur peut passer son tour');
      // Passage interrompu : pas de vote sur une prestation qu’on n’a pas entendue en entier.
      return ok(reveal({ ...s, clip: null, abandoned: true }, ctx));
    }

    if (type === 'rate') {
      if (s.phase !== 'vote') return fail('Pas de note attendue maintenant');
      if (p.id === singer) return fail('Vous ne notez pas votre propre prestation');
      if (p.id in s.ratings) return fail('Note déjà enregistrée');
      const parsed = ratingSchema.safeParse(payload);
      if (!parsed.success) return fail('Note invalide');
      const next = { ...s, ratings: { ...s.ratings, [p.id]: parsed.data.stars } };
      const done = everyConnectedDone(ctx, listenersOf(s), (id) => id in next.ratings);
      return ok(done ? reveal(next, ctx) : next);
    }

    // Recherche et vérification : le chanteur seul, pendant le choix, une demande à la fois.
    if (type === 'search' || type === 'check') {
      if (s.phase !== 'pick') return fail('La recherche se fait pendant le choix de la chanson');
      if (p.id !== singer) return fail('Seul le chanteur cherche une chanson');
      if (s.requests.some((r) => r.playerId === p.id)) return fail('Une recherche est déjà en cours');
      if (s.lookups >= LOOKUPS_PER_TURN) {
        return fail('Trop de recherches pour ce passage. Choisissez parmi les résultats.');
      }
      if (type === 'search') {
        const parsed = searchSchema.safeParse(payload);
        if (!parsed.success) return fail('Tapez au moins deux caractères.');
        return ok(
          queueLookup(
            { ...s, notice: null },
            { kind: 'karaoke-search', playerId: p.id, query: parsed.data.query, source: null, videoId: null },
          ),
        );
      }
      const parsed = checkSchema.safeParse(payload);
      if (!parsed.success) return fail('Ce lien ne correspond à aucune vidéo.');
      return ok(
        queueLookup({ ...s, notice: null }, { kind: 'karaoke-check', playerId: p.id, query: null, ...parsed.data }),
      );
    }

    return fail('Action inconnue');
  },

  /** Un robot n’a pas de voix : il laisse son tour, sans lancer de vidéo sur l’écran, et note les autres. */
  suggest(s, playerId, random) {
    const singer = singerOf(s);
    if (s.phase === 'pick' && playerId === singer) return { key: 'passer', type: 'passer', payload: {} };
    if (s.phase === 'vote' && playerId !== singer && !(playerId in s.ratings)) {
      return { key: 'rate', type: 'rate', payload: { stars: 1 + Math.floor(random() * 5) } };
    }
    return null;
  },

  pendingJob(s) {
    const request = s.requests[0];
    if (!request) return null;
    return {
      id: request.id,
      kind: request.kind,
      input:
        request.kind === 'karaoke-search'
          ? { query: request.query }
          : { source: request.source, videoId: request.videoId },
    };
  },

  runJob: runKaraokeJob,

  completeJob(s, jobId: string, outcome: JobOutcome) {
    const request = s.requests.find((r) => r.id === jobId);
    if (!request) return s;
    const next: KaraokeState = { ...s, requests: s.requests.filter((r) => r.id !== jobId) };
    if (request.kind === 'karaoke-files') {
      const result = outcome.ok ? (outcome.value as KaraokeLookup<unknown> | null) : null;
      return result?.ok && Array.isArray(result.value) ? { ...next, files: result.value as KaraokeHit[] } : next;
    }
    // Réponse tardive : le passage a changé, ou le choix est terminé.
    if (request.turn !== s.index || s.phase !== 'pick') return next;
    return { ...next, answers: { ...next.answers, [request.playerId]: answerOf(request, outcome, s.refused) } };
  },

  onTimer(s, key, ctx) {
    if (key === PICK_TIMEOUT && s.phase === 'pick') return reveal(s, ctx);
    if (key === LOAD_TIMEOUT && s.phase === 'load') return backToPick(s, true, ctx);
    if (key === SING_TIMEOUT && s.phase === 'sing') return openVote({ ...s, clip: null }, ctx);
    if (key === REPLAY_NEXT && s.phase === 'replay') return openVote(s, ctx);
    if (key === VOTE_TIMEOUT && s.phase === 'vote') return reveal(s, ctx);
    if (key === REVEAL_NEXT && s.phase === 'reveal') return nextSinger(s, ctx);
    return s;
  },

  nextRound(s, ctx) {
    if (s.phase === 'pick') return reveal(s, ctx);
    if (s.phase === 'load') return reveal({ ...s, clip: null, abandoned: true }, ctx);
    if (s.phase === 'sing') return openVote({ ...s, clip: null }, ctx);
    if (s.phase === 'replay') return openVote(s, ctx);
    if (s.phase === 'vote') return reveal(s, ctx);
    if (s.phase === 'reveal') return nextSinger(s, ctx);
    return s;
  },

  calculateScores(s) {
    return rankEntries(s.players, s.points);
  },

  end(s, ctx) {
    return finish(s, ctx);
  },

  getPublicState(s) {
    return publicView(s);
  },

  getPlayerState(s, playerId) {
    const choosing = s.phase === 'pick' && singerOf(s) === playerId;
    const rank = rankEntries(s.players, s.points).find((e) => e.playerId === playerId)?.rank ?? null;
    return {
      points: s.points[playerId] ?? 0,
      rank,
      isSinger: singerOf(s) === playerId,
      myRating: s.ratings[playerId] ?? null,
      gained: s.phase === 'reveal' ? (s.gains[playerId] ?? 0) : null,
      // Recherche ou vérification du chanteur : son téléphone attend la réponse, puis l’affiche.
      lookup: { pending: pendingLookupOf(s, playerId), answer: s.answers[playerId] ?? null },
      files: choosing ? s.files : [],
      refused: choosing ? s.refused : [],
      notice: choosing ? s.notice : null,
    };
  },

  getHostState(s) {
    return hostView(s);
  },

  isFinished(s) {
    return s.phase === 'final';
  },
};
