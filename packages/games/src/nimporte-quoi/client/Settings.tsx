import { ReglageBoutons } from '../../client/ReglageBoutons.js';
import type { SettingsProps } from '../../client/types.js';

export function NimporteQuoiSettingsForm({ settings, disabled, onChange }: SettingsProps) {
  return (
    <div className="settings dt-settings">
      <ReglageBoutons
        id="nq-manches"
        label="Nombre de manches"
        value={settings.manches}
        options={[3, 6, 9].map((n) => ({ value: n, label: String(n) }))}
        disabled={disabled}
        onChange={(manches) => onChange({ ...settings, manches })}
      />
    </div>
  );
}
