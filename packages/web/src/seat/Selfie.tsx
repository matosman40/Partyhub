import { useEffect, useRef, useState } from 'react';
import { canUseMedia, readMediaPrefs, requestCamera } from '@partyhub/games/client';

const COTE = 420;

export const selfieKey = (seatId: string) => `ph:selfie:${seatId}`;

/** Selfie gardé sur ce téléphone pour la soirée : une nouvelle salle le retrouve sans reposer. */
export function selfieGarde(seatId: string): string | null {
  try {
    return sessionStorage.getItem(selfieKey(seatId));
  } catch {
    return null;
  }
}

function garder(seatId: string, image: string | null): void {
  try {
    if (image) sessionStorage.setItem(selfieKey(seatId), image);
    else sessionStorage.removeItem(selfieKey(seatId));
  } catch {
    /* la photo vaut alors pour cette salle seulement */
  }
}

/** Carré central de la caméra, en miroir comme dans l’aperçu, réduit en JPEG. */
function cadrer(video: HTMLVideoElement): string | null {
  const { videoWidth: w, videoHeight: h } = video;
  const canvas = document.createElement('canvas');
  canvas.width = COTE;
  canvas.height = COTE;
  const c = canvas.getContext('2d');
  if (!c || !w || !h) return null;
  const s = Math.min(w, h);
  c.translate(COTE, 0);
  c.scale(-1, 1);
  c.drawImage(video, (w - s) / 2, (h - s) / 2, s, s, 0, 0, COTE, COTE);
  return canvas.toDataURL('image/jpeg', 0.82);
}

type Etape = 'repos' | 'camera' | 'apercu';

/**
 * Selfie du joueur : pris par lui, dans le salon. Il remplace son avatar sur la TV et sur les téléphones de la salle.
 * La caméra ne s’ouvre qu’à son appui, et s’éteint dès la photo prise.
 */
export function Selfie({
  seatId,
  actuel,
  onSend,
  onGarder,
}: {
  seatId: string;
  /** Vrai quand la salle montre déjà un selfie de ce joueur. */
  actuel: boolean;
  onSend: (image: string | null) => Promise<string | null>;
  /** Garde la photo dans le profil, montrée aux prochaines soirées. Absent : pas de profil. */
  onGarder?: (image: string) => Promise<string | null>;
}) {
  const [conserver, setConserver] = useState(false);
  const [etape, setEtape] = useState<Etape>('repos');
  const [image, setImage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const video = useRef<HTMLVideoElement | null>(null);
  const flux = useRef<MediaStream | null>(null);

  function eteindre() {
    flux.current?.getTracks().forEach((track) => track.stop());
    flux.current = null;
  }
  useEffect(() => eteindre, []);
  const cadre = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (etape !== 'repos') cadre.current?.scrollIntoView({ block: 'center' });
  }, [etape]);
  useEffect(() => {
    if (etape === 'camera' && video.current && flux.current) {
      video.current.srcObject = flux.current;
      void video.current.play().catch(() => undefined);
    }
  }, [etape]);

  async function ouvrir() {
    setError(null);
    setBusy(true);
    try {
      eteindre();
      flux.current = await requestCamera(readMediaPrefs(), 'user');
      setEtape('camera');
    } catch {
      setError('Caméra refusée ou indisponible. Autorisez-la dans les réglages du navigateur.');
      setEtape('repos');
    } finally {
      setBusy(false);
    }
  }

  function prendre() {
    const photo = video.current ? cadrer(video.current) : null;
    if (!photo) {
      setError('La caméra démarre encore. Réessayez.');
      return;
    }
    eteindre();
    setError(null);
    setImage(photo);
    setEtape('apercu');
  }

  async function envoyer(photo: string | null) {
    setBusy(true);
    const refus = await onSend(photo);
    setBusy(false);
    setError(refus);
    if (refus) return;
    garder(seatId, photo);
    if (photo && conserver && onGarder) {
      const echec = await onGarder(photo);
      if (echec) setError(echec);
    }
    setImage(null);
    setEtape('repos');
  }

  if (!canUseMedia()) return null;

  if (etape === 'repos') {
    return (
      <section className={`selfie${actuel ? ' is-fait' : ''}`}>
        <button type="button" className="selfie-ouvrir" disabled={busy} onClick={() => void ouvrir()}>
          <span aria-hidden="true">📸</span>
          <span>
            <strong>{actuel ? 'Refaire ma photo' : 'Ma tête sur la TV'}</strong>
            {actuel ? 'Votre photo est affichée sur la TV.' : 'Un selfie remplace votre avatar dans tous les jeux.'}
          </span>
        </button>
        {actuel && (
          <button type="button" className="link-btn" disabled={busy} onClick={() => void envoyer(null)}>
            Retirer ma photo
          </button>
        )}
        {error && (
          <p className="error small" role="alert">
            {error}
          </p>
        )}
      </section>
    );
  }

  return (
    <section ref={cadre} className="selfie is-ouvert" aria-label="Prendre ma photo">
      <div className="selfie-cadre">
        {etape === 'camera' ? (
          <video ref={video} playsInline muted autoPlay />
        ) : (
          <img src={image ?? ''} alt="Votre photo" />
        )}
      </div>
      {etape === 'camera' ? (
        <>
          <p>Votre pire tête, de préférence.</p>
          <button type="button" className="selfie-declencheur" aria-label="Prendre la photo" onClick={prendre} />
          <button
            type="button"
            className="link-btn"
            onClick={() => {
              eteindre();
              setEtape('repos');
            }}
          >
            Annuler
          </button>
        </>
      ) : (
        <>
          <p>
            {conserver
              ? 'Elle s’affichera sur la TV, ce soir et aux prochaines soirées.'
              : 'Elle s’affichera sur la TV, et disparaîtra avec la salle.'}
          </p>
          {onGarder && (
            <label className="check">
              <input type="checkbox" checked={conserver} onChange={(e) => setConserver(e.target.checked)} />
              <span>Garder pour les prochaines soirées</span>
            </label>
          )}
          <div className="tl-deux">
            <button type="button" className="tl-gros is-non" disabled={busy} onClick={() => void ouvrir()}>
              Refaire
            </button>
            <button type="button" className="tl-gros" disabled={busy} onClick={() => void envoyer(image)}>
              {busy ? 'Envoi…' : 'Parfait !'}
            </button>
          </div>
        </>
      )}
      {error && (
        <p className="error small" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
