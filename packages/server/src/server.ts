import { CharacterPackService } from './characters/packs.js';
import { randomBytes } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { createServer as createHttpServer, type Server as HttpServer } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Server } from 'socket.io';
import type { ClientToServerEvents, ServerToClientEvents } from '@partyhub/shared';
import { appliedCadence } from '@partyhub/shared';
import { gameRegistry, setKaraokeVideos, setMediasWeb } from '@partyhub/games';
import { createYoutube } from './youtube.js';
import { createDailymotion } from './dailymotion.js';
import { createExtraits } from './extraits.js';
import { createParolesWeb } from './paroles-web.js';
import { createMediasWeb } from './medias-web.js';
import { createKaraokeVideos, essaisKaraoke } from './karaoke-videos.js';
import { MIGRATED_BUILTIN_IDS, resolveGame } from './games-registry.js';
import { withOverrides } from './game-details.js';
import { RoomMediaStore } from './rooms/media.js';
import { CardGameService } from './cards/service.js';
import { BoumBankService } from './boum/service.js';
import { BoardGameService } from './boards/service.js';
import { PackageSourceService } from './sources/service.js';
import { StoreService } from './store/service.js';
import { AssetService } from './assets/service.js';
import { ScenarioService } from './scenarios/service.js';
import { MediaQuizService } from './media/service.js';
import { PackageService } from './packages/service.js';
import { CodeGameService, loadTrustedKeys } from './code-games/service.js';
import { CodeDraftService } from './code-games/drafts.js';
import { CodeIntake, type IntakeDeps } from './code-games/intake.js';
import { hashPassword } from './auth.js';
import { effectiveNotice } from './catalog.js';
import { gameDataFor } from './profiles/game-data.js';
import { ProfileService } from './profiles/service.js';
import type { AppConfig } from './config.js';
import { createApp } from './http/app.js';
import { SecretBox } from './ai/secrets.js';
import { SETTINGS_KEY_FILE, ServerSettingsService } from './server-settings.js';
import { Store } from './db/store.js';
import type { Logger } from './logger.js';
import type { RotatingFile } from './logs/rotating-file.js';
import { RealtimeHub, type SocketData } from './realtime/hub.js';
import { RoomManager } from './rooms/manager.js';
import { AiRuntime } from './ai/runtime.js';
import { IMAGES_DEFAULTS, buildImageProviders } from './images/config.js';
import { createGameImages } from './images/game-images.js';
import { ImageLibrary } from './images/library.js';
import { PortraitGuard, portraitFromEnv, type PortraitSettings } from './images/portrait.js';
import { GamePhotoStore } from './game-photos/store.js';
import { DbBackupScheduler } from './db/backup.js';
import { UpdateService, readAppVersion } from './update/service.js';
import { compileTrustProxy, trustWithGateway } from './trust-proxy.js';
import { AlbumService } from './profiles/album.js';
import { TunnelService } from './tunnel/service.js';
import type { JoinThrottleOptions } from './realtime/join-throttle.js';

export interface PartyServer {
  httpServer: HttpServer;
  io: Server<ClientToServerEvents, ServerToClientEvents, Record<string, never>, SocketData>;
  manager: RoomManager;
  store: Store;
  profiles: ProfileService;
  listen(port?: number, host?: string): Promise<number>;
  close(): Promise<void>;
}

export interface ServerOptions {
  config: AppConfig;
  logger: Logger;
  /** Journal fichier (consultable depuis l’administration). Absent = sortie standard seulement. */
  journal?: RotatingFile;
  /** Période du nettoyage des salles (0 = désactivé, utile aux tests). */
  sweepEveryMs?: number;
  /** Réglages du ralentissement des codes inconnus (valeurs par défaut sinon). */
  /** Remplace cloudflared dans les tests. */
  tunnelCommand?: readonly string[];
  tunnelReachable?: (url: string, signal: AbortSignal) => Promise<void>;
  joinThrottle?: Partial<JoinThrottleOptions>;
  /** Mise à jour depuis l’administration : essais seulement (faux GitHub, version simulée). */
  update?: { fetch?: typeof fetch; repo?: string; version?: string };
  /** Jeux de code ajoutés par lien HTTPS : réseau et DNS remplaçables. Relecture du dossier de dépôt : 0 = désactivée. */
  codeIntake?: { deps?: Partial<IntakeDeps>; watchEveryMs?: number };
  /** Environnement du fichier .env, sans les réglages enregistrés (administration). Absent : process.env. */
  bootEnv?: NodeJS.ProcessEnv;
  /** Réglages appliqués au démarrage (voir server-settings.ts). */
  bootOverrides?: Record<string, string>;
  /** Redémarrage demandé depuis l’administration. Absent : la demande n’est pas proposée (tests). */
  onRestart?: () => void;
  /** Personnage à partir d’une photo : analyseur injectable (essais). Absent : lu dans l’environnement. */
  portrait?: Partial<PortraitSettings>;
}

/**
 * Mot de passe administrateur :
 * - ADMIN_PASSWORD fourni : il fait toujours foi au démarrage ;
 * - sinon, généré une seule fois et écrit dans DATA_DIR/admin-password.txt.
 */
async function ensureAdminPassword(store: Store, config: AppConfig, logger: Logger): Promise<void> {
  if (config.adminPassword) {
    store.setKv('admin_password_hash', await hashPassword(config.adminPassword));
    return;
  }
  if (store.getKv('admin_password_hash')) return;

  const generated = randomBytes(12).toString('base64url');
  store.setKv('admin_password_hash', await hashPassword(generated));
  const file = path.join(config.dataDir, 'admin-password.txt');
  writeFileSync(file, `${generated}\n`, { mode: 0o600 });
  logger.warn(
    { event: 'admin.password-generated', file },
    'Mot de passe administrateur généré : lisez ce fichier, puis supprimez-le',
  );
}

export async function createServer(opts: ServerOptions): Promise<PartyServer> {
  const { config, logger } = opts;
  // Avant toute migration d’une base existante, une copie de sécurité est créée dans DATA_DIR/migrations.
  const store = new Store(config.dbFile, { backupDir: path.join(config.dataDir, 'migrations') });
  const migration = store.migration;
  if (migration.to !== migration.from) {
    logger.info(
      { event: 'db.migrated', from: migration.from, to: migration.to, backup: migration.backup },
      'Schéma de la base mis à jour',
    );
  }
  // Installation neuve (aucun mot de passe administrateur encore créé) : jeux intégrés désactivés si configuré.
  // Une installation existante garde ses réglages, même si elle a été mise à jour.
  // Un outil non listé (plateau de test) reste actif : le bouton de l’accueil doit toujours fonctionner.
  if (config.builtinGames === false && store.getKv('admin_password_hash') === undefined) {
    const games = gameRegistry.filter((game) => game.manifest.listed !== false);
    for (const game of games) store.setGameEnabled(game.manifest.id, false);
    logger.info(
      { event: 'db.fresh-install', count: games.length },
      'Installation neuve : jeux intégrés désactivés (BUILTIN_GAMES=on pour les activer)',
    );
  }
  await ensureAdminPassword(store, config, logger);

  const profiles = new ProfileService(store);
  const album = new AlbumService(store, config.dataDir);
  album.purger();
  const albumTimer = setInterval(() => album.purger(), 3_600_000);
  albumTimer.unref();
  const cardGames = new CardGameService(store);
  const boumBank = new BoumBankService(store);
  const boardGames = new BoardGameService(store);
  const assets = new AssetService(store, config.dataDir, config.assetLimits);
  const mediaGames = new MediaQuizService(store, assets);
  const scenarios = new ScenarioService(store);
  const packages = new PackageService(store, config.dataDir);
  // Jeux de code : clés de confiance relues à chaque opération, et journal des problèmes de clés au démarrage.
  for (const problem of loadTrustedKeys(config.dataDir).problems) {
    logger.warn({ event: 'code-game.trust', problem }, 'Clé de confiance ignorée');
  }
  // Les salles d'un jeu de code qui s'arrête sont fermées dès que le gestionnaire de salles existe (plus bas).
  let closeCodeGameRooms: (id: string) => void = () => undefined;
  const codeGames = new CodeGameService(store, config.dataDir, {
    trustedKeys: () => loadTrustedKeys(config.dataDir).keys,
    onError: (message) => logger.error({ event: 'code-game.load', message }, message),
    audit: (event, data, message) => logger.info({ event, ...data }, message),
    onStopped: (id) => closeCodeGameRooms(id),
  });
  // Brouillons de jeux de code créés et modifiés dans l’administration (DATA_DIR/jeux-en-cours).
  const codeDrafts = new CodeDraftService(config.dataDir, codeGames);
  // Ajout des jeux par le dossier de dépôt (DATA_DIR/depot-jeux, relu régulièrement) et par lien HTTPS.
  const codeIntake = new CodeIntake(
    config.dataDir,
    codeGames,
    (event, data, message) => logger.info({ event, ...data }, message),
    opts.codeIntake?.deps,
  );
  const dropEvery = opts.codeIntake?.watchEveryMs ?? 10_000;
  const stopDropWatch = dropEvery > 0 ? codeIntake.watch(dropEvery) : () => undefined;
  // Les jeux de code des sources GitHub et du magasin arrivent en attente de revue, comme les autres voies.
  const serverSettings = new ServerSettingsService(store, {
    baseEnv: opts.bootEnv ?? process.env,
    booted: opts.bootOverrides ?? {},
    box: new SecretBox(path.join(config.dataDir, SETTINGS_KEY_FILE)),
  });
  // GIF, bruitages, films et voix. Une clé saisie dans l’administration sert tout de suite, sans redémarrer.
  const medias = createMediasWeb({
    cle: (env) => serverSettings.valeur(env),
    dossier: path.join(config.dataDir, 'voix-presentateur'),
  });
  setMediasWeb(medias);
  // Karaoké : la médiathèque, les extraits officiels servis par PartyHub, puis Dailymotion et YouTube en secours.
  const extraits = createExtraits();
  const karaokeVideos = createKaraokeVideos(
    () => assets.list(),
    extraits,
    createDailymotion(),
    createYoutube(() => serverSettings.valeur('YOUTUBE_API_KEY') || (config.youtubeKey ?? '')),
    createParolesWeb(),
  );
  setKaraokeVideos(karaokeVideos);
  const packageSources = new PackageSourceService(store, packages, { token: config.githubToken, code: codeGames });
  // Magasin : les jeux intégrés au code ne sont jamais téléchargés, ils restent dans l’application.
  const builtinIds = new Set(gameRegistry.map((game) => game.manifest.id));
  const gameStore = new StoreService(store, packageSources, packages, {
    dataDir: config.dataDir,
    defaultRepo: config.storeRepo,
    token: config.githubToken,
    // Un jeu intégré migré vers le magasin s'y installe ; les autres restent dans l'application.
    isBuiltin: (gameId) => builtinIds.has(gameId) && !MIGRATED_BUILTIN_IDS.has(gameId),
    code: codeGames,
  });
  const characterPacks = new CharacterPackService(store.db);
  const hub = new RealtimeHub(compileTrustProxy(trustWithGateway(config.trustProxy)), opts.joinThrottle);
  hub.setCadence(() => appliedCadence(store.getTestMode()));
  // Les fournisseurs viennent de l’environnement et de l’administration (clés saisies dans l’interface).
  const aiRuntime = new AiRuntime(store, config.ai, config.dataDir, logger);
  // Images générées (portraits, fonds) : une bibliothèque partagée par les jeux, alimentée par les fournisseurs
  // configurés (Cloudflare, ModelScope). Sans fournisseur, les jeux gardent leur rendu de secours.
  const imageLibrary = new ImageLibrary(store);
  // Captures de la première partie de chaque jeu (fiche du jeu), rangées dans le dossier de données.
  const gamePhotos = new GamePhotoStore(config.dataDir);
  const imageConfig = config.images ?? { providers: [], ...IMAGES_DEFAULTS };
  const gameImages = createGameImages({
    providers: buildImageProviders(imageConfig),
    library: imageLibrary,
    maxPerDay: imageConfig.maxPerDay,
    timeoutMs: imageConfig.timeoutMs,
    logger,
  });
  const roomMedia = new RoomMediaStore();
  const manager: RoomManager = new RoomManager(
    {
      now: () => Date.now(),
      random: () => Math.random(),
      logger,
      ai: aiRuntime,
      images: gameImages,
      startBlocked: (): string | null => update.startBlockedReason(),
      gameData: gameDataFor(store),
      media: roomMedia,
      findGame: (gameId) => {
        const module = resolveGame(gameId);
        return module && store.isGameEnabled(gameId) ? withOverrides(module, store) : undefined;
      },
      maxPlayers: () => store.getSettings().maxPlayers,
      graceMs: () => store.getSettings().graceSeconds * 1000,
      notice: (gameId) => {
        const module = resolveGame(gameId);
        return effectiveNotice(store, gameId, module?.manifest.notice ?? { goal: '', steps: [], tips: [] });
      },
      album,
    },
    {
      onChange: (room) => hub.onRoomChanged(room),
      onClosed: (room, reason) => hub.onRoomClosed(room, reason),
      onGameStarted: (room) => {
        store.incrementStat('games_started');
        store.incrementStat(`games_started:${room.module.manifest.id}`);
      },
      onGameEnded: (room) => {
        const gameId = room.module.manifest.id;
        store.incrementStat('games_completed');
        store.incrementStat(`games_completed:${gameId}`);
        // Les parties d’essai ne comptent pas dans les statistiques des profils.
        if (room.practice) return;
        album.terminer({
          id: room.partieId,
          gameId,
          jeu: room.module.manifest.name,
          joueurs: room.finalScores().map((e) => ({
            profileId: room.players.get(e.playerId)?.profileId ?? null,
            name: e.name,
            rank: e.rank,
            points: e.points,
          })),
        });
        for (const entry of room.finalScores()) {
          const player = room.players.get(entry.playerId);
          if (player?.profileId && !player.bot) {
            profiles.recordResult(player.profileId, gameId, entry.points, entry.rank === 1);
          }
        }
      },
    },
    200,
    () => store.getSettings().roomCodeLength,
  );
  closeCodeGameRooms = (id) => {
    const closed = manager.closeWhere((room) => room.module.manifest.id === id, 'admin');
    if (closed > 0) logger.info({ event: 'code-game.rooms-closed', id, closed }, 'Salles fermées : jeu de code arrêté');
  };

  const dbBackups = config.backup ? new DbBackupScheduler(store, config.backup, logger) : undefined;
  const update: UpdateService = new UpdateService({
    dataDir: config.dataDir,
    currentVersion: opts.update?.version ?? readAppVersion(path.dirname(fileURLToPath(import.meta.url))),
    repo: opts.update?.repo,
    github: { fetch: opts.update?.fetch, token: config.githubToken },
    logger,
    counts: (): { inGame: number; openRooms: number } => {
      const rooms = manager.all();
      return { inGame: rooms.filter((r) => r.status === 'in_game').length, openRooms: rooms.length };
    },
    backup: () => dbBackups?.runNow() ?? { ok: false, error: 'sauvegardes non configurées' },
  });
  const stopUpdateHeartbeat = update.startHeartbeat();
  hub.setMedias(medias);
  const app = createApp({
    extraits,
    essaisKaraoke: essaisKaraoke(karaokeVideos),
    medias,
    config,
    // Créé plus bas, après le serveur HTTP qu’il prolonge : lu au moment de la requête.
    tunnel: () => tunnel,
    album,
    logger,
    serverSettings,
    onRestart: opts.onRestart,
    ai: aiRuntime,
    imageLibrary,
    gamePhotos,
    roomMedia,
    journal: opts.journal,
    store,
    manager,
    hub,
    profiles,
    cardGames,
    boumBank,
    boardGames,
    packageSources,
    gameStore,
    assets,
    mediaGames,
    scenarios,
    packages,
    codeGames,
    codeDrafts,
    codeIntake,
    characterPacks,
    dbBackups,
    update,
    portrait: new PortraitGuard(
      opts.portrait
        ? { analyzer: null, enabled: true, maxPerDay: 50, ...opts.portrait }
        : portraitFromEnv(opts.bootEnv ?? process.env),
    ),
  });
  dbBackups?.start();
  const httpServer = createHttpServer(app);

  const io = new Server<ClientToServerEvents, ServerToClientEvents, Record<string, never>, SocketData>(httpServer, {
    serveClient: false,
    // Voix du karaoké : jusqu’à 480 000 caractères. Chaque message reste borné par le schéma de son action.
    maxHttpBufferSize: 512 * 1024,
    pingInterval: 20_000,
    pingTimeout: 20_000,
  });
  hub.attach(io, manager, logger, profiles);
  const tunnel: TunnelService = new TunnelService({
    main: httpServer,
    kv: store,
    logger,
    roomCount: () => manager.all().length,
    onChange: (view) => hub.onTunnelChanged(view),
    command: opts.tunnelCommand,
    reachable: opts.tunnelReachable,
  });
  hub.setTunnel(tunnel);
  const veilleTunnel = setInterval(() => tunnel.veiller(), 60_000);
  veilleTunnel.unref();

  // Sources à mise à jour automatique : vérification une fois par jour, sans bloquer le démarrage.
  const sourcesTimer = packageSources.schedule();

  const sweepEvery = opts.sweepEveryMs ?? 60_000;
  let sweeper: NodeJS.Timeout | undefined;
  if (sweepEvery > 0) {
    sweeper = setInterval(() => {
      const s = store.getSettings();
      const removed = manager.sweep({
        inactivityMs: s.inactivityMinutes * 60_000,
        maxAgeMs: s.maxRoomAgeMinutes * 60_000,
      });
      if (removed > 0) logger.info({ event: 'room.purged', removed }, 'Salles inactives nettoyées');
    }, sweepEvery);
    sweeper.unref();
  }

  return {
    httpServer,
    io,
    manager,
    store,
    profiles,
    listen(port = config.port, host = config.host) {
      return new Promise((resolve, reject) => {
        httpServer.once('error', reject);
        httpServer.listen(port, host, () => {
          tunnel.veiller();
          const address = httpServer.address();
          resolve(typeof address === 'object' && address ? address.port : port);
        });
      });
    },
    async close() {
      if (sweeper) clearInterval(sweeper);
      clearInterval(veilleTunnel);
      tunnel.stop();
      stopDropWatch();
      stopUpdateHeartbeat();
      dbBackups?.stop();
      clearInterval(sourcesTimer);
      clearInterval(albumTimer);
      manager.destroyAll();
      await new Promise<void>((resolve) => io.close(() => resolve()));
      store.close();
    },
  };
}
