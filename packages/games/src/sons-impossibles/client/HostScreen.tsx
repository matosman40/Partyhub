import { useEffect, useState } from 'react';
import { play } from '../../client/audio.js';
import { useRemaining } from '../../client/hooks.js';
import { Sons } from '../../client/media-web.js';
import { Objet } from '../../client/Objet.js';
import { EnCours } from '../../client/soiree.js';
import type { HostViewProps } from '../../client/types.js';
import { FinalHost, WaitingScreen } from '../../client/ui.js';
import { adresseMedia } from '../../web/medias.js';
import type { SonsImpossiblesPublic, TypeManche } from '../module.js';

const TITRES: Record<TypeManche, [string, string, string]> = {
  quoi: ['🔊', 'C’est quoi, ce son ?', 'Un seul son. Ça devrait aller.'],
  vitesse: ['🐌', 'Mauvaise vitesse', 'Le son passe au ralenti ou en accéléré.'],
  melange: ['🥤', 'Deux sons mixés', 'Il faut reconnaître les deux.'],
  intrus: ['🕵️', 'L’intrus', 'Trois sons à la suite. Lequel n’a rien à faire là ?'],
  joueur: ['🎤', 'Fait maison', 'Quelqu’un dans cette pièce a fait ce bruit.'],
};

export function SonsImpossiblesHost({ publicState, hostState, now }: HostViewProps) {
  const pub = publicState as SonsImpossiblesPublic | undefined;
  const maison = (hostState as { son?: string | null } | undefined)?.son ?? null;
  const remaining = useRemaining(pub?.endsAt, now);
  const [joue, setJoue] = useState(-1);
  const phase = pub?.phase;
  const personne = phase === 'solution' && pub?.trouveurs.length === 0;
  useEffect(() => {
    if (phase === 'annonce') play('roulement');
    if (phase === 'solution') play(personne ? 'trombone' : 'tada');
  }, [phase, personne]);

  if (!pub) return null;
  if (phase === 'final') {
    if (!pub.panne) return <FinalHost ranking={pub.ranking} />;
    return (
      <WaitingScreen
        title="Silence radio"
        text="Aucun son trouvé sur internet, et personne n’en a enregistré. Vérifiez la connexion du serveur."
      />
    );
  }
  if (phase === 'studio')
    return (
      <section className="game-host tl db mj si">
        <p className="tl-etape">Studio d’enregistrement</p>
        <p className="si-grand" aria-hidden="true">
          <Objet e="🎤" />
        </p>
        <h2 className="tl-titre">Chacun fait son bruit en secret</h2>
        <EnCours remaining={remaining} total={pub.durationMs} attente={pub.attente} />
      </section>
    );
  if (!pub.type) return <WaitingScreen title="On accorde les tronçonneuses…" text="Le premier son arrive." />;

  const [icone, titre, consigne] = TITRES[pub.type];
  const sources = maison ? [maison] : pub.sons.map(adresseMedia);
  return (
    <section className={`game-host tl db mj si is-${phase}`}>
      <p className="tl-etape">
        {titre} · {pub.manche} / {pub.total}
      </p>
      {phase === 'annonce' && (
        <>
          <p className="si-grand" aria-hidden="true">
            <Objet e={icone} />
          </p>
          <h2 className="tl-titre">{titre}</h2>
          <p className="db-pied tl-grand">
            {pub.auteur ? `Un bruit signé ${pub.auteur}. Qu’est-ce que c’est censé être ?` : (pub.consigne ?? consigne)}
          </p>
        </>
      )}
      {(phase === 'reponse' || phase === 'solution') && sources.length > 0 && (
        <Sons
          key={`${pub.manche}-${phase}`}
          sources={sources}
          ensemble={pub.type === 'melange' && phase === 'reponse'}
          vitesse={phase === 'reponse' ? pub.vitesse : 1}
          onJoue={setJoue}
        />
      )}
      {phase === 'reponse' && (
        <>
          <div className="nq-onde si-onde" aria-hidden="true">
            {Array.from({ length: 11 }, (_, i) => (
              <span key={i} style={{ animationDelay: `${(i * 137) % 700}ms` }} />
            ))}
          </div>
          <ol className="si-choix">
            {pub.choix.map((c, i) => (
              <li key={c.nom} className={pub.type === 'intrus' && joue === i ? 'is-joue' : undefined}>
                <Objet e={c.e} /> {c.nom}
              </li>
            ))}
          </ol>
          <EnCours
            remaining={remaining}
            total={pub.durationMs}
            texte={pub.consigne ?? `${pub.ontRepondu} / ${pub.attendus} réponses`}
          />
        </>
      )}
      {phase === 'solution' && (
        <>
          <ul className="si-noms">
            {pub.noms.map((n, i) => (
              <li key={n.nom} className={pub.type === 'intrus' && pub.bon === i ? 'is-bon' : undefined}>
                <span className="si-grand" aria-hidden="true">
                  <Objet e={n.e} />
                </span>
                <strong>{n.nom}</strong>
                {pub.type === 'intrus' && pub.bon === i && <em>L’intrus</em>}
              </li>
            ))}
          </ul>
          <p className="db-pied tl-grand">
            {pub.trouveurs.length > 0
              ? `Bien entendu : ${pub.trouveurs.join(', ')}`
              : 'Personne. Pensez à consulter un ORL.'}
          </p>
        </>
      )}
    </section>
  );
}
