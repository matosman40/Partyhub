import { z } from 'zod';
import type { GameContext, GameModule } from '@partyhub/shared';
import { freshDeck, markDrawn } from '../common/deck.js';
import { addPoints, directory, everyConnectedDone, fail, ok, rankEntries, shuffle } from '../common/engine.js';
import { dureeNarration } from '../common/narration.js';
import { narrateur, narrationVide, SILENCE, type EtatNarre } from '../common/narrateur.js';
import { communs, nom, passer, rang, SUITE, type EtatSoiree } from '../common/soiree.js';
import { AFFAIRES, FINS, NOMS_TRAITS, TRACES, TRAITS, type Fiche, type Trait } from './affaires.js';

/**
 * L’enquête impossible. Un coupable se cache parmi les joueurs. Chacun a une fiche : où il était, ce qu’il sent, ses
 * chaussures, ses poches. À chaque manche, la police trouve une trace du coupable, et chaque téléphone reçoit un
 * témoignage vrai sur quelqu’un d’autre. Le coupable peut mentir sur sa fiche ; un témoignage peut le trahir.
 */
export const enqueteSettingsSchema = z.object({
  affaires: z.number().int().min(1).max(3).default(1),
  debat: z.union([z.literal(60), z.literal(90), z.literal(120)]).default(90),
});
export type EnqueteSettings = z.infer<typeof enqueteSettingsSchema>;
export type EnquetePhase = 'ready' | 'crime' | 'fiche' | 'trace' | 'debat' | 'vote' | 'verdict' | 'final';

export const MANCHES = 3;
const FICHE_MS = 25_000;
const VOTE_MS = 30_000;
export const POINTS_BON_VOTE = 100;
export const POINTS_ARRESTATION = 50;
export const POINTS_EVASION = 200;
export const POINTS_COMPLICE = 150;
/** Un complice à partir de six joueurs : en dessous, les innocents seraient trop peu. */
export const AVEC_COMPLICE = 6;

const voteSchema = z.object({ choix: z.number().int().min(0).max(11) });
const videSchema = z.object({}).strict();

export interface Temoignage {
  sur: string;
  trait: Trait;
}
export interface EnqueteState extends EtatSoiree, EtatNarre {
  phase: EnquetePhase;
  settings: EnqueteSettings;
  programme: string[];
  numero: number;
  fiches: Record<string, Fiche>;
  coupable: string;
  complice: string | null;
  /** Traits trahis par les traces, un par manche. */
  traces: Trait[];
  manche: number;
  temoignages: Record<string, Temoignage[]>;
  prets: string[];
  votes: Record<string, string>;
  attrape: boolean | null;
  accuse: string | null;
}

const ids = (s: EnqueteState) => Object.keys(s.players);
const affaire = (s: EnqueteState) => AFFAIRES.find((a) => a.id === s.programme[s.numero - 1]) ?? AFFAIRES[0]!;
const texteTrace = (s: EnqueteState, i: number) => {
  const t = s.traces[i]!;
  return TRACES[t](s.fiches[s.coupable]![t]);
};
const mechants = (s: EnqueteState) => [s.coupable, ...(s.complice ? [s.complice] : [])];

/**
 * Fiches et traces d’une affaire. Chaque innocent partage une ou deux traces avec le coupable : il a de quoi être
 * soupçonné, mais jamais les trois. L’enquête a donc toujours une seule réponse.
 */
export function monterAffaire(joueurs: readonly string[], random: () => number) {
  const traces = shuffle(NOMS_TRAITS, random).slice(0, MANCHES);
  const [coupable, ...reste] = shuffle(joueurs, random) as [string, ...string[]];
  const tirer = (t: Trait, sauf?: string) =>
    shuffle(
      TRAITS[t].valeurs.filter((v) => v !== sauf),
      random,
    )[0]!;
  const fiches: Record<string, Fiche> = {
    [coupable]: Object.fromEntries(NOMS_TRAITS.map((t) => [t, tirer(t)])) as Fiche,
  };
  const modele = fiches[coupable]!;
  for (const id of reste) {
    const partages = shuffle(traces, random).slice(0, random() < 0.5 ? 1 : 2);
    fiches[id] = Object.fromEntries(
      NOMS_TRAITS.map((t) => [t, partages.includes(t) ? modele[t] : tirer(t, modele[t])]),
    ) as Fiche;
  }
  const complice = joueurs.length >= AVEC_COMPLICE ? reste[0]! : null;
  return { traces, coupable, complice, fiches };
}

/**
 * Un témoignage vrai par joueur et par manche, jamais deux fois le même. À la première et à la dernière manche, un
 * innocent voit forcément le coupable : son mensonge peut toujours être découvert.
 */
export function distribuerTemoignages(
  s: EnqueteState,
  manche: number,
  random: () => number,
): Record<string, Temoignage[]> {
  const trait = s.traces[manche - 1]!;
  const innocents = shuffle(
    ids(s).filter((id) => !mechants(s).includes(id)),
    random,
  );
  const clef = manche === 2 ? null : innocents[0]!;
  return Object.fromEntries(
    ids(s).map((id) => {
      const deja = s.temoignages[id] ?? [];
      const libre = (t: Temoignage) => !deja.some((d) => d.sur === t.sur && d.trait === t.trait);
      const force: Temoignage = { sur: s.coupable, trait };
      if (id === clef && libre(force)) return [id, [...deja, force]];
      const possibles = ids(s)
        .filter((x) => x !== id)
        .flatMap((sur) => NOMS_TRAITS.map((t) => ({ sur, trait: t })))
        .filter(libre);
      const choisi = shuffle(possibles, random)[0];
      return [id, choisi ? [...deja, choisi] : deja];
    }),
  );
}

const narre = narrateur<EnqueteState>((s) => {
  if (s.phase === 'ready' || s.phase === 'final') return [];
  const suivante = AFFAIRES.find((a) => a.id === s.programme[s.numero]);
  return [
    { texte: affaire(s).crime, bruit: affaire(s).bruit },
    ...s.traces.map((_, i) => ({ texte: texteTrace(s, i) })),
    { texte: FINS.attrape },
    { texte: FINS.echappe },
    ...(suivante ? [{ texte: suivante.crime, bruit: suivante.bruit }] : []),
  ];
});

function ouvrir(s: EnqueteState, ctx: GameContext): EnqueteState {
  if (s.numero >= s.programme.length) return passer(s, 'final', 0, ctx);
  const next: EnqueteState = {
    ...s,
    ...monterAffaire(ids(s), ctx.random),
    numero: s.numero + 1,
    manche: 0,
    temoignages: {},
    prets: [],
    votes: {},
    attrape: null,
    accuse: null,
  };
  return passer(next, 'crime', dureeNarration(affaire(next).crime) + 2500, ctx);
}

function manche(s: EnqueteState, ctx: GameContext): EnqueteState {
  if (s.manche >= MANCHES) return passer({ ...s, votes: {} }, 'vote', VOTE_MS, ctx);
  const n = s.manche + 1;
  const next = { ...s, manche: n, prets: [], temoignages: distribuerTemoignages(s, n, ctx.random) };
  return passer(next, 'trace', dureeNarration(texteTrace(next, n - 1)) + 1500, ctx);
}

function juger(s: EnqueteState, ctx: GameContext): EnqueteState {
  const compte = ids(s).map((id) => ({ id, n: Object.values(s.votes).filter((v) => v === id).length }));
  const max = Math.max(...compte.map((c) => c.n));
  const tete = compte.filter((c) => c.n === max && max > 0);
  // Égalité : le jury se dispute, et le coupable en profite.
  const accuse = tete.length === 1 ? tete[0]!.id : null;
  const attrape = accuse === s.coupable;
  let { points } = s;
  for (const id of ids(s)) {
    const mechant = mechants(s).includes(id);
    if (!mechant && s.votes[id] === s.coupable) points = addPoints(points, id, POINTS_BON_VOTE);
    if (!mechant && attrape) points = addPoints(points, id, POINTS_ARRESTATION);
  }
  if (!attrape) {
    points = addPoints(points, s.coupable, POINTS_EVASION);
    if (s.complice) points = addPoints(points, s.complice, POINTS_COMPLICE);
  }
  const fin = attrape ? FINS.attrape : FINS.echappe;
  return passer({ ...s, points, attrape, accuse }, 'verdict', dureeNarration(fin) + 7000, ctx);
}

function avance(s: EnqueteState, ctx: GameContext): EnqueteState {
  switch (s.phase) {
    case 'crime':
      return passer({ ...s, prets: [] }, 'fiche', FICHE_MS, ctx);
    case 'fiche':
      return manche(s, ctx);
    case 'trace':
      return passer({ ...s, prets: [] }, 'debat', s.settings.debat * 1000, ctx);
    case 'debat':
      return manche(s, ctx);
    case 'vote':
      return juger(s, ctx);
    case 'verdict':
      return ouvrir(s, ctx);
    default:
      return s;
  }
}
const suivre = (s: EnqueteState, ctx: GameContext) => narre.demander(avance(s, ctx));

function publicView(s: EnqueteState) {
  const enCours = s.phase !== 'ready' && s.phase !== 'final';
  const texte =
    s.phase === 'crime'
      ? affaire(s).crime
      : s.phase === 'trace'
        ? texteTrace(s, s.manche - 1)
        : s.phase === 'verdict'
          ? s.attrape
            ? FINS.attrape
            : FINS.echappe
          : '';
  const verdict = s.phase === 'verdict';
  return {
    mode: 'enquete-impossible' as const,
    phase: s.phase,
    numero: s.numero,
    total: s.programme.length,
    titre: enCours ? affaire(s).titre : '',
    texte,
    audio: s.audio[texte] ?? SILENCE,
    manche: s.manche,
    manches: MANCHES,
    /** Traces déjà trouvées. Elles restent affichées jusqu’au vote. */
    traces: enCours ? s.traces.slice(0, s.manche).map((t) => ({ trait: t, valeur: s.fiches[s.coupable]![t] })) : [],
    suspects: ids(s).map((id) => ({
      name: nom(s, id),
      voix: verdict ? Object.values(s.votes).filter((v) => v === id).length : 0,
      role: verdict
        ? id === s.coupable
          ? ('coupable' as const)
          : id === s.complice
            ? ('complice' as const)
            : null
        : null,
      accuse: verdict && id === s.accuse,
    })),
    attrape: verdict ? s.attrape : null,
    avecComplice: s.complice !== null,
    faits: s.phase === 'vote' ? Object.keys(s.votes).length : s.prets.length,
    attendus: ids(s).length,
    endsAt: s.endsAt,
    durationMs: s.dureeMs,
    ranking: rankEntries(s.players, s.points),
  };
}
export type EnquetePublic = ReturnType<typeof publicView>;

function privateView(s: EnqueteState, id: string) {
  const enCours = s.phase !== 'ready' && s.phase !== 'final' && s.phase !== 'crime';
  const role = id === s.coupable ? 'coupable' : id === s.complice ? 'complice' : 'innocent';
  return {
    points: s.points[id] ?? 0,
    rank: rang(s, id),
    role: enCours ? (role as 'coupable' | 'complice' | 'innocent') : null,
    /** Le coupable et son complice se connaissent. */
    partenaire:
      enCours && role === 'coupable'
        ? s.complice
          ? nom(s, s.complice)
          : null
        : enCours && role === 'complice'
          ? nom(s, s.coupable)
          : null,
    fiche: enCours ? (s.fiches[id] ?? null) : null,
    /** Pour le coupable : les traits que les traces ont trahis, à cacher. */
    trahis: enCours && role === 'coupable' ? s.traces.slice(0, s.manche) : [],
    temoignages: enCours
      ? (s.temoignages[id] ?? []).map((t) => ({
          name: nom(s, t.sur),
          trait: t.trait,
          valeur: s.fiches[t.sur]![t.trait],
        }))
      : [],
    pret: s.prets.includes(id),
    vote: id in s.votes,
    suspects: s.phase === 'vote' ? ids(s).map((x) => ({ name: nom(s, x), moi: x === id })) : [],
  };
}
export type EnquetePrivate = ReturnType<typeof privateView>;

export const enqueteImpossible: GameModule<EnqueteState, EnqueteSettings> = {
  manifest: {
    id: 'enquete-impossible',
    name: 'L’enquête impossible',
    description:
      'Un crime idiot, un commissaire fatigué et un coupable parmi vous. Croisez les fiches et les témoignages, trouvez qui ment, et votez avant le dessert.',
    icon: '🚬',
    category: 'role',
    version: '1.0.0',
    apiVersion: 1,
    minPlayers: 3,
    maxPlayers: 10,
    durationMin: 12,
    notice: {
      goal: 'Trouver le coupable. Ou ne pas se faire prendre.',
      steps: [
        'Votre téléphone vous donne un rôle secret et une fiche : où vous étiez, votre odeur, vos chaussures, vos poches.',
        'Trois fois de suite, la police trouve une trace du coupable. La TV l’affiche.',
        'Chaque téléphone reçoit aussi un témoignage, toujours vrai, sur un autre joueur.',
        'Débattez : demandez à chacun sa fiche. Seul le coupable a les trois traces, mais il a le droit de mentir.',
        'Votez. Bon vote : 100 points, et 50 de plus si le coupable est arrêté. S’il s’échappe, il en gagne 200.',
      ],
      tips: [
        'À partir de six joueurs, un complice protège le coupable et sait qui il est.',
        'Un témoignage contredit quelqu’un ? L’un des deux ment. Faites du bruit.',
        'En cas d’égalité au vote, le coupable s’échappe.',
      ],
    },
  },
  settingsSchema: enqueteSettingsSchema,
  defaultSettings: enqueteSettingsSchema.parse({}),
  actions: { pret: videSchema, vote: voteSchema },

  initialize: (settings, players) => ({
    phase: 'ready',
    settings: enqueteSettingsSchema.parse(settings),
    players: directory(players),
    points: Object.fromEntries(players.map((p) => [p.id, 0])),
    programme: [],
    numero: 0,
    fiches: {},
    coupable: '',
    complice: null,
    traces: [],
    manche: 0,
    temoignages: {},
    prets: [],
    votes: {},
    attrape: null,
    accuse: null,
    ...narrationVide(),
    endsAt: 0,
    dureeMs: 0,
  }),
  ...communs<EnqueteState>(),

  start(s, ctx) {
    if (s.phase !== 'ready') return fail('La partie a déjà commencé');
    if (ids(s).length < 3) return fail('Il faut au moins trois joueurs');
    const programme = freshDeck(
      'enquete-impossible',
      AFFAIRES.map((a) => a.id),
      ctx.random,
    ).slice(0, s.settings.affaires);
    programme.forEach((id) => markDrawn('enquete-impossible', id));
    return ok(narre.demander(ouvrir({ ...s, programme }, ctx)));
  },

  handleAction(s, p, type, payload, ctx) {
    if (!(p.id in s.players)) return fail('Joueur inconnu dans cette partie');
    if (type === 'pret') {
      if (s.phase !== 'fiche' && s.phase !== 'debat') return fail('Ce n’est pas le moment');
      if (s.prets.includes(p.id)) return ok(s);
      const next = { ...s, prets: [...s.prets, p.id] };
      return ok(everyConnectedDone(ctx, ids(s), (id) => next.prets.includes(id)) ? suivre(next, ctx) : next);
    }
    if (type === 'vote') {
      if (s.phase !== 'vote') return fail('Pas de vote maintenant');
      if (p.id in s.votes) return fail('Vote déjà enregistré');
      const parsed = voteSchema.safeParse(payload);
      const pour = parsed.success ? ids(s)[parsed.data.choix] : undefined;
      if (!pour) return fail('Suspect inconnu');
      if (pour === p.id) return fail('On ne se dénonce pas soi-même');
      const next = { ...s, votes: { ...s.votes, [p.id]: pour } };
      return ok(everyConnectedDone(ctx, ids(s), (id) => id in next.votes) ? juger(next, ctx) : next);
    }
    return fail('Action inconnue');
  },

  pendingJob: narre.pendingJob,
  runJob: (job) => narre.runJob(job),
  completeJob: (s, id, outcome) => narre.completeJob(s, id, outcome),
  onTimer: (s, key, ctx) => (key === SUITE ? suivre(s, ctx) : s),
  nextRound: suivre,
  end: (s, ctx) => passer({ ...s, enCours: null }, 'final', 0, ctx),
  getPublicState: publicView,
  getPlayerState: privateView,
  getHostState: () => ({}),

  suggest(s, id, random) {
    if ((s.phase === 'fiche' || s.phase === 'debat') && !s.prets.includes(id))
      return { type: 'pret', payload: {}, key: `pret-${s.numero}-${s.phase}-${s.manche}` };
    if (s.phase === 'vote' && !(id in s.votes)) {
      const choix = ids(s).flatMap((x, i) => (x === id ? [] : [i]));
      return { type: 'vote', payload: { choix: choix[Math.floor(random() * choix.length)]! }, key: `vote-${s.numero}` };
    }
    return null;
  },
};
