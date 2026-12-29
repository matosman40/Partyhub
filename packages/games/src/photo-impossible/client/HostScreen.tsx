import { useEffect } from 'react';
import { play } from '../../client/audio.js';
import { Cadran } from '../../client/Cadran.js';
import { useRemaining } from '../../client/hooks.js';
import { EnCours } from '../../client/soiree.js';
import { Personnage } from '../../client/Objet.js';
import type { HostViewProps } from '../../client/types.js';
import { Avatar, FinalHost, WaitingScreen } from '../../client/ui.js';
import type { PhotoPublic } from '../module.js';

export function PhotoHost({ publicState, hostState, now }: HostViewProps) {
  const pub = publicState as PhotoPublic | undefined;
  const photos = ((hostState as { photos?: string[] } | undefined)?.photos ?? []) as string[];
  const remaining = useRemaining(pub?.endsAt, now);
  const phase = pub?.phase;
  const index = pub?.index;
  useEffect(() => {
    if (phase === 'photo') play('start');
    if (phase === 'expo') play('card');
    if (phase === 'bilan') play('applaudir');
  }, [phase, index]);
  if (!pub) return null;
  if (pub.phase === 'final') return <FinalHost ranking={pub.ranking} />;
  if (pub.phase === 'ready') return <WaitingScreen title="On nettoie les objectifs…" />;
  const seul = phase === 'choix' || phase === 'photo';
  return (
    <section className={`game-host tl db mj is-${pub.phase} ${seul ? 'a-animateur is-annonce a-perso' : ''}`}>
      {seul && <Personnage nom="photographe" />}
      <p className="tl-etape">
        📸 Scène {pub.tour} / {pub.tours} · Maître du jeu : {pub.maitre}
      </p>
      {phase === 'choix' && (
        <div className="fst-panneau">
          <Avatar name={pub.maitre!} size="lg" />
          <h2 className="tl-titre">{pub.maitre} prépare un sale coup</h2>
          <p className="tl-grand">Les autres, gardez votre téléphone à la main.</p>
        </div>
      )}
      {phase === 'photo' && (
        <>
          <div className="fst-panneau">
            <h2 className="tl-titre">{pub.scene}</h2>
            <Cadran remaining={Math.max(0, remaining - pub.graceMs)} total={pub.secondes * 1000} />
          </div>
          <p className="db-pied tl-grand">
            {pub.attente.length > 0 ? `Encore en vadrouille : ${pub.attente.join(', ')}` : 'Toutes les photos sont là.'}
          </p>
        </>
      )}
      {phase === 'expo' && photos[0] && (
        <div key={pub.index} className="mj-page">
          <p className="tl-grand">{pub.scene}</p>
          <img className="mj-photo" src={photos[0]} alt={`Photo ${pub.index + 1}`} />
          <p className="tl-grand">
            Photo {pub.index + 1} / {pub.nombre}
          </p>
        </div>
      )}
      {(phase === 'vote' || phase === 'bilan') && (
        <>
          <p className="tl-grand">{pub.scene}</p>
          {pub.nombre === 0 ? (
            <h2 className="tl-titre">Aucune photo. Bande de lâches.</h2>
          ) : (
            <ol className="mj-carnet mj-galerie">
              {photos.map((src, i) => (
                <li key={i} className={pub.bilan[i]?.gagnant ? 'is-gagnante' : undefined}>
                  <img src={src} alt={`Photo ${i + 1}`} />
                  <strong>
                    {pub.bilan[i] ? `${pub.bilan[i]!.name} · ${pub.bilan[i]!.voix} voix` : `Photo ${i + 1}`}
                  </strong>
                </li>
              ))}
            </ol>
          )}
          {phase === 'vote' && (
            <EnCours
              remaining={remaining}
              total={pub.durationMs}
              texte={`La meilleure ? ${pub.votants} / ${pub.electeurs} votes. Le maître compte double.`}
            />
          )}
        </>
      )}
    </section>
  );
}
