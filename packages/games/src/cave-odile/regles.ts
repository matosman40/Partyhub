/** Règles partagées entre le serveur et les téléphones. */

/** Taille d’une photo d’offrande envoyée par un téléphone. */
export const OFFRANDE_MAX = 220_000;
/** Rayon éclairé par une lampe, en fraction de la hauteur du mur. */
export const RAYON = 0.2;
/** Largeur du mur, en fraction de sa hauteur. */
export const MUR = 2.2;
export const CADRAN = 100;

export const COULEURS = ['rouge', 'vert', 'bleu', 'jaune'] as const;
export type Couleur = (typeof COULEURS)[number];

/** Écart entre deux crans, par le chemin le plus court. */
export function ecartCadran(a: number, b: number): number {
  const d = Math.abs(a - b) % CADRAN;
  return Math.min(d, CADRAN - d);
}

/** Chaleur de la serrure : 0 froid, 4 brûlant. */
export function chaleur(ecart: number): number {
  return ecart <= 1 ? 4 : ecart <= 5 ? 3 : ecart <= 12 ? 2 : ecart <= 24 ? 1 : 0;
}

/**
 * Couleur dominante d’une image (octets RVBA). Seuls les points assez vifs votent : un mur gris ou une ombre ne
 * comptent pas. Null si aucune couleur ne domine.
 */
export function couleurDominante(rgba: ArrayLike<number>): Couleur | null {
  const votes: Record<Couleur, number> = { rouge: 0, vert: 0, bleu: 0, jaune: 0 };
  let vifs = 0;
  let total = 0;
  for (let i = 0; i + 2 < rgba.length; i += 4) {
    const r = rgba[i]!;
    const v = rgba[i + 1]!;
    const b = rgba[i + 2]!;
    const max = Math.max(r, v, b);
    const d = max - Math.min(r, v, b);
    total++;
    if (max < 50 || d / max < 0.35) continue;
    vifs++;
    const t = 60 * (max === r ? ((v - b) / d + 6) % 6 : max === v ? (b - r) / d + 2 : (r - v) / d + 4);
    if (t < 18 || t >= 325) votes.rouge++;
    else if (t >= 38 && t < 68) votes.jaune++;
    else if (t >= 78 && t < 170) votes.vert++;
    else if (t >= 185 && t < 265) votes.bleu++;
  }
  if (total === 0 || vifs / total < 0.3) return null;
  const [nom, n] = (Object.entries(votes) as Array<[Couleur, number]>).sort((x, y) => y[1] - x[1])[0]!;
  return n / vifs >= 0.5 ? nom : null;
}

/** Mouvement et bruit pendant le passage du gardien. */
export const SECOUSSE = 1.6;
export const DERIVE = 0.3;
export const BRUIT = 0.45;
/** Cri de la dernière porte : niveau du micro à tenir. */
export const CRI = 0.4;
/** Souffle sur une bougie : niveau, et durée cumulée. */
export const SOUFFLE = 0.22;
export const SOUFFLE_MS = 900;
