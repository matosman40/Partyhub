import { ReglageBoutons } from '../../client/ReglageBoutons.js';
import type { SettingsProps } from '../../client/types.js';

const MANCHES = [3, 6, 9, 12].map((n) => ({ value: n, label: String(n) }));

export function PatateSettingsForm({ settings, disabled, onChange }: SettingsProps) {
  return (
    <div className="settings dt-settings">
      <ReglageBoutons
        id="pc-manches"
        label="Nombre d’explosions"
        value={settings.manches}
        options={MANCHES}
        disabled={disabled}
        onChange={(manches) => onChange({ ...settings, manches })}
      />
    </div>
  );
}
