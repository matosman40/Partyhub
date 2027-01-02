import { useEffect, useState } from 'react';

const COULEURS = ['#ff4f8b', '#ffd23f', '#3a4bff', '#7be495', '#ff8a3d', '#b06bff', '#35c9e8', '#eceae3'];

/** Arcs de la roue, en degrés depuis le haut, dans le sens des aiguilles d’une montre. */
export function arcsDeRoue(poids: readonly number[]): Array<{ de: number; a: number }> {
  const somme = poids.reduce((n, p) => n + p, 0) || 1;
  let angle = 0;
  return poids.map((p) => {
    const de = angle;
    angle += (p / somme) * 360;
    return { de, a: angle };
  });
}

const point = (deg: number, r: number) => {
  const a = ((deg - 90) * Math.PI) / 180;
  return `${(Math.cos(a) * r).toFixed(3)} ${(Math.sin(a) * r).toFixed(3)}`;
};
const court = (t: string, max: number) => (t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t);

/** Roue qui s’arrête sur la case tirée par le serveur. `dureeMs` à zéro : elle est déjà arrêtée. */
export function Roue({
  cases,
  gagnante,
  dureeMs,
}: {
  cases: ReadonlyArray<{ texte: string; poids: number }>;
  gagnante: number;
  dureeMs: number;
}) {
  const [lancee, setLancee] = useState(dureeMs === 0);
  useEffect(() => {
    const id = window.requestAnimationFrame(() => setLancee(true));
    return () => window.cancelAnimationFrame(id);
  }, []);
  const arcs = arcsDeRoue(cases.map((c) => c.poids));
  const cible = arcs[gagnante] ?? { de: 0, a: 0 };
  const angle = 360 * 6 - (cible.de + cible.a) / 2;
  return (
    <div className="sc-cadran" role="img" aria-label={`Roue : ${cases.map((c) => c.texte).join(', ')}`}>
      <svg viewBox="-100 -100 200 200" aria-hidden="true">
        <g
          style={{
            transform: `rotate(${lancee ? angle : 0}deg)`,
            transition: dureeMs > 0 ? `transform ${dureeMs}ms cubic-bezier(0.12, 0.7, 0.12, 1)` : 'none',
          }}
        >
          {arcs.map((arc, i) => {
            const milieu = (arc.de + arc.a) / 2;
            const fond = COULEURS[(i === arcs.length - 1 && i % COULEURS.length === 0 ? i + 1 : i) % COULEURS.length]!;
            return (
              <g key={i}>
                {arcs.length === 1 ? (
                  <circle r="96" fill={fond} />
                ) : (
                  <path
                    d={`M0 0 L${point(arc.de, 96)} A96 96 0 ${arc.a - arc.de > 180 ? 1 : 0} 1 ${point(arc.a, 96)} Z`}
                    fill={fond}
                    stroke="#14122e"
                    strokeWidth="1.5"
                  />
                )}
                <text
                  transform={`rotate(${milieu - 90}) translate(80 0)`}
                  textAnchor="end"
                  dominantBaseline="central"
                  fontSize={cases.length > 10 ? 6 : 7.2}
                  fontWeight="700"
                  fill={fond === '#3a4bff' ? '#fff' : '#14122e'}
                >
                  {court(cases[i]!.texte, cases.length > 10 ? 19 : 16)}
                </text>
              </g>
            );
          })}
          <circle r="11" fill="#14122e" stroke="#eceae3" strokeWidth="2.5" />
        </g>
        <circle r="97" fill="none" stroke="#eceae3" strokeWidth="3" />
        <path d="M-8 -99 L8 -99 L0 -82 Z" fill="#14122e" stroke="#eceae3" strokeWidth="2" />
      </svg>
    </div>
  );
}
