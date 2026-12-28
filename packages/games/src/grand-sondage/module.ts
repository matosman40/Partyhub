import { z } from 'zod';
import type { GameContext, GameModule } from '@partyhub/shared';
import { freshDeck, markDrawn } from '../common/deck.js';
import { addPoints, directory, fail, normalizeText, ok, rankEntries, shuffle } from '../common/engine.js';
import {
  communs,
  equipeDe,
  formerEquipes,
  memeChose,
  nom,
  passer,
  rang,
  SUITE,
  type EtatSoiree,
} from '../common/soiree.js';
import { QUESTIONS, type Question } from './questions.js';

/**
 * Le grand sondage : retrouver les réponses les plus citées. À deux équipes, l’une joue jusqu’à trois erreurs, puis
 * l’autre a une chance de tout voler. À trois joueurs, chacun répond pour soi.
 */
export const sondageSettingsSchema = z.object({
  questions: z.number().int().min(2).max(12).default(6),
  secondes: z.number().int().min(30).max(120).default(60),
});
export type SondageSettings = z.infer<typeof sondageSettingsSchema>;
export type SondagePhase = 'ready' | 'annonce' | 'jeu' | 'vol' | 'bilan' | 'final';

export const ERREURS_MAX = 3;
const ANNONCE_MS = 6000;
const VOL_MS = 25_000;
const BILAN_MS = 10_000;
const reponseSchema = z.object({ texte: z.string().trim().min(1).max(60) });

export interface SondageState extends EtatSoiree {
  phase: SondagePhase;
  settings: SondageSettings;
  equipes: string[][] | null;
  pile: string[];
  numero: number;
  /** Équipe qui joue la question, puis celle qui peut voler. */
  main: number;
  /** Réponses trouvées : leur rang, et par qui. */
  trouvees: Record<number, string>;
  erreurs: Array<{ par: string; texte: string }>;
  gagnants: number | null;
  score: [number, number];
}

const question = (s: SondageState): Question => QUESTIONS.find((q) => q.id === s.pile[s.numero - 1]) ?? QUESTIONS[0]!;
const cagnotte = (s: SondageState) =>
  Object.keys(s.trouvees).reduce((n, i) => n + question(s).reponses[Number(i)]!.points, 0);

/**
 * Rang de la réponse qui correspond ; −1 si elle n’est pas dans le sondage. Les mots exacts passent d’abord, puis la
 * plus longue expression reconnue : « chou-fleur » n’est pas « chou ».
 */
export function chercher(q: Question, texte: string): number {
  let rang = -1;
  let force = 0;
  q.reponses.forEach((r, i) => {
    for (const mot of [r.texte, ...r.mots]) {
      if (!memeChose(texte, mot)) continue;
      const f = normalizeText(mot).length + (memeChose(mot, texte) ? 1000 : 0);
      if (f > force) [rang, force] = [i, f];
    }
  });
  return rang;
}

/** Ceux qui peuvent répondre maintenant. */
function actifs(s: SondageState): string[] {
  if (s.phase !== 'jeu' && s.phase !== 'vol') return [];
  if (s.equipes) return s.equipes[s.phase === 'vol' ? 1 - s.main : s.main]!;
  return Object.keys(s.players).filter((id) => s.erreurs.filter((e) => e.par === id).length < ERREURS_MAX);
}

function ouvrir(s: SondageState, ctx: GameContext): SondageState {
  if (s.numero >= Math.min(s.settings.questions, s.pile.length)) return passer(s, 'final', 0, ctx);
  markDrawn('sondage', s.pile[s.numero]);
  return passer(
    { ...s, numero: s.numero + 1, main: s.numero % 2, trouvees: {}, erreurs: [], gagnants: null },
    'annonce',
    ANNONCE_MS,
    ctx,
  );
}

/** Fin de la question : la cagnotte va à une équipe. En solo, chacun a déjà ses points. */
function cloturer(s: SondageState, gagnants: number | null, ctx: GameContext): SondageState {
  let { points } = s;
  const score: [number, number] = [...s.score];
  if (s.equipes && gagnants !== null) {
    const gain = cagnotte(s);
    score[gagnants as 0 | 1] += gain;
    for (const id of s.equipes[gagnants]!) points = addPoints(points, id, gain);
  }
  return passer({ ...s, points, score, gagnants }, 'bilan', BILAN_MS, ctx);
}

function avance(s: SondageState, ctx: GameContext): SondageState {
  switch (s.phase) {
    case 'annonce':
      return passer(s, 'jeu', s.settings.secondes * 1000, ctx);
    case 'jeu':
      if (!s.equipes) return cloturer(s, null, ctx);
      // Rien de trouvé : il n’y a rien à voler.
      return cagnotte(s) > 0 ? passer(s, 'vol', VOL_MS, ctx) : cloturer(s, null, ctx);
    case 'vol':
      return cloturer(s, s.main, ctx);
    case 'bilan':
      return ouvrir(s, ctx);
    default:
      return s;
  }
}

function publicView(s: SondageState) {
  const visible = s.phase !== 'ready' && s.phase !== 'final';
  const q = question(s);
  return {
    mode: 'grand-sondage' as const,
    phase: s.phase,
    numero: s.numero,
    total: Math.min(s.settings.questions, s.pile.length),
    question: visible ? q.texte : null,
    reel: q.source === 'sondage',
    tableau: visible
      ? q.reponses.map((r, i) => {
          const vue = i in s.trouvees || s.phase === 'bilan';
          return {
            texte: vue ? r.texte : null,
            points: vue ? r.points : null,
            par: s.trouvees[i] ? nom(s, s.trouvees[i]!) : null,
          };
        })
      : [],
    erreurs: s.erreurs.map((e) => ({ par: nom(s, e.par), texte: e.texte })),
    cagnotte: visible ? cagnotte(s) : 0,
    main: s.equipes ? (s.phase === 'vol' ? 1 - s.main : s.main) : null,
    equipes: s.equipes?.map((e, i) => ({ noms: e.map((id) => nom(s, id)), points: s.score[i as 0 | 1] })) ?? null,
    gagnants: s.gagnants,
    vole: s.gagnants !== null && s.gagnants !== s.main,
    endsAt: s.endsAt,
    durationMs: s.dureeMs,
    ranking: rankEntries(s.players, s.points),
  };
}
export type SondagePublic = ReturnType<typeof publicView>;

function privateView(s: SondageState, id: string) {
  return {
    points: s.points[id] ?? 0,
    rank: rang(s, id),
    equipe: s.equipes ? equipeDe(s.equipes, id) : null,
    actif: actifs(s).includes(id),
    erreurs: s.equipes ? s.erreurs.length : s.erreurs.filter((e) => e.par === id).length,
  };
}
export type SondagePrivate = ReturnType<typeof privateView>;

export const grandSondage: GameModule<SondageState, SondageSettings> = {
  manifest: {
    id: 'grand-sondage',
    name: 'Le grand sondage',
    description:
      'Que casse-t-on exprès ? Qu’est-ce qui se coince dans les cheveux ? Retrouvez les réponses les plus citées. Trois erreurs, et l’autre équipe vole la cagnotte.',
    icon: '📊',
    category: 'quiz',
    version: '1.0.0',
    apiVersion: 1,
    minPlayers: 3,
    maxPlayers: 12,
    durationMin: 12,
    notice: {
      goal: 'Trouver ce que la plupart des gens ont répondu, pas la bonne réponse.',
      steps: [
        'Une question simple s’affiche. L’équipe qui a la main tape ses réponses au téléphone.',
        'Chaque réponse du sondage rejoint la cagnotte, avec son nombre de points.',
        'Trois erreurs ou la fin du temps : l’autre équipe a une seule réponse pour tout voler.',
        'La cagnotte va à toute l’équipe.',
      ],
      tips: [
        'À trois joueurs, chacun pour soi : on garde ce qu’on trouve, et on a droit à trois erreurs.',
        'Pensez bête. Les gens répondent la première chose qui leur vient.',
      ],
    },
  },
  settingsSchema: sondageSettingsSchema,
  defaultSettings: sondageSettingsSchema.parse({}),
  actions: { reponse: reponseSchema },

  initialize: (settings, players) => ({
    phase: 'ready',
    settings: sondageSettingsSchema.parse(settings),
    players: directory(players),
    points: Object.fromEntries(players.map((p) => [p.id, 0])),
    equipes: null,
    pile: [],
    numero: 0,
    main: 0,
    trouvees: {},
    erreurs: [],
    gagnants: null,
    score: [0, 0],
    endsAt: 0,
    dureeMs: 0,
  }),
  ...communs<SondageState>(),

  start(s, ctx) {
    if (s.phase !== 'ready') return fail('La partie a déjà commencé');
    const ids = Object.keys(s.players);
    if (ids.length < 3) return fail('Il faut au moins trois joueurs');
    const pile = freshDeck(
      'sondage',
      QUESTIONS.map((q) => q.id),
      ctx.random,
    );
    return ok(ouvrir({ ...s, pile, equipes: formerEquipes(ids, ctx.random) }, ctx));
  },

  handleAction(s, p, type, payload, ctx) {
    if (!(p.id in s.players)) return fail('Joueur inconnu dans cette partie');
    if (type !== 'reponse') return fail('Action inconnue');
    if (!actifs(s).includes(p.id)) return fail('Ce n’est pas à vous de répondre');
    const parsed = reponseSchema.safeParse(payload);
    if (!parsed.success) return fail('Tapez une réponse');
    const { texte } = parsed.data;
    const q = question(s);
    const i = chercher(q, texte);
    if (i >= 0 && i in s.trouvees) return fail('Cette réponse est déjà affichée');
    if (i >= 0) {
      const trouvees = { ...s.trouvees, [i]: p.id };
      const points = s.equipes ? s.points : addPoints(s.points, p.id, q.reponses[i]!.points);
      const next = { ...s, trouvees, points };
      if (s.phase === 'vol') return ok(cloturer(next, 1 - s.main, ctx));
      const complet = Object.keys(trouvees).length === q.reponses.length;
      return ok(complet ? cloturer(next, s.equipes ? s.main : null, ctx) : next);
    }
    const next = { ...s, erreurs: [...s.erreurs, { par: p.id, texte }] };
    if (s.phase === 'vol') return ok(cloturer(next, s.main, ctx));
    const fini = s.equipes ? next.erreurs.length >= ERREURS_MAX : actifs(next).length === 0;
    return ok(fini ? avance(next, ctx) : next);
  },

  onTimer: (s, key, ctx) => (key === SUITE ? avance(s, ctx) : s),
  nextRound: avance,
  end: (s, ctx) => passer(s, 'final', 0, ctx),
  getPublicState: publicView,
  getPlayerState: privateView,
  getHostState: () => ({}),

  suggest(s, id, random) {
    if (!actifs(s).includes(id)) return null;
    const q = question(s);
    const reste = shuffle(
      q.reponses.filter((_, i) => !(i in s.trouvees)),
      random,
    );
    const texte =
      random() < 0.6 && reste[0] ? reste[0].texte : ['bof', 'une saucisse', 'mon voisin'][Math.floor(random() * 3)]!;
    return {
      type: 'reponse',
      payload: { texte },
      key: `${s.phase}-${s.numero}-${Object.keys(s.trouvees).length}-${s.erreurs.length}`,
    };
  },
};
