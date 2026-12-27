/**
 * Chansons prêtes à chanter, proposées d’un appui : des versions karaoké, avec les paroles à l’image. Chaque vidéo
 * est publique, sans blocage par pays, et autorise la lecture hors de Dailymotion (vérifié auprès de l’interface
 * officielle le 27 décembre 2026).
 * `start` : début proposé pour le passage, en secondes (après l’introduction) ; le chanteur peut le changer.
 */
export interface Chanson {
  source: 'dailymotion';
  videoId: string;
  title: string;
  channel: string;
  start: number;
}

const dm = (videoId: string, title: string, channel: string, start: number): Chanson => ({
  source: 'dailymotion',
  videoId,
  title,
  channel,
  start,
});

export const CHANSONS: readonly Chanson[] = [
  dm('x2p20ai', 'Les lacs du Connemara', 'Michel Sardou', 60),
  dm('x2gx6ki', 'Les démons de minuit', 'Images', 50),
  dm('x2nbm4u', 'Alexandrie Alexandra', 'Claude François', 40),
  dm('xrgk18', 'Les Champs-Élysées', 'Joe Dassin', 25),
  dm('x37t5ap', 'Femme libérée', 'Cookie Dingler', 45),
  dm('x37x0jy', 'Big bisou', 'Carlos', 30),
  dm('x2meb5d', 'Allumer le feu', 'Johnny Hallyday', 60),
  dm('x3825zg', 'Je te promets', 'Johnny Hallyday', 40),
  dm('x8n5xu1', 'Pour que tu m’aimes encore', 'Céline Dion', 60),
  dm('x38xp0z', 'Quand la musique est bonne', 'Jean-Jacques Goldman', 45),
  dm('x2mrwve', 'Cendrillon', 'Téléphone', 30),
  dm('x3m9j6i', 'L’aventurier', 'Indochine', 45),
  dm('x2fncr2', 'Voyage voyage', 'Desireless', 50),
  dm('x2kguen', 'Tout pour la musique', 'France Gall', 45),
  dm('x2p2ttf', 'Musica', 'Michel Sardou', 45),
  dm('x2fgiq5', 'Laisse-moi t’aimer', 'Mike Brant', 40),
  dm('x35lngh', 'Paroles, paroles', 'Dalida', 40),
  dm('x1mljdz', 'I Will Survive', 'Gloria Gaynor', 45),
  dm('x8i0s80', 'Dancing Queen', 'ABBA', 45),
  dm('x2in1t8', 'Bohemian Rhapsody', 'Queen', 50),
];
