import { ReglageBoutons } from '../../client/ReglageBoutons.js';
import type { SettingsProps } from '../../client/types.js';

export function QuiSuisJeSettingsForm({ settings, disabled, onChange }: SettingsProps) {
  return (
    <div className="settings dt-settings">
      <ReglageBoutons
        id="qs-qui"
        label="Identités (les acteurs demandent la clé TMDB)"
        value={settings.qui}
        options={[
          { value: 'mixte', label: 'Les deux' },
          { value: 'personnages', label: 'Personnages' },
          { value: 'acteurs', label: 'Acteurs' },
        ]}
        disabled={disabled}
        onChange={(qui) => onChange({ ...settings, qui })}
      />
      <ReglageBoutons
        id="qs-tours"
        label="Tours de table"
        value={settings.tours}
        options={[2, 3, 4].map((n) => ({ value: n, label: String(n) }))}
        disabled={disabled}
        onChange={(tours) => onChange({ ...settings, tours })}
      />
      <ReglageBoutons
        id="qs-menteur"
        label="Un menteur à chaque tour"
        value={settings.menteur}
        options={[
          { value: true, label: 'Oui' },
          { value: false, label: 'Non' },
        ]}
        disabled={disabled}
        onChange={(menteur) => onChange({ ...settings, menteur })}
      />
    </div>
  );
}
