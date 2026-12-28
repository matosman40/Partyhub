import { useState } from 'react';
import { useWakeLock } from '../../client/device.js';
import { useRemaining } from '../../client/hooks.js';
import { EQUIPES, Erreur, Patience, useEnvoi, type Send } from '../../client/soiree.js';
import type { PlayerViewProps } from '../../client/types.js';
import { FinalScreen, WaitingScreen } from '../../client/ui.js';
import { ERREURS_MAX, type SondagePrivate, type SondagePublic } from '../module.js';

export function SondagePlayer({ publicState, playerState, send, now }: PlayerViewProps) {
  const pub = publicState as SondagePublic | undefined;
  const me = playerState as SondagePrivate | undefined;
  const remaining = useRemaining(pub?.endsAt, now);
  useWakeLock(Boolean(pub) && pub?.phase !== 'final');
  if (!pub || !me) return null;
  if (pub.phase === 'ready') return <WaitingScreen title="Bientôt" text="Pensez comme tout le monde." />;
  if (pub.phase === 'final') return <FinalScreen points={me.points} rank={me.rank} />;
  if (me.actif)
    return <Repondre key={pub.numero} pub={pub} me={me} send={send} secondes={Math.ceil(remaining / 1000)} />;
  if (pub.phase === 'jeu' && me.equipe !== null)
    return (
      <Patience icone="🤫" titre="Préparez le vol" texte="S’ils font trois erreurs, vous aurez une seule réponse." />
    );
  if (pub.phase === 'jeu') return <Patience icone="❌" titre="Trois erreurs" texte="Regardez les autres se tromper." />;
  return (
    <Patience
      icone="📊"
      titre={pub.question ?? 'Regardez la TV'}
      texte={`${me.equipe !== null ? `Vous êtes avec ${EQUIPES[me.equipe]!.toLowerCase()}. ` : ''}${me.points} points pour vous.`}
    />
  );
}

function Repondre({
  pub,
  me,
  send,
  secondes,
}: {
  pub: SondagePublic;
  me: SondagePrivate;
  send: Send;
  secondes: number;
}) {
  const [texte, setTexte] = useState('');
  const { busy, error, envoyer } = useEnvoi(send);
  return (
    <section className="player-game fade-in tl-phone">
      <h2>{pub.question}</h2>
      <p>
        {pub.phase === 'vol'
          ? 'Une seule réponse pour voler la cagnotte !'
          : `${secondes} s · erreurs : ${me.erreurs} / ${ERREURS_MAX}`}
      </p>
      <form
        className="mj-form"
        onSubmit={(e) => {
          e.preventDefault();
          if (texte.trim()) void envoyer('reponse', { texte }).then((ok) => ok && setTexte(''));
        }}
      >
        <label>
          <span className="sr-only">Votre réponse</span>
          <input value={texte} maxLength={60} autoComplete="off" onChange={(e) => setTexte(e.target.value)} />
        </label>
        <button type="submit" className="tl-gros" disabled={busy || texte.trim() === ''}>
          Je réponds
        </button>
      </form>
      <Erreur texte={error} />
    </section>
  );
}
