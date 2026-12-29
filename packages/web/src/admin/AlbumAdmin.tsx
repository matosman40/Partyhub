import { useEffect, useState } from 'react';
import { api } from '../api.js';

interface Etat {
  on: boolean;
  souvenirs: number;
  octets: number;
}

/** Ouvre ou ferme l’album de la soirée, et permet de tout effacer. */
export function AlbumAdmin() {
  const [etat, setEtat] = useState<Etat | null>(null);
  const [sur, setSur] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const appeler = (init?: RequestInit) => {
    setError(null);
    api<Etat>('/api/admin/album', init)
      .then(setEtat)
      .catch((e: Error) => setError(e.message));
  };
  useEffect(() => appeler(), []);
  return (
    <>
      <p className="muted small">
        PartyHub garde les photos et les sons envoyés pendant les parties. Chaque joueur doit d’abord dire oui sur son
        téléphone, et peut tout effacer depuis son profil. Tout disparaît au bout de 30 jours.
      </p>
      {etat && (
        <>
          <label className="check">
            <input
              type="checkbox"
              checked={etat.on}
              onChange={(e) => appeler({ method: 'PUT', body: JSON.stringify({ on: e.target.checked }) })}
            />
            <span>Proposer l’album aux joueurs</span>
          </label>
          <p className="small" role="status">
            {etat.souvenirs} souvenir{etat.souvenirs > 1 ? 's' : ''} ·{' '}
            {(etat.octets / 1_048_576).toFixed(1).replace('.', ',')} Mo
          </p>
          {etat.souvenirs > 0 && (
            <button
              type="button"
              className="btn danger small"
              onClick={() => {
                if (!sur) return setSur(true);
                setSur(false);
                appeler({ method: 'DELETE' });
              }}
            >
              {sur ? 'Tout effacer, vraiment ?' : 'Vider l’album'}
            </button>
          )}
        </>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </>
  );
}
