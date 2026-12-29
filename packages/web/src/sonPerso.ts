import { useEffect, useRef } from 'react';
import type { LobbyView, SfxName } from '@partyhub/shared';
import { isMuted, playCue } from '@partyhub/games/client';
import { voiceUrl } from './components/voiceQueue.js';

/** Joue le son personnel d’un joueur : `sfx:nom` ou `voix:id`. Renvoie faux s’il n’en a pas. */
export function jouerSonPerso(son: string | undefined): boolean {
  if (!son) return false;
  if (son.startsWith('sfx:')) {
    playCue(son.slice(4) as SfxName);
    return true;
  }
  if (!son.startsWith('voix:')) return false;
  if (!isMuted()) void new Audio(voiceUrl(son.slice(5))).play().catch(() => undefined);
  return true;
}

/** La fanfare de fin passe d’abord, puis le son du gagnant. */
const APRES_FANFARE_MS = 2600;

/** À la fin d’une partie, la TV joue le son personnel du gagnant. Rien au rechargement de l’écran, ni en cas d’égalité. */
export function useSonDuGagnant(lobby: LobbyView | null): void {
  const avant = useRef<LobbyView['status'] | null>(null);
  const status = lobby?.status ?? null;
  useEffect(() => {
    const precedent = avant.current;
    avant.current = status;
    if (status !== 'ended' || precedent !== 'in_game') return undefined;
    const premiers = lobby?.lastResult?.ranking.filter((r) => r.rank === 1) ?? [];
    const son = premiers.length === 1 ? lobby?.players.find((p) => p.id === premiers[0]!.playerId)?.buzzer : undefined;
    if (!son) return undefined;
    const id = window.setTimeout(() => jouerSonPerso(son), APRES_FANFARE_MS);
    return () => window.clearTimeout(id);
    // Seul le changement d’état compte : la liste des joueurs change sans cesse.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status]);
}
