import { z } from 'zod';
import type { GameContext, GameModule } from '@partyhub/shared';
import { addPoints, directory, fail, normalizeText, ok, rankEntries, shuffle } from '../common/engine.js';
import { communs, memeChose, nom, passer, rang, SUITE, type EtatSoiree } from '../common/soiree.js';
import { fabriquer, partager, type Enigme } from './enigmes.js';

/**
 * Le cerveau collectif : tout le monde joue ensemble contre le chronomètre. La TV pose l’énigme, chaque téléphone ne
 * montre qu’une partie des indices. On parle, on recoupe, et n’importe qui propose la réponse.
 */
export const cerveauSettingsSchema = z.object({
  enigmes: z.number().int().min(2).max(10).default(5),
  secondes: z.number().int().min(60).max(240).default(120),
});
export type CerveauSettings = z.infer<typeof cerveauSettingsSchema>;
export type CerveauPhase = 'ready' | 'annonce' | 'jeu' | 'bilan' | 'final';

export const ESSAIS_MAX = 3;
const ANNONCE_MS = 5000;
const BILAN_MS = 9000;
export const POINTS_TOUS = 50;
export const POINTS_VITE = 50;
export const POINTS_TROUVEUR = 20;
const reponseSchema = z.object({ texte: z.string().trim().min(1).max(100) });

export interface CerveauState extends EtatSoiree {
  phase: CerveauPhase;
  settings: CerveauSettings;
  numero: number;
  enigme: Enigme | null;
  parts: Record<string, string[]>;
  faites: string[];
  essais: Array<{ par: string; texte: string }>;
  trouveur: string | null;
  gain: number;
  reussies: number;
}

function juste(e: Enigme, texte: string): boolean {
  if (e.genre === 'code') return texte.replace(/\D/g, '') === e.solution;
  // Le proverbe se tape souvent à un mot près : l’ordre et les mots comptent, pas les accents.
  if (e.genre === 'proverbe') return normalizeText(texte) === normalizeText(e.solution);
  if (e.genre === 'coupable') return texte === e.solution;
  return memeChose(texte, e.solution);
}

function ouvrir(s: CerveauState, ctx: GameContext): CerveauState {
  if (s.numero >= s.settings.enigmes) return passer(s, 'final', 0, ctx);
  const ids = shuffle(Object.keys(s.players), ctx.random);
  const numero = s.numero + 1;
  const enigme = fabriquer(numero, ids.length, ctx.random, s.faites);
  return passer(
    {
      ...s,
      numero,
      enigme,
      parts: partager(enigme.indices, ids),
      faites: [...s.faites, enigme.solution],
      essais: [],
      trouveur: null,
      gain: 0,
    },
    'annonce',
    ANNONCE_MS,
    ctx,
  );
}

function avance(s: CerveauState, ctx: GameContext): CerveauState {
  if (s.phase === 'annonce') return passer(s, 'jeu', s.settings.secondes * 1000, ctx);
  if (s.phase === 'jeu') return passer(s, 'bilan', BILAN_MS, ctx);
  if (s.phase === 'bilan') return ouvrir(s, ctx);
  return s;
}

function publicView(s: CerveauState) {
  const visible = s.phase === 'annonce' || s.phase === 'jeu' || s.phase === 'bilan';
  const e = visible ? s.enigme : null;
  return {
    mode: 'cerveau-collectif' as const,
    phase: s.phase,
    numero: s.numero,
    total: s.settings.enigmes,
    enigme: e
      ? {
          genre: e.genre,
          titre: e.titre,
          consigne: e.consigne,
          commun: s.phase === 'annonce' ? [] : e.commun,
          choix: e.choix,
        }
      : null,
    essais: s.essais.map((x) => ({ par: nom(s, x.par), texte: x.texte })),
    restants: ESSAIS_MAX - s.essais.length,
    bilan:
      s.phase === 'bilan' && e
        ? {
            solution: e.solution,
            trouveur: s.trouveur ? nom(s, s.trouveur) : null,
            gain: s.gain,
            // La lumière est faite : chacun voit ce que les autres savaient.
            parts: Object.entries(s.parts).map(([id, indices]) => ({ name: nom(s, id), indices })),
          }
        : null,
    reussies: s.reussies,
    endsAt: s.endsAt,
    durationMs: s.dureeMs,
    ranking: rankEntries(s.players, s.points),
  };
}
export type CerveauPublic = ReturnType<typeof publicView>;

function privateView(s: CerveauState, id: string) {
  return {
    points: s.points[id] ?? 0,
    rank: rang(s, id),
    indices: s.phase === 'jeu' ? (s.parts[id] ?? []) : [],
  };
}
export type CerveauPrivate = ReturnType<typeof privateView>;

export const cerveauCollectif: GameModule<CerveauState, CerveauSettings> = {
  manifest: {
    id: 'cerveau-collectif',
    name: 'Le cerveau collectif',
    description:
      'Une énigme sur la TV, et chacun n’a qu’un morceau de la réponse sur son téléphone. Parlez, criez, recoupez : vous gagnez tous ensemble, ou vous coulez ensemble.',
    icon: '🤯',
    category: 'quiz',
    version: '1.0.0',
    apiVersion: 1,
    minPlayers: 3,
    maxPlayers: 8,
    durationMin: 12,
    notice: {
      goal: 'Reconstituer la réponse à plusieurs avant la fin du chronomètre.',
      steps: [
        'La TV pose l’énigme : un portrait, un proverbe en miettes, un coffre-fort ou un coupable.',
        'Votre téléphone vous montre vos indices, et seulement les vôtres. Dites-les à voix haute.',
        'N’importe qui propose la réponse. Trois erreurs, et c’est perdu.',
        'Tout le monde marque 50 points, jusqu’à 50 de plus si c’est rapide. Celui qui trouve en a 20 de plus.',
      ],
      tips: [
        'Ne vous montrez pas les écrans : tout se passe à l’oral.',
        'Quelqu’un devrait noter. Personne ne le fera.',
      ],
    },
  },
  settingsSchema: cerveauSettingsSchema,
  defaultSettings: cerveauSettingsSchema.parse({}),
  actions: { reponse: reponseSchema },

  initialize: (settings, players) => ({
    phase: 'ready',
    settings: cerveauSettingsSchema.parse(settings),
    players: directory(players),
    points: Object.fromEntries(players.map((p) => [p.id, 0])),
    numero: 0,
    enigme: null,
    parts: {},
    faites: [],
    essais: [],
    trouveur: null,
    gain: 0,
    reussies: 0,
    endsAt: 0,
    dureeMs: 0,
  }),
  ...communs<CerveauState>(),

  start(s, ctx) {
    if (s.phase !== 'ready') return fail('La partie a déjà commencé');
    if (Object.keys(s.players).length < 3) return fail('Il faut au moins trois joueurs');
    return ok(ouvrir(s, ctx));
  },

  handleAction(s, p, type, payload, ctx) {
    if (!(p.id in s.players)) return fail('Joueur inconnu dans cette partie');
    if (type !== 'reponse') return fail('Action inconnue');
    if (s.phase !== 'jeu' || !s.enigme) return fail('Attendez la prochaine énigme');
    const parsed = reponseSchema.safeParse(payload);
    if (!parsed.success) return fail('Tapez une réponse');
    const { texte } = parsed.data;
    if (s.enigme.genre === 'code' && texte.replace(/\D/g, '').length !== 4) return fail('Il faut quatre chiffres');
    if (juste(s.enigme, texte)) {
      const reste = Math.max(0, s.endsAt - ctx.now()) / Math.max(1, s.dureeMs);
      const gain = POINTS_TOUS + Math.round(reste * POINTS_VITE);
      let { points } = s;
      for (const id of Object.keys(s.players)) points = addPoints(points, id, gain);
      points = addPoints(points, p.id, POINTS_TROUVEUR);
      return ok(passer({ ...s, points, gain, trouveur: p.id, reussies: s.reussies + 1 }, 'bilan', BILAN_MS, ctx));
    }
    const next = { ...s, essais: [...s.essais, { par: p.id, texte }] };
    return ok(next.essais.length >= ESSAIS_MAX ? avance(next, ctx) : next);
  },

  onTimer: (s, key, ctx) => (key === SUITE ? avance(s, ctx) : s),
  nextRound: avance,
  end: (s, ctx) => passer(s, 'final', 0, ctx),
  getPublicState: publicView,
  getPlayerState: privateView,
  getHostState: () => ({}),

  suggest(s, _id, random) {
    // Un robot ne sait pas parler : il propose de temps en temps, et rarement juste.
    if (s.phase !== 'jeu' || !s.enigme || random() < 0.9) return null;
    return {
      type: 'reponse',
      payload: {
        texte:
          random() < 0.5
            ? s.enigme.solution
            : s.enigme.genre === 'code'
              ? '1234'
              : (s.enigme.choix[0] ?? 'Une saucisse'),
      },
      key: `essai-${s.numero}-${s.essais.length}`,
    };
  },
};
