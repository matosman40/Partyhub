import { useEffect, useRef, useState, type FormEvent } from 'react';
import { api } from '../api.js';

/** Demande en cours : une seule fenêtre à la fois. */
let ouvrir: ((fini: (ok: boolean) => void) => void) | null = null;

/** Demande le mot de passe d’hôte. Répond vrai quand le serveur a admis cet appareil. */
export function demanderMotDePasseHote(): Promise<boolean> {
  return new Promise((fini) => (ouvrir ? ouvrir(fini) : fini(false)));
}

/** Fenêtre affichée quand on crée une partie loin de la maison. L’appareil est ensuite retenu trente jours. */
export function MotDePasseHote() {
  const [fini, setFini] = useState<((ok: boolean) => void) | null>(null);
  const [motDePasse, setMotDePasse] = useState('');
  const [erreur, setErreur] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);
  const champ = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    ouvrir = (suite) => {
      setMotDePasse('');
      setErreur(null);
      setFini(() => suite);
    };
    return () => {
      ouvrir = null;
    };
  }, []);
  useEffect(() => {
    if (fini) champ.current?.focus();
  }, [fini]);
  if (!fini) return null;

  const fermer = (ok: boolean) => {
    fini(ok);
    setFini(null);
  };
  async function valider(e: FormEvent) {
    e.preventDefault();
    setOccupe(true);
    setErreur(null);
    try {
      await api('/api/hote-distance', { method: 'POST', body: JSON.stringify({ motDePasse }) });
      fermer(true);
    } catch (err) {
      setErreur((err as Error).message);
    }
    setOccupe(false);
  }
  return (
    <div className="mdp-hote" role="dialog" aria-modal="true" aria-labelledby="mdp-hote-titre">
      <form className="card stack" onSubmit={(e) => void valider(e)}>
        <h2 id="mdp-hote-titre">Créer une partie à distance</h2>
        <p className="muted small">
          Le mot de passe d’hôte se choisit dans Administration → Système → Invités à distance.
        </p>
        <label className="field">
          <span>Mot de passe d’hôte</span>
          <input
            ref={champ}
            type="password"
            autoComplete="current-password"
            value={motDePasse}
            onChange={(e) => setMotDePasse(e.target.value)}
          />
        </label>
        {erreur && (
          <p className="error" role="alert">
            {erreur}
          </p>
        )}
        <button type="submit" className="btn primary" disabled={occupe || !motDePasse}>
          Créer la partie
        </button>
        <button type="button" className="link-btn" onClick={() => fermer(false)}>
          Annuler
        </button>
      </form>
    </div>
  );
}
