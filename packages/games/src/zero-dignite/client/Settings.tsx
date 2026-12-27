import type { SettingsProps } from '../../client/types.js';

const MANCHES = [5, 10, 15, 20];

/** Un seul réglage : la longueur. */
export function DigniteSettingsForm({ settings, disabled, onChange }: SettingsProps) {
  return (
    <div className="settings dt-settings">
      <p id="zd-manches">Les manches</p>
      <div role="group" aria-labelledby="zd-manches">
        {MANCHES.map((n) => (
          <button
            key={n}
            type="button"
            className={`btn small ${settings.manches === n ? 'primary' : ''}`}
            aria-pressed={settings.manches === n}
            disabled={disabled}
            onClick={() => onChange({ ...settings, manches: n })}
          >
            {n}
          </button>
        ))}
      </div>
    </div>
  );
}
