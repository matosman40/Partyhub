import { ReglageBoutons } from '../../client/ReglageBoutons.js';
import type { SettingsProps } from '../../client/types.js';
import { TYPES_DE_VIDEO } from '../../doublage/client/Settings.js';

export function VoMassacreeSettingsForm({ settings, disabled, onChange }: SettingsProps) {
  return (
    <div className="settings dt-settings">
      <ReglageBoutons
        id="vom-genre"
        label="Type de vidéo"
        value={settings.genre}
        options={TYPES_DE_VIDEO}
        disabled={disabled}
        onChange={(genre) => onChange({ ...settings, genre })}
      />
      <ReglageBoutons
        id="vom-manches"
        label="Nombre d’extraits"
        value={settings.manches}
        options={[1, 2, 3, 4].map((n) => ({ value: n, label: String(n) }))}
        disabled={disabled}
        onChange={(manches) => onChange({ ...settings, manches })}
      />
    </div>
  );
}
