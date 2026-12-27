import { shuffle } from './engine.js';

/**
 * Pioches qui se souviennent d’une partie à l’autre : ce qui est déjà sorti passe à la fin. La mémoire dure tant que
 * le serveur tourne ; quand tout est sorti, elle repart de zéro.
 */
const seen = new Map<string, Set<string>>();
const keyOf = (item: unknown) => (typeof item === 'string' ? item : JSON.stringify(item));

export function freshDeck<T>(name: string, items: readonly T[], random: () => number): T[] {
  const out = seen.get(name);
  if (!out?.size) return shuffle(items, random);
  const fresh = items.filter((item) => !out.has(keyOf(item)));
  if (fresh.length === 0) out.clear();
  return [
    ...shuffle(fresh, random),
    ...shuffle(fresh.length === 0 ? items : items.filter((i) => out.has(keyOf(i))), random),
  ];
}

export function markDrawn(name: string, item: unknown): void {
  if (item === undefined || item === null) return;
  const out = seen.get(name) ?? new Set<string>();
  out.add(keyOf(item));
  seen.set(name, out);
}

/** Oublie tout (tests). */
export function forgetDrawn(): void {
  seen.clear();
}
