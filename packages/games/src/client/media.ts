import { useCallback, useEffect, useState } from 'react';

/**
 * Micro et caméra choisis sur cet appareil. Le choix est propre à l’appareil, pas au compte :
 * un téléphone a souvent deux caméras, une tablette un autre micro. Il est gardé dans le navigateur.
 * `null` signifie « appareil par défaut ».
 */
export interface MediaPrefs {
  microphoneId: string | null;
  cameraId: string | null;
}

export const MEDIA_PREFS_KEY = 'ph:media';

export const EMPTY_MEDIA_PREFS: MediaPrefs = { microphoneId: null, cameraId: null };

/** Lit les réglages enregistrés ; toute valeur inattendue retombe sur « appareil par défaut ». */
export function parseMediaPrefs(raw: string | null): MediaPrefs {
  if (!raw) return EMPTY_MEDIA_PREFS;
  try {
    const data = JSON.parse(raw) as Record<string, unknown> | null;
    if (!data || typeof data !== 'object') return EMPTY_MEDIA_PREFS;
    return {
      microphoneId: typeof data.microphoneId === 'string' && data.microphoneId ? data.microphoneId : null,
      cameraId: typeof data.cameraId === 'string' && data.cameraId ? data.cameraId : null,
    };
  } catch {
    return EMPTY_MEDIA_PREFS;
  }
}

/** Dernière valeur connue : sert si le stockage est refusé (navigation privée, données bloquées). */
let lastKnown: MediaPrefs = EMPTY_MEDIA_PREFS;

/** Diffusé dans la page à chaque écriture, pour que tous les composants restent d’accord. */
export const MEDIA_PREFS_EVENT = 'ph:media-prefs';

export function readMediaPrefs(): MediaPrefs {
  try {
    lastKnown = parseMediaPrefs(localStorage.getItem(MEDIA_PREFS_KEY));
  } catch {
    // Stockage refusé : on garde la dernière valeur connue de cette page.
  }
  return lastKnown;
}

export function saveMediaPrefs(prefs: MediaPrefs): void {
  lastKnown = prefs;
  try {
    localStorage.setItem(MEDIA_PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // Le choix vaut alors pour cette page seulement.
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent<MediaPrefs>(MEDIA_PREFS_EVENT, { detail: prefs }));
  }
}

/**
 * Contraintes getUserMedia pour le micro. `ideal` et non `exact` : si le micro choisi a été
 * débranché, le navigateur prend le micro par défaut au lieu d’échouer.
 */
export function audioConstraints(prefs: MediaPrefs): MediaTrackConstraints | true {
  return prefs.microphoneId ? { deviceId: { ideal: prefs.microphoneId } } : true;
}

/**
 * Contraintes getUserMedia pour la caméra. Une caméra choisie prime sur le sens (avant ou arrière),
 * qui ne sert qu’à défaut de choix.
 */
export function videoConstraints(prefs: MediaPrefs, facing?: 'user' | 'environment'): MediaTrackConstraints | true {
  if (prefs.cameraId) return { deviceId: { ideal: prefs.cameraId } };
  if (facing) return { facingMode: facing };
  return true;
}

/** Vrai si le navigateur sait demander le micro ou la caméra (le contexte doit être HTTPS). */
export function canUseMedia(): boolean {
  return typeof navigator !== 'undefined' && typeof navigator.mediaDevices?.getUserMedia === 'function';
}

/*
 * Autorisation unique. Un iPhone redemande l’accès à chaque ouverture du micro ou de la caméra. Une fois les appareils
 * préparés (`prepareDevices`), leurs flux restent ouverts, coupés, et chaque jeu en reçoit une copie : plus aucune
 * demande tant que la page reste ouverte.
 */
type Source = 'audio' | 'video';
const kept: Partial<Record<Source, MediaStreamTrack>> = {};
const keptListeners = new Set<() => void>();

function changed(): void {
  for (const listener of keptListeners) listener();
}

function keptTrack(kind: Source): MediaStreamTrack | null {
  const track = kept[kind];
  return track && track.readyState === 'live' ? track : null;
}

/** Copie d’un flux déjà autorisé, ou null. Le jeu arrête sa copie sans toucher à l’original. */
function borrow(kind: Source): MediaStream | null {
  const track = keptTrack(kind);
  if (!track) return null;
  const copy = track.clone();
  copy.enabled = true;
  return new MediaStream([copy]);
}

export function deviceReady(kind: 'micro' | 'camera'): boolean {
  return keptTrack(kind === 'micro' ? 'audio' : 'video') !== null;
}

export function onDevicesChange(listener: () => void): () => void {
  keptListeners.add(listener);
  return () => {
    keptListeners.delete(listener);
  };
}

/** Demande micro et caméra en une seule fois, et les garde prêts. Renvoie ce qui a été obtenu. */
export async function prepareDevices(prefs: MediaPrefs): Promise<{ micro: boolean; camera: boolean }> {
  const keep = (stream: MediaStream) => {
    for (const track of stream.getTracks()) {
      const kind = track.kind as Source;
      kept[kind]?.stop();
      // Coupé : rien n’est capté tant qu’aucun jeu ne le demande.
      track.enabled = false;
      kept[kind] = track;
    }
  };
  if (canUseMedia()) {
    const audio = audioConstraints(prefs);
    const video = videoConstraints(prefs, 'user');
    try {
      keep(await navigator.mediaDevices.getUserMedia({ audio, video }));
    } catch {
      // L’un des deux manque ou est refusé : on garde ce qui marche.
      await navigator.mediaDevices.getUserMedia({ audio }).then(keep, () => undefined);
      await navigator.mediaDevices.getUserMedia({ video }).then(keep, () => undefined);
    }
  }
  changed();
  return { micro: deviceReady('micro'), camera: deviceReady('camera') };
}

/** Éteint micro et caméra (sortie de la salle). */
export function releaseDevices(): void {
  for (const kind of ['audio', 'video'] as Source[]) {
    kept[kind]?.stop();
    delete kept[kind];
  }
  changed();
}

/** Demande le micro choisi sur cet appareil. Rejette si l’accès est refusé ou impossible. */
export function requestMicrophone(prefs: MediaPrefs): Promise<MediaStream> {
  const ready = borrow('audio');
  if (ready) return Promise.resolve(ready);
  return navigator.mediaDevices.getUserMedia({ audio: audioConstraints(prefs), video: false });
}

/** Demande la caméra choisie sur cet appareil. Rejette si l’accès est refusé ou impossible. */
export function requestCamera(prefs: MediaPrefs, facing?: 'user' | 'environment'): Promise<MediaStream> {
  // La caméra préparée est celle de face : l’autre se demande à part.
  const ready = facing === 'environment' ? null : borrow('video');
  if (ready) return Promise.resolve(ready);
  return navigator.mediaDevices.getUserMedia({ video: videoConstraints(prefs, facing), audio: false });
}

/**
 * Réglages micro et caméra de l’appareil, avec mise à jour immédiate dans les autres onglets.
 * Les jeux l’utilisent pour demander le bon appareil ; le choix se fait dans le profil ou le tiroir d’angle.
 */
export function useMediaPrefs(): [MediaPrefs, (patch: Partial<MediaPrefs>) => void] {
  const [prefs, setPrefs] = useState<MediaPrefs>(readMediaPrefs);

  useEffect(() => {
    // Changement dans la page (autre composant) ou dans un autre onglet.
    const onLocal = (event: Event) => setPrefs((event as CustomEvent<MediaPrefs>).detail);
    const onStorage = (event: StorageEvent) => {
      if (event.key === MEDIA_PREFS_KEY) setPrefs(parseMediaPrefs(event.newValue));
    };
    window.addEventListener(MEDIA_PREFS_EVENT, onLocal);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(MEDIA_PREFS_EVENT, onLocal);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  // Part de la valeur enregistrée (et non de l’état local) : aucun choix précédent n’est écrasé.
  const update = useCallback((patch: Partial<MediaPrefs>) => {
    saveMediaPrefs({ ...readMediaPrefs(), ...patch });
  }, []);

  return [prefs, update];
}
