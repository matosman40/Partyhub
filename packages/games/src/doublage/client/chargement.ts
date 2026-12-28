import { useEffect, useRef, type RefObject } from 'react';

type Agir = (type: string, payload?: unknown) => Promise<{ ok: boolean; error?: string }>;

/**
 * Prépare un extrait sur la TV : la vidéo se place sur sa première image, puis le serveur est prévenu qu’elle est prête
 * (« charge ») ou illisible (« refus »).
 */
export function useChargement(
  el: RefObject<HTMLVideoElement | null>,
  video: { cle: number; url: string; debut: number },
  onAction?: Agir,
): void {
  const agir = useRef(onAction);
  useEffect(() => {
    agir.current = onAction;
  });

  useEffect(() => {
    const v = el.current;
    if (!v) return;
    let fait = false;
    const pret = () => {
      if (fait || v.readyState < 3 || Math.abs(v.currentTime - video.debut) > 1) return;
      fait = true;
      void agir.current?.('charge', { cle: video.cle });
    };
    const viser = () => {
      v.currentTime = video.debut;
    };
    const casse = () => {
      // Commons garde plusieurs tailles du même film : la plus légère sert de secours.
      const secours = video.url.replace('.480p.vp9.webm', '.360p.vp9.webm');
      if (v.src !== secours) v.src = secours;
      else void agir.current?.('refus', { cle: video.cle });
    };
    v.pause();
    v.muted = true;
    if (v.readyState >= 1) viser();
    v.addEventListener('loadedmetadata', viser);
    for (const e of ['seeked', 'canplay', 'canplaythrough'] as const) v.addEventListener(e, pret);
    v.addEventListener('error', casse);
    if (v.error) casse();
    return () => {
      v.removeEventListener('loadedmetadata', viser);
      for (const e of ['seeked', 'canplay', 'canplaythrough'] as const) v.removeEventListener(e, pret);
      v.removeEventListener('error', casse);
    };
  }, [el, video.cle, video.url, video.debut]);
}
