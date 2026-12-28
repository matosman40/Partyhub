import { ReglageBoutons } from '../../client/ReglageBoutons.js';
import type { SettingsProps } from '../../client/types.js';

export function CerveauSettingsForm({ settings, disabled, onChange }: SettingsProps) {
  return (
    <div className="settings dt-settings">
      <ReglageBoutons
        id="cc-enigmes"
        label="Nombre d’énigmes"
        value={settings.enigmes}
        options={[3, 5, 8].map((n) => ({ value: n, label: `${n}` }))}
        disabled={disabled}
        onChange={(enigmes) => onChange({ ...settings, enigmes })}
      />
      <ReglageBoutons
        id="cc-secondes"
        label="Temps par énigme"
        value={settings.secondes}
        options={[90, 120, 180].map((n) => ({ value: n, label: `${n} s` }))}
        disabled={disabled}
        onChange={(secondes) => onChange({ ...settings, secondes })}
      />
    </div>
  );
}
