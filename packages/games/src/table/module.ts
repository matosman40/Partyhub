import { z } from 'zod';
import type { GameContext, GameModule, ScoreEntry } from '@partyhub/shared';
import { AMBIANCES, type Ambiance } from '../common/ambiances.js';
import { freshDeck, markDrawn } from '../common/deck.js';
import { directory, fail, ok, rankEntries, shuffle } from '../common/engine.js';
import {
  ADRESSES,
  AVEUGLES,
  CADAVRES,
  CATEGORIES,
  CATEGORIES_PAR_MANCHE,
  DESSINS,
  FICHES,
  JEUX_TABLE,
  LETTRES,
  LISTES,
  MIMES,
  type JeuTable,
} from './jeux.js';

/**
 * Papier, crayon et cie : huit petits jeux à faire avec du vrai matériel. La TV donne le sujet, le chrono, la musique et le
 * tableau des scores ; n’importe quel téléphone commande. Rien ne presse : chaque manche démarre quand on le décide.
 */
export const tableSettingsSchema = z.object({});
/** menu : on choisit un jeu. manche : le sujet est affiché. points : on compte. tableau : le classement. */
export type TablePhase = 'ready' | 'menu' | 'manche' | 'points' | 'tableau' | 'final';
export const LIGNES_MAX = 16;
const CHRONO = 'chrono';

const videSchema = z.object({}).strict();
const choisirSchema = z.object({ jeu: z.enum(JEUX_TABLE) });
const gainSchema = z.object({ id: z.string().max(80), delta: z.number().int().min(-1000).max(1000) });
const nomSchema = z.object({ nom: z.string().trim().min(1).max(16) });
const ligneSchema = z.object({ id: z.string().max(80) });
const ambianceSchema = z.object({ ambiance: z.enum(AMBIANCES) });
const sensSchema = z.object({ petit: z.boolean() });

interface Carte {
  titre: string;
  details: string[];
}

export interface TableState {
  phase: TablePhase;
  /** Ceux qui ont un téléphone. */
  players: Record<string, string>;
  /** Le tableau : les joueurs, et les invités sans téléphone. */
  lignes: Record<string, string>;
  points: Record<string, number>;
  gains: Record<string, number>;
  ajouts: number;
  jeu: JeuTable | null;
  manche: number;
  carte: Carte | null;
  /** Étape du cadavre exquis. */
  etape: number;
  acteur: string | null;
  passes: string[];
  /** Le chrono tourne-t-il ? Il attend toujours qu’on le lance. */
  enCours: boolean;
  endsAt: number;
  dureeMs: number;
  ambiance: Ambiance;
  /** Vrai : le plus petit total gagne (golf, rami…). */
  petit: boolean;
}

/** Classement du tableau. Au plus petit total, l’ordre s’inverse. */
function classer(noms: Record<string, string>, s: TableState): ScoreEntry[] {
  if (!s.petit) return rankEntries(noms, s.points);
  const inverse = Object.fromEntries(Object.keys(noms).map((id) => [id, -(s.points[id] ?? 0)]));
  return rankEntries(noms, inverse).map((e) => ({ ...e, points: s.points[e.playerId] ?? 0 }));
}

function tirer<T>(cle: string, liste: readonly T[], ctx: GameContext): T {
  const carte = freshDeck(`table:${cle}`, liste, ctx.random)[0]!;
  markDrawn(`table:${cle}`, carte);
  return carte;
}

function carteDe(jeu: JeuTable, ctx: GameContext): Carte | null {
  const simple = (titre: string): Carte => ({ titre, details: [] });
  switch (jeu) {
    case 'petit-bac':
      return {
        titre: tirer('lettre', LETTRES, ctx),
        details: shuffle(CATEGORIES, ctx.random).slice(0, CATEGORIES_PAR_MANCHE),
      };
    case 'dessin':
      return simple(tirer('dessin', DESSINS, ctx));
    case 'mime':
      return simple(tirer('mime', MIMES, ctx));
    case 'aveugle':
      return simple(tirer('aveugle', AVEUGLES, ctx));
    case 'cadavre':
      return { titre: '', details: [...tirer('cadavre', CADAVRES, ctx)] };
    case 'liste':
      return simple(tirer('liste', LISTES, ctx));
    case 'adresse':
      return simple(tirer('adresse', ADRESSES, ctx));
    case 'libre':
      return null;
  }
}

/** Arrête le chrono et le remet au départ. */
function poser(s: TableState, ctx: GameContext): TableState {
  ctx.cancel(CHRONO);
  const dureeMs = (s.jeu ? FICHES[s.jeu].duree : 0) * 1000;
  return { ...s, enCours: false, endsAt: 0, dureeMs };
}
function lancer(s: TableState, ctx: GameContext): TableState {
  ctx.schedule(CHRONO, s.dureeMs);
  return { ...s, enCours: true, endsAt: ctx.now() + s.dureeMs };
}

const compter = (s: TableState, ctx: GameContext): TableState => ({
  ...poser(s, ctx),
  phase: 'points',
  gains: Object.fromEntries(Object.keys(s.lignes).map((id) => [id, 0])),
});

function nouvelleManche(s: TableState, ctx: GameContext, memeActeur = false): TableState {
  const jeu = s.jeu!;
  const base = { ...s, manche: memeActeur ? s.manche : s.manche + 1, etape: 0, carte: carteDe(jeu, ctx), gains: {} };
  // Un jeu sans sujet : on joue sur la table, et on vient compter quand la manche est finie.
  if (jeu === 'libre') return compter(base, ctx);
  let { acteur, passes } = s;
  if (!FICHES[jeu].secret) acteur = null;
  else if (!memeActeur || acteur === null) {
    // Le sujet s’affiche sur un téléphone : seul un joueur connecté peut le recevoir.
    const la = ctx.connectedPlayerIds().filter((id) => id in s.players);
    const possibles = la.length > 0 ? la : Object.keys(s.players);
    const reste = possibles.filter((id) => !passes.includes(id));
    acteur = shuffle(reste.length > 0 ? reste : possibles, ctx.random)[0]!;
    passes = reste.length > 0 ? [...passes, acteur] : [acteur];
  }
  return poser({ ...base, phase: 'manche', acteur, passes }, ctx);
}

/** Fin du chrono : la question suivante du cadavre exquis, sinon on compte. */
function finChrono(s: TableState, ctx: GameContext): TableState {
  if (s.phase !== 'manche') return s;
  if (s.jeu === 'cadavre' && s.etape < s.carte!.details.length - 1) return lancer({ ...s, etape: s.etape + 1 }, ctx);
  return compter(s, ctx);
}

function valider(s: TableState): TableState {
  const points = Object.fromEntries(Object.keys(s.lignes).map((id) => [id, (s.points[id] ?? 0) + (s.gains[id] ?? 0)]));
  return { ...s, phase: 'tableau', points };
}

function publicView(s: TableState) {
  const secret = s.jeu !== null && FICHES[s.jeu].secret;
  // Le sujet d’un dessin ou d’un mime reste caché jusqu’aux points.
  const montrer = s.carte !== null && !(secret && s.phase === 'manche');
  return {
    mode: 'table' as const,
    phase: s.phase,
    jeu: s.jeu,
    manche: s.manche,
    titre: montrer ? s.carte!.titre : '',
    details: montrer ? s.carte!.details : [],
    etape: s.etape,
    acteur: s.acteur ? (s.players[s.acteur] ?? null) : null,
    enCours: s.enCours,
    endsAt: s.endsAt,
    dureeMs: s.dureeMs,
    lignes: Object.entries(s.lignes).map(([id, nom]) => ({
      id,
      nom,
      gain: s.gains[id] ?? 0,
      points: s.points[id] ?? 0,
      invite: !(id in s.players),
    })),
    ambiance: s.ambiance,
    petit: s.petit,
    ranking: classer(s.lignes, s),
  };
}
export type TablePublic = ReturnType<typeof publicView>;
export interface TablePrivate {
  points: number;
  rank: number | null;
  /** Sujet à dessiner ou à mimer. Null pour tous les autres. */
  secret: string | null;
}

export const table: GameModule<TableState, Record<string, never>> = {
  manifest: {
    id: 'table',
    name: 'Papier, crayon et cie',
    description:
      'Petit bac, dessins, mimes, cadavre exquis, défis d’adresse : huit jeux avec du vrai matériel. La TV donne le sujet, le chrono, la musique et compte les points.',
    icon: '📝',
    category: 'quiz',
    version: '1.0.0',
    apiVersion: 1,
    minPlayers: 2,
    maxPlayers: 12,
    durationMin: 25,
    notice: {
      goal: 'Jouer autour de la table, et laisser la TV faire le secrétaire.',
      steps: [
        'Sortez du papier et des stylos, puis choisissez un jeu sur un téléphone.',
        'La TV affiche le matériel, la règle et le sujet. Le chrono part quand vous le lancez.',
        'À la fin, entrez les points de chacun sur un téléphone, puis validez.',
        'Enchaînez les manches ou changez de jeu : les scores se gardent.',
        '« Terminer » affiche le podium.',
      ],
      tips: [
        'Quelqu’un n’a pas de téléphone ? Ajoutez son nom au tableau.',
        '« Mon jeu de société » compte les points de n’importe quel jeu, même quand le plus petit total gagne.',
        'La musique de la TV se change depuis n’importe quel téléphone.',
      ],
    },
  },
  settingsSchema: tableSettingsSchema,
  defaultSettings: {},
  actions: {
    choisir: choisirSchema,
    lancer: videSchema,
    stop: videSchema,
    autre: videSchema,
    gain: gainSchema,
    valider: videSchema,
    suite: videSchema,
    menu: videSchema,
    ajouter: nomSchema,
    retirer: ligneSchema,
    ambiance: ambianceSchema,
    sens: sensSchema,
    terminer: videSchema,
  },

  initialize: (_settings, players) => ({
    phase: 'ready',
    players: directory(players),
    lignes: directory(players),
    points: Object.fromEntries(players.map((p) => [p.id, 0])),
    gains: {},
    ajouts: 0,
    jeu: null,
    manche: 0,
    carte: null,
    etape: 0,
    acteur: null,
    passes: [],
    enCours: false,
    endsAt: 0,
    dureeMs: 0,
    ambiance: 'calme',
    petit: false,
  }),
  accueille: (s) => s.phase !== 'final',
  onPlayerJoin: (s, p) => ({
    ...s,
    players: { ...s.players, [p.id]: p.name },
    lignes: { ...s.lignes, [p.id]: p.name },
    points: { ...s.points, [p.id]: s.points[p.id] ?? 0 },
  }),
  onPlayerLeave(s, p) {
    if (s.phase !== 'ready') return s;
    const [players, lignes, points] = [{ ...s.players }, { ...s.lignes }, { ...s.points }];
    delete players[p.id];
    delete lignes[p.id];
    delete points[p.id];
    return { ...s, players, lignes, points };
  },
  start: (s) => (s.phase === 'ready' ? ok({ ...s, phase: 'menu' }) : fail('La partie a déjà commencé')),

  handleAction(s, p, type, payload, ctx) {
    if (!(p.id in s.players)) return fail('Joueur inconnu dans cette partie');
    if (s.phase === 'ready' || s.phase === 'final') return fail('Ce n’est pas le moment');
    switch (type) {
      case 'choisir': {
        const r = choisirSchema.safeParse(payload);
        if (!r.success) return fail('Jeu inconnu');
        if (s.phase !== 'menu') return fail('Finissez d’abord la manche');
        return ok(nouvelleManche({ ...s, jeu: r.data.jeu, manche: 0 }, ctx));
      }
      case 'lancer':
        if (s.phase !== 'manche' || s.enCours) return fail('Le chrono tourne déjà');
        if (s.acteur && p.id !== s.acteur && ctx.connectedPlayerIds().includes(s.acteur))
          return fail(`C’est à ${s.players[s.acteur]} de lancer le chrono`);
        return ok(lancer(s, ctx));
      case 'stop':
        return s.phase === 'manche' ? ok(compter(s, ctx)) : fail('Aucune manche en cours');
      case 'autre':
        if (s.phase !== 'manche' || s.enCours) return fail('Trop tard pour changer de sujet');
        return ok(nouvelleManche(s, ctx, true));
      case 'gain': {
        const r = gainSchema.safeParse(payload);
        if (s.phase !== 'points') return fail('On ne compte pas maintenant');
        if (!r.success || !(r.data.id in s.lignes)) return fail('Joueur inconnu');
        const { id, delta } = r.data;
        return ok({ ...s, gains: { ...s.gains, [id]: (s.gains[id] ?? 0) + delta } });
      }
      case 'valider':
        return s.phase === 'points' ? ok(valider(s)) : fail('Rien à valider');
      case 'suite':
        return s.phase === 'tableau' ? ok(nouvelleManche(s, ctx)) : fail('Finissez d’abord la manche');
      case 'menu':
        if (
          s.phase !== 'tableau' &&
          !(s.phase === 'manche' && !s.enCours) &&
          !(s.phase === 'points' && s.jeu === 'libre')
        )
          return fail('Finissez d’abord la manche');
        return ok({ ...poser(s, ctx), phase: 'menu', jeu: null, carte: null, acteur: null, gains: {} });
      case 'ajouter': {
        const r = nomSchema.safeParse(payload);
        if (!r.success) return fail('Nom vide ou trop long');
        if (Object.keys(s.lignes).length >= LIGNES_MAX) return fail('Le tableau est plein');
        if (Object.values(s.lignes).includes(r.data.nom)) return fail('Ce nom est déjà au tableau');
        const id = `invite-${s.ajouts + 1}`;
        return ok({
          ...s,
          ajouts: s.ajouts + 1,
          lignes: { ...s.lignes, [id]: r.data.nom },
          points: { ...s.points, [id]: 0 },
        });
      }
      case 'retirer': {
        const r = ligneSchema.safeParse(payload);
        if (!r.success || !(r.data.id in s.lignes) || r.data.id in s.players) return fail('Joueur inconnu');
        const [lignes, points, gains] = [{ ...s.lignes }, { ...s.points }, { ...s.gains }];
        delete lignes[r.data.id];
        delete points[r.data.id];
        delete gains[r.data.id];
        return ok({ ...s, lignes, points, gains });
      }
      case 'ambiance': {
        const r = ambianceSchema.safeParse(payload);
        return r.success ? ok({ ...s, ambiance: r.data.ambiance }) : fail('Musique inconnue');
      }
      case 'sens': {
        const r = sensSchema.safeParse(payload);
        return r.success ? ok({ ...s, petit: r.data.petit }) : fail('Réglage inconnu');
      }
      case 'terminer':
        // Des points entrés mais pas validés comptent quand même.
        return ok({ ...poser(s.phase === 'points' ? valider(s) : s, ctx), phase: 'final' });
      default:
        return fail('Action inconnue');
    }
  },

  onTimer: (s, key, ctx) => (key === CHRONO && s.enCours ? finChrono(s, ctx) : s),
  /** « Étape suivante » sur la TV : le prochain geste logique. */
  nextRound(s, ctx) {
    switch (s.phase) {
      case 'manche':
        return s.enCours ? finChrono(s, ctx) : lancer(s, ctx);
      case 'points':
        return valider(s);
      case 'tableau':
        return nouvelleManche(s, ctx);
      default:
        return s;
    }
  },
  end: (s, ctx) => ({ ...poser(s, ctx), phase: 'final' }),
  /** Seuls les vrais joueurs ont un profil : les invités du tableau restent sur la TV. */
  calculateScores: (s) => classer(s.players, s),
  isFinished: (s) => s.phase === 'final',
  getPublicState: publicView,
  getPlayerState: (s, id): TablePrivate => ({
    points: s.points[id] ?? 0,
    rank: classer(s.lignes, s).find((e) => e.playerId === id)?.rank ?? null,
    secret: s.phase === 'manche' && s.acteur === id ? (s.carte?.titre ?? null) : null,
  }),
  getHostState: () => ({}),
};
