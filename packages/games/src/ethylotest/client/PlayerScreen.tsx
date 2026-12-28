import { Objet } from '../../client/Objet.js';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { PlayerViewProps } from '../../client/types.js';
import { play, unlockAudio } from '../../client/audio.js';
import { useWakeLock } from '../../client/device.js';
import { useRemaining } from '../../client/hooks.js';
import { SpinTracker } from '../../client/sensors-core.js';
import { motionToAsk, requestMotionAccess, useMotionFeed, useSensorBroadcast } from '../../client/sensors.js';
import { Countdown, FinalScreen, WaitingScreen } from '../../client/ui.js';
import { CIBLES, MESURE_MS, PRISE_MS, Plateau, Statue, noteDoigt, type Avis } from '../mesures.js';
import type { EthylotestPrivate, EthylotestPublic } from './types.js';

type Send = PlayerViewProps['send'];

const AVIS: Array<[Avis, string, string]> = [
  ['net', '😎', 'Limpide'],
  ['pateux', '🥴', 'Pâteux'],
  ['martien', '👽', 'Du martien'],
];

export function EthylotestPlayer({ publicState, playerState, now, send }: PlayerViewProps) {
  const pub = publicState as EthylotestPublic | undefined;
  const me = playerState as EthylotestPrivate | undefined;
  const remaining = useRemaining(pub?.endsAt, now);
  useWakeLock(pub !== undefined && pub.phase !== 'final' && pub.phase !== 'ready');
  if (!pub || !me) return null;
  if (pub.phase === 'ready') return <WaitingScreen title="Faites de la place" text="Et posez les verres." />;
  if (pub.phase === 'final') return <FinalScreen points={me.points} rank={me.rank} />;

  if (pub.phase === 'epreuve' && pub.epreuve !== 'phrase' && !me.fait) {
    return <Mesure key={pub.epreuve} pub={pub} send={send} />;
  }
  return (
    <section className="player-game fade-in tl-phone" key={`${pub.index}-${pub.phase}`}>
      {pub.phase === 'annonce' && <Annonce pub={pub} remaining={remaining} />}
      {pub.phase === 'epreuve' && pub.epreuve !== 'phrase' && (
        <>
          <p className="big-number">{me.note === null ? '—' : `${me.note} %`}</p>
          <p>
            {me.note === null
              ? 'Ce téléphone ne mesure pas le mouvement : épreuve ignorée.'
              : 'Mesure envoyée. Rasseyez-vous.'}
          </p>
        </>
      )}
      {pub.phase === 'epreuve' && pub.lecteur && <Langue pub={pub} me={me} send={send} />}
      {pub.phase === 'bilan' && (
        <>
          <p className="tl-icone" aria-hidden="true">
            <Objet e={pub.icon} />
          </p>
          <p className="big-number">{me.note === null ? '—' : `${me.note} %`}</p>
          <p className="muted">Épreuve suivante dans un instant.</p>
        </>
      )}
    </section>
  );
}

function Annonce({ pub, remaining }: { pub: EthylotestPublic; remaining: number }) {
  const [demande, setDemande] = useState(() => pub.epreuve !== 'phrase' && pub.epreuve !== 'doigt' && motionToAsk());
  return (
    <>
      <p className="tl-icone" aria-hidden="true">
        <Objet e={pub.icon} />
      </p>
      <h2>{pub.title}</h2>
      <p>{pub.rule}</p>
      {demande ? (
        <button
          type="button"
          className="tl-gros"
          onClick={() => {
            unlockAudio();
            void requestMotionAccess().then(() => setDemande(false));
          }}
        >
          Autoriser le mouvement
        </button>
      ) : (
        <p>
          Départ dans <Countdown remaining={remaining} />
        </p>
      )}
    </>
  );
}

function Langue({ pub, me, send }: { pub: EthylotestPublic; me: EthylotestPrivate; send: Send }) {
  if (me.lecteur) {
    return (
      <>
        <p className="tl-secret">À voix haute, d’un trait</p>
        <h2 className="tl-mot">{pub.phrase}</h2>
        <p className="muted">Les autres vous jugent déjà.</p>
      </>
    );
  }
  return (
    <>
      <h2>La diction de {pub.lecteur?.name} ?</h2>
      <p className="muted">« {pub.phrase} »</p>
      <div className="et-juges">
        {AVIS.map(([id, icon, label]) => (
          <button
            key={id}
            type="button"
            className={me.avis === id ? 'is-mine' : undefined}
            aria-pressed={me.avis === id}
            disabled={me.avis !== null}
            onClick={() => void send('avis', { avis: id })}
          >
            <span aria-hidden="true">
              <Objet e={icon} />
            </span>
            {label}
          </button>
        ))}
      </div>
    </>
  );
}

/** Une mesure : trois secondes pour se placer, puis l’épreuve. La note part une seule fois. */
function Mesure({ pub, send }: { pub: EthylotestPublic; send: Send }) {
  const [depart] = useState(() => performance.now());
  const [t, setT] = useState(() => performance.now() - depart);
  const [error, setError] = useState<string | null>(null);
  const envoye = useRef(false);
  useEffect(() => {
    const id = window.setInterval(() => setT(performance.now() - depart), 100);
    return () => window.clearInterval(id);
  }, [depart]);

  const finir = (note: number | null) => {
    if (envoye.current) return;
    envoye.current = true;
    play('win');
    void send('note', { note }).then((res) => {
      if (!res.ok) setError(res.error ?? 'Mesure refusée');
    });
  };
  const ecoule = t - PRISE_MS;
  return (
    <section className="player-game tl-phone et-mesure-tel">
      <p className="tl-secret">{pub.title}</p>
      {ecoule < 0 && <p className="tl-compte">{Math.ceil(-ecoule / 1000)}</p>}
      {pub.epreuve === 'doigt' ? (
        ecoule >= 0 && <Doigt onDone={finir} />
      ) : (
        <Mouvement genre={pub.epreuve === 'statue' ? 'statue' : 'plateau'} ecoule={ecoule} onDone={finir} />
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}

function Mouvement({
  genre,
  ecoule,
  onDone,
}: {
  genre: 'statue' | 'plateau';
  ecoule: number;
  onDone: (note: number | null) => void;
}) {
  const outils = useMemo(() => ({ statue: new Statue(), plateau: new Plateau(), tour: new SpinTracker() }), []);
  const [vue, setVue] = useState({ x: 0, y: 0, reste: 1, tour: 0 });
  const cap = useRef(false);
  const parti = useRef(false);
  const peint = useRef(0);
  const broadcast = useSensorBroadcast(12);
  const duree = MESURE_MS[genre];

  const { signal, recalibrate } = useMotionFeed(true, (f) => {
    broadcast({ x: f.tilt.x, y: f.tilt.y, energy: Math.min(1, (f.accel ?? 0) / 10) }, f.t);
    if (parti.current) {
      outils.statue.feed(f.tilt.x, f.tilt.y, f.accel);
      outils.plateau.feed(f.face, f.t);
      if (f.alpha !== null) {
        cap.current = true;
        outils.tour.feed(f.alpha);
      }
    }
    if (f.t - peint.current < 50) return;
    peint.current = f.t;
    setVue({ x: f.tilt.x, y: f.tilt.y, reste: outils.plateau.reste, tour: outils.tour.degrees });
  });

  const lance = ecoule >= 0;
  useEffect(() => {
    if (!lance) return;
    // La pose de référence est celle du départ, pas celle du moment où l’on regardait encore l’écran.
    recalibrate();
    parti.current = true;
  }, [lance, recalibrate]);
  const fini = ecoule >= duree;
  useEffect(() => {
    if (signal === 'no') onDone(null);
    else if (fini) {
      const muet = outils.statue.mesures === 0;
      onDone(
        muet
          ? null
          : genre === 'statue'
            ? outils.statue.note()
            : outils.plateau.note(cap.current ? outils.tour.degrees : null),
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fini, signal]);

  const reste = Math.max(0, Math.ceil((duree - Math.max(0, ecoule)) / 1000));
  if (genre === 'statue') {
    return (
      <>
        <div className="et-cible" aria-hidden="true">
          <i style={{ transform: `translate(${vue.x * 110}px, ${vue.y * 110}px)` }} />
        </div>
        <p className="tl-grand">{lance ? `Ne bougez plus : ${reste} s` : 'Bras tendu, en place…'}</p>
      </>
    );
  }
  return (
    <>
      <div className="et-verre" aria-hidden="true">
        <i style={{ transform: `rotate(${(-vue.x * 30).toFixed(1)}deg) scaleY(${vue.reste.toFixed(3)})` }} />
      </div>
      <p className="tl-grand">{lance ? `Tournez : ${reste} s` : 'À plat sur la paume…'}</p>
      <p className="muted">
        Verre {Math.round(vue.reste * 100)} % · Tour {Math.min(360, Math.round(vue.tour))}°
      </p>
    </>
  );
}

function Doigt({ onDone }: { onDone: (note: number) => void }) {
  const cibles = useMemo(
    () => Array.from({ length: CIBLES }, () => ({ x: 14 + Math.random() * 72, y: 12 + Math.random() * 76 })),
    [],
  );
  const [i, setI] = useState(0);
  const compte = useRef({ touchees: 0, rates: 0, debut: performance.now() });
  const fin = useRef(onDone);
  useEffect(() => {
    fin.current = onDone;
  });
  const clore = () => {
    const c = compte.current;
    fin.current(noteDoigt(c.touchees, performance.now() - c.debut, c.rates));
  };
  useEffect(() => {
    const id = window.setTimeout(clore, MESURE_MS.doigt);
    return () => window.clearTimeout(id);
  }, []);
  const cible = cibles[i];
  return (
    <>
      <div
        className="et-terrain"
        onPointerDown={() => {
          compte.current.rates++;
        }}
      >
        {cible && (
          <button
            key={i}
            type="button"
            aria-label={`Cible ${i + 1}`}
            // Les cibles rétrécissent : la dernière demande un doigt encore d’accord avec le cerveau.
            style={{ left: `${cible.x}%`, top: `${cible.y}%`, width: 84 - i * 4, height: 84 - i * 4 }}
            onPointerDown={(e) => {
              e.stopPropagation();
              compte.current.touchees++;
              play('click');
              setI(i + 1);
              if (i + 1 >= CIBLES) clore();
            }}
          />
        )}
      </div>
      <p className="tl-grand">
        {Math.min(i, CIBLES)} / {CIBLES}
      </p>
    </>
  );
}
