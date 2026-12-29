import type { CSSProperties } from 'react';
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
/** Rotation du cube qui amène chaque valeur devant. */
const VERS: Readonly<Record<number, readonly [number, number]>> = {
  1: [0, 0],
  2: [-90, 0],
  3: [0, -90],
  4: [0, 90],
  5: [90, 0],
  6: [0, 180],
};
export const ROULE_MS = 1300;

/** Un dé jeté sur la table. À six faces, c’est un vrai cube ; sinon, une silhouette qui tourne avec son nombre. */
export function De({ valeur, faces, rang, roule }: { valeur: number; faces: number; rang: number; roule: boolean }) {
  const [x, y] = VERS[valeur] ?? [0, 0];
  const style = {
    '--x': `${x}deg`,
    '--y': `${y}deg`,
    '--penche': `${((rang * 47) % 17) - 8}deg`,
    '--retard': `${rang * 70}ms`,
    '--cote': rang % 2 ? '1' : '-1',
  } as CSSProperties;
  return (
    <span className={`ou-de is-d${faces}`} style={style} role="img" aria-label={`Dé : ${valeur}`}>
      {faces === 6 ? (
        <span className="ou-cube">
          {[1, 2, 3, 4, 5, 6].map((face) => (
            <span key={face} className={`ou-face is-${face}`}>
              {Array.from({ length: 9 }, (_, i) => (
                <i key={i} className={POINTS[face]!.includes(i) ? 'is-plein' : undefined} />
              ))}
            </span>
          ))}
        </span>
      ) : (
        <span className="ou-solide">
          <b>{roule ? '?' : valeur}</b>
        </span>
      )}
    </span>
  );
}
