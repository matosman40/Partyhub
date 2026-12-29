import { randomBytes } from 'node:crypto';
import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import type { Server } from 'node:http';
import type { TunnelView } from '@partyhub/shared';
import type { Logger } from '../logger.js';
import { DNS_WAIT_MS, waitForDns } from './dns.js';
import { openGateway } from './gateway.js';
import { workerSource } from './worker.js';

/**
 * Tunnel temporaire de Cloudflare : une adresse publique, tirée au hasard, sans compte ni nom de domaine. Il ne
 * s’ouvre que si l’administrateur l’a autorisé et que l’écran d’une salle le demande. Il se ferme sur demande, au bout
 * de huit heures, ou quand plus aucune salle n’est ouverte.
 */
export const TUNNEL_MAX_MS = 8 * 3_600_000;
export const TUNNEL_IDLE_MS = 30 * 60_000;
const START_TIMEOUT_MS = 45_000 + DNS_WAIT_MS;
const KEY = 'tunnel_allowed';
/** L’adresse reste ouverte même sans salle : on peut créer une partie loin de chez soi. */
const KEY_PERMANENT = 'tunnel_permanent';
const KEY_FIXE = 'tunnel_fixe';
const KEY_CLE = 'tunnel_fixe_cle';
const ANNONCE_MS = 10_000;
/** Cloudflare peut mettre une minute à faire connaître la nouvelle adresse à son programme. */
export const PROPAGATION_MS = 180_000;
/**
 * Chaque serveur de Cloudflare garde l’ancienne adresse jusqu’à une minute. Celui qui répond ici n’est pas forcément
 * celui des téléphones : une bonne réponse avant ce délai ne prouve rien pour eux.
 */
const STABILITE_MS = 75_000;
/** Entre deux relances d’une adresse fixe qui ne suit pas. */
const RELANCE_FIXE_MS = 30_000;
/** Adresse permanente en panne : on insiste de moins en moins, car Cloudflare limite les ouvertures. */
const REPRISES_MS = [60_000, 2 * 60_000, 5 * 60_000, 10 * 60_000];
/** Contrôles ratés d’affilée avant d’agir : une coupure de quelques secondes ne doit déranger personne. */
const RATES_MAX = 2;
/** Réponse de Cloudflare quand plus aucun outil n’est branché sur l’adresse. */
const TUNNEL_PERDU = 530;
const pause = (ms: number, signal: AbortSignal): Promise<void> =>
  sleep(ms, undefined, { signal, ref: false }).catch(() => undefined);
/** Seules les adresses gratuites de Cloudflare sont acceptées : la clé ne part jamais ailleurs. */
export const ADRESSE_FIXE = /^https:\/\/[a-z0-9-]+\.(?:pages|[a-z0-9-]+\.workers)\.dev$/;

/** Adresse publique dans une ligne de cloudflared. L’adresse de son propre service, citée dans ses erreurs, est ignorée. */
export function tunnelUrlIn(line: string): string | null {
  const found = /https:\/\/([a-z0-9]+(?:-[a-z0-9]+)+)\.trycloudflare\.com/.exec(line);
  return found ? found[0] : null;
}

export interface TunnelOptions {
  main: Server;
  kv: { getKv(key: string): string | undefined; setKv(key: string, value: string): void };
  logger: Logger;
  roomCount: () => number;
  onChange?: (view: TunnelView) => void;
  /** Programme et arguments placés avant ceux du tunnel (remplacés dans les tests). */
  command?: readonly string[];
  now?: () => number;
  /** Attend que l’adresse soit joignable (remplacé dans les tests). */
  reachable?: (url: string, signal: AbortSignal) => Promise<void>;
  /** Délai laissé à l’adresse fixe pour mener à ce serveur (raccourci dans les tests). */
  propagationMs?: number;
  relanceMs?: number;
  stabiliteMs?: number;
  /** Appel du Worker de l’adresse fixe (remplacé dans les tests). */
  fetch?: typeof fetch;
}

function findBinary(): string | null {
  const wanted = process.env.CLOUDFLARED_BIN?.trim();
  if (wanted) return existsSync(wanted) ? wanted : null;
  const dirs = (process.env.PATH ?? '').split(path.delimiter).filter(Boolean);
  return dirs.map((dir) => path.join(dir, 'cloudflared')).find((file) => existsSync(file)) ?? null;
}

export class TunnelService {
  private state: TunnelView['state'] = 'off';
  private url: string | null = null;
  private error: string | null = null;
  private child: ChildProcess | null = null;
  private gateway: { port: number; close: () => void } | null = null;
  private fixeErreur: string | null = null;
  /** L’adresse fixe mène à ce serveur, vérifié. */
  private fixePrete = false;
  private suivi: AbortController | null = null;
  private pannes = 0;
  private perdus = 0;
  private fixeRates = 0;
  private panneA = 0;
  private startedAt = 0;
  private lastRoomAt = 0;
  private waiting: AbortController | null = null;
  private timer: NodeJS.Timeout | undefined;
  private watch: NodeJS.Timeout | undefined;
  private readonly command: readonly string[] | null;
  private readonly now: () => number;

  constructor(private readonly options: TunnelOptions) {
    const binary = findBinary();
    this.command = options.command ?? (binary ? [binary] : null);
    this.now = options.now ?? (() => Date.now());
  }

  get permanent(): boolean {
    return this.options.kv.getKv(KEY_PERMANENT) === '1';
  }

  setPermanent(on: boolean): void {
    if (on === this.permanent) return;
    this.options.kv.setKv(KEY_PERMANENT, on ? '1' : '0');
    this.options.logger.info({ event: 'tunnel.permanent', on }, 'Adresse laissée ouverte : réglage modifié');
    this.veiller();
  }

  /** Ouvre, ou rouvre après une panne, l’adresse qui doit rester ouverte. Appelé au démarrage puis chaque minute. */
  veiller(): void {
    if (!this.permanent || !this.allowed || !this.command) return;
    const delai = REPRISES_MS[Math.min(this.pannes, REPRISES_MS.length) - 1] ?? 0;
    if (this.state === 'off' || (this.state === 'error' && this.now() - this.panneA >= delai)) void this.start();
  }

  get allowed(): boolean {
    return this.options.kv.getKv(KEY) === '1';
  }

  view(): TunnelView {
    return {
      available: this.command !== null,
      allowed: this.allowed,
      state: this.state,
      // L’adresse fixe si elle a répondu, sinon celle du tunnel : on peut toujours inviter.
      url: this.state === 'on' ? (this.fixePrete && this.fixe ? this.fixe : this.url) : null,
      error: this.error,
      fixed: this.fixe ? { url: this.fixe, error: this.fixeErreur, ready: this.fixePrete } : null,
    };
  }

  /** Adresses par lesquelles ce serveur est joignable maintenant. Celle du tunnel marche toujours en premier. */
  publiques(): string[] {
    if (this.state !== 'on') return [];
    const fixe = this.fixePrete ? this.fixe : null;
    return [fixe, this.url].filter((a): a is string => Boolean(a));
  }

  private get fixe(): string | null {
    return this.options.kv.getKv(KEY_FIXE) || null;
  }

  /** Programme du Worker, avec sa clé, tirée au hasard la première fois. */
  worker(): string {
    let cle = this.options.kv.getKv(KEY_CLE);
    if (!cle) this.options.kv.setKv(KEY_CLE, (cle = randomBytes(32).toString('hex')));
    return workerSource(cle);
  }

  /** Enregistre l’adresse fixe, ou l’oublie (chaîne vide), et l’essaie tout de suite. */
  async setFixed(adresse: string): Promise<{ ok: true } | { ok: false; error: string }> {
    const propre = adresse.trim().toLowerCase().replace(/\/+$/, '');
    if (propre && !ADRESSE_FIXE.test(propre)) {
      return { ok: false, error: 'Adresse attendue : https://nom.pages.dev' };
    }
    if (propre !== this.fixe) await this.annoncer('');
    this.options.kv.setKv(KEY_FIXE, propre);
    this.suivi?.abort();
    this.fixeErreur = null;
    this.fixePrete = false;
    this.options.logger.info({ event: 'tunnel.fixed', on: propre !== '' }, 'Adresse fixe modifiée');
    if (propre) await this.annoncer(this.state === 'on' ? (this.url ?? '') : '');
    if (propre && this.state === 'on') void this.suivreFixe();
    this.changed();
    return { ok: true };
  }

  /** Dit au Worker vers quel tunnel envoyer les invités. Chaîne vide : la maison est fermée. */
  private async annoncer(adresse: string): Promise<void> {
    const fixe = this.fixe;
    const cle = this.options.kv.getKv(KEY_CLE);
    if (!fixe) return;
    if (!cle) {
      this.fixeErreur = 'Téléchargez d’abord le programme et déposez-le chez Cloudflare.';
      return;
    }
    let erreur: string | null = null;
    try {
      const res = await (this.options.fetch ?? fetch)(`${fixe}/__partyhub/adresse`, {
        method: 'PUT',
        headers: { authorization: `Bearer ${cle}`, 'content-type': 'application/json' },
        body: JSON.stringify({ adresse }),
        redirect: 'error',
        signal: AbortSignal.timeout(ANNONCE_MS),
      });
      if (res.status === 403) erreur = 'Le programme en ligne n’a pas la bonne clé. Déposez-le à nouveau.';
      else if (res.status === 500)
        erreur = 'Il manque la liaison KV « ADRESSE », ou le dépôt fait après l’avoir ajoutée.';
      else if (!res.ok || ((await res.json()) as { ok?: unknown }).ok !== true) {
        erreur = 'Cette adresse ne contient pas le programme de PartyHub.';
      }
    } catch {
      erreur = 'L’adresse fixe ne répond pas.';
    }
    this.fixeErreur = erreur;
    if (erreur) this.options.logger.warn({ event: 'tunnel.fixed-failed' }, erreur);
  }

  /**
   * Un QR code affiché trop tôt mènerait à « La fête n’est pas ouverte ». L’adresse temporaire sert donc à inviter tout
   * de suite, et l’adresse fixe prend sa place quand elle mène vraiment ici. Si elle tarde, on la relance sans fin :
   * une panne d’une minute chez Cloudflare ne doit pas la condamner pour la soirée.
   */
  private async suivreFixe(): Promise<void> {
    this.suivi?.abort();
    const suivi = (this.suivi = new AbortController());
    const { signal } = suivi;
    this.fixePrete = false;
    while (!signal.aborted && this.fixe && this.url) {
      const avant = this.fixeErreur;
      await this.annoncer(this.url);
      if (signal.aborted) return;
      const annoncee = !this.fixeErreur;
      // Acceptée ne veut pas dire joignable : la raison du retard reste affichée jusqu’à la preuve du contraire.
      if (annoncee) this.fixeErreur = avant;
      if (annoncee && (await this.fixeRepond(signal))) {
        if (signal.aborted) return;
        this.fixeErreur = null;
        this.fixePrete = true;
        this.fixeRates = 0;
        this.options.logger.info({ event: 'tunnel.fixed-on' }, 'Adresse fixe en service');
        this.changed();
        return;
      }
      if (signal.aborted) return;
      if (annoncee) {
        this.fixeErreur = 'L’adresse fixe tarde à suivre, on la relance.';
        this.options.logger.warn({ event: 'tunnel.fixed-slow' }, this.fixeErreur);
      }
      this.changed();
      await pause(this.options.relanceMs ?? RELANCE_FIXE_MS, signal);
    }
  }

  /** Vrai quand l’adresse fixe mène à ce serveur ; faux si elle tarde trop. */
  private async fixeRepond(signal: AbortSignal): Promise<boolean> {
    const limite = Date.now() + (this.options.propagationMs ?? PROPAGATION_MS);
    await pause(this.options.stabiliteMs ?? STABILITE_MS, signal);
    while (!signal.aborted) {
      try {
        const res = await (this.options.fetch ?? fetch)(`${this.fixe}/api/health`, {
          redirect: 'error',
          signal: AbortSignal.timeout(ANNONCE_MS),
        });
        if (res.ok && ((await res.json()) as { ok?: unknown }).ok === true) return true;
      } catch {
        // Pas encore : on réessaie.
      }
      if (Date.now() >= limite) return false;
      await pause(2000, signal);
    }
    return false;
  }

  setAllowed(on: boolean): void {
    this.options.kv.setKv(KEY, on ? '1' : '0');
    this.options.logger.info({ event: 'tunnel.allowed', on }, 'Invités à distance : autorisation modifiée');
    if (!on) this.stop();
    else this.veiller();
    this.changed();
  }

  async start(): Promise<{ ok: true } | { ok: false; error: string }> {
    if (!this.command) return { ok: false, error: 'Cette installation ne contient pas l’outil de Cloudflare.' };
    if (!this.allowed) return { ok: false, error: 'À autoriser d’abord dans Administration → Système.' };
    if (this.state === 'on' || this.state === 'starting') return { ok: true };
    this.state = 'starting';
    this.url = null;
    // La raison d’une panne reste affichée pendant une reprise : sinon l’écran semblerait attendre pour rien.
    this.startedAt = this.lastRoomAt = this.now();
    this.changed();
    try {
      const gateway = await openGateway(this.options.main, () => this.options.kv.getKv(KEY_CLE) || null);
      // Arrêt demandé pendant l’ouverture.
      if (this.view().state !== 'starting') {
        gateway.close();
        return { ok: true };
      }
      this.gateway = gateway;
      this.launch(gateway.port);
    } catch (err) {
      this.fail('L’entrée des invités n’a pas pu s’ouvrir.', (err as Error).message);
      return { ok: false, error: this.error ?? 'Le tunnel n’a pas démarré.' };
    }
    return { ok: true };
  }

  private launch(port: number): void {
    const [program, ...before] = this.command!;
    const child = spawn(program!, [...before, 'tunnel', '--no-autoupdate', '--url', `http://127.0.0.1:${port}`], {
      stdio: ['ignore', 'ignore', 'pipe'],
      // Ni clés ni mots de passe : l’outil ne reçoit que de quoi démarrer. Son dossier vide évite un ancien réglage.
      env: {
        PATH: process.env.PATH,
        HOME: tmpdir(),
        ...(process.env.CLOUDFLARED_CA ? { SSL_CERT_FILE: process.env.CLOUDFLARED_CA } : {}),
      },
    });
    this.child = child;
    let last = '';
    let rest = '';
    let registered = false;
    const line = (text: string) => {
      const url = tunnelUrlIn(text);
      if (url) this.url = url;
      if (/registered tunnel connection/i.test(text)) registered = true;
      if (/\b(ERR|error)\b/.test(text)) last = text.slice(0, 300);
      if (this.url && registered && this.state === 'starting') {
        if (this.waiting) return;
        const waiting = (this.waiting = new AbortController());
        void (this.options.reachable ?? waitForDns)(this.url, waiting.signal)
          .catch(() => undefined)
          .then(() => {
            // Fermé, ou relancé, pendant l’attente.
            if (waiting.signal.aborted || this.child !== child) return;
            clearTimeout(this.timer);
            this.state = 'on';
            this.error = null;
            this.pannes = 0;
            this.options.logger.info({ event: 'tunnel.on' }, 'Invités à distance : adresse ouverte');
            this.changed();
            void this.suivreFixe();
          });
      }
    };
    child.stderr!.setEncoding('utf8');
    child.stderr!.on('data', (chunk: string) => {
      if (this.child !== child) return;
      const lines = (rest + chunk).split('\n');
      rest = lines.pop()!.slice(-2000);
      lines.forEach(line);
    });
    child.once('error', (err) => {
      if (this.child === child) this.fail('L’outil de Cloudflare n’a pas démarré.', err.message);
    });
    child.once('exit', (code) => {
      if (this.child === child) this.fail('La connexion à Cloudflare s’est arrêtée. Relancez-la.', `${code} ${last}`);
    });
    this.timer = setTimeout(
      () => this.fail('Cloudflare ne répond pas. Vérifiez la connexion internet du serveur.', last),
      START_TIMEOUT_MS,
    );
    this.timer.unref();
    this.watch = setInterval(() => {
      this.check();
      void this.controler();
    }, 60_000);
    this.watch.unref();
  }

  /**
   * L’outil peut tourner encore alors que Cloudflare a oublié l’adresse, après une coupure d’internet par exemple. Les
   * téléphones liraient « La fête n’est pas ouverte » toute la soirée. On passe donc par l’extérieur, comme eux.
   */
  async controler(): Promise<void> {
    const { url } = this;
    if (this.state !== 'on' || !url) return;
    const statut = await this.statut(url);
    if (this.state !== 'on' || this.url !== url) return;
    // Seule cette réponse prouve la perte : un filtre DNS à la maison peut aussi cacher une adresse qui marche.
    this.perdus = statut === TUNNEL_PERDU ? this.perdus + 1 : 0;
    if (this.perdus >= RATES_MAX) {
      this.options.logger.warn({ event: 'tunnel.lost' }, 'Adresse perdue par Cloudflare : on en ouvre une autre');
      this.release();
      this.state = 'off';
      await this.start();
      return;
    }
    if (!this.fixePrete || !this.fixe) return;
    const fixe = await this.statut(this.fixe);
    if (!this.fixePrete || this.url !== url) return;
    this.fixeRates = fixe === 200 ? 0 : this.fixeRates + 1;
    if (this.fixeRates >= RATES_MAX) {
      this.fixeErreur = 'L’adresse fixe ne mène plus à ce serveur, on la relance.';
      this.options.logger.warn({ event: 'tunnel.fixed-lost', statut: fixe }, this.fixeErreur);
      void this.suivreFixe();
      this.changed();
    }
  }

  /** Code reçu en passant par cette adresse publique ; 0 si rien ne répond. */
  private async statut(adresse: string): Promise<number> {
    try {
      const res = await (this.options.fetch ?? fetch)(`${adresse}/api/health`, {
        redirect: 'manual',
        signal: AbortSignal.timeout(ANNONCE_MS),
      });
      await res.body?.cancel();
      return res.status;
    } catch {
      return 0;
    }
  }

  /** Ferme une adresse oubliée. */
  check(): void {
    if (this.state !== 'on' || this.permanent) return;
    const now = this.now();
    if (this.options.roomCount() > 0) this.lastRoomAt = now;
    if (now - this.startedAt >= TUNNEL_MAX_MS || now - this.lastRoomAt >= TUNNEL_IDLE_MS) {
      this.options.logger.info({ event: 'tunnel.idle' }, 'Invités à distance : adresse fermée automatiquement');
      this.stop();
    }
  }

  stop(): void {
    const was = this.state;
    this.release();
    if (was === 'on') void this.annoncer('');
    this.state = 'off';
    this.error = null;
    if (was !== 'off') this.changed();
  }

  private fail(message: string, detail: string): void {
    this.options.logger.warn({ event: 'tunnel.failed', detail }, message);
    this.release();
    this.state = 'error';
    this.pannes++;
    this.panneA = this.now();
    // Cloudflare refuse les ouvertures trop rapprochées : relancer aussitôt prolongerait le blocage.
    this.error = /\b(?:429|1015)\b|too many requests|rate.?limit/i.test(detail)
      ? 'Cloudflare limite les ouvertures. Réessayez dans quelques minutes.'
      : message;
    this.changed();
  }

  private release(): void {
    clearTimeout(this.timer);
    clearInterval(this.watch);
    this.waiting?.abort();
    this.suivi?.abort();
    this.suivi = null;
    this.fixePrete = false;
    this.waiting = null;
    this.perdus = this.fixeRates = 0;
    const child = this.child;
    this.child = null;
    if (child && child.exitCode === null) child.kill('SIGTERM');
    this.gateway?.close();
    this.gateway = null;
    this.url = null;
  }

  private changed(): void {
    this.options.onChange?.(this.view());
  }
}
