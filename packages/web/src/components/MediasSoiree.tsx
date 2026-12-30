import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ANNONCES, isMuted, type MomentAnnonce } from '@partyhub/games/client';
import { GIF_THEMES, type GifEvent, type GifTrouve } from '@partyhub/shared';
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

/**
 * Bouton « GIF » du téléphone : une fenêtre de la taille de l’écran, une recherche ou une humeur, puis on touche le GIF à
 * envoyer. `onSearch` et `onPick` rendent un message en cas d’échec.
 */
export function BoutonGif({
  onSearch,
  onPick,
}: {
  onSearch: (q: string) => Promise<GifTrouve[] | string>;
  onPick: (media: string) => Promise<string | null>;
}) {
  const [ouvert, setOuvert] = useState(false);
  const [avis, setAvis] = useState<string | null>(null);
  const bouton = useRef<HTMLButtonElement | null>(null);
  // Le message d’échec s’efface tout seul : il est posé au-dessus de la barre.
  useEffect(() => {
    if (!avis) return;
    const id = window.setTimeout(() => setAvis(null), 5000);
    return () => window.clearTimeout(id);
  }, [avis]);
  const fermer = () => {
    setOuvert(false);
    bouton.current?.focus({ preventScroll: true });
  };
  return (
    <div className="gif-bar">
      <button
        ref={bouton}
        type="button"
        className="gif-ouvrir"
        aria-haspopup="dialog"
        aria-label="Envoyer un GIF sur la TV"
        onClick={() => {
          setAvis(null);
          setOuvert(true);
        }}
      >
        GIF
      </button>
      {avis && !ouvert && (
        <p className="gif-retour" role="status">
          {avis}
        </p>
      )}
      {ouvert &&
        createPortal(
          <ChoixGif
            onSearch={onSearch}
            onClose={fermer}
            onPick={(media) => {
              fermer();
              void onPick(media).then(setAvis);
            }}
          />,
          document.body,
        )}
    </div>
  );
}

export function ChoixGif({
  onSearch,
  onPick,
  onClose,
}: {
  onSearch: (q: string) => Promise<GifTrouve[] | string>;
  onPick: (media: string) => void;
  onClose: () => void;
}) {
  const [texte, setTexte] = useState('');
  const [resultat, setResultat] = useState<GifTrouve[] | string | null>(null);
  const [cherche, setCherche] = useState(false);
  const tour = useRef(0);
  const fermeture = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    fermeture.current?.focus();
    const clavier = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', clavier);
    // La page ne défile pas derrière la fenêtre.
    const avant = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', clavier);
      document.body.style.overflow = avant;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function chercher(q: string) {
    if (q.trim().length < 2) {
      setResultat('Écrivez au moins deux lettres.');
      return;
    }
    // Une réponse en retard ne remplace pas la recherche suivante.
    const numero = ++tour.current;
    setCherche(true);
    void onSearch(q.trim().slice(0, 40)).then((r) => {
      if (numero !== tour.current) return;
      setCherche(false);
      setResultat(typeof r !== 'string' && r.length === 0 ? 'Aucun GIF trouvé. Essayez un autre mot.' : r);
    });
  }

  return (
    <div className="gif-choix" role="dialog" aria-modal="true" aria-label="Choisir un GIF">
      <form
        className="gif-recherche"
        onSubmit={(e) => {
          e.preventDefault();
          (document.activeElement as HTMLElement | null)?.blur();
          chercher(texte);
        }}
      >
        <input
          type="search"
          enterKeyHint="search"
          aria-label="Chercher un GIF"
          placeholder="Chat qui danse…"
          maxLength={40}
          value={texte}
          onChange={(e) => setTexte(e.target.value)}
        />
        <button type="submit" className="btn small primary">
          Chercher
        </button>
        <button ref={fermeture} type="button" className="btn small" aria-label="Fermer" onClick={onClose}>
          ✕
        </button>
      </form>
      <div className="gif-humeurs" role="group" aria-label="Humeurs">
        {GIF_THEMES.map((t) => (
          <button
            key={t.id}
            type="button"
            className="btn small"
            onClick={() => {
              setTexte('');
              chercher(t.q);
            }}
          >
            <span aria-hidden="true">
              <Glacon e={t.e} />
            </span>{' '}
            {t.label}
          </button>
        ))}
      </div>
      <p className="gif-avis" role="status">
        {cherche
          ? 'Recherche…'
          : typeof resultat === 'string'
            ? resultat
            : resultat
              ? 'Touchez un GIF pour l’envoyer sur la TV.'
              : 'Cherchez un mot, ou touchez une humeur.'}
      </p>
      <div className="gif-resultats" aria-busy={cherche}>
        {Array.isArray(resultat) &&
          resultat.map((g, i) => (
            <button key={g.id} type="button" aria-label={`Envoyer le GIF ${i + 1}`} onClick={() => onPick(g.id)}>
              {g.video ? (
                <video src={`/api/medias/${g.id}`} autoPlay loop muted playsInline tabIndex={-1} />
              ) : (
                <img src={`/api/medias/${g.id}`} alt="" loading="lazy" />
              )}
            </button>
          ))}
      </div>
      <p className="gif-source">KLIPY</p>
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
