import { Objet } from '@partyhub/games/client';

/** Glaçon, la mascotte des réactions : une image par emoji de réaction ou par humeur de GIF. */
const POSES: Readonly<Record<string, string>> = {
  '👏': 'bravo',
  '😂': 'mdr',
  '🔥': 'feu',
  '😱': 'choque',
  '🎉': 'fete',
  '👀': 'espion',
  '💀': 'mort',
  '❤️': 'amour',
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
