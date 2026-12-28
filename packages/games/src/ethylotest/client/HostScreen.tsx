import { Objet } from '../../client/Objet.js';
import type { HostViewProps } from '../../client/types.js';
import { Cadran } from '../../client/Cadran.js';
import { useRemaining } from '../../client/hooks.js';
import { isFreshReading, useFreshnessTick, useSensors } from '../../client/sensors.js';
import { Avatar, WaitingScreen } from '../../client/ui.js';
import type { EthylotestPublic } from './types.js';

const AVERTISSEMENT = 'Un jeu, pas un test : si vous avez bu, ne conduisez pas.';

export function EthylotestHost({ publicState, now }: HostViewProps) {
  const pub = publicState as EthylotestPublic | undefined;
  const remaining = useRemaining(pub?.endsAt, now);
  if (!pub) return null;
  if (pub.phase === 'ready') return <WaitingScreen title="Soufflez… non, bougez." />;
  if (pub.phase === 'final') return <Final pub={pub} />;
  return (
    <section className={`game-host tl et is-${pub.phase}`}>
      <p className="tl-etape">
        Épreuve {pub.index} / {pub.total}
      </p>
      {pub.phase === 'annonce' && (
        <div className="et-annonce">
          <span className="et-icone" aria-hidden="true">
            <Objet e={pub.icon} />
          </span>
          <div>
            <h2 className="tl-titre">{pub.title}</h2>
            <p className="tl-grand">{pub.rule}</p>
          </div>
        </div>
      )}
      {pub.phase === 'epreuve' &&
        (pub.lecteur ? (
          <div className="et-lecture">
            <p className="pc-porteur">
              <Avatar name={pub.lecteur.name} size="lg" /> {pub.lecteur.name} lit, d’un trait
            </p>
            <h2 className="pc-carte">{pub.phrase}</h2>
            <p className="tl-grand">Les autres jugent sur leur téléphone.</p>
          </div>
        ) : (
          <div className="et-mesure">
            <h2 className="tl-titre">
              <span aria-hidden="true">
                <Objet e={pub.icon} />
              </span>{' '}
              {pub.title}
            </h2>
            <Patients pub={pub} />
            <Cadran remaining={remaining} total={pub.durationMs} />
          </div>
        ))}
      {pub.phase === 'bilan' && (
        <>
          <h2 className="tl-titre">
            <span aria-hidden="true">
              <Objet e={pub.icon} />
            </span>{' '}
            {pub.title}
          </h2>
          <ul className="et-barres">
            {[...pub.notes]
              .sort((a, b) => (b.note ?? -1) - (a.note ?? -1))
              .map((n) => (
                <li key={n.name}>
                  <Avatar name={n.name} />
                  <span>{n.name}</span>
                  <i style={{ ['--v' as string]: (n.note ?? 0) / 100 }} />
                  <strong>{n.note === null ? 'sans mesure' : `${n.note} %`}</strong>
                </li>
              ))}
          </ul>
        </>
      )}
      <p className="et-avis">{AVERTISSEMENT}</p>
    </section>
  );
}

/** Les joueurs penchent en direct avec leur téléphone. */
function Patients({ pub }: { pub: EthylotestPublic }) {
  const sensors = useSensors();
  useFreshnessTick();
  const t = performance.now();
  return (
    <ul className="et-patients">
      {pub.joueurs.map((j) => {
        const reading = sensors[j.id];
        const live = !j.fini && isFreshReading(reading, t, 1200) ? reading : undefined;
        return (
          <li key={j.id} className={j.fini ? 'is-fini' : undefined}>
            <span
              className="et-corps"
              style={{
                transform: `translate(${((live?.x ?? 0) * 40).toFixed(1)}px, ${((live?.y ?? 0) * 20).toFixed(1)}px) rotate(${((live?.x ?? 0) * 45).toFixed(1)}deg)`,
              }}
            >
              <Avatar name={j.name} size="lg" />
            </span>
            {j.name}
            <small>{j.fini ? 'Mesuré' : 'En cours…'}</small>
          </li>
        );
      })}
    </ul>
  );
}

const L = 260;
const HAUT = 84;

/** Courbe de la soirée : de gauche à droite, les tests successifs. Un seul test donne un point. */
function Courbe({ notes, name }: { notes: number[]; name: string }) {
  const pts = notes.map((n, i) => {
    const x = notes.length > 1 ? 14 + (i / (notes.length - 1)) * (L - 28) : L / 2;
    return [x, 10 + (1 - n / 100) * (HAUT - 20)] as const;
  });
  return (
    <svg
      className="et-courbe"
      viewBox={`0 0 ${L} ${HAUT}`}
      role="img"
      aria-label={`Tests de ${name} : ${notes.join(', ')}`}
    >
      <path d={`M6 ${HAUT - 8}H${L - 6}`} />
      <polyline points={pts.map((p) => p.join(',')).join(' ')} />
      {pts.map(([x, y], i) => (
        <circle key={i} cx={x} cy={y} r={i === pts.length - 1 ? 8 : 5} />
      ))}
    </svg>
  );
}

function Final({ pub }: { pub: EthylotestPublic }) {
  const plusieurs = pub.resultats.some((r) => r.courbe.length > 1);
  return (
    <section className="game-host tl et is-final">
      <h2 className="tl-titre">{plusieurs ? 'La courbe de la déchéance' : 'Résultats du laboratoire'}</h2>
      <ol className="et-resultats">
        {pub.resultats.map((r) => (
          <li key={r.name}>
            <Avatar name={r.name} size="lg" />
            <div>
              <strong>{r.name}</strong>
              <p>{r.diagnostic}</p>
            </div>
            <Courbe notes={r.courbe} name={r.name} />
            <b>{r.note === null ? '—' : `${r.note} %`}</b>
          </li>
        ))}
      </ol>
      <p className="et-avis">
        {!plusieurs && 'Refaites le test dans une heure : la courbe se dessinera. '}
        {AVERTISSEMENT}
      </p>
    </section>
  );
}
