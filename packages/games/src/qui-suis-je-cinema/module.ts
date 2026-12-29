import { z } from 'zod';
import type { GameContext, GameModule } from '@partyhub/shared';
import { freshDeck, markDrawn } from '../common/deck.js';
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
import { communs, memeChose, nom, passer, rang, SUITE, type EtatSoiree } from '../common/soiree.js';
import { mediasWeb, sansErreur, type VedetteWeb } from '../web/medias.js';
import { PERSONNAGES_FILM, type Identite } from './identites.js';

/**
 * Qui suis-je, version cinéma. Chacun reçoit une identité que tout le monde voit, sauf lui. À son tour, il pose des
 * questions à voix haute ; les autres répondent oui ou non sur leur téléphone, et l’un d’eux, tiré au sort, doit
 * mentir. Un seul indice par partie. Avec TMDB, on peut aussi être un acteur, avec une photo floue qui s’éclaircit.
 */
export const quiSuisJeSettingsSchema = z.object({
  /** Personnages de films, acteurs (TMDB), ou les deux. */
  qui: z.enum(['personnages', 'acteurs', 'mixte']).default('mixte'),
  tours: z.number().int().min(2).max(5).default(3),
  menteur: z.boolean().default(true),
});
export type QuiSuisJeSettings = z.infer<typeof quiSuisJeSettingsSchema>;
export type QuiSuisJePhase = 'ready' | 'casting' | 'annonce' | 'questions' | 'trouve' | 'revelation' | 'final';

const CASTING_MS = 9000;
const ANNONCE_MS = 5000;
export const QUESTIONS_MS = 60_000;
const TROUVE_MS = 5500;
const REVELATION_MS = 12_000;
export const POINTS_TROUVE = 300;
/** Chaque tour de plus coûte cher : trouver tôt rapporte. */
export const PERTE_PAR_TOUR = 60;
export const PRIX_INDICE = 50;
export const POINTS_MENTEUR = 30;
export const ESSAIS_PAR_TOUR = 2;

const reponseSchema = z.object({ rep: z.enum(['oui', 'non', 'bof']) });
const essaiSchema = z.object({ texte: z.string().trim().min(2).max(60) });
const videSchema = z.object({}).strict();
export type Reponse = z.infer<typeof reponseSchema>['rep'];

export interface QuiSuisJeState extends EtatSoiree {
  phase: QuiSuisJePhase;
  settings: QuiSuisJeSettings;
  identites: Record<string, Identite>;
  ordre: string[];
  /** Tours déjà joués, tous joueurs confondus, et numéro de tour de table. */
  index: number;
  tour: number;
  trouves: string[];
  /** Tour de table où chacun a trouvé. */
  menteur: string | null;
  reponses: Record<string, Reponse>;
  /** Questions répondues pendant ce tour. */
  question: number;
  dernier: { oui: number; non: number; bof: number } | null;
  essais: number;
  rates: string[];
  indices: string[];
  recherche: string | null;
  jeton: number;
}

const ids = (s: QuiSuisJeState) => Object.keys(s.players);
const actif = (s: QuiSuisJeState) => s.ordre[s.index]!;
const autres = (s: QuiSuisJeState) => ids(s).filter((id) => id !== actif(s));

/** Un acteur devient une identité : ses films servent d’indices, et sa photo se dévoile peu à peu. */
export function identiteDe(v: VedetteWeb): Identite {
  const mots = v.nom.split(' ');
  return {
    nom: v.nom,
    photo: v.photo,
    indices: [
      v.femme ? 'une actrice' : 'un acteur',
      ...v.films.slice(0, 2).map((f) => `j’ai joué dans « ${f} »`),
      `mes initiales : ${mots.map((m) => m[0]!.toUpperCase()).join('. ')}.`,
    ],
  };
}

function distribuer(s: QuiSuisJeState, vedettes: VedetteWeb[], ctx: GameContext): QuiSuisJeState {
  const joueurs = shuffle(ids(s), ctx.random);
  const persos = freshDeck('qui-suis-je-cinema', PERSONNAGES_FILM, ctx.random);
  const acteurs = vedettes.map(identiteDe);
  const veut = (i: number) => s.settings.qui === 'acteurs' || (s.settings.qui === 'mixte' && i % 2 === 0);
  const identites: Record<string, Identite> = {};
  joueurs.forEach((id, i) => {
    // Sans TMDB, tout le monde devient un personnage de film.
    const x = (veut(i) ? acteurs.shift() : undefined) ?? persos.shift()!;
    if (x.photo === null) markDrawn('qui-suis-je-cinema', x);
    identites[id] = x;
  });
  return annoncer({ ...s, identites, ordre: joueurs, index: 0, tour: 1, recherche: null }, ctx);
}

function annoncer(s: QuiSuisJeState, ctx: GameContext): QuiSuisJeState {
  const candidats = autres(s);
  return passer(
    {
      ...s,
      menteur: s.settings.menteur && candidats.length > 1 ? shuffle(candidats, ctx.random)[0]! : null,
      reponses: {},
      question: 0,
      dernier: null,
      essais: ESSAIS_PAR_TOUR,
      rates: [],
    },
    'annonce',
    ANNONCE_MS,
    ctx,
  );
}

/** Joueur suivant qui cherche encore. Fin quand tout le monde a trouvé, ou après le dernier tour de table. */
function suivant(s: QuiSuisJeState, ctx: GameContext): QuiSuisJeState {
  let { index, tour } = s;
  for (let i = 0; i < s.ordre.length; i++) {
    index++;
    if (index >= s.ordre.length) {
      index = 0;
      tour++;
      if (tour > s.settings.tours) break;
    }
    if (!s.trouves.includes(s.ordre[index]!)) return annoncer({ ...s, index, tour }, ctx);
  }
  return passer(s, 'revelation', REVELATION_MS, ctx);
}

/** « Vador » suffit pour Dark Vador, « Rose » pour Rose de Titanic. Un mot trop court ou trop commun, non. */
export function bonneIdentite(texte: string, solution: string): boolean {
  if (memeChose(texte, solution)) return true;
  const mots = normalizeText(solution).split(' ');
  const essai = normalizeText(texte);
  return (
    essai.length >= 4 &&
    mots.includes(essai) &&
    !['titanic', 'saint', 'tropez', 'dame', 'dents', 'capitaine', 'gendarme', 'requin'].includes(essai)
  );
}

function avance(s: QuiSuisJeState, ctx: GameContext): QuiSuisJeState {
  switch (s.phase) {
    case 'casting':
      return distribuer(s, [], ctx);
    case 'annonce':
      return passer(s, 'questions', QUESTIONS_MS, ctx);
    case 'questions':
    case 'trouve':
      return suivant(s, ctx);
    case 'revelation':
      return passer(s, 'final', 0, ctx);
    default:
      return s;
  }
}

/** Flou de la photo, en pixels : il baisse à chaque tour de table. */
export const flouDe = (tour: number): number => Math.max(4, 26 - (tour - 1) * 9);

function publicView(s: QuiSuisJeState) {
  const enJeu = s.phase === 'annonce' || s.phase === 'questions' || s.phase === 'trouve';
  const id = enJeu ? actif(s) : null;
  return {
    mode: 'qui-suis-je-cinema' as const,
    phase: s.phase,
    tour: s.tour,
    tours: s.settings.tours,
    actif: id ? nom(s, id) : null,
    avecMenteur: s.menteur !== null,
    question: s.question,
    ontRepondu: Object.keys(s.reponses).length,
    repondants: id ? autres(s).length : 0,
    dernier: s.dernier,
    rates: s.rates,
    /** Jamais l’identité à l’écran tant qu’elle est cherchée : le joueur regarde la TV. */
    trouve: s.phase === 'trouve' ? { name: nom(s, id!), identite: s.identites[id!]!.nom } : null,
    joueurs: ids(s).map((x) => ({
      name: nom(s, x),
      trouve: s.trouves.includes(x),
      identite: s.trouves.includes(x) || s.phase === 'revelation' ? (s.identites[x]?.nom ?? null) : null,
    })),
    endsAt: s.endsAt,
    durationMs: s.dureeMs,
    ranking: rankEntries(s.players, s.points),
  };
}
export type QuiSuisJePublic = ReturnType<typeof publicView>;

function privateView(s: QuiSuisJeState, id: string) {
  const enJeu = s.phase === 'annonce' || s.phase === 'questions' || s.phase === 'trouve';
  const moi = s.identites[id];
  const aMoi = enJeu && actif(s) === id;
  return {
    points: s.points[id] ?? 0,
    rank: rang(s, id),
    aMoi,
    trouve: s.trouves.includes(id),
    /** Les identités des autres. La sienne n’est jamais envoyée à son téléphone avant la fin. */
    autres: enJeu
      ? ids(s)
          .filter((x) => x !== id)
          .map((x) => ({ name: nom(s, x), identite: s.identites[x]!.nom, enCours: x === actif(s) }))
      : [],
    menteur: s.phase === 'questions' && s.menteur === id,
    reponse: s.reponses[id] ?? null,
    essais: aMoi ? s.essais : 0,
    indicePris: s.indices.includes(id),
    indice: s.indices.includes(id) && moi ? moi.indices[Math.min(moi.indices.length, s.tour) - 1]! : null,
    photo: aMoi && moi?.photo && !s.trouves.includes(id) ? { id: moi.photo, flou: flouDe(s.tour) } : null,
  };
}
export type QuiSuisJePrivate = ReturnType<typeof privateView>;

export const quiSuisJeCinema: GameModule<QuiSuisJeState, QuiSuisJeSettings> = {
  manifest: {
    id: 'qui-suis-je-cinema',
    name: 'Qui suis-je ? Version cinéma',
    description:
      'Vous êtes une star ou un personnage de film, et tout le monde le sait sauf vous. Posez vos questions : les autres répondent oui ou non, et l’un d’eux ment.',
    icon: '🕶️',
    category: 'quiz',
    version: '1.0.0',
    apiVersion: 1,
    minPlayers: 3,
    maxPlayers: 10,
    durationMin: 15,
    notice: {
      goal: 'Deviner qui vous êtes avant les autres.',
      steps: [
        'Votre téléphone montre l’identité de tous les autres. Pas la vôtre.',
        'À votre tour, posez des questions à voix haute pendant une minute : « Suis-je mort ? », « Suis-je sympa ? »',
        'Les autres touchent Oui, Non ou Ça dépend. Un menteur, tiré au sort, doit répondre faux.',
        'Une idée ? Tapez-la : deux essais par tour. 300 points au premier tour, 60 de moins à chaque tour suivant.',
        'Un seul indice par partie, pour 50 points.',
      ],
      tips: [
        'Le menteur gagne 30 points quand vous ne trouvez pas pendant ce tour.',
        'Avec une clé TMDB gratuite, on peut être un vrai acteur, avec une photo floue qui s’éclaircit.',
      ],
    },
  },
  settingsSchema: quiSuisJeSettingsSchema,
  defaultSettings: quiSuisJeSettingsSchema.parse({}),
  actions: { reponse: reponseSchema, essai: essaiSchema, indice: videSchema, passer: videSchema },

  initialize: (settings, players) => ({
    phase: 'ready',
    settings: quiSuisJeSettingsSchema.parse(settings),
    players: directory(players),
    points: Object.fromEntries(players.map((p) => [p.id, 0])),
    identites: {},
    ordre: [],
    index: 0,
    tour: 1,
    trouves: [],
    menteur: null,
    reponses: {},
    question: 0,
    dernier: null,
    essais: 0,
    rates: [],
    indices: [],
    recherche: null,
    jeton: 0,
    endsAt: 0,
    dureeMs: 0,
  }),
  ...communs<QuiSuisJeState>(),

  start(s, ctx) {
    if (s.phase !== 'ready') return fail('La partie a déjà commencé');
    if (ids(s).length < 3) return fail('Il faut au moins trois joueurs');
    if (s.settings.qui === 'personnages') return ok(distribuer(s, [], ctx));
    return ok(passer({ ...s, recherche: `vedettes-${ctx.now()}` }, 'casting', CASTING_MS, ctx));
  },

  handleAction(s, p, type, payload, ctx) {
    if (!(p.id in s.players)) return fail('Joueur inconnu dans cette partie');
    if (s.phase !== 'questions') return fail('Ce n’est pas le moment');
    const aMoi = actif(s) === p.id;
    if (type === 'reponse') {
      if (aMoi) return fail('C’est à vous de poser les questions');
      const parsed = reponseSchema.safeParse(payload);
      if (!parsed.success) return fail('Réponse inconnue');
      const next = { ...s, reponses: { ...s.reponses, [p.id]: parsed.data.rep } };
      if (!everyConnectedDone(ctx, autres(s), (id) => id in next.reponses)) return ok(next);
      const compte = (r: Reponse) => Object.values(next.reponses).filter((x) => x === r).length;
      return ok({
        ...next,
        reponses: {},
        question: s.question + 1,
        dernier: { oui: compte('oui'), non: compte('non'), bof: compte('bof') },
      });
    }
    if (!aMoi) return fail('Ce n’est pas votre tour');
    if (type === 'essai') {
      const parsed = essaiSchema.safeParse(payload);
      if (!parsed.success) return fail('Écrivez un nom');
      if (s.essais <= 0) return fail('Plus d’essai pour ce tour');
      if (bonneIdentite(parsed.data.texte, s.identites[p.id]!.nom)) {
        const gain = Math.max(60, POINTS_TROUVE - (s.tour - 1) * PERTE_PAR_TOUR);
        return ok(
          passer(
            { ...s, trouves: [...s.trouves, p.id], points: addPoints(s.points, p.id, gain) },
            'trouve',
            TROUVE_MS,
            ctx,
          ),
        );
      }
      const next = { ...s, essais: s.essais - 1, rates: [...s.rates, parsed.data.texte] };
      return ok(next.essais > 0 ? next : menteurPaye(next, ctx));
    }
    if (type === 'indice') {
      if (s.indices.includes(p.id)) return fail('Un seul indice par partie');
      return ok({ ...s, indices: [...s.indices, p.id], points: addPoints(s.points, p.id, -PRIX_INDICE) });
    }
    if (type === 'passer') return ok(menteurPaye(s, ctx));
    return fail('Action inconnue');
  },

  pendingJob: (s) =>
    s.recherche && s.phase === 'casting'
      ? { id: s.recherche, kind: 'web', input: Object.keys(s.players).length }
      : null,
  runJob: (job) => sansErreur(mediasWeb()?.vedettes(job.input as number), []),
  completeJob(s, jobId, outcome, ctx) {
    if (jobId !== s.recherche || s.phase !== 'casting') return s;
    return distribuer(s, outcome.ok ? (outcome.value as VedetteWeb[]) : [], ctx);
  },

  onTimer: (s, key, ctx) => (key === SUITE ? (s.phase === 'questions' ? menteurPaye(s, ctx) : avance(s, ctx)) : s),
  nextRound: (s, ctx) => (s.phase === 'questions' ? menteurPaye(s, ctx) : avance(s, ctx)),
  end: (s, ctx) => passer({ ...s, recherche: null }, 'final', 0, ctx),
  getPublicState: publicView,
  getPlayerState: privateView,
  getHostState: () => ({}),

  suggest(s, id, random) {
    if (s.phase !== 'questions') return null;
    if (actif(s) === id) {
      if (s.question < 2) return null;
      const juste = random() < 0.3;
      return {
        type: 'essai',
        payload: { texte: juste ? s.identites[id]!.nom : 'Un inconnu' },
        key: `essai-${s.tour}-${s.essais}`,
      };
    }
    if (id in s.reponses) return null;
    return {
      type: 'reponse',
      payload: { rep: random() < 0.5 ? 'oui' : 'non' },
      key: `rep-${s.tour}-${s.index}-${s.question}`,
    };
  },
};

/** Le tour finit sans avoir trouvé : le menteur est payé, s’il a eu l’occasion de mentir. */
function menteurPaye(s: QuiSuisJeState, ctx: GameContext): QuiSuisJeState {
  const points = s.menteur && s.question > 0 ? addPoints(s.points, s.menteur, POINTS_MENTEUR) : s.points;
  return suivant({ ...s, points }, ctx);
}
