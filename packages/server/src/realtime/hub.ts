import { randomUUID } from 'node:crypto';
import type { Server, Socket } from 'socket.io';
import {
  actionGrilleSchema,
  actionSchema,
  chatSchema,
  championshipSchema,
  changeGameSchema,
  configureSchema,
  eveningSchema,
  defaultCharacterFor,
  deviceKindFromUserAgent,
  handoffClaimSchema,
  hostConnectSchema,
  hostTunnelSchema,
  joinSchema,
  hostGameActionSchema,
  kickSchema,
  pauseSchema,
  normalizeRoomCode,
  observerJoinSchema,
  lobbyMoodSchema,
  lobbyPositionSchema,
  readySchema,
  SENSOR_MAX_PER_SECOND,
  sensorSchema,
  reactionSchema,
  gifSchema,
  gifSearchSchema,
  selfieSchema,
  hostMicroSchema,
  playerMicroSchema,
  voicePlaySchema,
  PROFILE_SESSION_EXPIRED,
  type DeviceInfo,
  type DeviceKind,
  type Ack,
  type AvatarInfo,
  type ChatMessage,
  type ClientToServerEvents,
  type ServerToClientEvents,
  type TunnelView,
} from '@partyhub/shared';
import type { Logger } from '../logger.js';
import type { TunnelService } from '../tunnel/service.js';
import type { MediasServeur } from '../medias-web.js';
import type { ImageWeb } from '@partyhub/games';
import { sameSecret } from '../auth.js';
import { clientIp } from './client-ip.js';
import { JOIN_THROTTLE_DEFAULTS, JoinThrottle, type JoinThrottleOptions } from './join-throttle.js';
import { compileTrustProxy, type TrustProxy } from '../trust-proxy.js';
import type { ProfileService } from '../profiles/service.js';
import type { CloseReason, RoomManager } from '../rooms/manager.js';
import type { Room } from '../rooms/room.js';

export interface SocketData {
  role?: 'host' | 'player' | 'observer';
  roomId?: string;
  playerId?: string;
}

type IO = Server<ClientToServerEvents, ServerToClientEvents, Record<string, never>, SocketData>;
type TypedSocket = Socket<ClientToServerEvents, ServerToClientEvents, Record<string, never>, SocketData>;

/** Limite de débit par socket : pas plus de `max` commandes par fenêtre. */
class RateLimiter {
  private hits: number[] = [];

  /** Maximum fixe, ou fonction lue à chaque envoi (cadence du mode test). */
  constructor(
    private readonly max: number | (() => number),
    private readonly windowMs: number,
  ) {}

  take(): boolean {
    const now = Date.now();
    this.hits = this.hits.filter((t) => now - t < this.windowMs);
    const limit = typeof this.max === 'number' ? this.max : this.max();
    if (this.hits.length >= limit) return false;
    this.hits.push(now);
    return true;
  }
}

/**
 * Événements dont le gestionnaire ne prend qu’un accusé (`(ack) => …`), sans charge utile.
 * À tenir d’accord avec les `socket.on` de `onConnection` : le test `hub-ack` le vérifie.
 */
export const EVENEMENTS_ACCUSE_SEUL: ReadonlySet<string> = new Set([
  'host:handoff',
  'host:start',
  'host:next',
  'host:end',
  'host:replay',
  'host:addBot',
  'host:close',
  'observer:leave',
  'player:leave',
]);
/** Un paquet de voix : 43 ms à 48 kHz au plus. */
const MAX_SON = 4096;
/** Événements émis sans accusé par les clients : mesures de capteurs, mise en relation du micro. */
const EVENEMENTS_SANS_ACCUSE: ReadonlySet<string> = new Set([
  'player:sensor',
  'player:son',
  'player:micro',
  'host:micro',
]);

/** Un GIF reste cinq secondes à l’écran. */
const GIF_PAUSE_MS = 5000;
const COMMANDS_PER_WINDOW = 20;
const WINDOW_MS = 5000;
/**
 * Actions de jeu : budget à part, large. Une manette envoie plusieurs gestes par seconde ; avec le budget commun,
 * elle était coupée au bout de deux secondes. Chaque jeu garde ses propres délais entre deux gestes.
 */
const ACTIONS_PER_WINDOW = 150;
/** Discussion et réactions : plus strictes, pour éviter le spam dans la salle. */
const CHAT_PER_WINDOW = 6;
const CHAT_WINDOW_MS = 10_000;
const REACTIONS_PER_WINDOW = 12;

const HOST_AVATAR: AvatarInfo = { hue: 42, emoji: '🎤', imageUrl: null, character: defaultCharacterFor('Hôte') };
const OBSERVER_AVATAR: AvatarInfo = {
  hue: 210,
  emoji: '👀',
  imageUrl: null,
  character: defaultCharacterFor('Observateur'),
};

/**
 * Pont entre le registre des salles et Socket.IO.
 * - Chaque socket reçoit uniquement la vue qui lui est destinée.
 * - Les commandes de l’hôte ne sont acceptées que d’un socket hôte authentifié.
 * - Les commandes joueur ne sont acceptées que d’un socket rattaché à ce joueur.
 * - Discussion et réactions sont relayées à la salle, sans être conservées.
 */
export class RealtimeHub {
  private io: IO | null = null;
  private manager: RoomManager | null = null;
  private logger: Logger | null = null;
  private profiles: ProfileService | null = null;
  private readonly joinThrottle: JoinThrottle;
  /** Cadence du mode test (1 hors essai) : multiplie les émotions et les voix autorisées. */
  private cadence: () => number = () => 1;

  constructor(
    private readonly trust: TrustProxy = compileTrustProxy('loopback'),
    throttle: Partial<JoinThrottleOptions> = {},
  ) {
    this.joinThrottle = new JoinThrottle({ ...JOIN_THROTTLE_DEFAULTS, ...throttle });
  }

  private tunnel: TunnelService | null = null;
  private medias: Pick<MediasServeur, 'gifs'> | null = null;
  /** Dernier GIF de chaque salle : un à la fois, le temps de le voir. */
  private readonly dernierGif = new Map<string, number>();

  /** GIF trouvés par les recherches : un joueur ne peut envoyer que l’un d’eux. */
  private readonly gifsProposes = new Map<string, ImageWeb>();

  /** GIF pour les réactions. Absent sans clé : le bouton n’est pas proposé. */
  setMedias(medias: Pick<MediasServeur, 'gifs'>): void {
    this.medias = medias;
  }

  /** Invités à distance : absent dans les tests qui n’en ont pas besoin. */
  setTunnel(tunnel: TunnelService): void {
    this.tunnel = tunnel;
  }

  /** L’adresse publique s’ouvre ou se ferme : tous les écrans hôtes l’apprennent. */
  onTunnelChanged(view: TunnelView): void {
    if (!this.io || !this.manager) return;
    for (const room of this.manager.all())
      for (const sid of room.hostSockets) this.io.to(sid).emit('host:tunnel', view);
  }

  setCadence(cadence: () => number): void {
    this.cadence = cadence;
  }

  attach(io: IO, manager: RoomManager, logger: Logger, profiles: ProfileService): void {
    this.io = io;
    this.manager = manager;
    this.logger = logger;
    this.profiles = profiles;
    io.on('connection', (socket) => this.onConnection(socket));
  }

  private get mgr(): RoomManager {
    if (!this.manager) throw new Error('Le hub temps réel n’est pas initialisé');
    return this.manager;
  }

  // ---------------------------------------------------------------------------
  // Diffusion (appelée par le registre des salles)
  // ---------------------------------------------------------------------------

  onRoomChanged(room: Room): void {
    const io = this.io;
    if (!io) return;
    const hostView = room.hostView();
    for (const sid of room.hostSockets) io.to(sid).emit('room:host', hostView);
    for (const p of room.players.values()) {
      const view = room.playerView(p.id);
      if (!view) continue;
      for (const sid of p.sockets) io.to(sid).emit('room:player', view);
    }
    if (room.observers.size > 0) {
      const observerView = room.observerView();
      for (const sid of room.observers.keys()) io.to(sid).emit('room:observer', observerView);
    }
  }

  onRoomClosed(room: Room, reason: CloseReason): void {
    const io = this.io;
    if (!io) return;
    const clientReason = reason === 'closed' || reason === 'admin' ? 'closed' : 'inactive';
    for (const sid of room.hostSockets) io.to(sid).emit('room:closed', { reason: clientReason });
    for (const sid of room.observers.keys()) io.to(sid).emit('room:closed', { reason: clientReason });
    for (const p of room.players.values()) {
      for (const sid of p.sockets) io.to(sid).emit('room:closed', { reason: clientReason });
    }
  }

  /** Envoie un message à toutes les personnes présentes dans la salle. */
  private broadcastChat(room: Room, from: string, avatar: AvatarInfo, text: string): void {
    const message: ChatMessage = { id: randomUUID(), from, avatar, text, at: Date.now() };
    this.io?.to(room.socketIds()).emit('room:chat', message);
  }

  // ---------------------------------------------------------------------------
  // Connexions
  // ---------------------------------------------------------------------------

  private hostRoomOf(socket: TypedSocket): Room | undefined {
    if (socket.data.role !== 'host' || !socket.data.roomId) return undefined;
    return this.mgr.getById(socket.data.roomId);
  }

  private observerRoomOf(socket: TypedSocket): Room | undefined {
    if (socket.data.role !== 'observer' || !socket.data.roomId) return undefined;
    return this.mgr.getById(socket.data.roomId);
  }

  /**
   * Type d’appareil d’une connexion : celui qu’elle déclare (taille de fenêtre, pointeur),
   * sinon celui que suggère son identifiant navigateur. Le serveur ne voit pas l’écran.
   */
  private kindOf(socket: TypedSocket, declared?: DeviceInfo): DeviceKind {
    if (declared) return declared.kind;
    return deviceKindFromUserAgent(socket.handshake.headers['user-agent']);
  }

  private playerRoomOf(socket: TypedSocket): { room: Room; playerId: string } | undefined {
    if (socket.data.role !== 'player' || !socket.data.roomId || !socket.data.playerId) {
      return undefined;
    }
    const room = this.mgr.getById(socket.data.roomId);
    return room ? { room, playerId: socket.data.playerId } : undefined;
  }

  /** Détache le socket de la salle où il se trouve (changement de rôle ou déconnexion). */
  private leave(socket: TypedSocket): void {
    if (socket.data.roomId) {
      this.mgr.getById(socket.data.roomId)?.removeSocket(socket.id);
    }
    socket.data = {};
  }

  private onConnection(socket: TypedSocket): void {
    const limiter = new RateLimiter(COMMANDS_PER_WINDOW, WINDOW_MS);
    const actionLimiter = new RateLimiter(ACTIONS_PER_WINDOW, WINDOW_MS);
    const chatLimiter = new RateLimiter(CHAT_PER_WINDOW, CHAT_WINDOW_MS);
    const gifLimiter = new RateLimiter(8, 10_000);
    const reactionLimiter = new RateLimiter(REACTIONS_PER_WINDOW, CHAT_WINDOW_MS);
    // Déplacements : jusqu’à 30 par seconde (glisser suit le doigt) ; émotions : 6 toutes les 4 secondes.
    const lobbyMoveLimiter = new RateLimiter(30, 1000);
    // Capteurs : débit propre à la socket (pas de compte dans les commandes), relayé sans accusé.
    const sensorLimiter = new RateLimiter(SENSOR_MAX_PER_SECOND, 1000);
    const lobbyMoodLimiter = new RateLimiter(() => 6 * this.cadence(), 4000);
    // Un geste du plateau : une case par pas, à peu près quatre gestes par seconde au plus.
    const grilleLimiter = new RateLimiter(12, 3000);
    // Voix : une toutes les quelques secondes et par socket ; la salle a aussi sa file d’attente côté écran.
    // Le mode test multiplie ces deux cadences par son facteur.
    const microLimiter = new RateLimiter(200, 10_000);
    // 47 paquets par seconde pour une voix, avec de la marge pour ceux qui arrivent groupés.
    const sonLimiter = new RateLimiter(700, 10_000);
    const voiceLimiter = new RateLimiter(() => 3 * this.cadence(), 10_000);
    const ip = clientIp(this.trust, socket.handshake.address, socket.handshake.headers['x-forwarded-for']);

    // Un client peut émettre sans demander d’accusé, ou avec une charge à la place de l’accusé. `ack(...)` lèverait
    // alors hors du gestionnaire : l’exception, non rattrapée, arrêterait le processus. On garantit donc, pour
    // chaque événement, un dernier argument qui est une fonction.
    socket.use((packet, next) => {
      if (!EVENEMENTS_SANS_ACCUSE.has(String(packet[0]))) {
        const dernier: unknown = packet[packet.length - 1];
        const accuse = typeof dernier === 'function' ? dernier : () => undefined;
        // Avec un accusé, la charge est ce qui le précède ; sans, tout ce qui suit le nom de l’événement.
        const charge: unknown[] = packet.slice(1, typeof dernier === 'function' ? -1 : undefined);
        // Forme attendue par les gestionnaires : (accusé) ou (charge, accusé), jamais plus.
        if (EVENEMENTS_ACCUSE_SEUL.has(String(packet[0]))) packet.splice(1, packet.length - 1, accuse);
        else packet.splice(1, packet.length - 1, charge[0], accuse);
      }
      next();
    });

    const limited = (ack: Ack): boolean => {
      if (limiter.take()) return false;
      ack({ ok: false, error: 'Trop de commandes : patientez une seconde.' });
      return true;
    };
    const invalid = (ack: Ack, error = 'Données invalides.') => ack({ ok: false, error });

    /**
     * Retrouve la salle d’un code saisi par une personne. Code inconnu : réponse ralentie si cette
     * adresse en essaie beaucoup d’autres ; les salles valides ne sont jamais concernées.
     */
    const roomOrRefuse = (rawCode: string, ack: Ack): Room | undefined => {
      const found = this.mgr.getByCode(rawCode);
      if (found) return found;
      const unknown = 'Code de salle inconnu. Vérifiez le code affiché sur l’écran.';
      const reservation = this.joinThrottle.reserve(ip, normalizeRoomCode(rawCode));
      if ('refused' in reservation) {
        this.logger?.warn(
          { event: 'socket.join-throttled', ip },
          'Trop de codes de salle inconnus : tentative refusée',
        );
        invalid(ack, 'Trop de codes incorrects depuis cette connexion. Patientez quelques instants.');
        return undefined;
      }
      if (reservation.wait === 0) invalid(ack, unknown);
      else setTimeout(() => invalid(ack, unknown), reservation.wait);
      return undefined;
    };

    // --- Hôte -------------------------------------------------------------

    socket.on('host:connect', (p, ack) => {
      if (limited(ack)) return;
      const parsed = hostConnectSchema.safeParse(p);
      if (!parsed.success) return invalid(ack);
      const room = this.mgr.getByCode(parsed.data.code);
      if (!room || !sameSecret(parsed.data.hostToken, room.hostToken)) {
        return invalid(ack, 'Salle introuvable ou accès refusé.');
      }
      this.leave(socket);
      socket.data = { role: 'host', roomId: room.id };
      room.attachHost(socket.id, this.kindOf(socket), parsed.data.screen === true);
      ack({ ok: true });
    });

    socket.on('host:tunnel', async (p, ack) => {
      if (limited(ack)) return;
      const parsed = hostTunnelSchema.safeParse(p);
      if (!parsed.success) return invalid(ack);
      if (!this.hostRoomOf(socket)) return invalid(ack, 'Action réservée à l’hôte de la salle.');
      const tunnel = this.tunnel;
      if (!tunnel) return invalid(ack, 'Fonction indisponible sur ce serveur.');
      if (parsed.data.on === true) {
        const started = await tunnel.start();
        if (!started.ok) return ack(started);
      } else if (parsed.data.on === false) tunnel.stop();
      ack({ ok: true, tunnel: tunnel.view() });
    });

    socket.on('host:handoff', (ack) => {
      if (limited(ack)) return;
      const room = this.hostRoomOf(socket);
      if (!room) return invalid(ack, 'Action réservée à l’hôte de la salle.');
      const handoff = room.createHandoff();
      this.logger?.info({ event: 'room.handoff-created', roomCode: room.code }, 'Code de transfert d’hôte créé');
      ack({ ok: true, code: handoff.code, expiresAt: handoff.expiresAt });
    });

    socket.on('host:claim', (p, ack) => {
      if (limited(ack)) return;
      const parsed = handoffClaimSchema.safeParse(p);
      if (!parsed.success) return invalid(ack);
      const room = roomOrRefuse(parsed.data.code, ack);
      if (!room) return;
      const res = room.claimHandoff(parsed.data.handoffCode);
      if (!res.ok) {
        this.logger?.warn({ event: 'room.handoff-refused', roomCode: room.code }, 'Code de transfert d’hôte refusé');
        return ack(res);
      }
      this.logger?.info({ event: 'room.handoff-claimed', roomCode: room.code }, 'Accès hôte transféré à un appareil');
      ack({ ok: true, hostToken: res.hostToken });
    });

    const hostCommand = (ack: Ack, run: (room: Room) => { ok: true } | { ok: false; error: string }) => {
      const room = this.hostRoomOf(socket);
      if (!room) return invalid(ack, 'Action réservée à l’hôte de la salle.');
      ack(run(room));
    };

    socket.on('host:configure', (p, ack) => {
      if (limited(ack)) return;
      const parsed = configureSchema.safeParse(p);
      if (!parsed.success) return invalid(ack);
      hostCommand(ack, (room) => room.configure(parsed.data.gameSettings));
    });

    socket.on('host:championship', (p, ack) => {
      if (limited(ack)) return;
      const parsed = championshipSchema.safeParse(p);
      if (!parsed.success) return invalid(ack);
      hostCommand(ack, (room) => room.setChampionship(parsed.data));
    });

    socket.on('host:start', (ack) => {
      if (limited(ack)) return;
      hostCommand(ack, (room) => room.start());
    });

    socket.on('host:next', (ack) => {
      if (limited(ack)) return;
      hostCommand(ack, (room) => room.next());
    });

    socket.on('host:end', (ack) => {
      if (limited(ack)) return;
      hostCommand(ack, (room) => room.end());
    });

    socket.on('host:replay', (ack) => {
      if (limited(ack)) return;
      hostCommand(ack, (room) => room.replay());
    });

    socket.on('host:change-game', (p, ack) => {
      if (limited(ack)) return;
      const parsed = changeGameSchema.safeParse(p);
      if (!parsed.success) return invalid(ack);
      hostCommand(ack, (room) => room.changeGame(parsed.data.gameId, parsed.data.start === true));
    });

    socket.on('host:evening', (p, ack) => {
      if (limited(ack)) return;
      const parsed = eveningSchema.safeParse(p);
      if (!parsed.success) return invalid(ack);
      hostCommand(ack, (room) => room.setEvening(parsed.data.on, parsed.data.handicaps, parsed.data.attendre));
    });

    socket.on('host:pause', (p, ack) => {
      if (limited(ack)) return;
      const parsed = pauseSchema.safeParse(p);
      if (!parsed.success) return invalid(ack);
      hostCommand(ack, (room) => room.setPaused(parsed.data.paused));
    });

    socket.on('host:game-action', (p, ack) => {
      if (limited(ack)) return;
      const parsed = hostGameActionSchema.safeParse(p);
      if (!parsed.success) return invalid(ack);
      hostCommand(ack, (room) => room.hostAction(parsed.data.type, parsed.data.payload));
    });

    socket.on('host:kick', (p, ack) => {
      if (limited(ack)) return;
      const parsed = kickSchema.safeParse(p);
      if (!parsed.success) return invalid(ack);
      const room = this.hostRoomOf(socket);
      if (!room) return invalid(ack, 'Action réservée à l’hôte de la salle.');
      const res = room.kick(parsed.data.playerId);
      if (!res.ok) return ack(res);
      for (const sid of res.sockets) {
        this.io?.to(sid).emit('room:closed', { reason: 'kicked' });
      }
      ack({ ok: true });
    });

    socket.on('host:addBot', (ack) => {
      if (limited(ack)) return;
      hostCommand(ack, (room) => room.addBot());
    });

    socket.on('host:removeBot', (p, ack) => {
      if (limited(ack)) return;
      const parsed = kickSchema.safeParse(p);
      if (!parsed.success) return invalid(ack);
      hostCommand(ack, (room) => room.removeBot(parsed.data.playerId));
    });

    socket.on('host:close', (ack) => {
      if (limited(ack)) return;
      const room = this.hostRoomOf(socket);
      if (!room) return invalid(ack, 'Action réservée à l’hôte de la salle.');
      this.mgr.close(room, 'closed');
      ack({ ok: true });
    });

    socket.on('host:chat', (p, ack) => {
      if (limited(ack)) return;
      if (!chatLimiter.take()) return ack({ ok: false, error: 'Doucement : un message toutes les quelques secondes.' });
      const parsed = chatSchema.safeParse(p);
      if (!parsed.success) return invalid(ack, 'Message invalide (120 caractères maximum).');
      hostCommand(ack, (room) => {
        this.broadcastChat(room, 'Hôte', HOST_AVATAR, parsed.data.text);
        return { ok: true };
      });
    });

    socket.on('host:reaction', (p, ack) => {
      if (limited(ack)) return;
      if (!reactionLimiter.take()) return ack({ ok: false, error: 'Doucement avec les réactions.' });
      const parsed = reactionSchema.safeParse(p);
      if (!parsed.success) return invalid(ack);
      hostCommand(ack, (room) => {
        this.io
          ?.to(room.socketIds())
          .emit('room:reaction', { id: randomUUID(), from: 'Hôte', emoji: parsed.data.emoji });
        return { ok: true };
      });
    });

    // --- Joueurs ----------------------------------------------------------

    socket.on('player:join', (p, ack) => {
      if (limited(ack)) return;
      const parsed = joinSchema.safeParse(p);
      if (!parsed.success) return invalid(ack, parsed.error.issues[0]?.message);
      const room = roomOrRefuse(parsed.data.code, ack);
      if (!room) return;

      let profile;
      if (parsed.data.profileToken) {
        const profileId = this.profiles?.authenticate(parsed.data.profileToken);
        profile = profileId ? this.profiles?.playerProfile(profileId) : undefined;
        if (!profile) {
          return invalid(ack, PROFILE_SESSION_EXPIRED);
        }
      }

      this.leave(socket);
      const res = room.join(
        parsed.data.name,
        parsed.data.token,
        socket.id,
        profile,
        this.kindOf(socket, parsed.data.device),
      );
      if (!res.ok) return invalid(ack, res.error);
      socket.data = { role: 'player', roomId: room.id, playerId: res.playerId };
      ack({ ok: true, playerId: res.playerId, token: res.token });
    });

    // --- Observateurs -----------------------------------------------------

    socket.on('observer:join', (p, ack) => {
      if (limited(ack)) return;
      const parsed = observerJoinSchema.safeParse(p);
      if (!parsed.success) return invalid(ack);
      const room = roomOrRefuse(parsed.data.code, ack);
      if (!room) return;
      this.leave(socket);
      const res = room.joinObserver(socket.id, this.kindOf(socket, parsed.data.device));
      if (!res.ok) return ack(res);
      socket.data = { role: 'observer', roomId: room.id };
      ack({ ok: true });
    });

    socket.on('observer:chat', (p, ack) => {
      if (limited(ack)) return;
      const room = this.observerRoomOf(socket);
      if (!room) return invalid(ack, 'Vous ne regardez aucune salle.');
      if (!chatLimiter.take()) return ack({ ok: false, error: 'Doucement : un message toutes les quelques secondes.' });
      const parsed = chatSchema.safeParse(p);
      if (!parsed.success) return invalid(ack, 'Message invalide (120 caractères maximum).');
      const name = room.observerName(socket.id);
      if (!name) return invalid(ack, 'Vous ne regardez plus la salle.');
      this.broadcastChat(room, name, OBSERVER_AVATAR, parsed.data.text);
      ack({ ok: true });
    });

    socket.on('observer:reaction', (p, ack) => {
      if (limited(ack)) return;
      const room = this.observerRoomOf(socket);
      if (!room) return invalid(ack, 'Vous ne regardez aucune salle.');
      if (!reactionLimiter.take()) return ack({ ok: false, error: 'Doucement avec les réactions.' });
      const parsed = reactionSchema.safeParse(p);
      if (!parsed.success) return invalid(ack);
      this.io?.to(room.socketIds()).emit('room:reaction', {
        id: randomUUID(),
        from: room.observerName(socket.id) ?? 'Observateur',
        emoji: parsed.data.emoji,
      });
      ack({ ok: true });
    });

    socket.on('observer:leave', (ack) => {
      if (limited(ack)) return;
      const room = this.observerRoomOf(socket);
      if (room) this.leave(socket);
      ack({ ok: true });
    });

    socket.on('player:ready', (p, ack) => {
      if (limited(ack)) return;
      const current = this.playerRoomOf(socket);
      if (!current) return invalid(ack, 'Vous n’êtes pas dans une salle.');
      const parsed = readySchema.safeParse(p);
      if (!parsed.success) return invalid(ack);
      ack(current.room.setReady(current.playerId, parsed.data.ready));
    });

    socket.on('player:pause', (p, ack) => {
      if (limited(ack)) return;
      const current = this.playerRoomOf(socket);
      if (!current) return invalid(ack, 'Vous n’êtes pas dans une salle.');
      const parsed = pauseSchema.safeParse(p);
      if (!parsed.success) return invalid(ack);
      ack(current.room.setPaused(parsed.data.paused, current.playerId));
    });

    socket.on('player:action', (p, ack) => {
      if (!actionLimiter.take()) return ack({ ok: false, error: 'Trop de commandes : patientez une seconde.' });
      const current = this.playerRoomOf(socket);
      if (!current) return invalid(ack, 'Vous n’êtes pas dans une salle.');
      const parsed = actionSchema.safeParse(p);
      if (!parsed.success) return invalid(ack);
      ack(current.room.handleAction(current.playerId, parsed.data.commandId, parsed.data.type, parsed.data.payload));
    });

    socket.on('player:chat', (p, ack) => {
      if (limited(ack)) return;
      const current = this.playerRoomOf(socket);
      if (!current) return invalid(ack, 'Vous n’êtes pas dans une salle.');
      if (!chatLimiter.take()) return ack({ ok: false, error: 'Doucement : un message toutes les quelques secondes.' });
      const parsed = chatSchema.safeParse(p);
      if (!parsed.success) return invalid(ack, 'Message invalide (120 caractères maximum).');
      const sender = current.room.senderOf(current.playerId);
      if (!sender) return invalid(ack, 'Vous n’êtes plus dans la salle.');
      this.broadcastChat(current.room, sender.name, sender.avatar, parsed.data.text);
      ack({ ok: true });
    });

    socket.on('player:lobby-move', (p, ack) => {
      if (limited(ack)) return;
      const current = this.playerRoomOf(socket);
      if (!current) return invalid(ack, 'Vous n’êtes pas dans une salle.');
      if (!lobbyMoveLimiter.take()) return ack({ ok: false, error: 'Doucement avec les déplacements.' });
      const parsed = lobbyPositionSchema.safeParse(p);
      if (!parsed.success) return invalid(ack);
      const moved = current.room.setLobbyPosition(current.playerId, parsed.data);
      if (moved.ok) {
        this.io
          ?.to(current.room.socketIds())
          .emit('room:lobby-position', { playerId: current.playerId, position: moved.position });
      }
      ack(moved.ok ? { ok: true } : moved);
    });

    socket.on('player:sensor', (p) => {
      const current = this.playerRoomOf(socket);
      if (!current || !current.room.acceptsSensors(current.playerId)) return;
      // Le débit est compté avant la lecture du message : un flot de messages, valides ou non, reste borné.
      if (!sensorLimiter.take()) return;
      const parsed = sensorSchema.safeParse(p);
      if (!parsed.success) return;
      const screens = current.room.screenSocketIds();
      if (screens.length === 0) return;
      this.io?.to(screens).emit('room:sensor', {
        playerId: current.playerId,
        x: parsed.data.x,
        y: parsed.data.y,
        energy: parsed.data.energy,
      });
    });

    socket.on('player:lobby-mood', (p, ack) => {
      if (limited(ack)) return;
      const current = this.playerRoomOf(socket);
      if (!current) return invalid(ack, 'Vous n’êtes pas dans une salle.');
      if (!lobbyMoodLimiter.take()) return ack({ ok: false, error: 'Doucement avec les émotions.' });
      const parsed = lobbyMoodSchema.safeParse(p);
      if (!parsed.success) return invalid(ack);
      const allowed = current.room.lobbyMoodAllowed(current.playerId);
      if (!allowed.ok) return ack(allowed);
      const choice = parsed.data;
      this.io?.to(current.room.socketIds()).emit('room:lobby-mood', {
        id: randomUUID(),
        playerId: current.playerId,
        mood: 'mood' in choice ? choice.mood : null,
        face: 'face' in choice ? choice.face : null,
      });
      ack({ ok: true });
    });

    socket.on('player:grille', (p, ack) => {
      // Budget propre aux gestes : une flèche maintenue ne doit pas épuiser celui des autres commandes (prêt, discussion…).
      if (!grilleLimiter.take()) return ack({ ok: false, error: 'Doucement avec les gestes.' });
      const current = this.playerRoomOf(socket);
      if (!current) return invalid(ack, 'Vous n’êtes pas dans une salle.');
      const parsed = actionGrilleSchema.safeParse(p);
      if (!parsed.success) return invalid(ack);
      const done = current.room.grilleAction(current.playerId, parsed.data);
      ack(done.ok ? { ok: true } : done);
    });

    socket.on('player:selfie', (p, ack) => {
      if (limited(ack)) return;
      const current = this.playerRoomOf(socket);
      if (!current) return invalid(ack, 'Vous n’êtes pas dans une salle.');
      const parsed = selfieSchema.safeParse(p);
      if (!parsed.success) return invalid(ack, 'Cette photo ne peut pas être utilisée.');
      const { image } = parsed.data;
      const bytes = image === null ? null : Buffer.from(image.slice(image.indexOf(',') + 1), 'base64');
      // Un vrai JPEG commence toujours par ces trois octets.
      if (bytes && !(bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff)) {
        return invalid(ack, 'Cette photo ne peut pas être utilisée.');
      }
      ack(current.room.setSelfie(current.playerId, bytes));
    });

    socket.on('player:reaction', (p, ack) => {
      if (limited(ack)) return;
      const current = this.playerRoomOf(socket);
      if (!current) return invalid(ack, 'Vous n’êtes pas dans une salle.');
      if (!reactionLimiter.take()) return ack({ ok: false, error: 'Doucement avec les réactions.' });
      const parsed = reactionSchema.safeParse(p);
      if (!parsed.success) return invalid(ack);
      const sender = current.room.senderOf(current.playerId);
      this.io?.to(current.room.socketIds()).emit('room:reaction', {
        id: randomUUID(),
        from: sender?.name ?? '?',
        emoji: parsed.data.emoji,
      });
      ack({ ok: true });
    });

    socket.on('player:gif-search', (p, ack) => {
      if (limited(ack)) return;
      if (!this.playerRoomOf(socket)) return invalid(ack, 'Vous n’êtes pas dans une salle.');
      const parsed = gifSearchSchema.safeParse(p);
      if (!parsed.success) return invalid(ack, 'Écrivez au moins deux lettres.');
      if (!gifLimiter.take()) return ack({ ok: false, error: 'Doucement avec les recherches.' });
      void (this.medias?.gifs(parsed.data.q) ?? Promise.resolve(null)).then((gifs) => {
        if (!gifs) return ack({ ok: false, error: 'La recherche ne répond pas. Réessayez.' });
        for (const g of gifs) {
          this.gifsProposes.delete(g.id);
          this.gifsProposes.set(g.id, g);
        }
        while (this.gifsProposes.size > 500) this.gifsProposes.delete(this.gifsProposes.keys().next().value!);
        ack({ ok: true, gifs: gifs.map(({ id, video }) => ({ id, video })) });
      });
    });

    socket.on('player:gif', (p, ack) => {
      if (limited(ack)) return;
      const current = this.playerRoomOf(socket);
      if (!current) return invalid(ack, 'Vous n’êtes pas dans une salle.');
      const parsed = gifSchema.safeParse(p);
      if (!parsed.success) return invalid(ack);
      const gif = this.gifsProposes.get(parsed.data.media);
      if (!gif) return ack({ ok: false, error: 'Ce GIF n’est plus disponible. Relancez la recherche.' });
      const { code } = current.room;
      if (Date.now() - (this.dernierGif.get(code) ?? 0) < GIF_PAUSE_MS)
        return ack({ ok: false, error: 'Un GIF à la fois ! Attendez que le dernier disparaisse.' });
      this.dernierGif.set(code, Date.now());
      if (this.dernierGif.size > 500) this.dernierGif.delete(this.dernierGif.keys().next().value!);
      const from = current.room.senderOf(current.playerId)?.name ?? '?';
      this.io?.to(current.room.socketIds()).emit('room:gif', {
        id: randomUUID(),
        from,
        media: gif.id,
        video: gif.video,
        source: gif.source,
      });
      ack({ ok: true });
    });

    socket.on('player:voice', (p, ack) => {
      if (limited(ack)) return;
      const current = this.playerRoomOf(socket);
      if (!current) return invalid(ack, 'Vous n’êtes pas dans une salle.');
      const parsed = voicePlaySchema.safeParse(p);
      if (!parsed.success) return invalid(ack);
      if (!voiceLimiter.take()) return ack({ ok: false, error: 'Doucement : une voix toutes les quelques secondes.' });
      // Seules les voix du profil du joueur sont jouées : une voix d’un autre joueur est refusée.
      const profileId = current.room.profileOf(current.playerId);
      const voice = profileId && this.profiles ? this.profiles.ownedVoice(profileId, parsed.data.id) : undefined;
      if (!voice) return invalid(ack, 'Cette voix n’est pas dans votre profil.');
      const sender = current.room.senderOf(current.playerId);
      if (!sender) return invalid(ack, 'Vous n’êtes plus dans la salle.');
      const screens = current.room.screenSocketIds();
      if (screens.length === 0) {
        return ack({ ok: false, error: 'Aucun écran principal n’est connecté : la voix ne sera pas entendue.' });
      }
      this.io?.to(screens).emit('room:voice', {
        id: randomUUID(),
        playerId: current.playerId,
        from: sender.name,
        avatar: sender.avatar,
        name: voice.name,
        voiceId: voice.id,
      });
      this.logger?.debug({ event: 'room.voice', room: current.room.code }, 'Voix jouée sur l’écran');
      ack({ ok: true });
    });

    // Micro en direct : le serveur ne fait que passer les messages entre un joueur et les écrans de sa salle.
    socket.on('player:micro', (p) => {
      const current = this.playerRoomOf(socket);
      const parsed = playerMicroSchema.safeParse(p);
      if (!current || !parsed.success || !microLimiter.take()) return;
      const { vers, signal } = parsed.data;
      const ecrans = current.room.screenSocketIds().filter((id) => vers === undefined || id === vers);
      if (ecrans.length > 0) this.io?.to(ecrans).emit('room:micro', { de: current.playerId, signal });
    });

    // Même chose quand les deux ne se joignent pas : la voix elle-même passe ici, sans être gardée.
    socket.on('player:son', (p) => {
      const current = this.playerRoomOf(socket);
      const { son, hz } = (p ?? {}) as { son?: unknown; hz?: unknown };
      if (!current || !Buffer.isBuffer(son) || son.length === 0 || son.length > MAX_SON) return;
      if (typeof hz !== 'number' || !Number.isInteger(hz) || hz < 8000 || hz > 48_000 || !sonLimiter.take()) return;
      const ecrans = current.room.screenSocketIds();
      // `volatile` : un paquet en retard ne vaut plus rien, il ne doit pas s’entasser.
      if (ecrans.length > 0)
        this.io?.to(ecrans).volatile.emit('room:son', { de: current.playerId, son: son as never, hz });
    });

    socket.on('host:micro', (p) => {
      const room = this.hostRoomOf(socket);
      const parsed = hostMicroSchema.safeParse(p);
      if (!room || !parsed.success || !microLimiter.take()) return;
      const cibles = room.playerSocketIds(parsed.data.playerId);
      if (cibles.length > 0) this.io?.to(cibles).emit('room:micro', { de: socket.id, signal: parsed.data.signal });
    });

    socket.on('player:leave', (ack) => {
      if (limited(ack)) return;
      const current = this.playerRoomOf(socket);
      if (!current) return invalid(ack, 'Vous n’êtes pas dans une salle.');
      const res = current.room.leave(current.playerId);
      if (res.ok) this.leave(socket);
      ack(res);
    });

    socket.on('disconnect', () => {
      this.leave(socket);
      this.logger?.debug({ event: 'socket.disconnected', socket: socket.id }, 'Socket déconnecté');
    });
  }
}
