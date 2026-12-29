import { useEffect } from 'react';
import { play } from '../../client/audio.js';
import { useRemaining } from '../../client/hooks.js';
import { ImageDuWeb, Sons } from '../../client/media-web.js';
import { Ambiance, Narration } from '../../client/narration.js';
import { Objet } from '../../client/Objet.js';
import { EnCours } from '../../client/soiree.js';
import type { HostViewProps } from '../../client/types.js';
import { FinalHost, WaitingScreen } from '../../client/ui.js';
import { adresseMedia } from '../../web/medias.js';
import type { RealisateurFouPublic } from '../module.js';

const ICONES = { genre: '🎬', heros: '🦸', mechant: '😈', fin: '💥', titre: '🍿' } as const;

export function RealisateurFouHost({ publicState, now }: HostViewProps) {
  const pub = publicState as RealisateurFouPublic | undefined;
  const remaining = useRemaining(pub?.endsAt, now);
  const phase = pub?.phase;
  useEffect(() => {
    if (phase === 'film') play('roulement');
    if (phase === 'oscar') play('tada');
    if (phase === 'bilan') play('applaudir');
  }, [phase]);
  if (!pub) return null;
  if (phase === 'final') return <FinalHost ranking={pub.ranking} />;
  if (phase === 'ready' || !pub.film)
    return <WaitingScreen title="Le réalisateur arrive" text="Il a perdu le scénario. Et la raison." />;
  const p = pub.projection;

  if (p)
    return (
      <section className={`game-host tl db mj rf is-projection is-${p.mission}`}>
        <Ambiance key={p.bande} nom={p.ambiance} volume={0.3} />
        {p.bruit && <Sons key={`${p.bande}-${p.plan}`} sources={[adresseMedia(p.bruit)]} />}
        <p className="tl-etape">
          Bande-annonce {p.bande} / {p.bandes}
        </p>
        <div key={`${p.bande}-${p.plan}`} className="rf-plan">
          {pub.film.image && (
            <ImageDuWeb image={{ id: pub.film.image, video: false, source: 'TMDB' }} alt="Image du film d’origine" />
          )}
          <span className="si-grand" aria-hidden="true">
            <Objet e={ICONES[p.mission]} />
          </span>
          <p className={p.mission === 'titre' ? 'tl-titre' : 'rf-carton'}>{p.texte}</p>
        </div>
        <Narration key={`n${p.bande}-${p.plan}`} className="is-sous-titre" texte={p.replique} voix={p.voix} />
      </section>
    );

  return (
    <section className={`game-host tl db mj rf is-${phase}`}>
      <p className="tl-etape">
        Film {pub.numero} / {pub.total}
      </p>
      {(phase === 'film' || phase === 'ecriture') && (
        <div className="nq-film">
          {pub.film.image && (
            <ImageDuWeb image={{ id: pub.film.image, video: false, source: 'TMDB' }} alt="Image du film" />
          )}
          <h2 className="tl-titre">
            {pub.film.titre} {pub.film.annee && <small>({pub.film.annee})</small>}
          </h2>
        </div>
      )}
      {phase === 'film' && <p className="db-pied tl-grand">Un chef-d’œuvre. On va arranger ça.</p>}
      {phase === 'ecriture' && <EnCours remaining={remaining} total={pub.durationMs} attente={pub.attente} />}
      {phase === 'montage' && (
        <>
          <p className="si-grand" aria-hidden="true">
            <Objet e="🎬" />
          </p>
          <h2 className="tl-titre">Montage en cours</h2>
          <p className="tl-grand">Le monteur pleure. C’est bon signe.</p>
        </>
      )}
      {phase === 'vote' && (
        <>
          <h2 className="tl-titre">La meilleure bande-annonce ?</h2>
          <ol className="ci-choix is-affiches">
            {pub.affiches.map((titre, i) => (
              <li key={i}>
                <strong>{i + 1}</strong> {titre}
              </li>
            ))}
          </ol>
          <EnCours remaining={remaining} total={pub.durationMs} texte={`${pub.votants} / ${pub.attendus} votes`} />
        </>
      )}
      {(phase === 'oscar' || phase === 'bilan') && (
        <>
          <h2 className="tl-titre is-petit">« {pub.gagnante} » gagne</h2>
          <ol className="nq-liste">
            {pub.plans.map((x, i) => (
              <li key={i} className={x.gagnant ? 'is-gagnant' : undefined}>
                <strong>{x.mission}</strong>
                <span>{x.texte}</span>
                <em>{x.auteur ? `${x.auteur}${x.voix > 0 ? ` · ${x.voix} 🏆` : ''}` : ''}</em>
              </li>
            ))}
          </ol>
          {phase === 'oscar' && (
            <EnCours remaining={remaining} total={pub.durationMs} texte="Quelle idée mérite l’Oscar ?" />
          )}
        </>
      )}
    </section>
  );
}
