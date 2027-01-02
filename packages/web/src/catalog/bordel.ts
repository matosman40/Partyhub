import { PROGRAMME_MAX, type CatalogGame } from '@partyhub/shared';

/** Sélection du grand bordel : l’ordre des jeux choisis est celui de la soirée, et le dernier compte double. */
const CLE = 'ph:bordel';

/** Jeux qui durent tant qu’on veut : ils ne s’enchaînent pas tout seuls. */
const SANS_FIN: ReadonlySet<string> = new Set(['outils', 'table']);

export const jouable = (g: CatalogGame): boolean => g.enabled && g.listed && !SANS_FIN.has(g.id);

export function lireSelection(jeux: readonly CatalogGame[]): string[] {
  try {
    const lue: unknown = JSON.parse(localStorage.getItem(CLE) ?? '[]');
    if (!Array.isArray(lue)) return [];
    return [...new Set(lue)]
      .filter((id): id is string => jeux.some((g) => g.id === id && jouable(g)))
      .slice(0, PROGRAMME_MAX);
  } catch {
    return [];
  }
}

export function garderSelection(ids: readonly string[]): void {
  try {
    localStorage.setItem(CLE, JSON.stringify(ids));
  } catch {
    /* sans effet : la sélection sera à refaire */
  }
}

/** Un appui ajoute le jeu à la fin, un second le retire. */
export function basculer(ids: readonly string[], id: string): string[] {
  if (ids.includes(id)) return ids.filter((x) => x !== id);
  return ids.length >= PROGRAMME_MAX ? [...ids] : [...ids, id];
}

/** Quelques jeux au hasard, tous jouables à ce nombre de joueurs. */
export function auHasard(
  jeux: readonly CatalogGame[],
  combien: number,
  joueurs: number,
  random: () => number = Math.random,
): string[] {
  const sac = jeux.filter((g) => jouable(g) && joueurs >= g.minPlayers && joueurs <= g.maxPlayers).map((g) => g.id);
  const out: string[] = [];
  while (out.length < combien && sac.length > 0) out.push(sac.splice(Math.floor(random() * sac.length), 1)[0]!);
  return out;
}
