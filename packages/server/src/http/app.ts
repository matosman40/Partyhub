import { createReadStream, existsSync } from 'node:fs';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import {
  createRoomSchema,
  loginSchema,
  noticeSchema,
  passwordChangeSchema,
  profileUpdateSchema,
  registerSchema,
  profileFindSchema,
  roomCodeSchema,
  VOICE_MAX_BYTES,
  voiceNameSchema,
} from '@partyhub/shared';
import { resolveGame } from '../games-registry.js';
import { createWebImages, type WebImages } from '../images-web.js';
import type { RoomMediaStore } from '../rooms/media.js';
import type { UpdateService } from '../update/service.js';
import type { BoardGameService } from '../boards/service.js';
import type { PackageSourceService } from '../sources/service.js';
import type { StoreService } from '../store/service.js';
import type { CardGameService } from '../cards/service.js';
import { embedCardAssets, restoreCardAssets } from '../cards/assets.js';
import { PROPOSAL_MAX_PENDING, PROPOSAL_MAX_PER_DAY, type BoumBankService } from '../boum/service.js';
import { ANNONCES, IMPORT_MAX_BYTES, isBankType, type MomentAnnonce } from '@partyhub/games';
import { z } from 'zod';
import type { Extraits } from '../extraits.js';
import { CSP_LECTEUR, PAGE_LECTEUR, SCRIPT_LECTEUR } from './lecteur-youtube.js';
import { CLE_DU_SERVICE, type FichierWeb, type MediasServeur, type ServiceWeb } from '../medias-web.js';
import type { AssetService } from '../assets/service.js';
import { PackageExportError, type PackageService } from '../packages/service.js';
import type { CodeGameService } from '../code-games/service.js';
import { DraftError, type CodeDraftService } from '../code-games/drafts.js';
import type { CodeIntake } from '../code-games/intake.js';
import { peekPackageKind } from '../packages/format.js';
import {
  copyPackageToEditable,
  packageCopyStatuses,
  updateCopyFromPackage,
  type CopyServices,
} from '../packages/copy.js';
import { ScenarioError, type ScenarioService } from '../scenarios/service.js';
import type { MediaQuizService } from '../media/service.js';
import { AdminSessions, LoginLimiter, readCookie, sameSecret, verifyPassword } from '../auth.js';
import { catalog, gameInfo, originOf } from '../catalog.js';
import { withOverrides } from '../game-details.js';
import {
  ARCHIVE_MAX_BYTES,
  ArchiveTooLargeError,
  buildArchive,
  buildBackup,
  restoreArchive,
  restoreBackup,
  type ConflictMode,
} from '../backup.js';
import {
  gameDetailsSchema,
  MUSIC_DEFAULTS,
  MUSIC_SILENCE,
  MUSIC_SLOTS,
  SFX_NAMES,
  settingsIssueMessage,
  soundSettingsSchema,
  type SoundSettings,
} from '@partyhub/shared';
import type { AppConfig } from '../config.js';
import { testModeSchema } from '@partyhub/shared';
import { adminSettingsSchema, type Store } from '../db/store.js';
import {
  screenBackgroundsSchema,
  screenBackgroundUrl,
  SCREEN_KEYS,
  type ScreenBackgrounds,
} from '../screen-backgrounds.js';
import type { Logger } from '../logger.js';
import { writeZip } from '../packages/zip.js';
import type { AlbumService } from '../profiles/album.js';
import { homeOnly, isRemote } from '../tunnel/gateway.js';
import { HOTE_COOKIE, HOTE_MDP_MIN, HOTE_SESSION_MS, HoteDistance } from '../tunnel/hote.js';
import type { TunnelService } from '../tunnel/service.js';
import { compileTrustProxy, trustWithGateway } from '../trust-proxy.js';
import type { RotatingFile } from '../logs/rotating-file.js';
import { readJournal, type JournalMinLevel } from '../logs/journal.js';
import { BatchLimiter, clientBatchSchema, recordClientEntries } from '../logs/client-logs.js';
import { requestIdOf, requestLogger } from '../logs/request-log.js';
import type { RoomManager } from '../rooms/manager.js';
import type { RealtimeHub } from '../realtime/hub.js';
import { ProfileError, SESSION_TTL_MS, type ProfileService } from '../profiles/service.js';
import { type DbBackupScheduler, listDbBackups } from '../db/backup.js';
import type { CharacterPackService } from '../characters/packs.js';
import type { AiRuntime } from '../ai/runtime.js';
import type { ImageLibrary } from '../images/library.js';
import { GAME_PHOTO_MAX_BYTES, type GamePhotoRejection, type GamePhotoStore } from '../game-photos/store.js';
import { GAME_IMAGE_ID } from '@partyhub/shared';
import { aiProviderUpdateSchema } from '../ai/settings.js';
import type { ServerSettingsService } from '../server-settings.js';
import { PRESETS } from '../config.js';
import { PortraitProviderError, sniffPortrait, type PortraitGuard } from '../images/portrait.js';
import { PORTRAIT_MAX_BYTES, portraitRequestSchema, traitsToCharacter, type PortraitErrorCode } from '@partyhub/shared';

const PORTRAIT_ROUTE = '/api/characters/from-photo';
/** Corps JSON de la route de portrait : la photo (≤ 1,5 Mo) en base64, soit environ 2 Mo. */
const PORTRAIT_BODY_LIMIT = '2200kb';

export interface AppDeps {
  config: AppConfig;
  /** Extraits du karaoké, téléchargés puis servis par ce serveur. */
  extraits?: Extraits;
  /** Essais du karaoké, pour la page de test. */
  essaisKaraoke?: Record<'paroles' | 'chansons', () => Promise<{ ok: boolean; message: string }>>;
  /** GIF, sons, films et voix venus d’internet, servis par ce serveur. */
  medias?: MediasServeur;
  /** Invités à distance. Absent dans les tests qui n’en ont pas besoin. */
  tunnel?: () => TunnelService | undefined;
  /** Historique des parties et album de la soirée. */
  album?: AlbumService;
  logger: Logger;
  /** Réglages du serveur modifiables depuis l’administration. */
  serverSettings?: ServerSettingsService;
  /** Redémarrage du serveur, demandé depuis l’administration (le conteneur redémarre seul). */
  onRestart?: () => void;
  /** Journal fichier consultable par l’administrateur. Absent = pas de consultation (tests). */
  journal?: RotatingFile;
  store: Store;
  manager: RoomManager;
  hub: RealtimeHub;
  profiles: ProfileService;
  cardGames: CardGameService;
  /** Banques de contenu de BOUM !. */
  boumBank: BoumBankService;
  /** Jeux de plateau créés dans l’administration. */
  boardGames: BoardGameService;
  /** Sources GitHub des paquets .phgame. */
  packageSources: PackageSourceService;
  /** Magasin : jeux du dépôt de jeux, installés ou supprimés depuis l’administration. */
  gameStore: StoreService;
  assets: AssetService;
  mediaGames: MediaQuizService;
  scenarios: ScenarioService;
  /** Paquets .phgame installés (jeux déclaratifs). */
  packages: PackageService;
  /** Jeux de code signés : installation en attente, revue et approbation par l’administrateur. */
  codeGames: CodeGameService;
  /** Brouillons de jeux de code, modifiés dans l’éditeur de l’administration. */
  codeDrafts: CodeDraftService;
  /** Ajout des jeux de code par le dossier de dépôt et par un lien HTTPS. */
  codeIntake: CodeIntake;
  /** Packs de personnages (sprites) importés dans l’administration. */
  characterPacks: CharacterPackService;
  /** Sauvegardes automatiques de la base. Absent = fonction non configurée. */
  dbBackups?: DbBackupScheduler;
  /** IA générative : fournisseurs de l’environnement et de l’administration. */
  ai: AiRuntime;
  /** Images générées par IA (portraits, fonds) : servies publiquement par identifiant. */
  imageLibrary?: ImageLibrary;
  /** Captures de la première partie de chaque jeu, montrées dans la fiche. */
  gamePhotos: GamePhotoStore;
  /** Photos et sons envoyés pendant les parties (en mémoire). */
  roomMedia?: RoomMediaStore;
  /** Recherche d’images sur le web (remplacée dans les tests). */
  webImages?: WebImages;
  /** Mise à jour depuis l’administration (absente hors serveur complet). */
  update?: UpdateService;
  /** Personnage à partir d’une photo : analyseur et limiteurs. Absent = fonction indisponible. */
  portrait?: PortraitGuard;
}

const GAME_PHOTO_ERRORS: Record<GamePhotoRejection, string> = {
  invalid: 'Jeu inconnu.',
  'not-jpeg': 'Image JPEG attendue.',
  'too-large': 'Capture trop volumineuse.',
  closed: 'Ce jeu a déjà ses captures, prises à sa première partie.',
  full: 'Ce jeu a déjà toutes ses captures.',
};

const ADMIN_COOKIE = 'ph_admin';
const ADMIN_COOKIE_PATH = '/api/admin';
const PROFILE_COOKIE = 'ph_profil';
const PROFILE_COOKIE_PATH = '/api/profiles';
const ADMIN_SESSION_MS = 12 * 60 * 60 * 1000;

/** Auteur d'une action d'administration, pour le journal : l'adresse de la requête (un seul administrateur). */
function actorOf(req: { ip?: string }): string {
  return req.ip ?? 'inconnu';
}

export function createApp(deps: AppDeps): express.Express {
  const {
    config,
    logger,
    journal,
    store,
    manager,
    gamePhotos,
    profiles,
    cardGames,
    boumBank,
    boardGames,
    packageSources,
    gameStore,
    assets,
    mediaGames,
    scenarios,
    dbBackups,
    update,
    packages,
    codeGames,
    codeDrafts,
    codeIntake,
    characterPacks,
  } = deps;
  const app = express();
  // Sessions d’administration stockées en base : elles survivent à un redémarrage.
  const sessions = new AdminSessions(store.db);
  const limiter = new LoginLimiter();
  const registerLimiter = new LoginLimiter(40);
  const profileLimiter = new LoginLimiter(10);
  /** Codes secrets des profils. */
  const findLimiter = new LoginLimiter(6);
  // Consultation d’un code de salle : sans frein, un appareil du réseau énumère les codes en quelques secondes.
  // Un salon qui s’ouvre fait entrer une dizaine de téléphones d’une même adresse : la limite reste large.
  const roomLookupLimiter = new LoginLimiter(60, 60_000);
  // Plusieurs téléphones partagent la même adresse, et chacun regarde toutes les cinq secondes.
  const sallesLimiter = new LoginLimiter(300, 60_000);

  app.disable('x-powered-by');
  app.set('trust proxy', compileTrustProxy(trustWithGateway(config.trustProxy)));
  // Chaque requête reçoit un identifiant et sa durée est journalisée.
  app.use(requestLogger(logger));
  // Invités à distance : ils jouent, mais ne touchent ni à l’administration, ni au magasin, ni aux salles.
  app.use(['/api/admin', '/admin', '/api/store', '/magasin'], homeOnly);
  const hote = new HoteDistance(store);
  app.post('/api/rooms', (req, res, next) => {
    if (!isRemote(req) || hote.admis(readCookie(req.headers.cookie, HOTE_COOKIE))) return next();
    if (!hote.possible) return homeOnly(req, res, next);
    res.status(401).json({ error: 'Mot de passe d’hôte demandé.' });
  });
  // Les images de profil tiennent dans le corps JSON (60 Ko maximum après encodage).
  // La sauvegarde complète est lue plus bas, avec sa propre limite.
  const jsonBody = express.json({ limit: '80kb' });
  // Ces routes lisent elles-mêmes leur corps (limite propre) : le JSON global ne doit pas y toucher.
  app.use((req, res, next) => {
    const selfParsed =
      (req.method === 'POST' && req.path === PORTRAIT_ROUTE) ||
      req.path === '/api/admin/backup/import' ||
      req.path === '/api/admin/card-games/import' ||
      (req.method === 'POST' && (req.path === '/api/admin/assets' || req.path === '/api/admin/backup/archive')) ||
      (req.method === 'PUT' && /^\/api\/admin\/code-drafts\/[^/]+\/file$/.test(req.path));
    return selfParsed ? next() : jsonBody(req, res, next);
  });

  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    // YouTube refuse un lecteur intégré sans référent (erreur 153). Seule l’adresse du site part, jamais celle de la page :
    // un code de salle ou un jeton n’est donc pas transmis.
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    // Capteurs (gyroscope, accéléromètre, magnétomètre) et appareils (micro, caméra) : réservés à ce site.
    // Le navigateur refuse les capteurs hors HTTPS ; cet en-tête évite qu’une politique héritée les coupe.
    res.setHeader(
      'Permissions-Policy',
      'accelerometer=(self), gyroscope=(self), magnetometer=(self), microphone=(self), camera=(self)',
    );
    // YouTube est autorisé uniquement pour les extraits des jeux de questions (API du lecteur,
    // iframe du lecteur, oEmbed de l’administration), et Dailymotion pour les chansons du karaoké (script et cadre de
    // son lecteur). Les films du doublage, du domaine public, sont lus sur Wikimedia Commons. Tout le reste reste limité à ce site.
    res.setHeader(
      'Content-Security-Policy',
      // blob: : aperçus créés par la page elle-même (image du test, enregistrement du micro, photo de profil).
      // Une URL blob ne peut être créée que par ce site ; elle n’autorise pas de script ni de contenu externe.
      "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; " +
        "script-src 'self' https://www.youtube.com https://geo.dailymotion.com; " +
        "frame-src 'self' https://www.youtube.com https://www.youtube-nocookie.com https://geo.dailymotion.com https://www.dailymotion.com " +
        // Le lecteur YouTube passe par l’adresse publique de PartyHub : voir lecteur-youtube.ts.
        'https://*.pages.dev https://*.workers.dev https://*.trycloudflare.com; ' +
        "media-src 'self' data: blob: https://upload.wikimedia.org; connect-src 'self' ws: wss: https://www.youtube.com https://geo.dailymotion.com; object-src 'none'; " +
        "base-uri 'self'; frame-ancestors 'self'",
    );
    next();
  });

  app.get('/lecteur-youtube', (_req, res) => {
    res.removeHeader('X-Frame-Options');
    res.setHeader('Content-Security-Policy', CSP_LECTEUR);
    res.setHeader('Cache-Control', 'no-cache');
    res.type('html').send(PAGE_LECTEUR);
  });
  app.get('/lecteur-youtube.js', (_req, res) => {
    res.setHeader('Cache-Control', 'no-cache');
    res.type('js').send(SCRIPT_LECTEUR);
  });

  // --- API publique ---------------------------------------------------------

  const api = express.Router();

  api.get('/health', (_req, res) => {
    res.json({ ok: true });
  });

  /** Adresses publiques de ce serveur, pour le lecteur YouTube de la TV : la fixe, puis celle du moment. */
  api.get('/lecteur-youtube', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({ bases: deps.tunnel?.()?.publiques() ?? [] });
  });

  /** Fonctions facultatives du serveur, selon sa configuration. Aucun secret. */
  api.get('/features', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({ portrait: deps.portrait?.available === true });
  });

  api.get('/catalog', (_req, res) => {
    res.json({ games: catalog(store, false) });
  });

  // Photo ou son d’une partie : l’adresse, impossible à deviner, n’est connue que de la salle.
  api.get('/media-salle/:id', (req, res) => {
    const item = deps.roomMedia?.get(String(req.params.id));
    if (!item) {
      res.status(404).json({ error: 'Cette photo n’existe plus.' });
      return;
    }
    res.setHeader('Cache-Control', 'private, max-age=21600, immutable');
    res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
    res.setHeader('Content-Disposition', 'inline');
    res.type(item.mime).send(item.bytes);
  });

  // Recherche d’images pour les jeux (Wikipédia, Wikimedia Commons) : le téléphone ne contacte que ce serveur.
  const webImages = deps.webImages ?? createWebImages();
  const imageSearchLimiter = new LoginLimiter(60, 60_000);
  const imageThumbLimiter = new LoginLimiter(600, 60_000);
  api.get('/images-web', async (req, res) => {
    const ip = req.ip ?? 'inconnue';
    const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 80) : '';
    if (q.length < 2) {
      res.status(400).json({ error: 'Écrivez au moins deux lettres.' });
      return;
    }
    if (!imageSearchLimiter.allow(ip)) {
      res.status(429).json({ error: 'Trop de recherches. Patientez une minute.' });
      return;
    }
    imageSearchLimiter.hit(ip);
    try {
      const images = await webImages.search(q);
      res.setHeader('Cache-Control', 'private, max-age=600');
      res.json({
        images: images.map((i) => ({
          title: i.title,
          url: `/api/images-web/vignette?u=${encodeURIComponent(i.thumb)}`,
        })),
      });
    } catch (err) {
      logger.warn({ event: 'images-web.search', err }, 'Recherche d’images en échec');
      res.status(502).json({ error: 'La recherche ne répond pas. Prenez une image de votre galerie.' });
    }
  });
  api.get('/images-web/vignette', async (req, res) => {
    const ip = req.ip ?? 'inconnue';
    if (!imageThumbLimiter.allow(ip)) {
      res.status(429).end();
      return;
    }
    imageThumbLimiter.hit(ip);
    const thumb = await webImages.thumb(String(req.query.u ?? '')).catch(() => null);
    if (!thumb) {
      res.status(404).json({ error: 'Image indisponible.' });
      return;
    }
    res.setHeader('Cache-Control', 'private, max-age=86400');
    res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
    res.type(thumb.mime).send(thumb.bytes);
  });

  /** Mot de passe d’hôte : cet appareil pourra créer des parties par l’adresse publique. */
  api.post('/hote-distance', async (req, res) => {
    const motDePasse: unknown = req.body?.motDePasse;
    const ip = req.ip ?? 'inconnue';
    const r = await hote.entrer(typeof motDePasse === 'string' ? motDePasse.slice(0, 200) : '', ip);
    if ('refus' in r) {
      logger.warn({ event: 'hote-distance.refused', ip, refus: r.refus }, 'Création à distance refusée');
      res.status(r.refus === 'trop' ? 429 : 401).json({
        error: r.refus === 'trop' ? 'Trop de tentatives. Réessayez dans un quart d’heure.' : 'Mot de passe incorrect.',
      });
      return;
    }
    res.cookie(HOTE_COOKIE, r.jeton, {
      httpOnly: true,
      sameSite: 'strict',
      secure: isRemote(req) || config.secureCookies,
      maxAge: HOTE_SESSION_MS,
      path: '/api/rooms',
    });
    res.json({ ok: true });
  });

  api.post('/rooms', (req, res) => {
    const parsed = createRoomSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Jeu invalide.' });
      return;
    }
    const programme = [...new Set(parsed.data.programme ?? [])].filter((id) => {
      const jeu = resolveGame(id);
      return jeu && store.isGameEnabled(jeu.manifest.id);
    });
    if (parsed.data.programme && programme.length < 2) {
      res.status(400).json({ error: 'Choisissez au moins deux jeux disponibles.' });
      return;
    }
    const original = resolveGame(programme[0] ?? parsed.data.gameId);
    if (!original || !store.isGameEnabled(original.manifest.id)) {
      res.status(404).json({ error: 'Ce jeu n’est pas disponible.' });
      return;
    }
    const module = withOverrides(original, store);
    const practice = parsed.data.practice === true;
    const room = manager.create(module, {
      practice,
      theme: parsed.data.theme,
      evening: parsed.data.evening,
      ...(programme.length > 0 ? { programme } : {}),
    });
    if (!room) {
      res.status(503).json({ error: 'Trop de salles ouvertes. Réessayez dans quelques minutes.' });
      return;
    }
    if (practice) {
      // Mode test : des robots remplissent la salle, l’hôte peut jouer aussi depuis l’écran.
      const bots = Math.min(3, room.effectiveMaxPlayers - 1);
      for (let i = 0; i < bots; i++) room.addBot();
      store.incrementStat('practice_rooms');
    }
    store.incrementStat('rooms_created');
    res.status(201).json({ code: room.code, hostToken: room.hostToken, game: gameInfo(module) });
  });

  /**
   * Salles à rejoindre d’un appui. Depuis internet, le code reste le seul droit d’entrée : la liste n’est donnée
   * qu’aux téléphones qui ont déjà joué ici, avec le jeton de leur dernière place.
   */
  api.get('/salles-ouvertes', (req, res) => {
    const ip = req.ip ?? 'inconnue';
    if (!sallesLimiter.allow(ip)) {
      res.status(429).json({ error: 'Trop de recherches de salle. Patientez une minute.' });
      return;
    }
    sallesLimiter.hit(ip);
    res.setHeader('Cache-Control', 'no-store');
    const permis = !isRemote(req) || manager.estInvite(req.get('x-place') ?? '');
    res.json({
      salles: permis
        ? manager.ouvertes().map((room) => ({
            code: room.code,
            jeu: room.module.manifest.name,
            joueurs: room.summary().players,
          }))
        : [],
    });
  });

  /** Vérifie qu’un code existe avant d’afficher le formulaire d’entrée. */
  api.get('/rooms/:code', (req, res) => {
    const ip = req.ip ?? 'inconnue';
    if (!roomLookupLimiter.allow(ip)) {
      res.status(429).json({ error: 'Trop de recherches de salle. Patientez une minute.' });
      return;
    }
    roomLookupLimiter.hit(ip);
    const parsed = roomCodeSchema.safeParse(req.params.code);
    const room = parsed.success ? manager.getByCode(parsed.data) : undefined;
    res.json({
      exists: Boolean(room),
      status: room?.status ?? null,
      gameName: room?.module.manifest.name ?? null,
    });
  });

  // Captures de la première partie d’un jeu : la salle source les envoie depuis son écran (jeton d’hôte),
  // la fiche du jeu les affiche. Voir game-photos/store.ts.
  api.get('/game-photos', (_req, res) => {
    res.setHeader('Cache-Control', 'no-cache');
    res.json({ games: gamePhotos.urls() });
  });

  api.get('/game-photos/:game/:file', (req, res) => {
    const file = gamePhotos.filePath(String(req.params.game ?? ''), String(req.params.file ?? ''));
    if (!file) {
      res.status(404).json({ error: 'Capture introuvable.' });
      return;
    }
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.type('jpeg').sendFile(file);
  });

  /** Selfie d’un joueur : gardé en mémoire avec la salle, jamais écrit sur le disque. */
  api.get('/rooms/:code/selfies/:player', (req, res) => {
    const parsed = roomCodeSchema.safeParse(req.params.code);
    const bytes = parsed.success ? manager.getByCode(parsed.data)?.selfieOf(String(req.params.player)) : null;
    if (!bytes) {
      res.status(404).json({ error: 'Pas de photo.' });
      return;
    }
    res.setHeader('Cache-Control', 'private, max-age=3600');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.type('jpeg').send(bytes);
  });

  api.post('/rooms/:code/photos', express.raw({ type: 'image/jpeg', limit: GAME_PHOTO_MAX_BYTES }), (req, res) => {
    const parsed = roomCodeSchema.safeParse(req.params.code);
    const room = parsed.success ? manager.getByCode(parsed.data) : undefined;
    if (!room) {
      res.status(404).json({ error: 'Salle introuvable.' });
      return;
    }
    if (!sameSecret(req.get('x-host-token'), room.hostToken)) {
      res.status(403).json({ error: 'Accès refusé.' });
      return;
    }
    if (room.practice) {
      res.status(403).json({ error: 'Les parties d’essai ne gardent pas de captures.' });
      return;
    }
    // Pendant la partie, ou sur l’écran des résultats qui la suit (dernière capture de la salle source).
    if (room.status !== 'in_game' && room.status !== 'ended') {
      res.status(409).json({ error: 'Aucune partie en cours.' });
      return;
    }
    if (!Buffer.isBuffer(req.body)) {
      res.status(400).json({ error: GAME_PHOTO_ERRORS['not-jpeg'] });
      return;
    }
    const result = gamePhotos.add(room.module.manifest.id, room.code, req.body);
    if ('rejected' in result) {
      const status =
        result.rejected === 'too-large' ? 413 : result.rejected === 'closed' || result.rejected === 'full' ? 409 : 400;
      res.status(status).json({ error: GAME_PHOTO_ERRORS[result.rejected] });
      return;
    }
    res.status(201).json({ count: result.count });
  });

  // Document des vues d’un jeu de code : chargé par l’iframe. Sa politique est propre (pas d’héritage de la page) :
  // seul le script de vues de la même empreinte peut s’exécuter, et aucune connexion réseau n’est permise.
  app.get('/api/code-games/:id/:sha256/view.html', (req, res) => {
    const id = String(req.params.id ?? '');
    const sha = String(req.params.sha256 ?? '');
    if (!/^[a-f0-9]{64}$/.test(sha) || codeGames.viewScript(id, sha) === undefined) {
      res.status(404).type('text/plain').send('Vues introuvables.');
      return;
    }
    const scriptUrl = `/api/code-games/${encodeURIComponent(id)}/${sha}/views.js`;
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader(
      'Content-Security-Policy',
      // frame-src : seul le lecteur YouTube (sans script) peut être intégré, pour les jeux qui montrent une vidéo.
      "default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; media-src data: blob:; connect-src 'none'; frame-src https://www.youtube-nocookie.com https://www.youtube.com; base-uri 'none'; form-action 'none'; frame-ancestors 'self'",
    );
    // Lecture automatique autorisée pour les cadres de cette vue (lecteur YouTube). Le micro n'est pas accordé ici :
    // la page l'ouvre pour la vue.
    res.setHeader('Permissions-Policy', 'autoplay=*');
    // YouTube refuse les lecteurs intégrés sans référent : on envoie l'adresse complète vers un site https.
    res.setHeader('Referrer-Policy', 'no-referrer-when-downgrade');
    res
      .type('text/html; charset=utf-8')
      .send(
        `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Vue du jeu</title></head><body style="margin:0;font-family:system-ui,sans-serif"><div id="root"></div><script src="${scriptUrl}"></script></body></html>`,
      );
  });

  // Vues d’un jeu de code (iframe). Adressé par empreinte : le navigateur peut garder la réponse sans limite.
  app.get('/api/code-games/:id/:sha256/views.js', (req, res) => {
    const id = String(req.params.id ?? '');
    const script = /^[a-f0-9]{64}$/.test(String(req.params.sha256 ?? ''))
      ? codeGames.viewScript(id, String(req.params.sha256))
      : undefined;
    if (script === undefined) {
      res.status(404).type('text/plain').send('Vues introuvables.');
      return;
    }
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.type('application/javascript; charset=utf-8').send(script);
  });

  // Ressources graphiques d’un paquet installé et activé. Lecture publique : rien de privé n’est exposé.
  app.get(/^\/api\/packages\/([a-z0-9-]+)\/assets\/(.+)$/, (req, res) => {
    const id = String(req.params[0] ?? '');
    const asset = packages.asset(id, `assets/${String(req.params[1] ?? '')}`);
    if (!asset) {
      res.status(404).json({ error: 'Ressource introuvable.' });
      return;
    }
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.type(asset.contentType).send(Buffer.from(asset.bytes));
  });

  // Sons d’un jeu importé (format 4) : adresses publiques des bruitages et de la musique de partie. Vide pour un
  // jeu intégré à l’application, ou un paquet sans sons : l’écran garde alors les sons d’origine.
  app.get('/api/game-sounds/:gameId', (req, res) => {
    res.setHeader('Cache-Control', 'public, max-age=60');
    res.json(packages.gameSounds(String(req.params.gameId ?? '')));
  });

  // Erreurs du navigateur (écran de secours, erreurs de script, appels API en échec). Limité par adresse.
  const clientLogLimiter = new BatchLimiter();
  api.post('/logs/client', (req, res) => {
    const ip = req.ip ?? 'inconnue';
    if (!clientLogLimiter.allow(ip)) {
      res.status(429).json({ error: 'Trop de journaux envoyés. Patientez une minute.' });
      return;
    }
    const parsed = clientBatchSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Journal invalide.' });
      return;
    }
    recordClientEntries(logger, parsed.data.entries, ip);
    res.status(204).end();
  });

  app.use('/api', api);

  // --- Profils joueurs ------------------------------------------------------

  const bearer = (req: Request): string | undefined => {
    const header = req.headers.authorization ?? '';
    return header.startsWith('Bearer ') ? header.slice(7) : undefined;
  };

  /** Route réservée aux profils connectés : renseigne req.profileId. */
  const withProfile = (req: Request, res: Response, next: NextFunction) => {
    const profileId = profiles.authenticate(bearer(req));
    if (!profileId) {
      res.status(401).json({ error: 'Connexion au profil requise.' });
      return;
    }
    (req as Request & { profileId: string }).profileId = profileId;
    next();
  };
  const profileOf = (req: Request) => (req as Request & { profileId: string }).profileId;

  /**
   * Envoie un fichier en mémoire, avec les plages d’octets (Safari ne lance pas un son sans elles).
   */
  const sendBytes = (req: Request, res: Response, mime: string, data: Buffer) => {
    res.setHeader('Content-Type', mime);
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? '');
    if (!range) {
      res.setHeader('Content-Length', data.length);
      res.end(data);
      return;
    }
    const size = data.length;
    const start = range[1] === '' ? Math.max(0, size - Number(range[2])) : Number(range[1]);
    const end = range[1] === '' || range[2] === '' ? size - 1 : Math.min(Number(range[2]), size - 1);
    if (!Number.isFinite(start) || start > end || start >= size) {
      res.setHeader('Content-Range', `bytes */${size}`);
      res.status(416).end();
      return;
    }
    res.status(206);
    res.setHeader('Content-Range', `bytes ${start}-${end}/${size}`);
    res.setHeader('Content-Length', end - start + 1);
    res.end(data.subarray(start, end + 1));
  };

  /** Réponse d’erreur métier, ou erreur interne. */
  const fail = (res: Response, err: unknown) => {
    if (err instanceof ProfileError || err instanceof ScenarioError) {
      res.status(err.status).json({ error: err.message });
      return;
    }
    throw err;
  };

  /**
   * Personnage à partir d’une photo de portrait. La photo n’est ni écrite sur disque, ni journalisée, ni gardée :
   * elle ne vit que le temps de la requête. Ordre : consentement, session, limiteurs, taille, type réel, analyse.
   */
  const portraitFail = (res: Response, status: number, code: PortraitErrorCode, error: string) => {
    res.setHeader('Cache-Control', 'no-store');
    res.status(status).json({ error, code });
  };
  const portraitJson = express.json({ limit: PORTRAIT_BODY_LIMIT });
  const portraitBody = (req: Request, res: Response, next: NextFunction) => {
    portraitJson(req, res, (err?: unknown) => {
      if (!err) return next();
      // Aucun écho du contenu reçu.
      const status = (err as { status?: unknown })?.status;
      if (status === 413) {
        return portraitFail(res, 413, 'too_large', 'Cette photo est trop lourde. Essayez-en une plus petite.');
      }
      return portraitFail(res, 400, 'bad_type', 'Demande invalide.');
    });
  };
  const portraitAuth = (req: Request, res: Response, next: NextFunction) => {
    const body = req.body as { consent?: unknown } | undefined;
    if (body?.consent !== true) {
      return portraitFail(res, 400, 'consent_required', 'Votre accord est nécessaire pour analyser la photo.');
    }
    const profileId = profiles.authenticate(bearer(req));
    if (!profileId) return portraitFail(res, 401, 'unauthorized', 'Connexion au profil requise.');
    (req as Request & { profileId: string }).profileId = profileId;
    next();
  };

  app.post(PORTRAIT_ROUTE, portraitBody, portraitAuth, async (req, res) => {
    const guard = deps.portrait;
    const analyzer = guard?.settings.analyzer;
    if (!guard || !analyzer || !guard.available) {
      return portraitFail(res, 503, 'unavailable', 'La création à partir d’une photo n’est pas disponible.');
    }
    if (!guard.admit(profileOf(req), req.ip ?? 'inconnue')) {
      return portraitFail(res, 429, 'rate_limited', 'Trop d’essais. Réessayez dans quelques minutes.');
    }
    const parsed = portraitRequestSchema.safeParse(req.body);
    const rawImage = (req.body as { image?: unknown } | undefined)?.image;
    // Trop long pour le schéma : c’est une photo trop lourde, pas une demande mal formée.
    if (!parsed.success) {
      if (typeof rawImage === 'string' && rawImage.length > Math.ceil((PORTRAIT_MAX_BYTES * 4) / 3) + 200) {
        return portraitFail(res, 413, 'too_large', 'Cette photo est trop lourde. Essayez-en une plus petite.');
      }
      return portraitFail(res, 415, 'bad_type', 'Photo non reconnue. Utilisez une image JPEG, PNG ou WebP.');
    }
    const match = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/]+={0,2})$/.exec(parsed.data.image);
    if (!match) {
      return portraitFail(res, 415, 'bad_type', 'Photo non reconnue. Utilisez une image JPEG, PNG ou WebP.');
    }
    const [, announced = '', encoded = ''] = match;
    const padding = encoded.endsWith('==') ? 2 : encoded.endsWith('=') ? 1 : 0;
    if (Math.floor((encoded.length * 3) / 4) - padding > PORTRAIT_MAX_BYTES) {
      return portraitFail(res, 413, 'too_large', 'Cette photo est trop lourde. Essayez-en une plus petite.');
    }
    const image: { bytes: Buffer; mime: string } = { bytes: Buffer.from(encoded, 'base64'), mime: announced };
    try {
      const real = sniffPortrait(image.bytes);
      if (real === null || real !== announced) {
        return portraitFail(res, 415, 'bad_type', 'Photo non reconnue. Utilisez une image JPEG, PNG ou WebP.');
      }
      if (!guard.reserveDaily()) {
        return portraitFail(res, 503, 'unavailable', 'La limite d’analyses du jour est atteinte. Revenez demain.');
      }
      const started = Date.now();
      const abort = new AbortController();
      res.on('close', () => {
        if (!res.writableEnded) abort.abort();
      });
      try {
        const traits = await analyzer.analyze(image, abort.signal);
        const ms = Date.now() - started;
        if (traits.faces === 0) {
          logger.info({ event: 'portrait.analyse', outcome: 'refuse', ms }, 'Portrait analysé');
          return portraitFail(
            res,
            422,
            'no_face',
            'Nous ne voyons pas de visage sur cette photo. Essayez avec une photo de face, bien éclairée.',
          );
        }
        if (traits.faces > 1) {
          logger.info({ event: 'portrait.analyse', outcome: 'refuse', ms }, 'Portrait analysé');
          return portraitFail(
            res,
            422,
            'several_faces',
            'Plusieurs visages sont visibles. Choisissez une photo où vous êtes seul(e).',
          );
        }
        logger.info({ event: 'portrait.analyse', outcome: 'ok', ms }, 'Portrait analysé');
        res.setHeader('Cache-Control', 'no-store');
        res.json({ character: traitsToCharacter(traits, null) });
      } catch (err) {
        if (!(err instanceof PortraitProviderError)) throw err;
        // Ni le message du fournisseur ni la photo ne sont journalisés.
        logger.warn({ event: 'portrait.analyse', outcome: 'erreur', ms: Date.now() - started }, 'Portrait en échec');
        return portraitFail(res, 502, 'provider_error', 'L’analyse a échoué. Réessayez dans un instant.');
      }
    } finally {
      // Rien à libérer explicitement : le tampon n’est référencé que par cette requête.
    }
  });

  const profileRoutes = express.Router();

  /**
   * L’appareil est reconnu par un cookie, en plus du jeton gardé par la page : Safari efface le second après quelques
   * jours sans visite, pas le premier. Un navigateur ne donne jamais l’adresse MAC.
   */
  const reconnaitre = (res: Response, token: string) =>
    res.cookie(PROFILE_COOKIE, token, {
      httpOnly: true,
      sameSite: 'strict',
      secure: config.secureCookies,
      maxAge: SESSION_TTL_MS,
      path: PROFILE_COOKIE_PATH,
    });
  const oublier = (res: Response) => res.clearCookie(PROFILE_COOKIE, { path: PROFILE_COOKIE_PATH });

  profileRoutes.post('/appareil', (req, res) => {
    const token = readCookie(req.headers.cookie, PROFILE_COOKIE);
    const id = profiles.authenticate(token);
    res.setHeader('Cache-Control', 'no-store');
    if (!token || !id) return void res.json({ profile: null });
    reconnaitre(res, token);
    res.json({ token, profile: profiles.view(id) });
  });
  profileRoutes.delete('/appareil', (_req, res) => {
    oublier(res);
    res.json({ ok: true });
  });

  profileRoutes.post('/retrouver', async (req, res) => {
    const parsed = profileFindSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Nom et code requis.' });
      return;
    }
    // Un code est court : les essais sont comptés par nom, quelle que soit l’adresse, et par adresse.
    const cles = [`nom:${parsed.data.displayName.toLocaleLowerCase('fr')}`, `ip:${req.ip ?? 'inconnue'}`];
    if (!cles.every((c) => findLimiter.allow(c))) {
      res.status(429).json({ error: 'Trop d’essais. Réessayez dans un quart d’heure.' });
      return;
    }
    cles.forEach((c) => findLimiter.hit(c));
    try {
      const result = await profiles.find(parsed.data.displayName, parsed.data.code);
      cles.forEach((c) => findLimiter.reset(c));
      reconnaitre(res, result.token);
      res.json(result);
    } catch (err) {
      fail(res, err);
    }
  });

  profileRoutes.post('/register', async (req, res) => {
    const ip = req.ip ?? 'inconnue';
    if (!registerLimiter.allow(ip)) {
      res.status(429).json({ error: 'Trop de créations de profil. Réessayez dans quelques minutes.' });
      return;
    }
    const parsed = registerSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Données invalides.' });
      return;
    }
    try {
      const result = await profiles.register(parsed.data);
      registerLimiter.hit(ip);
      reconnaitre(res, result.token);
      res.status(201).json(result);
    } catch (err) {
      fail(res, err);
    }
  });

  profileRoutes.post('/login', async (req, res) => {
    const ip = req.ip ?? 'inconnue';
    if (!profileLimiter.allow(ip)) {
      res.status(429).json({ error: 'Trop de tentatives. Réessayez dans quelques minutes.' });
      return;
    }
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Identifiant et mot de passe requis.' });
      return;
    }
    // Comptée avant la vérification asynchrone (voir la connexion administrateur), remise à zéro en cas de succès.
    profileLimiter.hit(ip);
    try {
      const result = await profiles.login(parsed.data.username, parsed.data.password);
      profileLimiter.reset(ip);
      reconnaitre(res, result.token);
      res.json(result);
    } catch (err) {
      fail(res, err);
    }
  });

  profileRoutes.post('/logout', (req, res) => {
    const token = bearer(req);
    if (token) profiles.logout(token);
    oublier(res);
    res.json({ ok: true });
  });

  profileRoutes.get('/me', withProfile, (req, res) => {
    reconnaitre(res, bearer(req)!);
    res.json({ profile: profiles.view(profileOf(req)) });
  });

  profileRoutes.put('/me', withProfile, async (req, res) => {
    const parsed = profileUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Données invalides.' });
      return;
    }
    const {
      displayName,
      avatarHue,
      avatarEmoji,
      avatarImage,
      avatarShared,
      avatarCharacter,
      soundVolume,
      buzzer,
      album: accord,
      code,
    } = parsed.data;
    if (avatarCharacter?.pack && !characterPacks.exists(avatarCharacter.pack)) {
      res.status(400).json({ error: 'Ce personnage n’existe plus. Choisissez-en un autre.' });
      return;
    }
    if (
      avatarCharacter?.look &&
      (!avatarCharacter.pack || !characterPacks.lookExists(avatarCharacter.pack, avatarCharacter.look))
    ) {
      res.status(400).json({ error: 'Ce look n’existe plus. Choisissez-en un autre.' });
      return;
    }
    const profileId = profileOf(req);
    try {
      profiles.update(profileId, {
        displayName,
        avatarHue,
        avatarEmoji,
        avatarImage,
        avatarShared,
        avatarCharacter,
        soundVolume,
        buzzer,
        album: accord,
      });
      if (code !== undefined) await profiles.setCode(profileId, code);
    } catch (err) {
      return fail(res, err);
    }
    // Une salle en cours montre tout de suite le nouvel état (une photo retirée disparaît aussitôt).
    const inRooms = profiles.playerProfile(profileId);
    if (inRooms) manager.refreshProfile(profileId, inRooms.avatar, inRooms.buzzer);
    res.json({ profile: profiles.view(profileId) });
  });

  profileRoutes.put('/me/password', withProfile, async (req, res) => {
    const parsed = passwordChangeSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Données invalides.' });
      return;
    }
    try {
      await profiles.changePassword(profileOf(req), parsed.data.current, parsed.data.next);
      // Les autres appareils sont déconnectés ; celui-ci reçoit une nouvelle session.
      res.json({ token: profiles.renewSession(profileOf(req)) });
    } catch (err) {
      fail(res, err);
    }
  });

  profileRoutes.delete('/me', withProfile, (req, res) => {
    const id = profileOf(req);
    deps.album?.oublier(id);
    profiles.delete(id);
    scenarios.reload();
    boumBank.anonymizeAuthor(id);
    oublier(res);
    res.json({ ok: true });
  });

  /* Historique des parties, et souvenirs gardés avec l’accord de leur auteur. */
  profileRoutes.get('/me/historique', withProfile, (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({ parties: deps.album?.historique(profileOf(req)) ?? [] });
  });
  profileRoutes.delete('/me/souvenirs', withProfile, (req, res) => {
    res.json({ effaces: deps.album?.supprimer(profileOf(req)) ?? 0 });
  });
  profileRoutes.delete('/me/souvenirs/:id', withProfile, (req, res) => {
    if (!deps.album?.supprimer(profileOf(req), String(req.params.id))) {
      res.status(404).json({ error: 'Ce souvenir n’existe plus.' });
      return;
    }
    res.json({ ok: true });
  });

  /* Propositions de cartes BOUM ! : un joueur inscrit propose, l’administrateur valide. */
  const boumProposalBody = z.object({
    type: z.string().max(40),
    level: z.string().max(10),
    text: z.string().max(400),
    answer: z.string().max(200).nullable().optional(),
    certified: z.boolean().optional(),
  });

  profileRoutes.get('/me/boum-proposals', withProfile, (req, res) => {
    res.json({
      proposals: boumBank.myProposals(profileOf(req)),
      limits: { pending: PROPOSAL_MAX_PENDING, perDay: PROPOSAL_MAX_PER_DAY },
    });
  });

  profileRoutes.post('/me/boum-proposals', withProfile, (req, res) => {
    const parsed = boumProposalBody.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ error: 'Proposition invalide.' });
      return;
    }
    const id = profileOf(req);
    const profile = profiles.view(id);
    const result = boumBank.propose(parsed.data, { id, name: profile?.displayName ?? 'Joueur' });
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.status(201).json({ proposal: result.value });
  });

  /* Voix de profil (5 au maximum). L’envoi est lu brut : le son n’est jamais interprété comme du JSON. */
  profileRoutes.get('/me/voices', withProfile, (req, res) => {
    res.setHeader('Cache-Control', 'no-cache');
    res.json({ voices: profiles.voices(profileOf(req)) });
  });

  profileRoutes.post(
    '/me/voices',
    withProfile,
    express.raw({ type: () => true, limit: VOICE_MAX_BYTES }),
    (req, res) => {
      const name = voiceNameSchema.safeParse(typeof req.query.name === 'string' ? req.query.name : '');
      if (!name.success) {
        res.status(400).json({ error: name.error.issues[0]?.message ?? 'Nom invalide.' });
        return;
      }
      const data = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
      try {
        res.status(201).json({ voice: profiles.addVoice(profileOf(req), name.data, data) });
      } catch (err) {
        fail(res, err);
      }
    },
  );

  profileRoutes.put('/me/voices/:id', withProfile, (req, res) => {
    const name = voiceNameSchema.safeParse((req.body as { name?: unknown } | undefined)?.name);
    if (!name.success) {
      res.status(400).json({ error: name.error.issues[0]?.message ?? 'Nom invalide.' });
      return;
    }
    try {
      res.json({ voice: profiles.renameVoice(profileOf(req), String(req.params.id ?? ''), name.data) });
    } catch (err) {
      fail(res, err);
    }
  });

  profileRoutes.delete('/me/voices/:id', withProfile, (req, res) => {
    try {
      profiles.deleteVoice(profileOf(req), String(req.params.id ?? ''));
      res.json({ ok: true });
    } catch (err) {
      fail(res, err);
    }
  });

  /* Jeux créés par ce profil. Chaque route ne touche que les siens : un jeu d’un autre profil répond 404. */
  const jeux = (action: (req: Request, id: string) => unknown, status = 200) =>
    [
      withProfile,
      (req: Request, res: Response) => {
        try {
          res.status(status).json(action(req, String(req.params.id ?? '')) ?? { ok: true });
        } catch (err) {
          fail(res, err);
        }
      },
    ] as const;
  profileRoutes.get('/me/jeux', ...jeux((req) => ({ jeux: scenarios.lister(profileOf(req)) })));
  profileRoutes.post('/me/jeux', ...jeux((req) => scenarios.creer(profileOf(req), req.body), 201));
  profileRoutes.post('/me/jeux/import', ...jeux((req) => scenarios.importer(profileOf(req), req.body), 201));
  profileRoutes.get('/me/jeux/:id', ...jeux((req, id) => scenarios.voir(profileOf(req), id)));
  profileRoutes.put('/me/jeux/:id', ...jeux((req, id) => scenarios.enregistrer(profileOf(req), id, req.body)));
  profileRoutes.delete('/me/jeux/:id', ...jeux((req, id) => scenarios.supprimer(profileOf(req), id)));
  profileRoutes.post('/me/jeux/:id/publier', ...jeux((req, id) => scenarios.publier(profileOf(req), id)));
  profileRoutes.post('/me/jeux/:id/retirer', ...jeux((req, id) => scenarios.retirer(profileOf(req), id)));
  profileRoutes.post('/me/jeux/:id/dupliquer', ...jeux((req, id) => scenarios.dupliquer(profileOf(req), id), 201));
  profileRoutes.get('/me/jeux/:id/export', ...jeux((req, id) => scenarios.exporter(profileOf(req), id)));

  api.use('/profiles', profileRoutes);

  /** Packs de personnages (sprites) : liste publique et planches PNG. Revalidées à chaque chargement. */
  api.get('/character-packs', (_req, res) => {
    res.json({ packs: characterPacks.list() });
  });

  api.get('/character-packs/:id/looks/:look/atlas/:file', (req, res) => {
    const match = /^(visages|poses|marche)\.png$/.exec(req.params.file ?? '');
    const data = match ? characterPacks.atlasFile(req.params.id ?? '', req.params.look ?? '', match[1] ?? '') : null;
    if (!data) {
      res.status(404).json({ error: 'Planche introuvable.' });
      return;
    }
    res.setHeader('Content-Type', 'image/png');
    res.setHeader('Cache-Control', 'no-cache');
    res.send(data);
  });

  /** Image de profil : servie à part pour ne pas alourdir les vues de salle. */
  /** Fichiers de la médiathèque (audio, vidéo, image). Identifiants aléatoires : contenu immuable. */
  api.get('/assets/:id', (req, res) => {
    const asset = assets.get(req.params.id ?? '');
    if (!asset) {
      res.status(404).json({ error: 'Fichier introuvable.' });
      return;
    }
    res.setHeader('Content-Type', asset.mime);
    res.setHeader('Cache-Control', 'public, max-age=86400, immutable');
    res.sendFile(assets.filePath(asset.id), (err) => {
      if (err && !res.headersSent) res.status(404).json({ error: 'Fichier introuvable.' });
    });
  });

  /** Un lecteur vidéo demande le fichier par morceaux. Safari, sur iPhone, refuse de lire sans cela. */
  const envoyerPlage = (req: Request, res: Response, data: Buffer) => {
    res.setHeader('Accept-Ranges', 'bytes');
    const plages = req.range(data.length);
    if (plages === -1) {
      res.setHeader('Content-Range', `bytes */${data.length}`);
      res.status(416).end();
      return;
    }
    const plage = Array.isArray(plages) && plages.type === 'bytes' ? plages[0] : undefined;
    if (!plage) {
      res.end(data);
      return;
    }
    res.status(206).setHeader('Content-Range', `bytes ${plage.start}-${plage.end}/${data.length}`);
    res.end(data.subarray(plage.start, plage.end + 1));
  };

  /** Extrait d’une chanson du karaoké. Seul un extrait déjà choisi dans une partie est servi. */
  api.get('/karaoke/extraits/:id', async (req, res) => {
    const id = req.params.id ?? '';
    const fichier = /^\d{1,15}$/.test(id) ? await deps.extraits?.contenu(id) : null;
    if (!fichier) {
      res.status(404).json({ error: 'Extrait introuvable.' });
      return;
    }
    const { data, type } = fichier;
    res.setHeader('Content-Type', type);
    res.setHeader('Cache-Control', 'private, max-age=3600');
    envoyerPlage(req, res, data);
  });

  /** Ce que les clés de l’administration permettent : les écrans n’affichent que les boutons utiles. */
  api.get('/medias', (_req, res) => {
    res.json({ gif: deps.medias?.disponible('klipy') ?? false, voix: deps.medias?.disponible('elevenlabs') ?? false });
  });

  const envoyerMedia = (req: Request, res: Response, fichier: FichierWeb | null | undefined) => {
    if (!fichier) {
      res.status(404).json({ error: 'Fichier introuvable.' });
      return;
    }
    res.setHeader('Content-Type', fichier.type);
    res.setHeader('Cache-Control', 'private, max-age=86400');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    envoyerPlage(req, res, fichier.data);
  };
  /** Fichier choisi par un jeu. Un identifiant inconnu ne déclenche aucun téléchargement. */
  api.get('/medias/:id', async (req, res) => {
    const id = req.params.id ?? '';
    envoyerMedia(req, res, /^[a-f0-9]{24}$/.test(id) ? await deps.medias?.contenu(id) : null);
  });
  /** Phrase du présentateur, prise dans une liste fermée : le quota de voix ne peut pas être détourné. */
  api.get('/annonces/:moment/:numero', async (req, res) => {
    const phrases = Object.hasOwn(ANNONCES, req.params.moment ?? '')
      ? ANNONCES[req.params.moment as MomentAnnonce]
      : undefined;
    const texte = phrases?.[Number(req.params.numero)];
    envoyerMedia(req, res, texte ? await deps.medias?.dire(texte) : null);
  });
  /** Vrai son d’une image de Bruits de bouche, pris dans une liste fermée lui aussi. */
  api.get('/vrais-bruits/:nom', async (req, res) => {
    envoyerMedia(req, res, await deps.medias?.vraiBruit(req.params.nom ?? ''));
  });

  /** Images générées par IA : identifiants aléatoires, contenu immuable. */
  api.get('/ai-images/:id', (req, res) => {
    const id = req.params.id ?? '';
    const image = GAME_IMAGE_ID.test(id) ? deps.imageLibrary?.data(id) : null;
    if (!image) {
      res.status(404).json({ error: 'Image introuvable.' });
      return;
    }
    res.setHeader('Content-Type', image.mime);
    res.setHeader('Cache-Control', 'public, max-age=86400, immutable');
    res.send(image.bytes);
  });

  /** Fonds d’écran affichés sur chaque écran (adresses des images de la médiathèque, ou null). */
  api.get('/screen-backgrounds', (_req, res) => {
    res.setHeader('Cache-Control', 'no-cache');
    res.json({ backgrounds: resolveBackgrounds(store.getScreenBackgrounds()) });
  });

  /** Musiques de menu et bruitages : adresses publiques des seuls fichiers audio encore présents. */
  api.get('/sound-settings', (_req, res) => {
    res.setHeader('Cache-Control', 'no-cache');
    res.json({ sounds: resolveSounds(store.getSoundSettings()) });
  });

  /** Mode test : affiché sur les écrans et les téléphones. Aucun secret. */
  api.get('/test-mode', (_req, res) => {
    res.setHeader('Cache-Control', 'no-cache');
    res.json({ mode: store.getTestMode() });
  });

  api.get('/avatars/:id', (req, res) => {
    const image = profiles.avatarImage(req.params.id ?? '');
    if (!image) {
      res.status(404).end();
      return;
    }
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.type(image.mime).send(image.data);
  });

  /** Voix de profil jouée sur l’écran principal : publique (les écrans n’ont pas de compte), identifiant aléatoire. */
  api.get('/album/:id', (req, res) => {
    const id = String(req.params.id);
    const souvenir = /^[0-9a-f-]{36}$/.test(id) ? deps.album?.contenu(id) : null;
    if (!souvenir) return void res.status(404).json({ error: 'Souvenir introuvable.' });
    // Effacé, il doit disparaître : rien ne reste dans un cache partagé.
    res.setHeader('Cache-Control', 'private, no-cache');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.type(souvenir.mime).send(souvenir.data);
  });

  api.get('/voices/:id', (req, res) => {
    const voice = profiles.voiceAudio(req.params.id ?? '');
    if (!voice) {
      res.status(404).json({ error: 'Voix introuvable.' });
      return;
    }
    sendBytes(req, res, voice.mime, voice.data);
  });

  // --- Administration (authentification obligatoire) -------------------------

  const admin = express.Router();

  admin.get('/session', (req, res) => {
    res.json({ authenticated: sessions.valid(readCookie(req.headers.cookie, ADMIN_COOKIE)) });
  });

  admin.post('/login', async (req, res) => {
    const ip = req.ip ?? 'inconnue';
    if (!limiter.allow(ip)) {
      res.status(429).json({ error: 'Trop de tentatives. Réessayez dans quelques minutes.' });
      return;
    }
    // La tentative est comptée AVANT la vérification (asynchrone) : sinon une rafale de requêtes simultanées
    // passerait toutes le contrôle. Elle est remise à zéro en cas de succès.
    limiter.hit(ip);
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const stored = store.getKv('admin_password_hash') ?? '';
    const valid = password.length > 0 && (await verifyPassword(password, stored));
    if (!valid) {
      logger.warn({ event: 'admin.login.refused', ip }, 'Tentative de connexion administrateur refusée');
      res.status(401).json({ error: 'Mot de passe incorrect.' });
      return;
    }
    limiter.reset(ip);
    res.cookie(ADMIN_COOKIE, sessions.create(), {
      httpOnly: true,
      sameSite: 'strict',
      secure: config.secureCookies,
      maxAge: ADMIN_SESSION_MS,
      path: ADMIN_COOKIE_PATH,
    });
    res.json({ ok: true });
  });

  admin.post('/logout', (req, res) => {
    sessions.revoke(readCookie(req.headers.cookie, ADMIN_COOKIE));
    res.clearCookie(ADMIN_COOKIE, { path: ADMIN_COOKIE_PATH });
    res.json({ ok: true });
  });

  admin.use((req: Request, res: Response, next: NextFunction) => {
    if (!sessions.valid(readCookie(req.headers.cookie, ADMIN_COOKIE))) {
      res.status(401).json({ error: 'Authentification requise.' });
      return;
    }
    next();
  });

  // Journal des erreurs : consultation, téléchargement et vidage (administrateur seulement).
  const noJournal = (res: Response) => res.status(503).json({ error: 'Journal fichier désactivé (LOG_DIR).' });

  admin.get('/logs', (req, res) => {
    if (!journal) return noJournal(res);
    const level = typeof req.query.level === 'string' ? req.query.level : '';
    const minLevel: JournalMinLevel = level === 'all' ? 'all' : level === 'error' ? 'error' : 'warn';
    const source = req.query.source === 'client' || req.query.source === 'server' ? req.query.source : undefined;
    const text = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 200) : '';
    const limit = Number(req.query.limit) || 200;
    res.json(readJournal(journal, { minLevel, source, text: text || undefined, limit }));
  });

  admin.get('/logs/download', (_req, res) => {
    if (!journal) return noJournal(res);
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="partyhub-journal-${stamp}.jsonl"`);
    const files = journal.files();
    void (async () => {
      for (const file of files) {
        for await (const chunk of createReadStream(file)) res.write(chunk);
      }
      res.end();
    })().catch((err: unknown) => {
      logger.error({ event: 'admin.logs.download', err }, 'Téléchargement du journal interrompu');
      res.destroy();
    });
  });

  admin.delete('/logs', (_req, res) => {
    if (!journal) return noJournal(res);
    journal.clear();
    logger.info({ event: 'admin.logs.cleared' }, 'Journal vidé par l’administrateur');
    res.json({ ok: true });
  });

  admin.get('/overview', (_req, res) => {
    res.json({
      settings: store.getSettings(),
      games: catalog(store, true),
      rooms: manager.all().map((r) => r.summary()),
      stats: store.stats(),
      profiles: profiles.count(),
      uptimeSec: Math.round(process.uptime()),
    });
  });

  admin.put('/notices/:id', (req, res) => {
    const id = req.params.id ?? '';
    if (!resolveGame(id)) {
      res.status(404).json({ error: 'Jeu inconnu.' });
      return;
    }
    const parsed = noticeSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Notice invalide.' });
      return;
    }
    store.setNoticeOverride(id, JSON.stringify(parsed.data));
    res.json({ ok: true, openRooms: openRoomsOf(id) });
  });

  /**
   * Nombre de salles ouvertes d’un jeu. Une modification ne s’applique qu’aux salles créées
   * après elle : l’administration le signale.
   */
  const openRoomsOf = (gameId: string): number =>
    manager.all().filter((r) => {
      const summary = r.summary();
      return summary.gameId === gameId && summary.status !== 'ended';
    }).length;

  /** Nom, icône et description d’un jeu intégré : surcharge de l’administration. */
  admin.put('/game-details/:id', (req, res) => {
    const id = req.params.id ?? '';
    const game = resolveGame(id);
    const origin = originOf(id);
    if (!game || (origin !== 'builtin' && origin !== 'package')) {
      res.status(404).json({
        error:
          'Nom, icône et description se modifient ici pour les jeux intégrés et les paquets importés. Les autres se modifient dans leur éditeur.',
      });
      return;
    }
    const parsed = gameDetailsSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Informations invalides.' });
      return;
    }
    store.setDetailsOverride(id, JSON.stringify(parsed.data));
    res.json({ ok: true, openRooms: openRoomsOf(id) });
  });

  /** Retour au nom, à l’icône et à la description d’origine. */
  admin.delete('/game-details/:id', (req, res) => {
    store.clearDetailsOverride(req.params.id ?? '');
    res.json({ ok: true });
  });

  /**
   * Réglages par défaut d’un jeu, quelle que soit son origine. Ils valent pour les nouvelles
   * salles ; les salles déjà ouvertes gardent leurs réglages.
   */
  admin.put('/games/:id/settings', (req, res) => {
    const id = req.params.id ?? '';
    const game = resolveGame(id);
    if (!game) {
      res.status(404).json({ error: 'Jeu inconnu.' });
      return;
    }
    const raw = req.body?.settings;
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      res.status(400).json({ error: 'Réglages attendus : un objet « settings ».' });
      return;
    }
    const parsed = game.settingsSchema.safeParse(raw);
    if (!parsed.success) {
      res.status(400).json({ error: settingsIssueMessage(parsed.error) });
      return;
    }
    store.setSettingsOverride(id, JSON.stringify(parsed.data));
    res.json({ ok: true, settings: parsed.data });
  });

  /** Retour aux réglages par défaut définis dans le code du jeu (ou la version importée). */
  admin.delete('/games/:id/settings', (req, res) => {
    const id = req.params.id ?? '';
    const game = resolveGame(id);
    if (!game) {
      res.status(404).json({ error: 'Jeu inconnu.' });
      return;
    }
    store.clearSettingsOverride(id);
    res.json({ ok: true, settings: game.defaultSettings });
  });

  /** Retour à la notice d’origine, définie dans le code du jeu. */
  admin.delete('/notices/:id', (req, res) => {
    store.clearNoticeOverride(req.params.id ?? '');
    res.json({ ok: true });
  });

  /** Jeux de cartes personnalisés : liste, création, modification et suppression. */
  admin.get('/card-games', (_req, res) => {
    res.json({ games: cardGames.list() });
  });

  admin.post('/card-games', (req, res) => {
    const result = cardGames.save(null, req.body);
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.status(201).json({ ok: true, id: result.id });
  });

  admin.put('/card-games/:id', (req, res) => {
    const id = req.params.id ?? '';
    const result = cardGames.save(id, req.body);
    if (!result.ok) {
      res.status(result.error === 'Jeu inconnu.' ? 404 : 400).json({ error: result.error });
      return;
    }
    res.json({ ok: true, id: result.id });
  });

  admin.delete('/card-games/:id', (req, res) => {
    const id = req.params.id ?? '';
    if (!cardGames.remove(id)) {
      res.status(404).json({ error: 'Jeu inconnu.' });
      return;
    }
    // Les salles qui jouent ce jeu sont fermées : aucune partie ne reste bloquée.
    const closed = manager.closeWhere((r) => r.module.manifest.id === id, 'admin');
    res.json({ ok: true, closedRooms: closed });
  });

  admin.post('/card-games/:id/duplicate', (req, res) => {
    const result = cardGames.duplicate(req.params.id ?? '');
    if (!result.ok) {
      res.status(result.error === 'Jeu inconnu.' ? 404 : 400).json({ error: result.error });
      return;
    }
    res.status(201).json({ ok: true, id: result.id });
  });

  /** Jeux de plateau personnalisés : liste, création, modification, copie et suppression. */
  admin.get('/board-games', (_req, res) => {
    res.json({ games: boardGames.list() });
  });

  admin.post('/board-games', (req, res) => {
    const result = boardGames.save(null, req.body);
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.status(201).json({ ok: true, id: result.id });
  });

  admin.put('/board-games/:id', (req, res) => {
    const id = req.params.id ?? '';
    const result = boardGames.save(id, req.body);
    if (!result.ok) {
      res.status(result.error === 'Jeu inconnu.' ? 404 : 400).json({ error: result.error });
      return;
    }
    res.json({ ok: true, id: result.id });
  });

  admin.delete('/board-games/:id', (req, res) => {
    const id = req.params.id ?? '';
    if (!boardGames.remove(id)) {
      res.status(404).json({ error: 'Jeu inconnu.' });
      return;
    }
    // Les salles qui jouent ce plateau sont fermées : aucune partie ne reste bloquée.
    const closed = manager.closeWhere((r) => r.module.manifest.id === id, 'admin');
    res.json({ ok: true, closedRooms: closed });
  });

  admin.post('/board-games/:id/duplicate', (req, res) => {
    const result = boardGames.duplicate(req.params.id ?? '');
    if (!result.ok) {
      res.status(result.error === 'Jeu inconnu.' ? 404 : 400).json({ error: result.error });
      return;
    }
    res.status(201).json({ ok: true, id: result.id });
  });

  /** Sources GitHub : ajout (avec première vérification), réglages, vérification et suppression. */
  admin.get('/package-sources', (_req, res) => {
    res.json({ sources: packageSources.list(), tokenConfigured: packageSources.tokenConfigured });
  });

  admin.post('/package-sources', async (req, res) => {
    const added = packageSources.add(req.body);
    if (!added.ok) {
      res.status(400).json({ error: added.error });
      return;
    }
    const outcome = await packageSources.check(added.id);
    res.status(201).json({ ok: true, id: added.id, outcome });
  });

  admin.put('/package-sources/:id', (req, res) => {
    const result = packageSources.update(req.params.id ?? '', req.body);
    if (!result.ok) {
      res.status(result.notFound ? 404 : 400).json({ error: result.error });
      return;
    }
    res.json({ ok: true });
  });

  admin.post('/package-sources/check-all', async (_req, res) => {
    const results = await packageSources.checkAll(false);
    res.json({ results });
  });

  admin.post('/package-sources/:id/check', async (req, res) => {
    const id = req.params.id ?? '';
    const outcome = await packageSources.check(id);
    if (!outcome.ok && outcome.error === 'Source inconnue.') {
      res.status(404).json({ error: outcome.error });
      return;
    }
    res.json({ outcome });
  });

  admin.delete('/package-sources/:id', (req, res) => {
    if (!packageSources.remove(req.params.id ?? '')) {
      res.status(404).json({ error: 'Source inconnue.' });
      return;
    }
    res.json({ ok: true });
  });

  /**
   * Magasin : installation, mise à jour et suppression réservées à l’administrateur. La liste et les couvertures sont
   * publiques (routes ci-dessous). Une actualisation manuelle est limitée à une par heure.
   */
  admin.post('/store/refresh', async (_req, res) => {
    res.json(await gameStore.catalog(true));
  });

  admin.put('/store/repo', (req, res) => {
    const result = gameStore.setRepo((req.body as { repo?: unknown } | undefined)?.repo);
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.json({ ok: true, repo: result.repo });
  });

  admin.post('/store/games/:id/install', async (req, res) => {
    res.json({ outcome: await gameStore.install(req.params.id ?? '') });
  });

  admin.post('/store/games/:id/update', async (req, res) => {
    res.json({ outcome: await gameStore.update(req.params.id ?? '') });
  });

  admin.delete('/store/games/:id', (req, res) => {
    const result = gameStore.uninstall(req.params.id ?? '', (gameId) =>
      manager.closeWhere((room) => room.module.manifest.id === gameId, 'admin'),
    );
    if (!result.ok) {
      res.status(result.notFound ? 404 : 400).json({ error: result.error });
      return;
    }
    res.json({ ok: true, closedRooms: result.closedRooms });
  });

  /** Couverture d’un jeu du magasin, lue sur disque. Jamais un fichier qui n’est pas une image. */
  api.get('/store/games/:id/cover', async (req, res) => {
    const image = await gameStore.cover(req.params.id ?? '');
    if (!image) {
      res.status(404).end();
      return;
    }
    res.setHeader('Content-Type', image.contentType);
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.end(Buffer.from(image.bytes));
  });

  /** Catalogue du magasin : lu dans l’instantané quotidien, sans appel à GitHub à chaque visite. */
  api.get('/store', async (_req, res) => {
    res.json(await gameStore.catalog(false));
  });

  /** Paquets .phgame : liste, envoi du fichier brut, activation et suppression. */
  admin.get('/packages', (_req, res) => {
    res.json({ packages: packages.list() });
  });

  /** Packs de personnages : import d’un zip (accord de la personne représentée obligatoire) et suppression. */
  admin.post('/character-packs', express.raw({ type: () => true, limit: '9mb' }), (req, res) => {
    const body = req.body as unknown;
    if (!Buffer.isBuffer(body) || body.length === 0) {
      res.status(400).json({ error: 'Aucun fichier reçu.' });
      return;
    }
    const query = req.query as Record<string, unknown>;
    const text = (value: unknown) => (typeof value === 'string' ? value : '');
    const packId = text(query.pack).trim();
    const result = characterPacks.install(body, {
      name: text(query.nom),
      packId: packId || null,
      lookName: text(query.look),
      consent: query.confirme === '1',
    });
    if (!result.ok) {
      res.status(result.status).json({ error: result.error, issues: result.issues ?? [] });
      return;
    }
    res.status(201).json({ ok: true, pack: result.pack, look: result.look, createdPack: result.createdPack });
  });

  admin.delete('/character-packs/:id/looks/:look', (req, res) => {
    const result = characterPacks.removeLook(req.params.id ?? '', req.params.look ?? '');
    if (!result.ok) {
      res.status(404).json({ error: 'Look inconnu.' });
      return;
    }
    res.json({ ok: true, removedPack: result.removedPack });
  });

  admin.delete('/character-packs/:id', (req, res) => {
    if (!characterPacks.remove(req.params.id ?? '')) {
      res.status(404).json({ error: 'Personnage inconnu.' });
      return;
    }
    res.json({ ok: true });
  });

  admin.post('/packages', express.raw({ type: () => true, limit: '16mb' }), async (req, res) => {
    const body = req.body as unknown;
    if (!Buffer.isBuffer(body) || body.length === 0) {
      res.status(400).json({ error: 'Aucun fichier reçu.' });
      return;
    }
    if (peekPackageKind(body) === 'code') {
      // Jeu de code : installé en attente de revue, il ne s’exécute qu’après approbation.
      const result = await codeGames.install(body, actorOf(req));
      if (!result.ok) {
        res.status(400).json({ error: result.error, issues: result.issues ?? [] });
        return;
      }
      res.status(result.unchanged ? 200 : 201).json({ kind: 'code', ...result });
      return;
    }
    const result = packages.install(body);
    if (!result.ok) {
      res.status(400).json({ error: result.error, issues: result.issues ?? [] });
      return;
    }
    res.status(result.unchanged ? 200 : 201).json(result);
  });

  /** Jeux de code : versions et leur état (en attente, active, remplacée, erreur). */
  admin.get('/code-games', (_req, res) => {
    res.json({ games: codeGames.list() });
  });

  /** Ce qu'il faut relire avant d'approuver : fichiers, empreintes et code exécuté. */
  admin.get('/code-games/:id/:version/review', (req, res) => {
    const review = codeGames.review(req.params.id ?? '', req.params.version ?? '');
    if ('error' in review) {
      res.status(404).json({ error: review.error });
      return;
    }
    res.json(review);
  });

  /**
   * Approbation : l'empreinte confirmée doit être celle de la version relue. Les salles qui jouaient
   * l'ancienne version active sont fermées, car elles tiendraient un runtime arrêté.
   */
  admin.post('/code-games/:id/:version/approve', async (req, res) => {
    const id = req.params.id ?? '';
    const sha256 = (req.body as { sha256?: unknown } | undefined)?.sha256;
    if (typeof sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(sha256)) {
      res.status(400).json({ error: 'Empreinte attendue : sha256 de la version relue.' });
      return;
    }
    const result = await codeGames.approve(id, req.params.version ?? '', sha256, actorOf(req));
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    const closed = manager.closeWhere((r) => r.module.manifest.id === id, 'admin');
    res.json({ ok: true, closedRooms: closed, enabled: result.enabled ?? true });
  });

  /**
   * Relit les jeux de code : une clé de confiance retirée prend effet tout de suite, et un jeu qui ne se
   * recharge plus (signature refusée, archive modifiée) sort du catalogue. Les salles des jeux arrêtés sont fermées.
   */
  admin.post('/code-games/reload', (req, res) => {
    const result = codeGames.reload(actorOf(req));
    let closedRooms = 0;
    for (const id of result.closed) {
      closedRooms += manager.closeWhere((r) => r.module.manifest.id === id, 'admin');
    }
    res.json({ ok: true, stopped: result.closed, closedRooms, active: result.active });
  });

  /** Dossier de dépôt (DATA_DIR/depot-jeux) : dernière lecture, avec l'état de chaque fichier. */
  admin.get('/code-intake', (_req, res) => {
    res.json(codeIntake.state());
  });

  /** Relecture immédiate du dossier de dépôt, y compris des fichiers déjà lus. */
  admin.post('/code-intake/scan', async (req, res) => {
    res.json(await codeIntake.scan(actorOf(req), true));
  });

  /** Jeu de code téléchargé depuis une adresse HTTPS, puis installé en attente de revue. */
  admin.post('/code-intake/url', async (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const result = await codeIntake.importUrl(typeof body.url === 'string' ? body.url : '', actorOf(req));
    if (!result.ok) {
      res.status(400).json({ error: result.error, issues: result.issues ?? [] });
      return;
    }
    res.status(result.unchanged ? 200 : 201).json({ kind: 'code', ...result });
  });

  /** Suppression d'une version ; supprimer la version active retire le jeu et ferme ses salles. */
  admin.delete('/code-games/:id/:version', (req, res) => {
    const id = req.params.id ?? '';
    const result = codeGames.remove(id, req.params.version ?? '', actorOf(req));
    if (!result.ok) {
      res.status(404).json({ error: result.error });
      return;
    }
    const closed = manager.closeWhere((r) => r.module.manifest.id === id, 'admin');
    res.json({ ok: true, closedRooms: closed });
  });

  /**
   * Éditeur des jeux de code (administrateur seulement). Un brouillon n'est jamais joué : « Signer » l'installe
   * en attente de revue, comme n'importe quel paquet signé. La clé privée n'est jamais renvoyée.
   */
  const draftRoute =
    (handler: (req: Request, res: Response) => unknown) =>
    async (req: Request, res: Response): Promise<void> => {
      try {
        await handler(req, res);
      } catch (err) {
        if (err instanceof DraftError) {
          res.status(err.status).json({ error: err.message, issues: err.issues });
          return;
        }
        throw err;
      }
    };
  const bodyText = (value: unknown) => (typeof value === 'string' ? value : '');
  const paramOf = (req: Request, name: string): string => {
    const value = req.params[name];
    return typeof value === 'string' ? value : '';
  };
  const queryPath = (req: Request) => (typeof req.query.path === 'string' ? req.query.path : '');

  admin.get(
    '/code-drafts',
    draftRoute((_req, res) => {
      res.json({ drafts: codeDrafts.list() });
    }),
  );

  admin.post(
    '/code-drafts',
    draftRoute((req, res) => {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const draft = codeDrafts.create({
        id: bodyText(body.id).trim(),
        name: bodyText(body.name).trim(),
        author: bodyText(body.author).trim(),
      });
      res.status(201).json({ draft });
    }),
  );

  admin.get(
    '/code-drafts/:id',
    draftRoute((req, res) => {
      res.json({ draft: codeDrafts.detail(paramOf(req, 'id')) });
    }),
  );

  admin.delete(
    '/code-drafts/:id',
    draftRoute((req, res) => {
      codeDrafts.remove(paramOf(req, 'id'));
      res.json({ ok: true });
    }),
  );

  admin.get(
    '/code-drafts/:id/file',
    draftRoute((req, res) => {
      res.json(codeDrafts.readFile(paramOf(req, 'id'), queryPath(req)));
    }),
  );

  // Le contenu d'un fichier peut dépasser la limite JSON globale : cette route lit son propre corps.
  admin.put(
    '/code-drafts/:id/file',
    express.json({ limit: '300kb' }),
    draftRoute((req, res) => {
      const body = (req.body ?? {}) as Record<string, unknown>;
      codeDrafts.writeFile(paramOf(req, 'id'), bodyText(body.path), bodyText(body.content));
      res.json({ ok: true });
    }),
  );

  admin.delete(
    '/code-drafts/:id/file',
    draftRoute((req, res) => {
      codeDrafts.deleteFile(paramOf(req, 'id'), queryPath(req));
      res.json({ ok: true });
    }),
  );

  /** Nom, description, version : écrits dans manifest.json et src/server.ts ensemble. */
  admin.post(
    '/code-drafts/:id/metadata',
    draftRoute((req, res) => {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const changes: { name?: string; description?: string; version?: string } = {};
      for (const field of ['name', 'description', 'version'] as const) {
        const value = body[field];
        if (typeof value === 'string') changes[field] = value.trim();
      }
      const id = paramOf(req, 'id');
      codeDrafts.setMetadata(id, changes);
      res.json({ ok: true, draft: codeDrafts.detail(id) });
    }),
  );

  /** Vérifier : construction sans signature, puis partie complète jouée par des robots. */
  admin.post(
    '/code-drafts/:id/check',
    draftRoute(async (req, res) => {
      res.json(await codeDrafts.check(paramOf(req, 'id')));
    }),
  );

  admin.post('/packages/:id/status', (req, res) => {
    const id = req.params.id ?? '';
    const enabled = (req.body as { enabled?: unknown } | undefined)?.enabled;
    if (typeof enabled !== 'boolean') {
      res.status(400).json({ error: 'Valeur attendue : enabled (vrai ou faux).' });
      return;
    }
    const record = packages.get(id);
    if (!record) {
      res.status(404).json({ error: 'Paquet inconnu.' });
      return;
    }
    packages.setEnabled(id, enabled);
    // Désactiver un paquet ferme les salles qui le jouent : aucune partie ne reste bloquée.
    const closed = enabled ? 0 : manager.closeWhere((r) => r.module.manifest.id === record.gameId, 'admin');
    res.json({ ok: true, closedRooms: closed });
  });

  admin.delete('/packages/:id', (req, res) => {
    const id = req.params.id ?? '';
    const record = packages.get(id);
    if (!record || !packages.remove(id)) {
      res.status(404).json({ error: 'Paquet inconnu.' });
      return;
    }
    const closed = manager.closeWhere((r) => r.module.manifest.id === record.gameId, 'admin');
    res.json({ ok: true, closedRooms: closed });
  });

  /** Versions d’un paquet (active et conservées) et retour arrière vers une version conservée. */
  admin.get('/packages/:id/versions', (req, res) => {
    const versions = packages.versions(req.params.id ?? '');
    if (!versions) {
      res.status(404).json({ error: 'Paquet inconnu.' });
      return;
    }
    res.json({ versions });
  });

  admin.post('/packages/:id/versions/:version/activate', (req, res) => {
    const result = packages.activate(req.params.id ?? '', req.params.version ?? '');
    if (!result.ok) {
      res.status(result.error === 'Paquet inconnu.' ? 404 : 400).json({ error: result.error });
      return;
    }
    res.json({ ok: true, version: result.version });
  });

  /** Supprime une version conservée (la version active est refusée). */
  admin.delete('/packages/:id/versions/:version', (req, res) => {
    const result = packages.removeArchivedVersion(req.params.id ?? '', req.params.version ?? '');
    if (!result.ok) {
      res.status(result.error === 'Paquet inconnu.' ? 404 : 400).json({ error: result.error });
      return;
    }
    res.json({ ok: true, version: result.version });
  });

  const copyServices: CopyServices = { packages, cardGames, boardGames, mediaGames, store };

  /** Copie modifiable d’un paquet actif : le paquet reste installé et inchangé. */
  admin.post('/packages/:id/copy', (req, res) => {
    const result = copyPackageToEditable(req.params.id ?? '', copyServices);
    if (!result.ok) {
      res.status(result.error === 'Paquet inconnu.' ? 404 : 400).json({ error: result.error });
      return;
    }
    res.status(201).json(result);
  });

  /** État des copies : modifiée ou non, mise à jour disponible dans le paquet d’origine. */
  admin.get('/package-copies', (_req, res) => {
    res.json({ copies: packageCopyStatuses(copyServices) });
  });

  /**
   * Remplace une copie par la version active de son paquet. Une copie modifiée exige
   * « force » : ses modifications sont alors perdues.
   */
  admin.post('/package-copies/:id/update', (req, res) => {
    const result = updateCopyFromPackage(req.params.id ?? '', { force: req.body?.force === true }, copyServices);
    if (!result.ok) {
      res.status(result.modified ? 409 : 400).json({ error: result.error, modified: result.modified === true });
      return;
    }
    res.json({ ok: true, version: result.version });
  });

  /** Jeux de questions médias (extraits de vidéos YouTube ou de la médiathèque). */
  admin.get('/media-games', (_req, res) => {
    res.json({ games: mediaGames.list() });
  });

  admin.post('/media-games', (req, res) => {
    const result = mediaGames.save(null, req.body);
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.status(201).json({ ok: true, id: result.id });
  });

  admin.put('/media-games/:id', (req, res) => {
    const id = req.params.id ?? '';
    const result = mediaGames.save(id, req.body);
    if (!result.ok) {
      res.status(result.error === 'Jeu inconnu.' ? 404 : 400).json({ error: result.error });
      return;
    }
    // Les salles en cours gardent la version avec laquelle elles ont démarré ; les nouvelles
    // parties prennent la modification.
    res.json({ ok: true, id: result.id });
  });

  admin.delete('/media-games/:id', (req, res) => {
    const id = req.params.id ?? '';
    if (!mediaGames.remove(id)) {
      res.status(404).json({ error: 'Jeu inconnu.' });
      return;
    }
    const closed = manager.closeWhere((r) => r.module.manifest.id === id, 'admin');
    res.json({ ok: true, closedRooms: closed });
  });

  admin.post('/media-games/:id/duplicate', (req, res) => {
    const result = mediaGames.duplicate(req.params.id ?? '');
    if (!result.ok) {
      res.status(result.error === 'Jeu inconnu.' ? 404 : 400).json({ error: result.error });
      return;
    }
    res.status(201).json({ ok: true, id: result.id });
  });

  admin.get('/media-games/:id/export', (req, res) => {
    const exported = mediaGames.exportOf(req.params.id ?? '');
    if (!exported) {
      res.status(404).json({ error: 'Jeu inconnu.' });
      return;
    }
    const slug =
      exported.definition.name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '') || 'jeu';
    res.setHeader('Content-Disposition', `attachment; filename="${slug}.partyhub.json"`);
    res.json(exported);
  });

  /** Import d’un fichier exporté. Refusé tant qu’un fichier de la médiathèque manque. */
  admin.post('/media-games/import', (req, res) => {
    const parsed = mediaGames.parseImport(req.body);
    if (!parsed.ok) {
      res.status(400).json({ error: parsed.error });
      return;
    }
    const missing = mediaGames.referenceErrors(parsed.definition);
    if (missing.length > 0) {
      res.status(400).json({
        error: `Import impossible : ${missing.length} fichier(s) manquent dans la médiathèque. Importez-les d’abord, puis réessayez. ${missing[0]}`,
      });
      return;
    }
    const result = mediaGames.save(null, parsed.definition);
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.status(201).json({ ok: true, id: result.id });
  });

  /** Export autonome : la définition et les fichiers qu’elle utilise (image du dos, police), en base64. */
  admin.get('/card-games/:id/export', (req, res) => {
    const exported = cardGames.exportOf(req.params.id ?? '');
    if (!exported) {
      res.status(404).json({ error: 'Jeu inconnu.' });
      return;
    }
    const embedded = embedCardAssets(exported.definition, assets);
    if (!embedded.ok) {
      res.status(409).json({ error: embedded.error });
      return;
    }
    const slug =
      exported.definition.name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '') || 'jeu';
    res.setHeader('Content-Disposition', `attachment; filename="${slug}.partyhub.json"`);
    res.json({ ...exported, assets: embedded.assets });
  });

  /**
   * Import : toujours un nouveau jeu. Les fichiers joints sont recréés dans la médiathèque sous de nouveaux
   * identifiants ; si le jeu n’est pas enregistré, ils sont retirés.
   */
  admin.post('/card-games/import', (req, res) => {
    const parsed = cardGames.parseImport(req.body);
    if (!parsed.ok) {
      res.status(400).json({ error: parsed.error });
      return;
    }
    const restored = restoreCardAssets(parsed.definition, parsed.assets, assets);
    if (!restored.ok) {
      res.status(400).json({ error: restored.error });
      return;
    }
    const result = cardGames.save(null, restored.definition);
    if (!result.ok) {
      for (const id of restored.created) assets.remove(id);
      res.status(400).json({ error: result.error });
      return;
    }
    res.status(201).json({ ok: true, id: result.id });
  });

  /** Sauvegardes automatiques de la base : état, liste, et sauvegarde immédiate. */
  admin.get('/db-backups', (_req, res) => {
    if (!dbBackups) {
      res.json({ enabled: false, everyHours: 0, keep: 0, backups: [] });
      return;
    }
    const { everyMs, keep, dir } = dbBackups.settings;
    res.json({
      enabled: dbBackups.enabled,
      everyHours: Math.round(everyMs / (60 * 60 * 1000)),
      keep,
      backups: listDbBackups(dir),
    });
  });

  admin.post('/db-backups', (_req, res) => {
    if (!dbBackups) {
      res.status(409).json({ error: 'Les sauvegardes de la base ne sont pas configurées.' });
      return;
    }
    const result = dbBackups.runNow();
    if (!result.ok) {
      res.status(500).json({ error: result.error });
      return;
    }
    res.status(201).json({ ok: true, name: result.name });
  });

  /** Mise à jour : version en cours, versions publiées avec leur changelog, et demande à l’hôte. */
  admin.get('/update', async (req, res) => {
    if (!update) {
      res.status(404).json({ error: 'La mise à jour n’est pas disponible sur ce serveur.' });
      return;
    }
    res.json(await update.view(req.query.refresh === '1'));
  });

  admin.post('/update', async (req, res) => {
    if (!update) {
      res.status(404).json({ error: 'La mise à jour n’est pas disponible sur ce serveur.' });
      return;
    }
    const version = typeof req.body?.version === 'string' ? req.body.version : '';
    const result = await update.request(version);
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.status(202).json({ ok: true, request: result.request });
  });

  admin.delete('/update', (_req, res) => {
    if (!update) {
      res.status(404).json({ error: 'La mise à jour n’est pas disponible sur ce serveur.' });
      return;
    }
    const result = update.cancel();
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json({ ok: true });
  });

  /** Sauvegarde complète : jeux personnalisés, textes et notices des jeux intégrés. */
  admin.get('/backup', (_req, res) => {
    const backup = buildBackup(store, cardGames, mediaGames, boardGames);
    const stamp = new Date().toISOString().slice(0, 10);
    res.setHeader('Content-Disposition', `attachment; filename="partyhub-sauvegarde-${stamp}.json"`);
    res.json(backup);
  });

  /** « remplacer » : un jeu de même nom est mis à jour au lieu d’être copié (défaut : copie). */
  const conflictMode = (query: unknown): ConflictMode => (query === 'replace' ? 'replace' : 'add');

  admin.post('/backup/import', (req, res) => {
    const result = restoreBackup(req.body, store, cardGames, mediaGames, boardGames, {
      conflict: conflictMode(req.query.conflict),
    });
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.json({ ok: true, summary: result.summary });
  });

  /** Archive complète (ZIP) : sauvegarde, fichiers de la médiathèque et paquets installés. */
  admin.get('/backup/archive', (_req, res) => {
    try {
      const bytes = buildArchive(
        buildBackup(store, cardGames, mediaGames, boardGames),
        assets,
        packages.exportAll(),
        codeGames.exportAll(),
      );
      const stamp = new Date().toISOString().slice(0, 10);
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', `attachment; filename="partyhub-sauvegarde-complete-${stamp}.zip"`);
      res.end(Buffer.from(bytes));
    } catch (err) {
      if (err instanceof ArchiveTooLargeError) {
        res.status(413).json({ error: err.message });
        return;
      }
      if (err instanceof PackageExportError) {
        res.status(500).json({ error: err.message });
        return;
      }
      throw err;
    }
  });

  admin.post(
    '/backup/archive',
    express.raw({ type: () => true, limit: ARCHIVE_MAX_BYTES + 8 * 1024 * 1024 }),
    async (req, res) => {
      const body = req.body as unknown;
      if (!Buffer.isBuffer(body) || body.length === 0) {
        res.status(400).json({ error: 'Archive vide.' });
        return;
      }
      const result = await restoreArchive(
        body,
        { store, cards: cardGames, media: mediaGames, boards: boardGames, assets, packages, codeGames },
        { conflict: conflictMode(req.query.conflict) },
      );
      if (!result.ok) {
        res.status(400).json({ error: result.error });
        return;
      }
      res.json({ ok: true, summary: result.summary });
    },
  );

  /** Médiathèque : fichiers audio, vidéo et images réutilisables par les jeux. */
  /** Jeux qui utilisent une ressource de la médiathèque : questions médias et cartes (dos, police). */
  const usersOf = (assetId: string): string[] => [
    ...mediaGames.usersOfAsset(assetId),
    ...cardGames.usersOfAsset(assetId),
    ...(Object.values(store.getScreenBackgrounds()).includes(assetId) ? ['Fonds d’écran'] : []),
    ...(soundsUse(assetId) ? ['Sons'] : []),
  ];

  const soundsUse = (assetId: string): boolean => {
    const sounds = store.getSoundSettings();
    return Object.values(sounds.music).includes(assetId) || Object.values(sounds.sfx).includes(assetId);
  };

  /** Sons : seuls les fichiers audio encore présents sont rendus publics. */
  const resolveSounds = (stored: SoundSettings) => {
    const url = (id: string | null): string | null => {
      const asset = id ? assets.get(id) : undefined;
      return asset && asset.kind === 'audio' ? `/api/assets/${asset.id}` : null;
    };
    return {
      // Rien de choisi : la musique fournie. « Silence » est un choix, à part.
      music: Object.fromEntries(
        MUSIC_SLOTS.map((slot) => {
          const chosen = stored.music[slot];
          if (chosen === MUSIC_SILENCE) return [slot, null];
          return [slot, url(chosen) ?? MUSIC_DEFAULTS[slot]];
        }),
      ),
      musicVolume: stored.musicVolume,
      sfxVolume: stored.sfxVolume,
      sfx: Object.fromEntries(SFX_NAMES.map((name) => [name, url(stored.sfx[name])])),
    };
  };

  /** Fonds d’écran : seuls les identifiants d’images encore présentes sont rendus publics. */
  const resolveBackgrounds = (stored: ScreenBackgrounds): Record<string, string | null> =>
    Object.fromEntries(
      SCREEN_KEYS.map((key) => {
        const id = stored[key];
        const asset = id ? assets.get(id) : undefined;
        return [key, asset && asset.kind === 'image' ? screenBackgroundUrl(asset.id) : null];
      }),
    );

  admin.get('/assets', (_req, res) => {
    res.json({
      assets: assets.list().map((a) => ({ ...a, usedBy: usersOf(a.id) })),
      limits: assets.limitsByKind,
    });
  });

  /**
   * Envoi d’un fichier de médiathèque, lu en flux : rien n’est gardé en mémoire.
   * En cas de refus, la réponse part d’abord, puis la connexion est coupée pour ne pas
   * lire la suite de l’envoi.
   */
  admin.post('/assets', (req, res) => {
    const rawName = typeof req.headers['x-file-name'] === 'string' ? req.headers['x-file-name'] : 'fichier';
    let name = rawName;
    try {
      name = decodeURIComponent(rawName);
    } catch {
      // Nom mal encodé : on garde la version brute.
    }
    const declared = Number(req.headers['content-length']);
    assets
      .receive(req, name, Number.isFinite(declared) ? declared : undefined)
      .then((result) => {
        if (!result.ok) {
          res.status(result.status).set('Connection', 'close').json({ error: result.error });
          res.once('finish', () => req.destroy());
          return;
        }
        res.status(201).json({ ok: true, asset: result.asset });
      })
      .catch(() => {
        if (!res.headersSent) res.status(500).json({ error: 'Enregistrement impossible.' });
      });
  });

  admin.delete('/assets/:id', (req, res) => {
    const id = req.params.id ?? '';
    if (!assets.get(id)) {
      res.status(404).json({ error: 'Fichier introuvable.' });
      return;
    }
    const users = usersOf(id);
    if (users.length > 0) {
      res.status(409).json({
        error: `Ce fichier sert encore dans : ${users.join(', ')}. Retirez-le de ces jeux avant de le supprimer.`,
      });
      return;
    }
    assets.remove(id);
    res.json({ ok: true });
  });

  admin.put('/games/:id', (req, res) => {
    const id = req.params.id;
    const enabled = req.body?.enabled;
    if (typeof enabled !== 'boolean') {
      res.status(400).json({ error: 'Valeur « enabled » attendue (true ou false).' });
      return;
    }
    if (!resolveGame(id)) {
      res.status(404).json({ error: 'Jeu inconnu.' });
      return;
    }
    store.setGameEnabled(id, enabled);
    // Désactiver un jeu ferme les salles qui le jouent : aucune partie ne reste bloquée.
    const closed = enabled ? 0 : manager.closeWhere((r) => r.module.manifest.id === id, 'admin');
    res.json({ ok: true, closedRooms: closed });
  });

  admin.get('/screen-backgrounds', (_req, res) => {
    res.json({ backgrounds: store.getScreenBackgrounds() });
  });

  admin.put('/screen-backgrounds', (req, res) => {
    const parsed = screenBackgroundsSchema.safeParse(req.body?.backgrounds);
    if (!parsed.success) {
      res.status(400).json({ error: 'Fonds d’écran invalides.' });
      return;
    }
    for (const id of Object.values(parsed.data)) {
      if (id === null || id === MUSIC_SILENCE) continue;
      const asset = assets.get(id);
      if (!asset || asset.kind !== 'image') {
        res.status(400).json({ error: 'Choisissez une image de la médiathèque.' });
        return;
      }
    }
    store.saveScreenBackgrounds(parsed.data);
    res.json({ backgrounds: parsed.data });
  });

  /* Banques de contenu de BOUM ! : édition, statuts, import (aperçu puis confirmation) et export. */

  const boumEntryBody = z.object({
    type: z.string().max(40),
    level: z.string().max(10),
    text: z.string().max(400),
    answer: z.string().max(200).nullable().optional(),
  });
  const boumStatusBody = z.object({
    ids: z.array(z.string().min(1).max(64)).min(1).max(500),
    status: z.enum(['valide', 'a_valider', 'retire']),
    reason: z.string().max(200).nullable().optional(),
  });
  const boumTextBody = z.object({ text: z.string().max(IMPORT_MAX_BYTES) });
  const boumImportBody = boumTextBody.extend({ validateNow: z.boolean().optional() });
  const queryText = (value: unknown): string | undefined =>
    typeof value === 'string' && value !== '' ? value.slice(0, 200) : undefined;

  admin.get('/boum/entries', (req, res) => {
    res.json({
      entries: boumBank.list({
        type: queryText(req.query.type),
        level: queryText(req.query.level),
        status: queryText(req.query.status),
        q: queryText(req.query.q),
      }),
    });
  });

  /** File « Propositions » : seules les propositions en attente, avec leur auteur (visible dans l’administration seulement). */
  admin.get('/boum/proposals', (_req, res) => {
    res.json({ entries: boumBank.list({ status: 'propose' }) });
  });

  admin.get('/boum/counts', (_req, res) => {
    res.json(boumBank.counts());
  });

  admin.post('/boum/entries', (req, res) => {
    const parsed = boumEntryBody.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ error: 'Entrée invalide.' });
      return;
    }
    const result = boumBank.create(parsed.data);
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.status(201).json({ entry: result.value });
  });

  admin.put('/boum/entries/:id', (req, res) => {
    const parsed = boumEntryBody.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ error: 'Entrée invalide.' });
      return;
    }
    const result = boumBank.update(req.params.id ?? '', parsed.data);
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.json({ entry: result.value });
  });

  admin.post('/boum/entries/status', (req, res) => {
    const parsed = boumStatusBody.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ error: 'Sélection ou statut invalide.' });
      return;
    }
    const result = boumBank.setStatus(parsed.data.ids, parsed.data.status, parsed.data.reason ?? null);
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.json({ changed: result.value, counts: boumBank.counts() });
  });

  admin.post('/boum/import/preview', (req, res) => {
    const parsed = boumTextBody.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ error: 'Fichier trop volumineux (300 Ko maximum).' });
      return;
    }
    res.json({ preview: boumBank.previewImport(parsed.data.text) });
  });

  admin.post('/boum/import', (req, res) => {
    const parsed = boumImportBody.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ error: 'Fichier trop volumineux (300 Ko maximum).' });
      return;
    }
    const result = boumBank.commitImport(parsed.data.text, parsed.data.validateNow === true);
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.json({ summary: result.value });
  });

  admin.get('/boum/export', (req, res) => {
    const types = (queryText(req.query.types) ?? '').split(',').filter(isBankType);
    const ids = (queryText(req.query.ids) ?? '').split(',').filter((id) => id !== '');
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="boum-banques.txt"');
    res.send(boumBank.exportText({ types, ids }));
  });

  admin.get('/sound-settings', (_req, res) => {
    res.json({ sounds: store.getSoundSettings() });
  });

  admin.put('/sound-settings', (req, res) => {
    const parsed = soundSettingsSchema.safeParse(req.body?.sounds);
    if (!parsed.success) {
      res.status(400).json({ error: 'Réglages de son invalides.' });
      return;
    }
    const ids = [...Object.values(parsed.data.music), ...Object.values(parsed.data.sfx)];
    for (const id of ids) {
      if (id === null || id === MUSIC_SILENCE) continue;
      const asset = assets.get(id);
      if (!asset || asset.kind !== 'audio') {
        res.status(400).json({ error: 'Choisissez un fichier audio de la médiathèque.' });
        return;
      }
    }
    store.saveSoundSettings(parsed.data as SoundSettings);
    res.json({ sounds: parsed.data });
  });

  admin.put('/settings', (req, res) => {
    const parsed = adminSettingsSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Réglages invalides.' });
      return;
    }
    store.saveSettings(parsed.data);
    res.json({ settings: parsed.data });
  });

  /** Réglages du serveur : valeurs du fichier .env remplaçables ici. Les secrets ne sont jamais renvoyés. */
  admin.get('/server-settings', (_req, res) => {
    if (!deps.serverSettings) {
      res.status(404).json({ error: 'Réglages non disponibles sur ce serveur.' });
      return;
    }
    res.json(deps.serverSettings.list());
  });

  admin.put('/server-settings/:env', (req, res) => {
    if (!deps.serverSettings) {
      res.status(404).json({ error: 'Réglages non disponibles sur ce serveur.' });
      return;
    }
    const env = req.params.env ?? '';
    const result = deps.serverSettings.set(env, (req.body as { value?: unknown } | undefined)?.value);
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    // Journal : le nom du réglage et l’action, jamais sa valeur (un secret peut en être une).
    logger.info({ event: 'admin.server-setting', setting: env, action: result.action }, 'Réglage du serveur modifié');
    res.json(deps.serverSettings.list());
  });

  /** Essai réel d’une clé gratuite. La réponse dit ce qui ne va pas, sans jamais reprendre la clé. */
  admin.post('/server-settings/:env/essai', async (req, res) => {
    const service = (Object.keys(CLE_DU_SERVICE) as ServiceWeb[]).find((s) => CLE_DU_SERVICE[s] === req.params.env);
    if (!service || !deps.medias) {
      res.status(404).json({ error: 'Cette clé ne peut pas être testée ici.' });
      return;
    }
    const resultat = await deps.medias.tester(service);
    logger.info({ event: 'admin.media-key.tested', service, ok: resultat.ok }, 'Clé testée par l’administrateur');
    res.json(resultat);
  });

  admin.post('/server-settings/restart', (_req, res) => {
    if (!deps.onRestart) {
      res.status(404).json({ error: 'Le redémarrage n’est pas proposé sur ce serveur.' });
      return;
    }
    logger.info({ event: 'admin.restart-requested' }, 'Redémarrage demandé par l’administrateur');
    res.status(202).json({ ok: true });
    // Laisse la réponse partir avant de fermer : Docker relance le conteneur (restart: unless-stopped).
    setTimeout(() => deps.onRestart?.(), 300);
  });

  /** Mode test : curseur de cadence pour les émotions et les voix. Sans effet quand il est éteint. */
  admin.get('/album', (_req, res) => {
    res.json(deps.album?.etat() ?? { on: false, souvenirs: 0, octets: 0 });
  });
  admin.put('/album', (req, res) => {
    const on = (req.body as { on?: unknown } | undefined)?.on;
    if (typeof on !== 'boolean' || !deps.album) return void res.status(400).json({ error: 'Réglage invalide.' });
    deps.album.setOn(on);
    res.json(deps.album.etat());
  });
  admin.delete('/album', (_req, res) => {
    deps.album?.vider();
    res.json(deps.album?.etat() ?? { on: false, souvenirs: 0, octets: 0 });
  });

  admin.get('/tunnel', (_req, res) => {
    const tunnel = deps.tunnel?.();
    if (!tunnel) return void res.status(503).json({ error: 'Fonction indisponible.' });
    res.json(tunnel.view());
  });

  /** Création à distance : mot de passe d’hôte, et adresse laissée ouverte pour pouvoir commencer sans être chez soi. */
  admin.get('/tunnel/hote', (_req, res) => {
    res.json({ motDePasse: hote.possible, permanent: deps.tunnel?.()?.permanent === true });
  });
  admin.put('/tunnel/hote', async (req, res) => {
    const { motDePasse, permanent } = (req.body ?? {}) as { motDePasse?: unknown; permanent?: unknown };
    if (motDePasse !== undefined) {
      if (
        typeof motDePasse !== 'string' ||
        motDePasse.length > 200 ||
        (motDePasse && motDePasse.length < HOTE_MDP_MIN)
      ) {
        return void res.status(400).json({ error: `Au moins ${HOTE_MDP_MIN} caractères.` });
      }
      await hote.regler(motDePasse);
      logger.info({ event: 'admin.hote-distance', actif: Boolean(motDePasse) }, 'Création à distance modifiée');
    }
    const tunnel = deps.tunnel?.();
    if (typeof permanent === 'boolean') tunnel?.setPermanent(permanent);
    res.json({ motDePasse: hote.possible, permanent: tunnel?.permanent === true });
  });

  /** Essais de la page « Tester avant la soirée » : la réponse dit ce qui ne va pas. */
  admin.post('/essai/:quoi', async (req, res) => {
    const quoi = req.params.quoi;
    if (quoi === 'cloudflare') {
      const bases = deps.tunnel?.()?.publiques() ?? [];
      const view = deps.tunnel?.()?.view();
      const message = bases[0]
        ? `Ouverte : ${bases[0]}`
        : !view?.allowed
          ? 'Accès pas autorisé : Système → Invités à distance.'
          : view.state === 'error'
            ? (view.error ?? 'En panne.')
            : 'Fermée pour le moment : elle s’ouvre quand une salle est créée.';
      return void res.json({ ok: bases.length > 0, message });
    }
    if (quoi === 'paroles' || quoi === 'chansons') {
      return void res.json((await deps.essaisKaraoke?.[quoi]()) ?? { ok: false, message: 'Fonction indisponible.' });
    }
    res.status(404).json({ error: 'Essai inconnu.' });
  });

  admin.put('/tunnel', (req, res) => {
    const tunnel = deps.tunnel?.();
    if (!tunnel) return void res.status(503).json({ error: 'Fonction indisponible.' });
    const allowed: unknown = req.body?.allowed;
    if (typeof allowed !== 'boolean') return void res.status(400).json({ error: 'Réglage invalide.' });
    tunnel.setAllowed(allowed);
    res.json(tunnel.view());
  });

  /** Adresse fixe : archive à déposer dans Cloudflare Pages. Elle contient une clé, d’où l’absence de copie en cache. */
  admin.get('/tunnel/adresse-fixe.zip', (_req, res) => {
    const tunnel = deps.tunnel?.();
    if (!tunnel) return void res.status(503).json({ error: 'Fonction indisponible.' });
    const texte = new TextEncoder();
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Disposition', 'attachment; filename="partyhub-adresse-fixe.zip"');
    res.type('application/zip').send(
      Buffer.from(
        writeZip([
          { name: '_worker.js', data: texte.encode(tunnel.worker()) },
          // Pages attend au moins une page ; le programme répond toujours avant elle.
          { name: 'index.html', data: texte.encode('<!doctype html><title>PartyHub</title>') },
        ]),
      ),
    );
  });

  admin.put('/tunnel/fixe', async (req, res) => {
    const tunnel = deps.tunnel?.();
    if (!tunnel) return void res.status(503).json({ error: 'Fonction indisponible.' });
    const url: unknown = req.body?.url;
    if (typeof url !== 'string' || url.length > 200) return void res.status(400).json({ error: 'Adresse invalide.' });
    const done = await tunnel.setFixed(url);
    if (!done.ok) return void res.status(400).json({ error: done.error });
    res.json(tunnel.view());
  });

  admin.put('/test-mode', (req, res) => {
    const parsed = testModeSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Réglage du mode test invalide.' });
      return;
    }
    store.saveTestMode(parsed.data);
    logger.info(
      { event: 'admin.test-mode', enabled: parsed.data.enabled, factor: parsed.data.factor },
      'Mode test modifié par l’administrateur',
    );
    res.json({ mode: parsed.data });
  });

  /**
   * Fournisseurs d’IA. Les clés ne sortent jamais du serveur : on sait seulement si une clé existe, et d’où elle vient.
   */
  admin.get('/ai', (_req, res) => {
    res.json(deps.ai.status());
  });

  admin.put('/ai/:id', (req, res) => {
    const id = req.params.id ?? '';
    if (!PRESETS.some((p) => p.id === id)) {
      res.status(404).json({ error: 'Fournisseur inconnu.' });
      return;
    }
    const parsed = aiProviderUpdateSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Réglages invalides.' });
      return;
    }
    const { error, changed } = deps.ai.update(id, parsed.data);
    if (error) {
      res.status(400).json({ error });
      return;
    }
    // Journal : les noms des champs modifiés, jamais leurs valeurs (la clé en particulier).
    logger.info(
      { event: 'admin.ai.updated', provider: id, fields: changed },
      'Fournisseur d’IA modifié par l’administrateur',
    );
    res.json(deps.ai.status());
  });

  admin.post('/ai/:id/test', async (req, res) => {
    const id = req.params.id ?? '';
    if (!PRESETS.some((p) => p.id === id)) {
      res.status(404).json({ error: 'Fournisseur inconnu.' });
      return;
    }
    const result = await deps.ai.test(id);
    logger.info({ event: 'admin.ai.tested', provider: id, ok: result.ok }, 'Clé d’IA testée par l’administrateur');
    res.json(result);
  });

  admin.post('/rooms/purge-idle', (_req, res) => {
    res.json({ removed: manager.purgeIdle() });
  });

  admin.delete('/rooms/:code', (req, res) => {
    const room = manager.getByCode(req.params.code);
    if (!room) {
      res.status(404).json({ error: 'Salle introuvable.' });
      return;
    }
    manager.close(room, 'admin');
    res.json({ ok: true });
  });

  // Définitions de jeux (jusqu’à 60 extraits) : 512 Ko. Sauvegarde complète : 20 Mo.
  app.use(
    '/api/admin',
    (req, res, next) => {
      // L’envoi de médiathèque est lu en flux par sa route : pas de lecture JSON ici.
      // Les paquets sont lus bruts par leur propre route (archive ZIP, pas de JSON).
      if (
        req.method === 'POST' &&
        (req.path === '/assets' || req.path === '/packages' || req.path === '/backup/archive')
      ) {
        return next();
      }
      // Sauvegarde et jeu de cartes avec ses fichiers joints (base64) : des limites plus hautes.
      const limit = req.path === '/backup/import' ? '20mb' : req.path === '/card-games/import' ? '16mb' : '512kb';
      return express.json({ limit })(req, res, next);
    },
    admin,
  );

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'Route introuvable.' });
  });

  // --- Interface web (fichiers statiques + repli sur index.html) -------------

  const indexFile = path.join(config.staticDir, 'index.html');
  if (existsSync(indexFile)) {
    app.use(express.static(config.staticDir, { index: false, maxAge: '1h' }));
    app.use((req, res, next) => {
      if (req.method !== 'GET' && req.method !== 'HEAD') return next();
      if (req.path.startsWith('/api') || req.path.startsWith('/socket.io')) return next();
      res.sendFile(indexFile);
    });
  } else {
    logger.warn({ event: 'app.no-web', staticDir: config.staticDir }, 'Interface web absente : lancer npm run build');
  }

  // --- Erreurs ---------------------------------------------------------------

  app.use((err: unknown, req: Request, res: Response, _next: NextFunction) => {
    const status = typeof (err as { status?: unknown })?.status === 'number' ? (err as { status: number }).status : 500;
    if (status >= 500) {
      res.locals.errorLogged = true;
      logger.error(
        { event: 'http.error', req: requestIdOf(res), method: req.method, path: req.path, err },
        'Erreur HTTP',
      );
    }
    const message =
      status === 400 ? 'Requête invalide.' : status === 413 ? 'Requête trop volumineuse.' : 'Erreur interne.';
    res.status(status).json({ error: message });
  });

  return app;
}
