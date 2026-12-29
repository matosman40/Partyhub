import { z } from 'zod';
import type { GameContext, GameModule } from '@partyhub/shared';
import { freshDeck, markDrawn } from '../common/deck.js';
import { addPoints, directory, everyConnectedDone, fail, ok, rankEntries, shuffle } from '../common/engine.js';
import { dureeNarration } from '../common/narration.js';
import { communs, entrer, nom, passer, rang, SUITE, type EtatSoiree } from '../common/soiree.js';
import { mediasWeb, sansErreur } from '../web/medias.js';
import { HISTOIRES, type Etape, type Histoire } from './histoires.js';

/**
 * Le cinéma interactif. Une histoire racontée sur la TV, quatre suites possibles, un vote sur les téléphones. La
 * majorité décide, le hasard fait le reste : si ça tourne mal, quelqu’un qui a voté pour y reste. Les morts continuent
 * de voter, en fantômes.
 */
export const cinemaInteractifSettingsSchema = z.object({
  histoire: z.enum(['hasard', 'manoir', 'mars', 'mariage', 'camping']).default('hasard'),
  scenes: z.number().int().min(4).max(7).default(6),
});
export type CinemaInteractifSettings = z.infer<typeof cinemaInteractifSettingsSchema>;
export type CinemaInteractifPhase = 'ready' | 'titre' | 'scene' | 'vote' | 'issue' | 'fin' | 'final';

export const TITRE_MS = 7000;
export const VOTE_MS = 22_000;
export const POINTS_MAJORITE = 30;
export const POINTS_BIEN = 40;
export const POINTS_VIVANT = 100;
export const LETTRES = ['A', 'B', 'C', 'D'] as const;

const voteSchema = z.object({ choix: z.number().int().min(0).max(3) });

export interface Audio {
  voix: string | null;
  bruit: string | null;
}
export interface Issue {
  choix: number;
  bien: boolean;
  /** Le joueur dont parle le texte : le mort, ou celui qui s’en tire. */
  joueur: string | null;
  texte: string;
  voix: number[];
  auSort: boolean;
}

export interface CinemaInteractifState extends EtatSoiree {
  phase: CinemaInteractifPhase;
  settings: CinemaInteractifSettings;
  histoire: string;
  scenes: Etape[];
  index: number;
  votes: Record<string, number>;
  morts: string[];
  issue: Issue | null;
  fin: string;
  /** Voix et bruits, par texte ou nom de bruit. Demandés à l’avance, jamais attendus. */
  audio: Record<string, Audio>;
  enCours: string | null;
}

const ids = (s: CinemaInteractifState) => Object.keys(s.players);
const vivants = (s: CinemaInteractifState) => ids(s).filter((id) => !s.morts.includes(id));
const scene = (s: CinemaInteractifState) => s.scenes[s.index]!;
const film = (s: CinemaInteractifState): Histoire => HISTOIRES.find((h) => h.id === s.histoire) ?? HISTOIRES[0]!;

/** À trois, tout le monde mourrait avant la fin : le danger suit le nombre de joueurs. */
export const risque = (joueurs: number, scenes: number) => Math.min(0.55, Math.max(0.22, (0.6 * joueurs) / scenes));

function compter(s: CinemaInteractifState, ctx: GameContext): CinemaInteractifState {
  const voix = [0, 0, 0, 0];
  for (const v of Object.values(s.votes)) voix[v]!++;
  const max = Math.max(...voix);
  const tete = voix.flatMap((v, i) => (v === max ? [i] : []));
  const choix = shuffle(tete, ctx.random)[0]!;
  const suite = scene(s).choix[choix]!;
  const partisans = ids(s).filter((id) => s.votes[id] === choix);
  // Il faut encore quelqu’un à perdre. Sans vivant parmi les partisans, un vivant paie pour les fantômes.
  const reste = vivants(s);
  const bien = reste.length === 0 || ctx.random() >= risque(ids(s).length, s.scenes.length);
  const parmi = bien
    ? reste
    : reste.some((id) => partisans.includes(id))
      ? reste.filter((id) => partisans.includes(id))
      : reste;
  const brut = bien ? suite.bien : suite.mal;
  const joueur = brut.includes('{j}') || !bien ? (shuffle(parmi, ctx.random)[0] ?? null) : null;
  let { points } = s;
  for (const id of partisans) points = addPoints(points, id, POINTS_MAJORITE + (bien ? POINTS_BIEN : 0));
  const texte = brut.replaceAll('{j}', joueur ? nom(s, joueur) : 'quelqu’un');
  return passer(
    {
      ...s,
      points,
      morts: !bien && joueur ? [...s.morts, joueur] : s.morts,
      issue: { choix, bien, joueur, texte, voix, auSort: tete.length > 1 },
    },
    'issue',
    dureeNarration(texte) + 3500,
    ctx,
  );
}

function finir(s: CinemaInteractifState, ctx: GameContext): CinemaInteractifState {
  const v = vivants(s);
  const n = ids(s).length;
  const fin = film(s).fins[v.length === n ? 0 : v.length > 1 ? 1 : v.length === 1 ? 2 : 3];
  const points = v.reduce((p, id) => addPoints(p, id, POINTS_VIVANT), s.points);
  return passer({ ...s, fin, points }, 'fin', dureeNarration(fin) + 5000, ctx);
}

function ouvrir(s: CinemaInteractifState, index: number, ctx: GameContext): CinemaInteractifState {
  if (index >= s.scenes.length) return finir(s, ctx);
  const next = { ...s, index, votes: {}, issue: null };
  return passer(next, 'scene', dureeNarration(scene(next).texte) + 1200, ctx);
}

function avance(s: CinemaInteractifState, ctx: GameContext): CinemaInteractifState {
  switch (s.phase) {
    case 'titre':
      return ouvrir(s, 0, ctx);
    case 'scene':
      return passer(s, 'vote', VOTE_MS, ctx);
    case 'vote':
      return compter(s, ctx);
    case 'issue':
      return ouvrir(s, s.index + 1, ctx);
    case 'fin':
      return passer(s, 'final', 0, ctx);
    default:
      return s;
  }
}

/** Prochaine voix à préparer : la scène en cours, la suivante, puis les fins. */
function aPreparer(s: CinemaInteractifState): string | null {
  const textes = [
    ...s.scenes.slice(s.index, s.index + 2).map((e) => e.texte),
    ...(s.index >= s.scenes.length - 2 ? film(s).fins : []),
  ];
  return textes.find((t) => !(t in s.audio)) ?? null;
}
export async function sonoriser(texte: string): Promise<Audio> {
  const web = mediasWeb();
  const etape = HISTOIRES.flatMap((h) => [h.debut, ...h.milieu, h.climax]).find((e) => e.texte === texte);
  const [voix, bruit] = await Promise.all([
    sansErreur(web?.voix(texte), null),
    etape ? sansErreur(web?.bruit(etape.bruit), null) : null,
  ]);
  return { voix, bruit };
}
const demander = (s: CinemaInteractifState) => ({ ...s, enCours: s.phase === 'final' ? null : aPreparer(s) });

function publicView(s: CinemaInteractifState) {
  const h = film(s);
  const enScene = s.phase === 'scene' || s.phase === 'vote' || s.phase === 'issue';
  const e = enScene ? scene(s) : null;
  const texte = s.phase === 'fin' ? s.fin : s.phase === 'scene' || s.phase === 'vote' ? e!.texte : '';
  return {
    mode: 'cinema-interactif' as const,
    phase: s.phase,
    histoire: h.id,
    titre: h.titre,
    ambiance: h.ambiance,
    scene: s.index + 1,
    total: s.scenes.length,
    texte,
    audio: s.audio[texte] ?? { voix: null, bruit: null },
    choix: e?.choix.map((c) => c.texte) ?? [],
    votants: Object.keys(s.votes).length,
    attendus: ids(s).length,
    issue:
      s.phase === 'issue' && s.issue ? { ...s.issue, joueur: s.issue.joueur ? nom(s, s.issue.joueur) : null } : null,
    /** Le mort du moment n’est marqué qu’après son récit, pour ne pas gâcher la surprise. */
    equipage: ids(s).map((id) => ({
      name: nom(s, id),
      mort: s.morts.includes(id) && !(s.phase === 'issue' && s.issue?.joueur === id && !s.issue.bien),
    })),
    endsAt: s.endsAt,
    durationMs: s.dureeMs,
    ranking: rankEntries(s.players, s.points),
  };
}
export type CinemaInteractifPublic = ReturnType<typeof publicView>;

const privateView = (s: CinemaInteractifState, id: string) => ({
  points: s.points[id] ?? 0,
  rank: rang(s, id),
  vote: s.votes[id] ?? null,
  mort: s.morts.includes(id),
  /** Vient de mourir : le téléphone le dit en grand. */
  victime: s.phase === 'issue' && s.issue?.bien === false && s.issue.joueur === id,
});
export type CinemaInteractifPrivate = ReturnType<typeof privateView>;

export const cinemaInteractif: GameModule<CinemaInteractifState, CinemaInteractifSettings> = {
  manifest: {
    id: 'cinema-interactif',
    name: 'Le cinéma interactif',
    description:
      'Un film d’horreur, d’espace ou de mariage dont vous votez chaque scène. La majorité décide, le hasard tranche, et quelqu’un paie pour les autres.',
    icon: '🎟️',
    category: 'quiz',
    version: '1.0.0',
    apiVersion: 1,
    minPlayers: 2,
    maxPlayers: 12,
    durationMin: 8,
    notice: {
      goal: 'Arriver vivant au générique, avec le plus de points.',
      steps: [
        'La TV raconte une scène, puis propose quatre suites.',
        'Chacun vote sur son téléphone. La majorité l’emporte : 30 points pour ceux qui ont choisi pareil.',
        'La suite se passe bien, et ils gagnent 40 points de plus. Ou elle se passe mal, et l’un d’eux y reste.',
        'Les morts deviennent des fantômes : ils continuent de voter et de marquer des points.',
        'Au générique, chaque survivant gagne 100 points.',
      ],
      tips: [
        'Voter comme les autres rapporte, mais met votre tête sur la liste.',
        'Les scènes et leurs conséquences changent à chaque partie.',
      ],
    },
  },
  settingsSchema: cinemaInteractifSettingsSchema,
  defaultSettings: cinemaInteractifSettingsSchema.parse({}),
  actions: { vote: voteSchema },

  initialize: (settings, players) => ({
    phase: 'ready',
    settings: cinemaInteractifSettingsSchema.parse(settings),
    players: directory(players),
    points: Object.fromEntries(players.map((p) => [p.id, 0])),
    histoire: '',
    scenes: [],
    index: 0,
    votes: {},
    morts: [],
    issue: null,
    fin: '',
    audio: {},
    enCours: null,
    endsAt: 0,
    dureeMs: 0,
  }),
  ...communs<CinemaInteractifState>(),
  onPlayerJoin: entrer,
  accueille: (s) => s.phase !== 'fin' && s.phase !== 'final',

  start(s, ctx) {
    if (s.phase !== 'ready') return fail('La partie a déjà commencé');
    if (ids(s).length < 2) return fail('Il faut au moins deux joueurs');
    const id =
      s.settings.histoire === 'hasard'
        ? freshDeck(
            'cinema-interactif',
            HISTOIRES.map((h) => h.id),
            ctx.random,
          )[0]!
        : s.settings.histoire;
    markDrawn('cinema-interactif', id);
    const h = HISTOIRES.find((x) => x.id === id)!;
    const milieu = shuffle(h.milieu, ctx.random).slice(0, s.settings.scenes - 2);
    const scenes = [h.debut, ...milieu, h.climax].map((e) => ({ ...e, choix: shuffle(e.choix, ctx.random) }));
    return ok(demander(passer({ ...s, histoire: id, scenes }, 'titre', TITRE_MS, ctx)));
  },

  handleAction(s, p, type, payload, ctx) {
    if (!(p.id in s.players)) return fail('Joueur inconnu dans cette partie');
    if (type !== 'vote') return fail('Action inconnue');
    if (s.phase !== 'vote') return fail('Pas de vote maintenant');
    if (p.id in s.votes) return fail('Vote déjà enregistré');
    const parsed = voteSchema.safeParse(payload);
    if (!parsed.success) return fail('Choix inconnu');
    const next = { ...s, votes: { ...s.votes, [p.id]: parsed.data.choix } };
    return ok(everyConnectedDone(ctx, ids(s), (id) => id in next.votes) ? compter(next, ctx) : next);
  },

  pendingJob: (s) =>
    s.enCours && s.phase !== 'final' ? { id: `voix:${s.enCours}`, kind: 'web', input: s.enCours } : null,
  runJob: (job) => sonoriser(job.input as string),
  completeJob(s, jobId, outcome) {
    if (jobId !== `voix:${s.enCours}`) return s;
    const audio = outcome.ok ? (outcome.value as Audio) : { voix: null, bruit: null };
    return demander({ ...s, audio: { ...s.audio, [s.enCours!]: audio } });
  },

  onTimer: (s, key, ctx) => (key === SUITE ? demanderSiLibre(avance(s, ctx)) : s),
  nextRound: (s, ctx) => demanderSiLibre(avance(s, ctx)),
  end: (s, ctx) => passer({ ...s, enCours: null }, 'final', 0, ctx),
  getPublicState: publicView,
  getPlayerState: privateView,
  getHostState: () => ({}),

  suggest(s, id, random) {
    if (s.phase !== 'vote' || id in s.votes) return null;
    return { type: 'vote', payload: { choix: Math.floor(random() * 4) }, key: `vote-${s.index}` };
  },
};
function demanderSiLibre(s: CinemaInteractifState): CinemaInteractifState {
  return s.enCours && s.phase !== 'final' ? s : demander(s);
}
