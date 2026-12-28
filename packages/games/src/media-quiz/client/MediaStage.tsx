import { useEffect, useRef, useState } from 'react';
import type { MediaKind } from '@partyhub/shared';
import { soundOutput } from '../../client/audio.js';
import { useMediaUrl } from '../../client/media-relay.js';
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
  /** L’extrait joue vraiment (après une publicité éventuelle). Reçoit la clé du média. */
  onPlaying?: (key: number) => void;
  /** Le service de vidéo refuse l’extrait. Reçoit la clé du média. */
  onRefused?: (key: number) => void;
}

/* ---------- API YouTube (une seule fois par page) ---------- */

export interface YouTubePlayer {
  seekTo(seconds: number, allowSeekAhead: boolean): void;
  playVideo(): void;
  pauseVideo(): void;
  mute(): void;
  unMute(): void;
  destroy(): void;
  getPlayerState(): number;
}

export interface YouTubeNamespace {
  Player: new (
    element: HTMLElement,
    options: {
      videoId: string;
      width?: string | number;
      height?: string | number;
      playerVars?: Record<string, string | number>;
      events?: { onReady?: () => void; onError?: () => void; onStateChange?: (e: { data: number }) => void };
    },
  ) => YouTubePlayer;
}

declare global {
  interface Window {
    YT?: YouTubeNamespace;
    onYouTubeIframeAPIReady?: () => void;
  }
}

let youtubeApi: Promise<YouTubeNamespace> | null = null;

/** Charge l’API du lecteur YouTube une seule fois, à la demande. */
export function loadYouTubeApi(): Promise<YouTubeNamespace> {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  if (!youtubeApi) {
    youtubeApi = new Promise((resolve, reject) => {
      const previous = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = () => {
        previous?.();
        if (window.YT) resolve(window.YT);
      };
      const script = document.createElement('script');
      script.src = 'https://www.youtube.com/iframe_api';
      script.async = true;
      script.onerror = () => {
        youtubeApi = null;
        reject(new Error('API YouTube injoignable'));
      };
      document.head.appendChild(script);
    });
  }
  return youtubeApi;
}

/* ---------- Lecteur ---------- */

const PLAYING = 1;
const YT_UNSTARTED = -1;
const YT_PAUSED = 2;
const YT_CUED = 5;

/**
 * Adresse d’un cadre YouTube sans script. Sert quand le script du lecteur ne peut pas se charger (vue de jeu, où
 * la politique n’autorise que les cadres) : l’extrait joue alors dans le cadre, sans contrôle fin.
 */
function embedUrl(videoId: string, startSec: number, muted: boolean): string {
  const params = new URLSearchParams({
    start: String(Math.max(0, Math.floor(startSec))),
    autoplay: '1',
    mute: muted ? '1' : '0',
    controls: '0',
    rel: '0',
    modestbranding: '1',
    playsinline: '1',
  });
  return `https://www.youtube-nocookie.com/embed/${encodeURIComponent(videoId)}?${params.toString()}`;
}

const REFUSED = 'Cette vidéo ne peut pas être lue (privée, supprimée ou non autorisée).';
/** Sans script, le lecteur ne dit pas quand il joue : on compte ce délai après l’affichage du cadre. */
const EMBED_START_MS = 3000;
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
}: MediaStageProps) {
  const [error, setError] = useState<string | null>(null);
  const [needsTap, setNeedsTap] = useState(false);
  const [replay, setReplay] = useState(0);
  /** Le script du lecteur n’a pas pu se charger : l’extrait passe dans un cadre simple, sans contrôle fin. */
  const [embed, setEmbed] = useState(false);
  const mediaEl = useRef<HTMLAudioElement | HTMLVideoElement | null>(null);
  const ytHost = useRef<HTMLDivElement | null>(null);
  const yt = useRef<YouTubePlayer | null>(null);
  const dm = useRef<DailymotionPlayer | null>(null);
  const stopTimer = useRef<number | undefined>(undefined);
  const callbacks = useRef({ onPlaying, onRefused });
  callbacks.current = { onPlaying, onRefused };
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
      callbacks.current.onPlaying?.(media.key);
    };
    const refuse = (message: string) => {
      if (cancelled) return;
      setNeedsTap(false);
      setError(message);
      callbacks.current.onRefused?.(media.key);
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
      if (voixBaissee) baisserVoix(el);
      el.addEventListener('playing', playing);
      el.addEventListener('error', onFail);
      if (el.error) onFail();
      if (el.readyState >= 1) onReady();
      else el.addEventListener('loadedmetadata', onReady, { once: true });
      return () => {
        cancelled = true;
        window.clearTimeout(stopTimer.current);
        el.removeEventListener('loadedmetadata', onReady);
        el.removeEventListener('playing', playing);
        el.removeEventListener('error', onFail);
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
          const { VIDEO_PLAYING, VIDEO_TIMECHANGE, PLAYER_ERROR, PLAYER_PLAYBACKPERMISSION } = api.events;
          // Une publicité envoie ses propres événements : ceux-ci ne concernent que la chanson.
          for (const event of [VIDEO_PLAYING, VIDEO_TIMECHANGE]) if (event) player.on(event, playing);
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

    loadYouTubeApi()
      .then((YT) => {
        if (cancelled) return;
        yt.current = new YT.Player(holder, {
          videoId,
          width: '100%',
          height: '100%',
          playerVars: {
            start: media.startSec,
            controls: 0,
            playsinline: 1,
            rel: 0,
            modestbranding: 1,
            iv_load_policy: 3,
            disablekb: 1,
          },
          events: {
            onReady: () => {
              if (mutedNow.current) yt.current?.mute();
              else yt.current?.unMute();
              yt.current?.seekTo(media.startSec, true);
              yt.current?.playVideo();
              scheduleStop();
              // Un navigateur peut refuser la lecture avec son sans geste : on propose alors le bouton de reprise.
              window.setTimeout(() => {
                if (cancelled || !yt.current) return;
                const state = yt.current.getPlayerState();
                if (state === YT_UNSTARTED || state === YT_PAUSED || state === YT_CUED) setNeedsTap(true);
              }, 1500);
            },
            onStateChange: (e) => {
              if (e.data === PLAYING) playing();
            },
            onError: () => refuse(REFUSED),
          },
        });
      })
      .catch(() => {
        // Script bloqué ou injoignable : on lit l’extrait dans un cadre YouTube simple.
        if (!cancelled) setEmbed(true);
      });

    return () => {
      cancelled = true;
      window.clearTimeout(stopTimer.current);
      try {
        yt.current?.destroy();
      } catch {
        // Le lecteur peut déjà être détruit.
      }
      yt.current = null;
      holder.remove();
    };
    // Une nouvelle clé = un nouvel extrait (ou un rejeu demandé par l’hôte).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  function pauseAll() {
    mediaEl.current?.pause();
    yt.current?.pauseVideo();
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
      if (muted) yt.current.mute();
      else yt.current.unMute();
      yt.current.seekTo(media.startSec, true);
      yt.current.playVideo();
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
          title={isYouTube ? 'Extrait YouTube' : 'Extrait Dailymotion'}
          src={(isYouTube ? embedUrl : dailymotionEmbedUrl)(media.source.videoId, media.startSec, muted)}
          allow="autoplay; encrypted-media; picture-in-picture"
          onLoad={() => window.setTimeout(() => callbacks.current.onPlaying?.(media.key), EMBED_START_MS)}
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
            yt.current?.playVideo();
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
