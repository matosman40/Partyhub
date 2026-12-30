import { useState } from 'react';
import { useWakeLock } from '../../client/device.js';
import { Enregistreur } from '../../client/enregistreur.js';
import { useRemaining } from '../../client/hooks.js';
import { ImageDuWeb } from '../../client/media-web.js';
import { Erreur, Patience, useEnvoi, type Send } from '../../client/soiree.js';
import type { PlayerViewProps } from '../../client/types.js';
import { FinalScreen, TimerBar, WaitingScreen } from '../../client/ui.js';
import { adresseMedia } from '../../web/medias.js';
import { DessinScene } from './DessinScene.js';
import { PRISE_MS, type BruitageHumainPrivate, type BruitageHumainPublic } from '../module.js';

export function BruitageHumainPlayer({ publicState, playerState, send, now }: PlayerViewProps) {
  const pub = publicState as BruitageHumainPublic | undefined;
  const me = playerState as BruitageHumainPrivate | undefined;
  const remaining = useRemaining(pub?.endsAt, now);
  const { busy, error, envoyer } = useEnvoi(send);
  useWakeLock(Boolean(pub) && pub?.phase !== 'final');
  if (!pub || !me) return null;
  if (pub.phase === 'final') return <FinalScreen points={me.points} rank={me.rank} />;
  if (pub.phase === 'studio') {
    if (me.scenes.length > 0 && !me.pret)
      return <Studio me={me} send={send} remaining={remaining} total={pub.durationMs} />;
    return <Patience icone="🎧" titre="C’est dans la boîte" texte="On attend les autres artistes." />;
  }
  if (pub.phase === 'devine' && me.artiste)
    return <Patience icone="🤐" titre="C’est votre bruitage" texte="Pas un mot. Gardez un visage neutre." />;
  if (pub.phase === 'devine' && me.choix === null)
    return (
      <section className="player-game fade-in tl-phone">
        <h2>Quelle scène joue {pub.artiste} ?</h2>
        <TimerBar remaining={remaining} total={pub.durationMs} />
        <div className="mj-choix is-liste si-reponses">
          {pub.choix.map((c, i) => (
            <button
              key={c.nom}
              type="button"
              className="btn"
              disabled={busy}
              onClick={() => void envoyer('reponse', { choix: i })}
            >
              <span aria-hidden="true">
                <DessinScene scene={c} />
              </span>
              <strong>{c.nom}</strong>
            </button>
          ))}
        </div>
        <Erreur texte={error} />
      </section>
    );
  if (pub.phase === 'devine') return <Patience icone="✅" titre="C’est noté" texte="Prenez un air sûr de vous." />;
  if (pub.phase === 'solution' && me.juste !== null)
    return me.juste ? (
      <Patience icone="🎯" titre="Bonne oreille !" texte={`${me.points} points pour vous.`} />
    ) : (
      <Patience icone="🙉" titre="Raté" texte={`C’était : ${pub.solution?.nom ?? ''}.`} />
    );
  return <WaitingScreen title="Regardez la TV" text={`${me.points} points pour vous.`} />;
}

/** Une scène à la fois : la vidéo, l’exemple, puis la prise. */
function Studio({
  me,
  send,
  remaining,
  total,
}: {
  me: BruitageHumainPrivate;
  send: Send;
  remaining: number;
  total: number;
}) {
  const [n, setN] = useState(() =>
    Math.max(
      0,
      me.scenes.findIndex((x) => !x.faite),
    ),
  );
  const { busy, error, envoyer } = useEnvoi(send);
  const scene = me.scenes[n]!;
  const derniere = n + 1 >= me.scenes.length;
  return (
    <section className="player-game fade-in tl-phone bh-studio">
      <TimerBar remaining={remaining} total={total} />
      <h2>Votre scène secrète{me.scenes.length > 1 && ` (${n + 1} sur ${me.scenes.length})`}</h2>
      <p className="tl-secret">
        <DessinScene scene={scene} /> {scene.nom}
      </p>
      {scene.video ? (
        <ImageDuWeb key={scene.video.id} image={scene.video} alt={scene.nom} />
      ) : (
        me.cherche && <p className="muted">La vidéo arrive…</p>
      )}
      {scene.son && (
        <div className="bh-exemple">
          <span>Un exemple, à l’oreille</span>
          <audio key={scene.son} controls preload="none" src={adresseMedia(scene.son)} />
        </div>
      )}
      <Enregistreur
        key={n}
        ms={PRISE_MS}
        fait={scene.faite}
        disabled={busy}
        onSon={(son) => envoyer('prise', { n, son })}
      />
      <Erreur texte={error} />
      <button
        type="button"
        className={scene.faite ? 'btn primary' : 'btn'}
        disabled={busy}
        onClick={() => (derniere ? void envoyer('pret') : setN(n + 1))}
      >
        {scene.faite ? (derniere ? 'C’est bon, je les envoie' : 'Scène suivante') : 'Passer cette scène'}
      </button>
    </section>
  );
}
