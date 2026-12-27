import { Croix, buzz } from '../../client/Croix.js';
import type { Dir } from './render.js';

/**
 * Commandes tactiles, toujours visibles en bas de l’écran : une rangée de gestes du kangourou au-dessus,
 * puis la croix de direction à gauche et le bouton A à droite. Une direction maintenue est suivie par le serveur
 * (action « hold ») : le pas ne dépend pas du réseau. Les gestes sont estompés hors de leur utilisation, jamais cachés.
 */

/** Gestes du kangourou monté : soulever la bombe devant soi, la lancer, ou lui donner un coup. */
export type RideAction = 'lift' | 'throw' | 'kick';
/** Ce qui est possible maintenant, calculé par le serveur. */
export type RideOptions = Record<RideAction, boolean>;

const LABELS: Record<Dir, string> = { up: 'Haut', left: 'Gauche', right: 'Droite', down: 'Bas' };

const RIDE_BUTTONS: Array<{ action: RideAction; label: string; hint: string }> = [
  { action: 'lift', label: 'Soulever', hint: 'Soulever la bombe devant vous' },
  { action: 'throw', label: 'Lancer', hint: 'Lancer la bombe portée, jusqu’à trois cases' },
  { action: 'kick', label: 'Frapper', hint: 'Donner un coup à la bombe devant vous' },
];

/** Expressions : danser ou sourire sur place. */
export type EmoteKind = 'dance' | 'smile';
const EMOTES: Array<{ kind: EmoteKind; label: string; icon: string }> = [
  { kind: 'dance', label: 'Danser', icon: '💃' },
  { kind: 'smile', label: 'Sourire', icon: '😄' },
];

export function Gamepad({
  onHold,
  onBomb,
  onRide,
  ride = null,
  onEmote,
  disabled = false,
}: {
  /** Direction tenue, ou null au relâchement. */
  onHold: (dir: Dir | null) => void;
  onBomb: () => void;
  /** Gestes du kangourou. Absent : pas de rangée de gestes. */
  onRide?: (action: RideAction) => void;
  /** Gestes possibles maintenant ; null hors kangourou monté. */
  ride?: RideOptions | null;
  /** Expressions (danser, sourire). Absent : pas de rangée d’expressions. */
  onEmote?: (kind: EmoteKind) => void;
  disabled?: boolean;
}) {
  return (
    <div className="gamepad-stack">
      {onEmote && (
        <div className="emote-row" role="group" aria-label="Expressions">
          {EMOTES.map(({ kind, label, icon }) => (
            <button
              key={kind}
              type="button"
              className="emote-btn"
              disabled={disabled}
              aria-label={`${label} sur place`}
              title={`${label} sur place`}
              onPointerDown={(e) => {
                e.preventDefault();
                if (disabled) return;
                buzz(8);
                onEmote(kind);
              }}
              onContextMenu={(e) => e.preventDefault()}
            >
              <span aria-hidden="true">{icon}</span> {label}
            </button>
          ))}
        </div>
      )}
      {onRide && (
        <div className="ride-row" role="group" aria-label="Gestes du kangourou">
          {RIDE_BUTTONS.map(({ action, label, hint }) => {
            const on = !disabled && !!ride?.[action];
            return (
              <button
                key={action}
                type="button"
                className="ride-btn"
                disabled={!on}
                title={hint}
                aria-label={`${label} : ${hint}`}
                onPointerDown={(e) => {
                  e.preventDefault();
                  if (!on) return;
                  buzz(10);
                  onRide(action);
                }}
                onContextMenu={(e) => e.preventDefault()}
              >
                {label}
              </button>
            );
          })}
        </div>
      )}
      <div className="gamepad" role="group" aria-label="Commandes">
        <Croix labels={LABELS} disabled={disabled} onChange={(held) => onHold(held[0] ?? null)} />
        <button
          type="button"
          className="a-btn"
          disabled={disabled}
          aria-label="Poser une bombe (bouton A)"
          onPointerDown={(e) => {
            e.preventDefault();
            if (disabled) return;
            buzz(12);
            onBomb();
          }}
          onContextMenu={(e) => e.preventDefault()}
        >
          A
        </button>
      </div>
    </div>
  );
}
