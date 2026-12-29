import { useEffect } from 'react';
import { play } from '../../client/audio.js';
import type { HostViewProps } from '../../client/types.js';
import { useRemaining } from '../../client/hooks.js';
import type { KaraokeLigne } from '../paroles.js';
import type { KaraokeVolumes } from '../module.js';
import { Paroles, usePosition } from './Paroles.js';
import { useMicrosRecus } from '../../client/micro-direct.js';
import { BoutonsVolume } from './Volumes.js';
import { MediaStage, type HostMedia } from '../../media-quiz/client/MediaStage.js';

function seconds(ms: number): number {
  return Math.ceil(ms / 1000);
}

/** Durée restante : « 2:05 », ou les secondes seules sous la minute. */
function duree(ms: number): string {
  const s = seconds(ms);
  return s < 60 ? `${s} s` : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** Écran principal : le passage avec le son, la voix rejouée sans l’image, puis la note du public. */
export function KaraokeHost({ publicState: pub, hostState, now, onAction }: HostViewProps) {
  const remaining = useRemaining(pub?.endsAt, now);
  const bilan = pub?.phase === 'reveal';
  const abandon = Boolean(pub?.abandoned);
  useEffect(() => {
    if (bilan) play(abandon ? 'trombone' : 'applaudir');
  }, [bilan, abandon]);
  const ecoule = usePosition(pub?.origine, now);
  const volumes = pub?.volumes ?? { voix: 60, musique: 80, echo: 25 };
  const entendus = useMicrosRecus((hostState?.enChant ?? []) as string[], volumes, hostState?.effets);
  if (!pub) return null;

  if (pub.phase === 'ready') {
    return (
      <section className="karaoke-host card fade-in">
        <h2>{pub.name}</h2>
        <p className="muted">
          Chacun chante à tour de rôle. Les téléphones cherchent les chansons et servent de micro.
        </p>
      </section>
    );
  }

  if (pub.phase === 'final') {
    return (
      <section className="karaoke-host card fade-in">
        <h2>Fin du karaoké</h2>
        <ol className="karaoke-ranking">
          {pub.ranking.map((entry: { playerId: string; name: string; points: number; rank: number }) => (
            <li key={entry.playerId}>
              <span>{entry.name}</span>
              <span>{entry.points} points</span>
            </li>
          ))}
        </ol>
      </section>
    );
  }

  const onScreen = ['load', 'repete', 'sing', 'replay'].includes(pub.phase);
  const media = (hostState?.media ?? null) as HostMedia | null;

  const enDirect = pub.formule === 'direct';
  const reglable = enDirect && pub.phase === 'sing' && Boolean(onAction);
  const regler = (v: Partial<KaraokeVolumes>) => void onAction?.('volumes', v);
  const local = media?.source.type === 'asset';
  const sansImage = media?.source.type === 'asset' && media.source.mediaKind === 'audio';
  const paroles = (hostState?.paroles ?? []) as KaraokeLigne[];
  const calees = pub.phase !== 'load' && pub.phase !== 'pick' && paroles.length > 0 && hostState?.decalage !== null;

  return (
    <section className="karaoke-host fade-in">
      <header className="karaoke-head">
        <span className="muted small">
          Passage {pub.index + 1} sur {pub.total}
        </span>
        <h2>{[pub.singerName, ...(pub.choeur ?? [])].join(' et ')}</h2>
        {pub.song && (
          <p className="karaoke-song">
            <strong>{pub.song.title}</strong>
            {pub.song.channel && <span className="muted"> · {pub.song.channel}</span>}
          </p>
        )}
      </header>

      {pub.phase === 'pick' && (
        <p className="karaoke-line">
          {pub.singerName} choisit sa chanson <span className="karaoke-count">{seconds(remaining)} s</span>
        </p>
      )}

      {onScreen && (
        <div className={`karaoke-scene ${sansImage ? 'is-son-seul' : ''}`}>
          {reglable && <BoutonsVolume cle="voix" volumes={volumes} envoyer={regler} />}
          <div
            className={`karaoke-screen ${sansImage ? 'is-son' : ''} ${onScreen && paroles.length > 0 ? 'a-paroles' : ''}`}
          >
            <MediaStage
              media={media}
              active={onScreen}
              kind="film"
              picture={!sansImage}
              voixBaissee={Boolean(hostState?.voixBaissee)}
              replayable={false}
              muted={Boolean(hostState?.muted)}
              volume={enDirect ? volumes.musique : 100}
              onEnded={(key) => void onAction?.('video-finie', { key })}
              onPlaying={(key) => void onAction?.('video-joue', { key })}
              onRefused={(key, code) => void onAction?.('video-refusee', { key, ...(code ? { code } : {}) })}
              onPosition={(key, ms) => void onAction?.('video-position', { key, ms })}
            />
          </div>
          {reglable && <BoutonsVolume cle="musique" volumes={volumes} envoyer={regler} />}
        </div>
      )}
      {onScreen && calees && <Paroles lignes={paroles} decalage={hostState.decalage} ecoule={ecoule} grandes />}
      {onScreen && hostState?.sansParoles && <p className="muted">Paroles introuvables pour cette chanson.</p>}

      {pub.phase === 'load' && (
        <p className="karaoke-line">
          {pub.essai > 0
            ? 'Cette version est bloquée, on en essaie une autre.'
            : local
              ? 'La chanson arrive.'
              : 'La chanson arrive, parfois après une publicité.'}{' '}
          {pub.singerName}, tenez-vous prêt !
        </p>
      )}

      {pub.phase === 'repete' && (
        <p className="karaoke-line">
          Première écoute : {pub.singerName} chante juste après{' '}
          <span className="karaoke-count">{seconds(remaining)} s</span>
        </p>
      )}

      {pub.phase === 'replay' && hostState?.clip && (
        <>
          <p className="karaoke-line">Le rejeu de {pub.singerName}</p>
          <audio key={`clip-${pub.index}`} autoPlay src={hostState.clip} />
        </>
      )}

      {pub.phase === 'sing' && (
        <p className="karaoke-line">
          {enDirect ? (
            <>
              {entendus.length > 0 ? '🎤 En direct' : 'Le micro arrive…'}
              {pub.dureeConnue && <span className="karaoke-count"> {duree(remaining)}</span>}
            </>
          ) : (
            <>
              {pub.singerName} chante, les autres aussi <span className="karaoke-count">{seconds(remaining)} s</span>
            </>
          )}
        </p>
      )}

      {pub.phase === 'vote' && (
        <div className="karaoke-line">
          <p>
            Notez {pub.singerName} : {pub.ratedCount} / {pub.listenerCount} notes
          </p>
          {hostState?.pending?.length > 0 && <p className="muted small">Il manque : {hostState.pending.join(', ')}</p>}
        </div>
      )}

      {pub.phase === 'reveal' && (
        <div className="karaoke-line">
          {pub.abandoned ? (
            <p>Pas de chanson cette fois : aucun point.</p>
          ) : pub.average === null ? (
            <p>{pub.playerCount > 1 ? 'Pas de note pour ce passage.' : 'Bravo ! La salle est debout.'}</p>
          ) : (
            <p>
              Moyenne : {pub.average.toFixed(1).replace('.', ',')} sur 5 · <strong>+{pub.gained} points</strong> pour{' '}
              {pub.singerName}
            </p>
          )}
        </div>
      )}
    </section>
  );
}
