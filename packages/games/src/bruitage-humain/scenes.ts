/**
 * Scènes à reproduire à la bouche. `video` et `son` sont les recherches envoyées à Klipy et à Freesound, en anglais.
 * `proche` réunit des scènes qui se ressemblent à l’oreille : elles servent de pièges.
 */
export interface SceneBruit {
  id: string;
  nom: string;
  e: string;
  proche: 'route' | 'ciel' | 'horreur' | 'bete' | 'eau' | 'corps' | 'foule' | 'maison';
  video: string;
  son: string;
}

const s = (
  id: string,
  nom: string,
  e: string,
  proche: SceneBruit['proche'],
  video: string,
  son: string,
): SceneBruit => ({ id, nom, e, proche, video, son });

export const SCENES_BRUIT: readonly SceneBruit[] = [
  s('accident', 'Un accident de voiture', '🚗', 'route', 'car crash', 'car crash'),
  s('formule1', 'Un départ de Formule 1', '🏎️', 'route', 'formula one race', 'formula 1 pass by'),
  s('bouchon', 'Un embouteillage qui s’énerve', '🚦', 'route', 'traffic jam angry', 'traffic jam horns'),
  s('panne', 'Une vieille voiture qui refuse de démarrer', '🔧', 'route', 'car wont start', 'car engine fail start'),
  s('poursuite', 'Une course-poursuite avec la police', '🚓', 'route', 'police chase', 'police siren chase'),
  s('train', 'Un train à vapeur qui part', '🚂', 'route', 'steam train', 'steam train'),
  s('tondeuse', 'Une tondeuse qui avale un caillou', '🚜', 'route', 'lawn mower fail', 'lawn mower'),
  s('fusee', 'Un décollage de fusée', '🚀', 'ciel', 'rocket launch', 'rocket launch'),
  s('avion', 'Un avion pris dans les turbulences', '✈️', 'ciel', 'airplane turbulence', 'airplane cabin turbulence'),
  s('helico', 'Un hélicoptère qui se pose', '🚁', 'ciel', 'helicopter landing', 'helicopter'),
  s('ovni', 'Un enlèvement par des extraterrestres', '🛸', 'ciel', 'alien abduction', 'ufo'),
  s('feu', 'Un feu d’artifice raté', '🎆', 'ciel', 'fireworks fail', 'fireworks'),
  s('orage', 'Un orage qui tombe sur la maison', '⛈️', 'ciel', 'thunderstorm lightning', 'thunderstorm'),
  s('robots', 'Une bataille de robots', '🤖', 'ciel', 'robot fight', 'robot'),
  s('zombies', 'Une invasion de zombies', '🧟', 'horreur', 'zombie attack', 'zombie'),
  s('fantome', 'Une maison hantée', '👻', 'horreur', 'haunted house', 'haunted house'),
  s('dentiste', 'Une visite chez le dentiste', '🦷', 'horreur', 'dentist drill', 'dentist drill'),
  s('loupgarou', 'Une transformation en loup-garou', '🐺', 'horreur', 'werewolf transformation', 'werewolf'),
  s('tronconneuse', 'Un tueur avec une tronçonneuse', '🪚', 'horreur', 'chainsaw horror', 'chainsaw'),
  s('exorcisme', 'Un exorcisme', '😈', 'horreur', 'exorcism', 'demon voice'),
  s('dinosaure', 'Un dinosaure affamé', '🦖', 'bete', 't-rex roar', 'dinosaur roar'),
  s('moustique', 'Un moustique, la nuit', '🦟', 'bete', 'mosquito annoying', 'mosquito'),
  s('chats', 'Une bagarre de chats', '🐈', 'bete', 'cat fight', 'cat fight'),
  s('basse-cour', 'La panique au poulailler', '🐔', 'bete', 'chickens running', 'chicken coop'),
  s('singes', 'Des singes qui se disputent une banane', '🐒', 'bete', 'monkey fighting banana', 'monkeys screaming'),
  s('cheval', 'Un cheval lancé au galop', '🐎', 'bete', 'horse galloping', 'horse gallop'),
  s('ane', 'Un âne qui tombe amoureux', '🫏', 'bete', 'donkey funny', 'donkey bray'),
  s('titanic', 'Le naufrage du Titanic', '🚢', 'eau', 'ship sinking', 'ship sinking'),
  s('requin', 'Une attaque de requin', '🦈', 'eau', 'shark attack', 'underwater splash scream'),
  s('toilettes', 'Des toilettes bouchées', '🚽', 'eau', 'toilet overflow', 'toilet flush'),
  s('plongeon', 'Un plat à la piscine', '🏊', 'eau', 'belly flop', 'belly flop splash'),
  s('robinet', 'Un robinet qui goutte à trois heures du matin', '🚰', 'eau', 'dripping faucet', 'dripping tap'),
  s('indigestion', 'Une indigestion de raclette', '🧀', 'corps', 'stomach ache', 'stomach rumble'),
  s('ronfleur', 'Un ronfleur qui s’étouffe', '😴', 'corps', 'snoring loud', 'snoring'),
  s('accouchement', 'Un accouchement un peu long', '👶', 'corps', 'giving birth funny', 'woman screaming push'),
  s('vomi', 'Un lendemain de fête difficile', '🤮', 'corps', 'hangover sick', 'vomiting'),
  s('piment', 'Quelqu’un qui avale un piment', '🌶️', 'corps', 'eating hot pepper', 'man coughing'),
  s('sport', 'Une première séance de sport', '🏋️', 'corps', 'gym fail', 'weight lifting grunt'),
  s('but', 'Un but à la dernière minute', '⚽', 'foule', 'soccer goal celebration', 'stadium goal crowd'),
  s('opera', 'Une chanteuse d’opéra qui se trompe', '🎭', 'foule', 'opera singer', 'opera singer'),
  s('boxe', 'Un combat de boxe', '🥊', 'foule', 'boxing knockout', 'boxing match'),
  s('mariage', 'Un mariage qui finit en bagarre', '💒', 'foule', 'wedding fight', 'crowd fight'),
  s('metal', 'Un concert de métal', '🤘', 'foule', 'heavy metal concert', 'death metal growl'),
  s('western', 'Un duel de western', '🤠', 'foule', 'western duel', 'gun duel western'),
  s('mixeur', 'Un mixeur sans son couvercle', '🥤', 'maison', 'blender explosion', 'blender'),
  s('aspirateur', 'Un aspirateur qui avale une chaussette', '🧦', 'maison', 'vacuum cleaner funny', 'vacuum cleaner'),
  s('armoire', 'Un meuble en kit qui s’effondre', '🪑', 'maison', 'furniture collapse', 'furniture falling'),
  s('perceuse', 'Le voisin qui perce un dimanche matin', '🔨', 'maison', 'drilling wall annoying', 'drill wall'),
  s('popcorn', 'Du pop-corn qui explose', '🍿', 'maison', 'popcorn popping', 'popcorn popping'),
  s('reveil', 'Un réveil que l’on jette par la fenêtre', '⏰', 'maison', 'alarm clock smash', 'alarm clock'),
];

/** Scènes qui ont leur propre dessin (`public/scenes-bruit`). Les autres gardent leur emoji. */
export const SCENES_DESSINEES: ReadonlySet<string> = new Set([
  'accident',
  'accouchement',
  'ane',
  'armoire',
  'avion',
  'bouchon',
  'boxe',
  'but',
  'chats',
  'cheval',
  'dentiste',
  'feu',
  'formule1',
  'fusee',
  'helico',
  'loupgarou',
  'mariage',
  'metal',
  'mixeur',
  'moustique',
  'orage',
  'ovni',
  'panne',
  'plongeon',
  'poursuite',
  'requin',
  'robinet',
  'robots',
  'ronfleur',
  'sport',
  'titanic',
  'tondeuse',
  'train',
  'tronconneuse',
  'western',
  'zombies',
]);

/** Adresse du dessin d’une scène, ou null. */
export const dessinDe = (id: string): string | null => (SCENES_DESSINEES.has(id) ? `/scenes-bruit/${id}.webp` : null);
