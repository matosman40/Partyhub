import { useEffect, useRef } from 'react';
import type { RoomStatus, SfxName } from '@partyhub/shared';
import { playCue } from '@partyhub/games/client';

/**
 * Bruitages de l’écran principal, sans rien demander aux jeux : le lancement de la partie, chaque bilan,
 * et la fin. Les jeux annoncent leur étape dans leur état public (`phase`) : un changement d’étape
 * tire le rideau, un vote un roulement de tambour, un bilan (manche, pli, niveau révélé) un « tada », la fin une fanfare.
 *
 * Le premier état reçu ne joue rien : une reprise d’écran (rechargement en pleine partie) ne doit pas
 * faire de bruit. Deux bruitages ne se suivent pas de moins d’une demi-seconde, et un même bruitage
 * (la fin de partie arrive parfois en deux messages) ne se répète pas avant trois secondes.
 */

/** Étapes qui révèlent un bilan : la manche, le pli, le niveau ou la donne sont terminés. */
const REVEAL_PHASES: ReadonlySet<string> = new Set(['reveal', 'round-over', 'level-over', 'trick-over', 'hand-over']);
/** Mêmes étapes, dans les jeux qui les nomment en français. */
const REVEAL_PHASES_FR: ReadonlySet<string> = new Set(['revele', 'bilan', 'verdict']);
/** Étapes où la table juge : le suspense monte. */
const VOTE_PHASES: ReadonlySet<string> = new Set(['vote', 'rate']);
/** Étapes dont le jeu fait lui-même le bruit. */
const SELF_PHASES: ReadonlySet<string> = new Set(['boum']);
/** Étape de fin de partie, dans les jeux qui la nomment ainsi. */
const FINAL_PHASE = 'final';

const MIN_GAP_MS = 500;
const SAME_GAP_MS = 3000;

export interface CueState {
  status: RoomStatus | null;
  phase: string | null;
}

/** Étape annoncée par l’état public d’un jeu, ou null quand le jeu n’en annonce pas. */
export function phaseOf(publicState: unknown): string | null {
  if (!publicState || typeof publicState !== 'object') return null;
  const phase = (publicState as { phase?: unknown }).phase;
  return typeof phase === 'string' ? phase : null;
}

/** Bruitage à jouer pour passer de `prev` à `next`, ou null. Fonction pure, sans navigateur. */
export function cueFor(prev: CueState | null, next: CueState): SfxName | null {
  if (!prev) return null;
  if (next.status === 'ended' && prev.status !== 'ended') return 'final';
  if (next.status === 'in_game' && prev.status !== 'in_game') return 'start';
  if (next.status !== 'in_game' || next.phase === null || prev.phase === next.phase) return null;
  if (next.phase === FINAL_PHASE) return 'final';
  if (SELF_PHASES.has(next.phase)) return null;
  if (REVEAL_PHASES.has(next.phase) || REVEAL_PHASES_FR.has(next.phase)) return 'tada';
  if (VOTE_PHASES.has(next.phase)) return 'roulement';
  return 'glisse';
}

export interface LastCue {
  name: SfxName;
  at: number;
}

/** Vrai quand le bruitage peut sonner maintenant, compte tenu du dernier joué. Fonction pure. */
export function allowCue(last: LastCue | null, name: SfxName, now: number): boolean {
  if (!last) return true;
  const gap = now - last.at;
  if (gap < MIN_GAP_MS) return false;
  return !(last.name === name && gap < SAME_GAP_MS);
}

/** Joue le bruitage qui correspond au changement de statut ou d’étape de la salle. */
export function useGameCues(status: RoomStatus | null, phase: string | null): void {
  const prev = useRef<CueState | null>(null);
  const last = useRef<LastCue | null>(null);

  useEffect(() => {
    // Tant que la salle n’a rien envoyé, il n’y a rien à comparer : le premier état reçu ne joue pas.
    if (status === null) return;
    const next: CueState = { status, phase };
    const cue = cueFor(prev.current, next);
    prev.current = next;
    if (!cue) return;
    const now = performance.now();
    if (!allowCue(last.current, cue, now)) return;
    last.current = { name: cue, at: now };
    playCue(cue);
  }, [status, phase]);
}
