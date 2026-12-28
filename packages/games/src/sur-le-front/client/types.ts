import type { ScoreEntry } from '@partyhub/shared';
import type { FrontPhase } from '../module.js';

export interface FrontPublic {
  phase: FrontPhase;
  acteur: { id: string; name: string } | null;
  consigne: { icon: string; titre: string; texte: string };
  passage: number;
  total: number;
  capteur: boolean;
  saute: boolean;
  trouves: number;
  faits: Array<{ mot: string; ok: boolean }>;
  aide: string | null;
  joueurs: Array<{ id: string; name: string }>;
  endsAt: number;
  durationMs: number;
  ranking: ScoreEntry[];
}

export interface FrontPrivate {
  points: number;
  rank: number | null;
  acteur: boolean;
  mot: string | null;
  n: number;
  aide: string | null;
}
