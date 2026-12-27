import type { ScoreEntry } from '@partyhub/shared';
import type { Epreuve, MortPhase } from '../module.js';

export interface MortOption {
  id: string;
  text: string;
  truth?: boolean;
  authors?: string[];
  voters?: string[];
}

export interface MortPublic {
  phase: MortPhase;
  kind: Epreuve | 'bilan';
  title: string;
  icon: string;
  rule: string;
  number: number;
  total: number;
  line: string;
  endsAt: number;
  durationMs: number;
  prompt: string | null;
  duel: { index: number; total: number } | null;
  duelists: string[];
  /** Épreuve éclair : elle départage un duel à égalité. */
  eclair: { go: boolean; joueurs: string[]; elimines: string[]; gagnant: string | null } | null;
  candidates: Array<{ id: string; name: string }>;
  options: MortOption[];
  verdict: Array<{ id: string; name: string; voters: string[] }>;
  gage: { name: string; text: string } | null;
  pending: string[];
  ranking: ScoreEntry[];
}

export interface MortPrivate {
  points: number;
  rank: number | null;
  prompt: string | null;
  answer: string | null;
  eclair: { elimine: boolean } | null;
  canVote: boolean;
  ownOption: string | null;
  myVote: string | null;
  gained: number | null;
  gage: string | null;
}
