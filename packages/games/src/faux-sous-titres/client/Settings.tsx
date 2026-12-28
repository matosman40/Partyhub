import { ReglageBoutons } from '../../client/ReglageBoutons.js';
import type { SettingsProps } from '../../client/types.js';

export function SousTitresSettingsForm({ settings, disabled, onChange }: SettingsProps) {
  return (
    <div className="settings dt-settings">
      <ReglageBoutons
        id="fst-manches"
        label="Nombre d’extraits"
        value={settings.manches}
        options={[2, 3, 4, 6].map((n) => ({ value: n, label: String(n) }))}
        disabled={disabled}
        onChange={(manches) => onChange({ ...settings, manches })}
      />
    </div>
  );
}
