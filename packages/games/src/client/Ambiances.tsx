import { AMBIANCE, AMBIANCES, type Ambiance } from '../common/ambiances.js';

/** Choix de la musique de fond de la TV, depuis un téléphone. */
export function ChoixAmbiance({
  actuelle,
  disabled,
  onChange,
}: {
  actuelle: Ambiance;
  disabled: boolean;
  onChange: (a: Ambiance) => void;
}) {
  return (
    <details className="tb-ambiance">
      <summary>Musique : {AMBIANCE[actuelle].nom}</summary>
      <div className="ou-rang" role="group" aria-label="Musique d’ambiance">
        {AMBIANCES.map((a) => (
          <button
            key={a}
            type="button"
            className={`btn small ${a === actuelle ? 'primary' : ''}`}
            aria-pressed={a === actuelle}
            disabled={disabled}
            onClick={() => onChange(a)}
          >
            {AMBIANCE[a].nom}
          </button>
        ))}
      </div>
    </details>
  );
}
