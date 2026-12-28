import type { KaraokeHit, KaraokeVideos } from '@partyhub/games';
import type { Dailymotion } from './dailymotion.js';
import type { Extraits } from './extraits.js';
import type { Youtube } from './youtube.js';

/**
 * Vidéos du karaoké, dans l’ordre où elles sont proposées : la médiathèque du serveur, puis les extraits
 * officiels servis par PartyHub. Dailymotion ne sert que si ces extraits sont injoignables, et YouTube que si une clé de
 * recherche est réglée : leurs lecteurs refusent souvent de se lancer sur une télévision.
 */

interface LibraryFile {
  id: string;
  kind: string;
  name: string;
}

const MAX_YOUTUBE_HITS = 4;

/** Texte comparable : sans accents, sans majuscules, ponctuation remplacée par des espaces. */
function plain(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function createKaraokeVideos(
  library: () => LibraryFile[],
  extraits: Extraits,
  dailymotion: Dailymotion,
  youtube: Youtube,
): KaraokeVideos {
  const files = (): KaraokeHit[] =>
    library()
      .filter((file) => file.kind === 'video')
      .map((file) => ({
        source: 'fichier' as const,
        videoId: file.id,
        title: file.name.replace(/\.[a-z0-9]{2,4}$/i, '').slice(0, 100) || 'Vidéo',
        channel: 'Médiathèque',
      }))
      .sort((a, b) => a.title.localeCompare(b.title, 'fr'));

  return {
    files,
    paroles: (videoId) => extraits.paroles(videoId),
    async search(query) {
      const words = plain(query).split(' ').filter(Boolean);
      const own = words.length ? files().filter((file) => words.every((word) => plain(file.title).includes(word))) : [];
      const [officiels, tube] = await Promise.all([extraits.search(query), youtube.search(query)]);
      const secours = officiels.ok ? null : await dailymotion.search(query);
      const hits = [
        ...own,
        ...(officiels.ok ? officiels.value : []),
        ...(secours?.ok ? secours.value : []),
        ...(tube.ok ? tube.value.slice(0, MAX_YOUTUBE_HITS) : []),
      ];
      return hits.length === 0 && !officiels.ok ? officiels : { ok: true, value: hits };
    },
    async video(source, videoId) {
      if (source === 'extrait') return extraits.video(videoId);
      if (source === 'dailymotion') return dailymotion.video(videoId);
      if (source === 'youtube') return youtube.video(videoId);
      const file = files().find((f) => f.videoId === videoId);
      return file
        ? { ok: true, value: { ...file, durationSec: null } }
        : { ok: false, code: 'missing', message: 'Cette vidéo n’est plus dans la médiathèque.' };
    },
  };
}
