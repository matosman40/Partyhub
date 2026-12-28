import { z } from 'zod';
import type { GameContext, GameModule, PlayerRef } from '@partyhub/shared';
import { freshDeck, markDrawn } from '../common/deck.js';
import { directory, everyConnectedDone, fail, ok, rankEntries } from '../common/engine.js';
import { dureeMs, FILMS, scene, SCENES, STYLES, type Role, type Scene } from './scenes.js';

/**
 * Doublage sauvage : deux joueurs doublent un extrait de film, avec leur téléphone pour micro. L’extrait passe d’abord
 * avec son vrai son, puis une seconde fois en silence, sous une bande rythmo qui dit qui parle et quand. Il est enfin
 * rejoué avec les nouvelles voix, et le public note.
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
const BILAN_MS = 7000;
const ECHECS_MAX = 3;
export const POINTS_ETOILE = 20;

const pretSchema = z.object({
  textes: z.array(z.string().trim().max(TEXTE_MAX)).max(12),
  micro: z.boolean(),
});
const voixSchema = z.object({
  dataUrl: z.string().max(VOIX_MAX_CHARS).regex(SON, 'Son invalide'),
  /** Début de l’enregistrement, en millisecondes depuis la première image (négatif s’il commence avant). */
  debut: z.number().min(-20_000).max(60_000),
});
const noteSchema = z.object({ etoiles: z.number().int().min(1).max(5) });
const cleSchema = z.object({ cle: z.number().int().min(0) });

interface Voix {
  dataUrl: string;
  debut: number;
}

interface Meilleure {
  scene: string;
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
  styles: string[];
  index: number;
  total: number;
  scene: string;
  style: string;
  roles: Record<Role, string>;
  joues: Record<string, number>;
  /** Textes de la bande rythmo, dans l’ordre des répliques. */
  textes: string[];
  prets: Record<string, { micro: boolean }>;
  voix: Partial<Record<Role, Voix>>;
  notes: Record<string, number>;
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
}

const ROLES: readonly Role[] = ['A', 'B'];
const ids = (s: DoublageState) => Object.keys(s.players);
const nom = (s: DoublageState, id: string) => s.players[id] ?? '?';
const roleDe = (s: DoublageState, id: string): Role | null => ROLES.find((r) => s.roles[r] === id) ?? null;
const courante = (s: DoublageState): Scene => scene(s.scene) ?? SCENES[0]!;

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

/** Prend une nouvelle scène, sans toucher aux comédiens. */
function tirerScene(s: DoublageState, ctx: GameContext): DoublageState {
  const pile =
    s.scenes.length > 0
      ? s.scenes
      : freshDeck(
          'doublage:scenes',
          SCENES.map((x) => x.id),
          ctx.random,
        );
  markDrawn('doublage:scenes', pile[0]);
  const choisie = scene(pile[0]!)!;
  const next = {
    ...s,
    scene: choisie.id,
    scenes: pile.slice(1),
    textes: choisie.repliques.map((r) => (s.settings.textes ? r[3] : '')),
    prets: {},
    voix: {},
    notes: {},
    bilan: null,
    cle: s.cle + 1,
    charge: false,
  };
  return go(next, 'casting', CHARGE_MS, ctx);
}

function ouvrir(prev: DoublageState, ctx: GameContext): DoublageState {
  if (prev.index >= prev.total) return palmares(prev, ctx);
  const here = ctx.connectedPlayerIds().filter((id) => id in prev.players);
  const pool = here.length >= 2 ? here : ids(prev);
  const a = moinsServi(pool, prev.joues, ctx);
  const b = moinsServi(
    pool.filter((id) => id !== a),
    prev.joues,
    ctx,
  );
  let styles = prev.styles;
  if (styles.length === 0) styles = freshDeck('doublage:styles', STYLES, ctx.random);
  if (prev.settings.styles) markDrawn('doublage:styles', styles[0]);
  return tirerScene(
    {
      ...prev,
      index: prev.index + 1,
      echecs: 0,
      roles: { A: a, B: b },
      joues: { ...prev.joues, [a]: (prev.joues[a] ?? 0) + 1, [b]: (prev.joues[b] ?? 0) + 1 },
      style: prev.settings.styles ? styles[0]! : '',
      styles: styles.slice(1),
    },
    ctx,
  );
}

/** L’extrait ne se lit pas : une autre scène, puis on renonce. */
function echec(s: DoublageState, ctx: GameContext): DoublageState {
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
    gains[id] = [...(gains[id] ?? []), Math.round(moyenne * POINTS_ETOILE)];
  }
  const valeurs = Object.values(bilan);
  const moyenne = valeurs.length > 0 ? valeurs.reduce((x, y) => x + y, 0) / valeurs.length : 0;
  const garder = Object.keys(s.voix).length > 0 && moyenne > (s.meilleure?.moyenne ?? 0);
  const meilleure = garder
    ? { scene: s.scene, roles: s.roles, textes: s.textes, style: s.style, voix: s.voix, moyenne }
    : s.meilleure;
  return go({ ...s, bilan, gains, meilleure }, 'bilan', BILAN_MS, ctx);
}

/** Avant le classement, la meilleure scène de la soirée repasse une fois. */
function palmares(s: DoublageState, ctx: GameContext): DoublageState {
  const m = s.meilleure;
  if (!m || s.total < 2) return go(s, 'final', 0, ctx);
  const next = { ...s, scene: m.scene, roles: m.roles, textes: m.textes, style: m.style, voix: m.voix };
  return go({ ...next, cle: s.cle + 1, charge: false }, 'palme', CHARGE_MS, ctx);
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
      return go(s, 'final', 0, ctx);
    default:
      return s;
  }
}

function publicView(s: DoublageState) {
  const joue = s.phase !== 'ready' && s.phase !== 'final';
  const c = courante(s);
  const film = FILMS[c.film];
  return {
    mode: 'doublage' as const,
    phase: s.phase,
    index: s.index,
    total: s.total,
    scene: joue
      ? {
          titre: c.titre,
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
    charge: s.charge,
    prets: ROLES.filter((r) => s.roles[r] in s.prets).map((r) => s.roles[r]),
    voixAttendues: s.phase === 'doublage' ? attendus(s).filter((r) => !s.voix[r]).length : 0,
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
    version: '1.0.0',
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
        'Le film est rejoué avec vos voix, puis le public donne de 1 à 5 étoiles.',
        'À la fin, la meilleure scène repasse une dernière fois.',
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
      if (s.phase === 'casting' && !s.charge) return ok(echec(s, ctx));
      return ok(s.phase === 'palme' ? go(s, 'final', 0, ctx) : s);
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
      styles: [],
      index: 0,
      total: 0,
      scene: '',
      style: '',
      roles: { A: '', B: '' },
      joues: {},
      textes: [],
      prets: {},
      voix: {},
      notes: {},
      bilan: null,
      cle: 0,
      charge: false,
      echecs: 0,
      meilleure: null,
      panne: false,
      debutAt: 0,
      endsAt: 0,
      dureeMs: 0,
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
    return ok(ouvrir({ ...s, total: Math.ceil((n * s.settings.passages) / 2) }, ctx));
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
      const next = { ...s, notes: { ...s.notes, [p.id]: parsed.data.etoiles } };
      return ok(everyConnectedDone(ctx, jury(s), (id) => id in next.notes) ? compter(next, ctx) : next);
    }
    return fail('Action inconnue');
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
      return { type: 'note', payload: { etoiles: 1 + Math.floor(random() * 5) }, key: `note-${s.cle}` };
    return null;
  },
};
