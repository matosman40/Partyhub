import { IDS_EFFETS, type EffetVoix } from '../common/voix.js';
import { z } from 'zod';
import type { GameContext, GameJob, GameModule, JobOutcome, PlayerRef } from '@partyhub/shared';
import { CHANSONS } from './chansons.js';
import { caler, type KaraokeLigne } from './paroles.js';
import { validSongId, type KaraokeGenre, type KaraokeSource } from './source.js';
import { addPoints, directory, everyConnectedDone, fail, ok, rankEntries, shuffle } from '../common/engine.js';

/**
 * Karaoké : chacun chante à tour de rôle un extrait officiel (servi par PartyHub, avec ses paroles), une vidéo de la
 * médiathèque, ou un lien Dailymotion ou YouTube. Un extrait passe une première fois pour être écouté : le chanteur
 * touche la phrase qu’il entend, ce qui cale les paroles, puis il chante. L’écran principal lance la vidéo ; le passage ne commence que lorsqu’elle joue
 * vraiment (une publicité peut passer avant). Une vidéo refusée ramène le chanteur au choix, avec d’autres versions
 * de la même chanson. Le téléphone enregistre la voix, rejouée ensuite sur l’écran avec l’image muette. Les autres
 * joueurs notent la prestation de 1 à 5 étoiles.
 */

export const karaokeSettingsSchema = z.object({
  /** « direct » : la chanson entière, la voix sort de la TV. « rejeu » : un passage enregistré, puis rejoué. */
  formule: z.enum(['direct', 'rejeu']).default('direct'),
  /** Micros ouverts en même temps, en direct. */
  micros: z.number().int().min(1).max(6).default(2),
  /** Chansons par joueur. */
  tours: z.number().int().min(1).max(5).default(1),
  segmentSeconds: z.number().int().min(6).max(25).default(25),
  pickSeconds: z.number().int().min(20).max(300).default(150),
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
const LOAD_MS = 60_000;
/** Un extrait officiel dure trente secondes. */
const EXTRAIT_SEC = 29;
/** Chanson dont on ne connaît pas la durée : la TV dit quand elle est finie, ceci n’est qu’un filet. */
const CHANSON_MAX_SEC = 480;
/** Une vidéo peut marquer une pause pour se charger : on lui laisse cette marge. */
const MARGE_CHANSON_SEC = 12;
/** Un fichier servi par PartyHub n’a ni publicité ni lecteur à charger. */
const LOAD_DIRECT_MS = 30_000;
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
const REPETE_NEXT = 'repete-next';
const SING_TIMEOUT = 'sing-timeout';
const REPLAY_NEXT = 'replay-next';
const VOTE_TIMEOUT = 'vote-timeout';
const REVEAL_NEXT = 'reveal-next';
const ALL_TIMERS = [PICK_TIMEOUT, LOAD_TIMEOUT, REPETE_NEXT, SING_TIMEOUT, REPLAY_NEXT, VOTE_TIMEOUT, REVEAL_NEXT];

const songId = {
  source: z.enum(['extrait', 'dailymotion', 'youtube', 'fichier']),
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
const calerSchema = z.object({ ligne: z.number().int().min(0).max(500) });

const niveau = z.number().int().min(0).max(100);
const effetSchema = z.object({ effet: z.enum(IDS_EFFETS) });
const volumesSchema = z.object({ voix: niveau, musique: niveau, echo: niveau }).partial().strict();

const playbackSchema = z.object({
  key: z.number().int().min(0),
  /** Code donné par le lecteur quand il refuse (150 : lecture interdite sur ce site). */
  code: z.number().int().min(0).max(9999).optional(),
});
/** Où en est la vidéo, en millisecondes depuis son début : les paroles suivent l’image, pas une horloge à côté. */
const positionSchema = z.object({
  key: z.number().int().min(0),
  ms: z.number().min(0).max(36_000_000),
});
const decalerSchema = z.object({ ms: z.number().int().min(-10_000).max(10_000) });
const montrerSchema = z.object({ oui: z.boolean() });
/** En dessous, c’est le trajet du message, pas un vrai retard. */
const ECART_MIN_MS = 250;
/** Versions essayées d’office quand une vidéo ne se lance pas, avant de rendre la main au chanteur. */
const MAX_RELAIS = 3;

export type KaraokePhase = 'ready' | 'pick' | 'load' | 'repete' | 'sing' | 'replay' | 'vote' | 'reveal' | 'final';

export interface KaraokeSong {
  source: KaraokeSource;
  videoId: string;
  title: string;
  channel: string;
  startSec: number;
  /** Extrait : image ou son seul. Null pour les autres sources. */
  genre: KaraokeGenre | null;
  /** Durée de la vidéo ; null si le serveur ne la connaît pas. */
  durationSec: number | null;
}

/** Curseurs du direct, de 0 à 100. Ils restent les mêmes d’une chanson à l’autre. */
export interface KaraokeVolumes {
  voix: number;
  musique: number;
  echo: number;
}

/** Résultat d’une recherche ou d’une vérification. Le serveur répond toujours, sans lever d’erreur. */
export type KaraokeLookup<T> = { ok: true; value: T } | { ok: false; code: string; message: string };

export interface KaraokeHit {
  source: KaraokeSource;
  videoId: string;
  title: string;
  channel: string;
  genre?: KaraokeGenre;
}

export interface KaraokeVideo extends KaraokeHit {
  /** Durée en secondes ; null quand le serveur ne vérifie pas les vidéos (pas de clé). */
  durationSec: number | null;
}

/** Ce que l’on sait d’une chanson dont on cherche les paroles. */
export interface DemandeParoles {
  source: KaraokeSource;
  videoId: string;
  title: string;
  channel: string;
  durationSec: number | null;
  /** Ce que le chanteur avait tapé : souvent plus propre que le titre de la vidéo. */
  query: string | null;
}

/** Accès aux vidéos, branché par le serveur : la médiathèque, Dailymotion et YouTube (sa clé reste chez lui). */
export interface KaraokeVideos {
  search(query: string): Promise<KaraokeLookup<KaraokeHit[]>>;
  video(source: KaraokeSource, videoId: string): Promise<KaraokeLookup<KaraokeVideo>>;
  /** Vidéos de la médiathèque, proposées avant les autres. */
  files(): KaraokeHit[];
  /** Paroles minutées, la meilleure version d’abord ; vide quand il n’y en a pas. */
  paroles?(demande: DemandeParoles): Promise<KaraokeLigne[][]>;
}

let provider: KaraokeVideos | null = null;

/** Le serveur branche ici son accès aux vidéos. Sans fournisseur, les recherches répondent « désactivé ». */
export function setKaraokeVideos(next: KaraokeVideos | null): void {
  provider = next;
}

/** Recherche ou vérification en attente, pour le chanteur d’un passage. */
interface KaraokeRequest {
  id: string;
  kind: 'karaoke-search' | 'karaoke-check' | 'karaoke-files' | 'karaoke-paroles';
  /** Vide pour la liste de la médiathèque et les paroles : elles ne répondent à personne en particulier. */
  playerId: string;
  /** Passage où la demande a été faite : une réponse qui arrive après ce passage est ignorée. */
  turn: number;
  query: string | null;
  source: KaraokeSource | null;
  videoId: string | null;
  demande?: DemandeParoles;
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
  /** L’extrait a déjà été écouté : la prochaine lecture est la bonne. */
  repete: boolean;
  /** Paroles minutées de la chanson choisie. */
  paroles: KaraokeLigne[];
  /** Autres versions des paroles, quand la première ne convient pas. */
  versions: KaraokeLigne[][];
  /** La recherche des paroles a répondu (même pour dire qu’il n’y en a pas). */
  parolesCherchees: boolean;
  /** Les paroles s’affichent aussi sur la TV. Une vidéo de karaoké les montre parfois déjà. */
  parolesTv: boolean;
  /** Instant (horloge de la partie) où la vidéo en était à zéro ; null tant qu’elle ne joue pas. */
  origine: number | null;
  /** Dernière recherche du chanteur, et les vidéos entières qu’elle a trouvées. */
  demande: string | null;
  trouves: KaraokeHit[];
  /** Vidéos déjà essayées d’office après un refus. */
  relais: number;
  /** Écart entre la vidéo et les paroles (ms) ; null pour un extrait que le chanteur n’a pas encore calé. */
  decalage: number | null;
  /** Vidéos refusées pendant ce passage : elles ne sont plus proposées. */
  refused: string[];
  /** Explication donnée au chanteur quand sa vidéo vient d’être refusée. */
  notice: string | null;
  /** Vidéos de la médiathèque, lues au début de chaque passage. */
  files: KaraokeHit[];
  /** Voix du chanteur, rejouée sur l’écran principal. Jamais envoyée aux téléphones. */
  clip: string | null;
  /** Joueurs qui chantent avec le chanteur, micro ouvert. */
  choeur: string[];
  volumes: KaraokeVolumes;
  /** Effet choisi par chaque joueur pour sa voix, gardé d’une chanson à l’autre. */
  effets: Record<string, EffetVoix>;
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

const enDirect = (s: KaraokeState): boolean => s.settings.formule === 'direct';

/** Ceux qui notent : tous, sauf ceux qui chantent. */
function listenersOf(s: KaraokeState): string[] {
  const singer = singerOf(s);
  return Object.keys(s.players).filter((id) => id !== singer && !s.choeur.includes(id));
}

/** Durée du passage à l’écran, en secondes. */
function dureeSec(s: KaraokeState): number {
  if (!enDirect(s)) return s.settings.segmentSeconds;
  if (!s.song) return EXTRAIT_SEC;
  if (s.song.source === 'extrait') return EXTRAIT_SEC;
  const reste = s.song.durationSec === null ? CHANSON_MAX_SEC : s.song.durationSec - s.song.startSec;
  return Math.min(CHANSON_MAX_SEC, Math.max(5, reste) + MARGE_CHANSON_SEC);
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
    repete: false,
    paroles: [],
    versions: [],
    parolesCherchees: false,
    origine: null,
    demande: null,
    trouves: [],
    relais: 0,
    decalage: null,
    clip: null,
    choeur: [],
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
  ctx.cancel(REPETE_NEXT);
  const ms = song.source === 'extrait' || song.source === 'fichier' ? LOAD_DIRECT_MS : LOAD_MS;
  ctx.schedule(LOAD_TIMEOUT, ms);
  return { ...s, phase: 'load', song, playback: s.playback + 1, notice: null, endsAt: ctx.now() + ms };
}

/** Calages déjà faits, par vidéo : la deuxième fois, les paroles tombent juste tout de suite. */
const calages = new Map<string, number>();
const cleCalage = (song: { source: KaraokeSource; videoId: string }) => `${song.source}:${song.videoId}`;
function retenirCalage(s: KaraokeState): void {
  if (!s.song || s.decalage === null) return;
  calages.set(cleCalage(s.song), s.decalage);
  if (calages.size > 300) calages.delete(calages.keys().next().value!);
}

/** Position dans la vidéo, en millisecondes. */
const positionDe = (s: KaraokeState, now: number): number => (s.origine === null ? 0 : now - s.origine);
/** La lecture vient de commencer, au début choisi par le chanteur. */
const depart = (s: KaraokeState, ctx: GameContext): number => ctx.now() - (s.song?.startSec ?? 0) * 1000;

/** Nouvelle chanson : la vidéo se lance pendant que le serveur cherche les paroles. */
function openSong(s: KaraokeState, song: KaraokeSong, ctx: GameContext): KaraokeState {
  const decalage = calages.get(cleCalage(song)) ?? (song.source === 'extrait' ? null : 0);
  const next = openLoad(
    {
      ...s,
      paroles: [],
      versions: [],
      parolesCherchees: false,
      origine: null,
      decalage,
      repete: song.source !== 'extrait' || decalage !== null,
    },
    song,
    ctx,
  );
  const request: KaraokeRequest = {
    id: `k-${s.nextJob}`,
    kind: 'karaoke-paroles',
    playerId: '',
    turn: s.index,
    query: null,
    source: song.source,
    videoId: song.videoId,
    demande: {
      source: song.source,
      videoId: song.videoId,
      title: song.title,
      // « Médiathèque » n’est pas un artiste.
      channel: song.source === 'fichier' ? '' : song.channel,
      durationSec: song.durationSec,
      query: song.source === 'fichier' ? null : s.demande,
    },
  };
  return { ...next, nextJob: s.nextJob + 1, requests: [...s.requests, request] };
}

/** Première écoute : tout le monde découvre l’extrait, et le chanteur cale les paroles. */
function openRepete(s: KaraokeState, ctx: GameContext): KaraokeState {
  ctx.cancel(LOAD_TIMEOUT);
  const segment = dureeSec(s) * 1000;
  ctx.schedule(REPETE_NEXT, segment);
  return { ...s, phase: 'repete', origine: depart(s, ctx), endsAt: ctx.now() + segment };
}

/** L’écoute est finie : la même vidéo repart du début, cette fois pour chanter. */
function closeRepete(s: KaraokeState, ctx: GameContext): KaraokeState {
  if (!s.song) return reveal(s, ctx);
  retenirCalage(s);
  return openLoad({ ...s, repete: true }, s.song, ctx);
}

/** La vidéo joue : le passage et l’enregistrement commencent. */
function openSing(s: KaraokeState, ctx: GameContext): KaraokeState {
  ctx.cancel(LOAD_TIMEOUT);
  const segment = dureeSec(s) * 1000;
  // En direct, rien à attendre du téléphone à la fin.
  ctx.schedule(SING_TIMEOUT, segment + (enDirect(s) ? 500 : SING_GRACE_MS));
  return { ...s, phase: 'sing', origine: depart(s, ctx), endsAt: ctx.now() + segment };
}

/** Mots pour retrouver la même chanson ailleurs. */
const recherche = (song: { title: string; channel: string; source: KaraokeSource }) =>
  (song.source === 'extrait' ? `${song.channel} ${song.title}` : song.title).slice(0, 80);

/** Retour au choix après une vidéo qui ne se lance pas. `refused` : on cherche d’autres versions de la chanson. */
function backToPick(s: KaraokeState, refused: boolean, ctx: GameContext, raison = ''): KaraokeState {
  ctx.cancel(LOAD_TIMEOUT);
  ctx.cancel(REPETE_NEXT);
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
      ? `« ${song.title} » ne se lance pas sur l’écran${raison}. Prenez une autre version ou une autre chanson.`
      : null,
    answers: {},
    endsAt: ctx.now() + REPICK_MS,
  };
  if (!refused) return next;
  // Ce sont des propositions du jeu : elles ne comptent pas dans les recherches du chanteur.
  const lookups = next.lookups;
  const request = {
    kind: 'karaoke-search' as const,
    playerId: singer,
    query: recherche(song),
    source: null,
    videoId: null,
  };
  return { ...queueLookup(next, request), lookups };
}

/**
 * La vidéo ne se lance pas : la même chanson existe presque toujours ailleurs. On essaie d’office la version suivante,
 * et l’on ne rend la main au chanteur que si aucune ne marche.
 */
function relayer(s: KaraokeState, ctx: GameContext, code?: number): KaraokeState {
  const song = s.song;
  const refused = song ? [...s.refused, song.videoId] : s.refused;
  const suivante =
    song && s.relais < MAX_RELAIS && refused.length < MAX_REFUSALS
      ? s.trouves.find((hit) => !refused.includes(hit.videoId))
      : undefined;
  if (!suivante) return backToPick(s, true, ctx, code ? ` (code ${code})` : '');
  return openSong(
    { ...s, refused, relais: s.relais + 1 },
    {
      source: suivante.source,
      videoId: suivante.videoId,
      title: suivante.title,
      channel: suivante.channel,
      startSec: 0,
      genre: null,
      durationSec: null,
    },
    ctx,
  );
}

function openReplay(s: KaraokeState, clip: string, ctx: GameContext): KaraokeState {
  ctx.cancel(SING_TIMEOUT);
  const segment = s.settings.segmentSeconds * 1000;
  ctx.schedule(REPLAY_NEXT, segment + REPLAY_PAUSE_MS);
  return { ...s, phase: 'replay', clip, origine: depart(s, ctx), endsAt: ctx.now() + segment };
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
  for (const key of [PICK_TIMEOUT, LOAD_TIMEOUT, REPETE_NEXT, SING_TIMEOUT, REPLAY_NEXT, VOTE_TIMEOUT]) ctx.cancel(key);
  const values = Object.values(s.ratings);
  const average = values.length > 0 ? values.reduce((total, stars) => total + stars, 0) / values.length : null;
  const singer = singerOf(s);
  // Moyenne des étoiles : 10 points par étoile, 50 au maximum. Un passage sans note ne rapporte rien.
  const gained = average !== null && singer !== undefined ? Math.round(average * POINTS_PER_STAR) : 0;
  // Le chœur a chanté aussi : la moitié des points.
  const gains: Record<string, number> = {};
  if (singer !== undefined && gained > 0) {
    gains[singer] = gained;
    for (const id of s.choeur) gains[id] = Math.round(gained / 2);
  }
  let points = s.points;
  for (const [id, n] of Object.entries(gains)) points = addPoints(points, id, n);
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
  if (job.kind === 'karaoke-paroles') {
    const { demande } = (job.input ?? {}) as { demande?: DemandeParoles };
    return { ok: true, value: demande ? ((await provider?.paroles?.(demande)) ?? []) : [] };
  }
  const input = (job.input ?? {}) as { query?: unknown; source?: unknown; videoId?: unknown };
  if (!provider) {
    return { ok: false, code: 'disabled', message: 'La recherche n’est pas disponible sur ce serveur.' };
  }
  if (job.kind === 'karaoke-search') return provider.search(String(input.query ?? ''));
  if (job.kind === 'karaoke-check') {
    const res = await provider.video(input.source as KaraokeSource, String(input.videoId ?? ''));
    const liste = CHANSONS.find((c) => c.source === input.source && c.videoId === input.videoId);
    if (res.ok || !liste || res.code === 'error') return res;
    // Extrait retiré du catalogue : la même chanson existe presque toujours sous une autre référence.
    const autres = await provider.search(recherche(liste));
    const autre = autres.ok ? autres.value.find((hit) => hit.source === 'extrait') : undefined;
    return autre ? provider.video(autre.source, autre.videoId) : res;
  }
  return { ok: false, code: 'unknown', message: 'Travail inconnu.' };
}

function noticeFor() {
  return {
    goal: 'Chanter à tour de rôle : votre téléphone est le micro, la TV fait la scène.',
    steps: [
      'En direct : cherchez une chanson, elle passe en entier sur la TV et votre voix sort des haut-parleurs.',
      'Envie d’un duo ? Un autre joueur touche « Je chante aussi » : son téléphone devient un second micro.',
      'Les curseurs du téléphone règlent la voix, la musique et l’écho. À la fin, ceux qui ne chantent pas notent.',
      'La formule « Enregistré », dans les réglages, garde le jeu d’avant : un passage court, puis le rejeu de la voix.',
      'Le chanteur choisit une chanson dans la liste ou en cherche une.',
      'Première écoute : l’extrait passe à l’écran, et le chanteur touche la phrase qu’il entend. Les paroles se calent.',
      'Chanson entière : les paroles défilent sur la TV et le téléphone. Décalées ? Touchez la phrase en cours.',
      'Le téléphone enregistre votre voix pendant le passage.',
      'La voix est rejouée sur l’écran, pendant que le clip est muet. Les autres joueurs notent de 1 à 5 étoiles.',
      'Chaque étoile de moyenne vaut 10 points, soit 50 points au maximum.',
    ],
    tips: [
      'Ça siffle ? Éloignez le téléphone de la TV, ou baissez la voix. PartyHub coupe le sifflement tout seul.',
      'Les chansons entières viennent de YouTube : il faut une clé gratuite, dans Administration → Système.',
      'Le micro capte aussi la musique de la salle : tenez le téléphone près de la bouche.',
      'Les enregistrements ne sont pas conservés : chaque voix disparaît au passage suivant.',
      'Vos propres fichiers se chantent aussi (MP3, MP4…) : ajoutez-les à la médiathèque, nommés « Artiste - Titre ».',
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
    segmentSeconds: dureeSec(s),
    formule: s.settings.formule,
    /** Durée connue d’avance : la TV peut afficher un compte à rebours. */
    dureeConnue: !enDirect(s) || s.song?.source === 'extrait' || (s.song?.durationSec ?? null) !== null,
    choeur: s.choeur.map((id) => s.players[id] ?? '?'),
    micros: s.settings.micros,
    volumes: s.volumes,
    origine: s.origine,
    essai: s.relais,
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
  if (song.source === 'extrait') {
    const mediaKind = song.genre === 'clip' ? ('video' as const) : ('audio' as const);
    return { type: 'asset' as const, assetId: song.videoId, mediaKind, url: `/api/karaoke/extraits/${song.videoId}` };
  }
  if (song.source === 'fichier') {
    const mediaKind = song.genre === 'chanson' ? ('audio' as const) : ('video' as const);
    return { type: 'asset' as const, assetId: song.videoId, mediaKind };
  }
  return { type: song.source, videoId: song.videoId };
}

/** Vue de l’écran principal seulement : la source du passage et la voix à rejouer ne vont jamais aux téléphones. */
function hostView(s: KaraokeState) {
  const singer = singerOf(s);
  const onScreen = ['load', 'repete', 'sing', 'replay'].includes(s.phase);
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
          durationSec: dureeSec(s),
        }
      : null;
  return {
    media,
    muted: s.phase === 'replay',
    // La voix d’origine ne couvre pas le chanteur ; une version instrumentale n’en a pas.
    voixBaissee: s.repete && s.song?.source === 'extrait' && s.song.genre !== 'instrumental',
    paroles: onScreen && s.parolesTv && s.decalage !== null ? s.paroles : [],
    sansParoles: s.parolesCherchees && s.paroles.length === 0,
    decalage: s.decalage,
    clip: s.phase === 'replay' ? s.clip : null,
    /** Joueurs dont la TV fait entendre le micro. */
    effets: s.effets,
    enChant:
      enDirect(s) && singer !== undefined && ['pick', 'load', 'sing'].includes(s.phase) ? [singer, ...s.choeur] : [],
    pending,
  };
}

export const karaoke: GameModule<KaraokeState, KaraokeSettings> = {
  manifest: {
    id: 'karaoke',
    name: 'Karaoké',
    description:
      'Le téléphone devient un micro : la chanson passe en entier sur la TV, votre voix sort des haut-parleurs, seul, en duo ou tous ensemble. Les autres notent.',
    icon: '🎤',
    category: 'quiz',
    version: '3.0.0',
    apiVersion: 1,
    // Seul, on chante sans note. À plusieurs, les autres notent.
    minPlayers: 1,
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
    /** Pendant l’écoute : le chanteur touche la phrase qu’il entend, puis lance le passage. */
    caler: calerSchema,
    /** Avancer ou retarder un peu les paroles. */
    decaler: decalerSchema,
    /** Ce ne sont pas les bonnes : version suivante. */
    'autres-paroles': emptySchema,
    /** Paroles sur la TV, ou seulement sur le téléphone. */
    'paroles-tv': montrerSchema,
    chanter: emptySchema,
    /** La vidéo ne se lance pas : le chanteur revient au choix. */
    changer: emptySchema,
    /** Le chanteur laisse son tour, sans chanter. */
    passer: emptySchema,
    abandon: emptySchema,
    /** Chanter avec le chanteur, micro ouvert ; ou reposer le micro. */
    rejoindre: emptySchema,
    quitter: emptySchema,
    /** Fin avant la fin : la salle passe aux notes. */
    terminer: emptySchema,
    volumes: volumesSchema,
    /** Effet sur sa propre voix. */
    effet: effetSchema,
    rate: ratingSchema,
    search: searchSchema,
    check: checkSchema,
  },

  hostActions: {
    'video-joue': playbackSchema,
    'video-refusee': playbackSchema,
    'video-finie': playbackSchema,
    'video-position': positionSchema,
    volumes: volumesSchema,
  },

  handleHostAction(s, type, payload, ctx) {
    if (type === 'volumes') {
      const volumes = volumesSchema.safeParse(payload);
      return volumes.success ? ok({ ...s, volumes: { ...s.volumes, ...volumes.data } }) : fail('Volume invalide');
    }
    if (type === 'video-position') {
      const lu = positionSchema.safeParse(payload);
      if (!lu.success) return fail('Données invalides');
      if (lu.data.key !== s.playback || s.origine === null || !['repete', 'sing', 'replay'].includes(s.phase))
        return ok(s);
      const origine = ctx.now() - lu.data.ms;
      return ok(Math.abs(origine - s.origine) < ECART_MIN_MS ? s : { ...s, origine });
    }
    const parsed = playbackSchema.safeParse(payload);
    if (!parsed.success) return fail('Données invalides');
    // Réponse d’une lecture précédente, ou passage déjà commencé : rien à faire.
    if (parsed.data.key !== s.playback) return ok(s);
    if (type === 'video-joue') {
      if (s.phase !== 'load') return ok(s);
      return ok(s.repete ? openSing(s, ctx) : openRepete(s, ctx));
    }
    if (type === 'video-refusee') return ok(s.phase === 'load' ? relayer(s, ctx, parsed.data.code) : s);
    if (type === 'video-finie') {
      if (s.phase === 'repete') return ok(closeRepete(s, ctx));
      return ok(s.phase === 'sing' && enDirect(s) ? openVote({ ...s, clip: null }, ctx) : s);
    }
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
      repete: false,
      paroles: [],
      versions: [],
      parolesCherchees: false,
      parolesTv: true,
      origine: null,
      demande: null,
      trouves: [],
      relais: 0,
      decalage: null,
      refused: [],
      notice: null,
      files: [],
      clip: null,
      choeur: [],
      volumes: { voix: 60, musique: 80, echo: 25 },
      effets: {},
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
    const joueurs = Object.keys(s.players);
    if (joueurs.length < 1) return fail('Il faut au moins un joueur');
    const tour = shuffle(joueurs, ctx.random);
    const order = Array.from({ length: s.settings.tours }, () => tour).flat();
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
      // Le genre vient du serveur, jamais du téléphone. Un extrait doit donc avoir été vérifié juste avant.
      const answer = s.answers[p.id];
      const verifie = answer?.kind === 'check' && answer.video.videoId === parsed.data.videoId ? answer.video : null;
      if (parsed.data.source === 'extrait' && !verifie) return fail('Choisissez d’abord cette chanson');
      const fichier = s.files.find((file) => file.videoId === parsed.data.videoId);
      return ok(
        openSong(
          { ...s, relais: 0 },
          {
            ...parsed.data,
            genre: verifie?.genre ?? fichier?.genre ?? null,
            durationSec: verifie?.durationSec ?? null,
          },
          ctx,
        ),
      );
    }

    if (type === 'volumes') {
      const parsed = volumesSchema.safeParse(payload);
      return parsed.success ? ok({ ...s, volumes: { ...s.volumes, ...parsed.data } }) : fail('Volume invalide');
    }

    if (type === 'effet') {
      const parsed = effetSchema.safeParse(payload);
      return parsed.success ? ok({ ...s, effets: { ...s.effets, [p.id]: parsed.data.effet } }) : fail('Effet inconnu');
    }

    if (type === 'rejoindre') {
      if (!enDirect(s)) return fail('On chante chacun son tour dans cette formule');
      if (!['pick', 'load', 'repete', 'sing'].includes(s.phase)) return fail('La chanson est finie');
      if (p.id === singer || s.choeur.includes(p.id)) return ok(s);
      if (s.choeur.length + 1 >= s.settings.micros) return fail('Tous les micros sont pris');
      return ok({ ...s, choeur: [...s.choeur, p.id] });
    }

    if (type === 'quitter') {
      if (!s.choeur.includes(p.id)) return ok(s);
      if (!['pick', 'load', 'repete', 'sing'].includes(s.phase)) return fail('La chanson est finie');
      return ok({ ...s, choeur: s.choeur.filter((id) => id !== p.id) });
    }

    if (type === 'terminer') {
      if (s.phase !== 'sing' || !enDirect(s)) return fail('Rien à terminer maintenant');
      if (p.id !== singer) return fail('Seul le chanteur arrête la chanson');
      return ok(openVote({ ...s, clip: null }, ctx));
    }

    if (type === 'commencer') {
      if (s.phase !== 'load') return fail('Rien à lancer maintenant');
      if (p.id !== singer) return fail('Seul le chanteur lance son passage');
      return ok(openSing({ ...s, repete: true }, ctx));
    }

    if (type === 'decaler' || type === 'autres-paroles' || type === 'paroles-tv') {
      if (p.id !== singer && !s.choeur.includes(p.id)) return fail('Seuls les chanteurs règlent les paroles');
      if (type === 'paroles-tv') {
        const lu = montrerSchema.safeParse(payload);
        return lu.success ? ok({ ...s, parolesTv: lu.data.oui }) : fail('Réglage invalide');
      }
      if (type === 'autres-paroles') {
        if (s.versions.length < 2) return fail('Pas d’autre version des paroles');
        const n = (s.versions.indexOf(s.paroles) + 1) % s.versions.length;
        return ok({ ...s, paroles: s.versions[n]! });
      }
      const lu = decalerSchema.safeParse(payload);
      if (!lu.success || s.decalage === null) return fail('Paroles pas encore calées');
      const next = { ...s, decalage: s.decalage + lu.data.ms };
      retenirCalage(next);
      return ok(next);
    }

    // Pendant la chanson aussi : toucher la phrase qu’on entend recale les paroles, sur la TV et les téléphones.
    if (type === 'caler' && s.phase === 'sing') {
      if (p.id !== singer && !s.choeur.includes(p.id)) return fail('Seuls les chanteurs calent les paroles');
      const lu = calerSchema.safeParse(payload);
      const ligne = lu.success ? s.paroles[lu.data.ligne] : undefined;
      if (!ligne) return fail('Phrase inconnue');
      const next = { ...s, decalage: caler(ligne, positionDe(s, ctx.now())) };
      retenirCalage(next);
      return ok(next);
    }

    if (type === 'caler' || type === 'chanter') {
      if (s.phase !== 'repete') return fail('L’écoute est terminée');
      if (p.id !== singer) return fail('Seul le chanteur cale les paroles');
      if (type === 'chanter') return ok(closeRepete(s, ctx));
      const parsed = calerSchema.safeParse(payload);
      const ligne = parsed.success ? s.paroles[parsed.data.ligne] : undefined;
      if (!ligne) return fail('Phrase inconnue');
      return ok({ ...s, decalage: caler(ligne, positionDe(s, ctx.now())) });
    }

    if (type === 'changer') {
      if (s.phase !== 'load' && s.phase !== 'repete' && s.phase !== 'sing') return fail('Aucune vidéo à changer');
      if (p.id !== singer) return fail('Seul le chanteur change de chanson');
      return ok(backToPick(s, true, ctx));
    }

    if (type === 'passer') {
      if (s.phase !== 'pick') return fail('Rien à passer maintenant');
      if (p.id !== singer) return fail('Ce n’est pas votre tour');
      return ok(reveal({ ...s, clip: null, abandoned: true }, ctx));
    }

    if (type === 'recording') {
      if (enDirect(s)) return fail('En direct, rien n’est enregistré');
      if (s.phase !== 'sing') return fail('L’enregistrement n’est pas attendu maintenant');
      if (p.id !== singer) return fail('Seul le chanteur envoie sa voix');
      const parsed = recordingSchema.safeParse(payload);
      if (!parsed.success) return fail('Enregistrement invalide');
      return ok(openReplay(s, parsed.data.dataUrl, ctx));
    }

    if (type === 'abandon') {
      if (s.phase !== 'sing' && s.phase !== 'load' && s.phase !== 'repete')
        return fail('Rien à interrompre maintenant');
      if (p.id !== singer) return fail('Seul le chanteur peut passer son tour');
      // Passage interrompu : pas de vote sur une prestation qu’on n’a pas entendue en entier.
      return ok(reveal({ ...s, clip: null, abandoned: true }, ctx));
    }

    if (type === 'rate') {
      if (s.phase !== 'vote') return fail('Pas de note attendue maintenant');
      if (p.id === singer || s.choeur.includes(p.id)) return fail('Vous ne notez pas votre propre prestation');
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
            { ...s, notice: null, demande: parsed.data.query, relais: 0 },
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
    if (s.phase === 'vote' && listenersOf(s).includes(playerId) && !(playerId in s.ratings)) {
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
          : request.demande
            ? { demande: request.demande }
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
    if (request.kind === 'karaoke-paroles') {
      const result = outcome.ok ? (outcome.value as KaraokeLookup<unknown> | null) : null;
      if (!result?.ok || !Array.isArray(result.value) || s.song?.videoId !== request.videoId) return next;
      const versions = (result.value as KaraokeLigne[][]).filter((v) => Array.isArray(v) && v.length > 0);
      return { ...next, versions, paroles: versions[0] ?? [], parolesCherchees: true };
    }
    // Réponse tardive : le passage a changé, ou le choix est terminé.
    if (request.turn !== s.index || s.phase !== 'pick') return next;
    const answer = answerOf(request, outcome, s.refused);
    // Les chansons entières trouvées serviront de relais si la vidéo choisie ne se lance pas.
    const trouves =
      answer.kind === 'search'
        ? answer.hits.filter((hit) => hit.source === 'youtube' || hit.source === 'dailymotion')
        : next.trouves;
    return { ...next, trouves, answers: { ...next.answers, [request.playerId]: answer } };
  },

  onTimer(s, key, ctx) {
    if (key === PICK_TIMEOUT && s.phase === 'pick') return reveal(s, ctx);
    if (key === LOAD_TIMEOUT && s.phase === 'load') return relayer(s, ctx);
    if (key === REPETE_NEXT && s.phase === 'repete') return closeRepete(s, ctx);
    if (key === SING_TIMEOUT && s.phase === 'sing') return openVote({ ...s, clip: null }, ctx);
    if (key === REPLAY_NEXT && s.phase === 'replay') return openVote(s, ctx);
    if (key === VOTE_TIMEOUT && s.phase === 'vote') return reveal(s, ctx);
    if (key === REVEAL_NEXT && s.phase === 'reveal') return nextSinger(s, ctx);
    return s;
  },

  nextRound(s, ctx) {
    if (s.phase === 'pick') return reveal(s, ctx);
    if (s.phase === 'load') return reveal({ ...s, clip: null, abandoned: true }, ctx);
    if (s.phase === 'repete') return closeRepete(s, ctx);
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
      isChoeur: s.choeur.includes(playerId),
      myRating: s.ratings[playerId] ?? null,
      gained: s.phase === 'reveal' ? (s.gains[playerId] ?? 0) : null,
      // Recherche ou vérification du chanteur : son téléphone attend la réponse, puis l’affiche.
      lookup: { pending: pendingLookupOf(s, playerId), answer: s.answers[playerId] ?? null },
      files: choosing ? s.files : [],
      refused: choosing ? s.refused : [],
      notice: choosing ? s.notice : null,
      // Le chanteur a les paroles sur son téléphone, calées ou non.
      paroles:
        (singerOf(s) === playerId || s.choeur.includes(playerId)) && ['load', 'repete', 'sing'].includes(s.phase)
          ? s.paroles
          : [],
      decalage: s.decalage,
      parolesCherchees: s.parolesCherchees,
      parolesTv: s.parolesTv,
      effet: s.effets[playerId] ?? 'normal',
      autresParoles: s.versions.length > 1,
    };
  },

  getHostState(s) {
    return hostView(s);
  },

  isFinished(s) {
    return s.phase === 'final';
  },
};
