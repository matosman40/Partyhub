import { ReglageBoutons } from '../../client/ReglageBoutons.js';
import type { SettingsProps } from '../../client/types.js';

export function SonsImpossiblesSettingsForm({ settings, disabled, onChange }: SettingsProps) {
  return (
    <div className="settings dt-settings">
      <ReglageBoutons
        id="si-manches"
        label="Nombre de sons"
        value={settings.manches}
        options={[6, 10, 15].map((n) => ({ value: n, label: String(n) }))}
        disabled={disabled}
        onChange={(manches) => onChange({ ...settings, manches })}
      />
      <ReglageBoutons
        id="si-micro"
        label="Sons enregistrés par les joueurs"
        value={settings.micro}
        options={[
          { value: true, label: 'Oui' },
          { value: false, label: 'Non' },
        ]}
        disabled={disabled}
        onChange={(micro) => onChange({ ...settings, micro })}
      />
    </div>
  );
}
