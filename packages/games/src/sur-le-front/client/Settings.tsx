import { ReglageBoutons } from '../../client/ReglageBoutons.js';
import type { SettingsProps } from '../../client/types.js';

const TOURS = [1, 2, 3].map((n) => ({ value: n, label: String(n) }));
const TEMPS = [45, 60, 90].map((n) => ({ value: n, label: `${n} s` }));

export function FrontSettingsForm({ settings, disabled, onChange }: SettingsProps) {
  return (
    <div className="settings dt-settings">
      <ReglageBoutons
        id="sf-tours"
        label="Passages par joueur"
        value={settings.tours}
        options={TOURS}
        disabled={disabled}
        onChange={(tours) => onChange({ ...settings, tours })}
      />
      <ReglageBoutons
        id="sf-temps"
        label="Durée d’un passage"
        value={settings.secondes}
        options={TEMPS}
        disabled={disabled}
        onChange={(secondes) => onChange({ ...settings, secondes })}
      />
    </div>
  );
}
