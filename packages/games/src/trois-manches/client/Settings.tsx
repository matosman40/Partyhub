import { ReglageBoutons } from '../../client/ReglageBoutons.js';
import type { SettingsProps } from '../../client/types.js';

export function TroisManchesSettingsForm({ settings, disabled, onChange }: SettingsProps) {
  const reglage = (cle: string, label: string, valeurs: number[], suffixe = '') => (
    <ReglageBoutons
      id={`tm-${cle}`}
      label={label}
      value={settings[cle]}
      options={valeurs.map((n) => ({ value: n, label: `${n}${suffixe}` }))}
      disabled={disabled}
      onChange={(v) => onChange({ ...settings, [cle]: v })}
    />
  );
  return (
    <div className="settings dt-settings">
      {reglage('cartes', 'Personnages à faire deviner', [10, 15, 20, 30])}
      {reglage('secondes', 'Temps par passage', [30, 40, 60], ' s')}
      {reglage('jokers', 'Jokers « Connais pas »', [0, 3, 5])}
    </div>
  );
}
