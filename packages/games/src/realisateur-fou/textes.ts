/** Films que tout le monde connaît, quand TMDB n’est pas disponible. */
export const FILMS = `Titanic
Le Dîner de cons
Les Dents de la mer
Le Grand Bleu
Bienvenue chez les Ch’tis
Jurassic Park
Le Père Noël est une ordure
Le Silence des agneaux
La Grande Vadrouille
Intouchables
Matrix
Gladiator
Le Cinquième Élément
Psychose
Le Fabuleux Destin d’Amélie Poulain
Les Visiteurs
Alien
Rocky
Pretty Woman
Le Parrain
Dirty Dancing
Les Bronzés font du ski
Avatar
Shining
Sixième Sens
Forrest Gump
La Cité de la peur
Camping
L’Exorciste
Les Choristes`.split('\n');

export const MISSIONS = {
  titre: {
    nom: 'Le titre',
    consigne: 'Détournez le titre du film.',
    max: 50,
    idees: `Mon curé chez les zombies
Les Dents de ma mère
Le Dîner de cendres
Titanic 2 : il flotte presque
Pour une poignée de chips
Le Silence des anneaux de courgette
Il était une fois dans la salle de bains
Le Seigneur des agios
Sans permis de vivre
La Belle et le Clochard fiscal
Mission : remboursable
Les Tontons fossoyeurs`,
  },
  genre: {
    nom: 'Le genre',
    consigne: 'Inventez un genre de film improbable. « Une comédie musicale en maison de retraite », par exemple.',
    max: 70,
    idees: `Une comédie romantique à la morgue
Un western chez le notaire
Un film catastrophe entièrement filmé dans un ascenseur
Un drame historique avec des marionnettes en jambon
Un documentaire animalier sur les beaux-frères
Une comédie musicale en garde à vue
Un film d’horreur pour toute la famille, surtout tonton
Un thriller politique au rayon surgelés
Un film de guerre entre voisins
Un péplum en trottinette`,
  },
  heros: {
    nom: 'Le héros',
    consigne: 'Qui est le personnage principal ? Un métier, un défaut, un secret.',
    max: 80,
    idees: `Bernard, croque-mort allergique au silence
Une nonne recherchée dans trois pays
Un dentiste qui s’évanouit à la vue des dents
Un pigeon divorcé qui repart de zéro
Mamie Josette, ex-tueuse à gages, actuelle tricoteuse
Un pilote de ligne qui a le vertige
Un influenceur sans téléphone
Un vampire végétarien en couple avec une bouchère
Un moniteur d’auto-école déjà mort une fois
Kevin, stagiaire, seul espoir de l’humanité`,
  },
  mechant: {
    nom: 'Le méchant',
    consigne: 'Qui veut leur perte ? Et pourquoi c’est pathétique ?',
    max: 80,
    idees: `Un contrôleur fiscal qui n’a jamais été aimé
Le fantôme d’un poney très rancunier
Une belle-mère immortelle
Un clown licencié par ses propres enfants
Une secte d’amateurs de raclette
Le jumeau maléfique, mais en plus sympa
Un mime qui parle trop
Un chirurgien payé au kilo
Une trottinette électrique devenue consciente
Le syndic de copropriété`,
  },
  fin: {
    nom: 'La scène finale',
    consigne: 'Racontez la dernière image du film.',
    max: 110,
    idees: `Tout le monde meurt, sauf le chien, qui hérite
Ils s’embrassent, puis l’hélicoptère atterrit exactement là
On découvre que tout se passait dans un rayon de supermarché
Le méchant gagne, mais il a très mal au dos
Un mariage, un enterrement, le même gâteau
Il ouvre enfin la lettre : c’est une publicité pour des volets
Ils partent vers le soleil couchant et s’écrasent dessus
Le héros se réveille. Pas les autres
On comprend que le cercueil était vide depuis le début, et loué
Ils sauvent le monde et ratent le dernier bus`,
  },
} as const;
export type Mission = keyof typeof MISSIONS;
export const ORDRE_MISSIONS = ['genre', 'heros', 'mechant', 'fin', 'titre'] as const satisfies readonly Mission[];

/** Phrases du narrateur : une par plan de la bande-annonce. {x} est le texte du joueur. */
export const NARRATEUR: Readonly<Record<Mission, readonly string[]>> = {
  genre: [
    'Par ceux qui n’ont rien compris au film original : {x}.',
    'Cette année, le cinéma touche le fond. {x}.',
    'Vous n’aviez rien demandé. Le voici quand même. {x}.',
  ],
  heros: [
    'Un seul être peut nous sauver : {x}.',
    'Rien ne prédestinait ce héros à quoi que ce soit : {x}.',
    'Dans le rôle principal, parce que personne d’autre n’était libre : {x}.',
  ],
  mechant: [
    'Mais dans l’ombre, quelqu’un attend son heure : {x}.',
    'Face au danger, un seul visage : {x}.',
    'Jusqu’au jour où tout bascule, à cause de : {x}.',
  ],
  fin: [
    'Attention, on vous raconte la fin : {x}.',
    'La scène dont tout le monde demandera le remboursement : {x}.',
    'Un final qui a fait pleurer le comptable : {x}.',
  ],
  titre: [
    '{x}. Bientôt au cinéma. Bientôt retiré du cinéma.',
    '{x}. Interdit aux moins de douze neurones.',
    '{x}. Au cinéma mercredi. En procès jeudi.',
  ],
};
export const BRUITS_PLANS: Readonly<Record<Mission, readonly string[]>> = {
  genre: ['L’orage', 'Une cloche', 'Une porte qui grince'],
  heros: ['Un cheval', 'Un canard en plastique', 'Une moto', 'Un ronfleur'],
  mechant: ['Un rire diabolique', 'Une tronçonneuse', 'Un ours', 'Un chat en colère'],
  fin: ['Une explosion', 'Du verre qui se brise', 'Une chasse d’eau', 'Un pet'],
  titre: ['Une foule qui applaudit', 'Une foule qui hue', 'Un âne'],
};
export const AMBIANCES = ['western', 'melo', 'suspense', 'espion', 'orgue', 'cirque'] as const;
