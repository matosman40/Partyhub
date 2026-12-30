/**
 * Fonds illustrés (images WebP 16:9 servies par l'application, dossier public/game-backgrounds) et images des
 * menus (public/menus). Un jeu absent de la liste garde sa scène dessinée : les jeux ajoutés plus tard n'ont pas
 * de fond, et l'écran reste correct sans.
 */

const GAMES_WITH_BACKGROUND: ReadonlySet<string> = new Set([
  'association',
  'aventure-ia',
  'banquise',
  'bombes-party',
  'boum',
  'cartes-coco',
  'cartes-couleurs',
  'essai-appareils',
  'funambule',
  'gags-en-rafale',
  'humour-noir',
  'imite-moi',
  'imposteur',
  'karaoke',
  'loups-village',
  'micro-defis',
  'derniere-tournee',
  'zero-dignite',
  'sur-le-front',
  'patate-chaude',
  'ethylotest',
  'cave-odile',
  'doublage',
  'faux-sous-titres',
  'vo-massacree',
  'phrase-qui-tue',
  'bluff-collectif',
  'bruitage-humain',
  'nimporte-quoi',
  'grand-doublage',
  'qui-suis-je-cinema',
  'enquete-impossible',
  'sons-impossibles',
  'cinema-interactif',
  'realisateur-fou',
  'outils',
  'telephone-dessine',
  'dessinateur-bourre',
  'bruitages',
  'vrai-ou-mytho',
  'trois-manches',
  'photo-impossible',
  'grand-sondage',
  'cerveau-collectif',
  'defi-synchronise',
  'mort-de-rire',
  'mots-croises',
  'phrases-trous',
  'plus-ou-moins',
  'plutot-qui',
  'poker-texas',
  'president',
  'promoteur',
  'quiz-party',
  'rami-51',
  'reflexe',
  'sauteurs',
  'solitaire',
  'sudoku',
  'taquin',
  'tarot',
]);

/** Fonds peints jusqu’aux bords, au centre déjà sombre : un voile plus léger suffit. */
const FONDS_ILLUSTRES: ReadonlySet<string> = new Set([
  'bombes-party',
  'imposteur',
  'cartes-coco',
  'derniere-tournee',
  'doublage',
  'faux-sous-titres',
  'vo-massacree',
  'phrase-qui-tue',
  'bluff-collectif',
  'bruitage-humain',
  'nimporte-quoi',
  'grand-doublage',
  'qui-suis-je-cinema',
  'enquete-impossible',
  'sons-impossibles',
  'cinema-interactif',
  'realisateur-fou',
  'outils',
  'telephone-dessine',
  'dessinateur-bourre',
  'bruitages',
  'vrai-ou-mytho',
  'trois-manches',
  'photo-impossible',
  'grand-sondage',
  'cerveau-collectif',
  'defi-synchronise',
  'ethylotest',
  'humour-noir',
  'karaoke',
  'mort-de-rire',
  'patate-chaude',
  'plutot-qui',
  'quiz-party',
  'sur-le-front',
  'zero-dignite',
]);

export function fondIllustre(gameId: string): boolean {
  return FONDS_ILLUSTRES.has(gameId);
}

export type MenuImage =
  | 'accueil'
  | 'salon'
  | 'rejoindre-telephone'
  | 'victoire'
  | 'egalite'
  | 'fin-de-partie'
  | 'bandeau-catalogue'
  | 'grand-bordel';

export function menuImageUrl(name: MenuImage): string {
  return `/menus/${name}.webp`;
}

/** Adresse du fond d'un jeu, ou null s'il n'en a pas. */
export function gameBackgroundUrl(gameId: string): string | null {
  return GAMES_WITH_BACKGROUND.has(gameId) ? `/game-backgrounds/${gameId}.webp` : null;
}

/** Décors de la cave d’Odile : un lieu par énigme. */
const LIEUX_CAVE: ReadonlySet<string> = new Set([
  'intro',
  'noir',
  'bougies',
  'gardien',
  'offrandes',
  'coffre',
  'porte',
  'gagne',
  'perdu',
]);

/** Décor propre à l’étape en cours, pour les jeux qui changent de lieu. Null : le fond habituel. */
export function decorEtapeUrl(gameId: string, publicState: unknown): string | null {
  if (gameId !== 'cave-odile') return null;
  const etat = publicState as { phase?: string; enigme?: string; final?: { gagne: boolean } | null } | null;
  if (!etat?.phase || etat.phase === 'ready') return null;
  const lieu =
    etat.phase === 'intro' ? 'intro' : etat.final ? (etat.final.gagne ? 'gagne' : 'perdu') : (etat.enigme ?? '');
  return LIEUX_CAVE.has(lieu) ? `/cave-odile/${lieu}.webp` : null;
}
