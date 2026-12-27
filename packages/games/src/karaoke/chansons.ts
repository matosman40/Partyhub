/**
 * Chansons prêtes à chanter, proposées d’un appui. Chaque vidéo autorise la lecture hors de YouTube (vérifié par
 * oEmbed le 27 décembre 2026) : beaucoup de chaînes de karaoké l’interdisent, et leur vidéo resterait noire ici.
 * `start` : début proposé pour le passage, en secondes (après l’introduction) ; le chanteur peut le changer.
 */
export interface Chanson {
  videoId: string;
  title: string;
  channel: string;
  start: number;
}

export const CHANSONS: readonly Chanson[] = [
  { videoId: 'N6KvA-_up_w', title: 'Les lacs du Connemara', channel: 'Michel Sardou', start: 60 },
  { videoId: 'Bw1eO87bTZM', title: 'Les démons de minuit', channel: 'Images', start: 60 },
  { videoId: 'WcbVDiBJyvg', title: 'Alexandrie Alexandra', channel: 'Claude François', start: 40 },
  { videoId: 'G2nynSn-PDo', title: 'Les Champs-Élysées', channel: 'Joe Dassin', start: 30 },
  { videoId: 'PcHR-tZhXsQ', title: 'Femme libérée', channel: 'Cookie Dingler', start: 50 },
  { videoId: 'vLPfuQ02fbM', title: 'Je te promets', channel: 'Johnny Hallyday', start: 45 },
  { videoId: 'fz1hFIXTb8o', title: 'Pour que tu m’aimes encore', channel: 'Céline Dion', start: 60 },
  { videoId: 'DTBiodKmQaE', title: 'Il changeait la vie', channel: 'Jean-Jacques Goldman', start: 60 },
  { videoId: 'mwJ_x4ebHCc', title: 'La vie par procuration', channel: 'Jean-Jacques Goldman', start: 60 },
  { videoId: 'tClP0J3fpWA', title: 'I Will Survive', channel: 'Gloria Gaynor', start: 45 },
  { videoId: 'lzDPzeATh_g', title: 'Dancing Queen', channel: 'ABBA', start: 45 },
  { videoId: 'hzScwAhJY7s', title: 'Livin’ on a Prayer', channel: 'Bon Jovi', start: 70 },
  { videoId: 'H9jyacXmVTQ', title: 'Don’t Stop Believin’', channel: 'Journey', start: 50 },
  { videoId: 'pnJRZU4oAi8', title: 'Total Eclipse of the Heart', channel: 'Bonnie Tyler', start: 60 },
];
