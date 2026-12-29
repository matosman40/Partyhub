/** Lecteur Dailymotion (bibliothèque officielle), chargé à la demande et une seule fois par page. */

export interface DailymotionState {
  playerIsPlaybackAllowed?: boolean;
  playerPlaybackPermissionReason?: string;
  /** Position dans la vidéo, en secondes. */
  videoTime?: number;
}

export interface DailymotionPlayer {
  play(): void;
  pause(): void;
  seek(seconds: number): void;
  setMute(muted: boolean): void;
  setVolume?(level: number): void;
  destroy(): void;
  on(event: string, listener: (state: DailymotionState) => void): void;
}

export interface DailymotionNamespace {
  createPlayer(
    containerId: string,
    options: { video: string; params?: Record<string, string | number | boolean> },
  ): Promise<DailymotionPlayer>;
  events: Record<string, string>;
}

declare global {
  interface Window {
    dailymotion?: DailymotionNamespace & { onScriptLoaded?: () => void };
  }
}

const LIBRARY = 'https://geo.dailymotion.com/libs/player.js';
const READY_TIMEOUT_MS = 12_000;

let library: Promise<DailymotionNamespace> | null = null;

export function loadDailymotion(): Promise<DailymotionNamespace> {
  if (window.dailymotion?.createPlayer) return Promise.resolve(window.dailymotion);
  library ??= new Promise<DailymotionNamespace>((resolve, reject) => {
    const script = document.createElement('script');
    const fail = () => {
      library = null;
      window.clearTimeout(timer);
      script.remove();
      reject(new Error('Lecteur Dailymotion injoignable'));
    };
    const timer = window.setTimeout(fail, READY_TIMEOUT_MS);
    const ready = () => {
      if (!window.dailymotion?.createPlayer) return;
      window.clearTimeout(timer);
      resolve(window.dailymotion);
    };
    // La bibliothèque appelle cette fonction quand elle est prête, parfois après la fin du chargement du script.
    window.dailymotion = { ...window.dailymotion, onScriptLoaded: ready } as Window['dailymotion'];
    script.src = LIBRARY;
    script.async = true;
    script.onload = ready;
    script.onerror = fail;
    document.head.appendChild(script);
  });
  return library;
}

/** Cadre simple, sans script : sert quand la bibliothèque ne peut pas se charger. */
export function dailymotionEmbedUrl(videoId: string, startSec: number, muted: boolean): string {
  const params = new URLSearchParams({
    video: videoId,
    startTime: String(Math.max(0, Math.floor(startSec))),
    mute: String(muted),
  });
  return `https://geo.dailymotion.com/player.html?${params.toString()}`;
}
