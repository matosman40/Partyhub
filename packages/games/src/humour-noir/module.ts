import { recipeDefinitionSchema } from '@partyhub/shared';
import { createRecipeGame } from '../recipes/index.js';
import raw from './definition.fr.json' with { type: 'json' };

/** Humour noir : la recette « vote sur consigne » avec cent situations pour adultes. */
export const humourNoir = createRecipeGame(recipeDefinitionSchema.parse(raw), { id: 'humour-noir' });
