import { z } from 'zod';
import type { GameContext, GameModule, PlayerRef } from '@partyhub/shared';
import { freshDeck, markDrawn } from '../common/deck.js';
import { addPoints, directory, fail, ok, rankEntries, shuffle } from '../common/engine.js';
import {
  cartesRecues,
  ecrireCartes,
  meler,
  nouveauTravailIa,
  travailIa,
  type RecettesIa,
} from '../common/ia-cartes.js';
import raw from './textes.fr.json' with { type: 'json' };

/**
 * Sur le front : un joueur pose son téléphone sur le front, écran vers les autres. Ils lui font deviner le mot affiché.
 * Il penche le téléphone vers le sol quand il a trouvé, vers le plafond pour passer. Le téléphone reconnaît le geste ;
 * sans capteur, des boutons apparaissent sur les autres téléphones.
 *
 * Le mot n’est jamais dans la vue publique : le devineur peut voir la TV.
 */

const DATA = z
  .object({
    mots: z.array(z.string().min(1)).min(1),
    consignes: z.array(z.object({ icon: z.string(), titre: z.string(), texte: z.string() })).min(1),
  })
  .parse(raw);
const DECK = 'sur-le-front';

const RECETTES: RecettesIa = {
  mots: {
    quoi: 'Situation, personnage ou objet honteux, à faire deviner en mimant ou en parlant. Groupe nominal ou infinitif de trois à huit mots, très visuel.',
    exemples: DATA.mots,
    combien: 40,
    max: 60,
  },
};

export const frontSettingsSchema = z.object({
  tours: z.number().int().min(1).max(4).default(2),
  secondes: z.number().int().min(30).max(120).default(60),
});
export type FrontSettings = z.infer<typeof frontSettingsSchema>;

/** `pret` : le devineur s’installe. `pose` : décompte, téléphone sur le front. `jeu` : les mots défilent. */
export type FrontPhase = 'ready' | 'pret' | 'pose' | 'jeu' | 'bilan' | 'final';

const TIMER = 'suite';
const PRET_MS = 45_000;
const POSE_MS = 5000;
const BILAN_MS = 14_000;
export const POINTS_MOT = 100;
export const POINTS_AIDE = 100;

export interface FrontState {
  phase: FrontPhase;
  settings: FrontSettings;
  players: Record<string, string>;
  points: Record<string, number>;
  /** Passages à venir : chacun joue une fois par tour. */
  file: string[];
  passage: number;
  total: number;
  acteur: string;
  consigne: number;
  mots: string[];
  /** Numéro du mot affiché : une réponse qui en vise un autre arrive en retard, et ne compte pas. */
  numero: number;
  faits: Array<{ mot: string; ok: boolean }>;
  /** Faux : le téléphone du devineur ne sent pas le mouvement, les autres valident pour lui. */
  capteur: boolean;
  aide: string;
  saute: boolean;
  endsAt: number;
  dureeMs: number;
  /** Cartes de l’IA : travail en cours, puis vrai quand elle en a fourni. */
  iaJob: string | null;
  ia: boolean;
}

const pretSchema = z.object({ capteur: z.boolean() });
const motSchema = z.object({ n: z.number().int().min(0), ok: z.boolean() });
const aideSchema = z.object({ choix: z.string().max(60) });

const ids = (s: FrontState) => Object.keys(s.players);
const nom = (s: FrontState, id: string) => s.players[id] ?? '?';

function go(s: FrontState, phase: FrontPhase, ms: number, ctx: GameContext): FrontState {
  ctx.cancel(TIMER);
  if (ms > 0) ctx.schedule(TIMER, ms);
  return { ...s, phase, endsAt: ms > 0 ? ctx.now() + ms : 0, dureeMs: ms };
}

/** Garde toujours un mot d’avance, et retient ceux qui sortent. */
function servir(s: FrontState, ctx: GameContext): FrontState {
  const mots = s.mots.length > 0 ? s.mots : freshDeck(DECK, DATA.mots, ctx.random);
  markDrawn(DECK, mots[0]);
  return { ...s, mots };
}

function suivant(s: FrontState, ctx: GameContext): FrontState {
  const here = ctx.connectedPlayerIds();
  // Un joueur parti est sauté, sauf si personne n’est connecté : la partie doit alors quand même avancer.
  const at = s.file.findIndex((id) => here.includes(id));
  if (s.file.length === 0 || at < 0) return go(s, 'final', 0, ctx);
  const acteur = s.file[at]!;
  return go(
    {
      ...s,
      file: s.file.slice(at + 1),
      passage: s.passage + at + 1,
      acteur,
      consigne: (s.consigne + 1) % DATA.consignes.length,
      faits: [],
      capteur: true,
      aide: '',
      saute: false,
    },
    'pret',
    PRET_MS,
    ctx,
  );
}

function bilan(s: FrontState, ctx: GameContext): FrontState {
  return go({ ...s, mots: s.mots.slice(1), numero: s.numero + 1 }, 'bilan', BILAN_MS, ctx);
}

function avance(s: FrontState, ctx: GameContext): FrontState {
  if (s.phase === 'pret') return go({ ...s, saute: true }, 'bilan', 5000, ctx);
  if (s.phase === 'pose') return go(servir(s, ctx), 'jeu', s.settings.secondes * 1000, ctx);
  if (s.phase === 'jeu') return bilan(s, ctx);
  if (s.phase === 'bilan') return suivant(s, ctx);
  return s;
}

export const surLeFront: GameModule<FrontState, FrontSettings> = {
  manifest: {
    id: 'sur-le-front',
    name: 'Sur le front',
    description:
      'Téléphone sur le front : les autres miment ou décrivent un mot honteux, vous devinez. Penchez-le pour valider. Réservé aux adultes.',
    icon: '🤳',
    category: 'quiz',
    version: '1.0.0',
    apiVersion: 1,
    minPlayers: 2,
    maxPlayers: 12,
    durationMin: 12,
    notice: {
      goal: 'Deviner le plus de mots pendant que le téléphone est collé sur votre front.',
      steps: [
        'La TV désigne un joueur. Il pose son téléphone en largeur sur son front, écran vers les autres.',
        'Les autres font deviner le mot affiché, selon la consigne : mime, bruitages, un mot chacun…',
        'Trouvé ? Penchez le téléphone vers le sol. Trop dur ? Penchez-le vers le plafond, puis redressez-le.',
        'À la fin du passage, le devineur récompense celui qui l’a le mieux aidé.',
      ],
      tips: [
        'Tenez le téléphone par les bords, à deux mains : pas de doigt sur l’écran.',
        'Téléphone sans capteur : les autres valident depuis le leur.',
      ],
    },
  },

  settingsSchema: frontSettingsSchema,
  defaultSettings: frontSettingsSchema.parse({}),
  actions: { pret: pretSchema, mot: motSchema, aide: aideSchema, saute: z.object({}) },

  initialize(settings, players) {
    return {
      phase: 'ready',
      settings: frontSettingsSchema.parse(settings),
      players: directory(players),
      points: Object.fromEntries(players.map((p) => [p.id, 0])),
      file: [],
      passage: 0,
      total: 0,
      acteur: '',
      consigne: -1,
      mots: [],
      numero: 0,
      faits: [],
      capteur: true,
      aide: '',
      saute: false,
      endsAt: 0,
      dureeMs: 0,
      iaJob: null,
      ia: false,
    };
  },

  onPlayerJoin(s, p: PlayerRef) {
    if (s.phase !== 'ready') return s;
    return { ...s, players: { ...s.players, [p.id]: p.name }, points: { ...s.points, [p.id]: s.points[p.id] ?? 0 } };
  },

  onPlayerLeave(s, p: PlayerRef) {
    if (s.phase !== 'ready') return s;
    const players = { ...s.players };
    const points = { ...s.points };
    delete players[p.id];
    delete points[p.id];
    return { ...s, players, points };
  },

  start(s, ctx) {
    if (s.phase !== 'ready') return fail('La partie a déjà commencé');
    if (ids(s).length < 2) return fail('Il faut au moins deux joueurs');
    const ordre = shuffle(ids(s), ctx.random);
    const file = Array.from({ length: s.settings.tours }, () => ordre).flat();
    const consigne = Math.floor(ctx.random() * DATA.consignes.length);
    return ok(suivant({ ...s, file, total: file.length, consigne, iaJob: nouveauTravailIa(ctx) }, ctx));
  },

  handleAction(s, p, type, payload, ctx) {
    if (!(p.id in s.players)) return fail('Joueur inconnu dans cette partie');
    const acteur = p.id === s.acteur;

    if (type === 'pret') {
      const parsed = pretSchema.safeParse(payload);
      if (!parsed.success) return fail('Données invalides');
      if (s.phase !== 'pret' || !acteur) return fail('Ce n’est pas à vous');
      return ok(go({ ...s, capteur: parsed.data.capteur }, 'pose', POSE_MS, ctx));
    }

    if (type === 'saute') {
      if (s.phase !== 'pret' || !acteur) return fail('Ce n’est pas à vous');
      return ok(avance(s, ctx));
    }

    if (type === 'mot') {
      const parsed = motSchema.safeParse(payload);
      if (!parsed.success) return fail('Données invalides');
      if (!acteur && s.capteur) return fail('Le devineur valide lui-même');
      // Geste en retard (mot déjà changé, temps écoulé) ou doublon : ignoré sans erreur.
      if (s.phase !== 'jeu' || parsed.data.n !== s.numero) return ok(s);
      const mot = s.mots[0]!;
      const next = servir(
        {
          ...s,
          mots: s.mots.slice(1),
          numero: s.numero + 1,
          faits: [...s.faits, { mot, ok: parsed.data.ok }],
          points: parsed.data.ok ? addPoints(s.points, s.acteur, POINTS_MOT) : s.points,
        },
        ctx,
      );
      return ok(next);
    }

    if (type === 'aide') {
      const parsed = aideSchema.safeParse(payload);
      if (!parsed.success) return fail('Données invalides');
      if (s.phase !== 'bilan' || !acteur || s.saute) return fail('Ce n’est pas à vous');
      if (s.aide) return fail('Déjà choisi');
      const { choix } = parsed.data;
      if (choix === s.acteur || !(choix in s.players)) return fail('Joueur inconnu');
      return ok({ ...s, aide: choix, points: addPoints(s.points, choix, POINTS_AIDE) });
    }
    return fail('Action inconnue');
  },

  pendingJob: (s) => travailIa(s.iaJob, s.phase),
  runJob: (_job, ctx, signal) => ecrireCartes(RECETTES, ctx, signal),
  completeJob(s, jobId, outcome, ctx) {
    if (jobId !== s.iaJob) return s;
    const cartes = cartesRecues(outcome);
    const ia = Object.values(cartes).some((list) => list.length > 0);
    if (!ia) return { ...s, iaJob: null };
    const pile = s.mots.length > 0 ? s.mots : freshDeck(DECK, DATA.mots, ctx.random);
    // Le mot déjà affiché sur un front ne change pas sous les yeux des autres.
    const garde = s.phase === 'jeu' ? 1 : 0;
    return {
      ...s,
      iaJob: null,
      ia,
      mots: [...pile.slice(0, garde), ...meler(cartes.mots, pile.slice(garde))],
    };
  },

  onTimer: (s, key, ctx) => (key === TIMER ? avance(s, ctx) : s),
  nextRound: avance,
  calculateScores: (s) => rankEntries(s.players, s.points),
  end: (s, ctx) => go(s, 'final', 0, ctx),

  getPublicState(s) {
    const fini = s.phase === 'bilan';
    return {
      mode: 'front' as const,
      phase: s.phase,
      ia: s.ia,
      acteur: s.acteur ? { id: s.acteur, name: nom(s, s.acteur) } : null,
      consigne: DATA.consignes[Math.max(0, s.consigne)]!,
      passage: s.passage,
      total: s.total,
      capteur: s.capteur,
      saute: s.saute,
      trouves: s.faits.filter((f) => f.ok).length,
      // Un mot déjà joué n’est plus un secret : la TV l’affiche aussitôt.
      faits: s.faits,
      // Le mot resté sur le front à la fin du temps.
      aide: fini && s.aide ? nom(s, s.aide) : null,
      joueurs: ids(s).map((id) => ({ id, name: nom(s, id) })),
      endsAt: s.endsAt,
      durationMs: s.dureeMs,
      ranking: rankEntries(s.players, s.points),
    };
  },

  getPlayerState(s, playerId) {
    return {
      points: s.points[playerId] ?? 0,
      rank: rankEntries(s.players, s.points).find((e) => e.playerId === playerId)?.rank ?? null,
      acteur: s.acteur === playerId,
      mot: s.phase === 'jeu' ? (s.mots[0] ?? null) : null,
      n: s.numero,
      aide: s.aide || null,
    };
  },

  getHostState: () => ({}),
  isFinished: (s) => s.phase === 'final',

  suggest(s, playerId, random, now) {
    if (playerId !== s.acteur) return null;
    if (s.phase === 'pret') return { type: 'pret', payload: { capteur: true }, key: `pret-${s.passage}` };
    if (s.phase === 'jeu') {
      // Un robot trouve un mot de temps en temps, jamais plus vite qu’un humain.
      if (now < s.endsAt - s.dureeMs + (s.faits.length + 1) * 6000) return null;
      return { type: 'mot', payload: { n: s.numero, ok: random() < 0.6 }, key: `mot-${s.numero}` };
    }
    if (s.phase === 'bilan' && !s.aide && !s.saute) {
      const autres = ids(s).filter((id) => id !== playerId);
      return {
        type: 'aide',
        payload: { choix: autres[Math.floor(random() * autres.length)]! },
        key: `aide-${s.passage}`,
      };
    }
    return null;
  },
};
