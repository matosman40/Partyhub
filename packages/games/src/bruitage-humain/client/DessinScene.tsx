import { Objet } from '../../client/Objet.js';

/** Le dessin d’une scène, ou son emoji. Décoratif : le nom de la scène est toujours écrit à côté. */
export function DessinScene({ scene }: { scene: { e: string; dessin: string | null } }) {
  if (!scene.dessin) return <Objet e={scene.e} />;
  return <img className="objet bh-dessin" src={scene.dessin} alt="" draggable={false} />;
}
