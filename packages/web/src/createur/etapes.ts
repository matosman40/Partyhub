import { JETON_JOUEUR, type Etape, type EtapeDe, type Scenario, type TypeEtape } from '@partyhub/shared';

/** Ce que l’éditeur montre pour chaque action : icône, nom, explication et exemple. */
export const ACTIONS: Readonly<Record<TypeEtape, { icone: string; nom: string; aide: string; exemple: string }>> = {
  question: {
    icone: '🤔',
    nom: 'Question',
    aide: 'Tout le monde répond sur son téléphone.',
    exemple: 'Combien de dents a un requin ?',
  },
  texte: {
    icone: '✏️',
    nom: 'Écrire',
    aide: 'Chacun invente une phrase.',
    exemple: 'La pire excuse pour arriver en retard.',
  },
  vote: {
    icone: '👍',
    nom: 'Vote',
    aide: 'On vote pour un joueur, un texte, ou oui / non.',
    exemple: 'Qui survivrait le moins longtemps ?',
  },
  roue: { icone: '🎰', nom: 'Roue', aide: 'Le hasard décide.', exemple: 'La roue des gages.' },
  gage: {
    icone: '😈',
    nom: 'Gage',
    aide: 'Un défi à faire devant tout le monde.',
    exemple: 'Imiter son voisin pendant 30 secondes.',
  },
  joueur: { icone: '🎯', nom: 'Désigner', aide: 'Choisit qui va jouer.', exemple: 'Un joueur au hasard.' },
  points: { icone: '⭐', nom: 'Points', aide: 'Donne, retire ou double des points.', exemple: '+100 au dernier.' },
  annonce: {
    icone: '📣',
    nom: 'Annonce',
    aide: 'Un texte en grand sur la TV.',
    exemple: 'Tout le monde boit un verre d’eau !',
  },
};

export const nouvelId = (): string => Math.random().toString(36).slice(2, 10).padEnd(8, '0');

const COMMUN = { actif: true, si: 'toujours', suite: 'auto' } as const;

/** Étape neuve, avec des réglages qui marchent tels quels dès que le texte est rempli. */
export function nouvelleEtape(type: TypeEtape): Etape {
  const base = { ...COMMUN, id: nouvelId() };
  switch (type) {
    case 'question':
      return { ...base, type, forme: 'choix', questions: [nouvelleQuestion()], duree: 30, points: 100, anonyme: false };
    case 'texte':
      return { ...base, type, consignes: [], duree: 60, anonyme: true };
    case 'vote':
      return { ...base, type, consigne: '', cible: 'joueurs', duree: 30, anonyme: true, points: 50 };
    case 'roue':
      return {
        ...base,
        type,
        titre: 'La roue',
        source: 'cases',
        cases: [nouvelleCase(), nouvelleCase()],
        repetition: true,
      };
    case 'gage':
      return { ...base, type, gages: [], qui: 'designe', duree: 0, validation: 'groupe', points: 100 };
    case 'joueur':
      return { ...base, type, comment: 'hasard' };
    case 'points':
      return { ...base, type, qui: 'designe', operation: 'ajouter', montant: 100 };
    case 'annonce':
      return { ...base, type, texte: '', duree: 8, rebours: false };
  }
}
export const nouvelleQuestion = (
  forme: EtapeDe<'question'>['forme'] = 'choix',
): EtapeDe<'question'>['questions'][number] => ({
  texte: '',
  choix: forme === 'choix' ? ['', ''] : [],
  bonne: -1,
  reponse: '',
});
export const nouvelleCase = (texte = ''): EtapeDe<'roue'>['cases'][number] => ({
  texte,
  poids: 1,
  actif: true,
  points: 0,
  gage: false,
});
export const jeuVide = (): Scenario => ({
  v: 1,
  nom: '',
  description: '',
  icone: '🎲',
  mode: 'hybride',
  tours: 3,
  etapes: [],
});

const combien = (n: number, un: string, des: string) => (n === 0 ? `Aucun ${un}` : n === 1 ? `1 ${un}` : `${n} ${des}`);
export const QUI_JOUEUR: Readonly<Record<EtapeDe<'joueur'>['comment'], string>> = {
  hasard: 'Au hasard',
  chacun: 'Chacun son tour',
  premier: 'Le premier au score',
  dernier: 'Le dernier au score',
  precedent: 'Le joueur d’avant',
  choix: 'Le groupe choisit',
};
export const QUI_GAGE: Readonly<Record<EtapeDe<'gage'>['qui'], string>> = {
  designe: 'Le joueur désigné',
  hasard: 'Un joueur au hasard',
  tous: 'Tout le monde',
};
export const QUI_POINTS: Readonly<Record<EtapeDe<'points'>['qui'], string>> = {
  designe: 'Le joueur désigné',
  gagnants: 'Les derniers gagnants',
  tous: 'Tout le monde',
  premier: 'Le premier au score',
  dernier: 'Le dernier au score',
};

/** Ligne de résumé d’une étape repliée. */
export function resume(e: Etape): string {
  switch (e.type) {
    case 'question':
      return e.questions.length === 1 && e.questions[0]!.texte
        ? e.questions[0]!.texte
        : combien(e.questions.length, 'question', 'questions').replace('Aucun q', 'Aucune q');
    case 'texte':
      return e.consignes.length === 1 ? e.consignes[0]! : combien(e.consignes.length, 'sujet', 'sujets');
    case 'vote':
      return e.consigne || 'À compléter';
    case 'roue':
      return e.source === 'joueurs'
        ? `${e.titre} : les joueurs`
        : `${e.titre} : ${combien(e.cases.length, 'case', 'cases')}`;
    case 'gage':
      return `${e.gages.length === 1 ? e.gages[0]! : combien(e.gages.length, 'gage', 'gages')}. ${QUI_GAGE[e.qui]}.`;
    case 'joueur':
      return QUI_JOUEUR[e.comment];
    case 'points':
      return `${QUI_POINTS[e.qui]} : ${e.operation === 'doubler' ? 'points doublés' : `${e.operation === 'ajouter' ? '+' : '−'}${e.montant}`}`;
    case 'annonce':
      return e.texte || 'À compléter';
  }
}

/** Échange une étape avec sa voisine, ou la dépose ailleurs. */
export function deplacer<T>(liste: readonly T[], de: number, vers: number): T[] {
  if (de === vers || de < 0 || vers < 0 || de >= liste.length || vers >= liste.length) return [...liste];
  const suite = [...liste];
  const [pris] = suite.splice(de, 1);
  suite.splice(vers, 0, pris!);
  return suite;
}

/** Une ligne par élément : on colle une liste d’un coup. */
export const enLignes = (texte: string, max: number): string[] =>
  texte
    .split('\n')
    .map((l) => l.trim().slice(0, 200))
    .filter((l) => l !== '')
    .slice(0, max);

/** Nom du fichier d’export : lettres et chiffres seulement. */
export function nomDeFichier(nom: string): string {
  const net = nom
    .normalize('NFD')
    .replace(/\p{M}+/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return `${net || 'mon-jeu'}.partyhub.json`;
}

export { JETON_JOUEUR };
