import { ReglageBoutons } from '../../client/ReglageBoutons.js';
import type { SettingsProps } from '../../client/types.js';

export function DefiSettingsForm({ settings, disabled, onChange }: SettingsProps) {
  return (
    <div className="settings dt-settings">
      <ReglageBoutons
        id="ds-manches"
        label="Nombre de consignes"
        value={settings.manches}
        options={[4, 8, 12].map((n) => ({ value: n, label: `${n}` }))}
        disabled={disabled}
        onChange={(manches) => onChange({ ...settings, manches })}
      />
      <ReglageBoutons
        id="ds-camera"
        label="Consignes devant la caméra"
        value={settings.camera}
        options={[
          { value: true, label: 'Oui' },
          { value: false, label: 'Non' },
        ]}
        disabled={disabled}
        onChange={(camera) => onChange({ ...settings, camera })}
      />
    </div>
  );
}
