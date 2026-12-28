import { ReglageBoutons } from '../../client/ReglageBoutons.js';
import type { SettingsProps } from '../../client/types.js';

const CHOIX = [
  { value: true, label: 'Avec la phrase à lire' },
  { value: false, label: 'Express, trois épreuves' },
];

export function EthylotestSettingsForm({ settings, disabled, onChange }: SettingsProps) {
  return (
    <div className="settings dt-settings">
      <ReglageBoutons
        id="et-phrase"
        label="Le test"
        value={settings.phrase}
        options={CHOIX}
        disabled={disabled}
        onChange={(phrase) => onChange({ ...settings, phrase })}
      />
    </div>
  );
}
