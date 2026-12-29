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
  refuse: () => void;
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
export function lireMessage(data: unknown): { etat?: number; erreur?: true } {
  if (typeof data !== 'string') return {};
  try {
    const m = JSON.parse(data) as { event?: string; info?: unknown };
    if (m.event === 'onError') return { erreur: true };
    if (m.event === 'onStateChange' && typeof m.info === 'number') return { etat: m.info };
    const info = m.info as { playerState?: unknown; errorCode?: unknown } | null | undefined;
    if (info && typeof info === 'object') {
      if (info.errorCode) return { erreur: true };
      if (typeof info.playerState === 'number') return { etat: info.playerState };
    }
  } catch {
    // Message d’un autre programme.
  }
  return {};
}

export function ouvrirYouTube(
  hote: HTMLElement,
  video: { videoId: string; debut: number; muet: boolean },
  evenements: EvenementsYouTube,
): CadreYouTube {
  const cadre = document.createElement('iframe');
  cadre.title = 'Vidéo YouTube';
  cadre.allow = 'autoplay; encrypted-media; picture-in-picture';
  // Sans adresse d’origine, YouTube refuse la lecture (« erreur 153 »).
  cadre.referrerPolicy = 'strict-origin-when-cross-origin';
  cadre.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;border:0';
  let etat: number | null = null;
  let entendu = false;
  let rappels = 0;

  const dire = (message: object) => cadre.contentWindow?.postMessage(JSON.stringify(message), SITE);
  const commande = (func: string, ...args: unknown[]) => dire({ event: 'command', func, args });
  const ecoute = (e: MessageEvent) => {
    if (e.origin !== SITE || e.source !== cadre.contentWindow) return;
    if (!entendu) {
      entendu = true;
      evenements.pret?.();
    }
    const lu = lireMessage(e.data);
    if (lu.erreur) return evenements.refuse();
    if (lu.etat === undefined || lu.etat === etat) return;
    etat = lu.etat;
    if (etat === LECTURE) evenements.joue();
    if (etat === FINI) evenements.fini();
  };
  window.addEventListener('message', ecoute);
  // Le lecteur ne parle qu’à qui s’annonce ; il n’écoute pas encore pendant son chargement.
  const rappel = window.setInterval(() => {
    if (entendu || ++rappels > RAPPELS_MAX) return window.clearInterval(rappel);
    dire({ event: 'listening', id: 1 });
  }, RAPPEL_MS);
  cadre.src = adresseCadre(video.videoId, video.debut, video.muet, window.location.origin);
  hote.appendChild(cadre);

  return {
    lire: () => commande('playVideo'),
    pause: () => commande('pauseVideo'),
    aller: (secondes) => commande('seekTo', secondes, true),
    muet: (oui) => commande(oui ? 'mute' : 'unMute'),
    volume: (niveau) => commande('setVolume', Math.round(niveau)),
    etat: () => etat,
    detruire: () => {
      window.clearInterval(rappel);
      window.removeEventListener('message', ecoute);
      cadre.remove();
    },
  };
}
