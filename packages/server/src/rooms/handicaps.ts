/**
 * Handicaps évolutifs, le fil rouge du mode Soirée : après chaque jeu, le perdant en tire un, qu’il garde jusqu’à la
 * fin de la soirée. Rien de douloureux, rien d’humiliant pour de vrai, et rien qui oblige à boire.
 */
export const HANDICAPS: readonly string[] = [
  'Parle avec l’accent belge',
  'Parle avec l’accent du Sud',
  'Parle comme un présentateur du journal télévisé',
  'Parle comme un pirate',
  'Garde une main dans le dos',
  'Appelle tout le monde « Monsieur le Président »',
  'Termine chaque phrase par « c’est évident »',
  'Commence chaque phrase par « Dans ma jeunesse… »',
  'Ne prononce plus son propre prénom',
  'Fait une révérence avant de s’asseoir',
  'Vouvoie tout le monde',
  'Applaudit chaque fois que quelqu’un se lève',
  'Ne dit plus ni « oui » ni « non »',
  'Rit comme un méchant de dessin animé',
  'Parle de soi à la troisième personne',
  'Demande la permission avant de boire',
  'Chante au lieu de dire « merci »',
  'Fait un bruit de canard quand on l’appelle',
  'Ne montre plus rien du doigt : tout avec le coude',
  'Salue d’un « Namasté » toute personne qui entre',
  'Remplace « je » par « votre serviteur »',
  'Porte un accessoire ridicule choisi par les autres',
  'Raconte la météo avant chaque réponse',
  'Fait semblant d’être suivi par une équipe de tournage',
  'Ne se lève plus sans crier « En avant ! »',
  'Appelle son voisin de gauche « Maman »',
  'Dit « bip » à la place des gros mots',
  'Tient son verre avec le petit doigt levé',
  'Répond d’abord par « Excellente question »',
  'Marche sur la pointe des pieds',
  'Chuchote tout ce qui concerne la nourriture',
  'Fait un commentaire sportif quand quelqu’un se sert',
  'Ne prononce plus le mot « jeu »',
  'Félicite chaque personne qui revient des toilettes',
  'Dit « objection ! » quand il n’est pas d’accord',
  'Fait un clin d’œil après chaque phrase',
  'Garde un coussin contre soi',
  'Compte jusqu’à trois à voix haute avant de boire',
  'Parle avec les mains, et beaucoup trop',
  'Remercie le public après chaque réponse',
];

export interface Handicap {
  playerId: string;
  texte: string;
}

interface Resultat {
  playerId: string;
  points: number;
}

/**
 * Handicap du perdant, ou null : tout le monde à égalité, ou plus rien dans le chapeau. S’il y a plusieurs derniers,
 * le sort tranche, en épargnant ceux qui en ont déjà le plus.
 */
export function tirerHandicap(
  ranking: readonly Resultat[],
  deja: readonly Handicap[],
  random: () => number = Math.random,
): Handicap | null {
  if (ranking.length < 2) return null;
  const pire = Math.min(...ranking.map((e) => e.points));
  if (Math.max(...ranking.map((e) => e.points)) === pire) return null;
  const nombre = (id: string) => deja.filter((h) => h.playerId === id).length;
  const derniers = ranking.filter((e) => e.points === pire).map((e) => e.playerId);
  const moins = Math.min(...derniers.map(nombre));
  const candidats = derniers.filter((id) => nombre(id) === moins);
  const libres = HANDICAPS.filter((texte) => !deja.some((h) => h.texte === texte));
  if (libres.length === 0) return null;
  const tirer = <T>(liste: readonly T[]): T => liste[Math.floor(random() * liste.length)]!;
  return { playerId: tirer(candidats), texte: tirer(libres) };
}
