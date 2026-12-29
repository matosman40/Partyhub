import { useWakeLock } from '../../client/device.js';
import { Enregistreur } from '../../client/enregistreur.js';
import { useRemaining } from '../../client/hooks.js';
import { Erreur, Patience, useEnvoi } from '../../client/soiree.js';
import type { PlayerViewProps } from '../../client/types.js';
import { FinalScreen, TimerBar } from '../../client/ui.js';
import { PRISE_MS, type GrandDoublagePrivate, type GrandDoublagePublic } from '../module.js';

export function GrandDoublagePlayer({ publicState, playerState, send, now }: PlayerViewProps) {
  const pub = publicState as GrandDoublagePublic | undefined;
  const me = playerState as GrandDoublagePrivate | undefined;
  const remaining = useRemaining(pub?.endsAt, now);
  const { busy, error, envoyer } = useEnvoi(send);
  useWakeLock(Boolean(pub) && pub?.phase !== 'final');
  if (!pub || !me) return null;
  if (pub.phase === 'final') return <FinalScreen points={me.points} rank={me.rank} />;
  if (pub.phase === 'studio' && me.repliques.length > 0 && !me.pret) {
    const reste = me.repliques.filter((r) => !r.fait).length;
    return (
      <section className="player-game fade-in tl-phone gd-tel">
        <TimerBar remaining={remaining} total={pub.durationMs} />
        {me.repliques.map((r) => (
          <article key={r.n}>
            {r.avant && (
              <p className="muted small">
                {r.avant.qui} vient de dire : « {r.avant.texte} »
              </p>
            )}
            <h2>{r.qui}</h2>
            <p className="gd-texte">« {r.texte} »</p>
            {r.consigne && <p className="tl-secret">Dites-le {r.consigne}</p>}
            <Enregistreur
              ms={PRISE_MS}
              fait={r.fait}
              disabled={busy}
              onSon={(son) => envoyer('prise', { n: r.n, son })}
            />
          </article>
        ))}
        <Erreur texte={error} />
        <button type="button" className="btn" disabled={busy} onClick={() => void envoyer('pret')}>
          {reste === 0
            ? 'C’est dans la boîte'
            : reste === me.repliques.length
              ? 'Passer mon tour'
              : 'Tant pis pour l’autre'}
        </button>
      </section>
    );
  }
  if (pub.phase === 'studio')
    return <Patience icone="🎧" titre="C’est dans la boîte" texte="On attend les autres divas." />;
  if (pub.phase === 'vote' && !me.vote && pub.doubleurs.some((_, i) => i !== me.moi))
    return (
      <section className="player-game fade-in tl-phone">
        <h2>Le meilleur doubleur ?</h2>
        <div className="mj-choix is-liste">
          {pub.doubleurs.map((d, i) => (
            <button
              key={d.name}
              type="button"
              className="btn"
              disabled={busy || i === me.moi}
              onClick={() => void envoyer('vote', { choix: i })}
            >
              <strong>{i === me.moi ? 'Vous' : d.name}</strong>
              <span className="small">{d.roles.map((r) => r.qui).join(', ')}</span>
            </button>
          ))}
        </div>
        <Erreur texte={error} />
      </section>
    );
  if (pub.phase === 'vote') return <Patience icone="🗳️" titre="A voté" texte="Le jury délibère." />;
  if (pub.phase === 'situation')
    return <Patience icone="👂" titre="Écoutez la situation" texte="Votre réplique arrive juste après." />;
  if (pub.phase === 'projection')
    return <Patience icone="🍿" titre="Chut !" texte="Assumez votre voix quand elle passe." />;
  return <Patience icone="🎬" titre="Regardez la TV" texte={`${me.points} points pour vous.`} />;
}
