import { useContext, useEffect, useRef } from 'react';
import { PauseContext } from '../../client/hooks.js';

/**
 * Horloge de l’extrait : position en millisecondes depuis la première image, négative pendant le compte à rebours.
 * Elle se déduit de l’heure de fin donnée par le serveur, la même pour la TV et les téléphones.
 */
export function usePosition(endsAt: number, serverNow: number, dureeMs: number): () => number {
  const paused = useContext(PauseContext);
  const ref = useRef({ endsAt, serverNow, dureeMs, paused, recu: performance.now() });
  if (ref.current.serverNow !== serverNow || ref.current.endsAt !== endsAt || ref.current.paused !== paused) {
    ref.current = { endsAt, serverNow, dureeMs, paused, recu: performance.now() };
  }
  ref.current.dureeMs = dureeMs;
  const lire = useRef(() => {
    const h = ref.current;
    const ecoule = h.paused ? 0 : performance.now() - h.recu;
    return h.dureeMs - (h.endsAt - h.serverNow - ecoule);
  });
  return lire.current;
}

/** Appelle `f` à chaque image tant que `actif` est vrai. */
export function useImages(actif: boolean, f: () => void): void {
  const ref = useRef(f);
  useEffect(() => {
    ref.current = f;
  });
  useEffect(() => {
    if (!actif) return;
    let id = 0;
    const tour = () => {
      ref.current();
      id = requestAnimationFrame(tour);
    };
    id = requestAnimationFrame(tour);
    return () => cancelAnimationFrame(id);
  }, [actif]);
}
