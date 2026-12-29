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
