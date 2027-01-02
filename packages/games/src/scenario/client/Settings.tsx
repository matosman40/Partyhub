import { ReglageBoutons } from '../../client/ReglageBoutons.js';
import type { SettingsProps } from '../../client/types.js';

const TOURS = [1, 2, 3, 5, 8, 10];

export function ScenarioSettingsForm({ settings, disabled, onChange }: SettingsProps) {
  const tours = Number(settings.tours);
  const options = TOURS.includes(tours) ? TOURS : [...TOURS, tours].sort((a, b) => a - b);
  return (
    <div className="settings dt-settings">
      <ReglageBoutons
        id="sc-tours"
        label="Nombre de tours"
        value={tours}
        options={options.map((n) => ({ value: n, label: String(n) }))}
        disabled={disabled}
        onChange={(n) => onChange({ ...settings, tours: n })}
      />
    </div>
  );
}
