import { ReglageBoutons } from '../../client/ReglageBoutons.js';
import type { SettingsProps } from '../../client/types.js';

export function BruitageHumainSettingsForm({ settings, disabled, onChange }: SettingsProps) {
  return (
    <div className="settings dt-settings">
      <ReglageBoutons
        id="bh-scenes"
        label="Scènes par joueur"
        value={settings.scenes}
        options={[1, 2, 3].map((n) => ({ value: n, label: String(n) }))}
        disabled={disabled}
        onChange={(scenes) => onChange({ ...settings, scenes })}
      />
      <ReglageBoutons
        id="bh-exemple"
        label="Exemple sonore sur le téléphone"
        value={settings.exemple}
        options={[
          { value: true, label: 'Oui' },
          { value: false, label: 'Non' },
        ]}
        disabled={disabled}
        onChange={(exemple) => onChange({ ...settings, exemple })}
      />
    </div>
  );
}
