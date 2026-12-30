import { Objet, objetUrl } from '@partyhub/games/client';

/** Glaçon, la mascotte des GIF : une image par humeur. */
const POSES: Readonly<Record<string, string>> = {
  '👏': 'bravo',
  '😂': 'mdr',
  '😱': 'choque',
  '🫣': 'gene',
  '🤦': 'consterne',
  '🕺': 'danse',
  '🔪': 'menace',
  '🍻': 'sante',
};

export const poseDe = (emoji: string): string | null => (Object.hasOwn(POSES, emoji) ? POSES[emoji]! : null);

/** La pose de Glaçon pour cet emoji ; à défaut, l’objet illustré habituel. */
export function Glacon({ e }: { e: string }) {
  const pose = poseDe(e);
  if (!pose) return <Objet e={e} />;
  return <img className={`glacon is-${pose}`} src={`/glacon/${pose}.webp`} alt="" draggable={false} />;
}

/** Émoticône d’une réaction, en grand : sur son bouton et quand elle traverse la TV. */
export function ReactionImage({ e }: { e: string }) {
  const url = objetUrl(e);
  return url ? <img className="reaction-image" src={url} alt="" draggable={false} /> : <>{e}</>;
}
