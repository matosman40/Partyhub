import { Objet } from '../../client/Objet.js';
import { useEffect, useRef, useState } from 'react';
import type { PlayerViewProps } from '../../client/types.js';
import { play, unlockAudio } from '../../client/audio.js';
import { useWakeLock, vibrate } from '../../client/device.js';
import { ShakeDetector } from '../../client/sensors-core.js';
import { motionToAsk, requestMotionAccess, useMotionFeed } from '../../client/sensors.js';
import { Avatar, FinalScreen, WaitingScreen } from '../../client/ui.js';
import { TENUE_MIN_MS } from '../limites.js';
import { Patate } from './Patate.js';
import type { PatatePrivate, PatatePublic } from './types.js';

type Send = PlayerViewProps['send'];

/** Passer un téléphone de main en main donne de petites secousses : seule une vraie brutalité compte. */
const CHOC = 22;
/** Cosinus de l’angle toléré (environ 45 degrés) avant de renverser la purée. */
const FACE_MIN = 0.7;
const REPIT_MS = 2500;

export function PatatePlayer({ publicState, playerState, send }: PlayerViewProps) {
  const pub = publicState as PatatePublic | undefined;
  const me = playerState as PatatePrivate | undefined;
  useWakeLock(Boolean(me?.patate) && pub?.phase !== 'final');
  if (!pub || !me) return null;
  if (pub.phase === 'ready') return <WaitingScreen title="Rapprochez-vous" text="Un téléphone va circuler." />;
  if (pub.phase === 'final') return <FinalScreen points={me.points} rank={me.rank} />;
  if (me.patate) return <Tubercule pub={pub} send={send} />;
  return <Spectateur pub={pub} me={me} send={send} />;
}

/** Le téléphone qui circule : tout l’écran appartient à celui qui le tient. */
function Tubercule({ pub, send }: { pub: PatatePublic; send: Send }) {
  const [error, setError] = useState<string | null>(null);
  const [tenu, setTenu] = useState(false);
  const jeu = pub.phase === 'jeu';
  const [secousses] = useState(() => new ShakeDetector(CHOC, REPIT_MS));
  const dernier = useRef(0);
  const vue = useRef(pub);
  useEffect(() => {
    vue.current = pub;
  });

  // Le bouton n’arrive qu’après un court instant : pas de patate refilée sans un mot.
  useEffect(() => {
    setTenu(false);
    setError(null);
    if (!jeu) return;
    vibrate(60);
    const id = window.setTimeout(() => setTenu(true), TENUE_MIN_MS + 150);
    return () => window.clearTimeout(id);
  }, [jeu, pub.prise]);
  useEffect(() => {
    if (pub.phase !== 'boum') return;
    play('explode');
    vibrate([200, 80, 400]);
  }, [pub.phase]);

  useMotionFeed(jeu, (frame) => {
    const choc = frame.accel !== null && secousses.feed(frame.accel, frame.t);
    const renverse = vue.current.variante === 'plat' && frame.face < FACE_MIN;
    if ((!choc && !renverse) || frame.t - dernier.current < REPIT_MS) return;
    dernier.current = frame.t;
    vibrate([60, 40, 60]);
    void send('bruler', { n: vue.current.prise, cause: choc ? 'secousse' : 'renverse' });
  });

  async function act(type: string, payload: unknown = {}) {
    setError(null);
    const res = await send(type, payload);
    if (!res.ok) setError(res.error ?? 'Refusé');
  }

  return (
    <section className={`player-game tl-phone pc-tel chaleur-${pub.chaleur}`}>
      {pub.phase === 'annonce' && (
        <>
          <Patate chaleur={1} />
          <h2>Votre téléphone est la patate</h2>
          <p>{pub.rule}</p>
        </>
      )}
      {pub.phase === 'prise' && (
        <>
          <Patate chaleur={1} />
          <h2>Tout le monde est prêt ?</h2>
          <p>De la main à la main, sans le lancer ni le secouer : il explose plus vite.</p>
          <button
            type="button"
            className="tl-gros"
            onClick={() => {
              unlockAudio();
              const acces = motionToAsk() ? requestMotionAccess() : Promise.resolve('granted' as const);
              void acces.then(() => act('allumer'));
            }}
          >
            Allumer la mèche
          </button>
        </>
      )}
      {jeu && pub.porteur && (
        <>
          <p className="pc-main" key={pub.prise}>
            <Avatar name={pub.porteur.name} size="lg" />
            <strong>{pub.porteur.name}</strong>
          </p>
          {pub.variante === 'plat' && <p className="tl-secret">Gardez-moi à plat !</p>}
          {pub.variante === 'liste' && <p className="tl-secret">Jamais deux fois la même réponse</p>}
          <h2 className="tl-mot">{pub.carte}</h2>
          <button
            type="button"
            className="tl-gros"
            disabled={!tenu}
            onClick={() => void act('passer', { n: pub.prise })}
          >
            {tenu ? (
              <>
                Répondu ! Je passe à <b>{pub.suivant}</b>
              </>
            ) : (
              'Répondez à voix haute…'
            )}
          </button>
        </>
      )}
      {pub.phase === 'boum' && pub.porteur && (
        <>
          <Patate chaleur={3} boum />
          <h2>{pub.porteur.name}, c’est pour vous</h2>
          <p className="tl-mot">{pub.gage}</p>
          {pub.gageFait === null ? (
            <div className="tl-deux">
              <button type="button" className="tl-gros is-ok" onClick={() => void act('gage', { fait: true })}>
                C’est fait
              </button>
              <button type="button" className="tl-gros is-non" onClick={() => void act('gage', { fait: false })}>
                Je refuse
              </button>
            </div>
          ) : (
            <p className="notice">Rendez le téléphone à {pub.proprio?.name}.</p>
          )}
        </>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}

/** Les autres téléphones : une seule arme par manche. */
function Spectateur({ pub, me, send }: { pub: PatatePublic; me: PatatePrivate; send: Send }) {
  const [busy, setBusy] = useState(false);
  if (pub.phase === 'jeu') {
    return (
      <section className="player-game fade-in tl-phone">
        <p className="tl-carte-tete">
          <Avatar name={pub.porteur?.name ?? ''} /> <strong>{pub.porteur?.name}</strong> a la patate
        </p>
        <button
          type="button"
          className="pc-souffle"
          disabled={me.souffle || busy}
          onClick={() => {
            setBusy(true);
            void send('souffler').finally(() => setBusy(false));
          }}
        >
          <span aria-hidden="true">{me.souffle ? '💨' : '🔥'}</span>
          {me.souffle ? 'Vous avez soufflé' : 'Souffler sur la mèche'}
        </button>
        <p className="muted">
          {me.souffle
            ? 'Une fois par manche. Priez pour ne pas la recevoir.'
            : 'Elle explosera plus tôt. Visez bien le moment.'}
        </p>
      </section>
    );
  }
  return (
    <section className="player-game fade-in tl-phone" key={pub.phase}>
      <p className="tl-icone" aria-hidden="true">
        <Objet e={pub.phase === 'boum' ? '💥' : pub.icon} />
      </p>
      <h2>{pub.phase === 'boum' ? `${pub.porteur?.name} a perdu` : pub.title}</h2>
      <p>{pub.phase === 'boum' ? 'Profitez du gage. +100 pour les survivants.' : pub.rule}</p>
      <p className="muted">Posez votre téléphone à portée : c’est celui de {pub.proprio?.name} qui circule.</p>
    </section>
  );
}
