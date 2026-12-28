import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Objet } from '@partyhub/games/client';

/**
 * Invitation à distance. Le même lien sert à tout : l’hôte l’envoie depuis son téléphone, puis chaque invité l’ouvre
 * sur son téléphone pour jouer et sur un second écran pour voir la partie.
 */
export function InvitePage() {
  const { code = '' } = useParams();
  const [copied, setCopied] = useState<string | null>(null);
  const url = `${window.location.origin}/invite/${code}`;

  async function send() {
    const text = `Rejoins notre partie PartyHub (salle ${code}). Ouvre ce lien sur ton téléphone pour jouer, et sur un ordinateur pour voir l’écran.`;
    try {
      if (typeof navigator.share === 'function') {
        await navigator.share({ title: 'PartyHub', text, url });
        return;
      }
      await navigator.clipboard.writeText(`${text}\n${url}`);
      setCopied('Lien copié. Collez-le dans un message.');
    } catch (err) {
      // Fermer la fenêtre de partage n’est pas une erreur.
      if ((err as Error).name !== 'AbortError') setCopied(`Copiez ce lien : ${url}`);
    }
  }

  return (
    <main className="page center invite">
      <p className="invite-icone" aria-hidden="true">
        <Objet e="🥂" />
      </p>
      <h1>Partie à distance</h1>
      <p className="muted">Salle {code}</p>
      <Link className="btn primary big" to={`/j/${code}`}>
        Jouer avec ce téléphone
      </Link>
      <Link className="btn big" to={`/spectate/${code}`}>
        Voir l’écran de la partie
      </Link>
      <p className="muted small">
        Ouvrez ce lien deux fois : sur votre téléphone pour jouer, et sur un ordinateur ou une tablette pour voir
        l’écran.
      </p>
      <button type="button" className="btn" onClick={() => void send()}>
        Envoyer le lien à un ami
      </button>
      {copied && (
        <p className="notice" role="status">
          {copied}
        </p>
      )}
    </main>
  );
}
