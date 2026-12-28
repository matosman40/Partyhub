import { z } from 'zod';
import type { GameContext, GameModule } from '@partyhub/shared';
import { freshDeck, markDrawn } from '../common/deck.js';
import { directory, fail, ok, rankEntries, shuffle } from '../common/engine.js';
import {
  communs,
  equipeDe,
  formerEquipes,
  gagner,
  nom,
  passage,
  passer,
  rang,
  SUITE,
  type EtatSoiree,
} from '../common/soiree.js';
import { PERSONNAGES } from './personnages.js';

/**
 * Trois manches : les mêmes personnages, à faire deviner trois fois. D’abord en les mimant, puis en les décrivant sans
 * les mots interdits, enfin avec un seul mot. Deux équipes à partir de quatre joueurs ; à trois, chacun pour soi.
 */
export const troisManchesSettingsSchema = z.object({
  cartes: z.number().int().min(6).max(30).default(15),
  secondes: z.number().int().min(20).max(90).default(40),
  jokers: z.number().int().min(0).max(5).default(3),
});
export type TroisManchesSettings = z.infer<typeof troisManchesSettingsSchema>;
export type TroisManchesPhase = 'ready' | 'regle' | 'annonce' | 'jeu' | 'recap' | 'final';

export const POINTS = 10;
const REGLE_MS = 8000;
const ANNONCE_MS = 30_000;
const RECAP_MS = 6000;

const videSchema = z.object({}).strict();
const trouveSchema = z.object({ par: z.string().max(80).optional() });

export interface TroisManchesState extends EtatSoiree {
  phase: TroisManchesPhase;
  settings: TroisManchesSettings;
  equipes: string[][] | null;
  ordre: string[];
  manche: number;
  tour: number;
  /** Passages déjà faits dans la manche. */
  passages: number;
  /** Personnages de la partie, puis ceux qui restent à trouver dans la manche. */
  paquet: string[];
  pile: string[];
  /** Remplaçants, pour les jokers. */
  reserve: string[];
  /** Jokers restants, par équipe ou par joueur. */
  jokers: Record<string, number>;
  /** Trouvés pendant ce passage. */
  trouves: Array<{ nom: string; par: string | null }>;
  /** Points par équipe, pour l’affichage. */
  score: [number, number];
}

const camp = (s: TroisManchesState, id: string) => (s.equipes ? `e${equipeDe(s.equipes, id)}` : id);
const acteur = (s: TroisManchesState) => passage(s.equipes, s.ordre, s.tour);

function manche(s: TroisManchesState, n: number, ctx: GameContext): TroisManchesState {
  if (n > 3) return passer(s, 'final', 0, ctx);
  return passer(
    { ...s, manche: n, pile: shuffle(s.paquet, ctx.random), trouves: [], passages: 0 },
    'regle',
    REGLE_MS,
    ctx,
  );
}

const annoncer = (s: TroisManchesState, ctx: GameContext) => passer({ ...s, trouves: [] }, 'annonce', ANNONCE_MS, ctx);

function avance(s: TroisManchesState, ctx: GameContext): TroisManchesState {
  switch (s.phase) {
    case 'regle':
      return annoncer(s, ctx);
    case 'annonce':
      return passer(s, 'jeu', s.settings.secondes * 1000, ctx);
    case 'jeu':
      return passer(s, 'recap', RECAP_MS, ctx);
    case 'recap': {
      const next = { ...s, tour: s.tour + 1, passages: s.passages + 1 };
      // Des personnages introuvables, ou une table endormie : la manche ne dure pas toute la nuit.
      const assez = next.passages >= Math.max(s.ordre.length * 4, s.settings.cartes);
      return next.pile.length === 0 || assez ? manche(next, s.manche + 1, ctx) : annoncer(next, ctx);
    }
    default:
      return s;
  }
}

function publicView(s: TroisManchesState) {
  const enCours = s.phase === 'annonce' || s.phase === 'jeu' || s.phase === 'recap';
  const a = enCours ? acteur(s) : null;
  return {
    mode: 'trois-manches' as const,
    phase: s.phase,
    manche: s.manche,
    acteur: a ? nom(s, a) : null,
    equipe: a && s.equipes ? equipeDe(s.equipes, a) : null,
    equipes: s.equipes?.map((e, i) => ({ noms: e.map((id) => nom(s, id)), points: s.score[i as 0 | 1] })) ?? null,
    restant: s.pile.length,
    total: s.paquet.length,
    trouves: s.trouves.map((t) => ({ nom: t.nom, par: t.par ? nom(s, t.par) : null })),
    endsAt: s.endsAt,
    durationMs: s.dureeMs,
    ranking: rankEntries(s.players, s.points),
  };
}
export type TroisManchesPublic = ReturnType<typeof publicView>;

function privateView(s: TroisManchesState, id: string) {
  const moi = (s.phase === 'annonce' || s.phase === 'jeu') && acteur(s) === id;
  const carte = moi && s.phase === 'jeu' ? PERSONNAGES.find((p) => p.nom === s.pile[0]) : undefined;
  return {
    points: s.points[id] ?? 0,
    rank: rang(s, id),
    acteur: moi,
    equipe: s.equipes ? equipeDe(s.equipes, id) : null,
    carte: carte ? { nom: carte.nom, interdits: s.manche === 2 ? carte.interdits : [] } : null,
    jokers: s.manche === 1 ? (s.jokers[camp(s, id)] ?? 0) : 0,
    /** Sans équipe : qui a trouvé ? */
    autres: moi && !s.equipes ? s.ordre.filter((x) => x !== id).map((x) => ({ id: x, name: nom(s, x) })) : [],
  };
}
export type TroisManchesPrivate = ReturnType<typeof privateView>;

export const troisManches: GameModule<TroisManchesState, TroisManchesSettings> = {
  manifest: {
    id: 'trois-manches',
    name: 'Trois manches',
    description:
      'Napoléon, Shrek ou Nabilla, à faire deviner trois fois : en mimant, en parlant sans les mots interdits, puis avec un seul mot. En équipes dès quatre joueurs.',
    icon: '🎩',
    category: 'quiz',
    version: '1.0.0',
    apiVersion: 1,
    minPlayers: 3,
    maxPlayers: 12,
    durationMin: 20,
    notice: {
      goal: 'Faire deviner le plus de personnages connus, trois fois de suite avec les mêmes.',
      steps: [
        'Manche 1 : mimez. Pas un mot, pas un bruit.',
        'Manche 2 : décrivez-le, sans son nom ni les trois mots interdits affichés.',
        'Manche 3 : un seul mot. Les mêmes personnages reviennent, alors retenez-les.',
        'Chaque personnage trouvé rapporte 10 points à toute l’équipe.',
      ],
      tips: [
        'Vous ne connaissez pas ? Le joker remplace le personnage, à la première manche.',
        'Trop dur ? « Passer » le remet au fond du paquet.',
        'À trois joueurs, chacun joue pour soi : celui qui trouve et celui qui fait deviner marquent tous les deux.',
      ],
    },
  },
  settingsSchema: troisManchesSettingsSchema,
  defaultSettings: troisManchesSettingsSchema.parse({}),
  actions: { pret: videSchema, trouve: trouveSchema, passer: videSchema, joker: videSchema },

  initialize: (settings, players) => ({
    phase: 'ready',
    settings: troisManchesSettingsSchema.parse(settings),
    players: directory(players),
    points: Object.fromEntries(players.map((p) => [p.id, 0])),
    equipes: null,
    ordre: [],
    manche: 0,
    tour: 0,
    passages: 0,
    paquet: [],
    pile: [],
    reserve: [],
    jokers: {},
    trouves: [],
    score: [0, 0],
    endsAt: 0,
    dureeMs: 0,
  }),
  ...communs<TroisManchesState>(),

  start(s, ctx) {
    if (s.phase !== 'ready') return fail('La partie a déjà commencé');
    const ids = Object.keys(s.players);
    if (ids.length < 3) return fail('Il faut au moins trois joueurs');
    const pile = freshDeck(
      'personnages',
      PERSONNAGES.map((p) => p.nom),
      ctx.random,
    );
    const paquet = pile.slice(0, s.settings.cartes);
    paquet.forEach((p) => markDrawn('personnages', p));
    const equipes = formerEquipes(ids, ctx.random);
    const camps = equipes ? ['e0', 'e1'] : ids;
    return ok(
      manche(
        {
          ...s,
          equipes,
          ordre: shuffle(ids, ctx.random),
          paquet,
          reserve: pile.slice(s.settings.cartes),
          jokers: Object.fromEntries(camps.map((c) => [c, s.settings.jokers])),
        },
        1,
        ctx,
      ),
    );
  },

  handleAction(s, p, type, payload, ctx) {
    if (!(p.id in s.players)) return fail('Joueur inconnu dans cette partie');
    if (s.phase !== 'annonce' && s.phase !== 'jeu') return fail('Attendez le prochain passage');
    if (acteur(s) !== p.id) return fail('Ce n’est pas votre tour');
    if (type === 'pret') return s.phase === 'annonce' ? ok(avance(s, ctx)) : ok(s);
    if (s.phase !== 'jeu') return fail('Touchez d’abord « C’est parti »');
    const carte = s.pile[0]!;
    if (type === 'trouve') {
      const parsed = trouveSchema.safeParse(payload);
      const par = parsed.success ? (parsed.data.par ?? null) : null;
      if (!s.equipes && (!par || par === p.id || !(par in s.players))) return fail('Qui a trouvé ?');
      const score: [number, number] = [...s.score];
      if (s.equipes) score[equipeDe(s.equipes, p.id) as 0 | 1] += POINTS;
      const next: TroisManchesState = {
        ...s,
        score,
        pile: s.pile.slice(1),
        points: gagner(s.points, s.equipes, p.id, par, POINTS),
        trouves: [...s.trouves, { nom: carte, par: s.equipes ? null : par }],
      };
      return ok(next.pile.length === 0 ? passer(next, 'recap', RECAP_MS, ctx) : next);
    }
    if (type === 'passer') return ok({ ...s, pile: [...s.pile.slice(1), carte] });
    if (type === 'joker') {
      if (s.manche !== 1) return fail('Les jokers ne servent qu’à la première manche');
      const c = camp(s, p.id);
      const autre = s.reserve[0];
      if (!s.jokers[c] || !autre) return fail('Plus de joker');
      markDrawn('personnages', autre);
      return ok({
        ...s,
        jokers: { ...s.jokers, [c]: s.jokers[c]! - 1 },
        reserve: s.reserve.slice(1),
        paquet: s.paquet.map((x) => (x === carte ? autre : x)),
        pile: [autre, ...s.pile.slice(1)],
      });
    }
    return fail('Action inconnue');
  },

  onTimer: (s, key, ctx) => (key === SUITE ? avance(s, ctx) : s),
  nextRound: avance,
  end: (s, ctx) => passer(s, 'final', 0, ctx),
  getPublicState: publicView,
  getPlayerState: privateView,
  getHostState: () => ({}),

  suggest(s, id, random) {
    if ((s.phase !== 'annonce' && s.phase !== 'jeu') || acteur(s) !== id) return null;
    if (s.phase === 'annonce') return { type: 'pret', payload: {}, key: `pret-${s.manche}-${s.tour}` };
    const autres = s.ordre.filter((x) => x !== id);
    return {
      type: 'trouve',
      payload: s.equipes ? {} : { par: autres[Math.floor(random() * autres.length)]! },
      key: `trouve-${s.manche}-${s.tour}-${s.pile.length}`,
    };
  },
};
