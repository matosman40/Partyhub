import { useCallback, useEffect, useState } from 'react';
import type { TunnelView } from '@partyhub/shared';
import type { AppSocket } from './realtime.js';

/** Vrai quand la page est ouverte par l’adresse publique : le visiteur n’est pas dans la maison. */
export const estADistance = (hostname: string = window.location.hostname): boolean =>
  hostname.endsWith('.trycloudflare.com') || hostname.endsWith('.workers.dev');

/** Jeux qui se passent un téléphone ou se regardent en face : injouables à distance. */
const SUR_PLACE: ReadonlySet<string> = new Set([
  'patate-chaude',
  'sur-le-front',
  'trois-manches',
  'imposteur',
  'cerveau-collectif',
]);
export const jouableADistance = (gameId: string): boolean => !SUR_PLACE.has(gameId);

export interface Distance {
  view: TunnelView | null;
  error: string | null;
  set: (on: boolean) => void;
}

/** Invités à distance, vus et commandés depuis l’écran de la salle. */
export function useDistance(socket: AppSocket, connected: boolean): Distance {
  const [view, setView] = useState<TunnelView | null>(null);
  const [error, setError] = useState<string | null>(null);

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

  return { view, error, set: (on) => ask({ on }) };
}
