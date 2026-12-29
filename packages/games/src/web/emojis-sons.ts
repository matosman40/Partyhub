import { BRUITS } from '../bruitages/textes.js';

const AUTRES: Readonly<Record<string, string>> = {
  'Un rire diabolique': '😈',
  'Un âne': '🫏',
  'Un ours': '🐻',
  'Un canard en plastique': '🦆',
  'Du slime qu’on malaxe': '🟢',
  'Du caoutchouc qu’on frotte': '🎈',
  'Un plongeon dans l’eau': '🏊',
  'Une fermeture éclair': '🤐',
  'Une machine à écrire': '⌨️',
  'Un klaxon': '🚗',
  'Du verre qui se brise': '🥂',
  'Des pas dans un couloir': '👣',
  'Quelqu’un qui frappe à la porte': '🚪',
  'Un battement de cœur': '💓',
  'Un vaisseau spatial': '🛸',
  'Une foule qui applaudit': '👏',
  'Une foule qui hue': '👎',
  'Un mixeur': '🥤',
};
const E = new Map(BRUITS.map((b) => [b.nom, b.e]));
/** Emoji d’un son, d’après son nom français. */
export const emojiSon = (nom: string): string => AUTRES[nom] ?? E.get(nom) ?? '🔊';
