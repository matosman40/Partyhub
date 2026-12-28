import type { ScoreEntry } from '@partyhub/shared';
import type { Avis, EpreuveId } from '../mesures.js';
import type { EthylotestPhase } from '../module.js';

export interface EthylotestPublic {
  phase: EthylotestPhase;
  epreuve: EpreuveId;
  icon: string;
  title: string;
  rule: string;
  index: number;
  total: number;
  joueurs: Array<{ id: string; name: string; fini: boolean }>;
  lecteur: { id: string; name: string } | null;
  phrase: string;
  notes: Array<{ name: string; note: number | null }>;
  pending: string[];
  resultats: Array<{ name: string; rank: number; note: number | null; courbe: number[]; diagnostic: string }>;
  startedAt: number;
  endsAt: number;
  durationMs: number;
  ranking: ScoreEntry[];
}

export interface EthylotestPrivate {
  points: number;
  rank: number | null;
  fait: boolean;
  note: number | null;
  avis: Avis | null;
  lecteur: boolean;
}
