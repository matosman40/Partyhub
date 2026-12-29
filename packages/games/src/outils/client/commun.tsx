import type { Outil, Tirage } from '../module.js';

export const NOM_OUTIL: Readonly<Record<Outil, { e: string; nom: string }>> = {
  des: { e: '🎲', nom: 'Dés' },
  minuteur: { e: '⏱️', nom: 'Minuteur' },
  scores: { e: '🏆', nom: 'Scores' },
  buzzers: { e: '🔴', nom: 'Buzzers' },
  tirage: { e: '🎩', nom: 'Tirage' },
};
export const NOM_TIRAGE: Readonly<Record<Tirage, string>> = {
  joueur: 'Le sort désigne…',
  ordre: 'L’ordre du tour',
  equipes2: 'Deux équipes',
  equipes3: 'Trois équipes',
  piece: 'Pile ou face',
  nombre: 'Un nombre au hasard',
};

/** 1:05, arrondi à la seconde du dessus. */
export function duree(ms: number): string {
  const s = Math.ceil(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** Points d’un dé à six faces, sur une grille de trois par trois. */
const POINTS: Readonly<Record<number, readonly number[]>> = {
  1: [4],
  2: [0, 8],
  3: [0, 4, 8],
  4: [0, 2, 6, 8],
  5: [0, 2, 4, 6, 8],
  6: [0, 2, 3, 5, 6, 8],
};
export function De({ valeur, faces }: { valeur: number; faces: number }) {
  return (
    <span className={`ou-de ${faces === 6 ? 'is-points' : 'is-chiffre'}`} role="img" aria-label={`Dé : ${valeur}`}>
      {faces === 6 ? (
        Array.from({ length: 9 }, (_, i) => (
          <i key={i} className={POINTS[valeur]?.includes(i) ? 'is-plein' : undefined} />
        ))
      ) : (
        <b>{valeur}</b>
      )}
    </span>
  );
}
