import type { MouseEvent as ReactMouseEvent } from 'react';
import { Croix, buzz } from '../../client/Croix.js';

/**
 * Commandes tactiles : une croix à huit directions, puis Saut et Pousser. Chaque pouce est suivi à part : sauter ou
 * pousser n’arrête pas la marche. Les boutons restent visibles, estompés hors jeu.
 */

export type Side = 'left' | 'right' | 'up' | 'down';

const LABELS: Record<Side, string> = {
  up: 'Aller vers le haut',
  left: 'Aller à gauche',
  right: 'Aller à droite',
  down: 'Aller vers le bas',
};

export interface BanquiseControlsProps {
  disabled: boolean;
  canJump: boolean;
  pushCooldownMs: number;
  /** Directions tenues, à chaque changement. */
  onHold: (held: Side[]) => void;
  onJump: () => void;
  onPush: () => void;
}

export function BanquiseControls({ disabled, canJump, pushCooldownMs, onHold, onJump, onPush }: BanquiseControlsProps) {
  const noMenu = (e: ReactMouseEvent) => e.preventDefault();
  const pushReady = pushCooldownMs <= 0;

  return (
    <div className="ban-controls" role="group" aria-label="Commandes">
      <Croix labels={LABELS} diagonals disabled={disabled} className="ban-croix" onChange={onHold} />
      <div className="ban-actions" role="group" aria-label="Actions">
        <button
          type="button"
          className="a-btn ban-round"
          aria-label="Sauter"
          aria-disabled={!canJump}
          disabled={disabled}
          onPointerDown={(e) => {
            e.preventDefault();
            if (disabled) return;
            buzz(10);
            onJump();
          }}
          onContextMenu={noMenu}
        >
          Saut
        </button>
        <button
          type="button"
          className="a-btn ban-round ban-round--push"
          aria-label={pushReady ? 'Pousser' : 'Pousser, en recharge'}
          disabled={disabled || !pushReady}
          onPointerDown={(e) => {
            e.preventDefault();
            if (disabled || !pushReady) return;
            buzz(14);
            onPush();
          }}
          onContextMenu={noMenu}
        >
          Pousser
        </button>
      </div>
    </div>
  );
}
