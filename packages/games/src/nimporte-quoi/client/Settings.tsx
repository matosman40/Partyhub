import { ReglageBoutons } from '../../client/ReglageBoutons.js';
import type { SettingsProps } from '../../client/types.js';

const REGLAGES = [
  { cle: 'videos', label: 'Extraits vidéo', choix: [1, 2, 3, 4, 6] },
  { cle: 'sons', label: 'Extraits audio', choix: [0, 1, 2, 3] },
  { cle: 'films', label: 'Films à inventer', choix: [0, 1, 2, 3] },
] as const;

export function NimporteQuoiSettingsForm({ settings, disabled, onChange }: SettingsProps) {
  return (
    <div className="settings dt-settings">
      {REGLAGES.map(({ cle, label, choix }) => (
        <ReglageBoutons
          key={cle}
          id={`nq-${cle}`}
          label={label}
          value={settings[cle]}
          options={choix.map((n) => ({ value: n, label: String(n) }))}
          disabled={disabled}
          onChange={(n) => onChange({ ...settings, [cle]: n })}
        />
      ))}
    </div>
  );
}
