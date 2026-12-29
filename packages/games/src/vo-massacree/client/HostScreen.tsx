import { useEffect } from 'react';
import { play } from '../../client/audio.js';
import { useRemaining } from '../../client/hooks.js';
import type { HostViewProps } from '../../client/types.js';
import { Avatar, FinalHost, TimerBar, WaitingScreen } from '../../client/ui.js';
import { Film } from '../../doublage/client/Film.js';
import { etoiles, liste } from '../../doublage/client/HostScreen.js';
import type { Voix } from '../../doublage/client/types.js';
import type { VoMassacreePublic } from './types.js';

/** Le film ne connaît que les phases du doublage : pendant l’écriture, il attend sur sa première image. */
const PHASE_DU_FILM = {
  casting: 'casting',
  projection: 'projection',
  doublage: 'doublage',
  rediffusion: 'rediffusion',
  vote: 'vote',
  bilan: 'bilan',
} as const;

export function VoMassacreeHost({ publicState, hostState, now, onAction }: HostViewProps) {
  const pub = publicState as VoMassacreePublic | undefined;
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
  if (pub.phase === 'ready' || !pub.scene || !pub.video) return <WaitingScreen title="Moteur…" />;
  const { scene } = pub;
  const seul = pub.equipes.length < 2;
  const pied: Partial<Record<VoMassacreePublic['phase'], string>> = {
    projection: 'Première projection, en version originale. Chaque bloc de couleur est une réplique à écrire.',
    ecriture: `On écrit ! On attend : ${liste(pub.attente)}`,
    coulisses: `${seul ? 'Relisez votre texte' : 'Échange des textes : découvrez ce que vous allez dire'}. On attend : ${liste(pub.attente)}`,
    doublage: seul
      ? `${liste(pub.comediens)} au micro`
      : `Prise ${pub.version + 1} sur ${pub.equipes.length} : ${liste(pub.comediens)} au micro, texte de ${liste(pub.auteurs)}`,
    rediffusion: `Texte : ${liste(pub.auteurs)} · Voix : ${liste(pub.comediens)}`,
  };

  return (
    <section className={`game-host tl db vom voix-${scene.roles.length} is-${pub.phase}`}>
      <p className="tl-etape">
        📼 Extrait {pub.manche} / {pub.total} · {scene.film} ({scene.annee})
      </p>
      <div className="db-scene">
        <Film
          phase={PHASE_DU_FILM[pub.phase as keyof typeof PHASE_DU_FILM] ?? 'preparation'}
          scene={scene}
          video={pub.video}
          voix={(hostState?.voix ?? null) as Voix | null}
          fond=""
          charge={pub.charge}
          endsAt={pub.endsAt}
          now={now}
          sousTitres={pub.phase === 'rediffusion'}
          onAction={onAction}
        />
        {pub.phase === 'casting' && (
          <div className="db-casting">
            <h2 className="tl-titre">{seul ? 'Seul contre la VO' : 'Les équipes'}</h2>
            <div className="vom-equipes">
              {pub.equipes.map((equipe, i) => (
                <div key={i} className={`vom-equipe is-${'ABC'[i]}`}>
                  {equipe.map((name) => (
                    <p key={name}>
                      <Avatar name={name} size="lg" />
                      <strong>{name}</strong>
                    </p>
                  ))}
                </div>
              ))}
            </div>
            <p className="muted">{pub.charge ? 'Silence dans la salle…' : 'La bobine arrive…'}</p>
          </div>
        )}
        {pub.phase === 'vote' && (
          <div className="db-casting">
            <h2 className="tl-titre">Le verdict</h2>
            <p className="tl-grand">Notez les textes d’un côté, les voix de l’autre. Pas les vôtres.</p>
            <TimerBar remaining={remaining} total={pub.durationMs} />
            <p className="muted">
              {pub.votants} / {pub.joueurs} bulletins
            </p>
          </div>
        )}
        {pub.phase === 'bilan' && pub.bilan && (
          <div className="db-casting">
            {seul ? (
              <h2 className="tl-titre">Coupez ! C’était… quelque chose.</h2>
            ) : (
              <ol className="vom-bilan">
                {pub.bilan.map((v, i) => (
                  <li key={i}>
                    <p className="vom-replique">« {v.replique} »</p>
                    <p className={v.plume ? 'is-gagnant' : undefined}>
                      {v.plume ? '🏆' : '✍️'} {liste(v.textes)}{' '}
                      <span>{v.noteTexte === null ? 'pas de note' : `⭐ ${etoiles(v.noteTexte)}`}</span>
                    </p>
                    <p className={v.vedettes ? 'is-gagnant' : undefined}>
                      {v.vedettes ? '🏆' : '🎙️'} {liste(v.voix)}{' '}
                      <span>{v.noteVoix === null ? 'pas de note' : `⭐ ${etoiles(v.noteVoix)}`}</span>
                    </p>
                  </li>
                ))}
              </ol>
            )}
          </div>
        )}
      </div>
      {pied[pub.phase] && (
        <div className="db-pied">
          {(pub.phase === 'ecriture' || pub.phase === 'coulisses') && (
            <TimerBar remaining={remaining} total={pub.durationMs} />
          )}
          <p className="tl-grand">{pied[pub.phase]}</p>
        </div>
      )}
    </section>
  );
}
