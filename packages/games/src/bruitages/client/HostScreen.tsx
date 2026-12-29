import { useEffect } from 'react';
import { play } from '../../client/audio.js';
import { useRemaining } from '../../client/hooks.js';
import { EnCours } from '../../client/soiree.js';
import { Personnage } from '../../client/Objet.js';
import type { HostViewProps } from '../../client/types.js';
import { SonDuWeb } from '../../client/media-web.js';
import { Avatar, FinalHost, WaitingScreen } from '../../client/ui.js';
import type { BruitagesPublic } from '../module.js';

export function BruitagesHost({ publicState, hostState, now }: HostViewProps) {
  const pub = publicState as BruitagesPublic | undefined;
  const son = hostState as { cle: string; son: string | null } | undefined;
  const remaining = useRemaining(pub?.endsAt, now);
  const phase = pub?.phase;
  useEffect(() => {
    if (phase === 'bilan') play('applaudir');
    if (phase === 'solution') play('win');
  }, [phase]);
  if (!pub) return null;
  if (pub.phase === 'final') return <FinalHost ranking={pub.ranking} />;
  if (pub.phase === 'ready') return <WaitingScreen title="On s’éclaircit la gorge…" />;
  const m = pub.mystere;
  const seul = phase === 'studio' || phase === 'entracte';
  return (
    <section className={`game-host tl db mj is-${pub.phase} ${seul ? 'a-animateur is-annonce a-perso' : ''}`}>
      {seul && <Personnage nom="bruiteur" />}
      {son?.son && phase !== 'solution' && <audio key={son.cle} autoPlay loop={phase === 'devine'} src={son.son} />}
      {/* La solution, avec le vrai bruit quand le serveur sait le trouver. Sinon, rien ne change. */}
      {phase === 'solution' && m && m.bon !== null && (
        <SonDuWeb src={`/api/vrais-bruits/${encodeURIComponent(m.choix[m.bon]!.nom)}`} />
      )}
      <p className="tl-etape">
        📢{' '}
        {phase === 'studio'
          ? 'Le studio'
          : m
            ? `Manche 2 · Bruit ${m.numero} / ${m.total}`
            : `Manche 1 · Image ${Math.min(pub.tour, pub.tours)} / ${pub.tours}`}
      </p>
      {phase === 'studio' && (
        <>
          <div className="fst-panneau">
            <h2 className="tl-titre">Enregistrez vos bruits</h2>
            <p className="tl-grand">
              Téléphone près de la bouche. Dispersez-vous : aux toilettes, l’acoustique est bonne.
            </p>
          </div>
          <EnCours remaining={remaining} total={pub.durationMs} attente={pub.attente} />
        </>
      )}
      {phase === 'ecoute' && pub.actuel && (
        <div key={pub.actuel.name} className="mj-page">
          <p className="mj-emoji" aria-hidden="true">
            {pub.actuel.image.e}
          </p>
          <h2 className="tl-titre">{pub.actuel.image.nom}</h2>
          <p className="mj-auteur">
            <Avatar name={pub.actuel.name} size="lg" /> <span>par {pub.actuel.name}</span>
          </p>
        </div>
      )}
      {(phase === 'vote' || phase === 'bilan') && (
        <>
          <ol className="mj-carnet">
            {pub.candidats.map((c) => (
              <li key={c.name} className={c.gagnant ? 'is-gagnante' : undefined}>
                <p className="mj-emoji" aria-hidden="true">
                  {c.image.e}
                </p>
                <strong>{c.name}</strong>
                <span>{phase === 'bilan' ? `${c.voix} voix` : c.image.nom}</span>
              </li>
            ))}
          </ol>
          {phase === 'vote' ? (
            <EnCours
              remaining={remaining}
              total={pub.durationMs}
              texte={`Le meilleur bruit ? ${pub.votants} / ${pub.electeurs} votes`}
            />
          ) : (
            <p className="db-pied tl-grand">Quel organe.</p>
          )}
        </>
      )}
      {phase === 'entracte' && (
        <div className="fst-panneau">
          <h2 className="tl-titre">On inverse !</h2>
          <p className="tl-grand">Vous n’aurez que le bruit. Retrouvez l’image sur votre téléphone.</p>
        </div>
      )}
      {m && (
        <>
          <p className="mj-auteur">
            <Avatar name={m.name} size="lg" /> <span>Un bruit de {m.name}</span>
          </p>
          <ul className="mj-images">
            {m.choix.map((c, i) => (
              <li key={c.id} className={m.bon === i ? 'is-bon' : m.bon !== null ? 'is-non' : undefined}>
                <span aria-hidden="true">{c.e}</span> {c.nom}
              </li>
            ))}
          </ul>
          {phase === 'devine' ? (
            <EnCours
              remaining={remaining}
              total={pub.durationMs}
              texte={`C’est quoi ? ${pub.votants} / ${pub.electeurs} réponses`}
            />
          ) : (
            <p className="db-pied tl-grand">
              {m.trouveurs.length > 0 ? `Trouvé par ${m.trouveurs.join(', ')}` : 'Personne. Même pas de loin.'}
            </p>
          )}
        </>
      )}
    </section>
  );
}
