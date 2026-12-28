import type { Couleur } from '../regles.js';

export type EnigmeId = 'noir' | 'bougies' | 'gardien' | 'offrandes' | 'coffre' | 'porte';

/** Vue de l’énigme en cours. Seuls les champs de cette énigme sont remplis. */
export interface CaveScene {
  lampes?: Array<{ id: string; name: string; x: number; y: number }>;
  vus?: Array<{ i: number; x: number; y: number; valeur: string; symbole: string }>;
  bougies?: Array<{ nom: string; allumee: boolean; souffleur: string }>;
  passe?: boolean;
  gardienFin?: number;
  tentation?: string;
  prets?: string[];
  attendus?: string[];
  cadres?: Array<{
    rempli: boolean;
    couleur: Couleur | null;
    url: string | null;
    auteur: string | null;
    devin: string;
  }>;
  cadran?: number;
  rang?: number;
  crans?: number;
  tourneur?: string;
  devinette?: string;
  longueur?: number;
  mot?: string | null;
  crient?: string[];
}

export interface CavePublic {
  phase: 'ready' | 'intro' | 'enigme' | 'ouvert' | 'final';
  enigme: EnigmeId;
  titre: string;
  consigne: string;
  icone: string;
  etape: number;
  total: number;
  endsAt: number;
  dureeMs: number;
  resteFige: number;
  message: { no: number; ton: 'bien' | 'mal' | 'odile'; texte: string };
  indices: string[];
  indicesPris: number;
  scene: CaveScene;
  joueurs: Array<{ name: string; present: boolean }>;
  final: {
    gagne: boolean;
    dureeMs: number;
    portes: number;
    album: Array<{ url: string; auteur: string; couleur: Couleur }>;
    boulet: { name: string; bourdes: number } | null;
  } | null;
}

export interface CavePrivate {
  points: number;
  rank: number | null;
  gagne: boolean;
  pistes?: string[];
  bougies?: Array<{ i: number; nom: string; allumee: boolean }>;
  histoires?: string[];
  pret?: boolean;
  devinettes?: string[];
  tourne?: boolean;
  chaleur?: number | null;
  lettres?: string[];
  crie?: boolean;
}
