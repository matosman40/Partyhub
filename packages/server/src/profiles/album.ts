import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { sniffAudioMime, type PartieJouee } from '@partyhub/shared';
import type { Store } from '../db/store.js';

/**
 * Historique des parties, et album de la soirée. L’historique ne garde que des noms, des rangs et des points. L’album,
 * fermé au départ, garde les photos et les sons envoyés pendant les parties, seulement ceux des joueurs qui l’ont
 * accepté. Tout s’efface au bout de trente jours.
 */
export const ALBUM_JOURS = 30;
const JOUR_MS = 86_400_000;
/** Au-delà, les souvenirs les plus anciens partent d’abord. */
export const ALBUM_MAX_OCTETS = 300 * 1024 * 1024;
/** Par joueur et par partie : assez pour une manche de bruitages, pas pour remplir le disque. */
export const PAR_PARTIE = 6;
const PARTIES_VUES = 60;
const CLE = 'album_on';

/** Type d’une image d’après ses premiers octets. Rien d’autre n’est gardé, surtout pas du SVG. */
function typeImage(b: Buffer): string | null {
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') return 'image/webp';
  return null;
}

/** Photos et sons contenus dans une action de jeu, où qu’ils soient à deux niveaux près. */
export function mediasDans(payload: unknown, niveau = 0): Buffer[] {
  if (typeof payload === 'string') {
    const m = /^data:(?:image|audio)\/[a-z0-9]+(?:;codecs=[A-Za-z0-9.,-]+)?;base64,/.exec(payload);
    return m ? [Buffer.from(payload.slice(m[0].length), 'base64')] : [];
  }
  if (niveau > 2 || payload === null || typeof payload !== 'object') return [];
  return Object.values(payload).flatMap((v) => mediasDans(v, niveau + 1));
}

export class AlbumService {
  private readonly dossier: string;
  constructor(
    private readonly store: Store,
    dataDir: string,
    private readonly now: () => number = () => Date.now(),
  ) {
    this.dossier = path.join(dataDir, 'album');
  }

  get on(): boolean {
    return this.store.getKv(CLE) === '1';
  }
  setOn(on: boolean): void {
    this.store.setKv(CLE, on ? '1' : '0');
  }

  private get db() {
    return this.store.db;
  }
  private fichierDe = (id: string) => path.join(this.dossier, id);

  /** Garde les photos et les sons d’une action, si l’album est ouvert et que le joueur l’a accepté. */
  capter(e: { partieId: string; profileId: string | null; payload: unknown }): number {
    if (!this.on || !e.profileId) return 0;
    const accord = this.db.prepare('SELECT album FROM profiles WHERE id = ?').get(e.profileId) as
      { album: number } | undefined;
    if (accord?.album !== 1) return 0;
    let gardes = 0;
    for (const data of mediasDans(e.payload)) {
      const mime = typeImage(data) ?? sniffAudioMime(data);
      if (!mime || data.length < 200) continue;
      const deja = this.db
        .prepare('SELECT COUNT(*) AS n FROM album WHERE partie_id = ? AND profile_id = ?')
        .get(e.partieId, e.profileId) as { n: number };
      if (deja.n >= PAR_PARTIE) break;
      const id = randomUUID();
      mkdirSync(this.dossier, { recursive: true });
      writeFileSync(this.fichierDe(id), data, { mode: 0o600 });
      this.db
        .prepare('INSERT INTO album (id, partie_id, profile_id, mime, octets, cree) VALUES (?, ?, ?, ?, ?, ?)')
        .run(id, e.partieId, e.profileId, mime, data.length, this.now());
      gardes++;
    }
    return gardes;
  }

  /** Inscrit une partie terminée dans l’historique de ses joueurs. */
  terminer(partie: {
    id: string;
    gameId: string;
    jeu: string;
    joueurs: Array<{ profileId: string | null; name: string; rank: number; points: number }>;
  }): void {
    if (!partie.joueurs.some((j) => j.profileId)) return;
    const fait = this.db
      .prepare('INSERT OR IGNORE INTO parties (id, game_id, jeu, fin) VALUES (?, ?, ?, ?)')
      .run(partie.id, partie.gameId, partie.jeu, this.now());
    if (fait.changes === 0) return;
    const ajoute = this.db.prepare(
      'INSERT INTO partie_joueurs (partie_id, profile_id, name, rank, points) VALUES (?, ?, ?, ?, ?)',
    );
    for (const j of partie.joueurs) ajoute.run(partie.id, j.profileId, j.name, j.rank, Math.round(j.points));
  }

  historique(profileId: string): PartieJouee[] {
    const parties = this.db
      .prepare(
        `SELECT p.id, p.game_id, p.jeu, p.fin FROM parties p JOIN partie_joueurs j ON j.partie_id = p.id
         WHERE j.profile_id = ? ORDER BY p.fin DESC LIMIT ?`,
      )
      .all(profileId, PARTIES_VUES) as Array<{ id: string; game_id: string; jeu: string; fin: number }>;
    const joueurs = this.db.prepare(
      'SELECT profile_id, name, rank, points FROM partie_joueurs WHERE partie_id = ? ORDER BY rank, name',
    );
    const souvenirs = this.db.prepare(
      `SELECT a.id, a.mime, a.profile_id, j.name FROM album a
       LEFT JOIN partie_joueurs j ON j.partie_id = a.partie_id AND j.profile_id = a.profile_id
       WHERE a.partie_id = ? ORDER BY a.cree`,
    );
    return parties.map((p) => ({
      id: p.id,
      gameId: p.game_id,
      jeu: p.jeu,
      fin: p.fin,
      joueurs: (
        joueurs.all(p.id) as Array<{ profile_id: string | null; name: string; rank: number; points: number }>
      ).map((j) => ({ name: j.name, rank: j.rank, points: j.points, moi: j.profile_id === profileId })),
      souvenirs: (
        souvenirs.all(p.id) as Array<{ id: string; mime: string; profile_id: string; name: string | null }>
      ).map((s) => ({
        id: s.id,
        genre: s.mime.startsWith('image/') ? ('image' as const) : ('son' as const),
        auteur: s.name ?? 'Joueur',
        moi: s.profile_id === profileId,
      })),
    }));
  }

  /** Contenu d’un souvenir. Son identifiant, tiré au hasard, n’est connu que des joueurs de la partie. */
  contenu(id: string): { mime: string; data: Buffer } | null {
    const row = this.db.prepare('SELECT mime FROM album WHERE id = ?').get(id) as { mime: string } | undefined;
    if (!row || !existsSync(this.fichierDe(id))) return null;
    return { mime: row.mime, data: readFileSync(this.fichierDe(id)) };
  }

  private effacer(ids: string[]): void {
    const ligne = this.db.prepare('DELETE FROM album WHERE id = ?');
    for (const id of ids) {
      rmSync(this.fichierDe(id), { force: true });
      ligne.run(id);
    }
  }

  /** Efface un souvenir du joueur, ou tous les siens. */
  supprimer(profileId: string, id?: string): number {
    const rows = (
      id
        ? this.db.prepare('SELECT id FROM album WHERE profile_id = ? AND id = ?').all(profileId, id)
        : this.db.prepare('SELECT id FROM album WHERE profile_id = ?').all(profileId)
    ) as Array<{ id: string }>;
    this.effacer(rows.map((r) => r.id));
    return rows.length;
  }

  /** Le profil disparaît : ses souvenirs aussi, et son nom dans l’historique des autres. */
  oublier(profileId: string): void {
    this.supprimer(profileId);
    this.db
      .prepare("UPDATE partie_joueurs SET profile_id = NULL, name = 'Ancien joueur' WHERE profile_id = ?")
      .run(profileId);
  }

  /** Ménage : trente jours, les parties jamais finies, puis la place sur le disque. */
  purger(maxOctets = ALBUM_MAX_OCTETS): number {
    const vieux = this.db
      .prepare(
        `SELECT id FROM album WHERE cree < ?
         OR (cree < ? AND partie_id NOT IN (SELECT id FROM parties))`,
      )
      .all(this.now() - ALBUM_JOURS * JOUR_MS, this.now() - JOUR_MS) as Array<{ id: string }>;
    this.effacer(vieux.map((r) => r.id));
    const tous = this.db.prepare('SELECT id, octets FROM album ORDER BY cree').all() as Array<{
      id: string;
      octets: number;
    }>;
    let total = tous.reduce((n, r) => n + r.octets, 0);
    const trop: string[] = [];
    for (const r of tous) {
      if (total <= maxOctets) break;
      total -= r.octets;
      trop.push(r.id);
    }
    this.effacer(trop);
    return vieux.length + trop.length;
  }

  etat(): { on: boolean; souvenirs: number; octets: number } {
    const r = this.db.prepare('SELECT COUNT(*) AS n, COALESCE(SUM(octets), 0) AS o FROM album').get() as {
      n: number;
      o: number;
    };
    return { on: this.on, souvenirs: r.n, octets: r.o };
  }

  /** Vide tout l’album, à la demande de l’administrateur. */
  vider(): void {
    this.effacer((this.db.prepare('SELECT id FROM album').all() as Array<{ id: string }>).map((r) => r.id));
  }
}
