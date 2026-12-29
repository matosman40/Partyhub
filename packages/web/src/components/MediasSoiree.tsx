import { useEffect, useRef, useState } from 'react';
import { ANNONCES, isMuted, type MomentAnnonce } from '@partyhub/games/client';
import { GIF_THEMES, type GifEvent } from '@partyhub/shared';
import type { AppSocket } from '../realtime.js';
import { Glacon } from './Glacon.js';

export interface MediasDispo {
  gif: boolean;
  voix: boolean;
}

/** Ce que les clés du serveur permettent. Rien tant que la réponse n’est pas là, ou sans clé. */
export function useMedias(): MediasDispo {
  const [dispo, setDispo] = useState<MediasDispo>({ gif: false, voix: false });
  useEffect(() => {
    let parti = false;
    fetch('/api/medias')
      .then((r) => (r.ok ? r.json() : null))
      .then((d: MediasDispo | null) => {
        if (!parti && d) setDispo({ gif: d.gif === true, voix: d.voix === true });
      })
      .catch(() => undefined);
    return () => {
      parti = true;
    };
  }, []);
  return dispo;
}

/** Bouton « GIF » du téléphone : huit humeurs, un appui, et la TV affiche. */
/** `onPick` rend un message quand le GIF n’est pas parti. */
export function BoutonGif({ onPick }: { onPick: (theme: string) => Promise<string | null> }) {
  const [ouvert, setOuvert] = useState(false);
  const [avis, setAvis] = useState<string | null>(null);
  return (
    <div className="gif-bar">
      <button type="button" className="btn small" aria-expanded={ouvert} onClick={() => setOuvert((o) => !o)}>
        {ouvert ? 'Fermer les GIF' : 'Envoyer un GIF sur la TV'}
      </button>
      {avis && !ouvert && (
        <p className="muted small" role="status">
          {avis}
        </p>
      )}
      {ouvert && (
        <div className="gif-themes" role="group" aria-label="Choisir un GIF">
          {GIF_THEMES.map((t) => (
            <button
              key={t.id}
              type="button"
              className="btn small"
              onClick={() => {
                setOuvert(false);
                setAvis('Le GIF arrive…');
                void onPick(t.id).then(setAvis);
              }}
            >
              <span aria-hidden="true">
                <Glacon e={t.e} />
              </span>{' '}
              {t.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

const GIF_MS = 4600;

/** GIF reçu, posé dans un coin de la TV : il ne cache ni la question ni les boutons. */
export function GifLayer({ socket }: { socket: AppSocket }) {
  const [gif, setGif] = useState<GifEvent | null>(null);
  useEffect(() => {
    let id = 0;
    const recevoir = (g: GifEvent) => {
      setGif(g);
      window.clearTimeout(id);
      id = window.setTimeout(() => setGif(null), GIF_MS);
    };
    socket.on('room:gif', recevoir);
    return () => {
      window.clearTimeout(id);
      socket.off('room:gif', recevoir);
    };
  }, [socket]);
  if (!gif) return null;
  const src = `/api/medias/${gif.media}`;
  return (
    <figure key={gif.id} className="gif-layer">
      {gif.video ? (
        <video src={src} autoPlay loop muted playsInline disablePictureInPicture tabIndex={-1} />
      ) : (
        <img src={src} alt="" />
      )}
      <figcaption>
        <strong>{gif.from}</strong> <span>{gif.source}</span>
      </figcaption>
    </figure>
  );
}

/**
 * Le présentateur parle au départ d’une partie, à un vote sur trois et à la fin. Il se tait quand le son est coupé, et
 * sans clé ElevenLabs.
 */
export function Presentateur({ actif, statut, phase }: { actif: boolean; statut: string; phase: string | null }) {
  const son = useRef<HTMLAudioElement | null>(null);
  const vu = useRef(statut);

  const dire = (moment: MomentAnnonce) => {
    if (!actif || isMuted()) return;
    son.current?.pause();
    const numero = Math.floor(Math.random() * ANNONCES[moment].length);
    son.current = new Audio(`/api/annonces/${moment}/${numero}`);
    void son.current.play().catch(() => undefined);
  };

  useEffect(() => {
    const avant = vu.current;
    vu.current = statut;
    // Une page rechargée en pleine partie ne relance pas l’annonce du départ.
    if (statut === avant) return;
    if (statut === 'in_game') dire('depart');
    if (statut === 'ended') dire('fin');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [statut]);
  useEffect(() => {
    if (statut === 'in_game' && phase === 'vote' && Math.random() < 0.34) dire('vote');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);
  useEffect(() => () => son.current?.pause(), []);
  return null;
}
