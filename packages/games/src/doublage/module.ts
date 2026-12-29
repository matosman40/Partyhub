import { z } from 'zod';
import type { GameContext, GameModule, PlayerRef } from '@partyhub/shared';
import { freshDeck, markDrawn } from '../common/deck.js';
import { directory, everyConnectedDone, fail, ok, rankEntries, shuffle } from '../common/engine.js';
import {
  cartesRecues,
  ecrireCartes,
  meler,
  nouveauTravailIa,
  travailIa,
  type RecettesIa,
} from '../common/ia-cartes.js';
import { askAiJson } from '../common/ai-json.js';
import { attribuer, BANQUE, decouper, demandeVoix, lireSrt, souffler, type SceneBrute } from './decoupe.js';
import { FILM_IDS, FILMS, FONDS, GENRES, type FilmId, type Genre } from './films.js';
import { ANNOTEES } from './scenes-annotees.js';
import { VARIEES } from './scenes-variees.js';
import { amorcer, entreAdultes, extraits, theme, THEME_IDS, type ThemeId } from './themes.js';
import { dureeMs, FOND_DU_STYLE, ROLES, rolesDe, SCENES as ECRITES, STYLES, type Role, type Scene } from './scenes.js';

/**
 * Doublage sauvage : un joueur, le réalisateur, choisit le type d’extrait et le type de scène. Un à trois autres doublent
 * alors un extrait de douze secondes au plus, avec deux répliques au maximum chacun, et leur téléphone pour micro. Seule la
 * première réplique est écrite, le reste s’invente. L’extrait passe d’abord
 * avec son vrai son, puis une seconde fois en silence, sous une bande rythmo qui dit qui parle et quand. Il est enfin
 * rejoué avec les nouvelles voix et une musique d’ambiance, et le public note, puis désigne la meilleure voix.
 *
 * Chacun parle quand son personnage parle : dans les scènes fournies, chaque réplique est attribuée au bon personnage,
 * à la main. L’IA de la salle, s’il y en a une, fait de même sur d’autres passages des films, d’après leurs sous-titres.
 *
 * L’écran principal lit la vidéo : le jeu n’avance qu’une fois l’extrait chargé. L’heure de fin (`endsAt`) sert
 * d’horloge commune à la TV et aux téléphones.
 */

export const doublageSettingsSchema = z.object({
  /** Passages par joueur. */
  passages: z.number().int().min(1).max(4).default(2),
  /** Un joueur choisit l’extrait et le type de scène avant chaque passage. */
  realisateur: z.boolean().default(true),
  /** Répliques écrites d’avance, que chacun peut changer. */
  textes: z.boolean().default(true),
  /** Façon de jouer imposée. */
  styles: z.boolean().default(true),
  /** Musique d’ambiance sous les voix, au rejeu. */
  fond: z.boolean().default(true),
  /** Nombre de comédiens par scène. Seul, on double tous les personnages, l’un après l’autre. */
  voix: z.union([z.literal('auto'), z.literal(1), z.literal(2), z.literal(3), z.literal(4)]).default('auto'),
  /** Type de vidéo. */
  genre: z.enum(['tout', ...GENRES]).default('tout'),
});
export type DoublageSettings = z.infer<typeof doublageSettingsSchema>;

export type DoublagePhase =
  | 'ready'
  | 'choix'
  | 'casting'
  | 'projection'
  | 'preparation'
  | 'doublage'
  | 'rediffusion'
  | 'vote'
  | 'bilan'
  | 'palme'
  | 'prix'
  | 'final';

/** Plafond d’une voix : l’envoi entier doit tenir sous la limite du serveur (512 Ko). */
export const VOIX_MAX_CHARS = 480_000;
export const TEXTE_MAX = 140;
/** Compte à rebours avant la première image du doublage. */
export const ELAN_MS = 4000;
const SON = /^data:audio\/(webm|ogg|mp4|wav)(;codecs=[A-Za-z0-9.,-]+)?;base64,[A-Za-z0-9+/]+={0,2}$/;

const SUITE = 'suite';
const CHOIX_MS = 30_000;
const CASTING_MS = 7000;
const CHARGE_MS = 25_000;
const PREPA_MS = 60_000;
/** Après la dernière image, délai laissé aux téléphones pour envoyer les voix. */
const ENVOI_MS = 9000;
/** Marge du rejeu : le temps de décoder les voix et de revenir au début. */
const REJEU_MARGE_MS = 6000;
const VOTE_MS = 25_000;
const BILAN_MS = 8000;
const PRIX_MS = 14_000;
const ECHECS_MAX = 3;
export const POINTS_ETOILE = 20;
/** Bonus de la meilleure voix, partagé selon les votes reçus. */
export const POINTS_VOIX = 40;
/** Scènes découpées gardées pour une partie. */
const AUTOS = 24;
/** Passages soumis à l’IA pour savoir qui parle. */
const PASSAGES_IA = 8;
/** Toutes les scènes fournies : le bon personnage parle au bon moment. */
export const TOUTES: readonly Scene[] = [...ECRITES, ...ANNOTEES, ...VARIEES];
/** Ce que l’on joue : des extraits courts, coupés dans ces scènes. */
export const COURTES: readonly Scene[] = TOUTES.flatMap(extraits);
/** Voix au plus dans un extrait court. */
const VOIX_MAX = 3;
/** En dessous, les mêmes extraits reviendraient sans cesse : on élargit le choix. */
const CHOIX_MIN = 4;
/** Idées par comédien pour « Souffler ». */
const IDEES = 5;

const pretSchema = z.object({
  textes: z.array(z.string().trim().max(TEXTE_MAX)).max(16),
  micro: z.boolean(),
});
export const voixSchema = z.object({
  dataUrl: z.string().max(VOIX_MAX_CHARS).regex(SON, 'Son invalide'),
  /** Début de l’enregistrement, en millisecondes depuis la première image (négatif s’il commence avant). */
  debut: z.number().min(-20_000).max(60_000),
  /** Personnage de la prise : utile quand un seul comédien les joue tous. */
  role: z.enum(ROLES).optional(),
});
const noteSchema = z.object({ etoiles: z.number().int().min(1).max(5), voix: z.enum(['A', 'B', 'C', 'D']).optional() });
/** « surprise » : au hasard. « ecrit » : les répliques fournies avec le film. */
export const TYPES_DE_SCENE = ['surprise', 'ecrit', ...THEME_IDS] as const;
const choisirSchema = z.object({ genre: z.enum(['tout', ...GENRES]), scene: z.enum(TYPES_DE_SCENE) });
const cleSchema = z.object({ cle: z.number().int().min(0) });

export interface Voix {
  dataUrl: string;
  debut: number;
}

/** Une ligne du palmarès : qui a eu la meilleure voix sur cette scène. */
interface Laureat {
  titre: string;
  gagnant: string | null;
  autres: string[];
}

interface Meilleure {
  fond: string;
  scene: Scene;
  roles: Partial<Record<Role, string>>;
  textes: string[];
  style: string;
  voix: Partial<Record<Role, Voix>>;
  moyenne: number;
}

export interface DoublageState {
  phase: DoublagePhase;
  settings: DoublageSettings;
  players: Record<string, string>;
  /** Points gagnés à chaque passage : seuls les meilleurs comptent, pour que chacun en ait autant. */
  gains: Record<string, number[]>;
  scenes: string[];
  /** Scènes découpées dans les films, reçues peu après le lancement. */
  autos: Scene[];
  /** Films que la TV n’a pas su lire : on n’y revient pas. */
  horsService: FilmId[];
  styles: string[];
  fonds: string[];
  fond: string;
  dits: string[];
  duos: Record<string, number>;
  index: number;
  scene: Scene | null;
  /** Celui qui choisit l’extrait, et le nombre de fois où chacun l’a fait. */
  realisateur: string | null;
  diriges: Record<string, number>;
  genre: Genre | 'tout';
  theme: ThemeId | null;
  idees: Record<string, string[]>;
  style: string;
  roles: Partial<Record<Role, string>>;
  joues: Record<string, number>;
  /** Textes de la bande rythmo, dans l’ordre des répliques. */
  textes: string[];
  prets: Record<string, { micro: boolean }>;
  /** Un seul comédien pour tous les personnages, une prise chacun. */
  solo: boolean;
  prise: number;
  /** Personnages dont le micro n’a rien donné : on ne les attend plus. */
  muets: Role[];
  voix: Partial<Record<Role, Voix>>;
  notes: Record<string, number>;
  /** Meilleure voix désignée par chaque juré. */
  choix: Record<string, Role>;
  laureats: Laureat[];
  /** Votes « meilleure voix » reçus sur toute la partie. */
  voixRecues: Record<string, number>;
  bilan: Partial<Record<Role, number>> | null;
  /** Numéro de chargement : une réponse de la TV pour une vidéo précédente est ignorée. */
  cle: number;
  charge: boolean;
  echecs: number;
  meilleure: Meilleure | null;
  /** La TV n’arrive pas à lire les films. */
  panne: boolean;
  debutAt: number;
  endsAt: number;
  dureeMs: number;
  filmsJob: string | null;
  iaJob: string | null;
  banque: { questions: string[]; repliques: string[] };
}

const ids = (s: DoublageState) => Object.keys(s.players);
const nom = (s: DoublageState, id: string) => s.players[id] ?? '?';
const courante = (s: DoublageState): Scene => s.scene ?? COURTES[0]!;
const rolesJoues = (s: DoublageState): Role[] => rolesDe(courante(s));
const acteur = (s: DoublageState, r: Role): string => s.roles[r] ?? '';
/** Personnage tenu en ce moment : en solo, celui de la prise en cours. */
function roleDe(s: DoublageState, id: string): Role | null {
  const miens = rolesJoues(s).filter((r) => s.roles[r] === id);
  return (s.solo && s.phase === 'doublage' ? miens[s.prise] : miens[0]) ?? null;
}
const acteurs = (s: DoublageState): string[] => [...new Set(rolesJoues(s).map((r) => acteur(s, r)))];

function points(s: DoublageState): Record<string, number> {
  return Object.fromEntries(
    ids(s).map((id) => [
      id,
      [...(s.gains[id] ?? [])]
        .sort((a, b) => b - a)
        .slice(0, s.settings.passages)
        .reduce((a, b) => a + b, 0),
    ]),
  );
}

/** Ceux qui notent : le public. Quand tout le monde joue, chacun note les autres. */
function jury(s: DoublageState): string[] {
  const public_ = ids(s).filter((id) => roleDe(s, id) === null);
  return public_.length > 0 ? public_ : ids(s);
}

function go(s: DoublageState, phase: DoublagePhase, ms: number, ctx: GameContext): DoublageState {
  ctx.cancel(SUITE);
  if (ms > 0) ctx.schedule(SUITE, ms);
  return { ...s, phase, debutAt: ctx.now(), endsAt: ms > 0 ? ctx.now() + ms : 0, dureeMs: ms };
}

function moinsServi(pool: string[], joues: Record<string, number>, ctx: GameContext): string {
  const min = Math.min(...pool.map((id) => joues[id] ?? 0));
  const choix = pool.filter((id) => (joues[id] ?? 0) === min);
  return choix[Math.floor(ctx.random() * choix.length)]!;
}

const enSolo = (s: DoublageState, joueurs: number) => joueurs < 2 || s.settings.voix === 1;

/** Filtres d’une scène, du plus exigeant au plus souple : le type voulu, puis le nombre de voix, puis ce qui reste. */
function filtres(s: DoublageState, joueurs: number): Array<(x: Scene) => boolean> {
  const { voix } = s.settings;
  const { genre } = s;
  const adultes = s.theme !== null && theme(s.theme).adultes === true;
  const lisible = (x: Scene) =>
    !s.horsService.includes(x.film) && (!adultes || (FILMS[x.film].genre === 'film' && entreAdultes(x)));
  const max = enSolo(s, joueurs) ? 3 : joueurs;
  const tient = (x: Scene) => lisible(x) && rolesDe(x).length <= max;
  const duGenre = (x: Scene) => genre === 'tout' || FILMS[x.film].genre === genre;
  const compte = (x: Scene) =>
    voix === 'auto' || enSolo(s, joueurs) || rolesDe(x).length === Math.min(voix, VOIX_MAX, joueurs);
  return [(x) => tient(x) && duGenre(x) && compte(x), (x) => tient(x) && duGenre(x), tient];
}

/** Scène suivante, dans un film que la TV sait lire, avec assez de joueurs pour tous les personnages. */
function piocher(s: DoublageState, joueurs: number, ctx: GameContext): { choisie: Scene; state: DoublageState } {
  const tous = filtres(s, joueurs);
  const convient = tous.find((f) => COURTES.filter(f).length >= CHOIX_MIN) ?? tous[tous.length - 1]!;
  const autos = s.autos.filter(convient);
  if (autos.length > 0 && s.cle % 2 === 1) {
    const auto = autos[0]!;
    markDrawn('doublage:auto', auto.id);
    return { choisie: auto, state: { ...s, autos: s.autos.filter((x) => x !== auto) } };
  }
  const nouvelle = () =>
    freshDeck(
      'doublage:scenes',
      COURTES.map((x) => x.id),
      ctx.random,
    );
  const pile = s.scenes.length > 0 ? s.scenes : nouvelle();
  const libres = pile.map(parId).filter(convient);
  // Une fois sur deux au moins, on remplit l’écran : trois ou quatre voix dès qu’il y a assez de monde.
  const groupe =
    s.cle % 2 === 0 && s.settings.voix === 'auto' && !enSolo(s, joueurs)
      ? libres.find((x) => rolesDe(x).length > 2)
      : undefined;
  const choisie = groupe ?? libres[0] ?? nouvelle().map(parId).find(convient) ?? COURTES[0]!;
  markDrawn('doublage:scenes', choisie.id);
  return { choisie, state: { ...s, scenes: pile.filter((id) => id !== choisie.id) } };
}

const parId = (id: string): Scene => COURTES.find((x) => x.id === id) ?? COURTES[0]!;

/** Voix pour lesquelles ce joueur peut voter : toutes, sauf la sienne. En solo, il n’y en a qu’une. */
const candidats = (s: DoublageState, id: string): Role[] =>
  s.solo ? rolesJoues(s).slice(0, 1) : rolesJoues(s).filter((r) => s.roles[r] !== id);

const duo = (a: string, b: string) => [a, b].sort().join('+');

/** Distribue les rôles : d’abord ceux qui ont le moins joué, puis ceux qui ont le moins joué ensemble. */
function distribuer(s: DoublageState, roles: readonly Role[], pool: string[], ctx: GameContext) {
  const choisis: string[] = [];
  for (let i = 0; i < roles.length; i++) {
    const libres = pool.filter((id) => !choisis.includes(id));
    const min = Math.min(...libres.map((id) => s.joues[id] ?? 0));
    const candidats_ = libres.filter((id) => (s.joues[id] ?? 0) === min);
    const ensemble = (id: string) => choisis.reduce((n, x) => n + (s.duos[duo(id, x)] ?? 0), 0);
    choisis.push(moinsServi(candidats_, Object.fromEntries(candidats_.map((id) => [id, ensemble(id)])), ctx));
  }
  // Le hasard choisit aussi qui prend quel personnage.
  const melange = shuffle(choisis, ctx.random);
  return Object.fromEntries(roles.map((r, i) => [r, melange[i]!])) as Partial<Record<Role, string>>;
}

/** Joueurs disponibles pour jouer : ceux qui sont là, à défaut tout le monde. */
function troupe(s: DoublageState, ctx: GameContext): string[] {
  const here = ctx.connectedPlayerIds().filter((id) => id in s.players);
  return here.length >= Math.min(2, ids(s).length) ? here : ids(s);
}

/** Prend une nouvelle scène et distribue ses rôles. */
function tirerScene(prev: DoublageState, ctx: GameContext): DoublageState {
  const presents = troupe(prev, ctx);
  // Le réalisateur reste dans la salle dès qu’il y a assez de monde pour jouer sans lui.
  const pool = presents.length > 2 ? presents.filter((id) => id !== prev.realisateur) : presents;
  const { choisie, state: s } = piocher(prev, pool.length, ctx);
  const ecrite = !choisie.muette;
  const solo = enSolo(s, pool.length);
  const roles = rolesDe(choisie);
  const seul = solo ? moinsServi(pool, s.joues, ctx) : '';
  const textes = !s.settings.textes
    ? choisie.repliques.map(() => '')
    : s.theme
      ? amorcer(choisie, s.theme, ctx.random)
      : ecrite
        ? choisie.repliques.map((r) => r[3])
        : souffler(choisie.repliques, s.banque, new Set(s.dits), ctx.random);
  // Deux comédiens en panne ne reçoivent pas les mêmes idées.
  const banque = shuffle(s.theme ? theme(s.theme).idees : BANQUE.repliques.filter((t) => t.length <= 50), ctx.random);
  const idees = Object.fromEntries(
    pool.map((id, i) => [id, Array.from({ length: IDEES }, (_, k) => banque[(i * IDEES + k) % banque.length]!)]),
  );
  const next = {
    ...s,
    idees,
    scene: choisie,
    roles: solo ? Object.fromEntries(roles.map((r) => [r, seul])) : distribuer(s, roles, pool, ctx),
    solo,
    prise: 0,
    muets: [],
    textes,
    dits: ecrite ? s.dits : [...s.dits, ...textes],
    prets: {},
    voix: {},
    notes: {},
    choix: {},
    bilan: null,
    cle: s.cle + 1,
    charge: false,
  };
  return go(next, 'casting', CHARGE_MS, ctx);
}

/** Tout le monde a eu ses passages : la soirée peut se terminer. */
function complet(s: DoublageState, ctx: GameContext): boolean {
  if (s.index >= ids(s).length * s.settings.passages) return true;
  return s.index > 0 && troupe(s, ctx).every((id) => (s.joues[id] ?? 0) >= s.settings.passages);
}

function ouvrir(prev: DoublageState, ctx: GameContext): DoublageState {
  if (complet(prev, ctx)) return palmares(prev, ctx);
  if (!prev.settings.realisateur) return monter({ ...prev, genre: prev.settings.genre, theme: null }, ctx);
  const pool = troupe(prev, ctx);
  // Dirige celui qui l’a le moins fait et, à égalité, celui qui a déjà le plus joué.
  const max = Math.max(...pool.map((id) => prev.joues[id] ?? 0));
  const attente = (id: string) => (prev.diriges[id] ?? 0) * 100 + max - (prev.joues[id] ?? 0);
  const realisateur = moinsServi(pool, Object.fromEntries(pool.map((id) => [id, attente(id)])), ctx);
  return go(
    {
      ...prev,
      realisateur,
      diriges: { ...prev.diriges, [realisateur]: (prev.diriges[realisateur] ?? 0) + 1 },
    },
    'choix',
    CHOIX_MS,
    ctx,
  );
}

/** Le choix du réalisateur est fait, ou le temps passé : la surprise décide pour lui. */
function choisir(
  s: DoublageState,
  choix: { genre: Genre | 'tout'; scene: (typeof TYPES_DE_SCENE)[number] },
  ctx: GameContext,
): DoublageState {
  const deck = freshDeck('doublage:themes', THEME_IDS, ctx.random);
  const tire = choix.scene === 'surprise' ? deck[0]! : choix.scene === 'ecrit' ? null : choix.scene;
  if (tire) markDrawn('doublage:themes', tire);
  return monter({ ...s, genre: choix.genre, theme: tire }, ctx);
}

function monter(prev: DoublageState, ctx: GameContext): DoublageState {
  let styles = prev.styles;
  if (styles.length === 0) styles = freshDeck('doublage:styles', STYLES, ctx.random);
  // Un type de scène suffit : une façon de jouer en plus briderait l’imagination.
  const impose = prev.settings.styles && !prev.theme;
  if (impose) markDrawn('doublage:styles', styles[0]);
  const style = impose ? styles[0]! : '';
  const fonds = prev.fonds.length > 0 ? prev.fonds : freshDeck('doublage:fonds', FONDS, ctx.random);
  const fond = prev.theme ? theme(prev.theme).fond : (FOND_DU_STYLE[style] ?? fonds[0]!);
  markDrawn('doublage:fonds', fond);
  return tirerScene(
    {
      ...prev,
      index: prev.index + 1,
      echecs: 0,
      style,
      styles: impose ? styles.slice(1) : styles,
      fond: prev.settings.fond ? fond : '',
      fonds: fonds.filter((f) => f !== fond),
    },
    ctx,
  );
}

/** La scène démarre pour de bon : elle compte dans le tour de chacun. */
function engager(s: DoublageState): DoublageState {
  const troupe_ = acteurs(s);
  const joues = { ...s.joues };
  const duos = { ...s.duos };
  troupe_.forEach((a, i) => {
    joues[a] = (joues[a] ?? 0) + 1;
    for (const b of troupe_.slice(i + 1)) duos[duo(a, b)] = (duos[duo(a, b)] ?? 0) + 1;
  });
  return { ...s, joues, duos };
}

/** L’extrait ne se lit pas : une autre scène, puis on renonce. */
function echec(prev: DoublageState, ctx: GameContext, film?: FilmId): DoublageState {
  const s = film && !prev.horsService.includes(film) ? { ...prev, horsService: [...prev.horsService, film] } : prev;
  if (s.echecs + 1 >= ECHECS_MAX) return go({ ...s, panne: true }, 'final', 0, ctx);
  return tirerScene({ ...s, echecs: s.echecs + 1 }, ctx);
}

/** Personnages enregistrés pendant cette prise : tous, ou un seul en solo. */
const enPrise = (s: DoublageState): Role[] => (s.solo ? rolesJoues(s).slice(s.prise, s.prise + 1) : rolesJoues(s));
const attendus = (s: DoublageState): Role[] =>
  enPrise(s).filter((r) => s.prets[acteur(s, r)]?.micro && !s.muets.includes(r));
const voixCompletes = (s: DoublageState) => attendus(s).every((r) => s.voix[r]);

function doubler(s: DoublageState, ctx: GameContext): DoublageState {
  return go(s, 'doublage', ELAN_MS + dureeMs(courante(s)), ctx);
}

function apresDoublage(s: DoublageState, ctx: GameContext): DoublageState {
  if (s.solo && s.prise + 1 < rolesJoues(s).length) return doubler({ ...s, prise: s.prise + 1 }, ctx);
  // Aucune voix enregistrée : tout le monde l’a entendue en direct, on passe aux notes.
  if (Object.keys(s.voix).length === 0) return voter(s, ctx);
  return go(s, 'rediffusion', dureeMs(courante(s)) + REJEU_MARGE_MS, ctx);
}

function voter(s: DoublageState, ctx: GameContext): DoublageState {
  return go(s, 'vote', VOTE_MS, ctx);
}

const titreDe = (s: DoublageState) => courante(s).titre || FILMS[courante(s).film].titre;

/** Meilleure voix de la scène : le vote du public ou, à deux joueurs, la meilleure note. Une égalité ne désigne personne. */
function meilleureVoix(s: DoublageState, bilan: Partial<Record<Role, number>>): Role | null {
  const votes = Object.values(s.choix);
  const roles = rolesJoues(s);
  // Seul en scène : la voix est primée si la scène a plu.
  if (s.solo) return (bilan[roles[0]!] ?? 0) >= 3 ? roles[0]! : null;
  if (votes.length === 0 && jury(s).length !== roles.length) return null;
  const score = (r: Role) => (votes.length > 0 ? votes.filter((x) => x === r).length : (bilan[r] ?? 0));
  const max = Math.max(...roles.map(score));
  const premiers = roles.filter((r) => score(r) === max);
  return max > 0 && premiers.length === 1 ? premiers[0]! : null;
}

function compter(s: DoublageState, ctx: GameContext): DoublageState {
  const bilan: Partial<Record<Role, number>> = {};
  const gains = { ...s.gains };
  // Seul à jouer, on se note soi-même.
  const seul = ids(s).length === 1;
  for (const r of s.solo ? rolesJoues(s).slice(0, 1) : rolesJoues(s)) {
    const id = acteur(s, r);
    const notes = Object.entries(s.notes)
      .filter(([de]) => seul || de !== id)
      .map(([, n]) => n);
    if (notes.length === 0) continue;
    const moyenne = notes.reduce((x, y) => x + y, 0) / notes.length;
    bilan[r] = moyenne;
    const votes = Object.values(s.choix);
    const bonus = votes.length > 0 ? (votes.filter((x) => x === r).length / votes.length) * POINTS_VOIX : 0;
    gains[id] = [...(gains[id] ?? []), Math.round(moyenne * POINTS_ETOILE + bonus)];
  }
  const gagnant = meilleureVoix(s, bilan);
  const voixRecues = { ...s.voixRecues };
  if (Object.keys(s.choix).length === 0 && gagnant) {
    const id = acteur(s, gagnant);
    voixRecues[id] = (voixRecues[id] ?? 0) + 1;
  }
  for (const r of Object.values(s.choix)) voixRecues[acteur(s, r)] = (voixRecues[acteur(s, r)] ?? 0) + 1;
  const laureats: Laureat[] = [
    ...s.laureats,
    {
      titre: titreDe(s),
      gagnant: gagnant ? acteur(s, gagnant) : null,
      autres: acteurs(s).filter((id) => !gagnant || id !== acteur(s, gagnant)),
    },
  ];
  const valeurs = Object.values(bilan);
  const moyenne = valeurs.length > 0 ? valeurs.reduce((x, y) => x + y, 0) / valeurs.length : 0;
  const garder = Object.keys(s.voix).length > 0 && moyenne > (s.meilleure?.moyenne ?? 0);
  const meilleure = garder
    ? { fond: s.fond, scene: courante(s), roles: s.roles, textes: s.textes, style: s.style, voix: s.voix, moyenne }
    : s.meilleure;
  return go({ ...s, bilan, gains, meilleure, laureats, voixRecues }, 'bilan', BILAN_MS, ctx);
}

/** Avant le classement, la meilleure scène de la soirée repasse une fois. */
function palmares(s: DoublageState, ctx: GameContext): DoublageState {
  const m = s.meilleure;
  if (!m || s.laureats.length < 2) return prix(s, ctx);
  const next = { ...s, fond: m.fond, scene: m.scene, roles: m.roles, textes: m.textes, style: m.style, voix: m.voix };
  return go({ ...next, cle: s.cle + 1, charge: false }, 'palme', CHARGE_MS, ctx);
}

/** Remise des prix : la meilleure voix de chaque scène, puis celle de la soirée. */
function prix(s: DoublageState, ctx: GameContext): DoublageState {
  return vedettes(s).length > 0 ? go(s, 'prix', PRIX_MS, ctx) : go(s, 'final', 0, ctx);
}

function avance(s: DoublageState, ctx: GameContext): DoublageState {
  switch (s.phase) {
    case 'choix':
      return choisir(s, { genre: s.settings.genre, scene: 'surprise' }, ctx);
    case 'casting':
      return s.charge ? go(engager(s), 'projection', dureeMs(courante(s)) + 1500, ctx) : echec(s, ctx);
    case 'projection':
      return go(s, 'preparation', PREPA_MS, ctx);
    case 'preparation':
      return doubler(s, ctx);
    case 'doublage': {
      if (voixCompletes(s) || ctx.now() > s.endsAt + ENVOI_MS / 2) return apresDoublage(s, ctx);
      ctx.schedule(SUITE, ENVOI_MS);
      return s;
    }
    case 'rediffusion':
      return voter(s, ctx);
    case 'vote':
      return compter(s, ctx);
    case 'bilan':
      return ouvrir(s, ctx);
    case 'palme':
      return prix(s, ctx);
    case 'prix':
      return go(s, 'final', 0, ctx);
    default:
      return s;
  }
}

/** Meilleure voix de la soirée : le plus de votes, puis le plus de points. */
function vedettes(s: DoublageState): string[] {
  const max = Math.max(0, ...Object.values(s.voixRecues));
  if (max === 0) return [];
  const egaux = ids(s).filter((id) => s.voixRecues[id] === max);
  const p = points(s);
  const haut = Math.max(...egaux.map((id) => p[id] ?? 0));
  return egaux.filter((id) => p[id] === haut);
}

const RECETTES: RecettesIa = {
  questions: {
    quoi: 'Question absurde lancée par un personnage de vieux film en noir et blanc, à doubler. Longueurs très variées, de 6 à 100 caractères.',
    exemples: BANQUE.questions,
    combien: 20,
    max: 105,
    valide: (c) => c.endsWith('?'),
  },
  repliques: {
    quoi: 'Réplique absurde ou de mauvaise foi, dite par un personnage de vieux film, qui marche après n’importe quelle phrase. Longueurs très variées, de 6 à 120 caractères.',
    exemples: BANQUE.repliques,
    combien: 30,
    max: 125,
  },
};

const SOUS_TITRES_MAX = 600_000;
const decoupes = new Map<FilmId, SceneBrute[]>();

/** Lit une fois les sous-titres de chaque film et les découpe. Un film injoignable est simplement laissé de côté. */
export async function chargerFilms(signal: AbortSignal, genre: Genre | 'tout' = 'tout'): Promise<SceneBrute[]> {
  const voulus = FILM_IDS.filter((id) => FILMS[id].decoupe && (genre === 'tout' || FILMS[id].genre === genre));
  await Promise.all(
    voulus
      .filter((id) => !decoupes.has(id))
      .map(async (id) => {
        try {
          const res = await fetch(FILMS[id].sousTitres, {
            headers: { 'User-Agent': 'PartyHub/1.0 (https://github.com/matosman40/Partyhub)' },
            signal: AbortSignal.any([signal, AbortSignal.timeout(12_000)]),
          });
          if (!res.ok) return;
          const srt = await res.text();
          if (srt.length > SOUS_TITRES_MAX) return;
          const scenes = decouper(id, lireSrt(srt));
          if (scenes.length > 0) decoupes.set(id, scenes);
        } catch {
          // Pas d’internet, ou page déplacée : les scènes écrites suffisent.
        }
      }),
  );
  return voulus.flatMap((id) => decoupes.get(id) ?? []);
}

/** Tirage pour une partie : d’abord ce qui n’est jamais sorti, sur tous les films. */
async function tirage(
  ctx: GameContext,
  signal: AbortSignal,
  combien: number,
  genre: Genre | 'tout',
): Promise<SceneBrute[]> {
  const toutes = new Map((await chargerFilms(signal, genre)).map((x) => [x.id, x]));
  return freshDeck('doublage:auto', [...toutes.keys()], ctx.random)
    .slice(0, combien)
    .map((id) => toutes.get(id)!);
}

/** Scènes découpées, sans savoir qui parle : suffisant quand il n’y a que des textes à écrire. */
export async function scenesDesFilms(
  ctx: GameContext,
  signal: AbortSignal,
  genre: Genre | 'tout' = 'tout',
): Promise<Scene[]> {
  return (await tirage(ctx, signal, AUTOS, genre)).map(({ titres: _titres, ...scene }) => scene);
}

const SYSTEME_VOIX = [
  'Tu connais les vieux films. On te donne des dialogues sous-titrés, ligne par ligne.',
  'Pour chaque scène, dis quel personnage prononce chaque ligne, d’après le film et le sens du dialogue.',
  'Réponds uniquement en JSON : {"scenes":[{"n":0,"personnages":["Le fleuriste","La cliente"],"qui":[0,1,0]}]}.',
  '« qui » contient un numéro de personnage par ligne, dans l’ordre, sans en oublier. Noms de personnages courts, en français.',
  'Omets une scène si tu n’es pas sûr de toi.',
].join('\n');

/**
 * Passages en plus, où l’IA de la salle a retrouvé qui parle. Sans IA, aucun : mieux vaut les scènes fournies qu’un
 * joueur qui parle à la place d’un autre personnage.
 */
export async function scenesParlees(
  ctx: GameContext,
  signal: AbortSignal,
  genre: Genre | 'tout' = 'tout',
): Promise<Scene[]> {
  if (!ctx.ai || (ctx.ai.available && !ctx.ai.available())) return [];
  const passages = await tirage(ctx, signal, PASSAGES_IA, genre);
  if (passages.length === 0) return [];
  const user = demandeVoix(passages, (f) => `${FILMS[f].titre}, ${FILMS[f].annee}`);
  return attribuer(passages, await askAiJson(ctx, { system: SYSTEME_VOIX, user, maxTokens: 2500 }, signal));
}

/** Oublie les films lus (tests). */
export function oublierFilms(): void {
  decoupes.clear();
}

function publicView(s: DoublageState) {
  const joue = s.phase !== 'ready' && s.phase !== 'choix' && s.phase !== 'final' && s.phase !== 'prix';
  const genreDeScene = s.theme && s.phase !== 'palme' ? theme(s.theme) : null;
  const c = courante(s);
  const film = FILMS[c.film];
  return {
    mode: 'doublage' as const,
    phase: s.phase,
    index: s.index,
    scene: joue
      ? {
          titre: titreDe(s),
          film: film.titre,
          annee: film.annee,
          dureeMs: dureeMs(c),
          roles: rolesDe(c).map((r) => ({
            role: r,
            personnage: c.roles[r] ?? '',
            id: acteur(s, r),
            name: nom(s, acteur(s, r)),
          })),
          repliques: c.repliques.map((r, i) => ({
            role: r[0],
            debut: Math.round((r[1] - c.debut) * 1000),
            fin: Math.round((r[2] - c.debut) * 1000),
            texte: s.textes[i] ?? '',
          })),
        }
      : null,
    video: joue ? { cle: s.cle, url: film.url, debut: c.debut, fin: c.fin } : null,
    realisateur: s.realisateur && s.phase === 'choix' ? nom(s, s.realisateur) : null,
    /** Façon de jouer, ou type de scène choisi. */
    style: joue ? (genreDeScene?.label ?? s.style) : '',
    contexte: joue ? (genreDeScene?.contexte ?? '') : '',
    fond: s.phase === 'rediffusion' || s.phase === 'palme' ? s.fond : '',
    /** Prise en cours d’un comédien seul, ou null. */
    prise:
      s.phase === 'doublage' && s.solo
        ? { role: rolesJoues(s)[s.prise]!, numero: s.prise + 1, total: rolesJoues(s).length }
        : null,
    solo: joue && s.solo,
    meilleureVoix: s.phase === 'bilan' ? (s.laureats[s.laureats.length - 1]?.gagnant ?? null) : null,
    palmares:
      s.phase === 'prix' || s.phase === 'final'
        ? {
            scenes: s.laureats.map((l) => ({
              titre: l.titre,
              gagnant: l.gagnant ? nom(s, l.gagnant) : null,
              autres: l.autres.map((id) => nom(s, id)),
            })),
            vedettes: vedettes(s).map((id) => ({ name: nom(s, id), voix: s.voixRecues[id] ?? 0 })),
          }
        : null,
    charge: s.charge,
    prets: acteurs(s).filter((id) => id in s.prets),
    /** Pendant la prise : chaque voix attendue, et si elle est bien arrivée. */
    voix:
      s.phase === 'doublage' ? attendus(s).map((r) => ({ name: nom(s, acteur(s, r)), recue: Boolean(s.voix[r]) })) : [],
    notes: Object.keys(s.notes).length,
    jury: joue ? jury(s).length : 0,
    bilan: s.phase === 'bilan' ? s.bilan : null,
    panne: s.panne,
    endsAt: s.endsAt,
    durationMs: s.dureeMs,
    ranking: rankEntries(s.players, points(s)),
  };
}
export type DoublagePublic = ReturnType<typeof publicView>;

export const doublage: GameModule<DoublageState, DoublageSettings> = {
  manifest: {
    id: 'doublage',
    name: 'Doublage sauvage',
    description:
      'Un joueur choisit l’extrait et le type de scène, les autres inventent les voix, téléphone pour micro. L’extrait repasse doublé. Humour noir, réservé aux adultes.',
    icon: '🎬',
    category: 'quiz',
    version: '2.0.0',
    apiVersion: 1,
    minPlayers: 1,
    maxPlayers: 12,
    durationMin: 15,
    notice: {
      goal: 'Doubler une scène de film et faire rire le jury.',
      steps: [
        'À chaque scène, un réalisateur choisit l’extrait (vieux film, dessin animé, télé) et le type de scène : journal télévisé, publicité, interview, film porno…',
        'La TV distribue les personnages et passe l’extrait, douze secondes au plus, avec son vrai son.',
        'La première réplique est écrite. Le reste, une ou deux répliques chacun, c’est vous qui l’inventez.',
        'L’extrait repart en silence : la ligne de couleur qui défile dit qui parle, et quand.',
        'Le film est rejoué avec vos voix et une musique. Le public donne de 1 à 5 étoiles, et désigne la meilleure voix.',
        'Seul en scène, on joue tous les personnages, l’un après l’autre : la TV mélange ensuite les voix.',
        'La troupe change à chaque scène. À la fin, la meilleure repasse, et le prix du meilleur doublage est remis.',
      ],
      tips: [
        'Tenez le téléphone près de la bouche, et suivez votre couleur.',
        'En panne ? « Souffler » propose une réplique. Une case vide se joue en improvisant.',
        'Les films sont lus sur internet, et les voix disparaissent à la fin de la partie.',
      ],
    },
  },

  settingsSchema: doublageSettingsSchema,
  defaultSettings: doublageSettingsSchema.parse({}),
  actions: {
    choisir: choisirSchema,
    pret: pretSchema,
    voix: voixSchema,
    /** Le micro n’a rien donné : inutile de l’attendre. */
    muet: z.object({}),
    note: noteSchema,
  },
  hostActions: { charge: cleSchema, refus: cleSchema, fini: cleSchema },

  handleHostAction(s, type, payload, ctx) {
    const parsed = cleSchema.safeParse(payload);
    if (!parsed.success) return fail('Données invalides');
    if (parsed.data.cle !== s.cle) return ok(s);
    if (type === 'charge') {
      if (s.charge) return ok(s);
      if (s.phase === 'palme') {
        return ok({ ...go(s, 'palme', dureeMs(courante(s)) + REJEU_MARGE_MS, ctx), charge: true });
      }
      if (s.phase !== 'casting') return ok(s);
      const reste = Math.max(1500, CASTING_MS - (ctx.now() - s.debutAt));
      return ok({ ...go(s, 'casting', reste, ctx), charge: true });
    }
    if (type === 'refus') {
      if (s.phase === 'casting' && !s.charge) return ok(echec(s, ctx, courante(s).film));
      return ok(s.phase === 'palme' ? prix(s, ctx) : s);
    }
    if (type === 'fini') return ok(s.phase === 'rediffusion' || s.phase === 'palme' ? avance(s, ctx) : s);
    return fail('Action inconnue');
  },

  initialize(settings, players) {
    return {
      phase: 'ready',
      settings: doublageSettingsSchema.parse(settings),
      players: directory(players),
      gains: {},
      scenes: [],
      autos: [],
      horsService: [],
      styles: [],
      fonds: [],
      fond: '',
      dits: [],
      duos: {},
      index: 0,
      realisateur: null,
      diriges: {},
      genre: 'tout',
      theme: null,
      idees: {},
      scene: null,
      style: '',
      roles: {},
      joues: {},
      textes: [],
      prets: {},
      solo: false,
      prise: 0,
      muets: [],
      voix: {},
      notes: {},
      choix: {},
      laureats: [],
      voixRecues: {},
      bilan: null,
      cle: 0,
      charge: false,
      echecs: 0,
      meilleure: null,
      panne: false,
      debutAt: 0,
      endsAt: 0,
      dureeMs: 0,
      filmsJob: null,
      iaJob: null,
      banque: { questions: [...BANQUE.questions], repliques: [...BANQUE.repliques] },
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
    const n = ids(s).length;
    if (n < 1) return fail('Il faut au moins un joueur');
    const depart = {
      ...s,
      filmsJob: `films-${ctx.now()}`,
      iaJob: nouveauTravailIa(ctx),
    };
    return ok(ouvrir(depart, ctx));
  },

  handleAction(s, p, type, payload, ctx) {
    if (!(p.id in s.players)) return fail('Joueur inconnu dans cette partie');
    const role = roleDe(s, p.id);

    if (type === 'choisir') {
      if (s.phase !== 'choix') return fail('Le choix est déjà fait');
      if (p.id !== s.realisateur) return fail('Ce n’est pas vous qui choisissez');
      const parsed = choisirSchema.safeParse(payload);
      return parsed.success ? ok(choisir(s, parsed.data, ctx)) : fail('Choix inconnu');
    }

    if (type === 'pret') {
      if (s.phase !== 'projection' && s.phase !== 'preparation') return fail('Trop tard pour se préparer');
      if (!role) return fail('Vous êtes dans le public');
      const parsed = pretSchema.safeParse(payload);
      if (!parsed.success) return fail('Texte trop long');
      let k = 0;
      const textes = courante(s).repliques.map((r, i) =>
        s.roles[r[0]] === p.id ? (parsed.data.textes[k++] ?? s.textes[i] ?? '') : (s.textes[i] ?? ''),
      );
      const next = { ...s, textes, prets: { ...s.prets, [p.id]: { micro: parsed.data.micro } } };
      const tous = everyConnectedDone(ctx, acteurs(s), (id) => id in next.prets);
      return ok(s.phase === 'preparation' && tous ? doubler(next, ctx) : next);
    }

    if (type === 'voix' || type === 'muet') {
      if (s.phase !== 'doublage' || !role) return fail('Aucune voix attendue maintenant');
      let next: DoublageState;
      if (type === 'voix') {
        const parsed = voixSchema.safeParse(payload);
        if (!parsed.success) return fail('Enregistrement invalide');
        const { role: joue = role, dataUrl, debut } = parsed.data;
        if (s.roles[joue] !== p.id) return fail('Ce n’est pas votre personnage');
        next = { ...s, voix: { ...s.voix, [joue]: { dataUrl, debut } } };
      } else next = { ...s, muets: [...s.muets, role] };
      return ok(ctx.now() >= s.endsAt - 400 && voixCompletes(next) ? apresDoublage(next, ctx) : next);
    }

    if (type === 'note') {
      if (s.phase !== 'vote') return fail('Pas de note attendue maintenant');
      if (!jury(s).includes(p.id)) return fail('Les comédiens ne notent pas');
      if (p.id in s.notes) return fail('Note déjà enregistrée');
      const parsed = noteSchema.safeParse(payload);
      if (!parsed.success) return fail('Note invalide');
      const { etoiles, voix } = parsed.data;
      // Une seule voix possible (à deux) : la note suffit.
      const possibles = candidats(s, p.id);
      const choisir = possibles.length > 1;
      if (choisir && (!voix || !possibles.includes(voix))) return fail('Désignez la meilleure voix');
      const choix = choisir && voix ? { ...s.choix, [p.id]: voix } : s.choix;
      const next = { ...s, choix, notes: { ...s.notes, [p.id]: etoiles } };
      return ok(everyConnectedDone(ctx, jury(s), (id) => id in next.notes) ? compter(next, ctx) : next);
    }
    return fail('Action inconnue');
  },

  pendingJob: (s) =>
    s.filmsJob && s.phase !== 'final'
      ? { id: s.filmsJob, kind: 'doublage-films', input: s.settings.genre }
      : travailIa(s.iaJob, s.phase),
  runJob: (job, ctx, signal) =>
    job.kind === 'doublage-films'
      ? scenesParlees(ctx, signal, (job.input ?? 'tout') as Genre | 'tout')
      : ecrireCartes(RECETTES, ctx, signal),
  completeJob(s, jobId, outcome) {
    if (jobId === s.filmsJob) {
      const autos = outcome.ok && Array.isArray(outcome.value) ? (outcome.value as Scene[]) : [];
      return { ...s, filmsJob: null, autos: autos.flatMap(extraits) };
    }
    if (jobId !== s.iaJob) return s;
    const cartes = cartesRecues(outcome);
    return {
      ...s,
      iaJob: null,
      banque: {
        questions: meler(cartes.questions, s.banque.questions),
        repliques: meler(cartes.repliques, s.banque.repliques),
      },
    };
  },

  onTimer(s, key, ctx) {
    if (key !== SUITE) return s;
    // Les deux comédiens étaient prêts avant la fin de la projection : inutile d’attendre.
    if (s.phase === 'projection' && rolesJoues(s).every((r) => acteur(s, r) in s.prets)) return doubler(s, ctx);
    return avance(s, ctx);
  },

  nextRound: (s, ctx) => (s.phase === 'doublage' ? apresDoublage(s, ctx) : avance(s, ctx)),
  calculateScores: (s) => rankEntries(s.players, points(s)),
  end: (s, ctx) => go(s, 'final', 0, ctx),

  sonsPourTous: true,
  getPublicState: publicView,

  getPlayerState(s, playerId) {
    return {
      points: points(s)[playerId] ?? 0,
      rank: rankEntries(s.players, points(s)).find((e) => e.playerId === playerId)?.rank ?? null,
      realisateur: s.phase === 'choix' && s.realisateur === playerId,
      genre: s.settings.genre,
      idees: s.phase === 'projection' || s.phase === 'preparation' ? (s.idees[playerId] ?? []) : [],
      role: s.phase === 'ready' || s.phase === 'choix' || s.phase === 'final' ? null : roleDe(s, playerId),
      /** Tous ses personnages : plusieurs en solo. */
      roles:
        s.phase === 'ready' || s.phase === 'choix' || s.phase === 'final'
          ? []
          : rolesJoues(s).filter((r) => s.roles[r] === playerId),
      pret: playerId in s.prets,
      note: s.notes[playerId] ?? null,
      jury: s.phase === 'vote' && jury(s).includes(playerId),
    };
  },

  /** Les voix ne vont qu’à l’écran principal, pendant le rejeu. */
  getHostState: (s) => ({ voix: s.phase === 'rediffusion' || s.phase === 'palme' ? s.voix : null }),
  isFinished: (s) => s.phase === 'final',

  /** Un robot n’a pas de voix : il se dit prêt sans micro, et note au hasard. */
  suggest(s, playerId, random) {
    if (s.phase === 'choix' && playerId === s.realisateur)
      return { type: 'choisir', payload: { genre: 'tout', scene: 'surprise' }, key: `choix-${s.cle}-${s.index}` };
    if (s.phase === 'preparation' && roleDe(s, playerId) && !(playerId in s.prets))
      return { type: 'pret', payload: { textes: [], micro: false }, key: `pret-${s.cle}` };
    if (s.phase === 'vote' && jury(s).includes(playerId) && !(playerId in s.notes))
      return {
        type: 'note',
        payload: {
          etoiles: 1 + Math.floor(random() * 5),
          voix: candidats(s, playerId)[Math.floor(random() * candidats(s, playerId).length)],
        },
        key: `note-${s.cle}`,
      };
    return null;
  },
};
