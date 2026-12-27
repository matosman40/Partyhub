/**
 * Certificat local : sur le réseau de la maison, PartyHub est servi avec un certificat que les téléphones ne
 * connaissent pas. Tant qu’il n’est pas installé, un iPhone refuse la connexion rapide, le micro redemande son
 * autorisation, et la page peut ne pas se rouvrir.
 */

const PRIVATE_HOST =
  /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.)|\.(local|lan|home|internal)$|^\[?f[cd][0-9a-f]{2}:/i;

/** Vrai si l’adresse est servie en HTTPS avec, très probablement, le certificat interne. Fonction pure. */
export function usesLocalCertificate(url: { protocol: string; hostname: string }): boolean {
  return url.protocol === 'https:' && PRIVATE_HOST.test(url.hostname);
}

const TRUST_TIMEOUT_MS = 4000;

/** Essaie la connexion rapide : elle n’aboutit que si l’appareil fait confiance au certificat. */
export function checkTrust(url: { protocol: string; hostname: string; host: string }): Promise<boolean> {
  if (!usesLocalCertificate(url) || typeof WebSocket === 'undefined') return Promise.resolve(true);
  return new Promise((resolve) => {
    let socket: WebSocket | null = null;
    const finish = (trusted: boolean) => {
      window.clearTimeout(timer);
      resolve(trusted);
      if (socket) {
        socket.onopen = socket.onerror = socket.onclose = null;
        socket.close();
      }
    };
    const timer = window.setTimeout(() => finish(false), TRUST_TIMEOUT_MS);
    try {
      socket = new WebSocket(`wss://${url.host}/socket.io/?EIO=4&transport=websocket`);
      socket.onopen = () => finish(true);
      socket.onerror = () => finish(false);
      socket.onclose = () => finish(false);
    } catch {
      finish(false);
    }
  });
}

/** Page à rouvrir après la page du certificat. Seules les pages du joueur sont acceptées ; sinon, la saisie du code. */
export function pageDeRetour(search: string): string {
  const wanted = new URLSearchParams(search).get('retour') ?? '';
  return /^\/(?:j\/\d{4,6}|join)$/.test(wanted) ? wanted : '/join';
}

/** Adresse de la page du certificat, qui sait revenir à la page `from`. */
export function lienCertificat(from: string): string {
  return `/certificat?retour=${encodeURIComponent(pageDeRetour(`?retour=${encodeURIComponent(from)}`))}`;
}

const DONE_KEY = 'ph:certificat-vu';

/** Le joueur a dit qu’il avait déjà le certificat, ou qu’il n’en voulait pas : on ne lui en parle plus. */
export function certificatVu(): boolean {
  try {
    return localStorage.getItem(DONE_KEY) === '1';
  } catch {
    return false;
  }
}

export function noterCertificatVu(): void {
  try {
    localStorage.setItem(DONE_KEY, '1');
  } catch {
    /* le rappel reviendra à la prochaine page */
  }
}
