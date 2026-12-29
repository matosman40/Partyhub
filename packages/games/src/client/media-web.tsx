import { useEffect, useRef } from 'react';
import { adresseMedia, type ImageWeb } from '../web/medias.js';
import { isMuted, onMuteChange } from './audio.js';

/** Image ou GIF venu d’internet, servi par PartyHub. Un GIF en vidéo tourne en boucle, sans son. */
export function ImageDuWeb({ image, alt }: { image: ImageWeb; alt: string }) {
  const src = adresseMedia(image.id);
  return (
    <figure className="web-image">
      {image.video ? (
        <video src={src} autoPlay loop muted playsInline disablePictureInPicture tabIndex={-1} aria-label={alt} />
      ) : (
        <img src={src} alt={alt} />
      )}
      <figcaption>{image.source}</figcaption>
    </figure>
  );
}

/** Son venu d’internet, joué sur la TV `fois` fois, avec un silence entre deux écoutes. */
export function SonDuWeb({ src, fois = 1 }: { src: string; fois?: number }) {
  const el = useRef<HTMLAudioElement | null>(null);
  useEffect(() => {
    const a = el.current;
    if (!a) return;
    let reste = fois - 1;
    let id = 0;
    a.muted = isMuted();
    const encore = () => {
      if (reste-- <= 0) return;
      id = window.setTimeout(() => void a.play().catch(() => undefined), 900);
    };
    a.addEventListener('ended', encore);
    void a.play().catch(() => undefined);
    const muet = onMuteChange((v) => {
      a.muted = v;
    });
    return () => {
      window.clearTimeout(id);
      a.removeEventListener('ended', encore);
      muet();
      a.pause();
    };
  }, [src, fois]);
  return <audio ref={el} src={src} preload="auto" />;
}

/** Un son ne dépasse jamais cette durée : certains fichiers d’internet durent une minute. */
const SON_MAX_MS = 4500;

/**
 * Un ou plusieurs sons : tous ensemble, ou l’un après l’autre, à la vitesse voulue. `onJoue` donne le numéro du son en
 * cours dans une suite, ou -1 à la fin.
 */
export function Sons({
  sources,
  ensemble = false,
  vitesse = 1,
  maxMs = SON_MAX_MS,
  onJoue,
}: {
  sources: readonly string[];
  ensemble?: boolean;
  vitesse?: number;
  /** Un son plus long est coupé. */
  maxMs?: number;
  onJoue?: (n: number) => void;
}) {
  const rappel = useRef(onJoue);
  rappel.current = onJoue;
  const cle = sources.join('|');
  useEffect(() => {
    const pistes = cle.split('|').map((src) => {
      const a = new Audio(src);
      a.preload = 'auto';
      a.muted = isMuted();
      a.preservesPitch = false;
      a.playbackRate = vitesse;
      return a;
    });
    let id = 0;
    const jouer = (a: HTMLAudioElement) => void a.play().catch(() => undefined);
    if (ensemble) {
      pistes.forEach(jouer);
      id = window.setTimeout(() => pistes.forEach((a) => a.pause()), maxMs + 2000);
    } else {
      const suivant = (n: number) => {
        window.clearTimeout(id);
        pistes[n - 1]?.pause();
        const a = pistes[n];
        rappel.current?.(a ? n : -1);
        if (!a) return;
        let fini = false;
        const fin = () => {
          if (fini) return;
          fini = true;
          window.clearTimeout(id);
          id = window.setTimeout(() => suivant(n + 1), pistes.length > 1 ? 450 : 0);
        };
        a.addEventListener('ended', fin);
        jouer(a);
        id = window.setTimeout(fin, maxMs);
      };
      suivant(0);
    }
    const muet = onMuteChange((v) => pistes.forEach((a) => (a.muted = v)));
    return () => {
      window.clearTimeout(id);
      muet();
      pistes.forEach((a) => a.pause());
    };
  }, [cle, ensemble, vitesse, maxMs]);
  return null;
}
