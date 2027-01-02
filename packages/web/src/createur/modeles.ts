import type { Etape, Scenario, TypeEtape } from '@partyhub/shared';
import { jeuVide, nouvelleCase, nouvelleEtape, nouvelleQuestion } from './etapes.js';

/** Jeux prêts à jouer, à personnaliser. Chaque appel donne une copie neuve. */
export interface Modele {
  id: string;
  icone: string;
  nom: string;
  description: string;
  creer: () => Scenario;
}

function etape<T extends TypeEtape>(type: T, reglages: Partial<Extract<Etape, { type: T }>>): Etape {
  return { ...nouvelleEtape(type), ...reglages } as Etape;
}
const jeu = (m: Omit<Modele, 'creer'>, tours: number, etapes: () => Etape[]): Modele => ({
  ...m,
  creer: () => ({ ...jeuVide(), nom: m.nom, description: m.description, icone: m.icone, tours, etapes: etapes() }),
});
const choix = (texte: string, liste: string[], bonne: number) => ({
  ...nouvelleQuestion(),
  texte,
  choix: liste,
  bonne,
});
const gageRoue = (texte: string, points = 100) => ({ ...nouvelleCase(texte), gage: true, points });

export const MODELES: readonly Modele[] = [
  jeu(
    {
      id: 'amis',
      icone: '🍻',
      nom: 'Soirée entre amis',
      description: 'Des votes qui fâchent, des excuses bidon et un gage pour l’élu.',
    },
    4,
    () => [
      etape('texte', {
        consignes: [
          'La pire excuse pour quitter une soirée à 21 h.',
          'Ce que votre ex dirait de vous à un futur employeur.',
          'Le message à ne jamais envoyer à sa belle-mère.',
          'Le slogan honnête de votre vie amoureuse.',
          'La phrase qui ruine un enterrement.',
        ],
      }),
      etape('vote', { consigne: 'La meilleure réponse ?', cible: 'reponses' }),
      etape('vote', { consigne: 'Qui finira la soirée le plus mal ?', cible: 'joueurs', points: 0 }),
      etape('gage', {
        gages: [
          'Racontez votre pire rendez-vous en une minute.',
          'Montrez la dernière photo de votre téléphone.',
          'Appelez quelqu’un et chantez-lui « Joyeux anniversaire ».',
          'Parlez comme un présentateur du journal jusqu’au prochain tour.',
        ],
      }),
    ],
  ),
  jeu(
    { id: 'roue', icone: '🎰', nom: 'La roue des gages', description: 'Chacun son tour, la roue décide du châtiment.' },
    8,
    () => [
      etape('joueur', { comment: 'chacun' }),
      etape('roue', {
        titre: 'Que va subir {joueur} ?',
        cases: [
          gageRoue('Imiter un animal'),
          gageRoue('Dix squats en chantant'),
          gageRoue('Un compliment à chacun'),
          gageRoue('Danser sans musique', 150),
          gageRoue('Lire son dernier SMS', 200),
          { ...nouvelleCase('Jackpot'), points: 200 },
          { ...nouvelleCase('Banqueroute'), points: -200 },
          nouvelleCase('Rien, petit veinard'),
        ],
      }),
    ],
  ),
  jeu(
    {
      id: 'quiz',
      icone: '🤯',
      nom: 'Quiz délirant',
      description: 'De vraies questions idiotes. Ceux qui ratent passent à la roue.',
    },
    5,
    () => [
      etape('joueur', { comment: 'chacun' }),
      etape('question', {
        questions: [
          choix('Quelle est la couleur du sang d’une pieuvre ?', ['Rouge', 'Bleu', 'Vert', 'Transparent'], 1),
          choix('Combien de cœurs a une pieuvre ?', ['Un', 'Deux', 'Trois', 'Huit'], 2),
          choix('De quelle couleur est la boîte noire d’un avion ?', ['Noire', 'Orange', 'Grise', 'Bleue'], 1),
          choix(
            'Quel animal fait des crottes en forme de cube ?',
            ['Le wombat', 'Le lama', 'Le castor', 'Le panda'],
            0,
          ),
          choix(
            'Quel fruit est, pour un botaniste, une baie ?',
            ['La fraise', 'La framboise', 'La banane', 'La mûre'],
            2,
          ),
        ],
      }),
      etape('roue', {
        si: 'rate',
        titre: '{joueur} s’est trompé !',
        cases: [
          gageRoue('Crier « je suis nul » par la fenêtre'),
          gageRoue('Faire la statue jusqu’au prochain tour'),
          { ...nouvelleCase('Moins 50'), points: -50 },
          nouvelleCase('Grâce présidentielle'),
        ],
      }),
    ],
  ),
  jeu(
    { id: 'noir', icone: '💀', nom: 'Soirée humour noir', description: 'Écrivez le pire, votez pour le meilleur.' },
    6,
    () => [
      etape('texte', {
        consignes: [
          'L’épitaphe de {joueur}, en une ligne.',
          'La pire chose à dire à un chirurgien juste avant l’opération.',
          'Le nom d’une entreprise de pompes funèbres low cost.',
          'Ce que pense vraiment le chat de la famille.',
          'La dernière phrase d’un testament qui brouille tout le monde.',
          'Le pire cadeau pour un départ en maison de retraite.',
        ],
      }),
      etape('vote', { consigne: 'La plus horrible, donc la meilleure ?', cible: 'reponses', points: 100 }),
    ],
  ),
  jeu(
    { id: 'verite', icone: '😇', nom: 'Action ou vérité', description: 'Un joueur, une roue, et le groupe qui juge.' },
    8,
    () => [
      etape('joueur', { comment: 'chacun' }),
      etape('roue', {
        titre: 'Action ou vérité, {joueur} ?',
        cases: [
          gageRoue('Vérité : votre pire mensonge'),
          gageRoue('Vérité : votre plus grande honte'),
          gageRoue('Vérité : qui ici vous agace ?'),
          gageRoue('Action : un selfie ridicule'),
          gageRoue('Action : parler en chantant'),
          gageRoue('Action : imiter son voisin'),
        ],
        repetition: false,
      }),
    ],
  ),
  jeu(
    {
      id: 'impro',
      icone: '🎭',
      nom: 'Soirée improvisation',
      description: 'Une scène à jouer, un chrono, et un vote sans pitié.',
    },
    6,
    () => [
      etape('joueur', { comment: 'chacun' }),
      etape('gage', {
        gages: [
          '{joueur} vend une brosse à dents usagée.',
          '{joueur} annonce la météo de l’enfer.',
          '{joueur} rompt avec son grille-pain.',
          '{joueur} explique à la police pourquoi il y a une chèvre.',
          '{joueur} fait le discours d’un mariage où il s’est trompé de salle.',
          '{joueur} commente un match de sieste.',
        ],
        duree: 45,
        validation: 'vote',
        points: 150,
      }),
    ],
  ),
];
