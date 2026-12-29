import { useEffect } from 'react';
import { play } from '../../client/audio.js';
import { useRemaining } from '../../client/hooks.js';
import { EnCours } from '../../client/soiree.js';
import type { HostViewProps } from '../../client/types.js';
import { Avatar, FinalHost, WaitingScreen } from '../../client/ui.js';
import type { BluffPublic } from '../module.js';

export function BluffHost({ publicState, now }: HostViewProps) {
  const pub = publicState as BluffPublic | undefined;
  const remaining = useRemaining(pub?.endsAt, now);
  const phase = pub?.phase;
  useEffect(() => {
    if (phase === 'bilan') play('applaudir');
  }, [phase]);

  if (!pub) return null;
  if (pub.phase === 'final') return <FinalHost ranking={pub.ranking} />;
  if (pub.phase === 'ready') return <WaitingScreen title="On prépare les mensonges…" />;

  return (
    <section className={`game-host tl db nq pqt is-${pub.phase}`}>
      <p className="tl-etape">
        😇 Question {pub.manche} / {pub.total}
      </p>
      <h2 className="pqt-phrase">{pub.question}</h2>
      {phase === 'ecriture' && <EnCours remaining={remaining} total={pub.durationMs} attente={pub.attente} />}
      {phase === 'vote' && (
        <>
          <ol className="nq-liste">
            {pub.propositions.map((texte, i) => (
              <li key={i}>
                <strong>{i + 1}</strong> <span>{texte}</span>
              </li>
            ))}
          </ol>
          <EnCours
            remaining={remaining}
            total={pub.durationMs}
            attente={pub.attente}
            texte="Une seule est vraie. Laquelle ?"
          />
        </>
      )}
      {phase === 'bilan' && (
        <ol className="nq-liste is-bilan">
          {pub.bilan.map((b, i) => (
            <li key={i} className={b.vrai ? 'is-vrai' : undefined}>
              {b.vrai ? <strong>✔</strong> : b.auteur ? <Avatar name={b.auteur} /> : <strong>🎲</strong>}
              <span>
                <strong>{b.vrai ? 'La vérité' : (b.auteur ?? 'Inventé par la TV')}</strong> {b.texte}
              </span>
              <em>
                {b.votants.length === 0
                  ? b.vrai
                    ? 'Personne n’a trouvé'
                    : '—'
                  : `${b.vrai ? 'Trouvé par' : 'A piégé'} ${b.votants.join(', ')}`}
              </em>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
