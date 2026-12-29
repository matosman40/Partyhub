import { useWakeLock } from '../../client/device.js';
import { useRemaining } from '../../client/hooks.js';
import { Erreur, Patience, useEnvoi } from '../../client/soiree.js';
import type { PlayerViewProps } from '../../client/types.js';
import { FinalScreen, TimerBar } from '../../client/ui.js';
import { LETTRES, type CinemaInteractifPrivate, type CinemaInteractifPublic } from '../module.js';

export function CinemaInteractifPlayer({ publicState, playerState, send, now }: PlayerViewProps) {
  const pub = publicState as CinemaInteractifPublic | undefined;
  const me = playerState as CinemaInteractifPrivate | undefined;
  const remaining = useRemaining(pub?.endsAt, now);
  const { busy, error, envoyer } = useEnvoi(send);
  useWakeLock(Boolean(pub) && pub?.phase !== 'final');
  if (!pub || !me) return null;
  if (pub.phase === 'final') return <FinalScreen points={me.points} rank={me.rank} />;
  if (pub.phase === 'vote' && me.vote === null)
    return (
      <section className="player-game fade-in tl-phone">
        <h2>{me.mort ? 'Votez, cher fantôme' : 'On fait quoi ?'}</h2>
        <TimerBar remaining={remaining} total={pub.durationMs} />
        <div className="mj-choix is-liste ci-votes">
          {pub.choix.map((c, i) => (
            <button
              key={c}
              type="button"
              className="btn"
              disabled={busy}
              onClick={() => void envoyer('vote', { choix: i })}
            >
              <strong>{LETTRES[i]}</strong>
              <span>{c}</span>
            </button>
          ))}
        </div>
        <Erreur texte={error} />
      </section>
    );
  if (pub.phase === 'vote') return <Patience icone="🗳️" titre="A voté" texte="La majorité décidera de votre sort." />;
  if (me.victime)
    return <Patience icone="🪦" titre="Vous êtes mort" texte="Pas grave : les fantômes votent et marquent aussi." />;
  if (pub.phase === 'fin')
    return me.mort ? (
      <Patience icone="👻" titre="Au générique, en petit" texte={`${me.points} points pour votre fantôme.`} />
    ) : (
      <Patience icone="🏆" titre="Vous avez survécu" texte={`${me.points} points pour vous.`} />
    );
  return (
    <Patience
      icone={me.mort ? '👻' : '🍿'}
      titre="Regardez la TV"
      texte={me.mort ? 'Vous hantez toujours la salle.' : `Encore vivant, avec ${me.points} points.`}
    />
  );
}
