import { z } from 'zod';
import type { GameContext, GameModule } from '@partyhub/shared';
import { BRUIT_MAX_CHARS } from '../bruitages/module.js';
import { freshDeck, markDrawn } from '../common/deck.js';
import { addPoints, directory, everyConnectedDone, fail, ok, rankEntries, shuffle } from '../common/engine.js';
import { dureeNarration } from '../common/narration.js';
import { narrateur, narrationVide, SILENCE, type EtatNarre } from '../common/narrateur.js';
import { communs, nom, passer, rang, SUITE, type EtatSoiree } from '../common/soiree.js';
import { CONSIGNES, SCENES, type Scene } from './scenes.js';

/**
 * Le grand doublage. Une situation absurde, une réplique par téléphone, une seule prise de six secondes. La TV remet
 * les voix dans l’ordre, avec une ambiance derrière, puis on vote pour le meilleur doubleur.
 */
export const grandDoublageSettingsSchema = z.object({
  scenes: z.number().int().min(1).max(5).default(3),
  consignes: z.boolean().default(true),
});
export type GrandDoublageSettings = z.infer<typeof grandDoublageSettingsSchema>;
export type GrandDoublagePhase = 'ready' | 'situation' | 'studio' | 'projection' | 'vote' | 'bilan' | 'final';

export const PRISE_MS = 6000;
/** Une prise de six secondes tient dans la même limite, à un tiers près. */
export const PRISE_MAX_CHARS = Math.round(BRUIT_MAX_CHARS * 1.4);
const PAR_REPLIQUE_MS = 30_000;
const VOTE_MS = 25_000;
const BILAN_MS = 9000;
export const POINTS_VOTE = 50;
export const POINTS_JOUE = 10;

const SON = /^data:audio\/(webm|ogg|mp4)(;codecs=[A-Za-z0-9.,-]+)?;base64,[A-Za-z0-9+/]+={0,2}$/;
const priseSchema = z.object({
  n: z.number().int().min(0).max(7),
  son: z.string().max(PRISE_MAX_CHARS).regex(SON, 'Son invalide'),
});
const videSchema = z.object({}).strict();
const voteSchema = z.object({ choix: z.number().int().min(0).max(11) });

export interface GrandDoublageState extends EtatSoiree, EtatNarre {
  phase: GrandDoublagePhase;
  settings: GrandDoublageSettings;
  /** Scènes de la partie, tirées au départ. */
  programme: string[];
  numero: number;
  /** Doubleur de chaque réplique, dans l’ordre de la scène. */
  distribution: string[];
  consignes: string[];
  prises: Record<number, string>;
  prets: string[];
  ligne: number;
  votes: Record<string, string>;
}

const ids = (s: GrandDoublageState) => Object.keys(s.players);
const scene = (s: GrandDoublageState): Scene => SCENES.find((x) => x.id === s.programme[s.numero - 1]) ?? SCENES[0]!;
/** Six répliques en petit comité, huit dès cinq joueurs : personne n’en a plus de deux. */
export const combienDeRepliques = (joueurs: number) => (joueurs < 5 ? 6 : 8);
const miennes = (s: GrandDoublageState, id: string) => s.distribution.flatMap((x, i) => (x === id ? [i] : []));
const doubleurs = (s: GrandDoublageState) =>
  [...new Set(s.distribution)].filter((id) => miennes(s, id).some((i) => s.prises[i]));
const electeurs = (s: GrandDoublageState) => ids(s).filter((id) => doubleurs(s).some((d) => d !== id));
const voix = (s: GrandDoublageState, id: string) => Object.values(s.votes).filter((v) => v === id).length;

const narre = narrateur<GrandDoublageState>((s) =>
  s.phase === 'final'
    ? []
    : s.programme
        .slice(Math.max(0, s.numero - 1), s.numero + 1)
        .flatMap((id) => SCENES.filter((x) => x.id === id))
        .map((x) => ({ texte: x.situation, bruit: x.bruit })),
);

function ouvrir(s: GrandDoublageState, ctx: GameContext): GrandDoublageState {
  if (s.numero >= s.programme.length) return passer(s, 'final', 0, ctx);
  const n = combienDeRepliques(ids(s).length);
  const joueurs = shuffle(ids(s), ctx.random);
  const consignes = shuffle(CONSIGNES, ctx.random).slice(0, n);
  const next: GrandDoublageState = {
    ...s,
    numero: s.numero + 1,
    distribution: Array.from({ length: n }, (_, i) => joueurs[i % joueurs.length]!),
    consignes,
    prises: {},
    prets: [],
    ligne: 0,
    votes: {},
  };
  return passer(next, 'situation', dureeNarration(scene(next).situation) + 1500, ctx);
}

/** Réplique suivante qui a une prise, ou -1. */
const prochaine = (s: GrandDoublageState, depuis: number) =>
  s.distribution.findIndex((_, i) => i >= depuis && s.prises[i]);

function projeter(s: GrandDoublageState, depuis: number, ctx: GameContext): GrandDoublageState {
  const ligne = prochaine(s, depuis);
  if (ligne >= 0) return passer({ ...s, ligne }, 'projection', PRISE_MS + 700, ctx);
  if (doubleurs(s).length === 0) return ouvrir(s, ctx);
  return doubleurs(s).length < 2 ? compter(s, ctx) : passer(s, 'vote', VOTE_MS, ctx);
}

function compter(s: GrandDoublageState, ctx: GameContext): GrandDoublageState {
  let { points } = s;
  for (const i of Object.keys(s.prises)) points = addPoints(points, s.distribution[Number(i)]!, POINTS_JOUE);
  for (const pour of Object.values(s.votes)) points = addPoints(points, pour, POINTS_VOTE);
  return passer({ ...s, points }, 'bilan', BILAN_MS, ctx);
}

function avance(s: GrandDoublageState, ctx: GameContext): GrandDoublageState {
  switch (s.phase) {
    case 'situation': {
      const plus = Math.max(...ids(s).map((id) => miennes(s, id).length));
      return passer(s, 'studio', plus * PAR_REPLIQUE_MS + 5000, ctx);
    }
    case 'studio':
      return projeter(s, 0, ctx);
    case 'projection':
      return projeter(s, s.ligne + 1, ctx);
    case 'vote':
      return compter(s, ctx);
    case 'bilan':
      return ouvrir(s, ctx);
    default:
      return s;
  }
}
const suivre = (s: GrandDoublageState, ctx: GameContext) => narre.demander(avance(s, ctx));

function publicView(s: GrandDoublageState) {
  const sc = scene(s);
  const enScene = s.phase !== 'ready' && s.phase !== 'final';
  const jugement = s.phase === 'vote' || s.phase === 'bilan';
  const max = Math.max(0, ...ids(s).map((id) => voix(s, id)));
  return {
    mode: 'grand-doublage' as const,
    phase: s.phase,
    numero: s.numero,
    total: s.programme.length,
    titre: enScene ? sc.titre : '',
    situation: enScene ? sc.situation : '',
    ambiance: sc.ambiance,
    audio: s.audio[sc.situation] ?? SILENCE,
    attente:
      s.phase === 'studio'
        ? ids(s)
            .filter((id) => miennes(s, id).length > 0 && !s.prets.includes(id))
            .map((id) => nom(s, id))
        : [],
    replique:
      s.phase === 'projection'
        ? { n: s.ligne, ...sc.repliques[s.ligne]!, doubleur: nom(s, s.distribution[s.ligne]!) }
        : null,
    /** Au vote : qui a dit quoi, et avec quelle consigne. */
    doubleurs: jugement
      ? doubleurs(s).map((id) => ({
          name: nom(s, id),
          roles: miennes(s, id)
            .filter((i) => s.prises[i])
            .map((i) => ({ qui: sc.repliques[i]!.qui, consigne: s.settings.consignes ? s.consignes[i]! : null })),
          voix: s.phase === 'bilan' ? voix(s, id) : 0,
          gagnant: s.phase === 'bilan' && max > 0 && voix(s, id) === max,
        }))
      : [],
    votants: Object.keys(s.votes).length,
    attendus: s.phase === 'vote' ? electeurs(s).length : 0,
    endsAt: s.endsAt,
    durationMs: s.dureeMs,
    ranking: rankEntries(s.players, s.points),
  };
}
export type GrandDoublagePublic = ReturnType<typeof publicView>;

function privateView(s: GrandDoublageState, id: string) {
  const sc = scene(s);
  return {
    points: s.points[id] ?? 0,
    rank: rang(s, id),
    repliques:
      s.phase === 'studio' || s.phase === 'situation'
        ? miennes(s, id).map((i) => ({
            n: i,
            ...sc.repliques[i]!,
            avant: i > 0 ? sc.repliques[i - 1]! : null,
            consigne: s.settings.consignes ? s.consignes[i]! : null,
            fait: Boolean(s.prises[i]),
          }))
        : [],
    pret: s.prets.includes(id),
    vote: id in s.votes,
    moi: s.phase === 'vote' ? doubleurs(s).indexOf(id) : -1,
  };
}
export type GrandDoublagePrivate = ReturnType<typeof privateView>;

export const grandDoublage: GameModule<GrandDoublageState, GrandDoublageSettings> = {
  manifest: {
    id: 'grand-doublage',
    name: 'Le grand doublage',
    description:
      'Une situation absurde, une réplique par téléphone et une consigne de jeu impossible. La TV remet les voix dans l’ordre, et ça ne ressemble à rien.',
    icon: '🗣️',
    category: 'quiz',
    version: '1.0.0',
    apiVersion: 1,
    minPlayers: 3,
    maxPlayers: 10,
    durationMin: 12,
    notice: {
      goal: 'Être le doubleur le plus drôle, pas le meilleur.',
      steps: [
        'La TV raconte la situation. Votre téléphone vous donne une ou deux répliques.',
        'Chaque réplique a une consigne secrète : en pleurant, en chantant, avec la bouche pleine…',
        'Enregistrez votre réplique, six secondes au maximum. Vous pouvez la refaire.',
        'La TV passe toute la scène, avec les voix de chacun et une ambiance derrière.',
        'Votez pour le meilleur doubleur : 50 points par vote.',
      ],
      tips: [
        'Éloignez-vous des autres pour enregistrer : les toilettes ont une très bonne acoustique.',
        'Votre téléphone montre aussi la réplique d’avant, pour savoir à qui vous répondez.',
      ],
    },
  },
  settingsSchema: grandDoublageSettingsSchema,
  defaultSettings: grandDoublageSettingsSchema.parse({}),
  actions: { prise: priseSchema, pret: videSchema, vote: voteSchema },

  initialize: (settings, players) => ({
    phase: 'ready',
    settings: grandDoublageSettingsSchema.parse(settings),
    players: directory(players),
    points: Object.fromEntries(players.map((p) => [p.id, 0])),
    programme: [],
    numero: 0,
    distribution: [],
    consignes: [],
    prises: {},
    prets: [],
    ligne: 0,
    votes: {},
    ...narrationVide(),
    endsAt: 0,
    dureeMs: 0,
  }),
  ...communs<GrandDoublageState>(),

  start(s, ctx) {
    if (s.phase !== 'ready') return fail('La partie a déjà commencé');
    if (ids(s).length < 3) return fail('Il faut au moins trois joueurs');
    const programme = freshDeck(
      'grand-doublage',
      SCENES.map((x) => x.id),
      ctx.random,
    ).slice(0, s.settings.scenes);
    programme.forEach((id) => markDrawn('grand-doublage', id));
    return ok(narre.demander(ouvrir({ ...s, programme }, ctx)));
  },

  handleAction(s, p, type, payload, ctx) {
    if (!(p.id in s.players)) return fail('Joueur inconnu dans cette partie');
    if (type === 'prise') {
      if (s.phase !== 'studio' || s.prets.includes(p.id)) return fail('Les enregistrements sont terminés');
      const parsed = priseSchema.safeParse(payload);
      if (!parsed.success || s.distribution[parsed.data.n] !== p.id) return fail('Enregistrement invalide');
      return ok({ ...s, prises: { ...s.prises, [parsed.data.n]: parsed.data.son } });
    }
    if (type === 'pret') {
      if (s.phase !== 'studio') return fail('Les enregistrements sont terminés');
      if (s.prets.includes(p.id)) return ok(s);
      const next = { ...s, prets: [...s.prets, p.id] };
      const attendus = ids(s).filter((id) => miennes(s, id).length > 0);
      return ok(everyConnectedDone(ctx, attendus, (id) => next.prets.includes(id)) ? suivre(next, ctx) : next);
    }
    if (type === 'vote') {
      if (s.phase !== 'vote') return fail('Pas de vote maintenant');
      if (p.id in s.votes) return fail('Vote déjà enregistré');
      const parsed = voteSchema.safeParse(payload);
      const pour = parsed.success ? doubleurs(s)[parsed.data.choix] : undefined;
      if (!pour) return fail('Choix inconnu');
      if (pour === p.id) return fail('On ne vote pas pour soi');
      const next = { ...s, votes: { ...s.votes, [p.id]: pour } };
      return ok(everyConnectedDone(ctx, electeurs(s), (id) => id in next.votes) ? compter(next, ctx) : next);
    }
    return fail('Action inconnue');
  },

  pendingJob: narre.pendingJob,
  runJob: (job) => narre.runJob(job),
  completeJob: (s, id, outcome) => narre.completeJob(s, id, outcome),
  onTimer: (s, key, ctx) => (key === SUITE ? suivre(s, ctx) : s),
  nextRound: suivre,
  end: (s, ctx) => passer({ ...s, enCours: null }, 'final', 0, ctx),
  sonsPourTous: true,
  getPublicState: publicView,
  getPlayerState: privateView,
  /** Une seule voix à la fois, et seulement pour la TV. */
  getHostState: (s) => ({ son: s.phase === 'projection' ? (s.prises[s.ligne] ?? null) : null }),

  suggest(s, id, random) {
    if (s.phase === 'studio' && !s.prets.includes(id) && miennes(s, id).length > 0)
      return { type: 'pret', payload: {}, key: `pret-${s.numero}` };
    if (s.phase === 'vote' && !(id in s.votes)) {
      const choix = doubleurs(s).flatMap((d, i) => (d === id ? [] : [i]));
      if (choix.length === 0) return null;
      return {
        type: 'vote',
        payload: { choix: choix[Math.floor(random() * choix.length)]! },
        key: `vote-${s.numero}`,
      };
    }
    return null;
  },
};
