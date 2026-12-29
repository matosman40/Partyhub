import { useEffect } from 'react';
import { play } from '../../client/audio.js';
import { useRemaining } from '../../client/hooks.js';
import { ImageDuWeb, SonDuWeb } from '../../client/media-web.js';
import { EnCours } from '../../client/soiree.js';
import type { HostViewProps } from '../../client/types.js';
import { Avatar, FinalHost, WaitingScreen } from '../../client/ui.js';
import { adresseMedia } from '../../web/medias.js';
import type { NimporteQuoiPublic } from '../module.js';

const TITRES = {
  image: ['🖼️ Légende-moi ça', 'Écrivez la légende sur votre téléphone.'],
  son: ['🔊 C’est quoi, ce bruit ?', 'Qu’est-ce qui est en train d’arriver ? Écrivez-le.'],
  film: ['🍿 Le film que personne n’a vu', 'Inventez le résumé. Le vrai se cachera parmi les vôtres.'],
} as const;

export function NimporteQuoiHost({ publicState, now }: HostViewProps) {
  const pub = publicState as NimporteQuoiPublic | undefined;
  const remaining = useRemaining(pub?.endsAt, now);
  const phase = pub?.phase;
  const rang = pub?.lecture?.numero;
  useEffect(() => {
    if (phase === 'bilan') play('applaudir');
  }, [phase]);
  useEffect(() => {
    if (rang) play('tic');
  }, [rang]);

  if (!pub) return null;
  if (pub.phase === 'final') {
    if (!pub.panne) return <FinalHost ranking={pub.ranking} />;
    return (
      <WaitingScreen
        title="Internet boude"
        text="Impossible de trouver une image, un son ou un film. Vérifiez la connexion du serveur, puis relancez."
      />
    );
  }
  if (pub.phase === 'ready' || pub.phase === 'recherche' || !pub.epreuve)
    return <WaitingScreen title="On fouille internet…" text="Il y a de tout. Surtout du n’importe quoi." />;
  const [titre, consigne] = TITRES[pub.epreuve];
  const enGrand = phase === 'montre' || phase === 'ecriture' || phase === 'lecture';

  return (
    <section className={`game-host tl db mj nq is-${pub.phase} is-${pub.epreuve}`}>
      <p className="tl-etape">
        {titre} · {pub.manche} / {pub.total}
      </p>
      {pub.son && (phase === 'montre' || phase === 'ecriture' || phase === 'bilan') && (
        <SonDuWeb key={`${pub.son.id}-${phase}`} src={adresseMedia(pub.son.id)} fois={phase === 'ecriture' ? 6 : 2} />
      )}
      {enGrand && (
        <div className="nq-scene">
          {pub.image && <ImageDuWeb image={pub.image} alt="Image à légender" />}
          {pub.son && (
            <div className="nq-onde" aria-hidden="true">
              {Array.from({ length: 11 }, (_, i) => (
                <span key={i} style={{ animationDelay: `${(i * 137) % 700}ms` }} />
              ))}
            </div>
          )}
          {pub.film && (
            <div className="nq-film">
              {pub.film.image && (
                <ImageDuWeb image={{ id: pub.film.image, video: false, source: 'TMDB' }} alt="Image du film" />
              )}
              <h2 className="tl-titre">
                {pub.film.titre} {pub.film.annee && <small>({pub.film.annee})</small>}
              </h2>
            </div>
          )}
        </div>
      )}
      {phase === 'montre' && <p className="db-pied tl-grand">{consigne}</p>}
      {phase === 'ecriture' && <EnCours remaining={remaining} total={pub.durationMs} attente={pub.attente} />}
      {phase === 'lecture' && pub.lecture && (
        <p key={pub.lecture.numero} className="nq-bulle" role="status">
          « {pub.lecture.texte} »
        </p>
      )}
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
            texte={
              pub.epreuve === 'film' ? 'Lequel est le vrai résumé ?' : 'Votez pour la meilleure. Pas pour la vôtre.'
            }
          />
        </>
      )}
      {phase === 'bilan' && (
        <>
          <ol className="nq-liste is-bilan">
            {pub.bilan.map((p, i) => (
              <li key={i} className={p.vrai ? 'is-vrai' : p.gagnant ? 'is-gagnant' : undefined}>
                {p.vrai ? <strong>✔</strong> : <Avatar name={p.name} />}
                <span>
                  <strong>{p.name}</strong> {p.texte}
                </span>
                <em>{p.votants.length > 0 ? p.votants.join(', ') : '—'}</em>
              </li>
            ))}
          </ol>
          {pub.solution && (
            <p className="db-pied tl-grand">
              En vrai, c’était {pub.solution}. <small>Son : {pub.son?.source}</small>
            </p>
          )}
        </>
      )}
    </section>
  );
}
