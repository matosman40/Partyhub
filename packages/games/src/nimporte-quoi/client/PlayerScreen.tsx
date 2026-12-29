import { useState } from 'react';
import { useWakeLock } from '../../client/device.js';
import type { PlayerViewProps } from '../../client/types.js';
import { FinalScreen, WaitingScreen } from '../../client/ui.js';
import { TEXTE_MAX, type NimporteQuoiPublic } from '../module.js';

type Send = PlayerViewProps['send'];
interface Prive {
  points: number;
  rank: number | null;
  idees: string[];
  rendu: boolean;
  mien: number;
  vote: boolean;
}

const QUESTIONS = {
  image: ['Votre légende', 'Cette image, c’est…'],
  son: ['C’est quoi, ce bruit ?', 'C’est le bruit de…'],
  film: ['Le résumé du film', 'C’est l’histoire de…'],
} as const;

export function NimporteQuoiPlayer({ publicState, playerState, send }: PlayerViewProps) {
  const pub = publicState as NimporteQuoiPublic | undefined;
  const me = playerState as Prive | undefined;
  useWakeLock(Boolean(pub) && pub?.phase !== 'final');
  if (!pub || !me) return null;
  if (pub.phase === 'final') return <FinalScreen points={me.points} rank={me.rank} />;
  if (pub.phase === 'ecriture' && pub.epreuve && !me.rendu)
    return <Pupitre key={pub.manche} pub={pub} epreuve={pub.epreuve} idees={me.idees} send={send} />;
  if (pub.phase === 'vote' && !me.vote && pub.propositions.some((_, i) => i !== me.mien))
    return <Vote pub={pub} mien={me.mien} send={send} />;
  const mots: Partial<Record<NimporteQuoiPublic['phase'], [string, string]>> = {
    ecriture: ['C’est envoyé', 'On attend les autres génies.'],
    lecture: ['Regardez la TV', 'Gardez un air innocent quand la vôtre passe.'],
    vote: ['Vote enregistré', 'Le verdict arrive.'],
    bilan: ['Le verdict', `${me.points} points pour vous.`],
  };
  const [title, text] = mots[pub.phase] ?? ['Regardez la TV', 'Internet a encore trouvé quelque chose.'];
  return <WaitingScreen title={title} text={text} />;
}

function Pupitre({
  pub,
  epreuve,
  idees,
  send,
}: {
  pub: NimporteQuoiPublic;
  epreuve: NonNullable<NimporteQuoiPublic['epreuve']>;
  idees: string[];
  send: Send;
}) {
  const [texte, setTexte] = useState('');
  const [appuis, setAppuis] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [question, debut] = QUESTIONS[epreuve];
  return (
    <section className="player-game fade-in tl-phone">
      <h2>{question}</h2>
      {pub.film && <p className="tl-secret">{pub.film.titre}</p>}
      <textarea
        rows={epreuve === 'film' ? 6 : 4}
        maxLength={TEXTE_MAX[epreuve]}
        value={texte}
        placeholder={debut}
        aria-label={question}
        onChange={(e) => setTexte(e.target.value)}
      />
      <button
        type="button"
        className="btn small"
        onClick={() => {
          setTexte(idees[appuis % Math.max(1, idees.length)] ?? '');
          setAppuis((n) => n + 1);
        }}
      >
        Souffler
      </button>
      <button
        type="button"
        className="tl-gros db-pret"
        disabled={busy || texte.trim().length < 2}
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

function Vote({ pub, mien, send }: { pub: NimporteQuoiPublic; mien: number; send: Send }) {
  const [error, setError] = useState<string | null>(null);
  return (
    <section className="player-game fade-in tl-phone">
      <h2>{pub.epreuve === 'film' ? 'Le vrai résumé ?' : 'La meilleure ?'}</h2>
      <div className="db-votes fst-votes">
        {pub.propositions.map((texte, i) => (
          <button
            key={i}
            type="button"
            className="btn"
            disabled={i === mien}
            onClick={() => {
              setError(null);
              void send('vote', { choix: i }).then((r) => {
                if (!r.ok) setError(r.error ?? 'Refusé');
              });
            }}
          >
            {i === mien && <strong>La vôtre</strong>}
            <span>{texte}</span>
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
