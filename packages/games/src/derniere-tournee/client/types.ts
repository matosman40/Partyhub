import type { ScoreEntry } from '@partyhub/shared';
import type { Effet, Kind } from '../module.js';

export interface EnvoiPublic {
  id: string;
  url: string;
  texte: string;
  effet: Effet;
  auteur?: string;
  votes?: number;
  gagnant?: boolean;
}

export type Peine = 'attente' | 'gorgee' | 'eau' | 'gage' | 'passe';

export interface TourneePublic {
  phase: string;
  kind: Kind;
  title: string;
  icon: string;
  rule: string;
  manche: number;
  total: number;
  boisson: boolean;
  line: string;
  endsAt: number;
  durationMs: number;
  prompt: string;
  joueurs: Array<{ id: string; name: string }>;
  couples: string[][];
  photo: string | null;
  feu: { mot: string; go: boolean } | null;
  envois: EnvoiPublic[];
  ecoute: number;
  temps: Array<{ name: string; ms: number | null }>;
  verdict: string;
  gagnant: string | null;
  peines: Array<{ name: string; choix: Peine; gage: string | null }>;
  regle: { text: string; reste: number } | null;
  balance: { par: string; qui: string; no: number } | null;
  album: Array<{ url: string; titre: string; auteur: string }>;
  pending: string[];
  ranking: ScoreEntry[];
}

export interface TourneePrivate {
  points: number;
  rank: number | null;
  reponse: string | null;
  vote: string | null;
  monEnvoi: string | null;
  couple: Array<{ id: string; name: string }> | null;
  main: string[];
  gain: number;
  jeDesigne: boolean;
  peine: { choix: Peine; gage: string } | null;
  soif: boolean;
  balanceFaite: boolean;
}
