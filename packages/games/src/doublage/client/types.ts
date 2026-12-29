import type { DoublagePublic } from '../module.js';
import type { Role } from '../scenes.js';

export type { DoublagePublic };
export type Extrait = NonNullable<DoublagePublic['scene']>;
export type Video = NonNullable<DoublagePublic['video']>;
export type RepliqueVue = Extrait['repliques'][number];

export interface DoublagePrivate {
  points: number;
  rank: number | null;
  /** C’est à ce joueur de choisir l’extrait. */
  realisateur: boolean;
  genre: string;
  idees: string[];
  role: Role | null;
  roles: Role[];
  pret: boolean;
  note: number | null;
  jury: boolean;
}

export type Voix = Partial<Record<Role, { dataUrl: string; debut: number }>>;

/** Réplique en cours à la position donnée, avec une petite avance pour laisser le temps de réagir. */
export function repliqueA(repliques: readonly RepliqueVue[], position: number): number {
  return repliques.findIndex((r) => position >= r.debut - 80 && position < r.fin);
}

/** Pas de « ? » ni de « : » tout seul en début de ligne. */
export const insecable = (texte: string): string => texte.replace(/ (?=[?!:;»])/g, '\u00a0').replace(/« /g, '«\u00a0');
