import { z } from 'zod';
import type { GameContext, GameModule } from '@partyhub/shared';
import { freshDeck, markDrawn } from '../common/deck.js';
import { addPoints, directory, everyConnectedDone, fail, ok, rankEntries, shuffle } from '../common/engine.js';
import { communs, entrer, nom, passer, rang, SUITE, type EtatSoiree } from '../common/soiree.js';
import { mediasWeb, sansErreur, type ImageWeb } from '../web/medias.js';
import { dessinDe, SCENES_BRUIT, type SceneBruit } from './scenes.js';

/**
 * Le bruitage humain : chacun reçoit en secret une scène, avec une courte vidéo sur son téléphone, et la reproduit à la
 * bouche. La TV passe ensuite les enregistrements un par un, et les autres devinent la scène. Sans internet, il reste
 * le nom de la scène et son dessin : le jeu se joue quand même.
 */
export const bruitageHumainSettingsSchema = z.object({
  scenes: z.number().int().min(1).max(3).default(2),
  exemple: z.boolean().default(true),
});
export type BruitageHumainSettings = z.infer<typeof bruitageHumainSettingsSchema>;
export type BruitageHumainPhase = 'ready' | 'studio' | 'devine' | 'solution' | 'final';

export const PRISE_MS = 6000;
/** Un message ne dépasse pas 512 Ko : une prise de six secondes d’iPhone y tient largement. */
export const PRISE_MAX_CHARS = 400_000;
const PAR_SCENE_MS = 50_000;
/** La prise passe deux fois, puis il reste de quoi réfléchir. */
export const DEVINE_MS = 26_000;
const SOLUTION_MS = 9000;
const CHOIX = 5;
export const POINTS_TROUVE = 100;
export const POINTS_VITE = 50;
export const POINTS_ARTISTE = 50;
const DECK = 'bruitage-humain:scenes';

const SON = /^data:audio\/(webm|ogg|mp4)(;codecs=[A-Za-z0-9.,-]+)?;base64,[A-Za-z0-9+/]+={0,2}$/;
const priseSchema = z.object({
  n: z.number().int().min(0).max(2),
  son: z.string().max(PRISE_MAX_CHARS).regex(SON, 'Son invalide'),
});
const choixSchema = z.object({
  choix: z
    .number()
    .int()
    .min(0)
    .max(CHOIX - 1),
});
const videSchema = z.object({}).strict();

export interface MediaScene {
  video: ImageWeb | null;
  /** Son d’exemple, ou null. */
  son: string | null;
}
interface Passage {
  auteur: string;
  n: number;
  choix: string[];
}

export interface BruitageHumainState extends EtatSoiree {
  phase: BruitageHumainPhase;
  settings: BruitageHumainSettings;
  /** Scènes secrètes de chacun. */
  lots: Record<string, string[]>;
  medias: Record<string, MediaScene>;
  recherche: string | null;
  prises: Record<string, Record<number, string>>;
  prets: string[];
  passages: Passage[];
  index: number;
  reponses: Record<string, { choix: number; ms: number }>;
  debut: number;
}

export const sceneDe = (id: string): SceneBruit => SCENES_BRUIT.find((x) => x.id === id) ?? SCENES_BRUIT[0]!;
const ids = (s: BruitageHumainState) => Object.keys(s.players);
const artistes = (s: BruitageHumainState) => ids(s).filter((id) => s.lots[id]);
const passage = (s: BruitageHumainState) => s.passages[s.index]!;
const solution = (s: BruitageHumainState, p: Passage) => p.choix.indexOf(s.lots[p.auteur]![p.n]!);
const devins = (s: BruitageHumainState) => ids(s).filter((id) => id !== passage(s).auteur);

/** Vidéo et son d’une scène. Une scène sans média reste jouable. */
export async function chercherMedias(scene: SceneBruit, exemple: boolean): Promise<MediaScene> {
  const web = mediasWeb();
  if (!web) return { video: null, son: null };
  const [video, son] = await Promise.all([
    sansErreur(web.gif(scene.video), null),
    exemple ? sansErreur(web.son({ query: scene.son, solution: scene.nom }), null) : null,
  ]);
  // Sans clé Freesound, le serveur propose un son libre au hasard : ce n’est pas un exemple de cette scène.
  return { video, son: son?.solution === scene.nom ? son.id : null };
}

/** Pièges : deux scènes qui se ressemblent à l’oreille, le reste au hasard. */
function choixPour(bon: string, ctx: GameContext): string[] {
  const autres = shuffle(
    SCENES_BRUIT.filter((x) => x.id !== bon),
    ctx.random,
  );
  const proches = autres.filter((x) => x.proche === sceneDe(bon).proche).slice(0, 2);
  const loin = autres.filter((x) => !proches.includes(x)).slice(0, CHOIX - 1 - proches.length);
  return shuffle([bon, ...[...proches, ...loin].map((x) => x.id)], ctx.random);
}

/** Tous les premiers bruitages, puis les deuxièmes : personne n’est deviné deux fois de suite. */
function programmer(s: BruitageHumainState, ctx: GameContext): Passage[] {
  return Array.from({ length: s.settings.scenes }, (_, n) =>
    shuffle(
      artistes(s).filter((id) => s.prises[id]?.[n]),
      ctx.random,
    ).map((auteur) => ({ auteur, n, choix: choixPour(s.lots[auteur]![n]!, ctx) })),
  ).flat();
}

function ouvrir(s: BruitageHumainState, index: number, ctx: GameContext): BruitageHumainState {
  if (index >= s.passages.length) return passer(s, 'final', 0, ctx);
  return { ...passer({ ...s, index, reponses: {} }, 'devine', DEVINE_MS, ctx), debut: ctx.now() };
}

function compter(s: BruitageHumainState, ctx: GameContext): BruitageHumainState {
  const p = passage(s);
  const bon = solution(s, p);
  let { points } = s;
  for (const [id, r] of Object.entries(s.reponses)) {
    if (r.choix !== bon) continue;
    const vite = Math.max(0, 1 - r.ms / DEVINE_MS);
    points = addPoints(points, id, POINTS_TROUVE + Math.round(POINTS_VITE * vite));
    points = addPoints(points, p.auteur, POINTS_ARTISTE);
  }
  return passer({ ...s, points }, 'solution', SOLUTION_MS, ctx);
}

function avance(s: BruitageHumainState, ctx: GameContext): BruitageHumainState {
  switch (s.phase) {
    case 'studio':
      return ouvrir({ ...s, passages: programmer(s, ctx) }, 0, ctx);
    case 'devine':
      return compter(s, ctx);
    case 'solution':
      return ouvrir(s, s.index + 1, ctx);
    default:
      return s;
  }
}

function publicView(s: BruitageHumainState) {
  const p = s.phase === 'devine' || s.phase === 'solution' ? passage(s) : null;
  const devoile = s.phase === 'solution' && p ? sceneDe(s.lots[p.auteur]![p.n]!) : null;
  return {
    mode: 'bruitage-humain' as const,
    phase: s.phase,
    manche: s.index + 1,
    total: s.passages.length,
    artiste: p ? nom(s, p.auteur) : null,
    choix: p ? p.choix.map((id) => ({ nom: sceneDe(id).nom, e: sceneDe(id).e, dessin: dessinDe(id) })) : [],
    solution: devoile
      ? {
          nom: devoile.nom,
          e: devoile.e,
          dessin: dessinDe(devoile.id),
          video: s.medias[devoile.id]?.video ?? null,
          bon: solution(s, p!),
        }
      : null,
    trouveurs: devoile
      ? Object.entries(s.reponses)
          .filter(([, r]) => r.choix === solution(s, p!))
          .sort((a, b) => a[1].ms - b[1].ms)
          .map(([id]) => nom(s, id))
      : [],
    ontRepondu: Object.keys(s.reponses).length,
    attendus: p ? devins(s).length : 0,
    attente:
      s.phase === 'studio'
        ? artistes(s)
            .filter((id) => !s.prets.includes(id))
            .map((id) => nom(s, id))
        : [],
    silence: s.phase === 'final' && s.passages.length === 0,
    endsAt: s.endsAt,
    durationMs: s.dureeMs,
    ranking: rankEntries(s.players, s.points),
  };
}
export type BruitageHumainPublic = ReturnType<typeof publicView>;

function privateView(s: BruitageHumainState, id: string) {
  const r = s.reponses[id];
  const p = s.phase === 'devine' || s.phase === 'solution' ? passage(s) : null;
  return {
    points: s.points[id] ?? 0,
    rank: rang(s, id),
    /** Mes scènes secrètes : elles ne partent que vers mon téléphone. */
    scenes:
      s.phase === 'studio'
        ? (s.lots[id] ?? []).map((x, n) => ({
            nom: sceneDe(x).nom,
            e: sceneDe(x).e,
            dessin: dessinDe(x),
            video: s.medias[x]?.video ?? null,
            son: s.medias[x]?.son ?? null,
            faite: Boolean(s.prises[id]?.[n]),
          }))
        : [],
    cherche: s.recherche !== null,
    pret: s.prets.includes(id),
    choix: r?.choix ?? null,
    artiste: p?.auteur === id,
    juste: s.phase === 'solution' && r ? r.choix === solution(s, p!) : null,
  };
}
export type BruitageHumainPrivate = ReturnType<typeof privateView>;

export const bruitageHumain: GameModule<BruitageHumainState, BruitageHumainSettings> = {
  manifest: {
    id: 'bruitage-humain',
    name: 'Le bruitage humain',
    description:
      'Un accident de voiture, une invasion de zombies, une fusée qui décolle : refaites la scène avec votre bouche, et rien d’autre. Les autres doivent deviner.',
    icon: '👄',
    category: 'quiz',
    version: '1.0.0',
    apiVersion: 1,
    minPlayers: 2,
    maxPlayers: 12,
    durationMin: 10,
    notice: {
      goal: 'Faire deviner une scène uniquement avec sa bouche et sa voix.',
      steps: [
        'Chacun reçoit une scène secrète, avec une courte vidéo sur son téléphone.',
        'Enregistrez votre bruitage : six secondes, et autant d’essais que vous voulez.',
        'La TV passe chaque bruitage deux fois, sans dire ce que c’est.',
        'Les autres choisissent la bonne scène parmi cinq : 100 points, et jusqu’à 50 de plus pour les rapides.',
        'L’artiste gagne 50 points par personne qui reconnaît sa scène.',
      ],
      tips: [
        'Interdit de dire un mot de la scène : seulement des bruits.',
        'Éloignez-vous un peu des autres pour enregistrer.',
        'L’exemple sonore s’écoute le téléphone collé à l’oreille.',
      ],
    },
  },
  settingsSchema: bruitageHumainSettingsSchema,
  defaultSettings: bruitageHumainSettingsSchema.parse({}),
  actions: { prise: priseSchema, pret: videSchema, reponse: choixSchema },

  initialize: (settings, players) => ({
    phase: 'ready',
    settings: bruitageHumainSettingsSchema.parse(settings),
    players: directory(players),
    points: Object.fromEntries(players.map((p) => [p.id, 0])),
    lots: {},
    medias: {},
    recherche: null,
    prises: {},
    prets: [],
    passages: [],
    index: 0,
    reponses: {},
    debut: 0,
    endsAt: 0,
    dureeMs: 0,
  }),
  ...communs<BruitageHumainState>(),
  /** Un retardataire devine avec les autres, sans scène à enregistrer. */
  onPlayerJoin: entrer,
  accueille: (s) => s.phase !== 'final',

  start(s, ctx) {
    if (s.phase !== 'ready') return fail('La partie a déjà commencé');
    if (ids(s).length < 2) return fail('Il faut au moins deux joueurs');
    let pile: string[] = [];
    const piocher = (dejaPris: readonly string[]): string => {
      if (!pile.some((x) => !dejaPris.includes(x))) {
        pile = freshDeck(
          DECK,
          SCENES_BRUIT.map((x) => x.id),
          ctx.random,
        );
      }
      const id = pile.find((x) => !dejaPris.includes(x))!;
      pile = pile.filter((x) => x !== id);
      markDrawn(DECK, id);
      return id;
    };
    const lots: Record<string, string[]> = {};
    const prises: string[] = [];
    for (const id of ids(s)) {
      lots[id] = Array.from({ length: s.settings.scenes }, () => {
        const scene = piocher(prises);
        prises.push(scene);
        return scene;
      });
    }
    const next = { ...s, lots, recherche: `scenes-${ctx.now()}` };
    return ok(passer(next, 'studio', PAR_SCENE_MS * s.settings.scenes + 15_000, ctx));
  },

  handleAction(s, p, type, payload, ctx) {
    if (!(p.id in s.players)) return fail('Joueur inconnu dans cette partie');
    if (type === 'prise') {
      if (s.phase !== 'studio' || s.prets.includes(p.id)) return fail('Les enregistrements sont terminés');
      const parsed = priseSchema.safeParse(payload);
      if (!parsed.success) return fail('Enregistrement invalide');
      if (!s.lots[p.id]?.[parsed.data.n]) return fail('Scène inconnue');
      const miennes = { ...s.prises[p.id], [parsed.data.n]: parsed.data.son };
      return ok({ ...s, prises: { ...s.prises, [p.id]: miennes } });
    }
    if (type === 'pret') {
      if (s.phase !== 'studio') return fail('Les enregistrements sont terminés');
      if (s.prets.includes(p.id)) return ok(s);
      const next = { ...s, prets: [...s.prets, p.id] };
      return ok(everyConnectedDone(ctx, artistes(s), (id) => next.prets.includes(id)) ? avance(next, ctx) : next);
    }
    if (type === 'reponse') {
      if (s.phase !== 'devine') return fail('Trop tard');
      if (p.id === passage(s).auteur) return fail('C’est votre bruitage');
      if (p.id in s.reponses) return fail('Réponse déjà enregistrée');
      const parsed = choixSchema.safeParse(payload);
      if (!parsed.success || parsed.data.choix >= passage(s).choix.length) return fail('Choix inconnu');
      const reponse = { choix: parsed.data.choix, ms: ctx.now() - s.debut };
      const next = { ...s, reponses: { ...s.reponses, [p.id]: reponse } };
      return ok(everyConnectedDone(ctx, devins(s), (id) => id in next.reponses) ? compter(next, ctx) : next);
    }
    return fail('Action inconnue');
  },

  pendingJob: (s) =>
    s.recherche && s.phase !== 'final'
      ? {
          id: s.recherche,
          kind: 'web',
          input: { scenes: Object.values(s.lots).flat(), exemple: s.settings.exemple },
        }
      : null,
  async runJob(job) {
    const { scenes, exemple } = job.input as { scenes: string[]; exemple: boolean };
    return Object.fromEntries(
      await Promise.all(scenes.map(async (id) => [id, await chercherMedias(sceneDe(id), exemple)] as const)),
    );
  },
  completeJob(s, jobId, outcome) {
    if (jobId !== s.recherche) return s;
    return { ...s, recherche: null, medias: outcome.ok ? (outcome.value as Record<string, MediaScene>) : {} };
  },

  onTimer: (s, key, ctx) => (key === SUITE ? avance(s, ctx) : s),
  nextRound: avance,
  end: (s, ctx) => passer(s, 'final', 0, ctx),
  sonsPourTous: true,
  getPublicState: publicView,
  getPlayerState: privateView,
  /** Un enregistrement ne va qu’aux écrans qui le jouent. */
  getHostState(s) {
    if (s.phase !== 'devine' && s.phase !== 'solution') return { son: null };
    const p = passage(s);
    return { son: s.prises[p.auteur]?.[p.n] ?? null };
  },

  suggest(s, id, random) {
    if (s.phase === 'studio' && s.lots[id] && !s.prets.includes(id)) return { type: 'pret', payload: {}, key: 'pret' };
    if (s.phase === 'devine' && !(id in s.reponses) && passage(s).auteur !== id)
      return {
        type: 'reponse',
        payload: { choix: Math.floor(random() * passage(s).choix.length) },
        key: `reponse-${s.index}`,
      };
    return null;
  },
};
