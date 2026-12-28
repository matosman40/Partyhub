import { ReglageBoutons } from '../../client/ReglageBoutons.js';
import type { SettingsProps } from '../../client/types.js';

export function SondageSettingsForm({ settings, disabled, onChange }: SettingsProps) {
  return (
    <div className="settings dt-settings">
      <ReglageBoutons
        id="gs-questions"
        label="Nombre de questions"
        value={settings.questions}
        options={[4, 6, 8, 12].map((n) => ({ value: n, label: `${n}` }))}
        disabled={disabled}
        onChange={(questions) => onChange({ ...settings, questions })}
      />
      <ReglageBoutons
        id="gs-secondes"
        label="Temps par question"
        value={settings.secondes}
        options={[45, 60, 90].map((n) => ({ value: n, label: `${n} s` }))}
        disabled={disabled}
        onChange={(secondes) => onChange({ ...settings, secondes })}
      />
    </div>
  );
}
