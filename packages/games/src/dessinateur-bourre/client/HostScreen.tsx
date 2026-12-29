import { useEffect } from 'react';
import { play } from '../../client/audio.js';
import { CroquisVue } from '../../client/croquis.js';
import { Cadran } from '../../client/Cadran.js';
import { useRemaining } from '../../client/hooks.js';
import { EnCours, Equipes, EQUIPES } from '../../client/soiree.js';
import { Personnage } from '../../client/Objet.js';
import type { HostViewProps } from '../../client/types.js';
import { Avatar, FinalHost, WaitingScreen } from '../../client/ui.js';
import type { BourrePublic } from '../module.js';

export function BourreHost({ publicState, now }: HostViewProps) {
  const pub = publicState as BourrePublic | undefined;
  const remaining = useRemaining(pub?.endsAt, now);
  const bilan = pub?.bilan;
  const son = bilan ? (bilan.trouve ? 'tada' : 'trombone') : null;
  useEffect(() => {
    if (son) play(son);
  }, [son]);
  if (!pub) return null;
  if (pub.phase === 'final') return <FinalHost ranking={pub.ranking} />;
  if (pub.phase === 'ready') return <WaitingScreen title="On sert un dernier verre…" />;
  if (pub.phase === 'objets') {
    return (
      <section className="game-host tl db mj a-animateur is-annonce a-perso">
        <Personnage nom="artiste" />
        <p className="tl-etape">🖍️ Les objets</p>
        <div className="fst-panneau">
          <h2 className="tl-titre">Proposez des objets</h2>
          <p className="tl-grand">
            {pub.equipes ? 'Vos adversaires' : 'Les autres'} les dessineront les yeux fermés. Soyez absurdes.
          </p>
        </div>
        <EnCours remaining={remaining} total={pub.durationMs} attente={pub.attente} />
        <Equipes equipes={pub.equipes} active={null} />
      </section>
    );
  }
  return (
    <section className={`game-host tl db mj is-${pub.phase} ${pub.phase === 'annonce' ? 'a-animateur a-perso' : ''}`}>
      {pub.phase === 'annonce' && <Personnage nom="artiste" />}
      <p className="tl-etape">
        🖍️ Dessin {pub.tour} / {pub.tours} · {pub.artiste}
      </p>
      {pub.phase === 'annonce' ? (
        <div className="fst-panneau">
          <Avatar name={pub.artiste!} size="lg" />
          <h2 className="tl-titre">{pub.artiste} ferme les yeux</h2>
          <p className="tl-grand">
            {pub.equipe !== null
              ? `${EQUIPES[pub.equipe]}, préparez-vous à deviner.`
              : 'Les autres, préparez-vous à deviner.'}
          </p>
        </div>
      ) : (
        <div className="mj-tableau">
          <CroquisVue traits={pub.traits} label={`Le dessin de ${pub.artiste}`} />
          <div>
            {bilan ? (
              <>
                <h2 className="tl-titre">{bilan.trouve ? 'Reconnu !' : 'Perdu'}</h2>
                <p className="tl-grand">
                  C’était <strong>{bilan.objet}</strong>
                  {bilan.source ? `, une idée de ${bilan.source}` : ''}.
                </p>
                {bilan.par && <p className="tl-grand">Trouvé par {bilan.par}.</p>}
              </>
            ) : (
              <>
                <Cadran remaining={remaining} total={pub.durationMs} />
                <ul className="mj-essais" aria-label="Réponses">
                  {pub.essais.map((e, i) => (
                    <li key={`${i}-${e.texte}`}>
                      {e.par} : {e.texte}
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
        </div>
      )}
      <Equipes equipes={pub.equipes} active={pub.equipe} />
    </section>
  );
}
