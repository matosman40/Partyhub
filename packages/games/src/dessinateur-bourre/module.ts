import { z } from 'zod';
import type { GameContext, GameModule } from '@partyhub/shared';
import { TRAITS_MAX, traitSchema, type Trait } from '../common/croquis.js';
import { freshDeck, markDrawn } from '../common/deck.js';
import { directory, everyConnectedDone, fail, ok, rankEntries, shuffle } from '../common/engine.js';
import {
  communs,
  equipeDe,
  formerEquipes,
  gagner,
  memeChose,
  nom,
  passage,
  passer,
  rang,
  SUITE,
  type EtatSoiree,
} from '../common/soiree.js';
import { ABSURDES, OBJETS } from './objets.js';

/**
 * Dessinateur bourré : un joueur dessine les yeux fermés, son équipe a trente secondes pour deviner. Les objets sont
 * proposés par les autres, et plus ils sont absurdes, mieux c’est. Un point si le dessin est reconnu.
 */
export const bourreSettingsSchema = z.object({
  passages: z.number().int().min(1).max(4).default(2),
  secondes: z.number().int().min(20).max(60).default(30),
});
export type BourreSettings = z.infer<typeof bourreSettingsSchema>;
export type BourrePhase = 'ready' | 'objets' | 'annonce' | 'dessin' | 'bilan' | 'final';

export const OBJET_MAX = 40;
const OBJETS_MS = 60_000;
const ANNONCE_MS = 25_000;
const BILAN_MS = 8000;

const objetsSchema = z.object({ liste: z.array(z.string().trim().max(OBJET_MAX)).max(3) });
const videSchema = z.object({}).strict();
const traitAction = z.object({
  n: z
    .number()
    .int()
    .min(0)
    .max(TRAITS_MAX - 1),
  trait: traitSchema,
});
const reponseSchema = z.object({ texte: z.string().trim().min(1).max(60) });
const trouveSchema = z.object({ par: z.string().max(80).optional() });

export interface BourreState extends EtatSoiree {
  phase: BourrePhase;
  settings: BourreSettings;
  equipes: string[][] | null;
  ordre: string[];
  tour: number;
  proposes: Record<string, string[]>;
  idees: Record<string, string[]>;
  secours: string[];
  objet: string;
  /** Qui l’a proposé ; null : le jeu. */
  source: string | null;
  traits: Trait[];
  essais: Array<{ par: string; texte: string }>;
  trouve: { par: string | null } | null;
  score: [number, number];
}

const ids = (s: BourreState) => Object.keys(s.players);
const artiste = (s: BourreState) => passage(s.equipes, s.ordre, s.tour);
const devine = (s: BourreState, id: string) =>
  id !== artiste(s) && (!s.equipes || equipeDe(s.equipes, id) === equipeDe(s.equipes, artiste(s)));
/** Arbitres : l’artiste sent bien quand on a trouvé, et l’équipe d’en face connaît l’objet. */
const arbitre = (s: BourreState, id: string) => id === artiste(s) || (s.equipes !== null && !devine(s, id));

function tour(prev: BourreState, n: number, ctx: GameContext): BourreState {
  if (n >= prev.ordre.length * prev.settings.passages) return passer(prev, 'final', 0, ctx);
  const s = { ...prev, tour: n };
  // L’objet vient des adversaires, jamais de ceux qui devront deviner.
  const a = artiste(s);
  const donneurs = shuffle(
    ids(s).filter((id) => id !== a && (s.equipes === null || !devine(s, id)) && (s.proposes[id]?.length ?? 0) > 0),
    ctx.random,
  );
  const source = donneurs[0] ?? null;
  const objet = source ? s.proposes[source]![0]! : (s.secours[0] ?? OBJETS[0]!);
  return passer(
    {
      ...s,
      objet,
      source,
      proposes: source ? { ...s.proposes, [source]: s.proposes[source]!.slice(1) } : s.proposes,
      secours: source ? s.secours : s.secours.slice(1),
      traits: [],
      essais: [],
      trouve: null,
    },
    'annonce',
    ANNONCE_MS,
    ctx,
  );
}

function trouver(s: BourreState, par: string | null, ctx: GameContext): BourreState {
  const a = artiste(s);
  const score: [number, number] = [...s.score];
  if (s.equipes) score[equipeDe(s.equipes, a) as 0 | 1] += 1;
  return passer(
    { ...s, trouve: { par }, score, points: gagner(s.points, s.equipes, a, par, 1) },
    'bilan',
    BILAN_MS,
    ctx,
  );
}

function avance(s: BourreState, ctx: GameContext): BourreState {
  if (s.phase === 'objets') return tour(s, 0, ctx);
  if (s.phase === 'annonce') return passer(s, 'dessin', s.settings.secondes * 1000, ctx);
  if (s.phase === 'dessin') return passer(s, 'bilan', BILAN_MS, ctx);
  if (s.phase === 'bilan') return tour(s, s.tour + 1, ctx);
  return s;
}

function publicView(s: BourreState) {
  const enCours = s.phase === 'annonce' || s.phase === 'dessin' || s.phase === 'bilan';
  const a = enCours ? artiste(s) : null;
  return {
    mode: 'dessinateur-bourre' as const,
    phase: s.phase,
    tour: s.tour + 1,
    tours: s.ordre.length * s.settings.passages,
    artiste: a ? nom(s, a) : null,
    equipe: a && s.equipes ? equipeDe(s.equipes, a) : null,
    equipes: s.equipes?.map((e, i) => ({ noms: e.map((id) => nom(s, id)), points: s.score[i as 0 | 1] })) ?? null,
    attente:
      s.phase === 'objets'
        ? ids(s)
            .filter((id) => !(id in s.proposes))
            .map((id) => nom(s, id))
        : [],
    traits: s.phase === 'dessin' || s.phase === 'bilan' ? s.traits : [],
    essais: s.essais.slice(-5).map((e) => ({ par: nom(s, e.par), texte: e.texte })),
    bilan:
      s.phase === 'bilan'
        ? {
            objet: s.objet,
            source: s.source ? nom(s, s.source) : null,
            trouve: s.trouve !== null,
            par: s.trouve?.par ? nom(s, s.trouve.par) : null,
          }
        : null,
    endsAt: s.endsAt,
    durationMs: s.dureeMs,
    ranking: rankEntries(s.players, s.points),
  };
}
export type BourrePublic = ReturnType<typeof publicView>;

function privateView(s: BourreState, id: string) {
  const enCours = s.phase === 'annonce' || s.phase === 'dessin';
  const juge = enCours && arbitre(s, id);
  const moi = enCours && artiste(s) === id;
  return {
    points: s.points[id] ?? 0,
    rank: rang(s, id),
    propose: id in s.proposes,
    idees: s.phase === 'objets' ? (s.idees[id] ?? []) : [],
    artiste: moi,
    devine: enCours && devine(s, id),
    objet: juge ? s.objet : null,
    autres: moi && !s.equipes ? s.ordre.filter((x) => x !== id).map((x) => ({ id: x, name: nom(s, x) })) : [],
  };
}
export type BourrePrivate = ReturnType<typeof privateView>;

export const dessinateurBourre: GameModule<BourreState, BourreSettings> = {
  manifest: {
    id: 'dessinateur-bourre',
    name: 'Dessinateur bourré',
    description:
      'Dessinez les yeux fermés pendant que votre équipe essaie de reconnaître quelque chose. Les objets sont choisis par les adversaires. Même à jeun, le résultat est le même.',
    icon: '🖍️',
    category: 'quiz',
    version: '1.0.0',
    apiVersion: 1,
    minPlayers: 3,
    maxPlayers: 10,
    durationMin: 12,
    notice: {
      goal: 'Faire reconnaître un objet dessiné les yeux fermés, en trente secondes.',
      steps: [
        'Chacun propose des objets, les plus absurdes possible, pour les adversaires.',
        'L’artiste découvre son objet, ferme les yeux et dessine sur son téléphone. Son écran reste noir.',
        'La TV montre le trait en direct : son équipe crie ses réponses, ou les tape.',
        'Un point si c’est reconnu. Toute l’équipe en profite.',
      ],
      tips: [
        'On garde les yeux fermés jusqu’au bout. Les voisins surveillent.',
        'À trois joueurs, chacun pour soi : l’artiste et celui qui trouve marquent un point.',
      ],
    },
  },
  settingsSchema: bourreSettingsSchema,
  defaultSettings: bourreSettingsSchema.parse({}),
  actions: { objets: objetsSchema, pret: videSchema, trait: traitAction, deviner: reponseSchema, trouve: trouveSchema },

  initialize: (settings, players) => ({
    phase: 'ready',
    settings: bourreSettingsSchema.parse(settings),
    players: directory(players),
    points: Object.fromEntries(players.map((p) => [p.id, 0])),
    equipes: null,
    ordre: [],
    tour: 0,
    proposes: {},
    idees: {},
    secours: [],
    objet: '',
    source: null,
    traits: [],
    essais: [],
    trouve: null,
    score: [0, 0],
    endsAt: 0,
    dureeMs: 0,
  }),
  ...communs<BourreState>(),

  start(s, ctx) {
    if (s.phase !== 'ready') return fail('La partie a déjà commencé');
    if (ids(s).length < 3) return fail('Il faut au moins trois joueurs');
    const absurdes = shuffle(ABSURDES, ctx.random);
    const secours = freshDeck('bourre:objets', OBJETS, ctx.random).slice(0, 60);
    secours.slice(0, 8).forEach((o) => markDrawn('bourre:objets', o));
    const next: BourreState = {
      ...s,
      equipes: formerEquipes(ids(s), ctx.random),
      ordre: shuffle(ids(s), ctx.random),
      idees: Object.fromEntries(ids(s).map((id, i) => [id, absurdes.slice((i * 3) % 27, ((i * 3) % 27) + 3)])),
      secours,
    };
    return ok(passer(next, 'objets', OBJETS_MS, ctx));
  },

  handleAction(s, p, type, payload, ctx) {
    if (!(p.id in s.players)) return fail('Joueur inconnu dans cette partie');
    if (type === 'objets') {
      if (s.phase !== 'objets') return fail('Trop tard pour proposer');
      const parsed = objetsSchema.safeParse(payload);
      if (!parsed.success) return fail('Objet trop long');
      const next = { ...s, proposes: { ...s.proposes, [p.id]: parsed.data.liste.filter(Boolean) } };
      return ok(everyConnectedDone(ctx, ids(s), (id) => id in next.proposes) ? avance(next, ctx) : next);
    }
    if (s.phase !== 'annonce' && s.phase !== 'dessin') return fail('Attendez le prochain dessin');
    if (type === 'pret') {
      if (p.id !== artiste(s)) return fail('Ce n’est pas votre tour');
      return ok(s.phase === 'annonce' ? avance(s, ctx) : s);
    }
    if (s.phase !== 'dessin') return fail('Le dessin n’a pas commencé');
    if (type === 'trait') {
      if (p.id !== artiste(s)) return fail('Ce n’est pas votre tour');
      const parsed = traitAction.safeParse(payload);
      if (!parsed.success || parsed.data.n > s.traits.length) return fail('Trait invalide');
      const traits = [...s.traits];
      traits[parsed.data.n] = parsed.data.trait;
      return ok({ ...s, traits });
    }
    if (type === 'deviner') {
      if (!devine(s, p.id)) return fail('Vous connaissez déjà la réponse');
      const parsed = reponseSchema.safeParse(payload);
      if (!parsed.success) return fail('Tapez une réponse');
      const next = { ...s, essais: [...s.essais, { par: p.id, texte: parsed.data.texte }].slice(-30) };
      return ok(memeChose(parsed.data.texte, s.objet) ? trouver(next, p.id, ctx) : next);
    }
    if (type === 'trouve') {
      if (!arbitre(s, p.id)) return fail('C’est aux autres de dire si c’est bon');
      const parsed = trouveSchema.safeParse(payload);
      const par = parsed.success ? (parsed.data.par ?? null) : null;
      if (!s.equipes && (!par || par === p.id || !(par in s.players))) return fail('Qui a trouvé ?');
      return ok(trouver(s, s.equipes ? null : par, ctx));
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
    if (s.phase === 'objets' && !(id in s.proposes))
      return { type: 'objets', payload: { liste: (s.idees[id] ?? []).slice(0, 2) }, key: 'objets' };
    if (s.phase === 'annonce' && artiste(s) === id) return { type: 'pret', payload: {}, key: `pret-${s.tour}` };
    if (s.phase === 'dessin' && artiste(s) === id && s.traits.length < 6) {
      const p = Array.from({ length: 16 }, () => Math.round(150 + random() * 700));
      return {
        type: 'trait',
        payload: { n: s.traits.length, trait: { c: 0, l: 18, p } },
        key: `trait-${s.tour}-${s.traits.length}`,
      };
    }
    if (s.phase === 'dessin' && devine(s, id) && s.traits.length >= 5 && !s.essais.some((e) => e.par === id))
      return {
        type: 'deviner',
        payload: { texte: random() < 0.5 ? s.objet : OBJETS[Math.floor(random() * OBJETS.length)]! },
        key: `deviner-${s.tour}`,
      };
    return null;
  },
};
