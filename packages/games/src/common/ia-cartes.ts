import type { GameContext, GameJob, JobOutcome } from '@partyhub/shared';
import { askAiJson } from './ai-json.js';
import { normalizeText, shuffle } from './engine.js';

/**
 * Cartes inédites écrites par l’IA de la salle, pour les jeux de soirée. Un seul appel part au lancement ; la partie
 * commence sans l’attendre, avec les textes fournis, et les nouvelles cartes se glissent dans les pioches à leur arrivée.
 * Sans clé, en cas d’échec ou de réponse douteuse, rien ne change pour les joueurs. Aucun prénom n’est envoyé.
 */

export interface PiocheIa {
  /** Ce qu’il faut écrire, en une phrase. */
  quoi: string;
  exemples: readonly string[];
  combien: number;
  max: number;
  /** Une carte qui ne passe pas est écartée, sans perdre les autres. */
  valide?: (carte: string) => boolean;
}

export type RecettesIa = Record<string, PiocheIa>;
export type CartesIa = Record<string, string[]>;

const SYSTEME = [
  'Tu écris des cartes pour un jeu de soirée français entre amis adultes et consentants.',
  'Ton : humour noir, trash, cru et complice, drôle avant tout. Jamais de description sexuelle explicite.',
  'Français naturel, accents compris, sans emoji, sans numéro, sans guillemets autour des cartes. Vouvoie les joueurs.',
  'Interdits : enfants et mineurs, violences sexuelles, suicide, maladies graves, personnes réelles, et toute moquerie visant une origine, une religion, un handicap ou une orientation.',
  'Rien de dangereux ni d’illégal à faire, aucun contact imposé, aucune obligation de boire ou de se déshabiller.',
  'Varie les sujets, évite les clichés usés, et ne recopie jamais les exemples.',
  'Réponds uniquement avec un objet JSON : une clé par pioche, un tableau de chaînes pour chacune.',
].join('\n');

/** Filet de sécurité : le modèle connaît la consigne, ces mots suffisent à écarter une carte. */
const REFUS =
  /enfant|mineur|bebe|collegien|lyceen|ecolier|fillette|gamin|adolescent|\bados?\b|pedo|\bviol(s|e|er|eur|ee)?\b|inceste|suicid|nazi|hitler|cancer|\bnegre|\bpede\b/;

const THEMES = [
  'les lendemains de fête',
  'les beaux-parents',
  'les vacances ratées',
  'le bureau',
  'les ex',
  'les voisins',
  'les enterrements',
  'les rencontres en ligne',
  'le supermarché',
  'les transports',
  'les mariages',
  'le couple',
  'les animaux',
  'la nourriture',
  'l’hôpital et les médecins',
  'le réveillon',
];

export function demandeIa(recettes: RecettesIa, random: () => number): string {
  const themes = shuffle(THEMES, random).slice(0, 4).join(', ');
  const pioches = Object.entries(recettes).map(
    ([nom, r]) =>
      `- "${nom}" : ${r.combien} cartes. ${r.quoi} ${r.max} caractères au plus. Exemples du ton : ${shuffle(
        r.exemples,
        random,
      )
        .slice(0, 5)
        .map((e) => JSON.stringify(e))
        .join(', ')}`,
  );
  return `Pioches à écrire :\n${pioches.join('\n')}\n\nInspire-toi, entre autres, de : ${themes}.`;
}

/** Ne garde que des cartes propres, courtes et nouvelles. */
export function trierIa(brut: unknown, recettes: RecettesIa): CartesIa {
  const out: CartesIa = {};
  for (const [nom, r] of Object.entries(recettes)) {
    const liste = (brut as Record<string, unknown> | null)?.[nom];
    if (!Array.isArray(liste)) continue;
    const vues = new Set(r.exemples.map(normalizeText));
    out[nom] = liste
      .filter((c): c is string => typeof c === 'string')
      .map((c) => c.replace(/\s+/g, ' ').replaceAll("'", '’').trim())
      .filter((c) => {
        const cle = normalizeText(c);
        if (c.length < 4 || c.length > r.max || REFUS.test(cle) || vues.has(cle) || /[<>]/.test(c)) return false;
        vues.add(cle);
        return !r.valide || r.valide(c);
      })
      .slice(0, r.combien);
  }
  return out;
}

export async function ecrireCartes(
  recettes: RecettesIa,
  ctx: GameContext,
  signal: AbortSignal,
): Promise<CartesIa | null> {
  const total = Object.values(recettes).reduce((n, r) => n + r.combien, 0);
  const brut = await askAiJson(
    ctx,
    { system: SYSTEME, user: demandeIa(recettes, ctx.random), maxTokens: Math.min(4000, 400 + total * 60) },
    signal,
  );
  return brut === null ? null : trierIa(brut, recettes);
}

/** Travail à demander : un par partie, dès le lancement. L’identifiant change à chaque partie. */
export function travailIa(id: string | null, phase: string): GameJob | null {
  return id && phase !== 'ready' && phase !== 'final' ? { id, kind: 'cartes-ia', input: null } : null;
}

export const nouveauTravailIa = (ctx: GameContext) => `ia-${ctx.now()}-${Math.floor(ctx.random() * 1e6)}`;

/** Cartes reçues, ou un objet vide : un échec ne gêne jamais la partie. */
export function cartesRecues(outcome: JobOutcome): CartesIa {
  return outcome.ok && outcome.value && typeof outcome.value === 'object' ? (outcome.value as CartesIa) : {};
}

/** Une carte inédite sur deux : le jeu se renouvelle, sans dépendre entièrement de l’IA. */
export function meler(nouvelles: readonly string[] | undefined, pile: readonly string[]): string[] {
  if (!nouvelles?.length) return [...pile];
  const out: string[] = [];
  for (let i = 0; i < Math.max(nouvelles.length, pile.length); i++) {
    if (nouvelles[i] !== undefined) out.push(nouvelles[i]!);
    if (pile[i] !== undefined) out.push(pile[i]!);
  }
  return out;
}
