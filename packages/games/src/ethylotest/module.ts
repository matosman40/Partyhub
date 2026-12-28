import { z } from 'zod';
import type { GameContext, GameModule, PlayerRef } from '@partyhub/shared';
import { freshDeck, markDrawn } from '../common/deck.js';
import { directory, everyConnectedDone, fail, ok, rankEntries, shuffle } from '../common/engine.js';
import { AVIS, MESURE_MS, PRISE_MS, moyenne, palier, type Avis, type EpreuveId } from './mesures.js';
import { cartesRecues, ecrireCartes, nouveauTravailIa, travailIa, type RecettesIa } from '../common/ia-cartes.js';
import raw from './textes.fr.json' with { type: 'json' };

/**
 * L’Éthylotest de la honte : quatre épreuves au téléphone, à refaire au fil de la soirée. La TV garde les mesures
 * précédentes de chacun et trace sa courbe. Un jeu pour rire : il ne mesure pas l’alcool, et l’écran le dit.
 */

const texts = z.array(z.string().min(1)).min(1);
const DATA = z.object({ phrases: texts, diagnostics: z.array(texts).length(5) }).parse(raw);
const DECK = 'ethylotest:phrases';

const RECETTES: RecettesIa = {
  phrases: {
    quoi: 'Virelangue original et drôle, très difficile à prononcer, une seule phrase, avec des sons proches qui se bousculent.',
    exemples: DATA.phrases,
    combien: 10,
    max: 130,
  },
};

export const ethylotestSettingsSchema = z.object({
  /** Lire une phrase imprononçable devant les autres : l’épreuve la plus longue. */
  phrase: z.boolean().default(true),
});
export type EthylotestSettings = z.infer<typeof ethylotestSettingsSchema>;

export type EthylotestPhase = 'ready' | 'annonce' | 'epreuve' | 'bilan' | 'final';

export const FICHES: Record<EpreuveId, { icon: string; title: string; rule: string }> = {
  statue: {
    icon: '🗿',
    title: 'La statue',
    rule: 'Bras tendu, téléphone devant vous, sur un pied si vous osez. Ne bougez plus.',
  },
  plateau: {
    icon: '🍸',
    title: 'Le serveur',
    rule: 'Téléphone à plat sur la paume : un tour complet sur vous-même, lentement, sans renverser le verre.',
  },
  doigt: {
    icon: '🎯',
    title: 'Le doigt',
    rule: 'Dix cibles, un doigt. Touchez-les vite, sans taper à côté.',
  },
  phrase: {
    icon: '👅',
    title: 'La langue',
    rule: 'Chacun lit sa phrase à voix haute, d’un trait. Les autres jugent la diction.',
  },
};

const TIMER = 'suite';
const ANNONCE_MS = 8000;
const MARGE_MS = 5000;
const LECTURE_MS = 30_000;
const BILAN_MS = 7000;
/** Mesures gardées par joueur, pour la courbe. */
export const HISTORIQUE = 6;

/** Mesures de la soirée, par joueur : elles survivent d’une partie à l’autre tant que le serveur tourne. */
const soiree = new Map<string, number[]>();
export function oublierMesures(): void {
  soiree.clear();
}

export interface EthylotestState {
  phase: EthylotestPhase;
  settings: EthylotestSettings;
  players: Record<string, string>;
  epreuves: EpreuveId[];
  index: number;
  /** Notes par épreuve et par joueur ; null : téléphone incapable de mesurer, l’épreuve ne compte pas pour lui. */
  notes: Partial<Record<EpreuveId, Record<string, number | null>>>;
  /** Épreuve de la langue : lecteurs à venir, phrase et avis en cours. */
  lecteurs: string[];
  lecteur: string;
  phrase: string;
  avis: Record<string, Avis>;
  courbes: Record<string, number[]>;
  diagnostics: Record<string, string>;
  startedAt: number;
  endsAt: number;
  dureeMs: number;
  /** Phrases de l’IA : travail en cours, puis phrases reçues, lues en premier. */
  iaJob: string | null;
  phrasesIa: string[];
}

const noteSchema = z.object({ note: z.number().int().min(0).max(100).nullable() });
const avisSchema = z.object({ avis: z.enum(['net', 'pateux', 'martien']) });

const ids = (s: EthylotestState) => Object.keys(s.players);
const nom = (s: EthylotestState, id: string) => s.players[id] ?? '?';
const epreuveDe = (s: EthylotestState): EpreuveId => s.epreuves[Math.max(0, s.index)] ?? 'statue';

function go(s: EthylotestState, phase: EthylotestPhase, ms: number, ctx: GameContext): EthylotestState {
  ctx.cancel(TIMER);
  if (ms > 0) ctx.schedule(TIMER, ms);
  return { ...s, phase, startedAt: ctx.now(), endsAt: ms > 0 ? ctx.now() + ms : 0, dureeMs: ms };
}

const total = (s: EthylotestState, id: string) => moyenne(s.epreuves.map((e) => s.notes[e]?.[id]));

function finir(s: EthylotestState, ctx: GameContext): EthylotestState {
  const courbes: Record<string, number[]> = {};
  const diagnostics: Record<string, string> = {};
  for (const id of ids(s)) {
    const note = total(s, id);
    const avant = soiree.get(id) ?? [];
    const list = note === null ? avant : [...avant, note].slice(-HISTORIQUE);
    if (note !== null) soiree.set(id, list);
    courbes[id] = list;
    const choix = note === null ? ['Aucune mesure. Même le capteur a refusé.'] : DATA.diagnostics[palier(note)]!;
    diagnostics[id] = choix[Math.floor(ctx.random() * choix.length)]!;
  }
  return go({ ...s, courbes, diagnostics }, 'final', 0, ctx);
}

/** Lecteur suivant encore là, ou bilan de l’épreuve. */
function lire(s: EthylotestState, ctx: GameContext): EthylotestState {
  const here = ctx.connectedPlayerIds();
  const at = s.lecteurs.findIndex((id) => here.includes(id));
  if (at < 0) return go({ ...s, lecteur: '', phrase: '', lecteurs: [] }, 'bilan', BILAN_MS, ctx);
  const phrase = s.phrasesIa[0] ?? freshDeck(DECK, DATA.phrases, ctx.random)[0]!;
  markDrawn(DECK, phrase);
  return go(
    {
      ...s,
      lecteur: s.lecteurs[at]!,
      lecteurs: s.lecteurs.slice(at + 1),
      phrase,
      phrasesIa: s.phrasesIa.slice(1),
      avis: {},
    },
    'epreuve',
    LECTURE_MS,
    ctx,
  );
}

function clorLecture(s: EthylotestState, ctx: GameContext): EthylotestState {
  const note = moyenne(Object.values(s.avis).map((a) => AVIS[a]));
  return lire({ ...s, notes: { ...s.notes, phrase: { ...s.notes.phrase, [s.lecteur]: note } } }, ctx);
}

function avance(s: EthylotestState, ctx: GameContext): EthylotestState {
  const epreuve = epreuveDe(s);
  if (s.phase === 'annonce') {
    if (epreuve === 'phrase') return lire({ ...s, lecteurs: shuffle(ids(s), ctx.random) }, ctx);
    return go(s, 'epreuve', PRISE_MS + MESURE_MS[epreuve] + MARGE_MS, ctx);
  }
  if (s.phase === 'epreuve') return epreuve === 'phrase' ? clorLecture(s, ctx) : go(s, 'bilan', BILAN_MS, ctx);
  if (s.phase === 'bilan') {
    if (s.index + 1 >= s.epreuves.length) return finir(s, ctx);
    return go({ ...s, index: s.index + 1, lecteur: '', phrase: '' }, 'annonce', ANNONCE_MS, ctx);
  }
  return s;
}

const points = (s: EthylotestState) => Object.fromEntries(ids(s).map((id) => [id, total(s, id) ?? 0]));

export const ethylotest: GameModule<EthylotestState, EthylotestSettings> = {
  manifest: {
    id: 'ethylotest',
    name: 'L’Éthylotest de la honte',
    description:
      'Statue, serveur, doigt et langue : quatre épreuves au téléphone, à refaire dans la soirée. La TV trace votre déchéance. Pour rire.',
    icon: '🥴',
    category: 'quiz',
    version: '1.0.0',
    apiVersion: 1,
    minPlayers: 2,
    maxPlayers: 10,
    durationMin: 6,
    notice: {
      goal: 'Prouver que vous allez très bien. Puis refaire le test une heure plus tard.',
      steps: Object.values(FICHES).map((f) => `${f.title} : ${f.rule}`),
      tips: [
        'C’est un jeu : il ne mesure pas l’alcool et ne dit rien de votre capacité à conduire. Si vous avez bu, ne prenez pas le volant.',
        'Relancez-le plusieurs fois dans la soirée : la TV garde vos mesures et trace la courbe.',
        'Faites de la place autour de vous, et posez les verres.',
      ],
    },
  },

  settingsSchema: ethylotestSettingsSchema,
  defaultSettings: ethylotestSettingsSchema.parse({}),
  actions: { note: noteSchema, avis: avisSchema },

  initialize(settings, players) {
    const parsed = ethylotestSettingsSchema.parse(settings);
    return {
      phase: 'ready',
      settings: parsed,
      players: directory(players),
      epreuves: ['statue', 'plateau', 'doigt', ...(parsed.phrase ? (['phrase'] as const) : [])],
      index: 0,
      notes: {},
      lecteurs: [],
      lecteur: '',
      phrase: '',
      avis: {},
      courbes: {},
      diagnostics: {},
      startedAt: 0,
      endsAt: 0,
      dureeMs: 0,
      iaJob: null,
      phrasesIa: [],
    };
  },

  onPlayerJoin(s, p: PlayerRef) {
    return s.phase === 'ready' ? { ...s, players: { ...s.players, [p.id]: p.name } } : s;
  },

  onPlayerLeave(s, p: PlayerRef) {
    if (s.phase !== 'ready') return s;
    const players = { ...s.players };
    delete players[p.id];
    return { ...s, players };
  },

  start(s, ctx) {
    if (s.phase !== 'ready') return fail('La partie a déjà commencé');
    if (ids(s).length < 2) return fail('Il faut au moins deux joueurs');
    return ok(go({ ...s, iaJob: s.settings.phrase ? nouveauTravailIa(ctx) : null }, 'annonce', ANNONCE_MS, ctx));
  },

  handleAction(s, p, type, payload, ctx) {
    if (!(p.id in s.players)) return fail('Joueur inconnu dans cette partie');
    const epreuve = epreuveDe(s);
    if (type === 'note') {
      const parsed = noteSchema.safeParse(payload);
      if (!parsed.success) return fail('Mesure invalide');
      if (s.phase !== 'epreuve' || epreuve === 'phrase') return fail('Aucune mesure en cours');
      if (p.id in (s.notes[epreuve] ?? {})) return fail('Mesure déjà reçue');
      const next = { ...s, notes: { ...s.notes, [epreuve]: { ...s.notes[epreuve], [p.id]: parsed.data.note } } };
      const fini = everyConnectedDone(ctx, ids(s), (id) => id in next.notes[epreuve]!);
      return ok(fini ? avance(next, ctx) : next);
    }
    if (type === 'avis') {
      const parsed = avisSchema.safeParse(payload);
      if (!parsed.success) return fail('Avis invalide');
      if (s.phase !== 'epreuve' || epreuve !== 'phrase') return fail('Personne ne lit');
      if (p.id === s.lecteur) return fail('On ne se juge pas soi-même');
      if (p.id in s.avis) return fail('Avis déjà donné');
      const next = { ...s, avis: { ...s.avis, [p.id]: parsed.data.avis } };
      const juges = ids(s).filter((id) => id !== s.lecteur);
      return ok(everyConnectedDone(ctx, juges, (id) => id in next.avis) ? avance(next, ctx) : next);
    }
    return fail('Action inconnue');
  },

  pendingJob: (s) => travailIa(s.iaJob, s.phase),
  runJob: (_job, ctx, signal) => ecrireCartes(RECETTES, ctx, signal),
  completeJob: (s, jobId, outcome) =>
    jobId === s.iaJob ? { ...s, iaJob: null, phrasesIa: cartesRecues(outcome).phrases ?? [] } : s,

  onTimer: (s, key, ctx) => (key === TIMER ? avance(s, ctx) : s),
  nextRound: avance,
  calculateScores: (s) => rankEntries(s.players, points(s)),
  end: finir,

  getPublicState(s) {
    const epreuve = epreuveDe(s);
    const joue = s.phase === 'epreuve';
    const notes = s.notes[epreuve] ?? {};
    const juges = epreuve === 'phrase' ? ids(s).filter((id) => id !== s.lecteur && !(id in s.avis)) : [];
    return {
      mode: 'ethylotest' as const,
      phase: s.phase,
      epreuve,
      ...FICHES[epreuve],
      index: s.index + 1,
      total: s.epreuves.length,
      joueurs: ids(s).map((id) => ({ id, name: nom(s, id), fini: joue && id in notes })),
      lecteur: joue && s.lecteur ? { id: s.lecteur, name: nom(s, s.lecteur) } : null,
      phrase: joue ? s.phrase : '',
      notes: s.phase === 'bilan' ? ids(s).map((id) => ({ name: nom(s, id), note: notes[id] ?? null })) : [],
      pending: !joue
        ? []
        : (epreuve === 'phrase' ? juges : ids(s).filter((id) => !(id in notes))).map((id) => nom(s, id)),
      resultats:
        s.phase === 'final'
          ? rankEntries(s.players, points(s)).map((e) => ({
              name: e.name,
              rank: e.rank,
              note: total(s, e.playerId),
              courbe: s.courbes[e.playerId] ?? [],
              diagnostic: s.diagnostics[e.playerId] ?? '',
            }))
          : [],
      startedAt: s.startedAt,
      endsAt: s.endsAt,
      durationMs: s.dureeMs,
      ranking: rankEntries(s.players, points(s)),
    };
  },

  getPlayerState(s, playerId) {
    const epreuve = epreuveDe(s);
    return {
      points: total(s, playerId) ?? 0,
      rank: rankEntries(s.players, points(s)).find((e) => e.playerId === playerId)?.rank ?? null,
      fait: playerId in (s.notes[epreuve] ?? {}),
      note: s.notes[epreuve]?.[playerId] ?? null,
      avis: s.avis[playerId] ?? null,
      lecteur: s.lecteur === playerId,
    };
  },

  getHostState: () => ({}),
  isFinished: (s) => s.phase === 'final',

  suggest(s, playerId, random) {
    if (s.phase !== 'epreuve') return null;
    const epreuve = epreuveDe(s);
    if (epreuve === 'phrase') {
      if (playerId === s.lecteur || playerId in s.avis) return null;
      const avis = (['net', 'pateux', 'martien'] as const)[Math.floor(random() * 3)]!;
      return { type: 'avis', payload: { avis }, key: `avis-${s.lecteur}` };
    }
    if (playerId in (s.notes[epreuve] ?? {})) return null;
    return { type: 'note', payload: { note: 20 + Math.floor(random() * 75) }, key: `note-${epreuve}` };
  },
};
