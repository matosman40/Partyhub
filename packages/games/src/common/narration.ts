/** Vitesse d’affichage d’un texte narré : celle d’une voix posée. */
export const LETTRES_PAR_SECONDE = 15;
/** Durée à prévoir pour une narration, côté serveur comme côté écran. */
export const dureeNarration = (texte: string): number => Math.round(1800 + (texte.length / LETTRES_PAR_SECONDE) * 1000);
