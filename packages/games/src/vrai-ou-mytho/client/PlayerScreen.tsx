import { useState } from 'react';
import { useWakeLock } from '../../client/device.js';
import { useRemaining } from '../../client/hooks.js';
import { Erreur, Patience, useEnvoi, type Send } from '../../client/soiree.js';
import type { PlayerViewProps } from '../../client/types.js';
import { FinalScreen, WaitingScreen } from '../../client/ui.js';
import { ANECDOTE_MAX, type MythoPrivate, type MythoPublic } from '../module.js';

export function MythoPlayer({ publicState, playerState, send, now }: PlayerViewProps) {
  const pub = publicState as MythoPublic | undefined;
  const me = playerState as MythoPrivate | undefined;
  const remaining = useRemaining(pub?.endsAt, now);
  useWakeLock(Boolean(pub) && pub?.phase !== 'final');
  if (!pub || !me) return null;
  if (pub.phase === 'ready') return <WaitingScreen title="Bientôt" text="Cherchez dans vos pires souvenirs." />;
  if (pub.phase === 'final') return <FinalScreen points={me.points} rank={me.rank} />;
  if (pub.phase === 'ecriture') {
    if (me.rendu) return <Patience icone="🤐" titre="C’est noté" texte="Pas un mot avant votre tour." />;
    return <Ecrire key={pub.manche} me={me} send={send} secondes={Math.ceil(remaining / 1000)} />;
  }
  if (me.auteur)
    return (
      <Patience icone="😇" titre="C’est la vôtre" texte="Racontez, avec les détails. Et regardez-les dans les yeux." />
    );
  if (pub.phase === 'vote' && me.vote === null) return <Vote key={pub.anecdote?.numero} pub={pub} send={send} />;
  return <Patience icone="👀" titre="Regardez la TV" texte={`${me.points} points pour vous.`} />;
}

function Ecrire({ me, send, secondes }: { me: MythoPrivate; send: Send; secondes: number }) {
  const [texte, setTexte] = useState('');
  const [vraie, setVraie] = useState<boolean | null>(null);
  const [n, setN] = useState(0);
  const { busy, error, envoyer } = useEnvoi(send);
  return (
    <section className="player-game fade-in tl-phone">
      <h2>Votre anecdote</h2>
      <p className="muted">
        Une idée : {me.amorces[n % Math.max(1, me.amorces.length)]}{' '}
        <button type="button" className="btn small" onClick={() => setN((x) => x + 1)}>
          Une autre
        </button>
      </p>
      <label className="mj-form">
        <span className="sr-only">Votre anecdote</span>
        <textarea
          rows={5}
          maxLength={ANECDOTE_MAX}
          value={texte}
          placeholder="Une fois, j’ai…"
          onChange={(e) => setTexte(e.target.value)}
        />
      </label>
      <div className="tl-deux" role="group" aria-label="Vraie ou inventée">
        {[true, false].map((v) => (
          <button
            key={String(v)}
            type="button"
            className={`btn big ${vraie === v ? 'primary' : ''}`}
            aria-pressed={vraie === v}
            onClick={() => setVraie(v)}
          >
            {v ? 'Vraie' : 'Inventée'}
          </button>
        ))}
      </div>
      <button
        type="button"
        className="tl-gros"
        disabled={busy || vraie === null || texte.trim().length < 5}
        onClick={() => void envoyer('anecdote', { texte, vraie })}
      >
        Envoyer · {secondes} s
      </button>
      <Erreur texte={error} />
    </section>
  );
}

function Vote({ pub, send }: { pub: MythoPublic; send: Send }) {
  const { busy, error, envoyer } = useEnvoi(send);
  return (
    <section className="player-game fade-in tl-phone">
      <h2>Vous croyez {pub.anecdote!.name} ?</h2>
      <p>« {pub.anecdote!.texte} »</p>
      <div className="tl-deux">
        <button type="button" className="tl-gros" disabled={busy} onClick={() => void envoyer('vote', { vraie: true })}>
          Vrai
        </button>
        <button
          type="button"
          className="tl-gros is-non"
          disabled={busy}
          onClick={() => void envoyer('vote', { vraie: false })}
        >
          Mytho
        </button>
      </div>
      <Erreur texte={error} />
    </section>
  );
}
