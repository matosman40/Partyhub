import { createHash, randomBytes } from 'node:crypto';
import { hashPassword, LoginLimiter, verifyPassword } from '../auth.js';

/**
 * Mot de passe d’hôte : il permet de créer une partie par l’adresse publique, quand on n’est pas chez soi. Il est
 * distinct de celui de l’administration, qui reste fermée depuis internet : le perdre ne donne accès à aucun réglage.
 */
const KEY_MDP = 'hote_distance_mdp';
const KEY_SESSIONS = 'hote_distance_sessions';
export const HOTE_COOKIE = 'ph_hote';
export const HOTE_SESSION_MS = 30 * 24 * 60 * 60 * 1000;
export const HOTE_MDP_MIN = 8;
const MAX_SESSIONS = 20;

const empreinte = (jeton: string) => createHash('sha256').update(jeton).digest('hex');

interface Session {
  h: string;
  fin: number;
}

export class HoteDistance {
  private readonly parAdresse = new LoginLimiter(5);
  /** Toutes adresses confondues : changer d’adresse ne donne pas d’essais en plus. */
  private readonly partout = new LoginLimiter(40);

  constructor(
    private readonly kv: { getKv(key: string): string | undefined; setKv(key: string, value: string): void },
    private readonly now: () => number = Date.now,
  ) {}

  get possible(): boolean {
    return Boolean(this.kv.getKv(KEY_MDP));
  }

  /** Change le mot de passe (vide : interdit la création à distance). Les appareils déjà admis sont oubliés. */
  async regler(motDePasse: string): Promise<void> {
    this.kv.setKv(KEY_MDP, motDePasse ? await hashPassword(motDePasse) : '');
    this.kv.setKv(KEY_SESSIONS, '[]');
  }

  /** Jeton pour cet appareil, ou la raison du refus. */
  async entrer(motDePasse: string, ip: string): Promise<{ jeton: string } | { refus: 'trop' | 'faux' }> {
    if (!this.parAdresse.allow(ip) || !this.partout.allow('*')) return { refus: 'trop' };
    // Compté avant la vérification : une rafale simultanée ne passe pas à côté.
    this.parAdresse.hit(ip);
    this.partout.hit('*');
    const attendu = this.kv.getKv(KEY_MDP);
    if (!attendu || !motDePasse || !(await verifyPassword(motDePasse, attendu))) return { refus: 'faux' };
    this.parAdresse.reset(ip);
    const jeton = randomBytes(32).toString('base64url');
    const sessions = [...this.sessions(), { h: empreinte(jeton), fin: this.now() + HOTE_SESSION_MS }];
    this.kv.setKv(KEY_SESSIONS, JSON.stringify(sessions.slice(-MAX_SESSIONS)));
    return { jeton };
  }

  admis(jeton: string | undefined): boolean {
    if (!jeton || !this.possible) return false;
    const h = empreinte(jeton);
    return this.sessions().some((s) => s.h === h);
  }

  private sessions(): Session[] {
    try {
      const lues = JSON.parse(this.kv.getKv(KEY_SESSIONS) ?? '[]') as Session[];
      return Array.isArray(lues) ? lues.filter((s) => s.fin > this.now()) : [];
    } catch {
      return [];
    }
  }
}
