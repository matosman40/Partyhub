import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { PlayerViewProps } from '../../client/types.js';
import { play, unlockAudio } from '../../client/audio.js';
import { useWakeLock, vibrate } from '../../client/device.js';
import { useRemaining } from '../../client/hooks.js';
import { FlipDetector } from '../../client/sensors-core.js';
import { motionWorks, useMotionFeed } from '../../client/sensors.js';
import { Avatar, Countdown, FinalScreen, WaitingScreen } from '../../client/ui.js';
import type { FrontPrivate, FrontPublic } from './types.js';

type Send = PlayerViewProps['send'];

export function FrontPlayer({ publicState, playerState, playerId, now, send }: PlayerViewProps) {
  const pub = publicState as FrontPublic | undefined;
  const me = playerState as FrontPrivate | undefined;
  const remaining = useRemaining(pub?.endsAt, now);
  // Téléphone posé sur le front : personne ne touche l’écran pendant une minute, il ne doit pas s’éteindre.
  useWakeLock(Boolean(me?.acteur) && (pub?.phase === 'pose' || pub?.phase === 'jeu'));
  if (!pub || !me) return null;
  if (pub.phase === 'ready')
    return <WaitingScreen title="Installez-vous" text="Le premier front est choisi sur la TV." />;
  if (pub.phase === 'final') return <FinalScreen points={me.points} rank={me.rank} />;
  const name = pub.acteur?.name ?? '';

  if (me.acteur && pub.phase === 'pose') {
    return (
      <Plein className="is-pose">
        <div className="sf-tourne">
          <p className="sf-ordre">Sur le front, écran vers les autres</p>
          <p className="sf-mot is-court">{Math.max(1, Math.ceil(remaining / 1000))}</p>
        </div>
      </Plein>
    );
  }
  if (me.acteur && pub.phase === 'jeu') return <Front pub={pub} me={me} remaining={remaining} send={send} />;

  return (
    <section className="player-game fade-in tl-phone" key={`${pub.passage}-${pub.phase}`}>
      {me.acteur ? (
        pub.phase === 'pret' ? (
          <Pret pub={pub} send={send} />
        ) : (
          <Bilan pub={pub} me={me} playerId={playerId} send={send} />
        )
      ) : (
        <>
          <p className="tl-carte-tete">
            <Avatar name={name} /> <strong>{name}</strong>
            {pub.phase === 'jeu' && <Countdown remaining={remaining} />}
          </p>
          {pub.phase === 'jeu' ? (
            <Complice pub={pub} me={me} name={name} send={send} />
          ) : (
            <>
              <p className="tl-icone" aria-hidden="true">
                {pub.phase === 'bilan' ? '👏' : pub.consigne.icon}
              </p>
              <h2>
                {pub.phase === 'bilan' ? `${pub.trouves} trouvé${pub.trouves > 1 ? 's' : ''}` : pub.consigne.titre}
              </h2>
              <p>
                {pub.phase !== 'bilan'
                  ? pub.consigne.texte
                  : pub.aide
                    ? `Meilleur complice : ${pub.aide}.`
                    : 'Le meilleur complice gagne 100 points.'}
              </p>
            </>
          )}
        </>
      )}
    </section>
  );
}

function Pret({ pub, send }: { pub: FrontPublic; send: Send }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function go() {
    setBusy(true);
    setError(null);
    unlockAudio();
    // iOS n’accepte la demande de mouvement que dans l’appui lui-même : elle part en premier.
    const capteur = await motionWorks();
    const res = await send('pret', { capteur });
    setBusy(false);
    if (!res.ok) setError(res.error ?? 'Refusé');
  }

  return (
    <>
      <p className="tl-icone" aria-hidden="true">
        🤳
      </p>
      <h2>C’est à vous de deviner</h2>
      <ol className="tl-gestes">
        <li>
          <b>Sur le front</b> En largeur, écran vers les autres
        </li>
        <li>
          <b>Vers le sol</b> Trouvé !
        </li>
        <li>
          <b>Vers le plafond</b> Je passe
        </li>
      </ol>
      <p className="notice">
        <strong>{pub.consigne.titre}.</strong> C’est ce que les autres ont le droit de faire.
      </p>
      <button type="button" className="tl-gros" disabled={busy} onClick={() => void go()}>
        {busy ? 'Un instant…' : 'Je suis prêt'}
      </button>
      <button type="button" className="link-btn" disabled={busy} onClick={() => void send('saute')}>
        Je passe mon tour
      </button>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </>
  );
}

/** Plein écran, dans la couche du dessus du navigateur : aucun cadre animé de la page ne peut l’enfermer. */
function Plein({ className, children }: { className: string; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement | null>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open && typeof dialog.showModal === 'function') dialog.showModal();
    return () => dialog?.close?.();
  }, []);
  return (
    <dialog
      ref={ref}
      className={`sf-plein ${className}`}
      aria-label="Téléphone sur le front"
      onCancel={(e) => e.preventDefault()}
    >
      {children}
    </dialog>
  );
}

/** Le téléphone sur le front : un mot géant, et rien d’autre. Le bas du téléphone valide, le haut passe. */
function Front({ pub, me, remaining, send }: { pub: FrontPublic; me: FrontPrivate; remaining: number; send: Send }) {
  const [flip] = useState(() => new FlipDetector());
  const [flash, setFlash] = useState<'ok' | 'non' | null>(null);
  const envoye = useRef(-1);
  const n = useRef(me.n);
  useEffect(() => {
    n.current = me.n;
  }, [me.n]);
  const timer = useRef(0);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const repondre = (trouve: boolean) => {
    if (envoye.current === n.current) return;
    const vise = n.current;
    envoye.current = vise;
    setFlash(trouve ? 'ok' : 'non');
    play(trouve ? 'win' : 'buzz');
    vibrate(trouve ? 80 : [40, 60, 40]);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setFlash(null), 900);
    void send('mot', { n: vise, ok: trouve }).then((res) => {
      // Envoi perdu : le geste suivant doit pouvoir repartir.
      if (!res.ok && envoye.current === vise) envoye.current = -1;
    });
  };
  const { signal } = useMotionFeed(true, (frame) => {
    const geste = flip.feed(frame.face, frame.t);
    if (geste) repondre(geste === 'bas');
  });

  const mot = me.mot ?? '';
  const seconds = Math.ceil(remaining / 1000);
  return (
    <Plein className={`${flash ? ` is-${flash}` : ''}${seconds <= 10 ? ' is-fin' : ''}`}>
      <div className="sf-tourne">
        <p className="sf-ordre">
          {pub.consigne.icon} {seconds} s · {pub.trouves} ✔
        </p>
        <p className={`sf-mot${mot.length > 26 ? ' is-long' : ''}`} key={me.n}>
          {flash === 'ok' ? 'Trouvé !' : flash === 'non' ? 'Suivant' : mot}
        </p>
        {signal === 'no' || !pub.capteur ? <p className="sf-ordre">Les autres valident depuis leur téléphone</p> : null}
      </div>
    </Plein>
  );
}

/** Les autres téléphones : le mot, la consigne, et les boutons quand celui du devineur ne sent pas le mouvement. */
function Complice({ pub, me, name, send }: { pub: FrontPublic; me: FrontPrivate; name: string; send: Send }) {
  return (
    <>
      <p className="tl-secret">Faites deviner à {name}</p>
      <h2 className="tl-mot" key={me.n}>
        {me.mot}
      </h2>
      <p className="notice">
        <strong>
          {pub.consigne.icon} {pub.consigne.titre}.
        </strong>{' '}
        {pub.consigne.texte}
      </p>
      {!pub.capteur && (
        <div className="tl-deux">
          <button type="button" className="tl-gros is-ok" onClick={() => void send('mot', { n: me.n, ok: true })}>
            Trouvé
          </button>
          <button type="button" className="tl-gros is-non" onClick={() => void send('mot', { n: me.n, ok: false })}>
            Passer
          </button>
        </div>
      )}
    </>
  );
}

function Bilan({ pub, me, playerId, send }: { pub: FrontPublic; me: FrontPrivate; playerId: string; send: Send }) {
  if (pub.saute) return <h2>Tour passé</h2>;
  return (
    <>
      <p className="big-number">+{pub.trouves * 100}</p>
      <h2>Qui vous a le mieux aidé ?</h2>
      <div className="mdr-choices">
        {pub.joueurs
          .filter((j) => j.id !== playerId)
          .map((j) => (
            <button
              key={j.id}
              type="button"
              className={me.aide === j.id ? 'is-mine' : undefined}
              disabled={me.aide !== null}
              onClick={() => void send('aide', { choix: j.id })}
            >
              <Avatar name={j.name} />
              <span>{j.name}</span>
            </button>
          ))}
      </div>
    </>
  );
}
