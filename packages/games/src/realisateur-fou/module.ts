import { z } from 'zod';
import type { GameContext, GameModule } from '@partyhub/shared';
import { freshDeck, markDrawn } from '../common/deck.js';
import { addPoints, directory, everyConnectedDone, fail, ok, rankEntries, shuffle } from '../common/engine.js';
import { dureeNarration } from '../common/narration.js';
import { communs, entrer, nom, passer, rang, SUITE, type EtatSoiree } from '../common/soiree.js';
import { mediasWeb, sansErreur } from '../web/medias.js';
import { AMBIANCES, BRUITS_PLANS, FILMS, MISSIONS, NARRATEUR, ORDRE_MISSIONS, type Mission } from './textes.js';

/**
 * Le réalisateur fou. Un film connu, des missions secrètes réparties sur les téléphones, puis plusieurs
 * bandes-annonces montées avec les réponses de tout le monde. On vote pour la meilleure, puis pour la meilleure idée
 * de la gagnante.
 */
export const realisateurFouSettingsSchema = z.object({
  films: z.number().int().min(1).max(4).default(2),
});
export type RealisateurFouSettings = z.infer<typeof realisateurFouSettingsSchema>;
export type RealisateurFouPhase =
  'ready' | 'casting' | 'film' | 'ecriture' | 'montage' | 'projection' | 'vote' | 'oscar' | 'bilan' | 'final';

const CASTING_MS = 7000;
const FILM_MS = 6500;
const ECRITURE_MS = 45_000;
const PAR_MISSION_MS = 25_000;
const MONTAGE_MS = 12_000;
const VOTE_MS = 25_000;
const BILAN_MS = 10_000;
export const POINTS_FILM = 20;
export const POINTS_OSCAR = 50;

const ecrireSchema = z.object({ n: z.number().int().min(0).max(5), texte: z.string().trim().min(2).max(110) });
const choixSchema = z.object({ choix: z.number().int().min(0).max(4) });

/** Un plan de bande-annonce : une mission, son auteur et ce qu’il a écrit. */
export interface Plan {
  mission: Mission;
  /** Bande-annonce à laquelle il appartient. */
  bande: number;
  auteur: string;
  texte: string;
  /** Écrit par la maison, faute de réponse. */
  secours: boolean;
  idees: string[];
  phrase: string;
  bruitNom: string;
  voix: string | null;
  bruit: string | null;
}
interface FilmDepart {
  titre: string;
  annee: string;
  image: string | null;
}

export interface RealisateurFouState extends EtatSoiree {
  phase: RealisateurFouPhase;
  settings: RealisateurFouSettings;
  numero: number;
  film: FilmDepart | null;
  reserve: FilmDepart | null;
  plans: Plan[];
  ambiances: string[];
  bande: number;
  plan: number;
  votes: Record<string, number>;
  gagnante: number;
  oscars: number[];
  travail: { id: string; quoi: 'film' | 'montage' } | null;
}

const ids = (s: RealisateurFouState) => Object.keys(s.players);
/** Deux bandes-annonces jusqu’à cinq joueurs, trois au-delà : personne n’a plus de quatre missions. */
export const combienDeBandes = (joueurs: number) => (joueurs < 6 ? 2 : 3);
const missionsDe = (s: RealisateurFouState, id: string) => s.plans.filter((p) => p.auteur === id);
const plansDe = (s: RealisateurFouState, bande: number) => s.plans.filter((p) => p.bande === bande);
const pretsTous = (s: RealisateurFouState, id: string) => missionsDe(s, id).every((p) => p.texte !== '');
const votantsOscar = (s: RealisateurFouState) =>
  ids(s).filter((id) => plansDe(s, s.gagnante).some((p) => p.auteur !== id));

function filmDeSecours(ctx: GameContext): FilmDepart {
  const titre = freshDeck('realisateur-fou', FILMS, ctx.random)[0]!;
  markDrawn('realisateur-fou', titre);
  return { titre, annee: '', image: null };
}

function ouvrir(s: RealisateurFouState, ctx: GameContext): RealisateurFouState {
  if (s.numero >= s.settings.films) return passer(s, 'final', 0, ctx);
  const bandes = combienDeBandes(ids(s).length);
  const joueurs = shuffle(ids(s), ctx.random);
  const idees = Object.fromEntries(
    ORDRE_MISSIONS.map((m) => [m, freshDeck(`realisateur-fou:${m}`, MISSIONS[m].idees.split('\n'), ctx.random)]),
  );
  const pris: Record<string, number> = {};
  const plans = Array.from({ length: bandes }, (_, bande) => ORDRE_MISSIONS.map((mission) => ({ bande, mission })))
    .flat()
    .map(({ bande, mission }, i): Plan => {
      const debut = pris[mission] ?? 0;
      pris[mission] = debut + 3;
      const auMoinsUne = <T>(l: readonly T[]) => l[Math.floor(ctx.random() * l.length)]!;
      return {
        bande,
        mission,
        // En faisant tourner la liste, chaque bande-annonce mélange les auteurs.
        auteur: joueurs[(i + (joueurs.length === 5 ? bande : 0)) % joueurs.length]!,
        texte: '',
        secours: false,
        idees: [0, 1, 2].map((k) => idees[mission]![(debut + k) % idees[mission]!.length]!),
        phrase: auMoinsUne(NARRATEUR[mission]),
        bruitNom: auMoinsUne(BRUITS_PLANS[mission]),
        voix: null,
        bruit: null,
      };
    });
  const next: RealisateurFouState = {
    ...s,
    numero: s.numero + 1,
    film: s.reserve ?? filmDeSecours(ctx),
    reserve: null,
    plans,
    ambiances: shuffle(AMBIANCES, ctx.random).slice(0, bandes),
    bande: 0,
    plan: 0,
    votes: {},
    gagnante: 0,
    oscars: [],
    travail: s.numero + 1 < s.settings.films ? { id: `film-${ctx.now()}`, quoi: 'film' } : null,
  };
  return passer(next, 'film', FILM_MS, ctx);
}

/** Texte lu par le narrateur, sans double ponctuation. */
export const repliqueDe = (p: Pick<Plan, 'phrase' | 'texte'>) =>
  p.phrase.replace('{x}', p.texte.replace(/[.\s]+$/, '')).replace(/([!?…])\./g, '$1');

function monter(s: RealisateurFouState, ctx: GameContext): RealisateurFouState {
  const plans = s.plans.map((p) => (p.texte ? p : { ...p, texte: p.idees[0]!, secours: true }));
  return passer({ ...s, plans, travail: { id: `montage-${ctx.now()}`, quoi: 'montage' } }, 'montage', MONTAGE_MS, ctx);
}

const projeter = (s: RealisateurFouState, bande: number, plan: number, ctx: GameContext) =>
  passer(
    { ...s, bande, plan },
    'projection',
    dureeNarration(repliqueDe(plansDe(s, bande)[plan]!)) + (plan === ORDRE_MISSIONS.length - 1 ? 3200 : 1100),
    ctx,
  );

function compterFilm(s: RealisateurFouState, ctx: GameContext): RealisateurFouState {
  const voix = s.ambiances.map((_, i) => Object.values(s.votes).filter((v) => v === i).length);
  const max = Math.max(...voix);
  const gagnante = shuffle(
    voix.flatMap((v, i) => (v === max ? [i] : [])),
    ctx.random,
  )[0]!;
  const points = plansDe(s, gagnante).reduce((p, x) => (x.secours ? p : addPoints(p, x.auteur, POINTS_FILM)), s.points);
  return passer({ ...s, gagnante, points, votes: {} }, 'oscar', VOTE_MS, ctx);
}

function compterOscar(s: RealisateurFouState, ctx: GameContext): RealisateurFouState {
  const plans = plansDe(s, s.gagnante);
  const oscars = plans.map((_, i) => Object.values(s.votes).filter((v) => v === i).length);
  const points = plans.reduce(
    (p, x, i) => (x.secours ? p : addPoints(p, x.auteur, POINTS_OSCAR * oscars[i]!)),
    s.points,
  );
  return passer({ ...s, oscars, points }, 'bilan', BILAN_MS, ctx);
}

function avance(s: RealisateurFouState, ctx: GameContext): RealisateurFouState {
  switch (s.phase) {
    case 'casting':
      return ouvrir(s, ctx);
    case 'film': {
      const plus = Math.max(...ids(s).map((id) => missionsDe(s, id).length));
      return passer(s, 'ecriture', ECRITURE_MS + plus * PAR_MISSION_MS, ctx);
    }
    case 'ecriture':
      return monter(s, ctx);
    case 'montage':
      return projeter({ ...s, travail: null }, 0, 0, ctx);
    case 'projection':
      if (s.plan + 1 < ORDRE_MISSIONS.length) return projeter(s, s.bande, s.plan + 1, ctx);
      if (s.bande + 1 < s.ambiances.length) return projeter(s, s.bande + 1, 0, ctx);
      return passer(s, 'vote', VOTE_MS, ctx);
    case 'vote':
      return compterFilm(s, ctx);
    case 'oscar':
      return compterOscar(s, ctx);
    case 'bilan':
      return ouvrir(s, ctx);
    default:
      return s;
  }
}

type Resultat = { film: FilmDepart | null } | { plans: Array<Pick<Plan, 'voix' | 'bruit'>> };
type Demande = { quoi: 'film' } | { quoi: 'montage'; plans: Array<{ texte: string; bruit: string }> };
export async function travailler(d: Demande): Promise<Resultat> {
  const web = mediasWeb();
  if (d.quoi === 'film') {
    const f = await sansErreur(web?.filmConnu(), null);
    return { film: f && { titre: f.titre, annee: f.annee, image: f.image } };
  }
  return {
    plans: await Promise.all(
      d.plans.map(async (p) => {
        const [voix, bruit] = await Promise.all([
          sansErreur(web?.voix(p.texte), null),
          sansErreur(web?.bruit(p.bruit), null),
        ]);
        return { voix, bruit };
      }),
    ),
  };
}

function publicView(s: RealisateurFouState) {
  const titreDe = (bande: number) => plansDe(s, bande).find((p) => p.mission === 'titre')?.texte ?? '';
  const p = s.phase === 'projection' ? plansDe(s, s.bande)[s.plan]! : null;
  const palmares = s.phase === 'oscar' || s.phase === 'bilan';
  const max = Math.max(0, ...s.oscars);
  return {
    mode: 'realisateur-fou' as const,
    phase: s.phase,
    numero: s.numero,
    total: s.settings.films,
    film: s.film,
    attente:
      s.phase === 'ecriture'
        ? ids(s)
            .filter((id) => !pretsTous(s, id))
            .map((id) => nom(s, id))
        : [],
    projection: p
      ? {
          bande: s.bande + 1,
          bandes: s.ambiances.length,
          ambiance: s.ambiances[s.bande]!,
          plan: s.plan,
          mission: p.mission,
          texte: p.texte,
          replique: repliqueDe(p),
          voix: p.voix,
          bruit: p.bruit,
        }
      : null,
    affiches: s.phase === 'vote' ? s.ambiances.map((_, i) => titreDe(i)) : [],
    gagnante: palmares ? titreDe(s.gagnante) : null,
    /** Les auteurs n’apparaissent qu’au bilan. */
    plans: palmares
      ? plansDe(s, s.gagnante).map((x, i) => ({
          mission: MISSIONS[x.mission].nom,
          texte: x.texte,
          auteur: s.phase === 'bilan' ? (x.secours ? 'PartyHub' : nom(s, x.auteur)) : null,
          voix: s.oscars[i] ?? 0,
          gagnant: s.phase === 'bilan' && max > 0 && s.oscars[i] === max,
        }))
      : [],
    votants: Object.keys(s.votes).length,
    attendus: s.phase === 'oscar' ? votantsOscar(s).length : ids(s).length,
    endsAt: s.endsAt,
    durationMs: s.dureeMs,
    ranking: rankEntries(s.players, s.points),
  };
}
export type RealisateurFouPublic = ReturnType<typeof publicView>;

function privateView(s: RealisateurFouState, id: string) {
  return {
    points: s.points[id] ?? 0,
    rank: rang(s, id),
    missions:
      s.phase === 'ecriture'
        ? missionsDe(s, id).map((p) => ({
            mission: p.mission,
            nom: MISSIONS[p.mission].nom,
            consigne: MISSIONS[p.mission].consigne,
            max: MISSIONS[p.mission].max,
            idees: p.idees,
            fait: p.texte !== '',
          }))
        : [],
    vote: s.votes[id] ?? null,
    miens: s.phase === 'oscar' ? plansDe(s, s.gagnante).flatMap((p, i) => (p.auteur === id ? [i] : [])) : [],
  };
}
export type RealisateurFouPrivate = ReturnType<typeof privateView>;

export const realisateurFou: GameModule<RealisateurFouState, RealisateurFouSettings> = {
  manifest: {
    id: 'realisateur-fou',
    name: 'Le réalisateur fou',
    description:
      'Un film culte, des missions secrètes et zéro budget : chacun invente un morceau, et la TV monte des bandes-annonces catastrophiques avec une voix de cinéma.',
    icon: '🎥',
    category: 'quiz',
    version: '1.0.0',
    apiVersion: 1,
    minPlayers: 3,
    maxPlayers: 12,
    durationMin: 12,
    notice: {
      goal: 'Massacrer un film connu avec les meilleures idées.',
      steps: [
        'La TV choisit un film. Votre téléphone vous donne des missions secrètes.',
        'Détourner le titre, trouver un genre, un héros, un méchant ou la scène finale : écrivez vite, écrivez mal.',
        'La TV mélange tout et projette plusieurs bandes-annonces.',
        'Votez pour la meilleure : 20 points par idée à ceux qui l’ont écrite.',
        'Puis remettez l’Oscar de la meilleure idée : 50 points par vote reçu.',
      ],
      tips: [
        'En panne ? « Souffler » propose une idée.',
        'Avec une clé ElevenLabs gratuite, une vraie voix lit les bandes-annonces. Avec TMDB, les films ont leur image.',
      ],
    },
  },
  settingsSchema: realisateurFouSettingsSchema,
  defaultSettings: realisateurFouSettingsSchema.parse({}),
  actions: { ecrire: ecrireSchema, vote: choixSchema },

  initialize: (settings, players) => ({
    phase: 'ready',
    settings: realisateurFouSettingsSchema.parse(settings),
    players: directory(players),
    points: Object.fromEntries(players.map((p) => [p.id, 0])),
    numero: 0,
    film: null,
    reserve: null,
    plans: [],
    ambiances: [],
    bande: 0,
    plan: 0,
    votes: {},
    gagnante: 0,
    oscars: [],
    travail: null,
    endsAt: 0,
    dureeMs: 0,
  }),
  ...communs<RealisateurFouState>(),
  onPlayerJoin: entrer,
  accueille: (s) => s.phase !== 'final',

  start(s, ctx) {
    if (s.phase !== 'ready') return fail('La partie a déjà commencé');
    if (ids(s).length < 3) return fail('Il faut au moins trois joueurs');
    return ok(passer({ ...s, travail: { id: `film-${ctx.now()}`, quoi: 'film' } }, 'casting', CASTING_MS, ctx));
  },

  handleAction(s, p, type, payload, ctx) {
    if (!(p.id in s.players)) return fail('Joueur inconnu dans cette partie');
    if (type === 'ecrire') {
      if (s.phase !== 'ecriture') return fail('Le tournage est terminé');
      const parsed = ecrireSchema.safeParse(payload);
      const cible = parsed.success ? missionsDe(s, p.id)[parsed.data.n] : undefined;
      if (!parsed.success || !cible) return fail('Texte vide ou trop long');
      if (parsed.data.texte.length > MISSIONS[cible.mission].max) return fail('Texte trop long');
      const next = { ...s, plans: s.plans.map((x) => (x === cible ? { ...x, texte: parsed.data.texte } : x)) };
      return ok(everyConnectedDone(ctx, ids(s), (id) => pretsTous(next, id)) ? monter(next, ctx) : next);
    }
    if (type === 'vote') {
      if (s.phase !== 'vote' && s.phase !== 'oscar') return fail('Pas de vote maintenant');
      if (p.id in s.votes) return fail('Vote déjà enregistré');
      const parsed = choixSchema.safeParse(payload);
      if (!parsed.success) return fail('Choix inconnu');
      const { choix } = parsed.data;
      if (s.phase === 'vote' && choix >= s.ambiances.length) return fail('Choix inconnu');
      if (s.phase === 'oscar' && plansDe(s, s.gagnante)[choix]!.auteur === p.id) return fail('On ne vote pas pour soi');
      const next = { ...s, votes: { ...s.votes, [p.id]: choix } };
      const attendus = s.phase === 'vote' ? ids(s) : votantsOscar(s);
      if (!everyConnectedDone(ctx, attendus, (id) => id in next.votes)) return ok(next);
      return ok(s.phase === 'vote' ? compterFilm(next, ctx) : compterOscar(next, ctx));
    }
    return fail('Action inconnue');
  },

  pendingJob(s) {
    if (!s.travail || s.phase === 'final') return null;
    const input: Demande =
      s.travail.quoi === 'film'
        ? { quoi: 'film' }
        : { quoi: 'montage', plans: s.plans.map((p) => ({ texte: repliqueDe(p), bruit: p.bruitNom })) };
    return { id: s.travail.id, kind: 'web', input };
  },
  runJob: (job) => travailler(job.input as Demande),
  completeJob(s, jobId, outcome, ctx) {
    if (jobId !== s.travail?.id) return s;
    const r = outcome.ok ? (outcome.value as Resultat) : null;
    const next = { ...s, travail: null };
    if (s.travail.quoi === 'film') {
      const trouve = { ...next, reserve: r && 'film' in r ? r.film : null };
      return s.phase === 'casting' ? ouvrir(trouve, ctx) : trouve;
    }
    const plans = r && 'plans' in r ? s.plans.map((p, i) => ({ ...p, ...r.plans[i] })) : s.plans;
    return s.phase === 'montage' ? avance({ ...next, plans }, ctx) : next;
  },

  onTimer: (s, key, ctx) => (key === SUITE ? avance(s, ctx) : s),
  nextRound: avance,
  end: (s, ctx) => passer({ ...s, travail: null }, 'final', 0, ctx),
  getPublicState: publicView,
  getPlayerState: privateView,
  getHostState: () => ({}),

  suggest(s, id, random) {
    if (s.phase === 'ecriture') {
      const n = missionsDe(s, id).findIndex((p) => p.texte === '');
      if (n < 0) return null;
      return {
        type: 'ecrire',
        payload: { n, texte: missionsDe(s, id)[n]!.idees[0]! },
        key: `ecrire-${s.numero}-${n}`,
      };
    }
    if ((s.phase === 'vote' || s.phase === 'oscar') && !(id in s.votes)) {
      const choix =
        s.phase === 'vote'
          ? s.ambiances.map((_, i) => i)
          : plansDe(s, s.gagnante).flatMap((p, i) => (p.auteur === id ? [] : [i]));
      if (choix.length === 0) return null;
      return {
        type: 'vote',
        payload: { choix: choix[Math.floor(random() * choix.length)]! },
        key: `${s.phase}-${s.numero}`,
      };
    }
    return null;
  },
};
