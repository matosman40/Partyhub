import type { ScoreEntry } from '@partyhub/shared';
import type { PatatePhase, Variante } from '../module.js';

export interface PatatePublic {
  phase: PatatePhase;
  variante: Variante;
  icon: string;
  title: string;
  rule: string;
  manche: number;
  total: number;
  proprio: { id: string; name: string } | null;
  porteur: { id: string; name: string } | null;
  suivant: string | null;
  carte: string;
  prise: number;
  chaleur: 1 | 2 | 3;
  journal: string;
  souffles: number;
  gage: string;
  gageFait: boolean | null;
  endsAt: number;
  durationMs: number;
  ranking: ScoreEntry[];
}

export interface PatatePrivate {
  points: number;
  rank: number | null;
  patate: boolean;
  souffle: boolean;
}
