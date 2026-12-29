import { useCallback, useEffect, useState } from 'react';
import type { TunnelView } from '@partyhub/shared';
import type { AppSocket } from './realtime.js';

/** Vrai quand la page est ouverte par l’adresse publique : le visiteur n’est pas dans la maison. */
export const estADistance = (hostname: string = window.location.hostname): boolean =>
  /\.(?:trycloudflare\.com|pages\.dev|workers\.dev)$/.test(hostname);

/** Jeux qui se passent un téléphone ou se regardent en face : injouables à distance. */
const SUR_PLACE: ReadonlySet<string> = new Set([
  'patate-chaude',
  'sur-le-front',
  'trois-manches',
  'imposteur',
  'cerveau-collectif',
]);
export const jouableADistance = (gameId: string): boolean => !SUR_PLACE.has(gameId);

/**
 * Par où les téléphones rejoignent la salle.
 * - public : par Cloudflare, donc micro et caméra sans certificat, même à la maison ;
 * - attente : l’adresse s’ouvre ;
 * - local : pas d’accès Cloudflare, il est en panne, ou l’hôte préfère l’adresse de la maison.
 */
export type Acces = { voie: 'public'; origine: string } | { voie: 'attente' } | { voie: 'local' };
export function accesDe(view: TunnelView | null, prefereLocal: boolean): Acces {
  if (!view?.available || !view.allowed || prefereLocal || view.state === 'error') return { voie: 'local' };
  if (view.state === 'on' && view.url) return { voie: 'public', origine: view.url };
  // Reprise après une panne : le code de la maison d’abord, celui de Cloudflare le remplacera.
  return view.error ? { voie: 'local' } : { voie: 'attente' };
}

export interface Distance {
  acces: Acces;
  /** Revenir à l’adresse de la maison, ou reprendre celle de Cloudflare. */
  preferer: (local: boolean) => void;
  view: TunnelView | null;
  error: string | null;
}

/** Invités à distance, vus et commandés depuis l’écran de la salle. */
export function useDistance(socket: AppSocket, connected: boolean): Distance {
  const [view, setView] = useState<TunnelView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [prefereLocal, setPrefereLocal] = useState(false);

  const ask = useCallback(
    (p: { on?: boolean }) => {
      setError(null);
      socket.emit('host:tunnel', p, (res) => {
        if (res.ok) setView(res.tunnel);
        else if (p.on !== undefined) setError(res.error);
      });
    },
    [socket],
  );

  useEffect(() => {
    socket.on('host:tunnel', setView);
    return () => void socket.off('host:tunnel', setView);
  }, [socket]);

  useEffect(() => {
    if (connected) ask({});
  }, [connected, ask]);

  // Autorisé par l’administrateur : l’adresse s’ouvre dès qu’une salle est créée, sans rien demander. Après une panne,
  // on n’insiste pas tout seul.
  const ouvrir = Boolean(view?.available && view.allowed && view.state === 'off' && !prefereLocal);
  useEffect(() => {
    if (connected && ouvrir) ask({ on: true });
  }, [connected, ouvrir, ask]);

  return {
    view,
    error,
    acces: accesDe(view, prefereLocal || error !== null),
    preferer: (local) => {
      setError(null);
      setPrefereLocal(local);
      if (!local && view?.state !== 'on') ask({ on: true });
    },
  };
}
