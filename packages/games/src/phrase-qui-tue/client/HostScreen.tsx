import { useEffect } from 'react';
import { play } from '../../client/audio.js';
import { useRemaining } from '../../client/hooks.js';
import { EnCours } from '../../client/soiree.js';
import type { HostViewProps } from '../../client/types.js';
import { Avatar, FinalHost, WaitingScreen } from '../../client/ui.js';
import type { PhrasePublic } from '../module.js';

export function PhraseHost({ publicState, now }: HostViewProps) {
  const pub = publicState as PhrasePublic | undefined;
  const remaining = useRemaining(pub?.endsAt, now);
  const phase = pub?.phase;
  const numero = pub?.lecture?.numero;
  const fatal = pub?.bilan.some((b) => b.fatal) ?? false;
  useEffect(() => {
    if (phase === 'bilan') play(fatal ? 'explode' : 'applaudir');
  }, [phase, fatal]);
  useEffect(() => {
    if (numero) play('tic');
  }, [numero]);

  if (!pub) return null;
  if (pub.phase === 'final') return <FinalHost ranking={pub.ranking} />;
  if (pub.phase === 'ready') return <WaitingScreen title="On aiguise les phrases…" />;

  return (
    <section className={`game-host tl db nq pqt is-${pub.phase}`}>
      <p className="tl-etape">
        🗡️ Phrase {pub.manche} / {pub.total}
      </p>
      <h2 className="pqt-phrase">{pub.phrase}</h2>
      {phase === 'ecriture' && <EnCours remaining={remaining} total={pub.durationMs} attente={pub.attente} />}
      {phase === 'lecture' && pub.lecture && (
        <>
          <p key={pub.lecture.numero} className="nq-bulle" role="status">
            {pub.lecture.texte}
          </p>
          <p className="muted">
            Réponse {pub.lecture.numero} / {pub.lecture.total}
          </p>
        </>
      )}
      {phase === 'vote' && (
        <>
          <ol className="nq-liste">
            {pub.reponses.map((texte, i) => (
              <li key={i}>
                <strong>{i + 1}</strong> <span>{texte}</span>
              </li>
            ))}
          </ol>
          <EnCours remaining={remaining} total={pub.durationMs} texte="Laquelle vous a tué ? Pas la vôtre." />
        </>
      )}
      {phase === 'bilan' && (
        <ol className="nq-liste is-bilan">
          {pub.bilan.map((b, i) => (
            <li key={i} className={b.gagnant ? 'is-gagnant' : undefined}>
              <Avatar name={b.name} />
              <span>
                <strong>{b.name}</strong> {b.texte}
              </span>
              <em>{b.fatal ? '💀 Coup fatal !' : `${b.votes} vote${b.votes > 1 ? 's' : ''}`}</em>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
