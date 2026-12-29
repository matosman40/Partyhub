import type { Trait } from '../affaires.js';

export const TITRE_TRAIT: Readonly<Record<Trait, { e: string; nom: string }>> = {
  lieu: { e: '📍', nom: 'Où' },
  odeur: { e: '👃', nom: 'Odeur' },
  chaussures: { e: '👞', nom: 'Aux pieds' },
  poche: { e: '👖', nom: 'En poche' },
};
/** Phrase d’un témoignage : « était à la cave », « sentait le fromage »… */
export const phraseTrait = (t: Trait, v: string): string =>
  ({ lieu: `était ${v}`, odeur: `sentait ${v}`, chaussures: `portait ${v}`, poche: `avait ${v} en poche` })[t];
