/**
 * Contenus venus d’internet, fournis par le serveur (voir packages/server/src/medias-web.ts). Sans fournisseur, sans clé
 * ou sans internet, tout renvoie null : un jeu doit toujours savoir s’en passer.
 */

/** Fichier servi par PartyHub à l’adresse `/api/medias/<id>`. */
export interface ImageWeb {
  id: string;
  /** Un GIF arrive souvent sous forme de vidéo muette, bien plus légère. */
  video: boolean;
  /** À afficher : les services gratuits demandent d’être cités. */
  source: string;
}
export interface SonWeb {
  id: string;
  source: string;
}
export interface FilmWeb {
  titre: string;
  annee: string;
  resume: string;
  image: string | null;
}

export interface MediasWeb {
  /** GIF si Klipy est réglé, sinon une photo libre. */
  image(theme: { gif: string; photo: string }): Promise<ImageWeb | null>;
  gif(theme: string): Promise<ImageWeb | null>;
  son(query: string): Promise<SonWeb | null>;
  film(): Promise<FilmWeb | null>;
}

let fournisseur: MediasWeb | null = null;

/** Le serveur branche ici son accès à internet. */
export function setMediasWeb(next: MediasWeb | null): void {
  fournisseur = next;
}
export const mediasWeb = (): MediasWeb | null => fournisseur;
export const adresseMedia = (id: string): string => `/api/medias/${id}`;
