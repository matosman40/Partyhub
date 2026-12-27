import type { ScoreEntry } from '@partyhub/shared';
import type { DignitePhase, Epreuve } from '../module.js';

export interface DignitePublic {
  phase: DignitePhase;
  epreuve: Epreuve;
  icon: string;
  title: string;
  rule: string;
  manche: number;
  total: number;
  line: string;
  prompt: string;
  choix: { a: string; b: string } | null;
  sujet: { id: string; name: string } | null;
  prix: number | null;
  joueurs: number;
  options: Array<{ id: string; text: string; auteur: string | null; gagnante: boolean }>;
  verdict: string;
  gagnante: string | null;
  gains: Array<{ name: string; points: number }>;
  pending: string[];
  endsAt: number;
  durationMs: number;
  ranking: ScoreEntry[];
}

export interface DignitePrivate {
  points: number;
  rank: number | null;
  jeSuisSujet: boolean;
  reponse: string | null;
  vote: string | null;
  main: string[];
  gain: number;
}
