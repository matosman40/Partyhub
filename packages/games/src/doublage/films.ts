/**
 * Films lus sur Wikimedia Commons, tous libres de droits aux États-Unis (domaine public) ou sous licence libre. Leurs
 * sous-titres anglais donnent les minutages. Rien n’est copié dans PartyHub.
 */
const COMMONS = 'https://upload.wikimedia.org/wikipedia/commons/transcoded';

/** Type d’extrait, au choix dans les réglages. */
export const GENRES = ['film', 'animation', 'tv'] as const;
export type Genre = (typeof GENRES)[number];

/** `cle` : dossier de Commons, les premiers caractères de l’empreinte MD5 du nom de fichier. */
function film(titre: string, annee: number, cle: string, fichier: string, genre: Genre = 'film', decoupe = true) {
  const nom = encodeURIComponent(fichier).replaceAll('(', '%28').replaceAll(')', '%29');
  return {
    titre,
    annee,
    genre,
    /** Faux : sous-titres trop brouillons pour en tirer d’autres scènes. */
    decoupe,
    url: `${COMMONS}/${cle[0]}/${cle}/${nom}/${nom}.480p.vp9.webm`,
    sousTitres: `https://commons.wikimedia.org/w/index.php?title=TimedText:${nom}.en.srt&action=raw`,
  };
}

export const FILMS = {
  boutique: film(
    'La Petite Boutique des horreurs',
    1960,
    '20',
    'The_Little_Shop_of_Horrors_(1960)_by_Roger_Corman.webm',
  ),
  morts: film('La Nuit des morts-vivants', 1968, '24', 'Night_of_the_Living_Dead_(1968).webm'),
  vendredi: film('La Dame du vendredi', 1940, 'fb', 'His_Girl_Friday_(1940).webm'),
  charade: film('Charade', 1963, 'dc', 'Charade_(1963).webm'),
  terreur: film('L’Halluciné', 1963, 'e7', 'The_Terror_(1963).webm'),
  dernier: film('Je suis une légende', 1964, '69', 'LAST_MAN_ON_EARTH_with_Vincent_Price_1964_HD_-_CC_available.webm'),
  acier: film('Tears of Steel', 2012, 'cb', 'Tears_of_Steel_1080p.webm'),
  lutins: film('Sprite Fright', 2021, '76', 'Sprite_Fright_-_Blender_Open_Movie-full_movie.webm', 'animation'),
  morevna: film('Morevna, épisode 3', 2018, 'a7', 'Morevna_Episode_3.0.2_(English).webm', 'animation'),
  potion: film(
    'Pepper & Carrot : le concours de potions',
    2017,
    '79',
    'Morevna_Project_-_Pepper&Carrot_(animated_comic)_-_Episode_6_-_The_Potion_Contest.webm',
    'animation',
  ),
  dover: film('The Dover Boys', 1942, 'eb', 'The_Dover_Boys_at_Pimento_University_(1942).webm', 'animation', false),
  cafe: film('Publicités Wilkins', 1957, '59', 'All_The_Best_Wilkins_And_Wontkins_Commercials.webm', 'tv', false),
  epicerie: film('Publicité Folger’s', 1965, 'd8', 'Folgers_commercial.ogv', 'tv', false),
  chips: film('Publicité Munchos', 1969, '7b', 'Vintage_Jim_Henson_Commercials_-_Munchos.webm', 'tv', false),
  pubs: film(
    'Analyser la publicité',
    1973,
    'cf',
    'Analyzing_Advertising_(1973)_by_Centron_Educational.webm',
    'tv',
    false,
  ),
} as const;
export type FilmId = keyof typeof FILMS;
export const FILM_IDS = Object.keys(FILMS) as FilmId[];

/** Fonds sonores du rejeu, fabriqués par scripts/ambiances.py. */
export const FONDS = [
  'suspense',
  'slow',
  'western',
  'orgue',
  'ascenseur',
  'tango',
  'espion',
  'melo',
  'martiens',
  'cirque',
] as const;
export type Fond = (typeof FONDS)[number];
