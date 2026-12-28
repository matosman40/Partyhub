import { ReglageBoutons } from '../../client/ReglageBoutons.js';
import type { SettingsProps } from '../../client/types.js';

const CHOIX = [
  { value: 15, label: '15 minutes, pour les teigneux' },
  { value: 20, label: '20 minutes' },
  { value: 30, label: '30 minutes, après l’apéro' },
  { value: 0, label: 'Sans chrono' },
];

export function CaveSettingsForm({ settings, disabled, onChange }: SettingsProps) {
  return (
    <div className="settings dt-settings">
      <ReglageBoutons
        id="cave-minutes"
        label="Temps pour sortir"
        value={settings.minutes}
        options={CHOIX}
        disabled={disabled}
        onChange={(minutes) => onChange({ ...settings, minutes })}
      />
    </div>
  );
}
