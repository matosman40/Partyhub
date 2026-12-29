import { EFFETS_VOIX, type EffetVoix } from '../../common/voix.js';

/** Effets de voix du chanteur, à changer quand on veut, même au milieu du refrain. */
export function EffetsVoix({ choisi, choisir }: { choisi: EffetVoix; choisir: (effet: EffetVoix) => void }) {
  return (
    <div className="karaoke-effets" role="group" aria-label="Effet sur ma voix">
      {EFFETS_VOIX.map((e) => (
        <button key={e.id} type="button" aria-pressed={e.id === choisi} onClick={() => choisir(e.id)}>
          <span aria-hidden="true">{e.emoji}</span> {e.nom}
        </button>
      ))}
    </div>
  );
}
