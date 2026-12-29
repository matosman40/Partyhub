import { ReglageBoutons } from '../../client/ReglageBoutons.js';
import type { SettingsProps } from '../../client/types.js';

export function BluffSettingsForm({ settings, disabled, onChange }: SettingsProps) {
  return (
    <div className="settings dt-settings">
      <ReglageBoutons
        id="bc-manches"
        label="Nombre de questions"
        value={settings.manches}
        options={[4, 6, 8, 10].map((n) => ({ value: n, label: String(n) }))}
        disabled={disabled}
        onChange={(manches) => onChange({ ...settings, manches })}
      />
    </div>
  );
}
