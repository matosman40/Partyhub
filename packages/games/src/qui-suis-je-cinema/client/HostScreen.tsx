import { useEffect } from 'react';
import { play } from '../../client/audio.js';
import { useRemaining } from '../../client/hooks.js';
import { Objet } from '../../client/Objet.js';
import { EnCours } from '../../client/soiree.js';
import type { HostViewProps } from '../../client/types.js';
import { Avatar, FinalHost, WaitingScreen } from '../../client/ui.js';
import type { QuiSuisJePublic } from '../module.js';

export function QuiSuisJeHost({ publicState, now }: HostViewProps) {
  const pub = publicState as QuiSuisJePublic | undefined;
  const remaining = useRemaining(pub?.endsAt, now);
  const phase = pub?.phase;
  const [question, rates] = [pub?.question ?? 0, pub?.rates.length ?? 0];
  useEffect(() => {
    if (phase === 'annonce') play('turn');
    if (phase === 'trouve') play('win');
    if (phase === 'revelation') play('tada');
  }, [phase]);
  useEffect(() => {
    if (question) play('boing');
  }, [question]);
  useEffect(() => {
    if (rates) play('trombone');
  }, [rates]);
  if (!pub) return null;
  if (phase === 'final') return <FinalHost ranking={pub.ranking} />;
  if (phase === 'ready' || phase === 'casting')
    return <WaitingScreen title="Le casting est en cours" text="On vous cherche une nouvelle identité." />;

  return (
    <section className={`game-host tl db mj qs is-${phase}`}>
      <p className="tl-etape">{phase === 'revelation' ? 'Les identités' : `Tour ${pub.tour} / ${pub.tours}`}</p>
      {phase === 'annonce' && (
        <>
          <h2 className="tl-titre qs-actif">
            <Avatar name={pub.actif!} /> {pub.actif}
          </h2>
          <p className="tl-grand">
            Posez vos questions à voix haute.{pub.avecMenteur && ' Attention : quelqu’un va mentir.'}
          </p>
        </>
      )}
      {phase === 'questions' && (
        <>
          <h2 className="tl-titre is-petit">{pub.actif}, qui êtes-vous ?</h2>
          <div className="qs-jauges" role="status">
            {(
              [
                ['Oui', pub.dernier?.oui ?? 0, 'oui'],
                ['Ça dépend', pub.dernier?.bof ?? 0, 'bof'],
                ['Non', pub.dernier?.non ?? 0, 'non'],
              ] as const
            ).map(([titre, n, cle]) => (
              <p key={cle} className={`is-${cle}`}>
                <strong key={`${pub.question}`}>{pub.dernier ? n : '–'}</strong>
                {titre}
              </p>
            ))}
          </div>
          {pub.rates.length > 0 && <p className="tl-grand qs-rates">Non, pas {pub.rates.at(-1)}.</p>}
          <EnCours
            remaining={remaining}
            total={pub.durationMs}
            texte={`Question ${pub.question + 1} · ${pub.ontRepondu} / ${pub.repondants} réponses`}
          />
        </>
      )}
      {phase === 'trouve' && pub.trouve && (
        <>
          <p className="si-grand" aria-hidden="true">
            <Objet e="🕶️" />
          </p>
          <h2 className="tl-titre">{pub.trouve.identite}</h2>
          <p className="tl-grand">{pub.trouve.name} sait enfin qui c’est.</p>
        </>
      )}
      <ul className={`ci-equipage ${phase === 'revelation' ? 'qs-revele' : ''}`}>
        {pub.joueurs.map((j) => (
          <li key={j.name} className={j.trouve ? 'is-trouve' : undefined}>
            <Avatar name={j.name} />
            <span>{j.name}</span>
            {j.identite && <em>{j.identite}</em>}
          </li>
        ))}
      </ul>
    </section>
  );
}
