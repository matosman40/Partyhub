import { useRef, type CSSProperties } from 'react';
import { Avatar } from '../../client/ui.js';
import { useImages } from './horloge.js';
import { repliqueA, type Extrait, insecable } from './types.js';

/** Largeur d’une seconde de bande, en centièmes de l’écran. */
const SECONDE = 11;

/**
 * Bande rythmo : une ligne de couleur par comédien, qui défile vers le repère. Quand un bloc touche le repère, son
 * comédien parle.
 */
export function Bande({ scene, position, actif }: { scene: Extrait; position: () => number; actif: boolean }) {
  const racine = useRef<HTMLDivElement | null>(null);
  const derniere = useRef(-2);
  useImages(actif, () => {
    const el = racine.current;
    if (!el) return;
    const p = position();
    el.style.setProperty('--p', (p / 1000).toFixed(3));
    const i = repliqueA(scene.repliques, p);
    if (i === derniere.current) return;
    derniere.current = i;
    for (const ligne of el.querySelectorAll<HTMLElement>('.db-ligne')) {
      ligne.classList.toggle('is-parle', i >= 0 && ligne.dataset.role === scene.repliques[i]!.role);
    }
    for (const bloc of el.querySelectorAll<HTMLElement>('.db-bloc')) {
      bloc.classList.toggle('is-parle', bloc.dataset.n === String(i));
    }
  });
  // Plus il y a de lignes, plus elles sont basses.
  const plafond = scene.roles.length > 3 ? 1.4 : scene.roles.length > 2 ? 1.6 : 2.1;
  return (
    <div className="db-bande" ref={racine} style={{ '--s': `${SECONDE}cqw`, '--p': '0' } as CSSProperties}>
      {scene.roles.map((r) => (
        <div key={r.role} className={`db-ligne is-${r.role}`} data-role={r.role}>
          <p className="db-qui">
            <Avatar name={r.name} />
            <span>
              <strong>{r.name}</strong>
              <small>{r.personnage}</small>
            </span>
          </p>
          <div className="db-piste">
            <div className="db-defile">
              {scene.repliques.map((q, n) => {
                if (q.role !== r.role) return null;
                const large = ((q.fin - q.debut) / 1000) * SECONDE;
                // Deux lignes de texte au plus : la taille s’adapte à la durée de la réplique.
                const taille = Math.min(
                  plafond,
                  Math.max(1.05, (large * 2) / (Math.max(8, q.texte.length + 6) * 0.58)),
                );
                return (
                  <span
                    key={n}
                    data-n={n}
                    className="db-bloc"
                    style={
                      {
                        left: `calc(${q.debut / 1000} * var(--s))`,
                        width: `calc(${(q.fin - q.debut) / 1000} * var(--s))`,
                        fontSize: `${taille.toFixed(2)}cqw`,
                      } as CSSProperties
                    }
                  >
                    {insecable(q.texte) || '…'}
                  </span>
                );
              })}
            </div>
          </div>
        </div>
      ))}
      <span className="db-repere" aria-hidden="true" />
    </div>
  );
}
