import { useEffect } from 'react';

const VISAGES = ['calme', 'rire', 'clin', 'fachee'] as const;
export type Visage = (typeof VISAGES)[number];
const url = (v: Visage) => `/cave-odile/odile-${v}.webp`;

/** Le tableau d’Odile : son visage réagit à ce que font les héritiers. */
export function Odile({ visage }: { visage: Visage }) {
  useEffect(() => {
    // Les quatre visages sont chargés d’avance : le portrait ne clignote pas au premier changement.
    for (const v of VISAGES) new Image().src = url(v);
  }, []);
  return (
    <div className={`cv-odile is-${visage}`} aria-hidden="true">
      <img src={url(visage)} alt="" draggable={false} />
      <span>Odile</span>
    </div>
  );
}
