import { useEffect, useState } from 'react';

interface InviteInstallation extends Event {
  prompt: () => Promise<unknown>;
}
/** Chrome propose l’installation une seule fois, souvent avant que le bouton existe : on garde sa proposition. */
let invite: InviteInstallation | null = null;
if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    invite = e as InviteInstallation;
    window.dispatchEvent(new Event('ph:installable'));
  });
  window.addEventListener('appinstalled', () => {
    invite = null;
    window.dispatchEvent(new Event('ph:installable'));
  });
}

export type Mode = 'rien' | 'direct' | 'iphone';

/** Ce que le bouton peut faire ici. Une adresse temporaire change à chaque soirée : l’appli y serait morte le lendemain. */
export function modeInstallation(o: {
  ua: string;
  tactile: number;
  installee: boolean;
  hote: string;
  invite: boolean;
}): Mode {
  if (o.installee || o.hote.endsWith('.trycloudflare.com')) return 'rien';
  if (o.invite) return 'direct';
  // Un iPad récent se présente comme un Mac, mais avec un écran tactile.
  const apple = /iPhone|iPad|iPod/.test(o.ua) || (/Macintosh/.test(o.ua) && o.tactile > 1);
  return apple ? 'iphone' : 'rien';
}

/** « Mettre PartyHub sur mon écran d’accueil » : installation directe sur Android, mode d’emploi sur iPhone. */
export function InstallerAppli() {
  const [, rafraichir] = useState(0);
  const [ouvert, setOuvert] = useState(false);
  useEffect(() => {
    const vu = () => rafraichir((n) => n + 1);
    window.addEventListener('ph:installable', vu);
    return () => window.removeEventListener('ph:installable', vu);
  }, []);
  const mode = modeInstallation({
    ua: navigator.userAgent,
    tactile: navigator.maxTouchPoints ?? 0,
    installee:
      window.matchMedia?.('(display-mode: standalone)').matches === true ||
      (navigator as Navigator & { standalone?: boolean }).standalone === true,
    hote: window.location.hostname,
    invite: invite !== null,
  });
  if (mode === 'rien') return null;
  return (
    <section className="installer">
      <button
        type="button"
        className="btn"
        aria-expanded={mode === 'iphone' ? ouvert : undefined}
        onClick={() => {
          if (mode === 'iphone') return setOuvert(!ouvert);
          void invite?.prompt();
        }}
      >
        📲 Mettre PartyHub sur mon écran d’accueil
      </button>
      {mode === 'iphone' && ouvert && (
        <>
          <ol>
            <li>
              Touchez <strong>Partager</strong>{' '}
              <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
                <path
                  d="M12 15V3m0 0L8 7m4-4 4 4M7 10H5v11h14V10h-2"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
              , en bas ou en haut de l’écran.
            </li>
            <li>
              Faites défiler, puis touchez <strong>Sur l’écran d’accueil</strong>.
            </li>
            <li>
              Touchez <strong>Ajouter</strong>.
            </li>
          </ol>
          <p className="muted small">
            L’appli ne partage pas la mémoire de Safari. Pour y retrouver votre profil, donnez-lui d’abord un code
            secret dans « Mon profil ». Ensuite, pour jouer, ouvrez l’appli et tapez le code de la salle.
          </p>
        </>
      )}
    </section>
  );
}
