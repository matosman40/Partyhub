import { z } from 'zod';
import type { GameContext, GameModule } from '@partyhub/shared';
import { AMBIANCES, type Ambiance } from '../common/ambiances.js';
import { directory, fail, ok, rankEntries, shuffle } from '../common/engine.js';

/**
 * La boîte à outils : dés, minuteur, scores, buzzers et tirages, pour accompagner un vrai jeu posé sur la table. La TV
 * affiche, n’importe quel téléphone commande. Rien n’est minuté : la partie dure tant qu’on en a besoin.
 */
export const outilsSettingsSchema = z.object({});
export const OUTILS = ['des', 'minuteur', 'scores', 'buzzers', 'tirage'] as const;
export type Outil = (typeof OUTILS)[number];
export const FACES = [4, 6, 8, 10, 12, 20, 100] as const;
export const DES_MAX = 6;
export const DUREES = [30, 60, 120, 180, 300, 600] as const;
export const TIRAGES = ['joueur', 'ordre', 'equipes2', 'equipes3', 'piece', 'nombre'] as const;
export type Tirage = (typeof TIRAGES)[number];
const LIGNES_MAX = 16;
const FIN = 'fin-minuteur';

const videSchema = z.object({}).strict();
const outilSchema = z.object({ outil: z.enum(OUTILS) });
const lancerSchema = z.object({
  nombre: z.number().int().min(1).max(DES_MAX),
  faces: z.number().refine((n) => (FACES as readonly number[]).includes(n)),
});
const minuteurSchema = z.object({
  geste: z.enum(['regler', 'lancer', 'pause', 'ajouter']),
  secondes: z.number().int().min(5).max(3600).optional(),
});
const pointsSchema = z.object({ id: z.string().max(80), delta: z.number().int().min(-1000).max(1000) });
const ajouterSchema = z.object({ nom: z.string().trim().min(1).max(16) });
const retirerSchema = z.object({ id: z.string().max(80) });
const ambianceSchema = z.object({ ambiance: z.enum(AMBIANCES) });
const tirerSchema = z.object({ quoi: z.enum(TIRAGES), max: z.number().int().min(2).max(1000).optional() });

export interface OutilsState {
  phase: 'ready' | 'jeu' | 'final';
  players: Record<string, string>;
  outil: Outil;
  lancers: Array<{ n: number; par: string; faces: number; des: number[] }>;
  minuteur: { total: number; reste: number; fin: number; sonne: number };
  /** Lignes du tableau : les joueurs, plus ceux ajoutés à la main, sans téléphone. */
  lignes: Record<string, string>;
  points: Record<string, number>;
  ajouts: number;
  /** Dernier changement de score, pour l’annoncer sur la TV. */
  dernier: { n: number; id: string; delta: number } | null;
  buzz: Array<{ id: string; ms: number }>;
  debutBuzz: number;
  manche: number;
  tirage: { n: number; quoi: Tirage; groupes: string[][] } | null;
  ambiance: Ambiance;
}

function tirer(s: OutilsState, quoi: Tirage, max: number, ctx: GameContext): string[][] {
  const noms = shuffle(Object.values(s.lignes), ctx.random);
  switch (quoi) {
    case 'joueur':
      return [noms.slice(0, 1)];
    case 'ordre':
      return [noms];
    case 'equipes2':
    case 'equipes3': {
      const k = quoi === 'equipes2' ? 2 : 3;
      return Array.from({ length: k }, (_, i) => noms.filter((_, j) => j % k === i));
    }
    case 'piece':
      return [[ctx.random() < 0.5 ? 'Pile' : 'Face']];
    case 'nombre':
      return [[String(1 + Math.floor(ctx.random() * max))]];
  }
}

function regler(s: OutilsState, geste: string, secondes: number | undefined, ctx: GameContext): OutilsState {
  const m = s.minuteur;
  const reste = m.fin > 0 ? Math.max(0, m.fin - ctx.now()) : m.reste;
  if (geste === 'pause') {
    ctx.cancel(FIN);
    return { ...s, minuteur: { ...m, reste, fin: 0 } };
  }
  if (geste === 'regler') {
    ctx.cancel(FIN);
    const total = (secondes ?? 60) * 1000;
    return { ...s, minuteur: { ...m, total, reste: total, fin: 0 } };
  }
  if (geste === 'ajouter') {
    const neuf = Math.min(3_600_000, reste + (secondes ?? 30) * 1000);
    if (m.fin > 0) ctx.schedule(FIN, neuf);
    return {
      ...s,
      minuteur: { ...m, reste: neuf, total: Math.max(m.total, neuf), fin: m.fin > 0 ? ctx.now() + neuf : 0 },
    };
  }
  const depart = reste > 0 ? reste : m.total;
  ctx.schedule(FIN, depart);
  return { ...s, minuteur: { ...m, reste: depart, fin: ctx.now() + depart } };
}

function publicView(s: OutilsState) {
  return {
    mode: 'outils' as const,
    phase: s.phase,
    outil: s.outil,
    lancer: s.lancers[0] ?? null,
    historique: s.lancers.slice(1),
    minuteur: s.minuteur,
    scores: rankEntries(s.lignes, s.points),
    dernier: s.dernier ? { n: s.dernier.n, nom: s.lignes[s.dernier.id] ?? '?', delta: s.dernier.delta } : null,
    buzz: s.buzz.map((b, i) => ({ nom: s.players[b.id] ?? '?', ecart: i === 0 ? 0 : b.ms - s.buzz[0]!.ms })),
    manche: s.manche,
    tirage: s.tirage,
    ambiance: s.ambiance,
    ranking: rankEntries(s.lignes, s.points),
  };
}
export type OutilsPublic = ReturnType<typeof publicView>;

export const outils: GameModule<OutilsState, Record<string, never>> = {
  manifest: {
    id: 'outils',
    name: 'La boîte à outils',
    description:
      'Dés, minuteur, scores, buzzers et tirage au sort sur la TV, pilotés par les téléphones. Pour accompagner vos vrais jeux de société et de cartes.',
    icon: '🧰',
    category: 'quiz',
    version: '1.0.0',
    apiVersion: 1,
    minPlayers: 1,
    maxPlayers: 12,
    durationMin: 30,
    notice: {
      goal: 'Ne plus jamais chercher le dé sous le canapé.',
      steps: [
        'Posez votre jeu sur la table, et lancez la boîte à outils sur la TV.',
        'Sur n’importe quel téléphone, choisissez l’outil : dés, minuteur, scores, buzzers ou tirage.',
        'La TV affiche le résultat en grand pour tout le monde.',
        'Quelqu’un n’a pas de téléphone ? Ajoutez son nom dans les scores.',
        'Quand la partie est finie, touchez « Terminer » dans les scores pour le podium.',
      ],
      tips: [
        'Les buzzers donnent l’ordre d’arrivée et l’écart entre chacun.',
        'Le minuteur continue pendant que vous utilisez un autre outil.',
        'Une musique de fond ? Choisissez-la en bas de n’importe quel téléphone.',
      ],
    },
  },
  settingsSchema: outilsSettingsSchema,
  defaultSettings: {},
  actions: {
    outil: outilSchema,
    lancer: lancerSchema,
    minuteur: minuteurSchema,
    points: pointsSchema,
    ajouter: ajouterSchema,
    retirer: retirerSchema,
    remettre: videSchema,
    buzz: videSchema,
    rearmer: videSchema,
    tirer: tirerSchema,
    ambiance: ambianceSchema,
    terminer: videSchema,
  },

  initialize: (_settings, players) => ({
    phase: 'ready',
    players: directory(players),
    outil: 'des',
    lancers: [],
    minuteur: { total: 60_000, reste: 60_000, fin: 0, sonne: 0 },
    lignes: directory(players),
    points: Object.fromEntries(players.map((p) => [p.id, 0])),
    ajouts: 0,
    dernier: null,
    buzz: [],
    debutBuzz: 0,
    manche: 1,
    tirage: null,
    ambiance: 'silence',
  }),

  /** On peut arriver en cours de route : c’est une boîte à outils, pas une partie. */
  onPlayerJoin(s, p) {
    return {
      ...s,
      players: { ...s.players, [p.id]: p.name },
      lignes: { ...s.lignes, [p.id]: p.name },
      points: { ...s.points, [p.id]: s.points[p.id] ?? 0 },
    };
  },
  accueille: () => true,
  onPlayerLeave(s, p) {
    if (s.phase !== 'ready') return s;
    const [players, lignes, points] = [{ ...s.players }, { ...s.lignes }, { ...s.points }];
    delete players[p.id];
    delete lignes[p.id];
    delete points[p.id];
    return { ...s, players, lignes, points };
  },
  start: (s) => (s.phase === 'ready' ? ok({ ...s, phase: 'jeu' }) : fail('La boîte est déjà ouverte')),

  handleAction(s, p, type, payload, ctx) {
    if (!(p.id in s.players)) return fail('Joueur inconnu dans cette partie');
    if (s.phase !== 'jeu') return fail('La boîte à outils est fermée');
    switch (type) {
      case 'outil': {
        const r = outilSchema.safeParse(payload);
        return r.success ? ok({ ...s, outil: r.data.outil }) : fail('Outil inconnu');
      }
      case 'lancer': {
        const r = lancerSchema.safeParse(payload);
        if (!r.success) return fail('Lancer invalide');
        const { nombre, faces } = r.data;
        const des = Array.from({ length: nombre }, () => 1 + Math.floor(ctx.random() * faces));
        const lancer = { n: (s.lancers[0]?.n ?? 0) + 1, par: p.name, faces, des };
        return ok({ ...s, outil: 'des', lancers: [lancer, ...s.lancers].slice(0, 6) });
      }
      case 'minuteur': {
        const r = minuteurSchema.safeParse(payload);
        if (!r.success) return fail('Durée invalide');
        return ok({ ...regler(s, r.data.geste, r.data.secondes, ctx), outil: 'minuteur' });
      }
      case 'points': {
        const r = pointsSchema.safeParse(payload);
        if (!r.success || !(r.data.id in s.lignes)) return fail('Joueur inconnu');
        const { id, delta } = r.data;
        return ok({
          ...s,
          outil: 'scores',
          points: { ...s.points, [id]: (s.points[id] ?? 0) + delta },
          dernier: { n: (s.dernier?.n ?? 0) + 1, id, delta },
        });
      }
      case 'ajouter': {
        const r = ajouterSchema.safeParse(payload);
        if (!r.success) return fail('Nom vide ou trop long');
        if (Object.keys(s.lignes).length >= LIGNES_MAX) return fail('Le tableau est plein');
        if (Object.values(s.lignes).includes(r.data.nom)) return fail('Ce nom est déjà au tableau');
        const id = `invite-${s.ajouts + 1}`;
        return ok({
          ...s,
          outil: 'scores',
          ajouts: s.ajouts + 1,
          lignes: { ...s.lignes, [id]: r.data.nom },
          points: { ...s.points, [id]: 0 },
        });
      }
      case 'retirer': {
        const r = retirerSchema.safeParse(payload);
        if (!r.success || !r.data.id.startsWith('invite-') || !(r.data.id in s.lignes)) return fail('Joueur inconnu');
        const [lignes, points] = [{ ...s.lignes }, { ...s.points }];
        delete lignes[r.data.id];
        delete points[r.data.id];
        return ok({ ...s, lignes, points, dernier: null });
      }
      case 'remettre':
        return ok({ ...s, points: Object.fromEntries(Object.keys(s.lignes).map((id) => [id, 0])), dernier: null });
      case 'buzz':
        if (s.buzz.some((b) => b.id === p.id)) return fail('Vous avez déjà buzzé');
        return ok({ ...s, outil: 'buzzers', buzz: [...s.buzz, { id: p.id, ms: ctx.now() }] });
      case 'rearmer':
        return ok({ ...s, outil: 'buzzers', buzz: [], manche: s.manche + 1 });
      case 'tirer': {
        const r = tirerSchema.safeParse(payload);
        if (!r.success) return fail('Tirage inconnu');
        const groupes = tirer(s, r.data.quoi, r.data.max ?? 100, ctx);
        return ok({ ...s, outil: 'tirage', tirage: { n: (s.tirage?.n ?? 0) + 1, quoi: r.data.quoi, groupes } });
      }
      case 'ambiance': {
        const r = ambianceSchema.safeParse(payload);
        return r.success ? ok({ ...s, ambiance: r.data.ambiance }) : fail('Musique inconnue');
      }
      case 'terminer':
        ctx.cancel(FIN);
        return ok({ ...s, phase: 'final' });
      default:
        return fail('Action inconnue');
    }
  },

  onTimer: (s, key) =>
    key === FIN && s.minuteur.fin > 0
      ? { ...s, outil: 'minuteur', minuteur: { ...s.minuteur, reste: 0, fin: 0, sonne: s.minuteur.sonne + 1 } }
      : s,
  nextRound: (s) => s,
  end(s, ctx) {
    ctx.cancel(FIN);
    return { ...s, phase: 'final' };
  },
  /** Seuls les vrais joueurs ont un profil : les invités du tableau restent sur la TV. */
  calculateScores: (s) => rankEntries(s.players, s.points),
  isFinished: (s) => s.phase === 'final',
  getPublicState: publicView,
  getPlayerState: (s, id) => ({
    points: s.points[id] ?? 0,
    rank: rankEntries(s.lignes, s.points).find((e) => e.playerId === id)?.rank ?? null,
    buzz: s.buzz.findIndex((b) => b.id === id),
  }),
  getHostState: () => ({}),
};
export interface OutilsPrivate {
  points: number;
  rank: number | null;
  buzz: number;
}
