import { mkdirSync } from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import { z } from 'zod';
import { ROOM_CODE_DEFAULT_LENGTH, ROOM_CODE_MAX_LENGTH, ROOM_CODE_MIN_LENGTH } from '@partyhub/shared';
import { parseScreenBackgrounds, type ScreenBackgrounds } from '../screen-backgrounds.js';
import { parseSoundSettings, type SoundSettings } from '@partyhub/shared';
import { DEFAULT_TEST_MODE, testModeSchema, type TestMode } from '@partyhub/shared';

/** Fichier de la médiathèque (les octets sont sur le disque, pas en base). */
export interface AssetRow {
  id: string;
  kind: string;
  mime: string;
  name: string;
  size: number;
  created_at: string;
}

/** Paquet .phgame installé. `manifest` contient le manifeste JSON tel qu’il a été validé. */
/** Copie modifiable d’un paquet : le paquet, la version copiée et l’empreinte du contenu copié. */
export interface PackageCopyRow {
  gameId: string;
  packageId: string;
  module: 'cards' | 'board' | 'quiz';
  copiedVersion: string;
  copiedHash: string;
  createdAt: string;
}

interface PackageCopyDbRow {
  game_id: string;
  package_id: string;
  module: PackageCopyRow['module'];
  copied_version: string;
  copied_hash: string;
  created_at: string;
}

function toPackageCopy(row: PackageCopyDbRow): PackageCopyRow {
  return {
    gameId: row.game_id,
    packageId: row.package_id,
    module: row.module,
    copiedVersion: row.copied_version,
    copiedHash: row.copied_hash,
    createdAt: row.created_at,
  };
}

export interface PackageRow {
  id: string;
  version: string;
  name: string;
  sha256: string;
  size: number;
  manifest: string;
  installed_at: string;
  updated_at: string;
}

/** Jeu de code tel qu'il est stocké : une ligne par version, une seule version active par identifiant. */
export interface CodeGameRow {
  id: string;
  version: string;
  name: string;
  sha256: string;
  size: number;
  signer: string;
  manifest: string;
  installed_at: string;
  active: number;
  approved_sha256: string | null;
  approved_at: string | null;
}

const CODE_GAME_COLUMNS =
  'id, version, name, sha256, size, signer, manifest, installed_at, active, approved_sha256, approved_at';

export const adminSettingsSchema = z.object({
  maxPlayers: z.number().int().min(2).max(20),
  graceSeconds: z.number().int().min(10).max(600),
  inactivityMinutes: z.number().int().min(5).max(1440),
  maxRoomAgeMinutes: z.number().int().min(15).max(1440),
  /** Chiffres du code de salle : de ROOM_CODE_MIN_LENGTH à ROOM_CODE_MAX_LENGTH. */
  roomCodeLength: z
    .number()
    .int()
    .min(ROOM_CODE_MIN_LENGTH)
    .max(ROOM_CODE_MAX_LENGTH)
    .default(ROOM_CODE_DEFAULT_LENGTH),
});

export type AdminSettings = z.infer<typeof adminSettingsSchema>;

export const DEFAULT_ADMIN_SETTINGS: AdminSettings = {
  maxPlayers: 8,
  graceSeconds: 90,
  inactivityMinutes: 30,
  maxRoomAgeMinutes: 240,
  roomCodeLength: ROOM_CODE_DEFAULT_LENGTH,
};

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS kv (
    key   TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS game_flags (
    game_id TEXT PRIMARY KEY,
    enabled INTEGER NOT NULL CHECK (enabled IN (0, 1))
  );
  CREATE TABLE IF NOT EXISTS stats (
    key   TEXT PRIMARY KEY,
    value INTEGER NOT NULL DEFAULT 0
  );
  CREATE TABLE IF NOT EXISTS profiles (
    id            TEXT PRIMARY KEY,
    username      TEXT NOT NULL UNIQUE,
    display_name  TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    avatar_hue    INTEGER NOT NULL,
    avatar_emoji  TEXT NOT NULL,
    avatar_image  TEXT,
    avatar_version INTEGER NOT NULL DEFAULT 0,
    avatar_shared INTEGER NOT NULL DEFAULT 0,
    created_at    TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS profile_sessions (
    token_hash TEXT PRIMARY KEY,
    profile_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
    expires_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS profile_stats (
    profile_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
    game_id    TEXT NOT NULL,
    played     INTEGER NOT NULL DEFAULT 0,
    wins       INTEGER NOT NULL DEFAULT 0,
    points     INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (profile_id, game_id)
  );
  CREATE TABLE IF NOT EXISTS notices (
    game_id    TEXT PRIMARY KEY,
    content    TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS game_details (
    game_id    TEXT PRIMARY KEY,
    content    TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS card_games (
    id         TEXT PRIMARY KEY,
    definition TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS media_games (
    id         TEXT PRIMARY KEY,
    definition TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS assets (
    id         TEXT PRIMARY KEY,
    kind       TEXT NOT NULL,
    mime       TEXT NOT NULL,
    name       TEXT NOT NULL,
    size       INTEGER NOT NULL,
    created_at TEXT NOT NULL
  );
`;

/** Persistance SQLite : réglages, jeux activés et statistiques. */

/**
 * Une migration fait passer la base de `version - 1` à `version`. Règles :
 * - ne jamais modifier une migration déjà publiée ; en ajouter une nouvelle à la fin ;
 * - chaque migration s’exécute dans sa propre transaction : en cas d’erreur, rien n’est appliqué.
 */
export interface Migration {
  version: number;
  description: string;
  up: (db: Database.Database) => void;
}

/** Schéma initial (version 1). Les bases créées avant 0.3.0 ont la version 0 et passent par ici. */
export const MIGRATIONS: Migration[] = [
  {
    version: 1,
    description: 'Schéma initial et colonne avatar_shared',
    up(db) {
      db.exec(SCHEMA);
      const columns = (db.prepare('PRAGMA table_info(profiles)').all() as { name: string }[]).map((c) => c.name);
      if (!columns.includes('avatar_shared')) {
        db.exec('ALTER TABLE profiles ADD COLUMN avatar_shared INTEGER NOT NULL DEFAULT 0');
      }
    },
  },
  {
    version: 2,
    description: 'Paquets .phgame installés (0.5.0)',
    up(db) {
      db.exec(`
        CREATE TABLE IF NOT EXISTS packages (
          id           TEXT PRIMARY KEY,
          version      TEXT NOT NULL,
          name         TEXT NOT NULL,
          sha256       TEXT NOT NULL,
          size         INTEGER NOT NULL,
          manifest     TEXT NOT NULL,
          installed_at TEXT NOT NULL,
          updated_at   TEXT NOT NULL
        );
      `);
    },
  },
  {
    version: 3,
    description: 'Jeux de plateau créés dans l’administration (0.6.2)',
    up(db) {
      db.exec(`
        CREATE TABLE IF NOT EXISTS board_games (
          id         TEXT PRIMARY KEY,
          definition TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );
      `);
    },
  },
  {
    version: 4,
    description: 'Sources GitHub des paquets .phgame (0.6.3)',
    up(db) {
      db.exec(`
        CREATE TABLE IF NOT EXISTS package_sources (
          id                TEXT PRIMARY KEY,
          repo              TEXT NOT NULL UNIQUE,
          private           INTEGER NOT NULL DEFAULT 0,
          auto_update       INTEGER NOT NULL DEFAULT 0,
          package_id        TEXT,
          installed_version TEXT,
          latest_version    TEXT,
          last_checked_at   TEXT,
          last_error        TEXT,
          created_at        TEXT NOT NULL
        );
      `);
    },
  },
  {
    version: 5,
    description: 'Versions conservées des paquets .phgame (0.7.0)',
    up(db) {
      db.exec(`
        CREATE TABLE IF NOT EXISTS package_archives (
          package_id   TEXT NOT NULL,
          version      TEXT NOT NULL,
          name         TEXT NOT NULL,
          sha256       TEXT NOT NULL,
          size         INTEGER NOT NULL,
          manifest     TEXT NOT NULL,
          installed_at TEXT NOT NULL,
          updated_at   TEXT NOT NULL,
          PRIMARY KEY (package_id, version)
        );
      `);
    },
  },
  {
    version: 6,
    description: 'Sessions d’administration stockées en base (0.8.0)',
    up(db) {
      // Seule l’empreinte du jeton est stockée, comme pour les comptes joueurs.
      db.exec(`
        CREATE TABLE IF NOT EXISTS admin_sessions (
          token_hash TEXT PRIMARY KEY,
          expires_at INTEGER NOT NULL
        );
      `);
    },
  },
  {
    version: 7,
    description: 'Réglages par défaut des jeux remplaçables par l’administration (version non publiée)',
    up(db) {
      db.exec(`
        CREATE TABLE IF NOT EXISTS game_settings (
          game_id    TEXT PRIMARY KEY,
          content    TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );
      `);
    },
  },
  {
    version: 8,
    description: 'Lien entre une copie modifiable et le paquet dont elle vient (version non publiée)',
    up(db) {
      db.exec(`
        CREATE TABLE IF NOT EXISTS package_copies (
          game_id        TEXT PRIMARY KEY,
          package_id     TEXT NOT NULL,
          module         TEXT NOT NULL,
          copied_version TEXT NOT NULL,
          copied_hash    TEXT NOT NULL,
          created_at     TEXT NOT NULL
        );
      `);
    },
  },
  {
    version: 9,
    description: 'Personnage du profil (JSON) ; NULL = personnage généré à partir du pseudo',
    up(db) {
      const columns = (db.prepare('PRAGMA table_info(profiles)').all() as { name: string }[]).map((c) => c.name);
      if (!columns.includes('avatar_character')) {
        db.exec('ALTER TABLE profiles ADD COLUMN avatar_character TEXT');
      }
    },
  },
  {
    version: 10,
    description: 'Personnages illustrés (sprites importés en zip) : personnages, looks et fichiers PNG/JSON',
    up(db) {
      db.exec(`
        CREATE TABLE IF NOT EXISTS character_packs (
          id         TEXT PRIMARY KEY,
          name       TEXT NOT NULL,
          created_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS character_looks (
          pack_id    TEXT NOT NULL REFERENCES character_packs(id) ON DELETE CASCADE,
          id         TEXT NOT NULL,
          name       TEXT NOT NULL,
          meta       TEXT NOT NULL,
          created_at TEXT NOT NULL,
          PRIMARY KEY (pack_id, id)
        );
        CREATE TABLE IF NOT EXISTS character_look_files (
          pack_id TEXT NOT NULL,
          look_id TEXT NOT NULL,
          atlas   TEXT NOT NULL,
          data    BLOB NOT NULL,
          PRIMARY KEY (pack_id, look_id, atlas),
          FOREIGN KEY (pack_id, look_id) REFERENCES character_looks(pack_id, id) ON DELETE CASCADE
        );
      `);
    },
  },
  {
    version: 11,
    description:
      'Banques de contenu de BOUM ! : entrées, statuts et auteurs (anonymisables à la suppression d’un compte)',
    up(db) {
      db.exec(`
        CREATE TABLE IF NOT EXISTS boum_entries (
          id          TEXT PRIMARY KEY,
          type        TEXT NOT NULL,
          level       TEXT NOT NULL,
          text        TEXT NOT NULL,
          answer      TEXT,
          status      TEXT NOT NULL,
          reason      TEXT,
          author_id   TEXT,
          author_name TEXT NOT NULL,
          created_at  TEXT NOT NULL,
          updated_at  TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS boum_entries_status ON boum_entries (status, type, level);
      `);
    },
  },
  {
    version: 12,
    description: 'Voix de profil : courts sons nommés par le joueur (5 au maximum), stockés en base',
    up(db) {
      db.exec(`
        CREATE TABLE IF NOT EXISTS voice_clips (
          id         TEXT PRIMARY KEY,
          profile_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
          name       TEXT NOT NULL,
          mime       TEXT NOT NULL,
          data       BLOB NOT NULL,
          created_at TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS voice_clips_profile ON voice_clips (profile_id);
      `);
    },
  },
  {
    version: 13,
    description: 'Images générées par IA (portraits et fonds), partagées par les jeux, stockées en base',
    up(db) {
      db.exec(`
        CREATE TABLE IF NOT EXISTS ai_images (
          id         TEXT PRIMARY KEY,
          kind       TEXT NOT NULL,
          tag        TEXT NOT NULL,
          mime       TEXT NOT NULL,
          provider   TEXT NOT NULL,
          prompt     TEXT NOT NULL,
          size       INTEGER NOT NULL,
          data       BLOB NOT NULL,
          created_at TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS ai_images_by_tag ON ai_images (kind, tag, created_at);
      `);
    },
  },
  {
    version: 14,
    description: 'Jeux de code : paquets signés, en attente de revue puis approuvés par l’administrateur',
    up(db) {
      db.exec(`
        CREATE TABLE IF NOT EXISTS code_games (
          id              TEXT NOT NULL,
          version         TEXT NOT NULL,
          name            TEXT NOT NULL,
          sha256          TEXT NOT NULL,
          size            INTEGER NOT NULL,
          signer          TEXT NOT NULL,
          manifest        TEXT NOT NULL,
          installed_at    TEXT NOT NULL,
          active          INTEGER NOT NULL DEFAULT 0,
          approved_sha256 TEXT,
          approved_at     TEXT,
          PRIMARY KEY (id, version)
        );
      `);
    },
  },
  {
    version: 15,
    description: 'Volumes de musique et de bruitages par profil (0 à 100)',
    up(db) {
      const columns = (db.prepare('PRAGMA table_info(profiles)').all() as { name: string }[]).map((c) => c.name);
      if (!columns.includes('sound_music_volume')) {
        db.exec('ALTER TABLE profiles ADD COLUMN sound_music_volume INTEGER NOT NULL DEFAULT 100');
      }
      if (!columns.includes('sound_sfx_volume')) {
        db.exec('ALTER TABLE profiles ADD COLUMN sound_sfx_volume INTEGER NOT NULL DEFAULT 100');
      }
    },
  },
  {
    version: 16,
    description: 'Profils : code secret, son personnel, historique des parties et album de la soirée',
    up(db) {
      const columns = (db.prepare('PRAGMA table_info(profiles)').all() as { name: string }[]).map((c) => c.name);
      if (!columns.includes('code_hash')) db.exec("ALTER TABLE profiles ADD COLUMN code_hash TEXT NOT NULL DEFAULT ''");
      if (!columns.includes('buzzer')) db.exec("ALTER TABLE profiles ADD COLUMN buzzer TEXT NOT NULL DEFAULT ''");
      if (!columns.includes('album')) db.exec('ALTER TABLE profiles ADD COLUMN album INTEGER NOT NULL DEFAULT 0');
      db.exec(`
        CREATE TABLE IF NOT EXISTS parties (
          id TEXT PRIMARY KEY,
          game_id TEXT NOT NULL,
          jeu TEXT NOT NULL,
          fin INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS partie_joueurs (
          partie_id TEXT NOT NULL REFERENCES parties(id) ON DELETE CASCADE,
          profile_id TEXT,
          name TEXT NOT NULL,
          rank INTEGER NOT NULL,
          points INTEGER NOT NULL
        );
        CREATE INDEX IF NOT EXISTS partie_joueurs_profil ON partie_joueurs (profile_id);
        CREATE INDEX IF NOT EXISTS partie_joueurs_partie ON partie_joueurs (partie_id);
        CREATE TABLE IF NOT EXISTS album (
          id TEXT PRIMARY KEY,
          partie_id TEXT NOT NULL,
          profile_id TEXT NOT NULL,
          mime TEXT NOT NULL,
          octets INTEGER NOT NULL,
          cree INTEGER NOT NULL
        );
        CREATE INDEX IF NOT EXISTS album_partie ON album (partie_id);
      `);
    },
  },
  {
    version: 17,
    description: 'Jeux créés par les joueurs : brouillon et version publiée',
    up(db) {
      db.exec(`
        CREATE TABLE IF NOT EXISTS scenarios (
          id         TEXT PRIMARY KEY,
          owner_id   TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
          draft      TEXT NOT NULL,
          published  TEXT,
          version    INTEGER NOT NULL DEFAULT 0,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS scenarios_owner ON scenarios (owner_id);
      `);
    },
  },
];

const SELECT_SCENARIO =
  'SELECT id, owner_id AS ownerId, draft, published, version, updated_at AS updatedAt FROM scenarios';

/** Jeu créé par un joueur. `draft` et `published` sont des scénarios au format JSON. */
export interface ScenarioRow {
  id: string;
  ownerId: string;
  draft: string;
  published: string | null;
  version: number;
  updatedAt: string;
}

/** Entrée d’une banque BOUM ! telle qu’elle est stockée. */
export interface BoumEntryRow {
  id: string;
  type: string;
  level: string;
  text: string;
  answer: string | null;
  status: string;
  reason: string | null;
  authorId: string | null;
  authorName: string;
  createdAt: string;
  updatedAt: string;
}

interface BoumEntryDbRow {
  id: string;
  type: string;
  level: string;
  text: string;
  answer: string | null;
  status: string;
  reason: string | null;
  author_id: string | null;
  author_name: string;
  created_at: string;
  updated_at: string;
}

function toBoumEntry(row: BoumEntryDbRow): BoumEntryRow {
  return {
    id: row.id,
    type: row.type,
    level: row.level,
    text: row.text,
    answer: row.answer,
    status: row.status,
    reason: row.reason,
    authorId: row.author_id,
    authorName: row.author_name,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/** Source GitHub d’un paquet : un dépôt, sa dernière release et l’état de la dernière vérification. */
export interface PackageSourceRow {
  id: string;
  repo: string;
  private: number;
  auto_update: number;
  package_id: string | null;
  installed_version: string | null;
  latest_version: string | null;
  last_checked_at: string | null;
  last_error: string | null;
  created_at: string;
}

export const LATEST_SCHEMA_VERSION = MIGRATIONS[MIGRATIONS.length - 1]!.version;

export interface MigrationOptions {
  /** Dossier où copier la base avant d’appliquer une migration sur une base existante. */
  backupDir?: string;
}

export interface MigrationReport {
  from: number;
  to: number;
  /** Copie de sécurité créée avant la migration, s’il y en a une. */
  backup?: string;
}

function userVersion(db: Database.Database): number {
  return db.pragma('user_version', { simple: true }) as number;
}

function hasTables(db: Database.Database): boolean {
  const row = db
    .prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'")
    .get() as { n: number };
  return row.n > 0;
}

/**
 * Applique les migrations en attente, dans l’ordre. Refuse une base plus récente que ce programme,
 * car un retour arrière pourrait la corrompre sans le savoir.
 */
export function migrate(
  db: Database.Database,
  migrations: Migration[] = MIGRATIONS,
  options: MigrationOptions = {},
): MigrationReport {
  const ordered = [...migrations].sort((a, b) => a.version - b.version);
  const latest = ordered[ordered.length - 1]?.version ?? 0;
  const from = userVersion(db);

  if (from > latest) {
    throw new Error(
      `La base est en version ${from}, plus récente que cette version de PartyHub (schéma ${latest}). ` +
        'Démarrage refusé pour ne pas l’abîmer : installez la version correspondante ou restaurez une sauvegarde.',
    );
  }

  const pending = ordered.filter((m) => m.version > from);
  if (pending.length === 0) return { from, to: from };

  let backup: string | undefined;
  if (options.backupDir && hasTables(db)) {
    mkdirSync(options.backupDir, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    backup = path.join(options.backupDir, `avant-schema-${pending[0]!.version}-${stamp}.db`);
    db.prepare('VACUUM INTO ?').run(backup);
  }

  for (const migration of pending) {
    db.transaction(() => {
      migration.up(db);
      db.pragma(`user_version = ${migration.version}`);
    })();
  }

  return { from, to: pending[pending.length - 1]!.version, backup };
}

export class Store {
  readonly db: Database.Database;

  /** Résultat de la mise à jour du schéma à l’ouverture. */
  readonly migration: MigrationReport;

  constructor(file: string, options: MigrationOptions & { migrations?: Migration[] } = {}) {
    if (file !== ':memory:') mkdirSync(path.dirname(file), { recursive: true });
    this.db = new Database(file);
    this.db.pragma('journal_mode = WAL');
    this.db.pragma('foreign_keys = ON');
    try {
      this.migration = migrate(this.db, options.migrations ?? MIGRATIONS, options);
    } catch (err) {
      // Une base refusée ou une migration en échec ne doit pas laisser le fichier ouvert.
      this.db.close();
      throw err;
    }
  }

  close(): void {
    this.db.close();
  }

  /**
   * Copie cohérente de la base dans un nouveau fichier (VACUUM INTO). La copie se fait
   * pendant que le serveur continue d’écrire : aucune transaction n’est perdue ni tronquée.
   */
  backupTo(file: string): void {
    this.db.prepare('VACUUM INTO ?').run(file);
  }

  getKv(key: string): string | undefined {
    const row = this.db.prepare('SELECT value FROM kv WHERE key = ?').get(key) as { value: string } | undefined;
    return row?.value;
  }

  setKv(key: string, value: string): void {
    this.db
      .prepare('INSERT INTO kv (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
      .run(key, value);
  }

  getSettings(): AdminSettings {
    const raw = this.getKv('admin_settings');
    if (!raw) return { ...DEFAULT_ADMIN_SETTINGS };
    try {
      const parsed = adminSettingsSchema.safeParse({
        ...DEFAULT_ADMIN_SETTINGS,
        ...JSON.parse(raw),
      });
      return parsed.success ? parsed.data : { ...DEFAULT_ADMIN_SETTINGS };
    } catch {
      return { ...DEFAULT_ADMIN_SETTINGS };
    }
  }

  saveSettings(settings: AdminSettings): void {
    this.setKv('admin_settings', JSON.stringify(settings));
  }

  /** Mode test : curseur de cadence. Une valeur illisible retombe sur le réglage normal (éteint). */
  getTestMode(): TestMode {
    const raw = this.getKv('test_mode');
    if (!raw) return { ...DEFAULT_TEST_MODE };
    try {
      const parsed = testModeSchema.safeParse(JSON.parse(raw));
      return parsed.success ? parsed.data : { ...DEFAULT_TEST_MODE };
    } catch {
      return { ...DEFAULT_TEST_MODE };
    }
  }

  saveTestMode(mode: TestMode): void {
    this.setKv('test_mode', JSON.stringify(mode));
  }

  /** Fond d’écran choisi pour chaque écran (identifiants de médiathèque). */
  getScreenBackgrounds(): ScreenBackgrounds {
    return parseScreenBackgrounds(this.getKv('screen_backgrounds'));
  }

  saveScreenBackgrounds(backgrounds: ScreenBackgrounds): void {
    this.setKv('screen_backgrounds', JSON.stringify(backgrounds));
  }

  /** Musiques de menu et bruitages : un fichier de la médiathèque par emplacement, ou aucun. */
  getSoundSettings(): SoundSettings {
    return parseSoundSettings(this.getKv('sound_settings'));
  }

  saveSoundSettings(settings: SoundSettings): void {
    this.setKv('sound_settings', JSON.stringify(settings));
  }

  /** Un jeu est activé par défaut tant qu’aucun réglage ne le désactive. */
  isGameEnabled(gameId: string): boolean {
    const row = this.db.prepare('SELECT enabled FROM game_flags WHERE game_id = ?').get(gameId) as
      { enabled: number } | undefined;
    return row ? row.enabled === 1 : true;
  }

  setGameEnabled(gameId: string, enabled: boolean): void {
    this.db
      .prepare(
        'INSERT INTO game_flags (game_id, enabled) VALUES (?, ?) ON CONFLICT(game_id) DO UPDATE SET enabled = excluded.enabled',
      )
      .run(gameId, enabled ? 1 : 0);
  }

  incrementStat(key: string, by = 1): void {
    this.db
      .prepare(
        'INSERT INTO stats (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = value + excluded.value',
      )
      .run(key, by);
  }

  /** Notice personnalisée d’un jeu, ou undefined si l’on garde celle du code. */
  getNoticeOverride(gameId: string): string | undefined {
    const row = this.db.prepare('SELECT content FROM notices WHERE game_id = ?').get(gameId) as
      { content: string } | undefined;
    return row?.content;
  }

  setNoticeOverride(gameId: string, content: string): void {
    this.db
      .prepare(
        'INSERT INTO notices (game_id, content, updated_at) VALUES (?, ?, ?) ON CONFLICT(game_id) DO UPDATE SET content = excluded.content, updated_at = excluded.updated_at',
      )
      .run(gameId, content, new Date().toISOString());
  }

  clearNoticeOverride(gameId: string): void {
    this.db.prepare('DELETE FROM notices WHERE game_id = ?').run(gameId);
  }

  /** Nom, icône et description modifiés par l’administrateur (JSON), ou undefined. */
  getDetailsOverride(gameId: string): string | undefined {
    const row = this.db.prepare('SELECT content FROM game_details WHERE game_id = ?').get(gameId) as
      { content: string } | undefined;
    return row?.content;
  }

  setDetailsOverride(gameId: string, content: string): void {
    this.db
      .prepare(
        'INSERT INTO game_details (game_id, content, updated_at) VALUES (?, ?, ?) ON CONFLICT(game_id) DO UPDATE SET content = excluded.content, updated_at = excluded.updated_at',
      )
      .run(gameId, content, new Date().toISOString());
  }

  clearDetailsOverride(gameId: string): void {
    this.db.prepare('DELETE FROM game_details WHERE game_id = ?').run(gameId);
  }

  /** Réglages par défaut remplacés par l’administrateur (JSON validé), ou undefined. */
  getSettingsOverride(gameId: string): string | undefined {
    const row = this.db.prepare('SELECT content FROM game_settings WHERE game_id = ?').get(gameId) as
      { content: string } | undefined;
    return row?.content;
  }

  setSettingsOverride(gameId: string, content: string): void {
    this.db
      .prepare(
        'INSERT INTO game_settings (game_id, content, updated_at) VALUES (?, ?, ?) ON CONFLICT(game_id) DO UPDATE SET content = excluded.content, updated_at = excluded.updated_at',
      )
      .run(gameId, content, new Date().toISOString());
  }

  clearSettingsOverride(gameId: string): void {
    this.db.prepare('DELETE FROM game_settings WHERE game_id = ?').run(gameId);
  }

  /** Efface tout ce que l’administration a ajouté à un jeu supprimé (notice, présentation, réglages). */
  clearGameOverrides(gameId: string): void {
    this.db.prepare('DELETE FROM notices WHERE game_id = ?').run(gameId);
    this.db.prepare('DELETE FROM game_details WHERE game_id = ?').run(gameId);
    this.db.prepare('DELETE FROM game_settings WHERE game_id = ?').run(gameId);
    this.db.prepare('DELETE FROM package_copies WHERE game_id = ?').run(gameId);
  }

  /** Lien d’une copie modifiable vers le paquet dont elle vient. */
  getPackageCopy(gameId: string): PackageCopyRow | undefined {
    const row = this.db.prepare('SELECT * FROM package_copies WHERE game_id = ?').get(gameId) as
      PackageCopyDbRow | undefined;
    return row ? toPackageCopy(row) : undefined;
  }

  listPackageCopies(): PackageCopyRow[] {
    const rows = this.db.prepare('SELECT * FROM package_copies ORDER BY created_at').all() as PackageCopyDbRow[];
    return rows.map(toPackageCopy);
  }

  savePackageCopy(row: Omit<PackageCopyRow, 'createdAt'> & { createdAt?: string }): void {
    this.db
      .prepare(
        `INSERT INTO package_copies (game_id, package_id, module, copied_version, copied_hash, created_at)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(game_id) DO UPDATE SET copied_version = excluded.copied_version, copied_hash = excluded.copied_hash`,
      )
      .run(
        row.gameId,
        row.packageId,
        row.module,
        row.copiedVersion,
        row.copiedHash,
        row.createdAt ?? new Date().toISOString(),
      );
  }

  /* Banques BOUM ! */

  listBoumEntries(filter: { type?: string; level?: string; status?: string; q?: string } = {}): BoumEntryRow[] {
    const where: string[] = [];
    const params: string[] = [];
    if (filter.type) {
      where.push('type = ?');
      params.push(filter.type);
    }
    if (filter.level) {
      where.push('level = ?');
      params.push(filter.level);
    }
    if (filter.status) {
      where.push('status = ?');
      params.push(filter.status);
    }
    if (filter.q) {
      where.push("text LIKE ? ESCAPE '\\'");
      params.push(`%${filter.q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`);
    }
    const clause = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
    const rows = this.db
      .prepare(`SELECT * FROM boum_entries ${clause} ORDER BY created_at, id`)
      .all(...params) as BoumEntryDbRow[];
    return rows.map(toBoumEntry);
  }

  /** Propositions d’un compte : en attente (`propose` ou relue) et depuis une date donnée. */
  countBoumProposals(authorId: string, sinceIso?: string): { pending: number; sinceCount: number } {
    const pending = this.db
      .prepare("SELECT COUNT(*) AS n FROM boum_entries WHERE author_id = ? AND status IN ('propose', 'a_valider')")
      .get(authorId) as { n: number };
    const since = sinceIso
      ? (this.db
          .prepare('SELECT COUNT(*) AS n FROM boum_entries WHERE author_id = ? AND created_at >= ?')
          .get(authorId, sinceIso) as { n: number })
      : { n: 0 };
    return { pending: pending.n, sinceCount: since.n };
  }

  listBoumByAuthor(authorId: string): BoumEntryRow[] {
    const rows = this.db
      .prepare('SELECT * FROM boum_entries WHERE author_id = ? ORDER BY created_at DESC, id')
      .all(authorId) as BoumEntryDbRow[];
    return rows.map(toBoumEntry);
  }

  /** Compte supprimé : le texte reste, l’auteur devient anonyme. */
  anonymizeBoumAuthor(authorId: string): void {
    this.db
      .prepare("UPDATE boum_entries SET author_id = NULL, author_name = 'Joueur supprimé' WHERE author_id = ?")
      .run(authorId);
  }

  getBoumEntry(id: string): BoumEntryRow | undefined {
    const row = this.db.prepare('SELECT * FROM boum_entries WHERE id = ?').get(id) as BoumEntryDbRow | undefined;
    return row ? toBoumEntry(row) : undefined;
  }

  insertBoumEntries(rows: BoumEntryRow[]): void {
    const insert = this.db.prepare(
      `INSERT INTO boum_entries (id, type, level, text, answer, status, reason, author_id, author_name, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    this.db.transaction((items: BoumEntryRow[]) => {
      for (const r of items) {
        insert.run(
          r.id,
          r.type,
          r.level,
          r.text,
          r.answer,
          r.status,
          r.reason,
          r.authorId,
          r.authorName,
          r.createdAt,
          r.updatedAt,
        );
      }
    })(rows);
  }

  updateBoumEntry(row: BoumEntryRow): void {
    this.db
      .prepare(
        `UPDATE boum_entries SET type = ?, level = ?, text = ?, answer = ?, status = ?, reason = ?, updated_at = ?
         WHERE id = ?`,
      )
      .run(row.type, row.level, row.text, row.answer, row.status, row.reason, row.updatedAt, row.id);
  }

  setBoumStatus(ids: string[], status: string, reason: string | null, at: string): number {
    const update = this.db.prepare('UPDATE boum_entries SET status = ?, reason = ?, updated_at = ? WHERE id = ?');
    let changed = 0;
    this.db.transaction((list: string[]) => {
      for (const id of list) changed += update.run(status, reason, at, id).changes;
    })(ids);
    return changed;
  }

  boumCounts(): { type: string; status: string; count: number }[] {
    return this.db.prepare('SELECT type, status, COUNT(*) AS count FROM boum_entries GROUP BY type, status').all() as {
      type: string;
      status: string;
      count: number;
    }[];
  }

  /** Jeux de cartes créés dans l’administration (définition au format JSON). */
  listCardGames(): { id: string; definition: string; updatedAt: string }[] {
    const rows = this.db.prepare('SELECT id, definition, updated_at FROM card_games ORDER BY updated_at').all() as {
      id: string;
      definition: string;
      updated_at: string;
    }[];
    return rows.map((r) => ({ id: r.id, definition: r.definition, updatedAt: r.updated_at }));
  }

  saveCardGame(id: string, definition: string): void {
    this.db
      .prepare(
        'INSERT INTO card_games (id, definition, updated_at) VALUES (?, ?, ?) ON CONFLICT(id) DO UPDATE SET definition = excluded.definition, updated_at = excluded.updated_at',
      )
      .run(id, definition, new Date().toISOString());
  }

  deleteCardGame(id: string): void {
    this.db.prepare('DELETE FROM card_games WHERE id = ?').run(id);
    this.db.prepare('DELETE FROM game_flags WHERE game_id = ?').run(id);
    this.clearGameOverrides(id);
  }

  /** Jeux de plateau créés dans l’administration (définition au format JSON). */
  listBoardGames(): { id: string; definition: string; updatedAt: string }[] {
    const rows = this.db.prepare('SELECT id, definition, updated_at FROM board_games ORDER BY updated_at').all() as {
      id: string;
      definition: string;
      updated_at: string;
    }[];
    return rows.map((r) => ({ id: r.id, definition: r.definition, updatedAt: r.updated_at }));
  }

  saveBoardGame(id: string, definition: string): void {
    this.db
      .prepare(
        'INSERT INTO board_games (id, definition, updated_at) VALUES (?, ?, ?) ON CONFLICT(id) DO UPDATE SET definition = excluded.definition, updated_at = excluded.updated_at',
      )
      .run(id, definition, new Date().toISOString());
  }

  deleteBoardGame(id: string): void {
    this.db.prepare('DELETE FROM board_games WHERE id = ?').run(id);
    this.db.prepare('DELETE FROM game_flags WHERE game_id = ?').run(id);
    this.clearGameOverrides(id);
  }

  listPackages(): PackageRow[] {
    return this.db
      .prepare(
        'SELECT id, version, name, sha256, size, manifest, installed_at, updated_at FROM packages ORDER BY installed_at',
      )
      .all() as PackageRow[];
  }

  getPackage(id: string): PackageRow | undefined {
    return this.db
      .prepare('SELECT id, version, name, sha256, size, manifest, installed_at, updated_at FROM packages WHERE id = ?')
      .get(id) as PackageRow | undefined;
  }

  /** Crée un paquet ou remplace sa version. La date d’installation d’origine est conservée. */
  savePackage(row: PackageRow): void {
    this.db
      .prepare(
        `INSERT INTO packages (id, version, name, sha256, size, manifest, installed_at, updated_at)
         VALUES (@id, @version, @name, @sha256, @size, @manifest, @installed_at, @updated_at)
         ON CONFLICT(id) DO UPDATE SET version = excluded.version, name = excluded.name, sha256 = excluded.sha256,
           size = excluded.size, manifest = excluded.manifest, updated_at = excluded.updated_at`,
      )
      .run(row);
  }

  /** Versions conservées d’un paquet, hors de la version active. */
  listPackageArchives(id: string): PackageRow[] {
    return this.db
      .prepare(
        'SELECT package_id AS id, version, name, sha256, size, manifest, installed_at, updated_at FROM package_archives WHERE package_id = ?',
      )
      .all(id) as PackageRow[];
  }

  getPackageArchive(id: string, version: string): PackageRow | undefined {
    return this.db
      .prepare(
        'SELECT package_id AS id, version, name, sha256, size, manifest, installed_at, updated_at FROM package_archives WHERE package_id = ? AND version = ?',
      )
      .get(id, version) as PackageRow | undefined;
  }

  /** Conserve une version inactive. Une version déjà conservée sous le même numéro est remplacée. */
  saveArchive(row: PackageRow): void {
    this.db
      .prepare(
        `INSERT OR REPLACE INTO package_archives (package_id, version, name, sha256, size, manifest, installed_at, updated_at)
         VALUES (@id, @version, @name, @sha256, @size, @manifest, @installed_at, @updated_at)`,
      )
      .run(row);
  }

  /**
   * Fait de `row` la version active. L’ancienne version active devient une archive. Tout se fait
   * dans une seule transaction : un paquet ne se retrouve jamais sans version active.
   */
  activatePackage(row: PackageRow): void {
    this.db.transaction(() => {
      const current = this.getPackage(row.id);
      if (current && current.version !== row.version) this.saveArchive(current);
      this.db.prepare('DELETE FROM package_archives WHERE package_id = ? AND version = ?').run(row.id, row.version);
      this.savePackage(row);
    })();
  }

  /** Supprime une version conservée (jamais la version active : le service le vérifie avant). */
  deletePackageArchive(id: string, version: string): void {
    this.db.prepare('DELETE FROM package_archives WHERE package_id = ? AND version = ?').run(id, version);
  }

  deletePackage(id: string, gameId: string): void {
    this.db.prepare('DELETE FROM packages WHERE id = ?').run(id);
    this.db.prepare('DELETE FROM package_archives WHERE package_id = ?').run(id);
    this.db.prepare('DELETE FROM game_flags WHERE game_id = ?').run(gameId);
    this.clearGameOverrides(gameId);
  }

  listCodeGames(): CodeGameRow[] {
    return this.db.prepare(`SELECT ${CODE_GAME_COLUMNS} FROM code_games ORDER BY installed_at`).all() as CodeGameRow[];
  }

  getCodeGame(id: string, version: string): CodeGameRow | undefined {
    return this.db
      .prepare(`SELECT ${CODE_GAME_COLUMNS} FROM code_games WHERE id = ? AND version = ?`)
      .get(id, version) as CodeGameRow | undefined;
  }

  /** Version active d'un jeu de code, ou undefined. */
  getActiveCodeGame(id: string): CodeGameRow | undefined {
    return this.db.prepare(`SELECT ${CODE_GAME_COLUMNS} FROM code_games WHERE id = ? AND active = 1`).get(id) as
      CodeGameRow | undefined;
  }

  /** Enregistre une version en attente de revue. Une version déjà présente est remplacée. */
  saveCodeGame(row: Omit<CodeGameRow, 'active' | 'approved_sha256' | 'approved_at'>): void {
    this.db
      .prepare(
        `INSERT OR REPLACE INTO code_games (id, version, name, sha256, size, signer, manifest, installed_at, active, approved_sha256, approved_at)
         VALUES (@id, @version, @name, @sha256, @size, @signer, @manifest, @installed_at, 0, NULL, NULL)`,
      )
      .run(row);
  }

  /** Rend une version active et approuvée ; l'ancienne version active est désactivée. Une seule transaction. */
  activateCodeGame(id: string, version: string, approvedSha256: string, approvedAt: string): void {
    this.db.transaction(() => {
      this.db.prepare('UPDATE code_games SET active = 0 WHERE id = ?').run(id);
      this.db
        .prepare('UPDATE code_games SET active = 1, approved_sha256 = ?, approved_at = ? WHERE id = ? AND version = ?')
        .run(approvedSha256, approvedAt, id, version);
    })();
  }

  deleteCodeGame(id: string, version: string): void {
    this.db.prepare('DELETE FROM code_games WHERE id = ? AND version = ?').run(id, version);
  }

  /** Supprime toutes les versions d'un jeu de code, avec ses réglages de jeu. */
  deleteCodeGameAll(id: string, gameId: string): void {
    this.db.prepare('DELETE FROM code_games WHERE id = ?').run(id);
    this.db.prepare('DELETE FROM game_flags WHERE game_id = ?').run(gameId);
    this.clearGameOverrides(gameId);
  }

  listPackageSources(): PackageSourceRow[] {
    return this.db
      .prepare(
        'SELECT id, repo, private, auto_update, package_id, installed_version, latest_version, last_checked_at, last_error, created_at FROM package_sources ORDER BY created_at',
      )
      .all() as PackageSourceRow[];
  }

  getPackageSource(id: string): PackageSourceRow | undefined {
    return this.db
      .prepare(
        'SELECT id, repo, private, auto_update, package_id, installed_version, latest_version, last_checked_at, last_error, created_at FROM package_sources WHERE id = ?',
      )
      .get(id) as PackageSourceRow | undefined;
  }

  savePackageSource(row: PackageSourceRow): void {
    this.db
      .prepare(
        `INSERT INTO package_sources (id, repo, private, auto_update, package_id, installed_version, latest_version, last_checked_at, last_error, created_at)
         VALUES (@id, @repo, @private, @auto_update, @package_id, @installed_version, @latest_version, @last_checked_at, @last_error, @created_at)
         ON CONFLICT(id) DO UPDATE SET repo = excluded.repo, private = excluded.private, auto_update = excluded.auto_update,
           package_id = excluded.package_id, installed_version = excluded.installed_version, latest_version = excluded.latest_version,
           last_checked_at = excluded.last_checked_at, last_error = excluded.last_error`,
      )
      .run(row);
  }

  deletePackageSource(id: string): void {
    this.db.prepare('DELETE FROM package_sources WHERE id = ?').run(id);
  }

  profileName(id: string): string | undefined {
    const row = this.db.prepare('SELECT display_name AS name FROM profiles WHERE id = ?').get(id);
    return (row as { name: string } | undefined)?.name;
  }

  listScenarios(ownerId?: string): ScenarioRow[] {
    const select = `${SELECT_SCENARIO} ${ownerId === undefined ? '' : 'WHERE owner_id = ?'} ORDER BY created_at, id`;
    return this.db.prepare(select).all(...(ownerId === undefined ? [] : [ownerId])) as ScenarioRow[];
  }

  getScenario(id: string): ScenarioRow | undefined {
    return this.db.prepare(`${SELECT_SCENARIO} WHERE id = ?`).get(id) as ScenarioRow | undefined;
  }

  insertScenario(id: string, ownerId: string, draft: string): void {
    const now = new Date().toISOString();
    this.db
      .prepare('INSERT INTO scenarios (id, owner_id, draft, created_at, updated_at) VALUES (?, ?, ?, ?, ?)')
      .run(id, ownerId, draft, now, now);
  }

  updateScenarioDraft(id: string, draft: string): void {
    this.db
      .prepare('UPDATE scenarios SET draft = ?, updated_at = ? WHERE id = ?')
      .run(draft, new Date().toISOString(), id);
  }

  /** Remplace la version publiée, ou la retire (null). Le numéro avance à chaque publication. */
  publishScenario(id: string, published: string | null): void {
    this.db
      .prepare('UPDATE scenarios SET published = ?, version = version + ? WHERE id = ?')
      .run(published, published === null ? 0 : 1, id);
  }

  deleteScenario(id: string): void {
    this.db.prepare('DELETE FROM scenarios WHERE id = ?').run(id);
    this.forgetGame(id);
  }

  /** Efface l’activation et les textes personnalisés d’un jeu supprimé. */
  forgetGame(id: string): void {
    this.db.prepare('DELETE FROM game_flags WHERE game_id = ?').run(id);
    this.clearGameOverrides(id);
  }

  listMediaGames(): { id: string; definition: string; updatedAt: string }[] {
    const rows = this.db.prepare('SELECT id, definition, updated_at FROM media_games ORDER BY updated_at').all() as {
      id: string;
      definition: string;
      updated_at: string;
    }[];
    return rows.map((r) => ({ id: r.id, definition: r.definition, updatedAt: r.updated_at }));
  }

  saveMediaGame(id: string, definition: string): void {
    this.db
      .prepare(
        'INSERT INTO media_games (id, definition, updated_at) VALUES (?, ?, ?) ON CONFLICT(id) DO UPDATE SET definition = excluded.definition, updated_at = excluded.updated_at',
      )
      .run(id, definition, new Date().toISOString());
  }

  deleteMediaGame(id: string): void {
    this.db.prepare('DELETE FROM media_games WHERE id = ?').run(id);
    this.db.prepare('DELETE FROM game_flags WHERE game_id = ?').run(id);
    this.clearGameOverrides(id);
  }

  listAssets(): AssetRow[] {
    return this.db
      .prepare('SELECT id, kind, mime, name, size, created_at FROM assets ORDER BY created_at DESC')
      .all() as AssetRow[];
  }

  getAsset(id: string): AssetRow | undefined {
    return this.db.prepare('SELECT id, kind, mime, name, size, created_at FROM assets WHERE id = ?').get(id) as
      AssetRow | undefined;
  }

  saveAsset(row: AssetRow): void {
    this.db
      .prepare('INSERT INTO assets (id, kind, mime, name, size, created_at) VALUES (?, ?, ?, ?, ?, ?)')
      .run(row.id, row.kind, row.mime, row.name, row.size, row.created_at);
  }

  deleteAsset(id: string): void {
    this.db.prepare('DELETE FROM assets WHERE id = ?').run(id);
  }

  stats(): Record<string, number> {
    const rows = this.db.prepare('SELECT key, value FROM stats').all() as {
      key: string;
      value: number;
    }[];
    return Object.fromEntries(rows.map((r) => [r.key, r.value]));
  }
}
