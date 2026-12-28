import { ReglageBoutons } from '../../client/ReglageBoutons.js';
import type { SettingsProps } from '../../client/types.js';

export function BourreSettingsForm({ settings, disabled, onChange }: SettingsProps) {
  return (
    <div className="settings dt-settings">
      <ReglageBoutons
        id="dbo-passages"
        label="Dessins par joueur"
        value={settings.passages}
        options={[1, 2, 3].map((n) => ({ value: n, label: String(n) }))}
        disabled={disabled}
        onChange={(passages) => onChange({ ...settings, passages })}
      />
      <ReglageBoutons
        id="dbo-secondes"
        label="Temps pour deviner"
        value={settings.secondes}
        options={[20, 30, 45].map((n) => ({ value: n, label: `${n} s` }))}
        disabled={disabled}
        onChange={(secondes) => onChange({ ...settings, secondes })}
      />
    </div>
  );
}
