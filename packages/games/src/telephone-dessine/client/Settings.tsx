import { ReglageBoutons } from '../../client/ReglageBoutons.js';
import type { SettingsProps } from '../../client/types.js';

export function TelephoneSettingsForm({ settings, disabled, onChange }: SettingsProps) {
  return (
    <div className="settings dt-settings">
      <ReglageBoutons
        id="td-manches"
        label="Manches"
        value={settings.manches}
        options={[1, 2, 3].map((n) => ({ value: n, label: String(n) }))}
        disabled={disabled}
        onChange={(manches) => onChange({ ...settings, manches })}
      />
      <ReglageBoutons
        id="td-dessin"
        label="Temps pour dessiner"
        value={settings.dessin}
        options={[45, 75, 120].map((n) => ({ value: n, label: `${n} s` }))}
        disabled={disabled}
        onChange={(dessin) => onChange({ ...settings, dessin })}
      />
    </div>
  );
}
