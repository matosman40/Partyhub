import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';

/**
 * Croix de direction commune aux jeux à manette.
 *
 * Toute la zone est tactile, pas seulement les quatre touches : le doigt peut glisser d’une direction à l’autre
 * sans se lever, comme sur une vraie manette. Chaque doigt est suivi à part : sauter ou poser une bombe avec
 * l’autre pouce n’arrête jamais la marche.
 */

export type Direction = 'up' | 'down' | 'left' | 'right';

export const DIRECTIONS: readonly Direction[] = ['up', 'left', 'right', 'down'];

const PLACE: Record<Direction, { area: string; glyph: string }> = {
  up: { area: '1 / 2', glyph: '▲' },
  left: { area: '2 / 1', glyph: '◀' },
  right: { area: '2 / 3', glyph: '▶' },
  down: { area: '3 / 2', glyph: '▼' },
};

/** Part du rayon sans effet, au centre : le pouce posé au milieu ne fait rien. */
const DEAD_ZONE = 0.22;
/** Avance qu’il faut à un axe pour prendre la main sur l’autre : sans elle, une diagonale ferait hésiter. */
const HYSTERESIS = 1.15;

/** Directions visées par un doigt, selon sa place dans la croix (de -1 à 1 sur chaque axe). Fonction pure. */
export function directionsAt(x: number, y: number, diagonals: boolean, previous: readonly Direction[]): Direction[] {
  const ax = Math.abs(x);
  const ay = Math.abs(y);
  if (Math.hypot(x, y) < DEAD_ZONE) return [];
  const horizontal: Direction = x < 0 ? 'left' : 'right';
  const vertical: Direction = y < 0 ? 'up' : 'down';
  if (diagonals) {
    // Huit directions : la diagonale prend le secteur du milieu.
    if (ax > ay * 2.2) return [horizontal];
    if (ay > ax * 2.2) return [vertical];
    return [horizontal, vertical];
  }
  const wasHorizontal = previous[0] === 'left' || previous[0] === 'right';
  const wasVertical = previous[0] === 'up' || previous[0] === 'down';
  if (wasHorizontal) return ay > ax * HYSTERESIS ? [vertical] : [horizontal];
  if (wasVertical) return ax > ay * HYSTERESIS ? [horizontal] : [vertical];
  return ax >= ay ? [horizontal] : [vertical];
}

export function buzz(ms: number): void {
  try {
    navigator.vibrate?.(ms);
  } catch {
    /* appareil sans vibration */
  }
}

const same = (a: readonly Direction[], b: readonly Direction[]) =>
  a.length === b.length && a.every((dir) => b.includes(dir));

export function Croix({
  onChange,
  labels,
  diagonals = false,
  disabled = false,
  className = '',
  keyClassName = '',
}: {
  /** Directions tenues, à chaque changement ; vide au relâchement. */
  onChange: (held: Direction[]) => void;
  labels: Record<Direction, string>;
  /** Vrai : huit directions. Faux : une seule direction à la fois. */
  diagonals?: boolean;
  disabled?: boolean;
  className?: string;
  keyClassName?: string;
}) {
  const [held, setHeld] = useState<Direction[]>([]);
  const heldRef = useRef<Direction[]>([]);
  const finger = useRef<number | null>(null);
  const pad = useRef<HTMLDivElement>(null);
  const change = useRef(onChange);
  useEffect(() => {
    change.current = onChange;
  });

  const apply = (next: Direction[]) => {
    if (same(next, heldRef.current)) return;
    if (next.some((dir) => !heldRef.current.includes(dir))) buzz(8);
    heldRef.current = next;
    setHeld(next);
    change.current(next);
  };
  const applyRef = useRef(apply);
  applyRef.current = apply;

  // Manette coupée (manche finie, personnage éliminé) : plus rien n’est tenu.
  useEffect(() => {
    if (!disabled) return;
    finger.current = null;
    applyRef.current([]);
  }, [disabled]);

  // Appel, notification, changement d’application : le doigt levé n’est jamais signalé.
  useEffect(() => {
    const release = () => {
      finger.current = null;
      applyRef.current([]);
    };
    const hidden = () => document.hidden && release();
    window.addEventListener('blur', release);
    document.addEventListener('visibilitychange', hidden);
    return () => {
      window.removeEventListener('blur', release);
      document.removeEventListener('visibilitychange', hidden);
      if (heldRef.current.length > 0) change.current([]);
    };
  }, []);

  const read = (e: ReactPointerEvent): Direction[] => {
    const r = pad.current!.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * 2 - 1;
    const y = ((e.clientY - r.top) / r.height) * 2 - 1;
    return directionsAt(x, y, diagonals, heldRef.current);
  };

  const down = (e: ReactPointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    if (disabled) return;
    finger.current = e.pointerId;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* pointeur synthétique : suivi sans capture */
    }
    apply(read(e));
  };
  const move = (e: ReactPointerEvent) => {
    if (finger.current === e.pointerId) apply(read(e));
  };
  const up = (e: ReactPointerEvent) => {
    if (finger.current !== e.pointerId) return;
    finger.current = null;
    apply([]);
  };

  return (
    <div
      ref={pad}
      className={`dpad croix ${className}`}
      role="group"
      aria-label="Déplacement"
      aria-disabled={disabled}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
      onLostPointerCapture={up}
      onContextMenu={(e) => e.preventDefault()}
    >
      {DIRECTIONS.map((dir) => (
        <button
          key={dir}
          type="button"
          tabIndex={-1}
          aria-label={labels[dir]}
          aria-disabled={disabled}
          aria-pressed={held.includes(dir)}
          className={`dpad-key ${keyClassName}${held.includes(dir) ? ' is-held' : ''}`}
          style={{ gridArea: PLACE[dir].area }}
        >
          {PLACE[dir].glyph}
        </button>
      ))}
    </div>
  );
}
