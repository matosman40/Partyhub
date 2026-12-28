import { useEffect, useState } from 'react';
import type { TunnelView } from '@partyhub/shared';
import { api } from '../api.js';

const ETAT: Record<TunnelView['state'], string> = {
  off: 'Fermé',
  starting: 'Ouverture en cours',
  on: 'Ouvert',
  error: 'En panne',
};

/** Autorise les invités à distance. L’ouverture se fait ensuite depuis l’écran d’une salle. */
export function TunnelAdmin() {
  const [view, setView] = useState<TunnelView | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api<TunnelView>('/api/admin/tunnel')
      .then(setView)
      .catch((e: Error) => setError(e.message));
  }, []);

  async function save(allowed: boolean) {
    setError(null);
    try {
      setView(await api<TunnelView>('/api/admin/tunnel', { method: 'PUT', body: JSON.stringify({ allowed }) }));
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <div className="stack">
      <p className="muted small">
        Des amis peuvent jouer sans être chez vous. Une fois l’autorisation donnée, touchez « Inviter à distance » dans
        le salon de la TV : une adresse internet temporaire s’ouvre, par Cloudflare.
      </p>
      <ul className="muted small">
        <li>
          L’adresse change à chaque ouverture. Toute personne qui la connaît peut rejoindre une salle avec son code.
        </li>
        <li>L’administration, le magasin et la création de salles restent réservés à votre réseau.</li>
        <li>Elle se ferme seule après 30 minutes sans salle, ou au bout de 8 heures.</li>
      </ul>
      {view && !view.available && (
        <p className="notice">Cette installation ne contient pas l’outil de Cloudflare. Mettez l’image à jour.</p>
      )}
      {view && (
        <>
          <label className="check">
            <input
              type="checkbox"
              checked={view.allowed}
              disabled={!view.available && !view.allowed}
              onChange={(e) => void save(e.target.checked)}
            />
            <span>Autoriser les invités à distance</span>
          </label>
          <p className="small" role="status">
            État : {ETAT[view.state]}
            {view.url ? ` · ${view.url}` : ''}
          </p>
        </>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
