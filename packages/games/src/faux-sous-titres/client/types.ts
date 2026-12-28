import type { SousTitresPublic } from '../module.js';

export type { SousTitresPublic };

export interface SousTitresPrivate {
  points: number;
  rank: number | null;
  idees: string[][];
  rendu: boolean;
  maVersion: number;
  vote: number | null;
}
