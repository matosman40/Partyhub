import { useEffect } from 'react';
import { play } from '../../client/audio.js';
import { useRemaining } from '../../client/hooks.js';
import type { HostViewProps } from '../../client/types.js';
import { Avatar, FinalHost, TimerBar, WaitingScreen } from '../../client/ui.js';
import { Film } from './Film.js';
import type { DoublagePublic, Voix } from './types.js';

export function etoiles(n: number): string {
  return `${n.toFixed(1).replace('.', ',').replace(',0', '')} / 5`;
}

const CONSIGNES: Partial<Record<DoublagePublic['phase'], string>> = {
  projection: 'Regardez bien : la prochaine fois, il n’y aura plus de son.',
  doublage: 'Suivez votre ligne : quand votre couleur touche le repère, parlez.',
  rediffusion: 'Et voici le résultat…',
  palme: 'La meilleure scène de la soirée',
};

export function DoublageHost({ publicState, hostState, now, onAction }: HostViewProps) {
  const pub = publicState as DoublagePublic | undefined;
  const remaining = useRemaining(pub?.endsAt, now);
  const phase = pub?.phase;
  useEffect(() => {
    if (phase === 'bilan') play('applaudir');
  }, [phase]);

  if (!pub) return null;
  if (pub.phase === 'prix' && pub.palmares) return <Prix palmares={pub.palmares} />;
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
  const [a, b] = scene.roles;

  return (
    <section className={`game-host tl db is-${pub.phase}`}>
      <header className="db-tete">
        <p className="tl-etape">
          🎬 {pub.phase === 'palme' ? 'La palme' : `Scène ${pub.index} / ${pub.total}`} · {scene.titre}
        </p>
        {pub.style && <p className="db-style">{pub.style}</p>}
      </header>

      <div className="db-scene">
        <Film
          phase={pub.phase}
          scene={scene}
          video={pub.video}
          voix={(hostState?.voix ?? null) as Voix | null}
          fond={pub.fond}
          charge={pub.charge}
          endsAt={pub.endsAt}
          now={now}
          onAction={onAction}
        />

        {pub.phase === 'casting' && (
          <div className="db-casting">
            <p className="db-film">
              {scene.film} ({scene.annee})
            </p>
            <div className="db-duo">
              {[a!, b!].map((r) => (
                <p key={r.role} className={`db-role is-${r.role}`}>
                  <Avatar name={r.name} size="lg" />
                  <strong>{r.name}</strong>
                  <span>{r.personnage}</span>
                </p>
              ))}
            </div>
            <p className="muted">{pub.charge ? 'Silence, on tourne…' : 'La bobine arrive…'}</p>
          </div>
        )}
        {pub.phase === 'vote' && (
          <div className="db-casting">
            <h2 className="tl-titre">Alors, ce doublage ?</h2>
            <p className="tl-grand">
              {a!.name} et {b!.name} attendent votre verdict sur le téléphone.
            </p>
            <TimerBar remaining={remaining} total={pub.durationMs} />
            <p className="muted">
              {pub.notes} / {pub.jury} notes
            </p>
          </div>
        )}
        {pub.phase === 'bilan' && (
          <div className="db-casting">
            <div className="db-duo">
              {[a!, b!].map((r) => {
                const note = pub.bilan?.[r.role];
                return (
                  <p key={r.role} className={`db-role is-${r.role}`}>
                    <Avatar name={r.name} size="lg" />
                    <strong>{r.name}</strong>
                    {pub.meilleureVoix === r.id && <span className="db-prix">🎙️ Meilleure voix</span>}
                    <span className="db-note">{note === undefined ? 'Pas de note' : `⭐ ${etoiles(note)}`}</span>
                  </p>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {pub.phase === 'preparation' ? (
        <div className="db-pied">
          <TimerBar remaining={remaining} total={pub.durationMs} />
          <p className="tl-grand">
            {scene.roles
              .filter((r) => !pub.prets.includes(r.id))
              .map((r) => r.name)
              .join(' et ') || 'Tout le monde'}{' '}
            {pub.prets.length === 1 ? 'relit encore son texte…' : 'relisent leur texte…'}
          </p>
        </div>
      ) : (
        CONSIGNES[pub.phase] && (
          <p className="db-pied tl-grand" role="status">
            {pub.voix.some((v) => v.recue)
              ? pub.voix.map((v) => `${v.name} : ${v.recue ? 'voix reçue ✔' : 'voix en route…'}`).join(' · ')
              : CONSIGNES[pub.phase]}
          </p>
        )
      )}
    </section>
  );
}

/** Remise des prix : une ligne par scène, puis le meilleur doublage de la soirée. */
function Prix({ palmares }: { palmares: NonNullable<DoublagePublic['palmares']> }) {
  const { scenes, vedettes } = palmares;
  useEffect(() => play('applaudir'), []);
  return (
    <section className="game-host tl db is-prix">
      <p className="tl-etape">🎬 La remise des prix</p>
      <ol className="db-palmares">
        {scenes.map((s, i) => (
          <li key={i} style={{ animationDelay: `${0.4 + i * 0.7}s` }}>
            <span>{s.titre}</span>
            {s.gagnant ? (
              <strong>
                <Avatar name={s.gagnant} /> {s.gagnant}
              </strong>
            ) : (
              <em>Égalité entre {s.autre}</em>
            )}
          </li>
        ))}
      </ol>
      {vedettes.length > 0 && (
        <div className="db-vedette" style={{ animationDelay: `${1 + scenes.length * 0.7}s` }}>
          <p>Prix du meilleur doublage</p>
          <div className="db-duo">
            {vedettes.map((v) => (
              <h2 key={v.name} className="tl-titre">
                <Avatar name={v.name} size="lg" /> {v.name}
              </h2>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
