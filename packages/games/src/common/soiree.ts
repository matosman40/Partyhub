import type { GameContext, PlayerRef, ScoreEntry } from '@partyhub/shared';
import { addPoints, normalizeText, rankEntries, shuffle } from './engine.js';

/** Ce que partagent les petits jeux de soirée : phases minutées, points, équipes. */
export interface EtatSoiree {
  phase: string;
  players: Record<string, string>;
  points: Record<string, number>;
  endsAt: number;
  dureeMs: number;
}

export const SUITE = 'suite';

/** Change de phase et arme le minuteur. `ms` à zéro : la phase attend une action. */
export function passer<S extends EtatSoiree>(s: S, phase: S['phase'], ms: number, ctx: GameContext): S {
  ctx.cancel(SUITE);
  if (ms > 0) ctx.schedule(SUITE, ms);
  return { ...s, phase, endsAt: ms > 0 ? ctx.now() + ms : 0, dureeMs: ms };
}

/** Gestion des joueurs et des scores, identique partout : on entre et on sort avant le début seulement. */
export function communs<S extends EtatSoiree>() {
  return {
    onPlayerJoin(s: S, p: PlayerRef): S {
      if (s.phase !== 'ready') return s;
      return { ...s, players: { ...s.players, [p.id]: p.name }, points: { ...s.points, [p.id]: 0 } };
    },
    onPlayerLeave(s: S, p: PlayerRef): S {
      if (s.phase !== 'ready') return s;
      const players = { ...s.players };
      const points = { ...s.points };
      delete players[p.id];
      delete points[p.id];
      return { ...s, players, points };
    },
    calculateScores: (s: S): ScoreEntry[] => rankEntries(s.players, s.points),
    isFinished: (s: S): boolean => s.phase === 'final',
  };
}

/** Pour les jeux qui accueillent du monde en pleine partie : le nouveau part de zéro. */
export const entrer = <S extends EtatSoiree>(s: S, p: PlayerRef): S => ({
  ...s,
  players: { ...s.players, [p.id]: p.name },
  points: { ...s.points, [p.id]: s.points[p.id] ?? 0 },
});

export const nom = (s: EtatSoiree, id: string): string => s.players[id] ?? '?';

export const rang = (s: EtatSoiree, id: string): number | null =>
  rankEntries(s.players, s.points).find((e) => e.playerId === id)?.rank ?? null;

/** Deux équipes tirées au sort à partir de quatre joueurs. En dessous, chacun joue pour soi : null. */
export function formerEquipes(ids: readonly string[], random: () => number): string[][] | null {
  if (ids.length < 4) return null;
  const ordre = shuffle(ids, random);
  return [ordre.filter((_, i) => i % 2 === 0), ordre.filter((_, i) => i % 2 === 1)];
}

export const equipeDe = (equipes: string[][] | null, id: string): number =>
  equipes ? equipes.findIndex((e) => e.includes(id)) : -1;

/** Passage numéro `tour` : les équipes alternent, et chacun passe à son tour dans la sienne. */
export function passage(equipes: string[][] | null, ordre: readonly string[], tour: number): string {
  if (!equipes) return ordre[tour % ordre.length]!;
  const e = equipes[tour % equipes.length]!;
  return e[Math.floor(tour / equipes.length) % e.length]!;
}

/** Points d’une réussite : toute l’équipe, ou celui qui fait deviner et celui qui trouve. */
export function gagner(
  points: Record<string, number>,
  equipes: string[][] | null,
  acteur: string,
  trouveur: string | null,
  n: number,
): Record<string, number> {
  const gagnants = equipes
    ? equipes[equipeDe(equipes, acteur)]!
    : trouveur && trouveur !== acteur
      ? [acteur, trouveur]
      : [acteur];
  return gagnants.reduce((p, id) => addPoints(p, id, n), points);
}

const ARTICLE = /^(?:un|une|des|le|la|les|l|du|de|d|mon|ma|mes)\s+/;
const nu = (texte: string) => normalizeText(texte).replace(ARTICLE, '');

/** Réponse tapée au téléphone : on pardonne l’article, les accents, le pluriel et les mots en trop. */
export function memeChose(reponse: string, solution: string): boolean {
  const a = nu(reponse);
  const b = nu(solution);
  if (!a || !b) return false;
  const singulier = (t: string) => t.replace(/[sx]\b/g, '');
  return singulier(a) === singulier(b) || ` ${singulier(a)} `.includes(` ${singulier(b)} `);
}
