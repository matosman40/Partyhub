import { ReglageBoutons } from '../../client/ReglageBoutons.js';
import type { SettingsProps } from '../../client/types.js';

export function BruitagesSettingsForm({ settings, disabled, onChange }: SettingsProps) {
  return (
    <div className="settings dt-settings">
      <ReglageBoutons
        id="bb-images"
        label="Images par joueur, manche 1"
        value={settings.images}
        options={[2, 3, 4].map((n) => ({ value: n, label: String(n) }))}
        disabled={disabled}
        onChange={(images) => onChange({ ...settings, images })}
      />
      <ReglageBoutons
        id="bb-mysteres"
        label="Bruits mystères par joueur, manche 2"
        value={settings.mysteres}
        options={[1, 2, 3].map((n) => ({ value: n, label: String(n) }))}
        disabled={disabled}
        onChange={(mysteres) => onChange({ ...settings, mysteres })}
      />
    </div>
  );
}
