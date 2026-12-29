import type { KaraokeHit, KaraokeVideos } from '@partyhub/games';
import type { Dailymotion } from './dailymotion.js';
import type { Extraits } from './extraits.js';
import type { ChercherParoles } from './paroles-web.js';
import type { Youtube } from './youtube.js';

/**
 * Vidéos du karaoké, dans l’ordre où elles sont proposées : la médiathèque du serveur, les chansons entières de
 * YouTube quand une clé de recherche est réglée, celles de Dailymotion, puis les extraits officiels de trente secondes
 * servis par PartyHub.
 */

interface LibraryFile {
  id: string;
  kind: string;
  name: string;
}

const MAX_YOUTUBE_HITS = 8;
const MAX_DAILYMOTION_HITS = 5;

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
  parolesWeb: ChercherParoles = async () => [],
): KaraokeVideos {
  const files = (): KaraokeHit[] =>
    library()
      .filter((file) => file.kind === 'video' || file.kind === 'audio')
      .map((file) => ({
        source: 'fichier' as const,
        videoId: file.id,
        title: file.name.replace(/\.[a-z0-9]{2,4}$/i, '').slice(0, 100) || 'Chanson',
        channel: 'Médiathèque',
        ...(file.kind === 'audio' ? { genre: 'chanson' as const } : {}),
      }))
      .sort((a, b) => a.title.localeCompare(b.title, 'fr'));

  return {
    files,
    async paroles(demande) {
      if (demande.source !== 'extrait') return parolesWeb(demande);
      const lignes = await extraits.paroles(demande.videoId);
      return lignes.length > 0 ? [lignes] : [];
    },
    async search(query) {
      const words = plain(query).split(' ').filter(Boolean);
      const own = words.length ? files().filter((file) => words.every((word) => plain(file.title).includes(word))) : [];
      const [officiels, tube, daily] = await Promise.all([
        extraits.search(query),
        youtube.search(query),
        dailymotion.search(query),
      ]);
      const hits = [
        ...own,
        ...(tube.ok ? tube.value.slice(0, MAX_YOUTUBE_HITS) : []),
        ...(daily.ok ? daily.value.slice(0, MAX_DAILYMOTION_HITS) : []),
        ...(officiels.ok ? officiels.value : []),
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

/** Essais pour l’administration, avec une vraie chanson. */
export function essaisKaraoke(
  videos: KaraokeVideos,
): Record<'paroles' | 'chansons', () => Promise<{ ok: boolean; message: string }>> {
  const chanson = 'Michel Sardou Les lacs du Connemara';
  return {
    async paroles() {
      try {
        const versions = await videos.paroles!({
          source: 'youtube',
          videoId: 'essai',
          title: `${chanson} (Karaoké)`,
          channel: '',
          durationSec: null,
          query: null,
        });
        return versions[0]
          ? { ok: true, message: `${versions[0].length} lignes trouvées pour « Les lacs du Connemara ».` }
          : { ok: false, message: 'Le service répond, mais sans paroles.' };
      } catch {
        return { ok: false, message: 'Service de paroles injoignable. Vérifiez l’accès à internet du serveur.' };
      }
    },
    async chansons() {
      const res = await videos.search(chanson);
      if (!res.ok) return { ok: false, message: res.message };
      const n = (source: string) => res.value.filter((hit) => hit.source === source).length;
      return {
        ok: n('youtube') + n('dailymotion') > 0,
        message: `YouTube : ${n('youtube')}, Dailymotion : ${n('dailymotion')}, extraits : ${n('extrait')}.`,
      };
    },
  };
}
