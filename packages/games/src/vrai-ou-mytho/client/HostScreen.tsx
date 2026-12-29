import { useEffect } from 'react';
import { play } from '../../client/audio.js';
import { useRemaining } from '../../client/hooks.js';
import { EnCours } from '../../client/soiree.js';
import { Personnage } from '../../client/Objet.js';
import type { HostViewProps } from '../../client/types.js';
import { Avatar, FinalHost, WaitingScreen } from '../../client/ui.js';
import type { MythoPublic } from '../module.js';

export function MythoHost({ publicState, now }: HostViewProps) {
  const pub = publicState as MythoPublic | undefined;
  const remaining = useRemaining(pub?.endsAt, now);
  const verdict = pub?.verdict;
  const son = verdict ? (verdict.vraie ? 'tada' : 'trombone') : null;
  useEffect(() => {
    if (son) play(son);
  }, [son]);
  if (!pub) return null;
  if (pub.phase === 'final') return <FinalHost ranking={pub.ranking} />;
  if (pub.phase === 'ready') return <WaitingScreen title="On prépare ses mensonges…" />;
  const a = pub.anecdote;
  if (!a) {
    return (
      <section className="game-host tl db mj a-animateur is-annonce a-perso">
        <Personnage nom="mytho" />
        <p className="tl-etape">
          🤥 Manche {pub.manche} / {pub.manches}
        </p>
        <div className="fst-panneau">
          <h2 className="tl-titre">Racontez-nous tout</h2>
          <p className="tl-grand">Une anecdote sur vous, vraie ou inventée. Vous seul savez.</p>
        </div>
        <EnCours remaining={remaining} total={pub.durationMs} attente={pub.attente} />
      </section>
    );
  }
  return (
    <section className={`game-host tl db mj is-${pub.phase}`}>
      <p className="tl-etape">
        🤥 Anecdote {a.numero} / {a.total}
      </p>
      <div key={a.numero} className="mj-page">
        <p className="mj-auteur">
          <Avatar name={a.name} size="lg" /> <span>{a.name} raconte</span>
        </p>
        <p className="mj-anecdote">« {a.texte} »</p>
        {verdict && (
          <h2 className={`mj-tampon ${verdict.vraie ? 'is-vrai' : 'is-faux'}`}>
            {verdict.vraie ? 'Vrai !' : 'Mytho !'}
          </h2>
        )}
      </div>
      {verdict ? (
        <div className="mj-camps">
          <p>
            <strong>Vrai</strong> {verdict.vrai.join(', ') || 'personne'}
          </p>
          <p>
            <strong>Mytho</strong> {verdict.faux.join(', ') || 'personne'}
          </p>
        </div>
      ) : (
        <EnCours
          remaining={remaining}
          total={pub.durationMs}
          texte={`Vrai ou mytho ? ${pub.votants} / ${pub.electeurs} votes`}
        />
      )}
    </section>
  );
}
