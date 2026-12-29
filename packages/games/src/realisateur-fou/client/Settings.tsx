import { ReglageBoutons } from '../../client/ReglageBoutons.js';
import type { SettingsProps } from '../../client/types.js';

export function RealisateurFouSettingsForm({ settings, disabled, onChange }: SettingsProps) {
  return (
    <div className="settings dt-settings">
      <ReglageBoutons
        id="rf-films"
        label="Nombre de films"
        value={settings.films}
        options={[1, 2, 3].map((n) => ({ value: n, label: String(n) }))}
        disabled={disabled}
        onChange={(films) => onChange({ ...settings, films })}
      />
    </div>
  );
}
