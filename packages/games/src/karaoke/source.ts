import { parseYoutubeId, youtubeStartFromUrl } from '@partyhub/shared';

/** D’où vient la chanson : extrait officiel servi par PartyHub, vidéo de la médiathèque, Dailymotion ou YouTube. */
export type KaraokeSource = 'extrait' | 'dailymotion' | 'youtube' | 'fichier';

/** Un extrait a une image (clip), ou seulement du son (chanson, version instrumentale). */
export type KaraokeGenre = 'clip' | 'chanson' | 'instrumental';

const IDS: Record<KaraokeSource, RegExp> = {
  extrait: /^\d{1,15}$/,
  dailymotion: /^[A-Za-z0-9]{4,20}$/,
  youtube: /^[A-Za-z0-9_-]{11}$/,
  fichier: /^[0-9a-f]{32}$/,
};

export function validSongId(source: KaraokeSource, id: string): boolean {
  return IDS[source].test(id);
}

export interface SongLink {
  source: KaraokeSource;
  videoId: string;
  /** Début porté par le lien, en secondes ; null s’il n’en porte pas. */
  start: number | null;
}

/** Lien Dailymotion (page, lien court dai.ly, lecteur) ou YouTube, collé par le chanteur. Null s’il n’est pas reconnu. */
export function parseSongLink(input: string): SongLink | null {
  const text = input.trim();
  const daily =
    /^(?:https?:\/\/)?(?:www\.|geo\.)?(?:dailymotion\.com\/(?:[a-z]{2}\/)?(?:embed\/)?video\/|dai\.ly\/|dailymotion\.com\/player(?:\/\w+)?\.html\?(?:.*&)?video=)([A-Za-z0-9]+)/i.exec(
      text,
    );
  if (daily?.[1] && validSongId('dailymotion', daily[1])) {
    const start = /[?&]start(?:Time)?=(\d{1,5})/.exec(text);
    return { source: 'dailymotion', videoId: daily[1], start: start ? Number(start[1]) : null };
  }
  const youtube = parseYoutubeId(text);
  return youtube ? { source: 'youtube', videoId: youtube, start: youtubeStartFromUrl(text) } : null;
}
