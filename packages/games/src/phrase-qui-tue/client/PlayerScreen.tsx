import { useState } from 'react';
import { useWakeLock } from '../../client/device.js';
import { Erreur, Patience, useEnvoi, type Send } from '../../client/soiree.js';
import type { PlayerViewProps } from '../../client/types.js';
import { FinalScreen } from '../../client/ui.js';
import { REPONSE_MAX, type PhrasePublic } from '../module.js';

interface Prive {
  points: number;
  rank: number | null;
  idees: string[];
  rendu: boolean;
  mien: number;
  vote: boolean;
}

export function PhrasePlayer({ publicState, playerState, send }: PlayerViewProps) {
  const pub = publicState as PhrasePublic | undefined;
  const me = playerState as Prive | undefined;
  useWakeLock(Boolean(pub) && pub?.phase !== 'final');
  if (!pub || !me) return null;
  if (pub.phase === 'final') return <FinalScreen points={me.points} rank={me.rank} />;
  if (pub.phase === 'ecriture' && !me.rendu)
    return <Pupitre key={pub.manche} phrase={pub.phrase} idees={me.idees} send={send} />;
  if (pub.phase === 'vote' && !me.vote && pub.reponses.some((_, i) => i !== me.mien))
    return <Vote pub={pub} mien={me.mien} send={send} />;
  const mots: Partial<Record<PhrasePublic['phase'], [string, string]>> = {
    ready: ['Bientôt la première phrase', 'Aiguisez votre langue.'],
    ecriture: ['C’est envoyé', 'On attend les plus lents.'],
    lecture: ['Regardez la TV', 'Gardez un air innocent quand la vôtre passe.'],
    vote: ['Vote enregistré', 'Le verdict arrive.'],
    bilan: ['Le verdict', `${me.points} points pour vous.`],
  };
  const [titre, texte] = mots[pub.phase]!;
  return <Patience icone="🗡️" titre={titre} texte={texte} />;
}

function Pupitre({ phrase, idees, send }: { phrase: string; idees: string[]; send: Send }) {
  const [texte, setTexte] = useState('');
  const [appuis, setAppuis] = useState(0);
  const { busy, error, envoyer } = useEnvoi(send);
  return (
    <section className="player-game fade-in tl-phone pqt-tel">
      <h2>{phrase}</h2>
      <textarea
        rows={3}
        maxLength={REPONSE_MAX}
        value={texte}
        placeholder="La fin de la phrase…"
        aria-label="La fin de la phrase"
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

function Vote({ pub, mien, send }: { pub: PhrasePublic; mien: number; send: Send }) {
  const { busy, error, envoyer } = useEnvoi(send);
  return (
    <section className="player-game fade-in tl-phone">
      <h2>{pub.phrase}</h2>
      <div className="db-votes fst-votes">
        {pub.reponses.map((texte, i) => (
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
