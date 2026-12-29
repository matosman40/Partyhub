import type { Role } from '../../doublage/scenes.js';
import type { VoMassacreePublic } from '../module.js';

export type { VoMassacreePublic };

export interface VoMassacreePrivate {
  points: number;
  rank: number | null;
  equipe: number;
  aEcrire: Array<{ numero: number; qui: string; secondes: number; idees: string[] }>;
  rendu: boolean;
  partition: {
    role: Role;
    rang: number;
    auteurs: string[];
    lignes: Array<{ moi: boolean; qui: string; texte: string; secondes: number }>;
  } | null;
  pret: boolean;
  role: Role | null;
  aNoter: { textes: boolean[]; voix: boolean[] } | null;
}
