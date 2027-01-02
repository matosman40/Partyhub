import {
  ajouterPersonnage,
  appliquerAction,
  clampLobbyPosition,
  creerGrille,
  PLATEAU_TEST_ID,
  retirerPersonnage,
  type ActionGrille,
  type EtatGrille,
  type LobbyPosition,
} from '@partyhub/shared';
import { randomBytes, randomInt, randomUUID } from 'node:crypto';
import {
  settingsIssueMessage,
  type DeviceKind,
  type ThemeId,
  type ObserverRoomView,
  type ObserverSummary,
} from '@partyhub/shared';
import type {
  AvatarInfo,
  EveningHandicaps,
  EveningPick,
  AiClient,
  GameContext,
  GameInfo,
  GameJob,
  GameModule,
  GameNotice,
  GameResult,
  HostRoomView,
  JobOutcome,
  LobbyView,
  GameImages,
  PlayerRef,
  ProfileDataStore,
  PlayerRoomView,
  PublicPlayer,
  RoomStatus,
  ScoreEntry,
  ChampionshipSettings,
  LastResultView,
} from '@partyhub/shared';
import type { Logger } from '../logger.js';
import { gameInfo } from '../catalog.js';
import { guestAvatar } from '../avatars.js';
import { eveningNext } from './evening.js';
import { tirerHandicap, type Handicap } from './handicaps.js';
import type { RoomMediaStore } from './media.js';
import { assignTeams, createSeries, recordGame, seriesFinished, seriesView, type SeriesRecord } from './series.js';

/** Résultat d’une commande sans données particulières. */
export type Outcome = { ok: true } | { ok: false; error: string };
/** Résultat d’une commande qui renvoie des données. */
export type Result<T extends object> = ({ ok: true } & T) | { ok: false; error: string };

export interface RoomPlayer {
  id: string;
  name: string;
  token: string;
  ready: boolean;
  /** Sockets actuellement rattachées (un joueur peut avoir plusieurs onglets ou appareils). */
  sockets: Set<string>;
  /** Identifiants de commandes déjà traitées, pour ignorer les doublons. */
  seenCommands: Set<string>;
  graceTimer?: NodeJS.Timeout;
  /** Robot du mode test : aucune socket, il joue seul via le moteur. */
  bot: boolean;
  /** Profil enregistré relié à ce joueur, sinon null (invité). */
  profileId: string | null;
  avatar: AvatarInfo;
  /** Selfie pris pour la salle, gardé en mémoire seulement. `cachee` : image d’avant, rendue quand il est retiré. */
  /** Son personnel du profil, ou vide. */
  buzzer?: string;
  selfie?: { bytes: Buffer; version: number; cachee: string | null };
}

export interface RoomEnv {
  /** Album de la soirée. Absent : rien n’est gardé. */
  album?: {
    readonly on: boolean;
    capter(e: { partieId: string; profileId: string | null; payload: unknown }): number;
  };
  now: () => number;
  random: () => number;
  logger: Logger;
  maxPlayers: () => number;
  graceMs: () => number;
  /** Notice affichée pour un jeu (défaut du code ou surcharge de l’administration). */
  notice: (gameId: string) => GameNotice;
  /** Client d’IA générative, absent si aucune clé n’est configurée. Seul le lanceur de travaux s’en sert. */
  ai?: AiClient;
  /** Données par profil, par jeu (personnages gardés d’une partie à l’autre). */
  gameData?: (gameId: string) => ProfileDataStore;
  /** Images générées (portraits, fonds), absent si aucun fournisseur d’images n’est configuré. */
  images?: GameImages;
  /** Raison pour laquelle aucune partie ne peut démarrer (mise à jour demandée), ou null. */
  startBlocked?: () => string | null;
  /** Jeu disponible, avec les réglages de l’administration. Sert à changer de jeu dans la même salle. */
  findGame?: (gameId: string) => GameModule | undefined;
  /** Photos et sons envoyés pendant les parties, gardés en mémoire. */
  media?: RoomMediaStore;
}

export interface RoomHooks {
  onChange: (room: Room) => void;
  onGameStarted: (room: Room) => void;
  onGameEnded: (room: Room) => void;
}

export interface JoinProfile {
  id: string;
  displayName: string;
  avatar: AvatarInfo;
  buzzer?: string;
}

export interface RoomOptions {
  practice: boolean;
  /** Décor du plateau, pour les salons qui en ont un. */
  theme?: ThemeId;
  /** Mode Soirée : les jeux s’enchaînent dans la même salle. */
  evening?: boolean;
  /** Grand bordel : les jeux à la suite. Le premier est celui de la salle. */
  programme?: readonly string[];
}

/** Temps laissé devant les résultats avant le jeu suivant d’un grand bordel. */
export const SUITE_AUTO_MS = 25_000;

const MAX_SEEN_COMMANDS = 200;
/** Nombre maximal d’observateurs par salle : ils regardent, sans peser sur la partie. */
export const MAX_OBSERVERS = 20;
const BOT_NAMES = ['Robo', 'Bip', 'Clic', 'Zed', 'Pixel', 'Ouistiti'];
const BOT_MIN_DELAY_MS = 700;
const BOT_JITTER_MS = 1300;

export function newToken(): string {
  return randomBytes(32).toString('base64url');
}

/**
 * Une salle : hôte, joueurs (humains ou robots), jeu sélectionné et état de la partie.
 * Le serveur est l’unique autorité : les vues envoyées aux clients sont
 * construites ici, à partir de l’état complet.
 */
/** Durée et nombre d’essais d’un code de transfert d’hôte. */
export const HANDOFF_MS = 3 * 60_000;
export const HANDOFF_TRIES = 5;
/** Réponse donnée à toute action pendant une pause de l’écran principal. */
const PAUSED_ERROR = 'La partie est en pause.';

export class Room {
  readonly id = randomUUID();
  readonly hostToken = newToken();
  readonly createdAt: number;
  readonly practice: boolean;
  lastActivity: number;
  status: RoomStatus = 'waiting';
  /** Identifiant de la partie en cours, ou de la dernière : il relie l’historique et l’album. */
  partieId = randomUUID();
  /** Joueurs entrés pendant une partie qui ne peut pas les accueillir : ils jouent dès la suivante. */
  private readonly arrivants = new Set<string>();
  readonly players = new Map<string, RoomPlayer>();
  /** Place de chaque personnage dans le salon (perdue avec la salle, jamais enregistrée). */
  private readonly positions = new Map<string, LobbyPosition>();
  /** Plateau en grille, seulement dans le salon de test : il vit avec la salle, sans rien enregistrer. */
  private grille: EtatGrille | null = null;
  readonly hostSockets = new Set<string>();
  /** Sous-ensemble des sockets hôte : les écrans principaux (ils jouent les voix des joueurs). */
  private readonly screens = new Set<string>();
  /** Observateurs : socket -> type d’appareil. Ils ne jouent pas et ne comptent pas dans la partie. */
  readonly observers = new Map<string, DeviceKind>();
  /** Type d’appareil déclaré par chaque socket (hôte, joueur ou observateur). */
  private readonly socketDevice = new Map<string, DeviceKind>();
  /**
   * Championnat du salon : manches, équipes et classement cumulé. Il reprend d’une partie à l’autre
   * (rejouer) jusqu’à sa dernière manche, puis repart à zéro.
   */
  private series: SeriesRecord = createSeries(1, 0);
  /** Classement de la dernière partie terminée : le podium s’affiche pour n’importe quel jeu. */
  private lastResult: LastResultView | null = null;

  private settings: Record<string, unknown>;
  private state: unknown;
  private readonly timers = new Map<string, NodeJS.Timeout>();
  private readonly botTimers = new Map<string, { key: string; timer: NodeJS.Timeout }>();
  /**
   * Pause de l’écran principal. Toute échéance du jeu se compte sur l’horloge de la partie, qui est le temps
   * réel moins les pauses : pendant une pause, elle reste figée, et décomptes, minuteurs et robots attendent.
   */
  private paused = false;
  /** Nom du joueur qui a demandé la pause, ou null si elle vient de l’écran principal. */
  private pausedBy: string | null = null;
  private pausedAt = 0;
  private pausedTotal = 0;
  /** Échéance de chaque minuteur nommé, sur l’horloge de la partie. Gardée pendant une pause. */
  private readonly timerTargets = new Map<string, number>();
  /** Travail du jeu en cours (ex. génération) : son identifiant et le moyen de l’annuler. */
  private running: { id: string; controller: AbortController } | null = null;
  /** Dernier travail terminé : un identifiant déjà traité n’est jamais relancé. */
  private finishedJobId: string | null = null;
  private ctx: GameContext;
  /** Jeux terminés depuis le début du mode Soirée ; null hors de ce mode. */
  private evening: string[] | null = null;
  /** Grand bordel : jeux choisis d’avance, et position du dernier lancé. Null pour une soirée libre. */
  private programme: { jeux: readonly string[]; rang: number } | null = null;
  private suite: { timer: NodeJS.Timeout; a: number } | null = null;
  /** Fil rouge de la soirée : handicaps tirés par les perdants. */
  private handicaps: Handicap[] = [];
  private handicapsOn = true;
  private dernierHandicap: Handicap | null = null;

  constructor(
    readonly code: string,
    public module: GameModule,
    private readonly env: RoomEnv,
    private readonly hooks: RoomHooks,
    options: RoomOptions = { practice: false },
  ) {
    this.practice = options.practice;
    this.createdAt = env.now();
    this.lastActivity = this.createdAt;
    this.settings = { ...(module.defaultSettings as Record<string, unknown>) };
    this.grille = module.manifest.id === PLATEAU_TEST_ID ? creerGrille({ theme: options.theme }) : null;

    if (options.evening || options.programme) this.evening = [];
    if (options.programme) this.programme = { jeux: options.programme, rang: 0 };
    this.ctx = this.contextFor(module);
    this.state = module.initialize(this.settings, [], this.ctx);
  }

  /** Accès donnés à un jeu : ses données de profil sont les siennes, le reste est celui de la salle. */
  private contextFor(module: GameModule): GameContext {
    const { env } = this;
    return {
      now: () => this.clock(),
      random: () => this.env.random(),
      schedule: (key, ms) => this.schedule(key, ms),
      cancel: (key) => this.cancelTimer(key),
      // Un arrivant qui attend la prochaine partie ne doit bloquer aucune manche.
      connectedPlayerIds: () =>
        [...this.players.values()]
          .filter((p) => (p.bot || p.sockets.size > 0) && !this.arrivants.has(p.id))
          .map((p) => p.id),
      ...(env.ai ? { ai: env.ai } : {}),
      ...(env.gameData ? { profileData: env.gameData(module.manifest.id) } : {}),
      ...(env.images?.available() ? { images: env.images } : {}),
      ...(env.media ? { media: env.media.forRoom(this.id) } : {}),
    };
  }

  // ---------------------------------------------------------------------------
  // Informations
  // ---------------------------------------------------------------------------

  get inLobby(): boolean {
    return this.status === 'waiting' || this.status === 'full';
  }

  get hasSockets(): boolean {
    return (
      this.hostSockets.size > 0 || this.observers.size > 0 || [...this.players.values()].some((p) => p.sockets.size > 0)
    );
  }

  /** Observateurs présents, par type d’appareil. */
  observerSummary(): ObserverSummary {
    return { count: this.observers.size, devices: [...this.observers.values()] };
  }

  /** Types d’appareils connectés, pour une place donnée. */
  private devicesOf(p: RoomPlayer): DeviceKind[] {
    return [...p.sockets].map((sid) => this.socketDevice.get(sid) ?? 'unknown');
  }

  get effectiveMaxPlayers(): number {
    return Math.min(this.env.maxPlayers(), this.module.manifest.maxPlayers);
  }

  touch(): void {
    this.lastActivity = this.env.now();
  }

  /**
   * Met à jour l’avatar des joueurs liés à ce profil (photo ajoutée, retirée ou non partagée).
   * La salle est prévenue seulement si quelque chose a changé.
   */
  refreshProfile(profileId: string, avatar: AvatarInfo, buzzer: string): void {
    let changed = false;
    for (const p of this.players.values()) {
      if (p.profileId !== profileId) continue;
      // Le selfie de la salle reste devant : l’image du profil reviendra quand il sera retiré.
      const next = p.selfie ? { ...avatar, imageUrl: p.avatar.imageUrl } : avatar;
      if (p.selfie) p.selfie.cachee = avatar.imageUrl;
      if (JSON.stringify(p.avatar) === JSON.stringify(next) && p.buzzer === buzzer) continue;
      p.avatar = next;
      p.buzzer = buzzer;
      changed = true;
    }
    if (changed) this.hooks.onChange(this);
  }

  /** Pose, remplace ou retire (null) le selfie d’un joueur. */
  setSelfie(playerId: string, bytes: Buffer | null): Outcome {
    const p = this.players.get(playerId);
    if (!p) return { ok: false, error: 'Joueur inconnu.' };
    const cachee = p.selfie ? p.selfie.cachee : p.avatar.imageUrl;
    if (bytes) {
      const version = (p.selfie?.version ?? 0) + 1;
      p.selfie = { bytes, version, cachee };
      p.avatar = { ...p.avatar, imageUrl: `/api/rooms/${this.code}/selfies/${p.id}?v=${version}` };
    } else {
      p.selfie = undefined;
      p.avatar = { ...p.avatar, imageUrl: cachee };
    }
    this.touch();
    this.hooks.onChange(this);
    return { ok: true };
  }

  selfieOf(playerId: string): Buffer | null {
    return this.players.get(playerId)?.selfie?.bytes ?? null;
  }

  summary() {
    const devices: Record<DeviceKind, number> = { phone: 0, tablet: 0, tv: 0, desktop: 0, unknown: 0 };
    for (const kind of this.socketDevice.values()) devices[kind]++;
    return {
      code: this.code,
      gameId: this.module.manifest.id,
      gameName: this.module.manifest.name,
      status: this.status,
      players: this.players.size,
      bots: [...this.players.values()].filter((p) => p.bot).length,
      connected: [...this.players.values()].filter((p) => p.bot || p.sockets.size > 0).length,
      hostConnected: this.hostSockets.size > 0,
      observers: this.observers.size,
      devices,
      practice: this.practice,
      createdAt: new Date(this.createdAt).toISOString(),
      lastActivity: new Date(this.lastActivity).toISOString(),
    };
  }

  /**
   * Vrai si les capteurs de ce joueur sont relayés : une partie en cours et un joueur présent.
   * Hors partie, rien n’est relayé (le salon n’a pas besoin de mouvements).
   */
  acceptsSensors(playerId: string): boolean {
    return this.status === 'in_game' && !this.paused && this.players.has(playerId);
  }

  /** Sockets des écrans principaux (et seulement eux) : les voix des joueurs y sont jouées. */
  screenSocketIds(): string[] {
    return [...this.screens];
  }

  playerSocketIds(playerId: string): string[] {
    return [...(this.players.get(playerId)?.sockets ?? [])];
  }

  /** Profil lié à un joueur, ou null pour un invité. */
  profileOf(playerId: string): string | null {
    return this.players.get(playerId)?.profileId ?? null;
  }

  /** Identifiants de toutes les sockets de la salle (hôte, joueurs et observateurs), pour le relais de messages. */
  socketIds(): string[] {
    const ids = [...this.hostSockets, ...this.observers.keys()];
    for (const p of this.players.values()) ids.push(...p.sockets);
    return ids;
  }

  /** Nom et apparence d’un expéditeur de message, ou null si la personne n’est plus là. */
  senderOf(playerId: string): { name: string; avatar: AvatarInfo } | null {
    const p = this.players.get(playerId);
    return p ? { name: p.name, avatar: p.avatar } : null;
  }

  /** Nom affiché d’un observateur dans la discussion (« Observateur 2 »), ou null s’il est parti. */
  observerName(socketId: string): string | null {
    if (!this.observers.has(socketId)) return null;
    const index = [...this.observers.keys()].indexOf(socketId);
    return `Observateur ${index + 1}`;
  }

  /** Scores finaux (classement en compétition), utilisés pour les statistiques des profils. */
  finalScores(): ScoreEntry[] {
    return this.module.calculateScores(this.state);
  }

  // ---------------------------------------------------------------------------
  // Vues destinées aux clients
  // ---------------------------------------------------------------------------

  /** Équipe d’un joueur, ou null sans équipes. */
  private teamOf(playerId: string): number | null {
    if (this.series.teamCount < 2) return null;
    return this.series.teams[playerId] ?? null;
  }

  private lobbyView(): LobbyView {
    const players: PublicPlayer[] = [...this.players.values()].map((p) => ({
      id: p.id,
      name: p.name,
      connected: p.bot || p.sockets.size > 0,
      ready: p.ready,
      bot: p.bot,
      profile: p.profileId !== null,
      avatar: p.avatar,
      devices: this.devicesOf(p),
      position: this.positions.get(p.id) ?? null,
      team: this.teamOf(p.id),
      ...(p.buzzer ? { buzzer: p.buzzer } : {}),
      ...(this.arrivants.has(p.id) ? { attend: true } : {}),
    }));
    const game: GameInfo = { ...gameInfo(this.module), notice: this.env.notice(this.module.manifest.id) };
    return {
      code: this.code,
      status: this.status,
      paused: this.paused,
      ...(this.paused && this.pausedBy ? { pausedBy: this.pausedBy } : {}),
      screenConnected: this.screens.size > 0,
      game,
      gameSettings: this.settings,
      ...(this.env.album?.on && !this.practice ? { album: true } : {}),
      practice: this.practice,
      maxPlayers: this.effectiveMaxPlayers,
      players,
      readyCount: players.filter((p) => p.ready).length,
      observers: this.observerSummary(),
      championship: { length: this.series.length, teams: this.series.teamCount },
      series: seriesView(this.series),
      lastResult: this.lastResult,
      grille: this.grille,
      evening: this.evening
        ? {
            played: this.evening.length,
            next: this.programme
              ? this.resteDuProgramme()
                  .slice(0, 1)
                  .map((id) => this.pick(id))
              : eveningNext(this.evening, this.players.size, (id) => this.env.findGame?.(id)),
            ...(this.programme
              ? {
                  programme: {
                    jeux: this.programme.jeux.map((id) => this.pick(id)),
                    rang: this.programme.rang,
                    // Au salon, les joueurs arrivent encore : on ne sait pas quels jeux seront sautés.
                    double: this.inLobby ? this.programme.rang === this.programme.jeux.length - 1 : this.compteDouble(),
                    suiteA: this.suite?.a ?? null,
                  },
                }
              : {}),
            handicaps: this.handicapsView(),
          }
        : null,
    };
  }

  private pick(id: string): EveningPick {
    const manifest = this.env.findGame?.(id)?.manifest;
    return { id, name: manifest?.name ?? id, icon: manifest?.icon ?? '🎲' };
  }

  /** Jeux encore à venir. Un jeu retiré, ou qui ne convient pas au nombre de joueurs, est sauté. */
  private resteDuProgramme(): string[] {
    const n = this.players.size;
    return (this.programme?.jeux.slice(this.programme.rang + 1) ?? []).filter((id) => {
      const manifest = this.env.findGame?.(id)?.manifest;
      return manifest !== undefined && n >= manifest.minPlayers && n <= manifest.maxPlayers;
    });
  }

  /** Le dernier jeu d’un grand bordel compte double. */
  private compteDouble(): boolean {
    return this.programme !== null && this.resteDuProgramme().length === 0;
  }

  private annulerSuite(): void {
    if (this.suite) clearTimeout(this.suite.timer);
    this.suite = null;
  }

  /** Le jeu suivant part tout seul, sauf si l’hôte s’en occupe avant, ou si tout le monde est parti. */
  private programmerSuite(): void {
    this.annulerSuite();
    const timer = setTimeout(() => {
      this.suite = null;
      const suivant = this.resteDuProgramme()[0];
      const quelquUn = this.screens.size > 0 || [...this.players.values()].some((p) => p.sockets.size > 0);
      const lance = this.status === 'ended' && suivant && quelquUn && this.changeGame(suivant, true).ok;
      if (!lance) this.hooks.onChange(this);
    }, SUITE_AUTO_MS);
    timer.unref();
    this.suite = { timer, a: this.clock() + SUITE_AUTO_MS };
  }

  private handicapsView(): EveningHandicaps {
    const nom = (id: string) => this.players.get(id)?.name;
    const liste = [...new Set(this.handicaps.map((h) => h.playerId))].flatMap((playerId) => {
      const name = nom(playerId);
      const textes = this.handicaps.filter((h) => h.playerId === playerId).map((h) => h.texte);
      return name ? [{ playerId, name, textes }] : [];
    });
    const d = this.status === 'ended' ? this.dernierHandicap : null;
    const name = d ? nom(d.playerId) : undefined;
    return { on: this.handicapsOn, liste, dernier: d && name ? { name, texte: d.texte } : null };
  }

  hostView(): HostRoomView {
    return {
      now: this.clock(),
      lobby: this.lobbyView(),
      game: this.inLobby
        ? null
        : {
            public: this.module.getPublicState(this.state),
            host: this.module.getHostState(this.state),
          },
    };
  }

  /** Vue d’un observateur : salon et état public uniquement (jamais l’état réservé à l’hôte). */
  observerView(): ObserverRoomView {
    return {
      now: this.clock(),
      lobby: this.lobbyView(),
      game: this.inLobby
        ? null
        : {
            public: this.module.getPublicState(this.state),
            ...(this.module.sonsPourTous ? { host: this.module.getHostState(this.state) } : {}),
          },
    };
  }

  playerView(playerId: string): PlayerRoomView | null {
    const p = this.players.get(playerId);
    if (!p) return null;
    return {
      now: this.clock(),
      lobby: this.lobbyView(),
      you: { id: p.id, name: p.name, ready: p.ready, avatar: p.avatar, profile: p.profileId !== null },
      game: this.inLobby
        ? null
        : {
            public: this.module.getPublicState(this.state),
            player: this.arrivants.has(p.id) ? null : this.module.getPlayerState(this.state, p.id),
          },
    };
  }

  // ---------------------------------------------------------------------------
  // Joueurs et sockets
  // ---------------------------------------------------------------------------

  /** Tous les joueurs de la salle, pour une nouvelle partie : ceux qui attendaient y entrent. */
  private playerRefs(): PlayerRef[] {
    this.arrivants.clear();
    return [...this.players.values()].map((p) => ({ id: p.id, name: p.name, profileId: p.profileId }));
  }

  private refreshStatus(): void {
    if (this.inLobby) {
      this.status = this.players.size >= this.effectiveMaxPlayers ? 'full' : 'waiting';
      this.refreshTeams();
    }
  }

  /**
   * Répartit les joueurs présents en équipes équilibrées. Un joueur garde son équipe d’une manche à l’autre,
   * et seuls les joueurs présents comptent dans la répartition.
   */
  private refreshTeams(): void {
    const { teamCount } = this.series;
    this.series.teams = assignTeams([...this.players.keys()], teamCount, this.series.teams);
  }

  private nameTaken(name: string, exceptId?: string): boolean {
    const wanted = name.toLocaleLowerCase('fr');
    return [...this.players.values()].some((p) => p.id !== exceptId && p.name.toLocaleLowerCase('fr') === wanted);
  }

  /**
   * Un joueur entre dans la salle, ou reprend sa place :
   * - avec son jeton de place (même appareil) ;
   * - avec son profil (autre appareil) : la place du profil est retrouvée s’il est déjà dans la salle.
   * La reconnexion est toujours acceptée, même en pleine partie.
   */
  join(
    name: string,
    token: string | undefined,
    socketId: string,
    profile?: JoinProfile,
    kind: DeviceKind = 'unknown',
  ): Result<{ playerId: string; token: string }> {
    this.socketDevice.set(socketId, kind);
    if (token) {
      const existing = [...this.players.values()].find((p) => p.token === token);
      if (existing) return this.attach(existing, socketId);
    }
    if (profile) {
      const existing = [...this.players.values()].find((p) => p.profileId === profile.id);
      if (existing) return this.attach(existing, socketId);
    }

    const finalName = profile ? profile.displayName : name;
    if (this.nameTaken(finalName)) {
      return { ok: false, error: 'Ce pseudo est déjà pris dans cette salle.' };
    }
    if (this.players.size >= this.effectiveMaxPlayers) {
      return { ok: false, error: 'Salle complète.' };
    }

    const player: RoomPlayer = {
      id: randomUUID(),
      name: finalName,
      token: newToken(),
      ready: false,
      sockets: new Set([socketId]),
      seenCommands: new Set(),
      bot: false,
      profileId: profile?.id ?? null,
      avatar: profile?.avatar ?? guestAvatar(finalName),
      buzzer: profile?.buzzer ?? '',
    };
    this.players.set(player.id, player);
    if (this.grille) this.grille = ajouterPersonnage(this.grille, player.id);
    const ref = { id: player.id, name: player.name, profileId: player.profileId };
    if (this.inLobby || (this.status === 'in_game' && this.module.accueille?.(this.state) === true)) {
      this.state = this.module.onPlayerJoin(this.state, ref, this.ctx);
    } else this.arrivants.add(player.id);
    this.refreshStatus();
    this.touch();
    this.hooks.onChange(this);
    return { ok: true, playerId: player.id, token: player.token };
  }

  private attach(p: RoomPlayer, socketId: string): Result<{ playerId: string; token: string }> {
    this.clearGrace(p);
    p.sockets.add(socketId);
    this.touch();
    this.hooks.onChange(this);
    return { ok: true, playerId: p.id, token: p.token };
  }

  /** Retire un socket (hôte, joueur ou observateur). Une absence n’efface jamais un joueur tout de suite. */
  removeSocket(socketId: string): void {
    let changed = this.hostSockets.delete(socketId);
    this.screens.delete(socketId);
    changed = this.observers.delete(socketId) || changed;
    for (const p of this.players.values()) {
      if (p.sockets.delete(socketId)) {
        changed = true;
        if (p.sockets.size === 0) this.scheduleAbsence(p);
      }
    }
    this.socketDevice.delete(socketId);
    if (changed) {
      this.touch();
      this.hooks.onChange(this);
    }
  }

  /**
   * Transfert de l’accès hôte à un autre appareil (téléphone) : l’écran hôte affiche un code court,
   * valable quelques minutes, à usage unique. Le téléphone qui le saisit reçoit le jeton d’hôte.
   */
  private handoff: { code: string; expiresAt: number; attempts: number } | null = null;

  createHandoff(now = Date.now()): { code: string; expiresAt: number } {
    const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
    const expiresAt = now + HANDOFF_MS;
    this.handoff = { code, expiresAt, attempts: 0 };
    return { code, expiresAt };
  }

  claimHandoff(code: string, now = Date.now()): { ok: true; hostToken: string } | { ok: false; error: string } {
    const h = this.handoff;
    if (!h || now > h.expiresAt) {
      this.handoff = null;
      return { ok: false, error: 'Ce code a expiré. Demandez un nouveau code sur l’écran.' };
    }
    if (h.attempts >= HANDOFF_TRIES) {
      this.handoff = null;
      return { ok: false, error: 'Trop d’essais. Demandez un nouveau code sur l’écran.' };
    }
    h.attempts += 1;
    if (code !== h.code) return { ok: false, error: 'Code incorrect. Vérifiez le code affiché sur l’écran.' };
    this.handoff = null;
    return { ok: true, hostToken: this.hostToken };
  }

  attachHost(socketId: string, kind: DeviceKind = 'unknown', screen = false): void {
    this.hostSockets.add(socketId);
    if (screen) this.screens.add(socketId);
    else this.screens.delete(socketId);
    this.socketDevice.set(socketId, kind);
    this.touch();
    this.hooks.onChange(this);
  }

  /**
   * Un observateur rejoint la salle : il voit le plateau et la discussion, sans jouer.
   * Le nombre d’observateurs est limité pour éviter qu’une salle publique ne serve de diffusion.
   */
  joinObserver(socketId: string, kind: DeviceKind = 'unknown'): Outcome {
    if (this.observers.has(socketId)) return { ok: true };
    if (this.observers.size >= MAX_OBSERVERS) {
      return { ok: false, error: 'Trop d’observateurs dans cette salle pour le moment.' };
    }
    this.observers.set(socketId, kind);
    this.socketDevice.set(socketId, kind);
    this.touch();
    this.hooks.onChange(this);
    return { ok: true };
  }

  leaveObserver(socketId: string): void {
    if (!this.observers.delete(socketId)) return;
    this.socketDevice.delete(socketId);
    this.touch();
    this.hooks.onChange(this);
  }

  /** En salle d’attente, un joueur absent trop longtemps est retiré. */
  private scheduleAbsence(p: RoomPlayer): void {
    if (!this.inLobby) return;
    this.clearGrace(p);
    p.graceTimer = setTimeout(() => this.expireAbsent(p.id), this.env.graceMs());
    p.graceTimer.unref();
  }

  private expireAbsent(playerId: string): void {
    const p = this.players.get(playerId);
    if (!p || p.sockets.size > 0 || !this.inLobby) return;
    this.dropPlayer(p);
    this.env.logger.info({ event: 'room.player-removed', room: this.code }, 'Joueur absent retiré de la salle');
    this.touch();
    this.hooks.onChange(this);
  }

  private clearGrace(p: RoomPlayer): void {
    if (p.graceTimer) {
      clearTimeout(p.graceTimer);
      p.graceTimer = undefined;
    }
  }

  private dropPlayer(p: RoomPlayer): void {
    this.clearGrace(p);
    this.players.delete(p.id);
    this.positions.delete(p.id);
    if (this.grille) this.grille = retirerPersonnage(this.grille, p.id);
    // Le jeu n’a jamais connu un arrivant en attente.
    if (!this.arrivants.delete(p.id))
      this.state = this.module.onPlayerLeave(this.state, { id: p.id, name: p.name }, this.ctx);
    this.refreshStatus();
  }

  setReady(playerId: string, ready: boolean): Outcome {
    const p = this.players.get(playerId);
    if (!p) return { ok: false, error: 'Joueur inconnu.' };
    if (!this.inLobby) return { ok: false, error: 'Le statut « prêt » ne sert qu’avant la partie.' };
    p.ready = ready;
    this.touch();
    this.hooks.onChange(this);
    return { ok: true };
  }

  /**
   * Place d’un personnage dans le salon (avant la partie uniquement). Pas de nouvelle vue complète :
   * la place est diffusée seule par le hub, pour ne pas renvoyer la salle à chaque pas.
   */
  setLobbyPosition(playerId: string, position: LobbyPosition): Result<{ position: LobbyPosition }> {
    if (!this.players.has(playerId)) return { ok: false, error: 'Joueur inconnu.' };
    if (!this.inLobby) return { ok: false, error: 'Les personnages ne se déplacent que dans le salon.' };
    const clamped = clampLobbyPosition(position);
    this.positions.set(playerId, clamped);
    return { ok: true, position: clamped };
  }

  /**
   * Un geste sur le plateau de test. Le serveur applique la règle et garde le nouvel état ; la vue
   * de la salle, diffusée à tous, le porte ensuite.
   */
  grilleAction(playerId: string, action: ActionGrille): Result<{ grille: EtatGrille }> {
    if (!this.grille) return { ok: false, error: 'Ce jeu n’a pas de plateau.' };
    if (!this.players.has(playerId)) return { ok: false, error: 'Joueur inconnu.' };
    if (!this.inLobby) return { ok: false, error: 'Le plateau ne sert qu’avant la partie.' };
    const r = appliquerAction(this.grille, playerId, action);
    if (!r.ok) return { ok: false, error: r.erreur };
    // Geste sans effet (marche contre un mur, même direction) : l’état est la même référence, rien à diffuser.
    if (r.etat === this.grille) return { ok: true, grille: r.etat };
    this.grille = r.etat;
    this.touch();
    this.hooks.onChange(this);
    return { ok: true, grille: r.etat };
  }

  /** Une émotion n’est possible que dans le salon ; le serveur la diffuse, rien n’est gardé. */
  lobbyMoodAllowed(playerId: string): Outcome {
    if (!this.players.has(playerId)) return { ok: false, error: 'Joueur inconnu.' };
    if (!this.inLobby) return { ok: false, error: 'Les émotions ne servent qu’avant la partie.' };
    return { ok: true };
  }

  /** Un joueur quitte volontairement la salle (avant la partie uniquement). */
  leave(playerId: string): Outcome {
    const p = this.players.get(playerId);
    if (!p) return { ok: false, error: 'Joueur inconnu.' };
    if (!this.inLobby && !this.arrivants.has(playerId))
      return { ok: false, error: 'Impossible de quitter pendant la partie.' };
    this.dropPlayer(p);
    this.touch();
    this.hooks.onChange(this);
    return { ok: true };
  }

  /** Jetons des joueurs présents (sans les robots). */
  jetons(): string[] {
    return [...this.players.values()].filter((p) => !p.bot).map((p) => p.token);
  }

  kick(playerId: string): Result<{ sockets: string[] }> {
    const p = this.players.get(playerId);
    if (!p) return { ok: false, error: 'Joueur inconnu.' };
    if (!this.inLobby && !this.arrivants.has(playerId))
      return { ok: false, error: 'Retrait impossible pendant la partie.' };
    const sockets = [...p.sockets];
    this.dropPlayer(p);
    this.touch();
    this.hooks.onChange(this);
    return { ok: true, sockets };
  }

  /** Ajoute un robot (mode test). Seulement avant la partie. */
  addBot(): Outcome {
    if (!this.inLobby) return { ok: false, error: 'Les robots s’ajoutent avant la partie.' };
    if (this.players.size >= this.effectiveMaxPlayers) return { ok: false, error: 'Salle complète.' };
    const name = BOT_NAMES.find((n) => !this.nameTaken(n)) ?? `Robo ${this.players.size + 1}`;
    const bot: RoomPlayer = {
      id: randomUUID(),
      name,
      token: newToken(),
      ready: true,
      sockets: new Set(),
      seenCommands: new Set(),
      bot: true,
      profileId: null,
      avatar: guestAvatar(name),
    };
    this.players.set(bot.id, bot);
    this.state = this.module.onPlayerJoin(this.state, { id: bot.id, name }, this.ctx);
    if (this.grille) this.grille = ajouterPersonnage(this.grille, bot.id);
    this.refreshStatus();
    this.touch();
    this.hooks.onChange(this);
    return { ok: true };
  }

  removeBot(playerId: string): Outcome {
    const p = this.players.get(playerId);
    if (!p || !p.bot) return { ok: false, error: 'Robot introuvable.' };
    if (!this.inLobby && !this.arrivants.has(playerId))
      return { ok: false, error: 'Retrait impossible pendant la partie.' };
    this.dropPlayer(p);
    this.touch();
    this.hooks.onChange(this);
    return { ok: true };
  }

  // ---------------------------------------------------------------------------
  // Commandes de l’hôte
  // ---------------------------------------------------------------------------

  configure(settings: Record<string, unknown>): Outcome {
    if (!this.inLobby) return { ok: false, error: 'Les réglages sont verrouillés pendant la partie.' };
    const parsed = this.module.settingsSchema.safeParse(settings);
    if (!parsed.success) {
      return { ok: false, error: settingsIssueMessage(parsed.error) };
    }
    this.settings = parsed.data as Record<string, unknown>;
    this.state = this.module.initialize(this.settings, this.playerRefs(), this.ctx);
    this.touch();
    this.hooks.onChange(this);
    return { ok: true };
  }

  /**
   * Règle le championnat du salon : nombre de manches et d’équipes. Un réglage identique ne remet rien à zéro ;
   * un réglage différent ouvre un nouveau championnat, donc sans classement.
   */
  setChampionship(settings: ChampionshipSettings): Outcome {
    if (!this.inLobby) return { ok: false, error: 'Le championnat se règle avant la partie.' };
    if (settings.length === this.series.length && settings.teams === this.series.teamCount) return { ok: true };
    this.series = createSeries(settings.length, settings.teams);
    this.refreshTeams();
    this.touch();
    this.hooks.onChange(this);
    return { ok: true };
  }

  start(): Outcome {
    if (!this.inLobby) return { ok: false, error: 'Une partie est déjà en cours.' };
    const blocked = this.env.startBlocked?.();
    if (blocked) return { ok: false, error: blocked };
    const min = this.module.manifest.minPlayers;
    if (this.players.size < min) {
      return { ok: false, error: `Il faut au moins ${min} joueur${min > 1 ? 's' : ''} pour lancer la partie.` };
    }
    const result = this.safely(() => this.module.start(this.state, this.ctx));
    if (!result.ok) return { ok: false, error: result.error };
    this.state = result.state;
    this.status = 'in_game';
    this.partieId = randomUUID();
    this.hooks.onGameStarted(this);
    this.afterMutation();
    return { ok: true };
  }

  next(): Outcome {
    if (this.status !== 'in_game') return { ok: false, error: 'Aucune partie en cours.' };
    this.mutate((s) => this.module.nextRound(s, this.ctx));
    return { ok: true };
  }

  end(): Outcome {
    if (this.status !== 'in_game') return { ok: false, error: 'Aucune partie en cours.' };
    this.mutate((s) => this.module.end(s, this.ctx));
    return { ok: true };
  }

  replay(): Outcome {
    if (this.status !== 'ended') return { ok: false, error: 'Aucune partie terminée à rejouer.' };
    this.annulerSuite();
    this.status = 'waiting';
    this.clearTimers();
    this.state = this.module.initialize(this.settings, this.playerRefs(), this.ctx);
    // Un championnat terminé s’achève ici : la manche suivante ouvre un nouveau championnat.
    if (seriesFinished(this.series)) {
      this.series = createSeries(this.series.length, this.series.teamCount);
    }
    this.refreshStatus();
    this.touch();
    this.hooks.onChange(this);
    return { ok: true };
  }

  /**
   * Change de jeu sans changer de salle : les joueurs gardent leur place, leur téléphone et leurs points de
   * championnat. `start` lance la partie aussitôt.
   */
  changeGame(gameId: string, start = false): Outcome {
    if (this.status === 'in_game') return { ok: false, error: 'Terminez d’abord la partie en cours.' };
    const module = this.env.findGame?.(gameId);
    if (!module) return { ok: false, error: 'Ce jeu n’est pas disponible.' };
    const { minPlayers, maxPlayers, name } = module.manifest;
    if (this.players.size > maxPlayers) return { ok: false, error: `${name} se joue à ${maxPlayers} au maximum.` };
    if (start && this.players.size < minPlayers)
      return { ok: false, error: `${name} se joue à ${minPlayers} au minimum.` };
    this.annulerSuite();
    const rang = this.programme?.jeux.indexOf(gameId, this.programme.rang) ?? -1;
    if (this.programme && rang >= 0) this.programme = { ...this.programme, rang };
    this.clearTimers();
    this.module = module;
    this.ctx = this.contextFor(module);
    this.settings = { ...(module.defaultSettings as Record<string, unknown>) };
    this.grille = null;
    this.status = 'waiting';
    this.state = module.initialize(this.settings, this.playerRefs(), this.ctx);
    if (seriesFinished(this.series)) this.series = createSeries(this.series.length, this.series.teamCount);
    this.refreshStatus();
    if (start) return this.start();
    this.touch();
    this.hooks.onChange(this);
    return { ok: true };
  }

  private oublierHandicaps(): void {
    this.handicaps = [];
    this.dernierHandicap = null;
  }

  /** Fin de la soirée : le classement est arrêté, et le premier l’emporte. */
  private fermerSoiree(): void {
    this.annulerSuite();
    this.evening = null;
    this.programme = null;
    this.oublierHandicaps();
    this.series.length = Math.max(1, this.series.games.length);
  }

  /** Ouvre le mode Soirée (classement remis à zéro), ou le termine : le premier du classement a gagné la soirée. */
  setEvening(on: boolean, handicaps?: boolean, attendre?: boolean): Outcome {
    if (this.status === 'in_game') return { ok: false, error: 'Terminez d’abord la partie en cours.' };
    if (attendre && this.suite) {
      this.annulerSuite();
      this.touch();
      this.hooks.onChange(this);
    }
    if (handicaps !== undefined && handicaps !== this.handicapsOn) {
      this.handicapsOn = handicaps;
      // Coupés, ils sont oubliés : on repart de zéro si l’on change d’avis.
      if (!handicaps) this.oublierHandicaps();
      this.touch();
      this.hooks.onChange(this);
    }
    if (on === (this.evening !== null)) return { ok: true };
    if (on) {
      this.evening = [];
      this.oublierHandicaps();
      this.series = createSeries(1, this.series.teamCount);
      this.refreshTeams();
    } else {
      this.fermerSoiree();
    }
    this.touch();
    this.hooks.onChange(this);
    return { ok: true };
  }

  /**
   * Action de l’écran principal (ex. « générer des personnages ») : elle n’est attribuée à aucun joueur.
   * Le schéma déclaré par le jeu valide le payload, comme pour les actions des joueurs.
   */
  hostAction(type: string, payload: unknown): Outcome {
    if (this.status !== 'in_game') return { ok: false, error: 'Aucune partie en cours.' };
    if (this.paused) return { ok: false, error: PAUSED_ERROR };
    const { hostActions, handleHostAction } = this.module;
    if (!hostActions || !handleHostAction || !Object.hasOwn(hostActions, type)) {
      return { ok: false, error: 'Action inconnue.' };
    }
    // Sans payload, l’action reçoit un objet vide : « régénérer » n’a rien à transmettre.
    const parsed = hostActions[type]!.safeParse(payload ?? {});
    if (!parsed.success) return { ok: false, error: 'Données invalides.' };

    const result = this.safely(() => handleHostAction.call(this.module, this.state, type, parsed.data, this.ctx));
    if (!result.ok) return { ok: false, error: result.error };
    this.state = result.state;
    this.afterMutation();
    return { ok: true };
  }

  // ---------------------------------------------------------------------------
  // Actions des joueurs
  // ---------------------------------------------------------------------------

  handleAction(playerId: string, commandId: string, type: string, payload: unknown): Result<{ duplicate: boolean }> {
    if (this.status !== 'in_game') return { ok: false, error: 'Aucune partie en cours.' };
    if (this.paused) return { ok: false, error: PAUSED_ERROR };
    const p = this.players.get(playerId);
    if (!p) return { ok: false, error: 'Joueur inconnu.' };

    if (p.seenCommands.has(commandId)) return { ok: true, duplicate: true };
    p.seenCommands.add(commandId);
    if (p.seenCommands.size > MAX_SEEN_COMMANDS) {
      const oldest = p.seenCommands.values().next().value;
      if (oldest !== undefined) p.seenCommands.delete(oldest);
    }

    const res = this.apply(p, type, payload);
    if (!res.ok) return res;
    if (!this.practice) this.env.album?.capter({ partieId: this.partieId, profileId: p.profileId, payload });
    return { ok: true, duplicate: false };
  }

  /** Applique une action validée par le schéma du jeu (commun aux joueurs et aux robots). */
  private apply(p: RoomPlayer, type: string, payload: unknown): Outcome {
    if (this.paused) return { ok: false, error: PAUSED_ERROR };
    if (this.arrivants.has(p.id)) return { ok: false, error: 'Vous jouerez dès la prochaine partie.' };
    if (!Object.hasOwn(this.module.actions, type)) {
      return { ok: false, error: 'Action inconnue.' };
    }
    const parsed = this.module.actions[type]!.safeParse(payload);
    if (!parsed.success) return { ok: false, error: 'Données invalides.' };

    const result = this.safely(() =>
      this.module.handleAction(this.state, { id: p.id, name: p.name }, type, parsed.data, this.ctx),
    );
    if (!result.ok) return { ok: false, error: result.error };

    this.state = result.state;
    this.afterMutation();
    return { ok: true };
  }

  // ---------------------------------------------------------------------------
  // Robots (mode test)
  // ---------------------------------------------------------------------------

  /** Planifie les actions des robots dont le jeu propose une décision. */
  private scheduleBots(): void {
    if (this.paused || this.status !== 'in_game' || !this.module.suggest) {
      this.clearBotTimers();
      return;
    }
    for (const p of this.players.values()) {
      if (!p.bot) continue;
      const suggestion = this.module.suggest(this.state, p.id, this.env.random, this.clock());
      const pending = this.botTimers.get(p.id);
      if (!suggestion) {
        if (pending) clearTimeout(pending.timer);
        this.botTimers.delete(p.id);
        continue;
      }
      if (pending && pending.key === suggestion.key) continue;
      if (pending) clearTimeout(pending.timer);
      const delay = suggestion.delayMs ?? BOT_MIN_DELAY_MS + Math.floor(this.env.random() * BOT_JITTER_MS);
      const timer = setTimeout(() => this.botAct(p.id), delay);
      timer.unref();
      this.botTimers.set(p.id, { key: suggestion.key, timer });
    }
  }

  /** Un robot joue : la décision est recalculée au moment d’agir, pas au moment de la planifier. */
  private botAct(botId: string): void {
    this.botTimers.delete(botId);
    if (this.status !== 'in_game') return;
    const bot = this.players.get(botId);
    if (!bot || !this.module.suggest) return;
    const suggestion = this.module.suggest(this.state, botId, this.env.random, this.clock());
    if (!suggestion) return;
    const res = this.apply(bot, suggestion.type, suggestion.payload);
    if (!res.ok)
      this.env.logger.debug(
        { event: 'room.bot-refused', room: this.code, error: res.error },
        'Action de robot refusée',
      );
  }

  private clearBotTimers(): void {
    for (const { timer } of this.botTimers.values()) clearTimeout(timer);
    this.botTimers.clear();
  }

  // ---------------------------------------------------------------------------
  // Cycle de vie interne
  // ---------------------------------------------------------------------------

  /** Exécute une fonction du jeu sans laisser une exception faire tomber le serveur. */
  private safely<T>(fn: () => GameResult<T>): GameResult<T> {
    try {
      return fn();
    } catch (err) {
      this.env.logger.error({ event: 'game.error', err, room: this.code }, 'Erreur du moteur de jeu');
      return { ok: false, error: 'Erreur interne, réessayez.' };
    }
  }

  private mutate(fn: (state: unknown) => unknown): void {
    try {
      this.state = fn(this.state);
    } catch (err) {
      this.env.logger.error({ event: 'game.error', err, room: this.code }, 'Erreur du moteur de jeu');
    }
    this.afterMutation();
  }

  private afterMutation(): void {
    if (this.status === 'in_game' && this.module.isFinished(this.state)) {
      this.status = 'ended';
      this.unpause();
      this.clearTimers();
      this.recordFinishedGame();
      this.hooks.onGameEnded(this);
    }
    this.touch();
    this.hooks.onChange(this);
    this.scheduleBots();
    this.syncJob();
  }

  /**
   * Partie terminée : son classement devient le podium affiché, et il entre dans le championnat du salon
   * tant que celui-ci n’est pas terminé.
   */
  private recordFinishedGame(): void {
    const ranking = this.finalScores();
    const game = this.module.manifest.name;
    this.lastResult = {
      game,
      ranking: ranking.map((e) => ({ playerId: e.playerId, name: e.name, points: e.points, rank: e.rank })),
    };
    if (this.evening) {
      this.evening.push(this.module.manifest.id);
      // Les robots n’ont pas d’accent à imiter.
      const humains = ranking.filter((e) => !this.players.get(e.playerId)?.bot);
      this.dernierHandicap = this.handicapsOn ? tirerHandicap(humains, this.handicaps) : null;
      if (this.dernierHandicap) this.handicaps.push(this.dernierHandicap);
      // Une soirée n’a pas de dernière manche : il en reste toujours une, jusqu’à « Terminer la soirée ».
      this.series.length = this.series.games.length + 2;
    }
    if (!seriesFinished(this.series)) recordGame(this.series, game, ranking, this.compteDouble() ? 2 : 1);
    if (this.compteDouble()) this.fermerSoiree();
    else if (this.programme) this.programmerSuite();
  }

  /**
   * Met la partie en pause, ou la reprend. Pendant la pause, l’horloge de la partie ne bouge plus : les
   * décomptes s’arrêtent, les minuteurs et les robots attendent, et les actions sont refusées. À la reprise,
   * chaque minuteur repart avec le temps qui lui restait.
   */
  setPaused(paused: boolean, playerId?: string): Outcome {
    if (this.status !== 'in_game') return { ok: false, error: 'Aucune partie en cours.' };
    if (paused === this.paused) return { ok: true };
    if (paused) {
      this.paused = true;
      this.pausedBy = (playerId && this.players.get(playerId)?.name) || null;
      this.pausedAt = this.env.now();
      for (const handle of this.timers.values()) clearTimeout(handle);
      this.timers.clear();
      this.clearBotTimers();
    } else {
      this.unpause();
      for (const key of this.timerTargets.keys()) this.armTimer(key);
      this.scheduleBots();
    }
    this.touch();
    this.hooks.onChange(this);
    return { ok: true };
  }

  /** Horloge de la partie : le temps réel moins les pauses. Figée pendant une pause. */
  private clock(): number {
    return (this.paused ? this.pausedAt : this.env.now()) - this.pausedTotal;
  }

  /** Fin de pause : le temps passé en pause est retiré de l’horloge de la partie. */
  private unpause(): void {
    if (!this.paused) return;
    this.pausedTotal += this.env.now() - this.pausedAt;
    this.paused = false;
  }

  private schedule(key: string, ms: number): void {
    this.cancelTimer(key);
    this.timerTargets.set(key, this.clock() + ms);
    if (!this.paused) this.armTimer(key);
  }

  /** Arme le minuteur nommé à son échéance sur l’horloge de la partie. */
  private armTimer(key: string): void {
    const target = this.timerTargets.get(key);
    if (target === undefined) return;
    const handle = setTimeout(
      () => {
        this.timers.delete(key);
        this.timerTargets.delete(key);
        if (this.status !== 'in_game') return;
        this.mutate((s) => this.module.onTimer(s, key, this.ctx));
      },
      Math.max(0, target - this.clock()),
    );
    handle.unref();
    this.timers.set(key, handle);
  }

  private cancelTimer(key: string): void {
    const handle = this.timers.get(key);
    if (handle) clearTimeout(handle);
    this.timers.delete(key);
    this.timerTargets.delete(key);
  }

  private clearTimers(): void {
    for (const handle of this.timers.values()) clearTimeout(handle);
    this.timers.clear();
    this.timerTargets.clear();
    this.clearBotTimers();
    this.abortJob();
  }

  // ---------------------------------------------------------------------------
  // Travaux asynchrones du jeu (ex. génération par IA)
  // ---------------------------------------------------------------------------

  /**
   * Lance le travail que le jeu demande, s’il y en a un, et abandonne celui qui ne l’est plus.
   * Un seul travail à la fois par salle. Son résultat revient par `completeJob`, comme une mutation normale :
   * un résultat tardif (salle terminée, travail remplacé) est ignoré.
   */
  private syncJob(): void {
    const m = this.module;
    if (!m.pendingJob || !m.runJob || !m.completeJob) return;
    const job = this.status === 'in_game' ? m.pendingJob(this.state) : null;
    if (this.running && this.running.id !== job?.id) this.abortJob();
    if (!job || this.running || job.id === this.finishedJobId) return;

    const controller = new AbortController();
    this.running = { id: job.id, controller };
    const run = m.runJob;
    new Promise<unknown>((resolve) => resolve(run.call(m, job, this.ctx, controller.signal))).then(
      (value) => this.finishJob(job, { ok: true, value }),
      (err: unknown) => this.finishJob(job, { ok: false, error: err instanceof Error ? err.message : String(err) }),
    );
  }

  private finishJob(job: GameJob, outcome: JobOutcome): void {
    if (this.running?.id !== job.id) return;
    this.running = null;
    this.finishedJobId = job.id;
    if (!outcome.ok) {
      this.env.logger.warn(
        { event: 'room.job-failed', room: this.code, kind: job.kind, error: outcome.error },
        'Travail du jeu en échec',
      );
    }
    const complete = this.module.completeJob;
    if (this.status !== 'in_game' || !complete) return;
    this.mutate((s) => complete.call(this.module, s, job.id, outcome, this.ctx));
  }

  private abortJob(): void {
    if (!this.running) return;
    this.running.controller.abort();
    this.running = null;
  }

  /** Libère minuteurs et temporisations (fermeture de la salle). */
  destroy(): void {
    this.clearTimers();
    this.annulerSuite();
    for (const p of this.players.values()) this.clearGrace(p);
    this.env.media?.clear(this.id);
  }
}
