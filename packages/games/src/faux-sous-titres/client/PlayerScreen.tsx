import { useState } from 'react';
import { useWakeLock } from '../../client/device.js';
import type { PlayerViewProps } from '../../client/types.js';
import { FinalScreen, WaitingScreen } from '../../client/ui.js';
import { LIGNE_MAX } from '../module.js';
import type { SousTitresPrivate, SousTitresPublic } from './types.js';

type Send = PlayerViewProps['send'];

export function SousTitresPlayer({ publicState, playerState, send }: PlayerViewProps) {
  const pub = publicState as SousTitresPublic | undefined;
  const me = playerState as SousTitresPrivate | undefined;
  useWakeLock(Boolean(pub) && pub?.phase !== 'final');
  if (!pub || !me) return null;
  if (pub.phase === 'ready') return <WaitingScreen title="Bientôt la séance" text="Taillez votre plume." />;
  if (pub.phase === 'final') return <FinalScreen points={me.points} rank={me.rank} />;
  if (pub.phase === 'ecriture' && !me.rendu) return <Pupitre key={pub.manche} pub={pub} me={me} send={send} />;
  if (pub.phase === 'vote' && me.vote === null) return <Vote pub={pub} me={me} send={send} />;
  const mots: Partial<Record<SousTitresPublic['phase'], [string, string]>> = {
    ecriture: ['C’est envoyé', 'On attend les auteurs les plus lents.'],
    diffusion: ['Regardez la TV', 'Votre version passe dans le lot. Ne riez pas trop fort à la vôtre.'],
    vote: ['Vote enregistré', 'Le verdict arrive.'],
    bilan: ['Le verdict', `${me.points} points pour vous.`],
  };
  const [titre, texte] = mots[pub.phase] ?? ['Regardez la TV', 'Il manque une réplique. Ce sera la vôtre.'];
  return (
    <section className="player-game fade-in tl-phone">
      <p className="tl-icone" aria-hidden="true">
        🍿
      </p>
      <h2>{titre}</h2>
      <p>{texte}</p>
    </section>
  );
}

function Pupitre({ pub, me, send }: { pub: SousTitresPublic; me: SousTitresPrivate; send: Send }) {
  const [texte, setTexte] = useState('');
  const [appuis, setAppuis] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <section className="player-game fade-in tl-phone">
      <h2>La réplique qui manque</h2>
      <ol className="fst-dialogue">
        {pub.donnes.map((t, i) => (
          <li key={i} className={i === pub.trou ? 'is-trou' : undefined}>
            {i === pub.trou ? (
              <>
                <label>
                  <span>À vous</span>
                  <textarea
                    rows={2}
                    maxLength={LIGNE_MAX}
                    value={texte}
                    placeholder="Il ou elle dit…"
                    onChange={(e) => setTexte(e.target.value.replace(/\n/g, ' '))}
                  />
                </label>
                <button
                  type="button"
                  className="btn small"
                  onClick={() => {
                    setTexte(me.idees[appuis % Math.max(1, me.idees.length)] ?? '');
                    setAppuis(appuis + 1);
                  }}
                >
                  Souffler
                </button>
              </>
            ) : (
              `« ${t} »`
            )}
          </li>
        ))}
      </ol>
      <button
        type="button"
        className="tl-gros db-pret"
        disabled={busy || texte.trim() === ''}
        onClick={() => {
          setBusy(true);
          setError(null);
          void send('texte', { texte }).then((r) => {
            setBusy(false);
            if (!r.ok) setError(r.error ?? 'Refusé');
          });
        }}
      >
        Envoyer
      </button>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}

function Vote({ pub, me, send }: { pub: SousTitresPublic; me: SousTitresPrivate; send: Send }) {
  const [error, setError] = useState<string | null>(null);
  return (
    <section className="player-game fade-in tl-phone">
      <h2>La meilleure réplique ?</h2>
      <div className="db-votes fst-votes">
        {pub.versions.map((texte, i) => (
          <button
            key={i}
            type="button"
            className="btn"
            disabled={i === me.maVersion}
            onClick={() => {
              setError(null);
              void send('vote', { version: i }).then((r) => {
                if (!r.ok) setError(r.error ?? 'Refusé');
              });
            }}
          >
            <strong>{i === me.maVersion ? 'La vôtre' : `Version ${i + 1}`}</strong>
            <span>« {texte} »</span>
          </button>
        ))}
      </div>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
