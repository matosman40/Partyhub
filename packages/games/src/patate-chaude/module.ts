import { z } from 'zod';
import type { GameContext, GameModule, PlayerRef } from '@partyhub/shared';
import { freshDeck, markDrawn } from '../common/deck.js';
import { addPoints, directory, fail, ok, rankEntries, shuffle } from '../common/engine.js';
import { TENUE_MIN_MS } from './limites.js';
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
 * La Patate chaude : un seul téléphone passe de main en main. Celui qui l’a répond à voix haute, puis le donne à la
 * personne que l’écran désigne. La mèche est secrète, et raccourcit quand on brutalise la patate. Les autres peuvent
 * souffler une fois sur la mèche depuis leur propre téléphone. À l’explosion, le porteur a un gage.
 *
 * L’instant de l’explosion ne quitte jamais le serveur : les écrans ne reçoivent qu’une chaleur, de 1 à 3.
 */

const texts = z.array(z.string().min(1)).min(1);
const DATA = z.object({ questions: texts, listes: texts, gages: texts }).parse(raw);

const SOURCES: Record<string, readonly string[]> = DATA;

const RECETTES: RecettesIa = {
  questions: {
    quoi: 'Question intime ou gênante, à laquelle on répond à voix haute en quelques mots.',
    exemples: DATA.questions,
    combien: 24,
    max: 85,
    valide: (c) => c.includes('?'),
  },
  listes: {
    quoi: 'Thème dont chacun donne un exemple différent, commençant par « Un », « Une » ou « Le ». Vingt réponses doivent être possibles.',
    exemples: DATA.listes,
    combien: 8,
    max: 65,
  },
  gages: {
    quoi: 'Gage ridicule à faire tout de suite dans un salon, à l’impératif, sans accessoire.',
    exemples: DATA.gages,
    combien: 8,
    max: 110,
  },
};

export const patateSettingsSchema = z.object({
  manches: z.number().int().min(2).max(15).default(6),
});
export type PatateSettings = z.infer<typeof patateSettingsSchema>;

export const VARIANTES = ['question', 'liste', 'plat'] as const;
export type Variante = (typeof VARIANTES)[number];
export type PatatePhase = 'ready' | 'annonce' | 'prise' | 'jeu' | 'boum' | 'final';
type Cause = 'secousse' | 'renverse';

const FICHES: Record<Variante, { icon: string; title: string; rule: string }> = {
  question: {
    icon: '🥔',
    title: 'Patate bavarde',
    rule: 'Répondez à la question à voix haute, puis donnez le téléphone à la personne indiquée.',
  },
  liste: {
    icon: '📜',
    title: 'Patate à thème',
    rule: 'Un seul thème : trouvez une réponse jamais dite, puis donnez le téléphone.',
  },
  plat: {
    icon: '🍲',
    title: 'Patate en purée',
    rule: 'Répondez, puis passez le téléphone bien à plat, écran vers le ciel. Renversé, il brûle plus vite.',
  },
};

const TIMER = 'suite';
const MECHE = 'meche';
const CHALEUR = 'chaleur';
const ANNONCE_MS = 6000;
const PRISE_MS = 25_000;
const BOUM_MS = 40_000;
const BRULURE_MS = 3000;
/** Même au bout, une brûlure laisse ce répit : l’explosion reste une surprise. */
const RESTE_MIN_MS = 700;
export const POINTS_PASSE = 20;
export const POINTS_SURVIE = 100;
export const POINTS_GAGE = 50;

export interface PatateState {
  phase: PatatePhase;
  settings: PatateSettings;
  players: Record<string, string>;
  points: Record<string, number>;
  decks: Record<string, string[]>;
  manche: number;
  variantes: Variante[];
  variante: Variante;
  /** Joueur dont le téléphone sert de patate pour cette manche. */
  proprio: string;
  prets: Record<string, number>;
  porteur: string;
  suivant: string;
  recus: Record<string, number>;
  carte: string;
  /** Numéro de prise : une action en retard en vise une autre, et ne compte pas. */
  prise: number;
  priseAt: number;
  dureeMeche: number;
  /** Secret : jamais dans une vue. */
  boumAt: number;
  chaleur: 1 | 2 | 3;
  souffles: string[];
  journal: string;
  gage: string;
  gageFait: boolean | null;
  endsAt: number;
  dureeMs: number;
  /** Cartes de l’IA : travail en cours, puis vrai quand elle en a fourni. */
  iaJob: string | null;
  ia: boolean;
}

const passeSchema = z.object({ n: z.number().int().min(0) });
const bruleSchema = z.object({ n: z.number().int().min(0), cause: z.enum(['secousse', 'renverse']) });
const gageSchema = z.object({ fait: z.boolean() });

const ids = (s: PatateState) => Object.keys(s.players);
const nom = (s: PatateState, id: string) => s.players[id] ?? '?';

function pick<T>(items: readonly T[], random: () => number): T {
  return items[Math.floor(random() * items.length)]!;
}

function draw(s: PatateState, deck: 'questions' | 'listes' | 'gages', ctx: GameContext) {
  let pile = s.decks[deck] ?? [];
  if (pile.length === 0) pile = freshDeck(`patate:${deck}`, DATA[deck], ctx.random);
  markDrawn(`patate:${deck}`, pile[0]);
  return { card: pile[0]!, state: { ...s, decks: { ...s.decks, [deck]: pile.slice(1) } } };
}

function go(s: PatateState, phase: PatatePhase, ms: number, ctx: GameContext): PatateState {
  for (const key of [TIMER, MECHE, CHALEUR]) ctx.cancel(key);
  if (ms > 0) ctx.schedule(TIMER, ms);
  return { ...s, phase, endsAt: ms > 0 ? ctx.now() + ms : 0, dureeMs: ms };
}

/** Le moins servi parmi `pool`, au hasard entre ex æquo. */
function moinsServi(pool: string[], counts: Record<string, number>, ctx: GameContext): string {
  const least = Math.min(...pool.map((id) => counts[id] ?? 0));
  return pick(
    pool.filter((id) => (counts[id] ?? 0) === least),
    ctx.random,
  );
}

function presents(s: PatateState, ctx: GameContext): string[] {
  const here = ctx.connectedPlayerIds().filter((id) => id in s.players);
  return here.length > 0 ? here : ids(s);
}

function ouvrir(prev: PatateState, ctx: GameContext): PatateState {
  if (prev.manche >= prev.settings.manches) return go(prev, 'final', 0, ctx);
  let variantes = prev.variantes;
  if (variantes.length === 0) {
    variantes = shuffle(VARIANTES, ctx.random);
    if (prev.manche > 0 && variantes[0] === prev.variante) variantes = [...variantes.slice(1), variantes[0]!];
  }
  const proprio = moinsServi(presents(prev, ctx), prev.prets, ctx);
  return go(
    {
      ...prev,
      manche: prev.manche + 1,
      variante: variantes[0]!,
      variantes: variantes.slice(1),
      proprio,
      prets: addPoints(prev.prets, proprio, 1),
      porteur: proprio,
      suivant: '',
      recus: {},
      carte: '',
      souffles: [],
      journal: '',
      gage: '',
      gageFait: null,
      chaleur: 1,
    },
    'annonce',
    ANNONCE_MS,
    ctx,
  );
}

/** Donne la patate à `porteur`, avec une carte et le nom de la personne suivante. */
function donner(prev: PatateState, porteur: string, ctx: GameContext): PatateState {
  let s = prev;
  let carte = s.carte;
  if (s.variante !== 'liste' || !carte) {
    const drawn = draw(s, s.variante === 'liste' ? 'listes' : 'questions', ctx);
    carte = drawn.card;
    s = drawn.state;
  }
  const recus = addPoints(s.recus, porteur, 1);
  // La suite est tirée au sort : la patate traverse la pièce au lieu de tourner en rond.
  const autres = ids(s).filter((id) => id !== porteur);
  const pool = autres.length > 1 ? autres.filter((id) => id !== s.porteur || s.prise === 0) : autres;
  return {
    ...s,
    porteur,
    recus,
    carte,
    suivant: moinsServi(pool.length > 0 ? pool : autres, recus, ctx),
    prise: s.prise + 1,
    priseAt: ctx.now(),
  };
}

function chaleurDe(reste: number, duree: number): 1 | 2 | 3 {
  return reste > duree * 0.55 ? 1 : reste > duree * 0.25 ? 2 : 3;
}

/** (Re)règle la mèche sur `reste` millisecondes, et le prochain changement de chaleur. */
function regler(s: PatateState, reste: number, ctx: GameContext): PatateState {
  ctx.cancel(MECHE);
  ctx.cancel(CHALEUR);
  ctx.schedule(MECHE, reste);
  const chaleur = chaleurDe(reste, s.dureeMeche);
  const seuil = chaleur === 1 ? 0.55 : chaleur === 2 ? 0.25 : 0;
  if (seuil > 0) ctx.schedule(CHALEUR, Math.max(1, Math.ceil(reste - s.dureeMeche * seuil)));
  return { ...s, boumAt: ctx.now() + reste, chaleur };
}

function allumer(s: PatateState, ctx: GameContext): PatateState {
  const lance = go({ ...s, carte: '' }, 'jeu', 0, ctx);
  const duree = Math.round(20_000 + ctx.random() * 25_000 + ids(s).length * 2500);
  return regler({ ...donner(lance, s.proprio, ctx), dureeMeche: duree }, duree, ctx);
}

function bruler(s: PatateState, journal: string, ctx: GameContext): PatateState {
  return { ...regler(s, Math.max(RESTE_MIN_MS, s.boumAt - ctx.now() - BRULURE_MS), ctx), journal };
}

function boum(s: PatateState, ctx: GameContext): PatateState {
  const drawn = draw(s, 'gages', ctx);
  let points = s.points;
  for (const id of ids(s)) if (id !== s.porteur) points = addPoints(points, id, POINTS_SURVIE);
  return go({ ...drawn.state, points, gage: drawn.card, gageFait: null }, 'boum', BOUM_MS, ctx);
}

function avance(s: PatateState, ctx: GameContext): PatateState {
  if (s.phase === 'annonce') return go(s, 'prise', PRISE_MS, ctx);
  if (s.phase === 'prise') return allumer(s, ctx);
  if (s.phase === 'jeu') return boum(s, ctx);
  if (s.phase === 'boum') return ouvrir(s, ctx);
  return s;
}

export const patateChaude: GameModule<PatateState, PatateSettings> = {
  manifest: {
    id: 'patate-chaude',
    name: 'La Patate chaude',
    description:
      'Un seul téléphone passe de main en main : répondez à la question gênante et refilez-le avant qu’il explose. Réservé aux adultes.',
    icon: '🥔',
    category: 'quiz',
    version: '1.0.0',
    apiVersion: 1,
    minPlayers: 3,
    maxPlayers: 12,
    durationMin: 10,
    notice: {
      goal: 'Ne pas avoir le téléphone dans les mains quand il explose.',
      steps: [
        'La TV choisit un téléphone : ce sera la patate. Seul celui-là passe de main en main.',
        'Répondez à voix haute à ce qui s’affiche, touchez le bouton, puis donnez-le à la personne indiquée.',
        'La mèche est secrète. Plus la TV s’affole, plus elle est courte.',
        'Les autres ont une cartouche par manche : souffler sur la mèche, depuis leur propre téléphone.',
        'Explosion : le porteur a un gage, les autres marquent des points.',
      ],
      tips: [
        'De la main à la main : une patate lancée ou secouée brûle plus vite.',
        'On peut refuser une question ou un gage. Le ridicule reste facultatif.',
      ],
    },
  },

  settingsSchema: patateSettingsSchema,
  defaultSettings: patateSettingsSchema.parse({}),
  actions: {
    allumer: z.object({}),
    passer: passeSchema,
    bruler: bruleSchema,
    souffler: z.object({}),
    gage: gageSchema,
  },

  initialize(settings, players) {
    return {
      phase: 'ready',
      settings: patateSettingsSchema.parse(settings),
      players: directory(players),
      points: Object.fromEntries(players.map((p) => [p.id, 0])),
      decks: {},
      manche: 0,
      variantes: [],
      variante: 'question',
      proprio: '',
      prets: {},
      porteur: '',
      suivant: '',
      recus: {},
      carte: '',
      prise: 0,
      priseAt: 0,
      dureeMeche: 0,
      boumAt: 0,
      chaleur: 1,
      souffles: [],
      journal: '',
      gage: '',
      gageFait: null,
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
    if (ids(s).length < 3) return fail('Il faut au moins trois joueurs');
    return ok(ouvrir({ ...s, iaJob: nouveauTravailIa(ctx) }, ctx));
  },

  handleAction(s, p, type, payload, ctx) {
    if (!(p.id in s.players)) return fail('Joueur inconnu dans cette partie');
    const patate = p.id === s.proprio;

    if (type === 'souffler') {
      if (s.phase !== 'jeu') return fail('La mèche est éteinte');
      if (patate) return fail('Ce téléphone est la patate');
      if (s.souffles.includes(p.id)) return fail('Vous avez déjà soufflé');
      return ok(bruler({ ...s, souffles: [...s.souffles, p.id] }, `${p.name} souffle sur la mèche !`, ctx));
    }

    // Tout le reste vient du téléphone qui circule.
    if (!patate) return fail('Ce téléphone n’est pas la patate');
    if (type === 'allumer') {
      if (s.phase !== 'prise') return fail('Pas maintenant');
      return ok(allumer(s, ctx));
    }
    if (type === 'gage') {
      const parsed = gageSchema.safeParse(payload);
      if (!parsed.success) return fail('Données invalides');
      if (s.phase !== 'boum' || s.gageFait !== null) return fail('Pas de gage en cours');
      const points = parsed.data.fait ? addPoints(s.points, s.porteur, POINTS_GAGE) : s.points;
      return ok(go({ ...s, points, gageFait: parsed.data.fait }, 'boum', 4000, ctx));
    }
    if (type === 'passer') {
      const parsed = passeSchema.safeParse(payload);
      if (!parsed.success) return fail('Données invalides');
      // Double appui, ou appui pendant l’explosion : ignoré.
      if (s.phase !== 'jeu' || parsed.data.n !== s.prise) return ok(s);
      if (ctx.now() - s.priseAt < TENUE_MIN_MS) return fail('Répondez d’abord !');
      const points = addPoints(s.points, s.porteur, POINTS_PASSE);
      return ok(donner({ ...s, points, journal: '' }, s.suivant, ctx));
    }
    if (type === 'bruler') {
      const parsed = bruleSchema.safeParse(payload);
      if (!parsed.success) return fail('Données invalides');
      if (s.phase !== 'jeu') return ok(s);
      if (parsed.data.cause === 'renverse' && s.variante !== 'plat') return ok(s);
      const mot: Record<Cause, string> = {
        secousse: 'La patate a été secouée : la mèche s’emballe !',
        renverse: 'Purée renversée : la mèche s’emballe !',
      };
      return ok(bruler(s, mot[parsed.data.cause], ctx));
    }
    return fail('Action inconnue');
  },

  pendingJob: (s) => travailIa(s.iaJob, s.phase),
  runJob: (_job, ctx, signal) => ecrireCartes(RECETTES, ctx, signal),
  completeJob(s, jobId, outcome, ctx) {
    if (jobId !== s.iaJob) return s;
    const cartes = cartesRecues(outcome);
    const ia = Object.values(cartes).some((list) => list.length > 0);
    const decks = { ...s.decks };
    for (const [nom, list] of Object.entries(cartes)) {
      if (list.length > 0)
        decks[nom] = meler(list, decks[nom] ?? freshDeck(`patate:${nom}`, SOURCES[nom]!, ctx.random));
    }
    return { ...s, iaJob: null, ia, decks };
  },

  onTimer(s, key, ctx) {
    if (key === TIMER) return avance(s, ctx);
    if (s.phase !== 'jeu') return s;
    if (key === MECHE) return boum(s, ctx);
    if (key === CHALEUR) return regler(s, Math.max(1, s.boumAt - ctx.now()), ctx);
    return s;
  },

  nextRound: avance,
  calculateScores: (s) => rankEntries(s.players, s.points),
  end: (s, ctx) => go(s, 'final', 0, ctx),

  getPublicState(s) {
    const joue = s.phase === 'jeu';
    const tenu = joue || s.phase === 'boum';
    return {
      mode: 'patate' as const,
      phase: s.phase,
      ia: s.ia,
      variante: s.variante,
      ...FICHES[s.variante],
      manche: s.manche,
      total: s.settings.manches,
      proprio: s.proprio ? { id: s.proprio, name: nom(s, s.proprio) } : null,
      porteur: tenu ? { id: s.porteur, name: nom(s, s.porteur) } : null,
      suivant: joue ? nom(s, s.suivant) : null,
      carte: joue ? s.carte : '',
      prise: s.prise,
      chaleur: joue ? s.chaleur : 1,
      journal: joue ? s.journal : '',
      souffles: s.souffles.length,
      gage: s.phase === 'boum' ? s.gage : '',
      gageFait: s.gageFait,
      endsAt: s.endsAt,
      durationMs: s.dureeMs,
      ranking: rankEntries(s.players, s.points),
    };
  },

  getPlayerState(s, playerId) {
    return {
      points: s.points[playerId] ?? 0,
      rank: rankEntries(s.players, s.points).find((e) => e.playerId === playerId)?.rank ?? null,
      patate: s.proprio === playerId,
      souffle: s.souffles.includes(playerId),
    };
  },

  getHostState: () => ({}),
  isFinished: (s) => s.phase === 'final',

  suggest(s, playerId, random, now) {
    if (playerId !== s.proprio) return null;
    if (s.phase === 'prise') return { type: 'allumer', payload: {}, key: `allumer-${s.manche}` };
    if (s.phase === 'jeu' && now - s.priseAt >= TENUE_MIN_MS + 1500)
      return { type: 'passer', payload: { n: s.prise }, key: `passer-${s.prise}` };
    if (s.phase === 'boum' && s.gageFait === null)
      return { type: 'gage', payload: { fait: random() < 0.5 }, key: `gage-${s.manche}` };
    return null;
  },
};
