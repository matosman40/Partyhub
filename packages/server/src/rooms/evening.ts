import type { EveningPick, GameModule } from '@partyhub/shared';

/**
 * Mode Soirée : l’ordre conseillé des jeux. Un tour d’échauffement, on écrit tant que les idées sont claires, puis il ne reste qu’à taper,
 * crier et viser. La Dernière Tournée revient entre les autres.
 */
export const EVENING_ORDER = [
  'derniere-tournee',
  'sur-le-front',
  'mort-de-rire',
  'doublage',
  'faux-sous-titres',
  'vo-massacree',
  'phrase-qui-tue',
  'nimporte-quoi',
  'bluff-collectif',
  'grand-doublage',
  'qui-suis-je-cinema',
  'enquete-impossible',
  'bruitage-humain',
  'sons-impossibles',
  'cinema-interactif',
  'realisateur-fou',
  'telephone-dessine',
  'dessinateur-bourre',
  'bruitages',
  'vrai-ou-mytho',
  'trois-manches',
  'photo-impossible',
  'grand-sondage',
  'cerveau-collectif',
  'defi-synchronise',
  'karaoke',
  'ethylotest',
  'zero-dignite',
  'patate-chaude',
  'bombes-party',
  'humour-noir',
  'derniere-tournee',
  'plutot-qui',
  'banquise',
  'imposteur',
  'derniere-tournee',
  'ethylotest',
  'reflexe',
  'quiz-party',
  'president',
] as const;
const CHOICES = 4;

/** Suite proposée : d’abord les jeux les moins joués ce soir, dans l’ordre conseillé, jamais deux fois de suite le même. */
export function eveningNext(
  played: readonly string[],
  players: number,
  find: (gameId: string) => GameModule | undefined,
): EveningPick[] {
  const left = [...played];
  // Chaque partie jouée raye une case de la liste ; ce qui reste vient en premier.
  const fresh: string[] = EVENING_ORDER.filter((id) => {
    const at = left.indexOf(id);
    if (at < 0) return true;
    left.splice(at, 1);
    return false;
  });
  const last = played.at(-1);
  const out: EveningPick[] = [];
  for (const id of new Set([...fresh, ...EVENING_ORDER])) {
    if (id === last || out.length >= CHOICES) continue;
    const manifest = find(id)?.manifest;
    if (!manifest || players > manifest.maxPlayers || players < manifest.minPlayers) continue;
    out.push({ id, name: manifest.name, icon: manifest.icon });
  }
  return out;
}
