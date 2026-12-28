import { ReglageBoutons } from '../../client/ReglageBoutons.js';
import type { SettingsProps } from '../../client/types.js';

export function PhotoSettingsForm({ settings, disabled, onChange }: SettingsProps) {
  return (
    <div className="settings dt-settings">
      <ReglageBoutons
        id="pi-tours"
        label="Scènes annoncées par joueur"
        value={settings.tours}
        options={[1, 2, 3].map((n) => ({ value: n, label: String(n) }))}
        disabled={disabled}
        onChange={(tours) => onChange({ ...settings, tours })}
      />
      <ReglageBoutons
        id="pi-secondes"
        label="Temps pour la photo"
        value={settings.secondes}
        options={[30, 60, 90].map((n) => ({ value: n, label: `${n} s` }))}
        disabled={disabled}
        onChange={(secondes) => onChange({ ...settings, secondes })}
      />
    </div>
  );
}
