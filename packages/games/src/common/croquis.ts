import { z } from 'zod';

/** Dessin au doigt, en vecteurs, dans un carré de 1000 sur 1000 : léger à envoyer, net sur toutes les tailles. */
export const COULEURS = ['#14122e', '#e8344e', '#ff8c1a', '#f7c600', '#23a559', '#2f7bff', '#8b4fe0', '#8a5a3b'];
export const EPAISSEURS = [8, 18, 40];

export const traitSchema = z.object({
  c: z
    .number()
    .int()
    .min(0)
    .max(COULEURS.length - 1),
  l: z.number().int().min(1).max(60),
  /** Points à la suite : x, y, x, y… */
  p: z
    .array(z.number().int().min(0).max(1000))
    .min(2)
    .max(1600)
    .refine((p) => p.length % 2 === 0),
});
export type Trait = z.infer<typeof traitSchema>;
export const TRAITS_MAX = 220;
export const croquisSchema = z
  .array(traitSchema)
  .max(TRAITS_MAX)
  .refine((traits) => traits.reduce((n, t) => n + t.p.length, 0) <= 40_000, 'Dessin trop lourd');

/** Tracé SVG d’un trait. Un simple toucher donne un point rond. */
export function chemin(p: readonly number[]): string {
  if (p.length === 2) return `M${p[0]} ${p[1]}h.1`;
  let d = `M${p[0]} ${p[1]}`;
  for (let i = 2; i + 3 < p.length; i += 2) {
    d += `Q${p[i]} ${p[i + 1]} ${(p[i]! + p[i + 2]!) / 2} ${(p[i + 1]! + p[i + 3]!) / 2}`;
  }
  return `${d}L${p[p.length - 2]} ${p[p.length - 1]}`;
}
