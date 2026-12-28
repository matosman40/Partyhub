import type { KaraokeGenre } from './source.js';

/**
 * Chansons prêtes à chanter, proposées d’un appui : clip ou enregistrement officiel, avec des paroles minutées
 * (vérifié le 28 décembre 2026). Si un extrait disparaît, le serveur cherche la même chanson sous une autre référence.
 */
export interface Chanson {
  source: 'extrait';
  videoId: string;
  title: string;
  channel: string;
  genre: KaraokeGenre;
}

const chanson = (videoId: string, title: string, channel: string, genre: KaraokeGenre = 'clip'): Chanson => ({
  source: 'extrait',
  videoId,
  title,
  channel,
  genre,
});

export const CHANSONS: readonly Chanson[] = [
  chanson('1445728025', 'Les lacs du Connemara', 'Michel Sardou'),
  chanson('1828954118', 'Les démons de minuit', 'Images'),
  chanson('274663484', 'Alexandrie Alexandra', 'Claude François', 'chanson'),
  chanson('1751443478', 'Les Champs-Élysées', 'Joe Dassin'),
  chanson('1438518776', 'Allumer le feu', 'Johnny Hallyday'),
  chanson('454295254', 'Pour que tu m’aimes encore', 'Céline Dion'),
  chanson('1547809780', 'Les sardines', 'Patrick Sébastien'),
  chanson('1519853446', 'Quand la musique est bonne', 'Jean-Jacques Goldman'),
  chanson('696819361', 'Cendrillon', 'Téléphone', 'chanson'),
  chanson('481622883', 'L’aventurier', 'Indochine'),
  chanson('322417717', 'Voyage voyage', 'Desireless', 'chanson'),
  chanson('1338819124', 'Ella, elle l’a', 'France Gall'),
  chanson('1445705904', 'Laissez-moi danser', 'Dalida'),
  chanson('1468138958', 'Tu m’oublieras', 'Larusso'),
  chanson('897154588', 'Je t’aime', 'Lara Fabian', 'chanson'),
  chanson('1689540683', 'Désenchantée', 'Mylène Farmer'),
  chanson('1371412228', 'Djadja', 'Aya Nakamura'),
  chanson('1444849194', 'Alors on danse', 'Stromae'),
  chanson('1413335940', 'Ramenez la coupe à la maison', 'Vegedream', 'chanson'),
  chanson('1445688466', 'Louxor j’adore', 'Philippe Katerine'),
  chanson('1770554293', 'Freed from Desire', 'Gala'),
  chanson('1634702275', 'I Will Survive', 'Gloria Gaynor'),
  chanson('1440982435', 'Dancing Queen', 'ABBA'),
  chanson('6781027645', 'Bohemian Rhapsody', 'Queen', 'chanson'),
  chanson('1559523359', 'Never Gonna Give You Up', 'Rick Astley', 'chanson'),
  chanson('273143820', '…Baby One More Time', 'Britney Spears', 'chanson'),
  chanson('359219329', 'Total Eclipse of the Heart', 'Bonnie Tyler'),
  chanson('1446735932', 'Livin’ on a Prayer', 'Bon Jovi'),
  chanson('1317478262', 'Born to Be Alive', 'Patrick Hernandez', 'chanson'),
];
