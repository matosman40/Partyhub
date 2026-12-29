import { useState } from 'react';
import { useWakeLock } from '../../client/device.js';
import { useRemaining } from '../../client/hooks.js';
import { Erreur, Patience, useEnvoi, type Send } from '../../client/soiree.js';
import type { PlayerViewProps } from '../../client/types.js';
import { FinalScreen, TimerBar } from '../../client/ui.js';
import type { RealisateurFouPrivate, RealisateurFouPublic } from '../module.js';

export function RealisateurFouPlayer({ publicState, playerState, send, now }: PlayerViewProps) {
  const pub = publicState as RealisateurFouPublic | undefined;
  const me = playerState as RealisateurFouPrivate | undefined;
  const remaining = useRemaining(pub?.endsAt, now);
  useWakeLock(Boolean(pub) && pub?.phase !== 'final');
  if (!pub || !me) return null;
  if (pub.phase === 'final') return <FinalScreen points={me.points} rank={me.rank} />;
  if (pub.phase === 'ecriture') {
    const n = me.missions.findIndex((m) => !m.fait);
    if (n < 0)
      return <Patience icone="🎬" titre="Coupez !" texte="Vos missions sont tournées. On attend les autres." />;
    return (
      <Tournage
        key={`${pub.numero}-${n}`}
        n={n}
        me={me}
        film={pub.film?.titre ?? ''}
        send={send}
        remaining={remaining}
        total={pub.durationMs}
      />
    );
  }
  if ((pub.phase === 'vote' || pub.phase === 'oscar') && me.vote === null) {
    const oscar = pub.phase === 'oscar';
    const choix = oscar ? pub.plans.map((p) => p.texte) : pub.affiches;
    if (choix.some((_, i) => !me.miens.includes(i)))
      return (
        <Vote
          key={pub.phase}
          titre={oscar ? 'L’Oscar de la meilleure idée ?' : 'La meilleure bande-annonce ?'}
          choix={choix}
          miens={me.miens}
          send={send}
        />
      );
  }
  if (pub.phase === 'vote' || pub.phase === 'oscar')
    return <Patience icone="🗳️" titre="A voté" texte="Le jury délibère, en mangeant." />;
  if (pub.phase === 'projection')
    return <Patience icone="🍿" titre="Chut, ça commence" texte="Gardez un air innocent pendant votre passage." />;
  return <Patience icone="🎥" titre="Regardez la TV" texte={`${me.points} points pour vous.`} />;
}

function Tournage({
  n,
  me,
  film,
  send,
  remaining,
  total,
}: {
  n: number;
  me: RealisateurFouPrivate;
  film: string;
  send: Send;
  remaining: number;
  total: number;
}) {
  const m = me.missions[n]!;
  const [texte, setTexte] = useState('');
  const [appuis, setAppuis] = useState(0);
  const { busy, error, envoyer } = useEnvoi(send);
  return (
    <section className="player-game fade-in tl-phone">
      <p className="muted">
        {film} · mission {n + 1} / {me.missions.length}
      </p>
      <h2>{m.nom}</h2>
      <p>{m.consigne}</p>
      <TimerBar remaining={remaining} total={total} />
      <textarea
        rows={3}
        maxLength={m.max}
        value={texte}
        aria-label={m.nom}
        onChange={(e) => setTexte(e.target.value)}
      />
      <button
        type="button"
        className="btn small"
        onClick={() => {
          setTexte(m.idees[appuis % m.idees.length] ?? '');
          setAppuis((x) => x + 1);
        }}
      >
        Souffler
      </button>
      <button
        type="button"
        className="tl-gros"
        disabled={busy || texte.trim().length < 2}
        onClick={() => void envoyer('ecrire', { n, texte })}
      >
        Envoyer
      </button>
      <Erreur texte={error} />
    </section>
  );
}

function Vote({ titre, choix, miens, send }: { titre: string; choix: string[]; miens: number[]; send: Send }) {
  const { busy, error, envoyer } = useEnvoi(send);
  return (
    <section className="player-game fade-in tl-phone">
      <h2>{titre}</h2>
      <div className="db-votes fst-votes">
        {choix.map((texte, i) => (
          <button
            key={i}
            type="button"
            className="btn"
            disabled={busy || miens.includes(i)}
            onClick={() => void envoyer('vote', { choix: i })}
          >
            {miens.includes(i) && <strong>La vôtre</strong>}
            <span>{texte}</span>
          </button>
        ))}
      </div>
      <Erreur texte={error} />
    </section>
  );
}
