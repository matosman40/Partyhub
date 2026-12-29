/**
 * Lecteur YouTube officiel dans un cadre, piloté par ses messages. Aucun script de YouTube n’est chargé dans la page :
 * c’est la méthode de CinéMaison, qui se lance aussi sur une télévision.
 */

const SITE = 'https://www.youtube-nocookie.com';
/** États du lecteur : fini, en lecture. */
const FINI = 0;
const LECTURE = 1;
const RAPPEL_MS = 400;
const RAPPELS_MAX = 25;

export interface EvenementsYouTube {
  /** Le lecteur répond. */
  pret?: () => void;
  joue: () => void;
  fini: () => void;
  /** Code du lecteur : 100 vidéo retirée, 101 et 150 lecture interdite sur ce site. */
  refuse: (code?: number) => void;
  /** Position dans la vidéo, en secondes, annoncée plusieurs fois par seconde. */
  position?: (secondes: number) => void;
}

export interface CadreYouTube {
  lire(): void;
  pause(): void;
  aller(secondes: number): void;
  muet(oui: boolean): void;
  /** De 0 à 100. */
  volume(niveau: number): void;
  /** Dernier état annoncé, ou null si le lecteur n’a encore rien dit. */
  etat(): number | null;
  detruire(): void;
}

export function adresseCadre(videoId: string, debut: number, muet: boolean, origine: string): string {
  const params = new URLSearchParams({
    autoplay: '1',
    mute: muet ? '1' : '0',
    start: String(Math.max(0, Math.floor(debut))),
    controls: '0',
    disablekb: '1',
    fs: '0',
    rel: '0',
    playsinline: '1',
    iv_load_policy: '3',
    enablejsapi: '1',
    hl: 'fr',
    origin: origine,
  });
  return `${SITE}/embed/${encodeURIComponent(videoId)}?${params}`;
}

/** Ce que dit un message du lecteur : son état, une erreur, ou rien d’utile. */
export function lireMessage(data: unknown): { etat?: number; erreur?: true; code?: number; position?: number } {
  if (typeof data !== 'string') return {};
  try {
    const m = JSON.parse(data) as { event?: string; info?: unknown };
    if (m.event === 'onError') return { erreur: true, ...(typeof m.info === 'number' ? { code: m.info } : {}) };
    if (m.event === 'onStateChange' && typeof m.info === 'number') return { etat: m.info };
    const info = m.info as { playerState?: unknown; errorCode?: unknown; currentTime?: unknown } | null | undefined;
    if (info && typeof info === 'object') {
      if (info.errorCode) return { erreur: true };
      return {
        ...(typeof info.playerState === 'number' ? { etat: info.playerState } : {}),
        ...(typeof info.currentTime === 'number' ? { position: info.currentTime } : {}),
      };
    }
  } catch {
    // Message d’un autre programme.
  }
  return {};
}

/** Adresse IP ou nom sans domaine : YouTube y refuse les vraies chansons (erreur 150). */
export const adresseSansDomaine = (hostname: string): boolean =>
  /^[\d.]+$/.test(hostname) ||
  hostname.startsWith('[') ||
  !hostname.includes('.') ||
  /\.(?:local|lan|home)$/.test(hostname);

/** Temps laissé à une adresse publique pour montrer sa page. */
const RELAIS_MS = 6000;
/** YouTube n’a pas dit un mot : il est bloqué ou injoignable. */
const SILENCE_MS = 15_000;

/** Adresses publiques du serveur, essayées avant la page elle-même. */
async function relaisPossibles(): Promise<string[]> {
  if (!adresseSansDomaine(window.location.hostname)) return [];
  try {
    const res = await fetch('/api/lecteur-youtube', { cache: 'no-store' });
    const { bases } = (await res.json()) as { bases?: unknown };
    return Array.isArray(bases) ? bases.filter((b): b is string => typeof b === 'string') : [];
  } catch {
    return [];
  }
}

export function ouvrirYouTube(
  hote: HTMLElement,
  video: { videoId: string; debut: number; muet: boolean },
  evenements: EvenementsYouTube,
): CadreYouTube {
  let cadre: HTMLIFrameElement | null = null;
  let origine = SITE;
  let etat: number | null = null;
  let entendu = false;
  let relaisVu = false;
  let ferme = false;
  let rappel: number | undefined;
  let garde: number | undefined;

  const dire = (message: object) => cadre?.contentWindow?.postMessage(JSON.stringify(message), origine);
  const commande = (func: string, ...args: unknown[]) => dire({ event: 'command', func, args });
  const ecoute = (e: MessageEvent) => {
    if (!cadre || e.origin !== origine || e.source !== cadre.contentWindow) return;
    if (typeof e.data === 'string' && e.data.includes('"relais"')) {
      relaisVu = true;
      return;
    }
    if (!entendu) {
      entendu = true;
      window.clearTimeout(garde);
      evenements.pret?.();
    }
    const lu = lireMessage(e.data);
    if (lu.erreur) return evenements.refuse(lu.code);
    if (lu.position !== undefined && (lu.etat ?? etat) === LECTURE) evenements.position?.(lu.position);
    if (lu.etat === undefined || lu.etat === etat) return;
    etat = lu.etat;
    if (etat === LECTURE) evenements.joue();
    if (etat === FINI) evenements.fini();
  };
  window.addEventListener('message', ecoute);

  /** Ouvre le lecteur par cette adresse publique, ou directement (`null`). */
  function ouvrir(base: string | null): void {
    cadre?.remove();
    window.clearInterval(rappel);
    relaisVu = false;
    origine = base ?? SITE;
    cadre = document.createElement('iframe');
    cadre.title = 'Vidéo YouTube';
    cadre.allow = 'autoplay; encrypted-media; picture-in-picture';
    // Sans adresse d’origine, YouTube refuse la lecture (« erreur 153 »).
    cadre.referrerPolicy = 'strict-origin-when-cross-origin';
    cadre.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;border:0';
    cadre.src = base
      ? `${base}/lecteur-youtube?${new URLSearchParams({
          v: video.videoId,
          d: String(Math.max(0, Math.floor(video.debut))),
          m: video.muet ? '1' : '0',
        })}`
      : adresseCadre(video.videoId, video.debut, video.muet, window.location.origin);
    hote.appendChild(cadre);
    // Le lecteur ne parle qu’à qui s’annonce ; il n’écoute pas encore pendant son chargement.
    let rappels = 0;
    rappel = window.setInterval(() => {
      if (entendu || ++rappels > RAPPELS_MAX) return window.clearInterval(rappel);
      dire({ event: 'listening', id: 1 });
    }, RAPPEL_MS);
  }

  void (async () => {
    for (const base of await relaisPossibles()) {
      if (ferme) return;
      ouvrir(base);
      const limite = performance.now() + RELAIS_MS;
      while (!relaisVu && !ferme && performance.now() < limite) await new Promise((r) => window.setTimeout(r, 100));
      if (relaisVu || ferme) break;
    }
    if (ferme) return;
    if (!relaisVu) ouvrir(null);
    if (!entendu) garde = window.setTimeout(() => !ferme && evenements.refuse(), SILENCE_MS);
  })();

  return {
    lire: () => commande('playVideo'),
    pause: () => commande('pauseVideo'),
    aller: (secondes) => commande('seekTo', secondes, true),
    muet: (oui) => commande(oui ? 'mute' : 'unMute'),
    volume: (niveau) => commande('setVolume', Math.round(niveau)),
    etat: () => etat,
    detruire: () => {
      ferme = true;
      window.clearInterval(rappel);
      window.clearTimeout(garde);
      window.removeEventListener('message', ecoute);
      cadre?.remove();
    },
  };
}
