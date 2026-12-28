import { ReglageBoutons } from '../../client/ReglageBoutons.js';
import type { SettingsProps } from '../../client/types.js';

export function ImposteurSettingsForm({ settings, disabled, onChange }: SettingsProps) {
  return (
    <div className="settings dt-settings">
      <ReglageBoutons
        id="im-rounds"
        label="Manches"
        value={settings.rounds}
        options={[2, 3, 5, 8].map((n) => ({ value: n, label: String(n) }))}
        disabled={disabled}
        onChange={(rounds) => onChange({ ...settings, rounds })}
      />
      <ReglageBoutons
        id="im-oral"
        label="Indices"
        value={settings.oral}
        options={[
          { value: true, label: 'À voix haute' },
          { value: false, label: 'Écrits au téléphone' },
        ]}
        disabled={disabled}
        onChange={(oral) => onChange({ ...settings, oral })}
      />
    </div>
  );
}
