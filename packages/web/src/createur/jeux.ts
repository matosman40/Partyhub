import type { JeuCree, Scenario } from '@partyhub/shared';
import { api } from '../api.js';
import { authHeaders } from '../profile/session.js';
import { nomDeFichier } from './etapes.js';

const RACINE = '/api/profiles/me/jeux';
const appeler = <T>(chemin: string, method = 'GET', corps?: unknown, plus: RequestInit = {}) =>
  api<T>(`${RACINE}${chemin}`, {
    method,
    headers: authHeaders(),
    ...(corps === undefined ? {} : { body: JSON.stringify(corps) }),
    ...plus,
  });
const de = (id: string) => `/${encodeURIComponent(id)}`;

/** Appels du serveur pour les jeux créés par le profil actif. */
export const mesJeux = {
  lister: () => appeler<{ jeux: JeuCree[] }>('').then((r) => r.jeux),
  voir: (id: string) => appeler<JeuCree>(de(id)),
  creer: (jeu: Scenario) => appeler<JeuCree>('', 'POST', jeu),
  /** `keepalive` : l’envoi se termine même si la page se ferme. */
  enregistrer: (id: string, jeu: Scenario, keepalive = false) =>
    appeler<JeuCree>(de(id), 'PUT', jeu, keepalive ? { keepalive } : {}),
  supprimer: (id: string) => appeler<unknown>(de(id), 'DELETE'),
  publier: (id: string) => appeler<JeuCree>(`${de(id)}/publier`, 'POST', {}),
  retirer: (id: string) => appeler<JeuCree>(`${de(id)}/retirer`, 'POST', {}),
  dupliquer: (id: string) => appeler<JeuCree>(`${de(id)}/dupliquer`, 'POST', {}),
  importer: (contenu: unknown) => appeler<JeuCree>('/import', 'POST', contenu),
  exporter: (id: string) => appeler<unknown>(`${de(id)}/export`),
};

/** Télécharge le jeu dans un fichier que son créateur garde, ou donne à quelqu’un. */
export async function telecharger(jeu: JeuCree): Promise<void> {
  const contenu = JSON.stringify(await mesJeux.exporter(jeu.id), null, 2);
  const url = URL.createObjectURL(new Blob([contenu], { type: 'application/json' }));
  const lien = document.createElement('a');
  lien.href = url;
  lien.download = nomDeFichier(jeu.jeu.nom);
  document.body.append(lien);
  lien.click();
  lien.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** Lit un fichier choisi par le joueur. Le serveur vérifie ensuite son contenu. */
export async function lireFichier(fichier: File): Promise<unknown> {
  if (fichier.size > 200_000) throw new Error('Ce fichier est trop gros pour un jeu PartyHub.');
  try {
    return JSON.parse(await fichier.text()) as unknown;
  } catch {
    throw new Error('Ce fichier n’est pas un jeu exporté par PartyHub.');
  }
}
