import { ReglageBoutons } from '../../client/ReglageBoutons.js';
import type { SettingsProps } from '../../client/types.js';

export function EnqueteSettingsForm({ settings, disabled, onChange }: SettingsProps) {
  return (
    <div className="settings dt-settings">
      <ReglageBoutons
        id="eq-affaires"
        label="Nombre d’affaires"
        value={settings.affaires}
        options={[1, 2, 3].map((n) => ({ value: n, label: String(n) }))}
        disabled={disabled}
        onChange={(affaires) => onChange({ ...settings, affaires })}
      />
      <ReglageBoutons
        id="eq-debat"
        label="Durée de chaque débat"
        value={settings.debat}
        options={[60, 90, 120].map((n) => ({ value: n, label: `${n} s` }))}
        disabled={disabled}
        onChange={(debat) => onChange({ ...settings, debat })}
      />
    </div>
  );
}
