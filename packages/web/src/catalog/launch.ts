import { api } from '../api.js';
import { demanderMotDePasseHote } from '../components/MotDePasseHote.js';
import { rememberRecent } from './recentGames.js';
import { rememberMyRoom } from '../seat/my-rooms.js';

/**
 * Crée une salle pour ce jeu (ou une partie d’essai seul), note le jeu comme joué récemment
 * et renvoie le code de la salle. Utilisé par l’accueil et par la fiche du jeu.
 */
export async function launchGame(
  gameId: string,
  practice: boolean,
  evening = false,
  programme?: readonly string[],
): Promise<string> {
  const creer = () =>
    api<{ code: string; hostToken: string }>('/api/rooms', {
      method: 'POST',
      body: JSON.stringify({ gameId, practice, ...(evening ? { evening } : {}), ...(programme ? { programme } : {}) }),
    });
  const room = await creer().catch(async (err: Error & { status?: number }) => {
    // Loin de la maison : le serveur demande le mot de passe d’hôte, une fois par appareil.
    if (err.status !== 401) throw err;
    if (!(await demanderMotDePasseHote())) throw new Error('Partie non créée.', { cause: err });
    return creer();
  });
  // Le jeton d’hôte reste dans cet onglet : il n’est jamais transmis aux joueurs.
  sessionStorage.setItem(`ph:host:${room.code}`, room.hostToken);
  rememberRecent(gameId);
  // Une salle créée pour de vrai reste accessible depuis l’accueil, même sans place prise (hôte sans écran).
  if (!practice) rememberMyRoom(room.code);
  return room.code;
}
