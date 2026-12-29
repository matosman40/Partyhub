import { z } from 'zod';
import type { GameContext, GameModule } from '@partyhub/shared';
import { BRUIT_MAX_CHARS, BRUIT_MS } from '../bruitages/module.js';
import { BRUITS } from '../bruitages/textes.js';
import { freshDeck, markDrawn } from '../common/deck.js';
import { addPoints, directory, everyConnectedDone, fail, ok, rankEntries, shuffle } from '../common/engine.js';
import { communs, entrer, nom, passer, rang, SUITE, type EtatSoiree } from '../common/soiree.js';
import { emojiSon } from '../web/emojis-sons.js';
import { mediasWeb, sansErreur } from '../web/medias.js';
import { familleDe, TOUS_LES_BRUITS } from '../web/sons.js';

/**
 * Blind test des sons impossibles. Cinq épreuves : reconnaître un son, le même au ralenti ou en accéléré, deux sons
 * mélangés, l’intrus parmi trois, et les sons que les joueurs ont enregistrés eux-mêmes au début. Les sons d’internet
 * sont préparés d’avance ; sans internet, il reste ceux des joueurs.
 */
export const TYPES_WEB = ['quoi', 'melange', 'vitesse', 'intrus'] as const;
export type TypeWeb = (typeof TYPES_WEB)[number];
export type TypeManche = TypeWeb | 'joueur';

export const sonsImpossiblesSettingsSchema = z.object({
  manches: z.number().int().min(6).max(18).default(10),
  micro: z.boolean().default(true),
});
export type SonsImpossiblesSettings = z.infer<typeof sonsImpossiblesSettingsSchema>;
export type SonsImpossiblesPhase = 'ready' | 'studio' | 'attente' | 'annonce' | 'reponse' | 'solution' | 'final';

export const STUDIO_MS = 50_000;
const ATTENTE_MS = 20_000;
const ANNONCE_MS = 3200;
export const REPONSE_MS = 10_000;
/** Trois sons à la suite prennent plus longtemps à écouter. */
const INTRUS_MS = 19_000;
const SOLUTION_MS = 6000;
const RESERVE = 2;
const ECHECS_MAX = 4;
export const POINTS_TROUVE = 100;
export const POINTS_VITE = 50;
export const POINTS_AUTEUR = 25;

const SON = /^data:audio\/(webm|ogg|mp4)(;codecs=[A-Za-z0-9.,-]+)?;base64,[A-Za-z0-9+/]+={0,2}$/;
const bruitSchema = z.object({ son: z.string().max(BRUIT_MAX_CHARS).regex(SON, 'Son invalide') });
const choixSchema = z.object({ choix: z.number().int().min(0).max(3) });
const videSchema = z.object({}).strict();

export interface Manche {
  type: TypeManche;
  /** Identifiants des sons d’internet, dans l’ordre d’écoute. Vide quand le son vient d’un joueur. */
  sons: string[];
  noms: string[];
  choix: string[];
  bon: number;
  /** Au ralenti ou en accéléré. */
  vitesse: number;
  /** Pour l’intrus : ce que les deux autres ont en commun. */
  famille: string;
  auteur: string | null;
}

export interface SonsImpossiblesState extends EtatSoiree {
  phase: SonsImpossiblesPhase;
  settings: SonsImpossiblesSettings;
  commandes: Record<string, string>;
  prises: Record<string, string>;
  prets: string[];
  /** Joueurs dont le son attend encore d’être passé. */
  aPasser: string[];
  reserve: Manche[];
  recherche: { id: string; type: TypeWeb } | null;
  tour: number;
  echecs: number;
  manche: number;
  actuelle: Manche | null;
  reponses: Record<string, { choix: number; ms: number }>;
  debut: number;
  panne: boolean;
}

const ids = (s: SonsImpossiblesState) => Object.keys(s.players);
const repondants = (s: SonsImpossiblesState) => ids(s).filter((id) => id !== s.actuelle?.auteur);
const horsService = (s: SonsImpossiblesState) => s.echecs >= ECHECS_MAX;

export const NOM_FAMILLE: Readonly<Record<string, string>> = {
  animaux: 'Deux animaux, un intrus',
  humains: 'Deux sons d’êtres humains, un intrus',
  machines: 'Deux machines, un intrus',
  maison: 'Deux bruits de la maison, un intrus',
};

/** Prépare une manche avec les sons d’internet. Null si un son manque. */
export async function preparer(type: TypeWeb, ctx: GameContext): Promise<Manche | null> {
  const web = mediasWeb();
  if (!web) return null;
  const connus = web.bruitsConnus();
  const pile = freshDeck('sons-impossibles', connus, ctx.random);
  const base = { type, vitesse: 1, famille: '', auteur: null };
  const chercher = async (noms: string[]): Promise<string[] | null> => {
    noms.forEach((n) => markDrawn('sons-impossibles', n));
    const trouves = await Promise.all(noms.map((n) => sansErreur(web.bruit(n), null)));
    return trouves.every((x): x is string => x !== null) ? trouves : null;
  };
  const leurres = (sauf: string[], n: number) =>
    shuffle(
      Object.keys(TOUS_LES_BRUITS).filter((x) => !sauf.includes(x)),
      ctx.random,
    ).slice(0, n);

  if (type === 'intrus') {
    const premier = pile.find((n) => {
      const f = familleDe(n);
      return f && connus.some((x) => x !== n && familleDe(x) === f);
    });
    if (!premier) return null;
    const famille = familleDe(premier)!;
    const second = pile.find((n) => n !== premier && familleDe(n) === famille)!;
    const intrus = pile.find((n) => familleDe(n) !== null && familleDe(n) !== famille);
    if (!intrus) return null;
    const noms = shuffle([premier, second, intrus], ctx.random);
    const sons = await chercher(noms);
    return sons && { ...base, sons, noms, choix: ['Son 1', 'Son 2', 'Son 3'], bon: noms.indexOf(intrus), famille };
  }
  if (type === 'melange') {
    const [a, b] = pile;
    if (!a || !b) return null;
    const sons = await chercher([a, b]);
    if (!sons) return null;
    const [x, y, z] = leurres([a, b], 3) as [string, string, string];
    // Chaque piège contient une bonne moitié : reconnaître un seul des deux sons ne suffit pas.
    const paires: Array<[string, string]> = [
      [a, b],
      [a, x],
      [b, y],
      [x, z],
    ];
    const melees = shuffle(paires, ctx.random);
    return {
      ...base,
      sons,
      noms: [a, b],
      choix: melees.map((p) => p.join(' + ')),
      bon: melees.indexOf(paires[0]!),
    };
  }
  const bon = pile[0];
  if (!bon) return null;
  const sons = await chercher([bon]);
  if (!sons) return null;
  const choix = shuffle([bon, ...leurres([bon], 3)], ctx.random);
  const vitesse = type === 'vitesse' ? (ctx.random() < 0.5 ? 0.45 : 2) : 1;
  return { ...base, sons, noms: [bon], choix, bon: choix.indexOf(bon), vitesse };
}

/** Garde deux manches d’avance. */
function chercher(s: SonsImpossiblesState, ctx: GameContext): SonsImpossiblesState {
  if (s.recherche || s.reserve.length >= RESERVE || horsService(s)) return s;
  const type = TYPES_WEB[s.tour % TYPES_WEB.length]!;
  return { ...s, tour: s.tour + 1, recherche: { id: `son-${ctx.now()}-${s.tour}`, type } };
}

function mancheJoueur(s: SonsImpossiblesState, auteur: string, ctx: GameContext): Manche {
  const bon = BRUITS.find((b) => b.id === s.commandes[auteur])!.nom;
  const pieges = shuffle(
    BRUITS.filter((b) => b.nom !== bon),
    ctx.random,
  ).slice(0, 3);
  const choix = shuffle([bon, ...pieges.map((b) => b.nom)], ctx.random);
  return { type: 'joueur', sons: [], noms: [bon], choix, bon: choix.indexOf(bon), vitesse: 1, famille: '', auteur };
}

function ouvrir(prev: SonsImpossiblesState, ctx: GameContext): SonsImpossiblesState {
  const s = chercher(prev, ctx);
  if (s.manche >= s.settings.manches) return passer(s, 'final', 0, ctx);
  const suivant = s.aPasser[0];
  // Un son de joueur toutes les trois manches, ou dès qu’internet manque.
  if (suivant && (s.manche % 3 === 1 || (s.reserve.length === 0 && horsService(s)))) {
    return annoncer({ ...s, aPasser: s.aPasser.slice(1) }, mancheJoueur(s, suivant, ctx), ctx);
  }
  const [prochaine, ...reserve] = s.reserve;
  if (prochaine) return annoncer(chercher({ ...s, reserve }, ctx), prochaine, ctx);
  if (horsService(s)) return passer({ ...s, panne: s.manche === 0 }, 'final', 0, ctx);
  return passer(s, 'attente', ATTENTE_MS, ctx);
}

const annoncer = (s: SonsImpossiblesState, m: Manche, ctx: GameContext) =>
  passer({ ...s, manche: s.manche + 1, actuelle: m, reponses: {} }, 'annonce', ANNONCE_MS, ctx);

function compter(s: SonsImpossiblesState, ctx: GameContext): SonsImpossiblesState {
  const m = s.actuelle!;
  let { points } = s;
  for (const [id, r] of Object.entries(s.reponses)) {
    if (r.choix !== m.bon) continue;
    const vite = Math.max(0, 1 - r.ms / s.dureeMs);
    points = addPoints(points, id, POINTS_TROUVE + Math.round(POINTS_VITE * vite));
    if (m.auteur) points = addPoints(points, m.auteur, POINTS_AUTEUR);
  }
  return passer({ ...s, points }, 'solution', SOLUTION_MS, ctx);
}

function avance(s: SonsImpossiblesState, ctx: GameContext): SonsImpossiblesState {
  switch (s.phase) {
    case 'studio':
      return ouvrir(
        {
          ...s,
          aPasser: shuffle(
            ids(s).filter((id) => s.prises[id]),
            ctx.random,
          ),
        },
        ctx,
      );
    case 'attente':
      return ouvrir({ ...s, echecs: ECHECS_MAX, recherche: null }, ctx);
    case 'annonce':
      return {
        ...passer(s, 'reponse', s.actuelle!.type === 'intrus' ? INTRUS_MS : REPONSE_MS, ctx),
        debut: ctx.now(),
      };
    case 'reponse':
      return compter(s, ctx);
    case 'solution':
      return ouvrir(s, ctx);
    default:
      return s;
  }
}

function publicView(s: SonsImpossiblesState) {
  const m = s.phase === 'annonce' || s.phase === 'reponse' || s.phase === 'solution' ? s.actuelle : null;
  const devoile = s.phase === 'solution';
  return {
    mode: 'sons-impossibles' as const,
    phase: s.phase,
    manche: s.manche,
    total: s.settings.manches,
    type: m?.type ?? null,
    consigne: m?.famille ? (NOM_FAMILLE[m.famille] ?? null) : null,
    auteur: m?.auteur ? nom(s, m.auteur) : null,
    sons: s.phase === 'reponse' || devoile ? (m?.sons ?? []) : [],
    vitesse: m?.vitesse ?? 1,
    choix:
      m && s.phase !== 'annonce'
        ? m.choix.map((c) => ({ nom: c, e: m.type === 'intrus' ? '🔊' : c.split(' + ').map(emojiSon).join('') }))
        : [],
    bon: devoile ? m!.bon : null,
    noms: devoile ? m!.noms.map((n) => ({ nom: n, e: emojiSon(n) })) : [],
    trouveurs: devoile
      ? Object.entries(s.reponses)
          .filter(([, r]) => r.choix === m!.bon)
          .sort((a, b) => a[1].ms - b[1].ms)
          .map(([id]) => nom(s, id))
      : [],
    ontRepondu: Object.keys(s.reponses).length,
    attendus: m ? repondants(s).length : ids(s).length,
    attente:
      s.phase === 'studio'
        ? ids(s)
            .filter((id) => !s.prets.includes(id))
            .map((id) => nom(s, id))
        : [],
    panne: s.panne,
    endsAt: s.endsAt,
    durationMs: s.dureeMs,
    ranking: rankEntries(s.players, s.points),
  };
}
export type SonsImpossiblesPublic = ReturnType<typeof publicView>;

function privateView(s: SonsImpossiblesState, id: string) {
  const commande = s.phase === 'studio' ? BRUITS.find((b) => b.id === s.commandes[id]) : undefined;
  const r = s.reponses[id];
  return {
    points: s.points[id] ?? 0,
    rank: rang(s, id),
    commande: commande ?? null,
    enregistre: Boolean(s.prises[id]),
    pret: s.prets.includes(id),
    choix: r?.choix ?? null,
    auteur: s.actuelle?.auteur === id,
    juste: s.phase === 'solution' && r ? r.choix === s.actuelle!.bon : null,
  };
}
export type SonsImpossiblesPrivate = ReturnType<typeof privateView>;

export const sonsImpossibles: GameModule<SonsImpossiblesState, SonsImpossiblesSettings> = {
  manifest: {
    id: 'sons-impossibles',
    name: 'Les sons impossibles',
    description:
      'Un âne au ralenti, un pet mélangé à une tronçonneuse, et la chouette ratée de votre voisin : dix secondes pour deviner ce que vous venez d’entendre.',
    icon: '👂',
    category: 'quiz',
    version: '1.0.0',
    apiVersion: 1,
    minPlayers: 3,
    maxPlayers: 12,
    durationMin: 10,
    notice: {
      goal: 'Reconnaître les sons plus vite que les autres.',
      steps: [
        'Pour commencer, chacun enregistre en secret un bruit de bouche sur son téléphone.',
        'La TV passe un son : touchez la bonne réponse sur votre téléphone, vous avez dix secondes.',
        'Les épreuves changent : son normal, au ralenti ou en accéléré, deux sons mélangés, l’intrus parmi trois.',
        'De temps en temps, c’est le bruit d’un joueur. Il gagne 25 points par personne qui le reconnaît.',
        '100 points par bonne réponse, et jusqu’à 50 de plus pour les rapides.',
      ],
      tips: [
        'Montez le son de la TV avant de commencer.',
        'Avec une clé Freesound gratuite, le jeu connaît plus de quatre-vingts sons au lieu d’une vingtaine.',
      ],
    },
  },
  settingsSchema: sonsImpossiblesSettingsSchema,
  defaultSettings: sonsImpossiblesSettingsSchema.parse({}),
  actions: { bruit: bruitSchema, pret: videSchema, reponse: choixSchema },

  initialize: (settings, players) => ({
    phase: 'ready',
    settings: sonsImpossiblesSettingsSchema.parse(settings),
    players: directory(players),
    points: Object.fromEntries(players.map((p) => [p.id, 0])),
    commandes: {},
    prises: {},
    prets: [],
    aPasser: [],
    reserve: [],
    recherche: null,
    tour: 0,
    echecs: 0,
    manche: 0,
    actuelle: null,
    reponses: {},
    debut: 0,
    panne: false,
    endsAt: 0,
    dureeMs: 0,
  }),
  ...communs<SonsImpossiblesState>(),
  onPlayerJoin: entrer,
  accueille: (s) => s.phase !== 'studio' && s.phase !== 'final',

  start(s, ctx) {
    if (s.phase !== 'ready') return fail('La partie a déjà commencé');
    if (ids(s).length < 3) return fail('Il faut au moins trois joueurs');
    const pile = freshDeck(
      'bruitages',
      BRUITS.map((b) => b.id),
      ctx.random,
    );
    const commandes = Object.fromEntries(ids(s).map((id, i) => [id, pile[i]!]));
    Object.values(commandes).forEach((b) => markDrawn('bruitages', b));
    const lance = chercher({ ...s, commandes }, ctx);
    return ok(s.settings.micro ? passer(lance, 'studio', STUDIO_MS, ctx) : ouvrir(lance, ctx));
  },

  handleAction(s, p, type, payload, ctx) {
    if (!(p.id in s.players)) return fail('Joueur inconnu dans cette partie');
    if (type === 'bruit') {
      if (s.phase !== 'studio' || s.prets.includes(p.id)) return fail('Les enregistrements sont terminés');
      const parsed = bruitSchema.safeParse(payload);
      if (!parsed.success) return fail('Enregistrement invalide');
      return ok({ ...s, prises: { ...s.prises, [p.id]: parsed.data.son } });
    }
    if (type === 'pret') {
      if (s.phase !== 'studio') return fail('Les enregistrements sont terminés');
      if (s.prets.includes(p.id)) return ok(s);
      const next = { ...s, prets: [...s.prets, p.id] };
      return ok(everyConnectedDone(ctx, ids(s), (id) => next.prets.includes(id)) ? avance(next, ctx) : next);
    }
    if (type === 'reponse') {
      if (s.phase !== 'reponse') return fail('Trop tard');
      if (p.id === s.actuelle!.auteur) return fail('C’est votre bruit');
      if (p.id in s.reponses) return fail('Réponse déjà enregistrée');
      const parsed = choixSchema.safeParse(payload);
      if (!parsed.success || parsed.data.choix >= s.actuelle!.choix.length) return fail('Choix inconnu');
      const next = {
        ...s,
        reponses: { ...s.reponses, [p.id]: { choix: parsed.data.choix, ms: ctx.now() - s.debut } },
      };
      return ok(everyConnectedDone(ctx, repondants(s), (id) => id in next.reponses) ? compter(next, ctx) : next);
    }
    return fail('Action inconnue');
  },

  pendingJob: (s) =>
    s.recherche && s.phase !== 'final' ? { id: s.recherche.id, kind: 'web', input: s.recherche.type } : null,
  runJob: (job, ctx) => preparer(job.input as TypeWeb, ctx),
  completeJob(s, jobId, outcome, ctx) {
    if (jobId !== s.recherche?.id) return s;
    const m = outcome.ok ? (outcome.value as Manche | null) : null;
    const suite = m
      ? { ...s, recherche: null, reserve: [...s.reserve, m], echecs: 0 }
      : { ...s, recherche: null, echecs: s.echecs + 1 };
    if (s.phase === 'attente' && (m || horsService(suite))) return ouvrir(suite, ctx);
    return chercher(suite, ctx);
  },

  onTimer: (s, key, ctx) => (key === SUITE ? avance(s, ctx) : s),
  nextRound: avance,
  end: (s, ctx) => passer(s, 'final', 0, ctx),
  sonsPourTous: true,
  getPublicState: publicView,
  getPlayerState: privateView,
  /** Le bruit d’un joueur ne va qu’à la TV. */
  getHostState(s) {
    const auteur = s.phase === 'reponse' || s.phase === 'solution' ? s.actuelle?.auteur : null;
    return { son: auteur ? (s.prises[auteur] ?? null) : null };
  },

  suggest(s, id, random) {
    if (s.phase === 'studio' && !s.prets.includes(id)) return { type: 'pret', payload: {}, key: 'pret' };
    if (s.phase === 'reponse' && !(id in s.reponses) && s.actuelle!.auteur !== id)
      return {
        type: 'reponse',
        payload: { choix: Math.floor(random() * s.actuelle!.choix.length) },
        key: `reponse-${s.manche}`,
      };
    return null;
  },
};
export { BRUIT_MS };
