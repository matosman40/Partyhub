import { z } from 'zod';
import type { GameContext, GameModule, PlayerRef } from '@partyhub/shared';
import {
  addPoints,
  directory,
  everyConnectedDone,
  fail,
  normalizeText,
  ok,
  rankEntries,
  shuffle,
} from '../common/engine.js';
import { freshDeck, markDrawn } from '../common/deck.js';
import { ANSWER_MAX } from './limits.js';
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
 * Mort de rire : une soirée animée par la Faucheuse. Chaque tour enchaîne trois épreuves, puis un bilan avec un gage
 * pour le dernier ; le testament final clôt la partie.
 *
 * - accusation : on vote pour un joueur ; suivre la foule rapporte, être condamné aussi (compensation posthume) ;
 * - duel : deux joueurs (ou trois) répondent à la même phrase, les autres choisissent ;
 * - bluff : une histoire vraie à compléter, chacun invente une fausse fin, puis cherche la vraie ;
 * - testament : tout le monde répond à la même phrase, points doublés.
 */

const texts = z.array(z.string().min(1)).min(1);
const DATA = z
  .object({
    accusations: texts,
    duels: texts,
    testaments: texts,
    bluffs: z.array(z.object({ q: z.string().min(1), r: z.string().min(1) })).min(1),
    gages: texts,
    repliques: z.object({
      accusation: texts,
      duel: texts,
      bluff: texts,
      testament: texts,
      bilan: texts,
      final: texts,
    }),
  })
  .parse(raw);

const RECETTES: RecettesIa = {
  accusations: {
    quoi: 'Accusation absurde ou macabre, question commençant par « Qui » et désignant un joueur de la table.',
    exemples: DATA.accusations,
    combien: 10,
    max: 120,
    valide: (c) => c.startsWith('Qui ') && c.includes('?'),
  },
  duels: {
    quoi: 'Amorce à laquelle deux joueurs répondent par une phrase drôle. Groupe nominal, sans donner de réponse.',
    exemples: DATA.duels,
    combien: 12,
    max: 100,
  },
  testaments: {
    quoi: 'Dernière consigne avant de mourir, à laquelle chacun répond par écrit.',
    exemples: DATA.testaments,
    combien: 5,
    max: 100,
  },
};

export const mortSettingsSchema = z.object({
  tours: z.number().int().min(1).max(4).default(2),
  writeSeconds: z.number().int().min(30).max(120).default(60),
  voteSeconds: z.number().int().min(10).max(60).default(25),
});
export type MortSettings = z.infer<typeof mortSettingsSchema>;

export { ANSWER_MAX };
const INTRO_MS = 6500;
const REVEAL_MS = 8000;
const BILAN_MS = 15_000;
const TIMER = 'suite';
/** Duel à égalité : signal après une attente surprise, puis quelques secondes pour appuyer. */
const FEU = 'feu';
const ECLAIR_MS = 12_000;
const ECLAIR_LIMITE_MS = 4000;

const CROWD = 100;
const CONDEMNED = 150;
const DUEL_POOL = 500;
const DUEL_KO = 250;
const TRUTH = 500;
const FOOLED = 250;
const WILL_VOTE = 300;

export type Epreuve = 'accusation' | 'duel' | 'bluff' | 'testament';
export type MortPhase = 'ready' | 'intro' | 'write' | 'vote' | 'eclair' | 'reveal' | 'bilan' | 'final';
type Step = Epreuve | 'bilan';

/** Réponse soumise au vote. `authors` vide : la vérité, ou une réponse de la Faucheuse. */
interface Option {
  id: string;
  text: string;
  authors: string[];
  truth: boolean;
}

interface Duel {
  prompt: string;
  authors: string[];
}

export interface MortState {
  phase: MortPhase;
  settings: MortSettings;
  steps: Step[];
  step: number;
  players: Record<string, string>;
  points: Record<string, number>;
  decks: { accusations: string[]; duels: string[]; testaments: string[]; bluffs: Array<{ q: string; r: string }> };
  gages: string[];
  line: string;
  prompt: string;
  duels: Duel[];
  duel: number;
  answers: Record<string, string>;
  options: Option[];
  /** votant -> option (ou joueur accusé). */
  votes: Record<string, string>;
  gains: Record<string, number>;
  /** Épreuve éclair qui départage un duel : les ex æquo, ceux partis trop tôt, et le plus rapide. */
  eclair: { joueurs: string[]; go: boolean; elimines: string[]; gagnant: string | null } | null;
  /** Dernier du tour et son gage. */
  gage: { playerId: string; text: string } | null;
  endsAt: number;
  /** Cartes de l’IA : travail en cours, puis vrai quand elle en a fourni. */
  iaJob: string | null;
  ia: boolean;
}

const writeSchema = z.object({ text: z.string().trim().min(1).max(ANSWER_MAX) });
const voteSchema = z.object({ choice: z.string().min(1).max(64) });

const ids = (s: MortState) => Object.keys(s.players);
const current = (s: MortState): Step => s.steps[s.step] ?? 'testament';
const isEpreuve = (step: Step): step is Epreuve => step !== 'bilan';

function pick<T>(items: readonly T[], random: () => number): T {
  return items[Math.floor(random() * items.length)] ?? items[0]!;
}

function arm(s: MortState, phase: MortPhase, ms: number, ctx: GameContext): MortState {
  ctx.cancel(TIMER);
  ctx.schedule(TIMER, ms);
  return { ...s, phase, endsAt: ctx.now() + ms };
}

/** Groupes de deux ; à effectif impair, le dernier groupe compte trois joueurs. */
export function pairUp(players: readonly string[], random: () => number): string[][] {
  const order = shuffle(players, random);
  const groups: string[][] = [];
  while (order.length >= 2) groups.push(order.splice(0, order.length === 3 ? 3 : 2));
  return groups;
}

function openStep(s: MortState, ctx: GameContext): MortState {
  const step = current(s);
  const clean: MortState = {
    ...s,
    answers: {},
    votes: {},
    gains: {},
    options: [],
    duels: [],
    duel: 0,
    eclair: null,
    prompt: '',
    line: pick(DATA.repliques[step], ctx.random),
  };
  if (!isEpreuve(step)) {
    const ranking = rankEntries(s.players, s.points);
    const last = ranking.at(-1);
    const [gage, ...gages] = s.gages;
    markDrawn('mort:gages', gage);
    return arm(
      { ...clean, gages, gage: last && gage ? { playerId: last.playerId, text: gage } : null },
      'bilan',
      BILAN_MS,
      ctx,
    );
  }
  return arm({ ...clean, gage: null }, 'intro', INTRO_MS, ctx);
}

/** L’épreuve commence vraiment : tirage de la consigne, puis écriture ou vote. */
function begin(s: MortState, ctx: GameContext): MortState {
  const step = current(s);
  const decks = { ...s.decks };
  if (step === 'accusation') {
    const [prompt = '', ...rest] = decks.accusations;
    markDrawn('mort:accusations', prompt);
    return openVote({ ...s, prompt, decks: { ...decks, accusations: rest } }, ctx);
  }
  const ms = s.settings.writeSeconds * 1000;
  if (step === 'duel') {
    const groups = pairUp(ids(s), ctx.random);
    const duels = groups.map((authors, i) => ({ authors, prompt: decks.duels[i] ?? pick(DATA.duels, ctx.random) }));
    for (const duel of duels) markDrawn('mort:duels', duel.prompt);
    return arm({ ...s, duels, decks: { ...decks, duels: decks.duels.slice(groups.length) } }, 'write', ms, ctx);
  }
  if (step === 'bluff') {
    const [fact, ...rest] = decks.bluffs;
    markDrawn('mort:bluffs', fact);
    // La vérité reste dans l’état du serveur : elle ne sort qu’avec les réponses, mélangée.
    return arm(
      {
        ...s,
        prompt: fact?.q ?? '',
        options: [{ id: 'vrai', text: fact?.r ?? '', authors: [], truth: true }],
        decks: { ...decks, bluffs: rest },
      },
      'write',
      ms,
      ctx,
    );
  }
  const [prompt = '', ...rest] = decks.testaments;
  markDrawn('mort:testaments', prompt);
  return arm({ ...s, prompt, decks: { ...decks, testaments: rest } }, 'write', ms, ctx);
}

/** Réponses identiques regroupées : leurs auteurs partagent les votes. */
function groupAnswers(s: MortState, authors: readonly string[]): Option[] {
  const groups = new Map<string, Option>();
  for (const id of authors) {
    const text = s.answers[id];
    if (!text) continue;
    const key = normalizeText(text) || text;
    const known = groups.get(key);
    if (known) known.authors.push(id);
    else groups.set(key, { id: '', text, authors: [id], truth: false });
  }
  return [...groups.values()];
}

/** L’ordre et les identifiants ne disent rien de l’auteur. */
const anonymous = (options: Option[], random: () => number) =>
  shuffle(options, random).map((option, i) => ({ ...option, id: `r${i}` }));

function openVote(s: MortState, ctx: GameContext): MortState {
  const step = current(s);
  const ms = s.settings.voteSeconds * 1000;
  const base = { ...s, votes: {}, gains: {}, eclair: null };
  if (step === 'accusation') return arm(base, 'vote', ms, ctx);
  if (step === 'duel') {
    const duel = s.duels[s.duel];
    if (!duel) return nextStep(s, ctx);
    const options = groupAnswers(s, duel.authors);
    // Personne n’a écrit : rien à départager.
    if (options.length === 0) return openVote({ ...s, duel: s.duel + 1 }, ctx);
    const next = { ...base, prompt: duel.prompt, options: anonymous(options, ctx.random) };
    // Un seul a répondu : victoire par abandon.
    if (options.length === 1) return reveal(next, ctx);
    return arm(next, 'vote', ms, ctx);
  }
  const options = groupAnswers(s, ids(s));
  if (step === 'bluff') {
    const truth = s.options.find((o) => o.truth);
    return arm({ ...base, options: anonymous(truth ? [...options, truth] : options, ctx.random) }, 'vote', ms, ctx);
  }
  if (options.length === 0) return nextStep(s, ctx);
  return arm({ ...base, options: anonymous(options, ctx.random) }, 'vote', ms, ctx);
}

/** Joueurs appelés à voter. Un auteur ne vote pas dans son duel, sauf s’il n’y a que des auteurs (trois joueurs). */
function voters(s: MortState): string[] {
  if (current(s) !== 'duel') return ids(s);
  const authors = s.duels[s.duel]?.authors ?? [];
  const others = ids(s).filter((id) => !authors.includes(id));
  return others.length > 0 ? others : ids(s);
}

function tally(s: MortState): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const [voter, choice] of Object.entries(s.votes)) out.set(choice, [...(out.get(choice) ?? []), voter]);
  return out;
}

/** Fin d’un vote. À trois ou quatre, un duel finit souvent à égalité : le plus rapide des ex æquo l’emporte. */
function settle(s: MortState, ctx: GameContext): MortState {
  if (current(s) !== 'duel' || s.options.length < 2) return reveal(s, ctx);
  const votes = tally(s);
  const count = (o: Option) => votes.get(o.id)?.length ?? 0;
  const top = Math.max(...s.options.map(count));
  const tied = s.options.filter((o) => count(o) === top);
  const joueurs = tied.flatMap((o) => o.authors).filter((id) => ctx.connectedPlayerIds().includes(id));
  if (tied.length < 2 || joueurs.length < 2) return reveal(s, ctx);
  ctx.schedule(FEU, 2500 + Math.floor(ctx.random() * 3500));
  return arm({ ...s, eclair: { joueurs, go: false, elimines: [], gagnant: null } }, 'eclair', ECLAIR_MS, ctx);
}

function reveal(s: MortState, ctx: GameContext): MortState {
  ctx.cancel(FEU);
  const gains: Record<string, number> = {};
  const give = (id: string, points: number) => {
    if (points > 0) gains[id] = (gains[id] ?? 0) + points;
  };
  const votes = tally(s);
  const total = Object.keys(s.votes).length;
  const step = current(s);

  if (step === 'accusation') {
    const top = Math.max(0, ...[...votes.values()].map((v) => v.length));
    for (const [target, who] of votes) {
      if (who.length !== top) continue;
      give(target, CONDEMNED);
      for (const voter of who) give(voter, CROWD);
    }
  } else if (step === 'duel') {
    if (s.options.length === 1) for (const id of s.options[0]?.authors ?? []) give(id, DUEL_POOL / 2);
    else
      for (const option of s.options) {
        const count = votes.get(option.id)?.length ?? 0;
        if (!count) continue;
        const share = Math.round((DUEL_POOL * count) / total / 10) * 10 + (count === total && total > 1 ? DUEL_KO : 0);
        for (const id of option.authors) give(id, share);
      }
    if (s.eclair?.gagnant) give(s.eclair.gagnant, DUEL_KO);
  } else if (step === 'bluff') {
    for (const option of s.options) {
      const who = votes.get(option.id) ?? [];
      if (option.truth) for (const voter of who) give(voter, TRUTH);
      else for (const id of option.authors) give(id, FOOLED * who.filter((v) => !option.authors.includes(v)).length);
    }
  } else {
    for (const option of s.options)
      for (const id of option.authors) give(id, WILL_VOTE * (votes.get(option.id)?.length ?? 0));
  }

  let points = s.points;
  for (const [id, gain] of Object.entries(gains)) points = addPoints(points, id, gain);
  // Beaucoup de réponses à lire : la révélation dure plus longtemps.
  const ms = REVEAL_MS + Math.max(0, s.options.length - 3) * 900;
  return arm({ ...s, points, gains }, 'reveal', ms, ctx);
}

function nextStep(s: MortState, ctx: GameContext): MortState {
  if (s.step + 1 >= s.steps.length) return finish(s, ctx);
  return openStep({ ...s, step: s.step + 1 }, ctx);
}

function finish(s: MortState, ctx: GameContext): MortState {
  ctx.cancel(TIMER);
  ctx.cancel(FEU);
  return { ...s, phase: 'final', endsAt: 0, line: pick(DATA.repliques.final, ctx.random) };
}

function forward(s: MortState, ctx: GameContext): MortState {
  switch (s.phase) {
    case 'intro':
      return begin(s, ctx);
    case 'write':
      return openVote(s, ctx);
    case 'vote':
      return settle(s, ctx);
    case 'eclair':
      return reveal(s, ctx);
    case 'reveal':
      if (current(s) === 'duel' && s.duel + 1 < s.duels.length) return openVote({ ...s, duel: s.duel + 1 }, ctx);
      return nextStep(s, ctx);
    case 'bilan':
      return nextStep(s, ctx);
    default:
      return s;
  }
}

function pendingIds(s: MortState): string[] {
  if (s.phase === 'write') return ids(s).filter((id) => !(id in s.answers));
  if (s.phase === 'vote') return voters(s).filter((id) => !(id in s.votes));
  return [];
}

const TITLES: Record<Step, { title: string; rule: string; icon: string }> = {
  accusation: {
    title: 'Le procès',
    icon: '⚖️',
    rule: 'Votez en secret pour un coupable. Suivre la foule rapporte 100, être condamné 150.',
  },
  duel: {
    title: 'Duel à mort',
    icon: '⚔️',
    rule: 'Deux joueurs, une même phrase. Le public choisit la réponse la plus drôle.',
  },
  bluff: {
    title: 'Mort idiote',
    icon: '🪦',
    rule: 'Histoire vraie. Inventez une fausse fin, puis trouvez la vraie : 500 points. Chaque pigeon : 250.',
  },
  testament: { title: 'Le testament', icon: '📜', rule: 'Une phrase pour tous. Chaque vote reçu vaut 300 points.' },
  bilan: { title: 'Le bilan', icon: '💀', rule: '' },
};

const FAKE_ANSWERS = ['Une chaussette', 'Votre belle-mère', 'Un kebab tiède', 'Mon avocat', 'Trois fois rien'];

export const mortDeRire: GameModule<MortState, MortSettings> = {
  manifest: {
    id: 'mort-de-rire',
    category: 'quiz',
    name: 'Mort de rire',
    description:
      'La Faucheuse anime la soirée : procès sans preuves, duels de vacheries, morts idiotes et testament final. Réservé aux adultes.',
    icon: '⚰️',
    version: '1.1.0',
    apiVersion: 1,
    minPlayers: 3,
    maxPlayers: 12,
    durationMin: 25,
    notice: {
      goal: 'Faire rire, mentir et survivre au classement.',
      steps: [
        'Le procès : votez pour le coupable idéal. Suivre la majorité rapporte, être condamné aussi.',
        'Duel à mort : deux joueurs complètent la même phrase, les autres choisissent la plus drôle.',
        'Mort idiote : une histoire vraie à compléter. Inventez une fausse fin, puis démasquez la vraie.',
        'À la fin de chaque tour, le dernier du classement reçoit un gage.',
        'Le testament : tout le monde répond, et chaque vote vaut 300 points.',
      ],
      tips: [
        'Un duel à égalité ? Les ex æquo se départagent au réflexe.',
        'Meilleur de quatre à huit joueurs.',
        'Un gage se refuse toujours : la Faucheuse boude, c’est tout.',
        'Deux tours durent environ vingt-cinq minutes. Un seul tour suffit pour essayer.',
      ],
    },
  },

  settingsSchema: mortSettingsSchema,
  defaultSettings: mortSettingsSchema.parse({}),
  actions: { write: writeSchema, vote: voteSchema, eclair: z.object({}).passthrough() },

  initialize(settings, players, ctx) {
    const parsed = mortSettingsSchema.parse(settings);
    const steps: Step[] = [];
    for (let i = 0; i < parsed.tours; i++) steps.push('accusation', 'duel', 'bluff', 'bilan');
    steps.push('testament');
    return {
      phase: 'ready',
      settings: parsed,
      steps,
      step: 0,
      players: directory(players),
      points: Object.fromEntries(players.map((p) => [p.id, 0])),
      decks: {
        accusations: freshDeck('mort:accusations', DATA.accusations, ctx.random),
        duels: freshDeck('mort:duels', DATA.duels, ctx.random),
        testaments: freshDeck('mort:testaments', DATA.testaments, ctx.random),
        bluffs: freshDeck('mort:bluffs', DATA.bluffs, ctx.random),
      },
      gages: freshDeck('mort:gages', DATA.gages, ctx.random),
      line: '',
      prompt: '',
      duels: [],
      duel: 0,
      answers: {},
      options: [],
      votes: {},
      gains: {},
      eclair: null,
      gage: null,
      endsAt: 0,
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
    if (ids(s).length < 3) return fail('Il faut au moins trois vivants');
    return ok(openStep({ ...s, iaJob: nouveauTravailIa(ctx) }, ctx));
  },

  pendingJob: (s) => travailIa(s.iaJob, s.phase),
  runJob: (_job, ctx, signal) => ecrireCartes(RECETTES, ctx, signal),
  completeJob(s, jobId, outcome) {
    if (jobId !== s.iaJob) return s;
    const cartes = cartesRecues(outcome);
    const ia = Object.values(cartes).some((list) => list.length > 0);
    const decks = { ...s.decks };
    for (const nom of ['accusations', 'duels', 'testaments'] as const) decks[nom] = meler(cartes[nom], decks[nom]);
    return { ...s, iaJob: null, ia, decks };
  },

  handleAction(s, p, type, payload, ctx) {
    if (!(p.id in s.players)) return fail('Joueur inconnu dans cette partie');

    if (type === 'write') {
      if (s.phase !== 'write') return fail('Trop tard, la Faucheuse a ramassé les copies');
      if (p.id in s.answers) return fail('Réponse déjà envoyée');
      const parsed = writeSchema.safeParse(payload);
      if (!parsed.success) return fail(`Entre 1 et ${ANSWER_MAX} caractères`);
      const { text } = parsed.data;
      const truth = s.options.find((o) => o.truth);
      if (truth && normalizeText(text) === normalizeText(truth.text)) {
        return fail('Aïe : c’est la vraie réponse ! Inventez un mensonge, et gardez votre secret.');
      }
      const next = { ...s, answers: { ...s.answers, [p.id]: text } };
      return ok(everyConnectedDone(ctx, ids(s), (id) => id in next.answers) ? openVote(next, ctx) : next);
    }

    if (type === 'vote') {
      if (s.phase !== 'vote') return fail('Pas de vote en cours');
      if (!voters(s).includes(p.id)) return fail('C’est votre duel : laissez les autres juger');
      if (p.id in s.votes) return fail('Vote déjà enregistré');
      const parsed = voteSchema.safeParse(payload);
      if (!parsed.success) return fail('Vote invalide');
      const { choice } = parsed.data;
      if (current(s) === 'accusation') {
        if (!(choice in s.players)) return fail('Joueur inconnu');
      } else {
        const option = s.options.find((o) => o.id === choice);
        if (!option) return fail('Réponse inconnue');
        if (option.authors.includes(p.id)) return fail('Voter pour soi, même mort, ça ne se fait pas');
      }
      const next = { ...s, votes: { ...s.votes, [p.id]: choice } };
      return ok(everyConnectedDone(ctx, voters(s), (id) => id in next.votes) ? settle(next, ctx) : next);
    }
    if (type === 'eclair') {
      const { eclair } = s;
      if (s.phase !== 'eclair' || !eclair) return fail('Trop tard');
      if (!eclair.joueurs.includes(p.id) || eclair.elimines.includes(p.id)) return fail('Vous n’êtes plus en course');
      if (eclair.go) return ok(reveal({ ...s, eclair: { ...eclair, gagnant: p.id } }, ctx));
      // Parti avant le signal : éliminé. Le dernier en course gagne sans rien faire.
      const elimines = [...eclair.elimines, p.id];
      const reste = eclair.joueurs.filter((id) => !elimines.includes(id));
      if (reste.length === 1) return ok(reveal({ ...s, eclair: { ...eclair, elimines, gagnant: reste[0]! } }, ctx));
      return ok({ ...s, eclair: { ...eclair, elimines } });
    }
    return fail('Action inconnue');
  },

  onTimer(s, key, ctx) {
    if (key === FEU) {
      if (s.phase !== 'eclair' || !s.eclair) return s;
      return arm({ ...s, eclair: { ...s.eclair, go: true } }, 'eclair', ECLAIR_LIMITE_MS, ctx);
    }
    return key === TIMER ? forward(s, ctx) : s;
  },
  nextRound(s, ctx) {
    return forward(s, ctx);
  },
  calculateScores(s) {
    return rankEntries(s.players, s.points);
  },
  end(s, ctx) {
    return finish(s, ctx);
  },

  getPublicState(s) {
    const step = current(s);
    const revealing = s.phase === 'reveal';
    const votes = tally(s);
    const name = (id: string) => s.players[id] ?? '?';
    const epreuves = s.steps.filter((x) => x !== 'bilan').length;
    return {
      phase: s.phase,
      ia: s.ia,
      kind: step,
      ...TITLES[step],
      number: s.steps.slice(0, s.step + 1).filter((x) => x !== 'bilan').length,
      total: epreuves,
      line: s.line,
      endsAt: s.endsAt,
      durationMs: (s.phase === 'write' ? s.settings.writeSeconds : s.settings.voteSeconds) * 1000,
      // Pendant l’écriture d’un duel, chacun a sa phrase : elle n’est que sur son téléphone.
      prompt: s.phase === 'intro' || (step === 'duel' && s.phase === 'write') ? null : s.prompt,
      duel: step === 'duel' && s.duels.length > 0 ? { index: s.duel + 1, total: s.duels.length } : null,
      duelists: step === 'duel' && (s.phase === 'vote' || revealing) ? (s.duels[s.duel]?.authors ?? []).map(name) : [],
      candidates: step === 'accusation' ? Object.entries(s.players).map(([id, n]) => ({ id, name: n })) : [],
      options:
        s.phase === 'vote' || revealing
          ? s.options.map((o) => ({
              id: o.id,
              text: o.text,
              ...(revealing
                ? { truth: o.truth, authors: o.authors.map(name), voters: (votes.get(o.id) ?? []).map(name) }
                : {}),
            }))
          : [],
      eclair: s.eclair
        ? {
            go: s.eclair.go,
            joueurs: s.eclair.joueurs.map(name),
            elimines: s.eclair.elimines.map(name),
            gagnant: s.eclair.gagnant ? name(s.eclair.gagnant) : null,
          }
        : null,
      verdict:
        revealing && step === 'accusation'
          ? Object.keys(s.players)
              .map((id) => ({ id, name: name(id), voters: (votes.get(id) ?? []).map(name) }))
              .filter((x) => x.voters.length > 0)
              .sort((a, b) => b.voters.length - a.voters.length || a.name.localeCompare(b.name, 'fr'))
          : [],
      gage: s.phase === 'bilan' && s.gage ? { name: name(s.gage.playerId), text: s.gage.text } : null,
      pending: pendingIds(s).map(name),
      ranking: rankEntries(s.players, s.points),
    };
  },

  getPlayerState(s, playerId) {
    const step = current(s);
    const duel = step === 'duel' ? s.duels.find((d) => d.authors.includes(playerId)) : undefined;
    const mine = s.options.find((o) => o.authors.includes(playerId));
    return {
      points: s.points[playerId] ?? 0,
      rank: rankEntries(s.players, s.points).find((e) => e.playerId === playerId)?.rank ?? null,
      // Phrase à compléter sur ce téléphone.
      prompt: s.phase === 'write' ? (duel?.prompt ?? s.prompt) : null,
      answer: s.answers[playerId] ?? null,
      eclair:
        s.phase === 'eclair' && s.eclair?.joueurs.includes(playerId)
          ? { elimine: s.eclair.elimines.includes(playerId) }
          : null,
      canVote: s.phase === 'vote' && voters(s).includes(playerId),
      ownOption: s.phase === 'vote' ? (mine?.id ?? null) : null,
      myVote: s.votes[playerId] ?? null,
      gained: s.phase === 'reveal' ? (s.gains[playerId] ?? 0) : null,
      gage: s.phase === 'bilan' && s.gage?.playerId === playerId ? s.gage.text : null,
    };
  },

  getHostState(s) {
    return { pending: pendingIds(s).map((id) => s.players[id] ?? '?') };
  },
  isFinished(s) {
    return s.phase === 'final';
  },

  suggest(s, playerId, random) {
    const key = `${s.step}-${s.duel}-${s.phase}`;
    if (s.phase === 'write' && !(playerId in s.answers)) {
      return { type: 'write', payload: { text: pick(FAKE_ANSWERS, random) }, key };
    }
    if (s.phase === 'eclair' && s.eclair?.go && s.eclair.joueurs.includes(playerId)) {
      return { type: 'eclair', payload: {}, key: `${key}-go`, delayMs: 400 + random() * 500 };
    }
    if (s.phase !== 'vote' || playerId in s.votes || !voters(s).includes(playerId)) return null;
    const choices =
      current(s) === 'accusation' ? ids(s) : s.options.filter((o) => !o.authors.includes(playerId)).map((o) => o.id);
    return choices.length > 0 ? { type: 'vote', payload: { choice: pick(choices, random) }, key } : null;
  },
};
