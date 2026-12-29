import { useEffect } from 'react';
import { play } from '../../client/audio.js';
import { useRemaining } from '../../client/hooks.js';
import { Sons } from '../../client/media-web.js';
import { Ambiance, Narration } from '../../client/narration.js';
import { Objet } from '../../client/Objet.js';
import { EnCours } from '../../client/soiree.js';
import type { HostViewProps } from '../../client/types.js';
import { Avatar, FinalHost, WaitingScreen } from '../../client/ui.js';
import { adresseMedia } from '../../web/medias.js';
import { PRISE_MS, type GrandDoublagePublic } from '../module.js';

export function GrandDoublageHost({ publicState, hostState, now }: HostViewProps) {
  const pub = publicState as GrandDoublagePublic | undefined;
  const son = (hostState as { son?: string | null } | undefined)?.son ?? null;
  const remaining = useRemaining(pub?.endsAt, now);
  const phase = pub?.phase;
  useEffect(() => {
    if (phase === 'situation') play('roulement');
    if (phase === 'bilan') play('applaudir');
  }, [phase]);
  if (!pub) return null;
  if (phase === 'final') return <FinalHost ranking={pub.ranking} />;
  if (phase === 'ready') return <WaitingScreen title="Le studio chauffe" text="Les vraies voix sont en grève." />;

  return (
    <section className={`game-host tl db mj gd is-${phase}`}>
      <p className="tl-etape">
        {pub.phase === 'situation' ? 'Scène' : `${pub.titre} ·`} {pub.numero} / {pub.total}
      </p>
      {(phase === 'situation' || phase === 'projection') && (
        <Ambiance nom={pub.ambiance} volume={phase === 'projection' ? 0.12 : 0.2} />
      )}
      {phase === 'situation' && (
        <>
          {pub.audio.bruit && <Sons sources={[adresseMedia(pub.audio.bruit)]} />}
          <h2 className="tl-titre">{pub.titre}</h2>
          <Narration texte={pub.situation} voix={pub.audio.voix} />
        </>
      )}
      {phase === 'studio' && (
        <>
          <p className="si-grand" aria-hidden="true">
            <Objet e="🎤" />
          </p>
          <h2 className="tl-titre">Silence, on double !</h2>
          <p className="tl-grand">{pub.situation}</p>
          <EnCours remaining={remaining} total={pub.durationMs} attente={pub.attente} />
        </>
      )}
      {phase === 'projection' && pub.replique && (
        <div key={pub.replique.n} className="gd-replique">
          {son && <Sons sources={[son]} maxMs={PRISE_MS + 400} />}
          <p className="gd-qui">{pub.replique.qui}</p>
          <p className="gd-texte">« {pub.replique.texte} »</p>
          <p className="gd-doubleur">
            <Avatar name={pub.replique.doubleur} /> {pub.replique.doubleur}
          </p>
        </div>
      )}
      {(phase === 'vote' || phase === 'bilan') && (
        <>
          <h2 className="tl-titre is-petit">{phase === 'vote' ? 'Le meilleur doubleur ?' : 'Et le César va à…'}</h2>
          <ol className="nq-liste">
            {pub.doubleurs.map((d) => (
              <li key={d.name} className={d.gagnant ? 'is-gagnant' : undefined}>
                <Avatar name={d.name} />
                <span>
                  <strong>{d.name}</strong>{' '}
                  {d.roles.map((r) => (r.consigne ? `${r.qui}, ${r.consigne}` : r.qui)).join(' · ')}
                </span>
                <em>{phase === 'bilan' ? `${d.voix} 🏆` : ''}</em>
              </li>
            ))}
          </ol>
          {phase === 'vote' && (
            <EnCours remaining={remaining} total={pub.durationMs} texte={`${pub.votants} / ${pub.attendus} votes`} />
          )}
        </>
      )}
    </section>
  );
}
