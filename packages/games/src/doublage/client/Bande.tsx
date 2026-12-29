import { useRef, type CSSProperties } from 'react';
import { Avatar } from '../../client/ui.js';
import { useImages } from './horloge.js';
import { repliqueA, type Extrait, insecable } from './types.js';

/** Largeur moyenne d’une lettre, en part de la taille du texte, marge comprise. */
const LETTRE = 0.6;
/** Taille visée, en centièmes de l’écran : lisible du canapé. */
const TAILLE = 2;

const largeurTexte = (texte: string) => (Math.max(4, texte.length) + 1) * LETTRE;

/**
 * Largeur d’une seconde de bande, en centièmes de l’écran. Chaque réplique tient sur une seule ligne : plus une scène
 * est bavarde, plus sa bande est étirée, et plus elle défile vite.
 */
export function largeurSeconde(repliques: Extrait['repliques']): number {
  const besoin = repliques.map((q) => (largeurTexte(q.texte) * TAILLE * 1000) / Math.max(300, q.fin - q.debut));
  return Math.min(24, Math.max(13, ...besoin));
}

/** Taille du texte pour qu’il tienne sur la seule ligne de son bloc. */
export function tailleReplique(texte: string, duree: number, seconde: number, plafond: number): number {
  return Math.min(plafond, ((duree / 1000) * seconde) / largeurTexte(texte));
}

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
  const seconde = largeurSeconde(scene.repliques);
  const plafond = scene.roles.length > 3 ? 1.8 : scene.roles.length > 2 ? 2 : 2.6;
  return (
    <div className="db-bande" ref={racine} style={{ '--s': `${seconde.toFixed(2)}cqw`, '--p': '0' } as CSSProperties}>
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
                const taille = tailleReplique(insecable(q.texte), q.fin - q.debut, seconde, plafond);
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
