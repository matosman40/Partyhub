import { useState } from 'react';
import { useWakeLock } from '../../client/device.js';
import { Erreur, Patience, useEnvoi, type Send } from '../../client/soiree.js';
import type { PlayerViewProps } from '../../client/types.js';
import { FinalScreen } from '../../client/ui.js';
import { REPONSE_MAX, type BluffPublic } from '../module.js';

interface Prive {
  points: number;
  rank: number | null;
  idees: string[];
  rendu: boolean;
  mien: number;
  vote: boolean;
}

export function BluffPlayer({ publicState, playerState, send }: PlayerViewProps) {
  const pub = publicState as BluffPublic | undefined;
  const me = playerState as Prive | undefined;
  useWakeLock(Boolean(pub) && pub?.phase !== 'final');
  if (!pub || !me) return null;
  if (pub.phase === 'final') return <FinalScreen points={me.points} rank={me.rank} />;
  if (pub.phase === 'ecriture' && !me.rendu)
    return <Pupitre key={pub.manche} question={pub.question} idees={me.idees} send={send} />;
  if (pub.phase === 'vote' && !me.vote && pub.propositions.some((_, i) => i !== me.mien))
    return <Vote pub={pub} mien={me.mien} send={send} />;
  const mots: Partial<Record<BluffPublic['phase'], [string, string]>> = {
    ready: ['Bientôt la première question', 'Préparez votre plus beau mensonge.'],
    ecriture: ['Mensonge envoyé', 'On attend les autres menteurs.'],
    vote: ['Vote enregistré', 'La vérité arrive.'],
    bilan: ['La vérité', `${me.points} points pour vous.`],
  };
  const [titre, texte] = mots[pub.phase]!;
  return <Patience icone="😇" titre={titre} texte={texte} />;
}

function Pupitre({ question, idees, send }: { question: string; idees: string[]; send: Send }) {
  const [texte, setTexte] = useState('');
  const [appuis, setAppuis] = useState(0);
  const { busy, error, envoyer } = useEnvoi(send);
  return (
    <section className="player-game fade-in tl-phone pqt-tel">
      <h2>{question}</h2>
      <textarea
        rows={3}
        maxLength={REPONSE_MAX}
        value={texte}
        placeholder="Un mensonge crédible…"
        aria-label="Votre fausse réponse"
        onChange={(e) => setTexte(e.target.value.replace(/\n/g, ' '))}
      />
      <button
        type="button"
        className="btn small"
        onClick={() => {
          setTexte(idees[appuis % Math.max(1, idees.length)] ?? '');
          setAppuis(appuis + 1);
        }}
      >
        Souffler
      </button>
      <button
        type="button"
        className="tl-gros"
        disabled={busy || texte.trim() === ''}
        onClick={() => void envoyer('reponse', { texte })}
      >
        Envoyer
      </button>
      <Erreur texte={error} />
    </section>
  );
}

function Vote({ pub, mien, send }: { pub: BluffPublic; mien: number; send: Send }) {
  const { busy, error, envoyer } = useEnvoi(send);
  return (
    <section className="player-game fade-in tl-phone">
      <h2>{pub.question}</h2>
      <div className="db-votes fst-votes">
        {pub.propositions.map((texte, i) => (
          <button
            key={i}
            type="button"
            className="btn"
            disabled={busy || i === mien}
            onClick={() => void envoyer('vote', { choix: i })}
          >
            {i === mien && <strong>La vôtre</strong>}
            <span>{texte}</span>
          </button>
        ))}
      </div>
      <Erreur texte={error} />
    </section>
  );
}
