import { useState } from 'react';
import { useWakeLock } from '../../client/device.js';
import { useRemaining } from '../../client/hooks.js';
import { Erreur, Patience, useEnvoi, type Send } from '../../client/soiree.js';
import type { PlayerViewProps } from '../../client/types.js';
import { FinalScreen, WaitingScreen } from '../../client/ui.js';
import { reduireImage } from '../../derniere-tournee/client/images.js';
import { SCENE_MAX, type PhotoPrivate, type PhotoPublic } from '../module.js';

export function PhotoPlayer({ publicState, playerState, send, now }: PlayerViewProps) {
  const pub = publicState as PhotoPublic | undefined;
  const me = playerState as PhotoPrivate | undefined;
  const remaining = useRemaining(pub?.endsAt, now);
  useWakeLock(Boolean(pub) && pub?.phase !== 'final');
  if (!pub || !me) return null;
  if (pub.phase === 'ready') return <WaitingScreen title="Bientôt" text="Repérez les lieux." />;
  if (pub.phase === 'final') return <FinalScreen points={me.points} rank={me.rank} />;
  if (pub.phase === 'choix') {
    if (me.maitre) return <Choisir key={pub.tour} me={me} send={send} />;
    return <Patience icone="🏃" titre="Tenez-vous prêt" texte={`${pub.maitre} choisit la scène.`} />;
  }
  if (pub.phase === 'photo') {
    if (me.maitre) return <Patience icone="⏱️" titre="Regardez-les courir" texte={`« ${pub.scene} »`} />;
    const secondes = Math.max(0, Math.ceil((remaining - pub.graceMs) / 1000));
    return <Photographier key={pub.tour} pub={pub} me={me} send={send} secondes={secondes} />;
  }
  if (pub.phase === 'vote' && me.vote === null) return <Vote pub={pub} me={me} send={send} />;
  return <Patience icone="🖼️" titre="Regardez la TV" texte={`${me.points} points pour vous.`} />;
}

function Choisir({ me, send }: { me: PhotoPrivate; send: Send }) {
  const [texte, setTexte] = useState('');
  const { busy, error, envoyer } = useEnvoi(send);
  return (
    <section className="player-game fade-in tl-phone">
      <h2>Vous êtes le maître du jeu</h2>
      <p>Que doivent-ils photographier ?</p>
      <div className="mj-choix is-liste">
        {me.propositions.map((p) => (
          <button
            key={p}
            type="button"
            className="btn"
            disabled={busy}
            onClick={() => void envoyer('scene', { texte: p })}
          >
            {p}
          </button>
        ))}
      </div>
      <form
        className="mj-form"
        onSubmit={(e) => {
          e.preventDefault();
          void envoyer('scene', { texte });
        }}
      >
        <label className="field">
          <span>Ou votre propre idée</span>
          <input value={texte} maxLength={SCENE_MAX} placeholder="Un poil" onChange={(e) => setTexte(e.target.value)} />
        </label>
        <button type="submit" className="btn big primary" disabled={busy || texte.trim().length < 2}>
          Annoncer
        </button>
      </form>
      <Erreur texte={error} />
    </section>
  );
}

function Photographier({
  pub,
  me,
  send,
  secondes,
}: {
  pub: PhotoPublic;
  me: PhotoPrivate;
  send: Send;
  secondes: number;
}) {
  const [apercu, setApercu] = useState<string | null>(null);
  const [encours, setEncours] = useState(false);
  const { busy, error, setError, envoyer } = useEnvoi(send);
  async function choisir(fichier: File | undefined) {
    if (!fichier) return;
    setEncours(true);
    setError(null);
    try {
      const image = await reduireImage(fichier);
      // Elle part tout de suite : on peut encore la refaire tant qu’il reste du temps.
      if (await envoyer('photo', { image })) setApercu(image);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Photo impossible.');
    }
    setEncours(false);
  }
  return (
    <section className="player-game fade-in tl-phone">
      <p className="tl-mot">{pub.scene}</p>
      <p className="tl-secret">{secondes} s</p>
      {apercu && <img className="mj-photo" src={apercu} alt="Votre photo" />}
      <label className={`btn big dt-fichier ${me.envoyee ? '' : 'primary'}`}>
        {encours || busy ? 'Envoi…' : me.envoyee ? 'La refaire' : '📸 Prendre la photo'}
        <input
          type="file"
          accept="image/*"
          capture="environment"
          disabled={encours || busy}
          onChange={(e) => {
            void choisir(e.target.files?.[0]);
            e.target.value = '';
          }}
        />
      </label>
      {me.envoyee && <p>Photo reçue ✔</p>}
      <Erreur texte={error} />
    </section>
  );
}

function Vote({ pub, me, send }: { pub: PhotoPublic; me: PhotoPrivate; send: Send }) {
  const { busy, error, envoyer } = useEnvoi(send);
  return (
    <section className="player-game fade-in tl-phone">
      <h2>La meilleure photo ?</h2>
      <p>Regardez les numéros sur la TV.{me.maitre ? ' Votre voix compte double.' : ''}</p>
      <div className="mj-choix">
        {Array.from({ length: pub.nombre }, (_, i) => (
          <button
            key={i}
            type="button"
            className="btn big"
            disabled={busy || i === me.maPhoto}
            onClick={() => void envoyer('vote', { photo: i })}
          >
            {i === me.maPhoto ? 'La vôtre' : `Photo ${i + 1}`}
          </button>
        ))}
      </div>
      <Erreur texte={error} />
    </section>
  );
}
