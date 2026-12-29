import { useEffect, type CSSProperties } from 'react';
import { play } from '../../client/audio.js';
import { useRemaining } from '../../client/hooks.js';
import { Sons } from '../../client/media-web.js';
import { Ambiance, Narration } from '../../client/narration.js';
import { Objet } from '../../client/Objet.js';
import { EnCours } from '../../client/soiree.js';
import type { HostViewProps } from '../../client/types.js';
import { Avatar, FinalHost, WaitingScreen } from '../../client/ui.js';
import { dureeNarration } from '../../common/narration.js';
import { adresseMedia } from '../../web/medias.js';
import { LETTRES, type CinemaInteractifPublic } from '../module.js';

export function CinemaInteractifHost({ publicState, now }: HostViewProps) {
  const pub = publicState as CinemaInteractifPublic | undefined;
  const remaining = useRemaining(pub?.endsAt, now);
  const phase = pub?.phase;
  const bien = pub?.issue?.bien;
  useEffect(() => {
    if (phase === 'titre') play('roulement');
    if (phase === 'vote') play('tic');
    if (phase === 'fin') play('applaudir');
  }, [phase]);
  // La chute tombe quand le texte est fini, ni avant ni après.
  const chute = pub?.issue ? dureeNarration(pub.issue.texte) - 1200 : 0;
  useEffect(() => {
    if (phase !== 'issue') return;
    const id = window.setTimeout(() => play(bien ? 'tada' : 'die'), chute);
    return () => window.clearTimeout(id);
  }, [phase, bien, chute]);
  if (!pub) return null;
  if (phase === 'final') return <FinalHost ranking={pub.ranking} />;
  if (phase === 'ready') return <WaitingScreen title="La séance va commencer" text="Éteignez vos scrupules." />;

  return (
    <section
      style={{ '--chute': `${chute}ms` } as CSSProperties}
      className={`game-host tl db mj ci is-${phase} ${pub.issue ? (bien ? 'is-bien' : 'is-mal') : ''}`}
    >
      <Ambiance nom={pub.ambiance} />
      {phase !== 'titre' && phase !== 'fin' && (
        <p className="tl-etape">
          {pub.titre} · scène {pub.scene} / {pub.total}
        </p>
      )}
      {(phase === 'titre' || phase === 'scene' || phase === 'fin') && (
        <img className="ci-affiche" src={`/histoires/${pub.histoire}.webp`} alt="" />
      )}
      {phase === 'titre' && (
        <>
          <h2 className="tl-titre">{pub.titre}</h2>
          <p className="tl-grand">Un film dont vous êtes les victimes</p>
        </>
      )}
      {(phase === 'scene' || phase === 'vote') && (
        <>
          {phase === 'scene' && pub.audio.bruit && <Sons sources={[adresseMedia(pub.audio.bruit)]} />}
          {/* La même narration reste montée pendant le vote : la voix finit sa phrase. */}
          <Narration key={pub.scene} texte={pub.texte} voix={pub.audio.voix} />
        </>
      )}
      {phase === 'vote' && (
        <>
          <ol className="ci-choix">
            {pub.choix.map((c, i) => (
              <li key={c}>
                <strong>{LETTRES[i]}</strong> {c}
              </li>
            ))}
          </ol>
          <EnCours remaining={remaining} total={pub.durationMs} texte={`${pub.votants} / ${pub.attendus} votes`} />
        </>
      )}
      {phase === 'issue' && pub.issue && (
        <>
          <p className="ci-decision">
            <strong>{LETTRES[pub.issue.choix]}</strong> {pub.choix[pub.issue.choix]}
            {pub.issue.auSort && <small>Égalité, tirée au sort</small>}
          </p>
          <Narration key={`i${pub.scene}`} texte={pub.issue.texte} voix={null} />
          {!pub.issue.bien && pub.issue.joueur && (
            <p className="ci-mort" role="status">
              <Avatar name={pub.issue.joueur} /> {pub.issue.joueur} <Objet e="🪦" />
            </p>
          )}
        </>
      )}
      {phase === 'fin' && (
        <>
          <h2 className="tl-titre">Fin</h2>
          <Narration texte={pub.texte} voix={pub.audio.voix} />
        </>
      )}
      <ul className="ci-equipage">
        {pub.equipage.map((j) => (
          <li key={j.name} className={j.mort ? 'is-mort' : undefined}>
            <Avatar name={j.name} />
            <span>{j.name}</span>
            {j.mort && <Objet e="👻" />}
          </li>
        ))}
      </ul>
    </section>
  );
}
