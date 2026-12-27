import type { SettingsProps } from '../../client/types.js';

const MANCHES = [8, 12, 18, 24];

/** Trois choix d’un geste : la longueur, le ton, et si l’on parle de boire. */
export function TourneeSettingsForm({ settings, disabled, onChange }: SettingsProps) {
  const set = (patch: Record<string, unknown>) => onChange({ ...settings, ...patch });
  const choice = (label: string, active: boolean, patch: Record<string, unknown>) => (
    <button
      key={label}
      type="button"
      className={`btn small ${active ? 'primary' : ''}`}
      aria-pressed={active}
      disabled={disabled}
      onClick={() => set(patch)}
    >
      {label}
    </button>
  );
  return (
    <div className="settings dt-settings">
      <p id="dt-ton">Le ton</p>
      <div role="group" aria-labelledby="dt-ton">
        {choice('Soft', settings.niveau === 'soft', { niveau: 'soft' })}
        {choice('Trash', settings.niveau !== 'soft', { niveau: 'trash' })}
      </div>
      <p id="dt-perdant">Le perdant</p>
      <div role="group" aria-labelledby="dt-perdant">
        {choice('Gorgée ou gage', settings.boisson !== false, { boisson: true })}
        {choice('Gage seulement', settings.boisson === false, { boisson: false })}
      </div>
      <p id="dt-manches">Les manches</p>
      <div role="group" aria-labelledby="dt-manches">
        {MANCHES.map((n) => choice(String(n), settings.manches === n, { manches: n }))}
      </div>
    </div>
  );
}
