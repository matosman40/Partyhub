import { ReglageBoutons } from '../../client/ReglageBoutons.js';
import type { SettingsProps } from '../../client/types.js';

export function GrandDoublageSettingsForm({ settings, disabled, onChange }: SettingsProps) {
  return (
    <div className="settings dt-settings">
      <ReglageBoutons
        id="gd-scenes"
        label="Nombre de scènes"
        value={settings.scenes}
        options={[1, 3, 5].map((n) => ({ value: n, label: String(n) }))}
        disabled={disabled}
        onChange={(scenes) => onChange({ ...settings, scenes })}
      />
      <ReglageBoutons
        id="gd-consignes"
        label="Consignes de jeu secrètes"
        value={settings.consignes}
        options={[
          { value: true, label: 'Oui' },
          { value: false, label: 'Non' },
        ]}
        disabled={disabled}
        onChange={(consignes) => onChange({ ...settings, consignes })}
      />
    </div>
  );
}
