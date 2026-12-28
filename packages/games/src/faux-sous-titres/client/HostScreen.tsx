import { useEffect } from 'react';
import { play } from '../../client/audio.js';
import { useRemaining } from '../../client/hooks.js';
import type { HostViewProps } from '../../client/types.js';
import { Avatar, FinalHost, TimerBar, WaitingScreen } from '../../client/ui.js';
import { Projecteur } from './Projecteur.js';
import type { SousTitresPublic } from './types.js';

export function SousTitresHost({ publicState, now, onAction }: HostViewProps) {
  const pub = publicState as SousTitresPublic | undefined;
  const remaining = useRemaining(pub?.endsAt, now);
  const phase = pub?.phase;
  useEffect(() => {
    if (phase === 'bilan') play('applaudir');
  }, [phase]);

  if (!pub) return null;
  if (pub.phase === 'final') {
    if (!pub.panne) return <FinalHost ranking={pub.ranking} />;
    return (
      <WaitingScreen
        title="Pas de film ce soir"
        text="La TV n’arrive pas à lire les extraits. Vérifiez sa connexion à internet, puis relancez le jeu."
      />
    );
  }
  if (pub.phase === 'ready' || !pub.video || !pub.film) return <WaitingScreen title="Moteur…" />;
  const enSalle = pub.phase === 'projection' || pub.phase === 'diffusion';

  return (
    <section className={`game-host tl db fst is-${pub.phase}`}>
      <p className="tl-etape">
        💬 Extrait {pub.manche} / {pub.total} · {pub.film.titre} ({pub.film.annee})
      </p>
      <div className="db-scene">
        {/* Le film reste en place d’un bout à l’autre de la manche : il ne se charge qu’une fois. */}
        <div className="fst-salle" hidden={!enSalle && pub.phase !== 'ecriture'}>
          <Projecteur
            video={pub.video}
            joue={enSalle}
            repliques={pub.repliques}
            lignes={pub.version?.lignes ?? null}
            etiquette={
              pub.version ? `Version ${pub.version.numero} / ${pub.nombre}` : pub.phase === 'projection' ? 'VO' : ''
            }
            onAction={onAction}
          />
        </div>
        {pub.phase === 'casting' && (
          <div className="fst-panneau">
            <h2 className="tl-titre">Silence, version originale</h2>
            <p className="tl-grand">Regardez bien. Après, c’est vous qui écrivez les sous-titres.</p>
            {!pub.charge && <p className="muted">La bobine arrive…</p>}
          </div>
        )}
        {pub.phase === 'vote' && (
          <div className="fst-panneau">
            <h2 className="tl-titre">La meilleure traduction ?</h2>
            <p className="tl-grand">Votez sur votre téléphone. Pas pour vous.</p>
            <TimerBar remaining={remaining} total={pub.durationMs} />
            <p className="muted">
              {pub.votants} / {pub.jury} votes
            </p>
          </div>
        )}
        {pub.phase === 'bilan' && pub.bilan && (
          <ol className="fst-bilan">
            {pub.bilan.map((v) => (
              <li key={v.numero} className={v.gagnant ? 'is-gagnant' : undefined}>
                <Avatar name={v.name} size="lg" />
                <div>
                  <strong>{v.name}</strong>
                  <p>« {v.lignes[0]} »</p>
                </div>
                <span>
                  {v.votes} vote{v.votes > 1 ? 's' : ''}
                </span>
              </li>
            ))}
          </ol>
        )}
      </div>
      {pub.phase === 'projection' && <p className="db-pied tl-grand">Première projection, sans traduction.</p>}
      {pub.phase === 'ecriture' && (
        <div className="db-pied">
          <TimerBar remaining={remaining} total={pub.durationMs} />
          <p className="tl-grand">
            {pub.rendus} / {pub.joueurs} traductions rendues. On attend : {pub.attente.join(', ')}
          </p>
        </div>
      )}
    </section>
  );
}
