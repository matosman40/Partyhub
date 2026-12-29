import { VRAIS_BRUITS } from './annonces.js';

/** Sons que le serveur sait trouver, avec leur nom français et la recherche en anglais. */
export const AUTRES_BRUITS: Readonly<Record<string, string>> = {
  'Un rire diabolique': 'evil laugh',
  'Un âne': 'donkey bray',
  'Un ours': 'bear growl',
  'Un canard en plastique': 'rubber duck squeak',
  'Du slime qu’on malaxe': 'slime squish',
  'Du caoutchouc qu’on frotte': 'rubber squeak',
  'Un plongeon dans l’eau': 'water splash',
  'Une fermeture éclair': 'zipper',
  'Une machine à écrire': 'typewriter',
  'Un klaxon': 'car horn',
  'Du verre qui se brise': 'glass break',
  'Des pas dans un couloir': 'footsteps hallway',
  'Quelqu’un qui frappe à la porte': 'door knock',
  'Un battement de cœur': 'heartbeat',
  'Un vaisseau spatial': 'spaceship',
  'Une foule qui applaudit': 'applause',
  'Une foule qui hue': 'crowd boo',
  'Un mixeur': 'blender',
};
export const TOUS_LES_BRUITS: Readonly<Record<string, string>> = { ...VRAIS_BRUITS, ...AUTRES_BRUITS };

/** Familles, pour l’épreuve de l’intrus : trois sons d’une famille, un d’ailleurs. */
export const FAMILLES: Readonly<Record<string, readonly string[]>> = {
  animaux: [
    'Un canard',
    'Un cochon',
    'Une vache',
    'Un mouton',
    'Un coq',
    'Une grenouille',
    'Un chat en colère',
    'Un âne',
    'Un ours',
    'Un loup',
    'Un chien qui aboie',
    'Un éléphant',
    'Une poule',
    'Un cheval',
  ],
  humains: [
    'Un ronfleur',
    'Un éternuement',
    'Un pet',
    'Un rire diabolique',
    'Quelqu’un qui vomit',
    'Un cri de peur',
    'Un bébé qui pleure',
    'Un fou rire',
    'Une foule qui applaudit',
  ],
  machines: [
    'Une tronçonneuse',
    'Un vieux modem',
    'Un aspirateur',
    'Un hélicoptère',
    'Une moto',
    'La roulette du dentiste',
    'Un sèche-cheveux',
    'Une perceuse',
    'Un klaxon',
    'Un mixeur',
    'Une machine à écrire',
  ],
  maison: [
    'Une chasse d’eau',
    'Une porte qui grince',
    'Un canard en plastique',
    'Du slime qu’on malaxe',
    'Du caoutchouc qu’on frotte',
    'Une fermeture éclair',
    'Du verre qui se brise',
    'Un bouchon de champagne',
    'Du pop-corn',
  ],
};
export const familleDe = (nom: string): string | null =>
  Object.keys(FAMILLES).find((f) => FAMILLES[f]!.includes(nom)) ?? null;
