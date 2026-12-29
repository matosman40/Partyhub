import { ReglageBoutons } from '../../client/ReglageBoutons.js';
import type { SettingsProps } from '../../client/types.js';

export function KaraokeSettingsForm({ settings, disabled, onChange }: SettingsProps) {
  const regle = (cle: string) => (value: number | string) => onChange({ ...settings, [cle]: value });
  const direct = settings.formule !== 'rejeu';
  return (
    <div className="settings dt-settings">
      <ReglageBoutons
        id="ka-formule"
        label="Formule"
        value={settings.formule}
        options={[
          { value: 'direct', label: 'En direct, chanson entière' },
          { value: 'rejeu', label: 'Enregistré, passage court' },
        ]}
        disabled={disabled}
        onChange={regle('formule')}
      />
      {direct && (
        <ReglageBoutons
          id="ka-micros"
          label="Micros en même temps"
          value={settings.micros}
          options={[
            { value: 1, label: 'Solo' },
            { value: 2, label: 'Duo' },
            { value: 6, label: 'Tous' },
          ]}
          disabled={disabled}
          onChange={regle('micros')}
        />
      )}
      <ReglageBoutons
        id="ka-tours"
        label="Chansons par joueur"
        value={settings.tours}
        options={[1, 2, 3].map((n) => ({ value: n, label: String(n) }))}
        disabled={disabled}
        onChange={regle('tours')}
      />
    </div>
  );
}
