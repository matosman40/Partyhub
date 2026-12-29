import { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';

/** Le fichier principal porte une empreinte : son nom change à chaque version. */
export function empreinte(html: string): string | null {
  return /\/assets\/index-[\w-]+\.js/.exec(html)?.[0] ?? null;
}

/** Jamais pendant une partie : un rechargement y ferait perdre un dessin ou un enregistrement en cours. */
export function peutProposer(chemin: string): boolean {
  return !/^\/(tv|j|spectate)\//.test(chemin);
}

/** Un onglet resté ouvert garde l’ancienne page après une mise à jour du serveur : on le dit, sans recharger d’office. */
export function NouvelleVersion() {
  const { pathname } = useLocation();
  const [ancienne, setAncienne] = useState(false);
  useEffect(() => {
    const ici = empreinte(document.documentElement.innerHTML);
    if (!ici) return undefined;
    // Pas « / » : hors connexion, le service worker en garde une copie, donc l’ancienne version.
    async function verifier() {
      if (document.visibilityState !== 'visible') return;
      try {
        const la = empreinte(await (await fetch('/profil', { cache: 'no-store' })).text());
        if (la && la !== ici) setAncienne(true);
      } catch {
        /* serveur injoignable : on réessaiera */
      }
    }
    const surRetour = () => void verifier();
    document.addEventListener('visibilitychange', surRetour);
    const horloge = setInterval(surRetour, 5 * 60_000);
    return () => {
      document.removeEventListener('visibilitychange', surRetour);
      clearInterval(horloge);
    };
  }, []);
  if (!ancienne || !peutProposer(pathname)) return null;
  return (
    <div className="nouvelle-version" role="status">
      <span>PartyHub a été mis à jour.</span>
      <button type="button" className="btn primary small" onClick={() => window.location.reload()}>
        Recharger
      </button>
    </div>
  );
}
