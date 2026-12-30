import { useEffect } from 'react';
import { play } from '../../client/audio.js';
import { useRemaining } from '../../client/hooks.js';
import { ImageDuWeb, Sons } from '../../client/media-web.js';
import { Objet } from '../../client/Objet.js';
import { EnCours } from '../../client/soiree.js';
import type { HostViewProps } from '../../client/types.js';
import { Avatar, FinalHost, WaitingScreen } from '../../client/ui.js';
import { DessinScene } from './DessinScene.js';
import { PRISE_MS, type BruitageHumainPublic } from '../module.js';

export function BruitageHumainHost({ publicState, hostState, now }: HostViewProps) {
  const pub = publicState as BruitageHumainPublic | undefined;
  const son = (hostState as { son?: string | null } | undefined)?.son ?? null;
  const remaining = useRemaining(pub?.endsAt, now);
  const phase = pub?.phase;
  const personne = phase === 'solution' && pub?.trouveurs.length === 0;
  useEffect(() => {
    if (phase === 'solution') play(personne ? 'trombone' : 'tada');
  }, [phase, personne]);

  if (!pub) return null;
  if (phase === 'final') {
    if (!pub.silence) return <FinalHost ranking={pub.ranking} />;
    return <WaitingScreen title="Silence total" text="Personne n’a rien enregistré. Vérifiez les micros." />;
  }
  if (phase === 'ready') return <WaitingScreen title="On chauffe les cordes vocales…" />;
  if (phase === 'studio')
    return (
      <section className="game-host tl db mj si bh is-studio">
        <p className="tl-etape">👄 Studio d’enregistrement</p>
        <p className="si-grand" aria-hidden="true">
          <Objet e="🎤" />
        </p>
        <h2 className="tl-titre">Regardez votre téléphone, en secret</h2>
        <p className="db-pied tl-grand">Refaites la scène avec votre bouche. Aucun mot, seulement des bruits.</p>
        <EnCours remaining={remaining} total={pub.durationMs} attente={pub.attente} />
      </section>
    );

  return (
    <section className={`game-host tl db mj si bh is-${phase}`}>
      <p className="tl-etape">
        👄 Bruitage {pub.manche} / {pub.total}
      </p>
      {phase === 'devine' && (
        <>
          <div className="bh-artiste">
            {pub.artiste && <Avatar name={pub.artiste} size="lg" />}
            <h2 className="tl-titre">Que nous joue {pub.artiste} ?</h2>
          </div>
          {son && <Sons key={pub.manche} sources={[son, son]} maxMs={PRISE_MS + 1500} />}
          <ol className="si-choix">
            {pub.choix.map((c) => (
              <li key={c.nom}>
                <DessinScene scene={c} /> {c.nom}
              </li>
            ))}
          </ol>
          <EnCours
            remaining={remaining}
            total={pub.durationMs}
            texte={`${pub.ontRepondu} / ${pub.attendus} réponses`}
          />
        </>
      )}
      {phase === 'solution' && pub.solution && (
        <>
          {/* Le bruitage repasse sous la vraie vidéo : c’est là que l’on juge l’artiste. */}
          {son && <Sons key={`solution-${pub.manche}`} sources={[son]} maxMs={PRISE_MS + 1500} />}
          {pub.solution.video ? (
            <ImageDuWeb image={pub.solution.video} alt={pub.solution.nom} />
          ) : (
            <p className="si-grand" aria-hidden="true">
              <DessinScene scene={pub.solution} />
            </p>
          )}
          <h2 className="tl-titre">{pub.solution.nom}</h2>
          <p className="db-pied tl-grand">
            {pub.trouveurs.length > 0
              ? `Reconnu par ${pub.trouveurs.join(', ')}. Bravo ${pub.artiste} !`
              : `Personne n’a reconnu. ${pub.artiste}, on va en rester là.`}
          </p>
        </>
      )}
    </section>
  );
}
