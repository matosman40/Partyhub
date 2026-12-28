import { z } from 'zod';
import type { GameContext, GameModule, PlayerRef } from '@partyhub/shared';
import { freshDeck, markDrawn } from '../common/deck.js';
import { directory, everyConnectedDone, fail, ok, rankEntries } from '../common/engine.js';
import {
  cartesRecues,
  ecrireCartes,
  meler,
  nouveauTravailIa,
  travailIa,
  type RecettesIa,
} from '../common/ia-cartes.js';
import { BANQUE, decouper, lireSrt, souffler } from './decoupe.js';
import { FILM_IDS, FILMS, FONDS, type FilmId } from './films.js';
import { dureeMs, FOND_DU_STYLE, SCENES, STYLES, type Role, type Scene } from './scenes.js';

/**
 * Doublage sauvage : deux joueurs doublent un extrait de film, avec leur téléphone pour micro. L’extrait passe d’abord
 * avec son vrai son, puis une seconde fois en silence, sous une bande rythmo qui dit qui parle et quand. Il est enfin
 * rejoué avec les nouvelles voix et une musique d’ambiance, et le public note, puis désigne la meilleure voix.
 *
 * Une scène sur deux est écrite à la main ; les autres sont découpées automatiquement dans les films, d’après leurs
 * sous-titres : on ne retombe presque jamais sur la même.
 *
 * L’écran principal lit la vidéo : le jeu n’avance qu’une fois l’extrait chargé. L’heure de fin (`endsAt`) sert
 * d’horloge commune à la TV et aux téléphones.
 */

export const doublageSettingsSchema = z.object({
  /** Passages par joueur. */
  passages: z.number().int().min(1).max(4).default(2),
  /** Répliques écrites d’avance, que chacun peut changer. */
  textes: z.boolean().default(true),
  /** Façon de jouer imposée. */
  styles: z.boolean().default(true),
  /** Musique d’ambiance sous les voix, au rejeu. */
  fond: z.boolean().default(true),
});
export type DoublageSettings = z.infer<typeof doublageSettingsSchema>;

export type DoublagePhase =
  | 'ready'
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
const CASTING_MS = 8000;
const CHARGE_MS = 25_000;
const PREPA_MS = 75_000;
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

const pretSchema = z.object({
  textes: z.array(z.string().trim().max(TEXTE_MAX)).max(12),
  micro: z.boolean(),
});
const voixSchema = z.object({
  dataUrl: z.string().max(VOIX_MAX_CHARS).regex(SON, 'Son invalide'),
  /** Début de l’enregistrement, en millisecondes depuis la première image (négatif s’il commence avant). */
  debut: z.number().min(-20_000).max(60_000),
});
const noteSchema = z.object({ etoiles: z.number().int().min(1).max(5), voix: z.enum(['A', 'B']).optional() });
const cleSchema = z.object({ cle: z.number().int().min(0) });

interface Voix {
  dataUrl: string;
  debut: number;
}

/** Une ligne du palmarès : qui a eu la meilleure voix sur cette scène. */
interface Laureat {
  titre: string;
  gagnant: string | null;
  autre: string;
}

interface Meilleure {
  fond: string;
  scene: Scene;
  roles: Record<Role, string>;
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
  total: number;
  scene: Scene | null;
  style: string;
  roles: Record<Role, string>;
  joues: Record<string, number>;
  /** Textes de la bande rythmo, dans l’ordre des répliques. */
  textes: string[];
  prets: Record<string, { micro: boolean }>;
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

const ROLES: readonly Role[] = ['A', 'B'];
const ids = (s: DoublageState) => Object.keys(s.players);
const nom = (s: DoublageState, id: string) => s.players[id] ?? '?';
const roleDe = (s: DoublageState, id: string): Role | null => ROLES.find((r) => s.roles[r] === id) ?? null;
const courante = (s: DoublageState): Scene => s.scene ?? SCENES[0]!;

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

/** Ceux qui notent : le public. À deux joueurs, chacun note l’autre. */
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

/** Scène suivante : une écrite, une découpée, et ainsi de suite, dans un film que la TV sait lire. */
function piocher(s: DoublageState, ctx: GameContext): { choisie: Scene; state: DoublageState } {
  const lisible = (x: Scene) => !s.horsService.includes(x.film);
  const autos = s.autos.filter(lisible);
  if (autos.length > 0 && s.cle % 2 === 1) {
    markDrawn('doublage:auto', autos[0]!.id);
    return { choisie: autos[0]!, state: { ...s, autos: autos.slice(1) } };
  }
  const nouvelle = () =>
    freshDeck(
      'doublage:scenes',
      SCENES.map((x) => x.id),
      ctx.random,
    );
  const pile = s.scenes.length > 0 ? s.scenes : nouvelle();
  const trouve = (ids_: string[]) => SCENES.find((x) => x.id === ids_.find((id) => lisible(parId(id))));
  const choisie = trouve(pile) ?? trouve(nouvelle()) ?? parId(pile[0]!);
  markDrawn('doublage:scenes', choisie.id);
  return { choisie, state: { ...s, scenes: pile.filter((id) => id !== choisie.id) } };
}

const parId = (id: string): Scene => SCENES.find((x) => x.id === id) ?? SCENES[0]!;

/** Prend une nouvelle scène, sans toucher aux comédiens. */
function tirerScene(prev: DoublageState, ctx: GameContext): DoublageState {
  const { choisie, state: s } = piocher(prev, ctx);
  const ecrite = choisie.titre !== '';
  const textes = !s.settings.textes
    ? choisie.repliques.map(() => '')
    : ecrite
      ? choisie.repliques.map((r) => r[3])
      : souffler(choisie.repliques, s.banque, new Set(s.dits), ctx.random);
  const next = {
    ...s,
    scene: choisie,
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

const duo = (a: string, b: string) => [a, b].sort().join('+');

function ouvrir(prev: DoublageState, ctx: GameContext): DoublageState {
  if (prev.index >= prev.total) return palmares(prev, ctx);
  const here = ctx.connectedPlayerIds().filter((id) => id in prev.players);
  const pool = here.length >= 2 ? here : ids(prev);
  const a = moinsServi(pool, prev.joues, ctx);
  // Le partenaire le moins servi, et parmi eux celui avec qui on a le moins joué : les duos changent.
  const autres = pool.filter((id) => id !== a);
  const min = Math.min(...autres.map((id) => prev.joues[id] ?? 0));
  const b = moinsServi(
    autres.filter((id) => (prev.joues[id] ?? 0) === min),
    Object.fromEntries(autres.map((id) => [id, prev.duos[duo(a, id)] ?? 0])),
    ctx,
  );
  let styles = prev.styles;
  if (styles.length === 0) styles = freshDeck('doublage:styles', STYLES, ctx.random);
  if (prev.settings.styles) markDrawn('doublage:styles', styles[0]);
  const style = prev.settings.styles ? styles[0]! : '';
  const fonds = prev.fonds.length > 0 ? prev.fonds : freshDeck('doublage:fonds', FONDS, ctx.random);
  const fond = FOND_DU_STYLE[style] ?? fonds[0]!;
  markDrawn('doublage:fonds', fond);
  return tirerScene(
    {
      ...prev,
      index: prev.index + 1,
      echecs: 0,
      roles: { A: a, B: b },
      joues: { ...prev.joues, [a]: (prev.joues[a] ?? 0) + 1, [b]: (prev.joues[b] ?? 0) + 1 },
      duos: { ...prev.duos, [duo(a, b)]: (prev.duos[duo(a, b)] ?? 0) + 1 },
      style,
      styles: styles.slice(1),
      fond: prev.settings.fond ? fond : '',
      fonds: fonds.filter((f) => f !== fond),
    },
    ctx,
  );
}

/** L’extrait ne se lit pas : une autre scène, puis on renonce. */
function echec(prev: DoublageState, ctx: GameContext, film?: FilmId): DoublageState {
  const s = film && !prev.horsService.includes(film) ? { ...prev, horsService: [...prev.horsService, film] } : prev;
  if (s.echecs + 1 >= ECHECS_MAX) return go({ ...s, panne: true }, 'final', 0, ctx);
  return tirerScene({ ...s, echecs: s.echecs + 1 }, ctx);
}

const attendus = (s: DoublageState): Role[] => ROLES.filter((r) => s.prets[s.roles[r]]?.micro);
const voixCompletes = (s: DoublageState) => attendus(s).every((r) => s.voix[r]);

function doubler(s: DoublageState, ctx: GameContext): DoublageState {
  return go(s, 'doublage', ELAN_MS + dureeMs(courante(s)), ctx);
}

function apresDoublage(s: DoublageState, ctx: GameContext): DoublageState {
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
  const a = votes.length > 0 ? votes.filter((r) => r === 'A').length : (bilan.A ?? 0);
  const b = votes.length > 0 ? votes.length - a : (bilan.B ?? 0);
  if (a === b || (votes.length === 0 && jury(s).length !== ROLES.length)) return null;
  return a > b ? 'A' : 'B';
}

function compter(s: DoublageState, ctx: GameContext): DoublageState {
  const bilan: Partial<Record<Role, number>> = {};
  const gains = { ...s.gains };
  for (const r of ROLES) {
    const id = s.roles[r];
    const notes = Object.entries(s.notes)
      .filter(([de]) => de !== id)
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
    const id = s.roles[gagnant];
    voixRecues[id] = (voixRecues[id] ?? 0) + 1;
  }
  for (const r of Object.values(s.choix)) voixRecues[s.roles[r]] = (voixRecues[s.roles[r]] ?? 0) + 1;
  const laureats: Laureat[] = [
    ...s.laureats,
    {
      titre: titreDe(s),
      gagnant: gagnant ? s.roles[gagnant] : null,
      autre: gagnant ? s.roles[gagnant === 'A' ? 'B' : 'A'] : `${nom(s, s.roles.A)} et ${nom(s, s.roles.B)}`,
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
  if (!m || s.total < 2) return prix(s, ctx);
  const next = { ...s, fond: m.fond, scene: m.scene, roles: m.roles, textes: m.textes, style: m.style, voix: m.voix };
  return go({ ...next, cle: s.cle + 1, charge: false }, 'palme', CHARGE_MS, ctx);
}

/** Remise des prix : la meilleure voix de chaque scène, puis celle de la soirée. */
function prix(s: DoublageState, ctx: GameContext): DoublageState {
  return vedettes(s).length > 0 ? go(s, 'prix', PRIX_MS, ctx) : go(s, 'final', 0, ctx);
}

function avance(s: DoublageState, ctx: GameContext): DoublageState {
  switch (s.phase) {
    case 'casting':
      return s.charge ? go(s, 'projection', dureeMs(courante(s)) + 1500, ctx) : echec(s, ctx);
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
const decoupes = new Map<FilmId, Scene[]>();

/** Lit une fois les sous-titres de chaque film et les découpe. Un film injoignable est simplement laissé de côté. */
export async function chargerFilms(signal: AbortSignal): Promise<Scene[]> {
  await Promise.all(
    FILM_IDS.filter((id) => !decoupes.has(id)).map(async (id) => {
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
  return [...decoupes.values()].flat();
}

/** Tirage pour une partie : d’abord ce qui n’est jamais sorti, sur tous les films. */
export async function scenesDesFilms(ctx: GameContext, signal: AbortSignal): Promise<Scene[]> {
  const toutes = new Map((await chargerFilms(signal)).map((x) => [x.id, x]));
  return freshDeck('doublage:auto', [...toutes.keys()], ctx.random)
    .slice(0, AUTOS)
    .map((id) => toutes.get(id)!);
}

/** Oublie les films lus (tests). */
export function oublierFilms(): void {
  decoupes.clear();
}

function publicView(s: DoublageState) {
  const joue = s.phase !== 'ready' && s.phase !== 'final' && s.phase !== 'prix';
  const c = courante(s);
  const film = FILMS[c.film];
  return {
    mode: 'doublage' as const,
    phase: s.phase,
    index: s.index,
    total: s.total,
    scene: joue
      ? {
          titre: titreDe(s),
          film: film.titre,
          annee: film.annee,
          dureeMs: dureeMs(c),
          roles: ROLES.map((r) => ({ role: r, personnage: c.roles[r], id: s.roles[r], name: nom(s, s.roles[r]) })),
          repliques: c.repliques.map((r, i) => ({
            role: r[0],
            debut: Math.round((r[1] - c.debut) * 1000),
            fin: Math.round((r[2] - c.debut) * 1000),
            texte: s.textes[i] ?? '',
          })),
        }
      : null,
    video: joue ? { cle: s.cle, url: film.url, debut: c.debut, fin: c.fin } : null,
    style: joue ? s.style : '',
    fond: s.phase === 'rediffusion' || s.phase === 'palme' ? s.fond : '',
    meilleureVoix: s.phase === 'bilan' ? (s.laureats[s.laureats.length - 1]?.gagnant ?? null) : null,
    palmares:
      s.phase === 'prix' || s.phase === 'final'
        ? {
            scenes: s.laureats.map((l) => ({
              titre: l.titre,
              gagnant: l.gagnant ? nom(s, l.gagnant) : null,
              autre: l.gagnant ? nom(s, l.autre) : l.autre,
            })),
            vedettes: vedettes(s).map((id) => ({ name: nom(s, id), voix: s.voixRecues[id] ?? 0 })),
          }
        : null,
    charge: s.charge,
    prets: ROLES.filter((r) => s.roles[r] in s.prets).map((r) => s.roles[r]),
    /** Pendant la prise : chaque voix attendue, et si elle est bien arrivée. */
    voix:
      s.phase === 'doublage' ? attendus(s).map((r) => ({ name: nom(s, s.roles[r]), recue: Boolean(s.voix[r]) })) : [],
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
      'Deux joueurs doublent une scène de film avec leur téléphone pour micro, puis l’extrait repasse avec leurs voix. Humour noir et mauvaise foi, réservé aux adultes.',
    icon: '🎬',
    category: 'quiz',
    version: '1.1.0',
    apiVersion: 1,
    minPlayers: 2,
    maxPlayers: 12,
    durationMin: 15,
    notice: {
      goal: 'Doubler une scène de film et faire rire le jury.',
      steps: [
        'La TV choisit deux comédiens et passe l’extrait avec son vrai son.',
        'Chacun relit ses répliques sur son téléphone, et peut les réécrire.',
        'L’extrait repart en silence : la ligne de couleur qui défile dit qui parle, et quand.',
        'Le film est rejoué avec vos voix et une musique. Le public donne de 1 à 5 étoiles, et désigne la meilleure voix.',
        'Les duos changent à chaque scène. À la fin, la meilleure repasse, et le prix du meilleur doublage est remis.',
      ],
      tips: [
        'Tenez le téléphone près de la bouche, et suivez votre couleur.',
        'Le texte n’est qu’une bouée : improvisez.',
        'Les films sont lus sur internet, et les voix disparaissent à la fin de la partie.',
      ],
    },
  },

  settingsSchema: doublageSettingsSchema,
  defaultSettings: doublageSettingsSchema.parse({}),
  actions: {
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
      total: 0,
      scene: null,
      style: '',
      roles: { A: '', B: '' },
      joues: {},
      textes: [],
      prets: {},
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
    if (n < 2) return fail('Il faut au moins deux joueurs');
    const depart = {
      ...s,
      total: Math.ceil((n * s.settings.passages) / 2),
      filmsJob: `films-${ctx.now()}`,
      iaJob: nouveauTravailIa(ctx),
    };
    return ok(ouvrir(depart, ctx));
  },

  handleAction(s, p, type, payload, ctx) {
    if (!(p.id in s.players)) return fail('Joueur inconnu dans cette partie');
    const role = roleDe(s, p.id);

    if (type === 'pret') {
      if (s.phase !== 'projection' && s.phase !== 'preparation') return fail('Trop tard pour se préparer');
      if (!role) return fail('Vous êtes dans le public');
      const parsed = pretSchema.safeParse(payload);
      if (!parsed.success) return fail('Texte trop long');
      let k = 0;
      const textes = courante(s).repliques.map((r, i) =>
        r[0] === role ? (parsed.data.textes[k++] ?? s.textes[i] ?? '') : (s.textes[i] ?? ''),
      );
      const next = { ...s, textes, prets: { ...s.prets, [p.id]: { micro: parsed.data.micro } } };
      const tous = everyConnectedDone(
        ctx,
        ROLES.map((r) => s.roles[r]),
        (id) => id in next.prets,
      );
      return ok(s.phase === 'preparation' && tous ? doubler(next, ctx) : next);
    }

    if (type === 'voix' || type === 'muet') {
      if (s.phase !== 'doublage' || !role) return fail('Aucune voix attendue maintenant');
      let next: DoublageState;
      if (type === 'voix') {
        const parsed = voixSchema.safeParse(payload);
        if (!parsed.success) return fail('Enregistrement invalide');
        next = { ...s, voix: { ...s.voix, [role]: parsed.data } };
      } else next = { ...s, prets: { ...s.prets, [p.id]: { micro: false } } };
      return ok(ctx.now() >= s.endsAt - 400 && voixCompletes(next) ? apresDoublage(next, ctx) : next);
    }

    if (type === 'note') {
      if (s.phase !== 'vote') return fail('Pas de note attendue maintenant');
      if (!jury(s).includes(p.id)) return fail('Les comédiens ne notent pas');
      if (p.id in s.notes) return fail('Note déjà enregistrée');
      const parsed = noteSchema.safeParse(payload);
      if (!parsed.success) return fail('Note invalide');
      const { etoiles, voix } = parsed.data;
      const publicSeul = roleDe(s, p.id) === null;
      if (publicSeul && !voix) return fail('Désignez la meilleure voix');
      const choix = publicSeul && voix ? { ...s.choix, [p.id]: voix } : s.choix;
      const next = { ...s, choix, notes: { ...s.notes, [p.id]: etoiles } };
      return ok(everyConnectedDone(ctx, jury(s), (id) => id in next.notes) ? compter(next, ctx) : next);
    }
    return fail('Action inconnue');
  },

  pendingJob: (s) =>
    s.filmsJob && s.phase !== 'final'
      ? { id: s.filmsJob, kind: 'doublage-films', input: null }
      : travailIa(s.iaJob, s.phase),
  runJob: (job, ctx, signal) =>
    job.kind === 'doublage-films' ? scenesDesFilms(ctx, signal) : ecrireCartes(RECETTES, ctx, signal),
  completeJob(s, jobId, outcome) {
    if (jobId === s.filmsJob) {
      const autos = outcome.ok && Array.isArray(outcome.value) ? (outcome.value as Scene[]) : [];
      return { ...s, filmsJob: null, autos };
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
    if (s.phase === 'projection' && ROLES.every((r) => s.roles[r] in s.prets)) return doubler(s, ctx);
    return avance(s, ctx);
  },

  nextRound: (s, ctx) => (s.phase === 'doublage' ? apresDoublage(s, ctx) : avance(s, ctx)),
  calculateScores: (s) => rankEntries(s.players, points(s)),
  end: (s, ctx) => go(s, 'final', 0, ctx),

  getPublicState: publicView,

  getPlayerState(s, playerId) {
    return {
      points: points(s)[playerId] ?? 0,
      rank: rankEntries(s.players, points(s)).find((e) => e.playerId === playerId)?.rank ?? null,
      role: s.phase === 'ready' || s.phase === 'final' ? null : roleDe(s, playerId),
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
    if (s.phase === 'preparation' && roleDe(s, playerId) && !(playerId in s.prets))
      return { type: 'pret', payload: { textes: [], micro: false }, key: `pret-${s.cle}` };
    if (s.phase === 'vote' && jury(s).includes(playerId) && !(playerId in s.notes))
      return {
        type: 'note',
        payload: { etoiles: 1 + Math.floor(random() * 5), voix: random() < 0.5 ? 'A' : 'B' },
        key: `note-${s.cle}`,
      };
    return null;
  },
};
