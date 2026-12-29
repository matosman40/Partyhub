import { ReglageBoutons } from '../../client/ReglageBoutons.js';
import type { SettingsProps } from '../../client/types.js';

const OUI_NON = [
  { value: true, label: 'Oui' },
  { value: false, label: 'Non' },
];

const VOIX: Array<{ value: string | number; label: string }> = [
  { value: 'auto', label: 'Auto' },
  { value: 1, label: 'Solo' },
  { value: 2, label: 'Duo' },
  { value: 3, label: 'Trio' },
];

export const TYPES_DE_VIDEO = [
  { value: 'tout', label: 'Un peu de tout' },
  { value: 'film', label: '🎬 Vieux film' },
  { value: 'animation', label: '🐭 Dessin animé' },
  { value: 'tv', label: '📺 Pub et télé' },
];

export function DoublageSettingsForm({ settings, disabled, onChange }: SettingsProps) {
  const regle = (cle: string) => (value: number | boolean | string) => onChange({ ...settings, [cle]: value });
  return (
    <div className="settings dt-settings">
      <ReglageBoutons
        id="db-realisateur"
        label="Un joueur choisit l’extrait"
        value={settings.realisateur}
        options={OUI_NON}
        disabled={disabled}
        onChange={regle('realisateur')}
      />
      <ReglageBoutons<string | number>
        id="db-voix"
        label="Voix par scène"
        value={settings.voix}
        options={VOIX}
        disabled={disabled}
        onChange={regle('voix')}
      />
      <ReglageBoutons
        id="db-genre"
        label="Type de vidéo"
        value={settings.genre}
        options={TYPES_DE_VIDEO}
        disabled={disabled}
        onChange={regle('genre')}
      />
      <ReglageBoutons
        id="db-passages"
        label="Scènes par joueur"
        value={settings.passages}
        options={[1, 2, 3].map((n) => ({ value: n, label: String(n) }))}
        disabled={disabled}
        onChange={regle('passages')}
      />
      <ReglageBoutons
        id="db-textes"
        label="Répliques soufflées"
        value={settings.textes}
        options={OUI_NON}
        disabled={disabled}
        onChange={regle('textes')}
      />
      <ReglageBoutons
        id="db-styles"
        label="Style de jeu imposé"
        value={settings.styles}
        options={OUI_NON}
        disabled={disabled}
        onChange={regle('styles')}
      />
      <ReglageBoutons
        id="db-fond"
        label="Musique sous les voix"
        value={settings.fond}
        options={OUI_NON}
        disabled={disabled}
        onChange={regle('fond')}
      />
    </div>
  );
}
