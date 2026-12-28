import { useState } from 'react';
import { useWakeLock } from '../../client/device.js';
import { useRemaining } from '../../client/hooks.js';
import { Erreur, Patience, useEnvoi, type Send } from '../../client/soiree.js';
import type { PlayerViewProps } from '../../client/types.js';
import { FinalScreen, WaitingScreen } from '../../client/ui.js';
import { PhotoCapture } from '../../imite-moi/client/Capture.js';
import { REPONSE_MAX, type DefiPrivate, type DefiPublic } from '../module.js';
import { REGLES } from './HostScreen.js';

export function DefiPlayer({ publicState, playerState, send, now }: PlayerViewProps) {
  const pub = publicState as DefiPublic | undefined;
  const me = playerState as DefiPrivate | undefined;
  const remaining = useRemaining(pub?.endsAt, now);
  useWakeLock(Boolean(pub) && pub?.phase !== 'final');
  if (!pub || !me) return null;
  if (pub.phase === 'ready') return <WaitingScreen title="Bientôt" text="Pas de triche, pas de regards." />;
  if (pub.phase === 'final') return <FinalScreen points={me.points} rank={me.rank} />;
  if (pub.phase === 'reponse') {
    if (me.rendu) return <Patience icone="🤐" titre="C’est envoyé" texte="Visage neutre. On attend les autres." />;
    return <Repondre key={pub.manche} pub={pub} send={send} secondes={Math.ceil(remaining / 1000)} />;
  }
  if (pub.phase === 'vote' && me.vote === null) return <Vote key={pub.manche} pub={pub} me={me} send={send} />;
  return (
    <Patience
      icone="👀"
      titre={me.gain > 0 ? `+${me.gain} points` : 'Regardez la TV'}
      texte={`${me.points} points pour vous.`}
    />
  );
}

function Repondre({ pub, send, secondes }: { pub: DefiPublic; send: Send; secondes: number }) {
  const [texte, setTexte] = useState('');
  const { busy, error, envoyer } = useEnvoi(send);
  const c = pub.consigne!;
  return (
    <section className="player-game fade-in tl-phone">
      <p className="tl-secret">
        {REGLES[c.genre]![0]} · {secondes} s
      </p>
      <h2>{c.texte}</h2>
      {c.genre === 'photo' ? (
        <PhotoCapture mode="grimace" busy={busy} onSubmit={(image) => void envoyer('photo', { image })} />
      ) : c.choix.length > 0 ? (
        <div className="mj-choix">
          {c.choix.map((x) => (
            <button
              key={x}
              type="button"
              className="btn big"
              disabled={busy}
              onClick={() => void envoyer('texte', { texte: x })}
            >
              {x}
            </button>
          ))}
        </div>
      ) : (
        <form
          className="mj-form"
          onSubmit={(e) => {
            e.preventDefault();
            if (texte.trim()) void envoyer('texte', { texte });
          }}
        >
          <label>
            <span className="sr-only">Votre réponse</span>
            <input
              value={texte}
              maxLength={REPONSE_MAX}
              autoComplete="off"
              onChange={(e) => setTexte(e.target.value)}
            />
          </label>
          <button type="submit" className="tl-gros" disabled={busy || texte.trim() === ''}>
            Valider
          </button>
        </form>
      )}
      <Erreur texte={error} />
    </section>
  );
}

function Vote({ pub, me, send }: { pub: DefiPublic; me: DefiPrivate; send: Send }) {
  const { busy, error, envoyer } = useEnvoi(send);
  return (
    <section className="player-game fade-in tl-phone">
      <h2>La meilleure ?</h2>
      <div className="mj-choix">
        {pub.reponses.map((r, i) => (
          <button
            key={r.name}
            type="button"
            className="btn"
            disabled={busy || i === me.moi}
            onClick={() => void envoyer('vote', { choix: i })}
          >
            {r.texte && <span>« {r.texte} »</span>}
            <strong>{i === me.moi ? 'Vous' : r.name}</strong>
          </button>
        ))}
      </div>
      <Erreur texte={error} />
    </section>
  );
}
