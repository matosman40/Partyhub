import { useEffect, useRef, useState } from 'react';
import type { MediaKind } from '@partyhub/shared';
import { soundOutput } from '../../client/audio.js';
import { useMediaUrl } from '../../client/media-relay.js';
import { ouvrirYouTube, type CadreYouTube } from './youtube-cadre.js';
import { dailymotionEmbedUrl, loadDailymotion, type DailymotionPlayer } from './dailymotion.js';

/**
 * Lecteur de l’écran principal. Il ne sert qu’à l’hôte : les téléphones ne reçoivent
 * jamais l’adresse du média. Sources : fichier audio ou vidéo de la médiathèque, vidéo YouTube
 * ou Dailymotion (lecteurs officiels, chargés à la demande).
 */

/** Éléments déjà branchés : un même élément ne se branche qu’une fois. */
const branches = new WeakSet<HTMLMediaElement>();

/**
 * Baisse la voix de l’enregistrement. Elle est presque toujours au centre, à égalité dans les deux canaux : la
 * différence des canaux l’efface et garde le reste. Les graves, au centre eux aussi, sont remis, avec un peu de
 * l’original pour qu’un vieil enregistrement mono reste audible.
 */
function baisserVoix(el: HTMLMediaElement): void {
  const sortie = soundOutput();
  // Son du navigateur pas encore autorisé : brancher l’élément le rendrait muet.
  if (!sortie || sortie.context.state !== 'running' || branches.has(el)) return;
  const { context: ctx, output } = sortie;
  try {
    const source = ctx.createMediaElementSource(el);
    branches.add(el);
    const gain = (valeur: number) => {
      const g = ctx.createGain();
      g.gain.value = valeur;
      return g;
    };
    const canaux = ctx.createChannelSplitter(2);
    source.connect(canaux);
    const cotes = gain(1);
    cotes.channelCount = 1;
    cotes.channelCountMode = 'explicit';
    canaux.connect(gain(1.1), 0).connect(cotes);
    canaux.connect(gain(-1.1), 1).connect(cotes);
    cotes.connect(output);
    const graves = ctx.createBiquadFilter();
    graves.type = 'lowpass';
    graves.frequency.value = 170;
    source.connect(graves).connect(gain(0.8)).connect(output);
    source.connect(gain(0.28)).connect(output);
  } catch {
    // Élément déjà pris ailleurs : il garde son propre son.
  }
}

export interface HostMedia {
  key: number;
  source:
    | { type: 'youtube' | 'dailymotion'; videoId: string }
    | {
        type: 'asset';
        assetId: string;
        mediaKind: 'audio' | 'video';
        /** Adresse sur ce serveur, si ce n’est pas un fichier de la médiathèque. */
        url?: string;
      };
  startSec: number;
  durationSec: number;
}

interface MediaStageProps {
  media: HostMedia | null;
  /** Vrai pendant la phase de réponse : l’extrait joue. Faux à la révélation : il s’arrête. */
  active: boolean;
  kind: MediaKind;
  /**
   * Vrai : l’image joue sans son (le son vient d’ailleurs, par exemple un enregistrement). Quand ce réglage change
   * pendant la lecture, l’extrait repart de son début, sans recharger la vidéo.
   */
  muted?: boolean;
  /** Vrai : la voix de l’enregistrement passe derrière celle du joueur (karaoké). */
  voixBaissee?: boolean;
  /** Force l’affichage de l’image (sinon, il dépend du type de média). */
  picture?: boolean;
  /** Faux : pas de bouton « Rejouer l’extrait ». */
  replayable?: boolean;
  /** L’extrait joue vraiment (après une publicité éventuelle). `certain` est faux quand le lecteur ne dit rien. */
  onPlaying?: (key: number, certain: boolean) => void;
  /** Le service de vidéo refuse l’extrait. Reçoit la clé du média. */
  onRefused?: (key: number, code?: number) => void;
  /** Position dans la vidéo (ms), donnée toutes les quelques secondes pendant la lecture. */
  onPosition?: (key: number, ms: number) => void;
  /** La vidéo est arrivée à sa fin, avant la durée prévue. Reçoit la clé du média. */
  onEnded?: (key: number) => void;
  /** Volume de la vidéo, de 0 à 100. */
  volume?: number;
}

/* ---------- Lecteur ---------- */

const REFUSED = 'Cette vidéo ne peut pas être lue (privée, supprimée ou non autorisée).';
const POSITION_MS = 3000;
/** Sans script, le lecteur ne dit pas quand il joue : on compte ce délai après l’affichage du cadre. */
const EMBED_START_MS = 3000;
/** Au-delà, YouTube attend sans doute un geste. */
const YOUTUBE_REPRISE_MS = 7000;
let nextHolder = 1;

export function MediaStage({
  media,
  active,
  kind,
  muted = false,
  voixBaissee = false,
  picture,
  replayable = true,
  onPlaying,
  onRefused,
  onPosition,
  onEnded,
  volume = 100,
}: MediaStageProps) {
  const [error, setError] = useState<string | null>(null);
  const [needsTap, setNeedsTap] = useState(false);
  const [replay, setReplay] = useState(0);
  /** Le script du lecteur n’a pas pu se charger : l’extrait passe dans un cadre simple, sans contrôle fin. */
  const [embed, setEmbed] = useState(false);
  const mediaEl = useRef<HTMLAudioElement | HTMLVideoElement | null>(null);
  const ytHost = useRef<HTMLDivElement | null>(null);
  const yt = useRef<CadreYouTube | null>(null);
  const dm = useRef<DailymotionPlayer | null>(null);
  const stopTimer = useRef<number | undefined>(undefined);
  const callbacks = useRef({ onPlaying, onRefused, onEnded, onPosition });
  callbacks.current = { onPlaying, onRefused, onEnded, onPosition };
  const volumeNow = useRef(volume);
  volumeNow.current = volume;
  const mutedNow = useRef(muted);
  const wasMuted = useRef(muted);

  const key = media ? `${media.key}:${replay}` : 'none';
  const isYouTube = media?.source.type === 'youtube';
  const isWeb = isYouTube || media?.source.type === 'dailymotion';

  // Lancement de l’extrait, et arrêt à la fin de sa durée.
  useEffect(() => {
    setError(null);
    setNeedsTap(false);
    setEmbed(false);
    if (!media) return;
    let cancelled = false;

    let announced = false;

    const scheduleStop = () => {
      window.clearTimeout(stopTimer.current);
      stopTimer.current = window.setTimeout(() => pauseAll(), media.durationSec * 1000);
    };
    /** Première image réellement jouée : l’extrait commence ici. */
    const playing = () => {
      if (cancelled) return;
      setNeedsTap(false);
      if (announced) return;
      announced = true;
      scheduleStop();
      callbacks.current.onPlaying?.(media.key, true);
    };
    let dite = 0;
    const position = (secondes: number | undefined) => {
      if (cancelled || !announced || secondes === undefined || performance.now() - dite < POSITION_MS) return;
      dite = performance.now();
      callbacks.current.onPosition?.(media.key, Math.max(0, Math.round(secondes * 1000)));
    };
    const refuse = (message: string, code?: number) => {
      if (cancelled) return;
      setNeedsTap(false);
      setError(message);
      callbacks.current.onRefused?.(media.key, code);
    };
    const ended = () => {
      if (!cancelled && announced) callbacks.current.onEnded?.(media.key);
    };

    if (media.source.type === 'asset') {
      const el = mediaEl.current;
      if (!el) return;
      const onReady = () => {
        el.currentTime = media.startSec;
        el.play().then(playing, () => {
          if (!cancelled) setNeedsTap(true);
        });
      };
      const onFail = () => refuse(`Le fichier ${el.tagName === 'VIDEO' ? 'vidéo' : 'audio'} ne peut pas être lu.`);
      el.muted = mutedNow.current;
      el.volume = volumeNow.current / 100;
      if (voixBaissee) baisserVoix(el);
      el.addEventListener('playing', playing);
      el.addEventListener('error', onFail);
      const onTime = () => position(el.currentTime);
      el.addEventListener('timeupdate', onTime);
      el.addEventListener('ended', ended);
      if (el.error) onFail();
      if (el.readyState >= 1) onReady();
      else el.addEventListener('loadedmetadata', onReady, { once: true });
      return () => {
        cancelled = true;
        window.clearTimeout(stopTimer.current);
        el.removeEventListener('loadedmetadata', onReady);
        el.removeEventListener('playing', playing);
        el.removeEventListener('error', onFail);
        el.removeEventListener('timeupdate', onTime);
        el.removeEventListener('ended', ended);
      };
    }

    const host = ytHost.current;
    if (!host) return;
    const holder = document.createElement('div');
    host.appendChild(holder);
    const { videoId, type } = media.source;

    if (type === 'dailymotion') {
      holder.style.cssText = 'position:absolute;inset:0';
      holder.id = `lecteur-dailymotion-${nextHolder++}`;
      loadDailymotion()
        .then(async (api) => {
          if (cancelled) return;
          const player = await api.createPlayer(holder.id, {
            video: videoId,
            params: { startTime: media.startSec, mute: mutedNow.current },
          });
          if (cancelled) {
            player.destroy();
            return;
          }
          dm.current = player;
          const { VIDEO_PLAYING, VIDEO_TIMECHANGE, VIDEO_END, PLAYER_ERROR, PLAYER_PLAYBACKPERMISSION } = api.events;
          // Une publicité envoie ses propres événements : ceux-ci ne concernent que la chanson.
          for (const event of [VIDEO_PLAYING, VIDEO_TIMECHANGE]) if (event) player.on(event, playing);
          if (VIDEO_TIMECHANGE) player.on(VIDEO_TIMECHANGE, (state) => position(state?.videoTime));
          if (VIDEO_END) player.on(VIDEO_END, ended);
          player.setVolume?.(volumeNow.current / 100);
          if (PLAYER_ERROR) player.on(PLAYER_ERROR, () => refuse(REFUSED));
          if (PLAYER_PLAYBACKPERMISSION) {
            player.on(PLAYER_PLAYBACKPERMISSION, (state) => {
              const silenced = state?.playerPlaybackPermissionReason === 'allowedFallbackMuted' && !mutedNow.current;
              if (!cancelled && (state?.playerIsPlaybackAllowed === false || silenced)) setNeedsTap(true);
            });
          }
          player.play();
        })
        .catch(() => {
          if (!cancelled) setEmbed(true);
        });
      return () => {
        cancelled = true;
        window.clearTimeout(stopTimer.current);
        try {
          dm.current?.destroy();
        } catch {
          // Le lecteur peut déjà être détruit.
        }
        dm.current = null;
        host.replaceChildren();
      };
    }

    const player = ouvrirYouTube(
      holder,
      { videoId, debut: media.startSec, muet: mutedNow.current },
      {
        pret: () => player.volume(volumeNow.current),
        joue: playing,
        fini: ended,
        refuse: (code) => refuse(code ? `${REFUSED} Code YouTube : ${code}.` : REFUSED, code),
        position,
      },
    );
    yt.current = player;
    // Un navigateur peut refuser la lecture avec son sans geste : on propose alors le bouton de reprise.
    const reprise = window.setTimeout(() => {
      if (!cancelled && !announced) setNeedsTap(true);
    }, YOUTUBE_REPRISE_MS);
    return () => {
      cancelled = true;
      window.clearTimeout(reprise);
      window.clearTimeout(stopTimer.current);
      player.detruire();
      yt.current = null;
      holder.remove();
    };
    // Une nouvelle clé = un nouvel extrait (ou un rejeu demandé par l’hôte).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  function pauseAll() {
    mediaEl.current?.pause();
    yt.current?.pause();
    dm.current?.pause();
  }

  // Le son change en cours de route (rejeu de la voix) : même vidéo, reprise au début de l’extrait.
  useEffect(() => {
    mutedNow.current = muted;
    if (wasMuted.current === muted) return;
    wasMuted.current = muted;
    if (!media) return;
    const el = mediaEl.current;
    if (el) {
      el.muted = muted;
      el.currentTime = media.startSec;
      void el.play().catch(() => undefined);
    }
    if (yt.current) {
      yt.current.muet(muted);
      yt.current.aller(media.startSec);
      yt.current.lire();
    }
    if (dm.current) {
      dm.current.setMute(muted);
      dm.current.seek(media.startSec);
      dm.current.play();
    }
    window.clearTimeout(stopTimer.current);
    stopTimer.current = window.setTimeout(pauseAll, media.durationSec * 1000);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [muted]);

  useEffect(() => {
    if (mediaEl.current) mediaEl.current.volume = volume / 100;
    yt.current?.volume(volume);
    dm.current?.setVolume?.(volume / 100);
  }, [volume]);

  // Révélation : l’extrait s’arrête.
  useEffect(() => {
    if (active) return;
    window.clearTimeout(stopTimer.current);
    pauseAll();
  }, [active]);

  const assetSrc = useMediaUrl(
    media?.source.type === 'asset' ? (media.source.url ?? `/api/assets/${media.source.assetId}`) : null,
  );

  if (!media) {
    return <div className="mq-stage mq-stage-empty" aria-hidden="true" />;
  }

  // Image à l’écran pour un film ou une vidéo ; visuel sonore pour une chanson ou un fichier audio.
  const showsPicture =
    picture ?? (media?.source.type === 'asset' ? media.source.mediaKind === 'video' : kind !== 'musique');
  const visual = showsPicture ? 'video' : 'sound';

  return (
    <div className={`mq-stage is-${visual}`} data-kind={kind}>
      {visual === 'video' && media.source.type === 'asset' && (
        <video
          key={key}
          ref={(el) => {
            mediaEl.current = el;
          }}
          className="mq-media"
          src={assetSrc || undefined}
          playsInline
          preload="auto"
        />
      )}
      {visual === 'sound' && media.source.type === 'asset' && (
        <audio
          key={key}
          ref={(el) => {
            mediaEl.current = el;
          }}
          src={assetSrc || undefined}
          preload="auto"
        />
      )}
      {isWeb && (
        <div
          className={visual === 'video' ? 'mq-yt' : 'mq-yt is-hidden'}
          ref={ytHost}
          aria-hidden={visual !== 'video'}
        />
      )}
      {visual === 'sound' && (
        <div className={`mq-sound ${active ? 'is-playing' : ''}`} aria-hidden="true">
          <span className="mq-note">?</span>
          <span className="mq-bars">
            {Array.from({ length: 12 }, (_, i) => (
              <i key={i} style={{ animationDelay: `${(i % 6) * 0.11}s` }} />
            ))}
          </span>
        </div>
      )}
      {embed && media.source.type !== 'asset' && (
        <iframe
          key={key}
          className="mq-yt-embed"
          title="Extrait Dailymotion"
          src={dailymotionEmbedUrl(media.source.videoId, media.startSec, muted)}
          allow="autoplay; encrypted-media; picture-in-picture"
          onLoad={() => window.setTimeout(() => callbacks.current.onPlaying?.(media.key, false), EMBED_START_MS)}
          style={{
            position: 'absolute',
            inset: 0,
            width: '100%',
            height: '100%',
            border: 0,
            visibility: visual === 'video' ? 'visible' : 'hidden',
          }}
        />
      )}
      {visual === 'video' && isYouTube && <div className="mq-yt-cover" aria-hidden="true" />}
      {needsTap && !error && (
        <button
          type="button"
          className="btn primary mq-tap"
          onClick={() => {
            setNeedsTap(false);
            const el = mediaEl.current;
            if (el) void el.play();
            yt.current?.lire();
            dm.current?.setMute(muted);
            dm.current?.play();
          }}
        >
          Lancer l’extrait
        </button>
      )}
      {error && (
        <p className="mq-error" role="alert">
          {error}
        </p>
      )}
      {active && replayable && (
        <button type="button" className="link-btn mq-replay" onClick={() => setReplay((n) => n + 1)}>
          Rejouer l’extrait
        </button>
      )}
    </div>
  );
}
