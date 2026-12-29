import { ReglageBoutons } from '../../client/ReglageBoutons.js';
import type { SettingsProps } from '../../client/types.js';

export function CinemaInteractifSettingsForm({ settings, disabled, onChange }: SettingsProps) {
  return (
    <div className="settings dt-settings">
      <ReglageBoutons
        id="ci-histoire"
        label="Le film"
        value={settings.histoire}
        options={[
          { value: 'hasard', label: 'Au hasard' },
          { value: 'manoir', label: 'Le manoir' },
          { value: 'mars', label: 'L’espace' },
          { value: 'mariage', label: 'Le mariage' },
          { value: 'camping', label: 'Le camping' },
        ]}
        disabled={disabled}
        onChange={(histoire) => onChange({ ...settings, histoire })}
      />
      <ReglageBoutons
        id="ci-scenes"
        label="Nombre de scènes"
        value={settings.scenes}
        options={[4, 6, 7].map((n) => ({ value: n, label: String(n) }))}
        disabled={disabled}
        onChange={(scenes) => onChange({ ...settings, scenes })}
      />
    </div>
  );
}
