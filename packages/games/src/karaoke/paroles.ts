/** Paroles minutées : `t` en millisecondes depuis le début de la chanson entière. */
export interface KaraokeLigne {
  t: number;
  texte: string;
}

/** Entre la phrase entendue et le doigt sur l’écran. */
export const REFLEXE_MS = 350;

/**
 * L’extrait commence quelque part dans la chanson, sans dire où. Le chanteur touche la phrase qu’il entend : on en
 * déduit l’instant de la chanson où l’extrait commence.
 */
export function caler(ligne: KaraokeLigne, ecoule: number): number {
  return ligne.t - Math.max(0, ecoule - REFLEXE_MS);
}

/** Ligne à chanter, et la suivante. `index` vaut −1 avant la première. */
export function ligneA(lignes: readonly KaraokeLigne[], decalage: number, ecoule: number): number {
  const instant = decalage + ecoule + 200;
  let index = -1;
  for (let i = 0; i < lignes.length && lignes[i]!.t <= instant; i++) index = i;
  return index;
}

/**
 * Lignes proposées pendant l’écoute : une phrase répétée n’apparaît qu’une fois, à sa première place. `refrain` : la
 * phrase revient, elle a plus de chances d’être dans l’extrait.
 */
export function aToucher(lignes: readonly KaraokeLigne[]): Array<{ n: number; texte: string; refrain: boolean }> {
  const cle = (texte: string) =>
    texte
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, ' ')
      .trim();
  const fois = new Map<string, number>();
  for (const l of lignes) fois.set(cle(l.texte), (fois.get(cle(l.texte)) ?? 0) + 1);
  const vues = new Set<string>();
  return lignes.flatMap((l, n) => {
    const k = cle(l.texte);
    if (!k || vues.has(k)) return [];
    vues.add(k);
    return [{ n, texte: l.texte, refrain: fois.get(k)! > 1 }];
  });
}
