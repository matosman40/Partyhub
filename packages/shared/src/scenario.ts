import { z } from 'zod';

/**
 * Jeux créés par les joueurs (« Créer mon jeu ») : une suite d’étapes décrites en données, jouées par un moteur unique.
 * Aucun code ne figure dans un scénario. Le format est versionné (`v`) : un changement incompatible = nouvelle version.
 *
 * Deux lectures du même format : `brouillonSchema` accepte un jeu inachevé (textes vides, listes vides), pour
 * l’enregistrement automatique ; `scenarioSchema` exige un jeu jouable.
 */
export const SCENARIO_FORMAT = 'partyhub-jeu';
/** Un scénario plus gros est refusé, avant même d’être lu. */
export const SCENARIO_OCTETS_MAX = 70_000;
export const ETAPES_MAX = 40;
export const SCENARIOS_PAR_PROFIL = 40;
/** Remplacé à l’écran par le nom du joueur désigné. */
export const JETON_JOUEUR = '{joueur}';

export const TYPES_ETAPE = ['question', 'texte', 'vote', 'roue', 'gage', 'joueur', 'points', 'annonce'] as const;
export type TypeEtape = (typeof TYPES_ETAPE)[number];
/** Quand jouer l’étape, selon ce qui vient de se passer. */
export const CONDITIONS = ['toujours', 'reussi', 'rate', 'egalite'] as const;
export const MODES_SCENARIO = ['hybride', 'auto', 'manuel'] as const;

function construire(strict: boolean) {
  const texte = (max: number, message: string) => {
    const base = z.string().trim().max(max, `${max} caractères au plus.`);
    return strict ? base.min(1, message) : base;
  };
  const liste = (message: string, max: number) => {
    const base = z.array(texte(200, 'Une ligne est vide.')).max(max, `${max} lignes au plus.`);
    return strict ? base.min(1, message) : base;
  };
  const commun = {
    id: z.string().regex(/^[a-z0-9]{1,12}$/),
    /** Faux : l’étape reste dans le jeu, mais elle est sautée. */
    actif: z.boolean().default(true),
    si: z.enum(CONDITIONS).default('toujours'),
    /** Mode hybride : passer tout seul à la suite, ou attendre qu’un joueur appuie. */
    suite: z.enum(['auto', 'manuel']).default('auto'),
  };
  const duree = (min: number, max: number, defaut: number) => z.number().int().min(min).max(max).default(defaut);
  const points = (defaut: number) => z.number().int().min(0).max(1000).default(defaut);

  const question = z
    .object({
      ...commun,
      type: z.literal('question'),
      forme: z.enum(['choix', 'ouinon', 'texte', 'nombre']).default('choix'),
      questions: (() => {
        const base = z
          .array(
            z
              .object({
                texte: texte(200, 'Une question est vide.'),
                choix: z.array(texte(80, 'Un choix est vide.')).max(6).default([]),
                /** Numéro du bon choix (oui = 0, non = 1). -1 : pas de bonne réponse, c’est un sondage. */
                bonne: z.number().int().min(-1).max(5).default(-1),
                /** Bonne réponse écrite, ou nombre à approcher. Vide : pas de bonne réponse. */
                reponse: z.string().trim().max(80).default(''),
              })
              .strict(),
          )
          .max(60, '60 questions au plus.');
        return strict ? base.min(1, 'Ajoutez une question.') : base;
      })(),
      duree: duree(10, 180, 30),
      points: points(100),
      anonyme: z.boolean().default(false),
    })
    .strict();
  const ecrire = z
    .object({
      ...commun,
      type: z.literal('texte'),
      consignes: liste('Ajoutez une consigne.', 60),
      duree: duree(15, 240, 60),
      anonyme: z.boolean().default(true),
    })
    .strict();
  const vote = z
    .object({
      ...commun,
      type: z.literal('vote'),
      consigne: texte(200, 'Écrivez la question du vote.'),
      cible: z.enum(['reponses', 'joueurs', 'ouinon']).default('joueurs'),
      duree: duree(10, 120, 30),
      anonyme: z.boolean().default(true),
      points: points(50),
    })
    .strict();
  const roue = z
    .object({
      ...commun,
      type: z.literal('roue'),
      titre: texte(80, 'Donnez un titre à la roue.'),
      source: z.enum(['cases', 'joueurs']).default('cases'),
      cases: z
        .array(
          z
            .object({
              texte: texte(80, 'Une case est vide.'),
              poids: z.number().int().min(1).max(10).default(1),
              actif: z.boolean().default(true),
              points: z.number().int().min(-1000).max(1000).default(0),
              /** La case est un gage : il faut dire ensuite s’il est réussi. */
              gage: z.boolean().default(false),
            })
            .strict(),
        )
        .max(16, '16 cases au plus.')
        .default([]),
      /** Faux : une case sortie ne ressort pas avant que toutes soient passées. */
      repetition: z.boolean().default(true),
    })
    .strict();
  const gage = z
    .object({
      ...commun,
      type: z.literal('gage'),
      gages: liste('Ajoutez un gage.', 100),
      qui: z.enum(['designe', 'hasard', 'tous']).default('designe'),
      /** 0 : sans chronomètre. */
      duree: duree(0, 300, 0),
      validation: z.enum(['groupe', 'vote', 'aucune']).default('groupe'),
      points: points(100),
    })
    .strict();
  const joueur = z
    .object({
      ...commun,
      type: z.literal('joueur'),
      comment: z.enum(['hasard', 'chacun', 'premier', 'dernier', 'precedent', 'choix']).default('hasard'),
    })
    .strict();
  const score = z
    .object({
      ...commun,
      type: z.literal('points'),
      qui: z.enum(['designe', 'gagnants', 'tous', 'premier', 'dernier']).default('designe'),
      operation: z.enum(['ajouter', 'retirer', 'doubler']).default('ajouter'),
      montant: points(100),
    })
    .strict();
  const annonce = z
    .object({
      ...commun,
      type: z.literal('annonce'),
      texte: texte(300, 'Écrivez l’annonce.'),
      duree: duree(3, 60, 8),
      rebours: z.boolean().default(false),
    })
    .strict();

  const etapes = z
    .array(z.discriminatedUnion('type', [question, ecrire, vote, roue, gage, joueur, score, annonce]))
    .max(ETAPES_MAX, `${ETAPES_MAX} étapes au plus.`);
  return z
    .object({
      v: z.literal(1),
      nom: z
        .string()
        .trim()
        .min(strict ? 2 : 0, 'Donnez un nom au jeu.')
        .max(40),
      description: z.string().trim().max(200).default(''),
      icone: z.string().trim().min(1).max(12).default('🎲'),
      mode: z.enum(MODES_SCENARIO).default('hybride'),
      /** Nombre de fois où toute la suite d’étapes est jouée. */
      tours: z.number().int().min(1).max(20).default(3),
      etapes,
    })
    .strict();
}

export const brouillonSchema = construire(false);

/** Un nombre écrit par un humain : « 12,5 » et « 1 200 » conviennent. Null si ce n’en est pas un. */
export function lireNombre(texte: string): number | null {
  const net = texte.replace(/[\s\u00a0\u202f]/g, '').replace(',', '.');
  return /^-?\d{1,12}(\.\d{1,6})?$/.test(net) ? Number(net) : null;
}

export const scenarioSchema = construire(true).superRefine((jeu, ctx) => {
  const refuser = (i: number, message: string) => ctx.addIssue({ code: 'custom', path: ['etapes', i], message });
  if (!jeu.etapes.some((e) => e.actif)) {
    ctx.addIssue({ code: 'custom', path: ['etapes'], message: 'Ajoutez au moins une étape.' });
  }
  if (new Set(jeu.etapes.map((e) => e.id)).size !== jeu.etapes.length) {
    ctx.addIssue({ code: 'custom', path: ['etapes'], message: 'Deux étapes portent le même identifiant.' });
  }
  jeu.etapes.forEach((e, i) => {
    if (!e.actif) return;
    if (e.type === 'question') {
      e.questions.forEach((q, n) => {
        const ou = e.questions.length > 1 ? `Question ${n + 1} : ` : '';
        if (e.forme === 'choix' && q.choix.length < 2) refuser(i, `${ou}proposez au moins deux choix.`);
        if (e.forme === 'choix' && q.bonne >= q.choix.length) refuser(i, `${ou}choisissez la bonne réponse.`);
        if (e.forme === 'ouinon' && q.bonne > 1) refuser(i, `${ou}la bonne réponse est oui ou non.`);
        if (e.forme === 'nombre' && q.reponse && lireNombre(q.reponse) === null)
          refuser(i, `${ou}la bonne réponse doit être un nombre.`);
      });
    }
    if (e.type === 'roue' && e.source === 'cases' && e.cases.filter((c) => c.actif).length < 2)
      refuser(i, 'La roue a besoin d’au moins deux cases actives.');
    if (e.type === 'vote' && e.cible === 'reponses') {
      const source = jeu.etapes
        .slice(0, i)
        .some((a) => a.actif && (a.type === 'texte' || (a.type === 'question' && a.forme === 'texte')));
      if (!source) refuser(i, 'Ce vote porte sur des textes : ajoutez avant lui une étape « Écrire ».');
    }
  });
});

export type Scenario = z.output<typeof scenarioSchema>;
export type Etape = Scenario['etapes'][number];
export type EtapeDe<T extends TypeEtape> = Extract<Etape, { type: T }>;

/** Fichier d’export : le scénario seul, sans rien sur son auteur. */
export const scenarioExportSchema = z.object({
  format: z.literal(SCENARIO_FORMAT),
  version: z.literal(1),
  jeu: brouillonSchema,
});

/** Ce qui manque pour jouer, avec l’étape concernée (null : le jeu entier). Liste vide : le jeu est prêt. */
export interface ManqueScenario {
  etape: number | null;
  message: string;
}
export function manquesScenario(jeu: unknown): ManqueScenario[] {
  const lu = scenarioSchema.safeParse(jeu);
  if (lu.success) return [];
  const vus = new Set<string>();
  return lu.error.issues.flatMap((issue) => {
    const etape = issue.path[0] === 'etapes' && typeof issue.path[1] === 'number' ? issue.path[1] : null;
    const cle = `${etape}:${issue.message}`;
    if (vus.has(cle)) return [];
    vus.add(cle);
    return [{ etape, message: issue.message }];
  });
}

/** Durée indicative, en minutes : sert à la fiche du jeu. */
export function dureeScenario(jeu: Scenario): number {
  const secondes: Record<TypeEtape, number> = {
    question: 30,
    texte: 60,
    vote: 30,
    roue: 15,
    gage: 50,
    joueur: 7,
    points: 7,
    annonce: 8,
  };
  const tour = jeu.etapes.filter((e) => e.actif).reduce((n, e) => n + secondes[e.type], 0);
  return Math.min(180, Math.max(1, Math.round((tour * jeu.tours) / 60)));
}

/** Jeu créé, tel que son auteur le voit dans « Mes jeux ». */
export interface JeuCree {
  id: string;
  /** Identifiant de la version d’essai, jouable sans publier. Null tant que le brouillon n’est pas prêt. */
  essai: string | null;
  /** Identifiant au catalogue, ou null s’il n’est pas publié. */
  publie: string | null;
  /** Numéro de la dernière publication (0 : jamais publié). */
  version: number;
  /** Vrai si le brouillon a changé depuis la publication. */
  aPublier: boolean;
  modifie: string;
  jeu: Scenario;
}
