import type { KaraokeHit, KaraokeLookup, KaraokeVideo } from '@partyhub/games';

/**
 * Accès à YouTube pour le karaoké. Vérifier une vidéo ne demande aucune clé (oEmbed, interface officielle) : la réponse
 * dit aussi si la chaîne autorise la lecture hors de YouTube. Chercher une chanson demande une clé gratuite de l’API
 * YouTube Data (réglage YOUTUBE_API_KEY) ; sans elle, la recherche se fait sur Dailymotion, et les liens YouTube collés
 * marchent toujours.
 */

const TIMEOUT_MS = 8000;
const MAX_CONNUES = 300;
const UNREACHABLE = 'YouTube ne répond pas. Vérifiez l’accès à internet du serveur, puis réessayez.';

type FetchFn = typeof fetch;

function clean(text: unknown, max: number): string {
  if (typeof text !== 'string') return '';
  const plain = text
    .replace(/&amp;/g, '&')
    .replace(/&#39;/g, '’')
    .replace(/&quot;/g, '"');
  return plain.trim().slice(0, max);
}

/** « PT3M42S » en secondes ; null si la durée est illisible ou nulle (direct). */
export function parseDuration(value: unknown): number | null {
  const m = typeof value === 'string' ? /^P(?:\d+D)?T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(value) : null;
  if (!m) return null;
  return Number(m[1] ?? 0) * 3600 + Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0) || null;
}

export interface Youtube {
  search(query: string): Promise<KaraokeLookup<KaraokeHit[]>>;
  video(videoId: string): Promise<KaraokeLookup<KaraokeVideo>>;
}

export function createYoutube(apiKey: () => string, fetchFn: FetchFn = fetch): Youtube {
  const get = (url: string) => fetchFn(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });

  /** Durée de la vidéo, avec la clé seulement. Un échec n’empêche pas de chanter. */
  async function durationOf(videoId: string): Promise<number | null> {
    const key = apiKey();
    if (!key) return null;
    try {
      const params = new URLSearchParams({ part: 'contentDetails', id: videoId, key });
      const res = await get(`https://www.googleapis.com/youtube/v3/videos?${params}`);
      if (!res.ok) return null;
      const data = (await res.json()) as { items?: Array<{ contentDetails?: { duration?: string } }> };
      return parseDuration(data.items?.[0]?.contentDetails?.duration);
    } catch {
      return null;
    }
  }

  // Le quota gratuit est d’une centaine de recherches par jour : la même chanson n’est cherchée qu’une fois.
  const connues = new Map<string, KaraokeHit[]>();

  return {
    async search(query): Promise<KaraokeLookup<KaraokeHit[]>> {
      const key = apiKey();
      if (!key) {
        return {
          ok: false,
          code: 'disabled',
          message: 'La recherche demande une clé YouTube (gratuite). Choisissez dans la liste, ou collez un lien.',
        };
      }
      const cle = query.trim().toLowerCase();
      const connue = connues.get(cle);
      if (connue) return { ok: true, value: connue };
      const params = new URLSearchParams({
        part: 'snippet',
        type: 'video',
        videoEmbeddable: 'true',
        videoSyndicated: 'true',
        maxResults: '8',
        safeSearch: 'none',
        q: /karaok/i.test(query) ? query : `${query} karaoké`,
        key,
      });
      try {
        const res = await get(`https://www.googleapis.com/youtube/v3/search?${params}`);
        if (res.status === 403 || res.status === 400) {
          return { ok: false, code: 'key', message: 'YouTube refuse la clé, ou son quota du jour est atteint.' };
        }
        if (!res.ok) return { ok: false, code: 'error', message: UNREACHABLE };
        const data = (await res.json()) as {
          items?: Array<{ id?: { videoId?: string }; snippet?: { title?: string; channelTitle?: string } }>;
        };
        const hits = (data.items ?? []).flatMap((item) =>
          item.id?.videoId
            ? [
                {
                  source: 'youtube' as const,
                  videoId: item.id.videoId,
                  title: clean(item.snippet?.title, 100) || 'Sans titre',
                  channel: clean(item.snippet?.channelTitle, 60),
                },
              ]
            : [],
        );
        if (hits.length > 0) {
          if (connues.size >= MAX_CONNUES) connues.delete(connues.keys().next().value!);
          connues.set(cle, hits);
        }
        return { ok: true, value: hits };
      } catch {
        return { ok: false, code: 'error', message: UNREACHABLE };
      }
    },

    async video(videoId): Promise<KaraokeLookup<KaraokeVideo>> {
      const watch = `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`;
      try {
        const res = await get(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(watch)}`);
        if (res.status === 401 || res.status === 403) {
          return {
            ok: false,
            code: 'blocked',
            message:
              'Cette chaîne interdit la lecture hors de YouTube (KaraFun et Sing King, par exemple). Essayez une autre vidéo.',
          };
        }
        if (res.status === 404 || res.status === 400) {
          return { ok: false, code: 'missing', message: 'Vidéo introuvable, privée ou supprimée.' };
        }
        if (!res.ok) return { ok: false, code: 'error', message: UNREACHABLE };
        const data = (await res.json()) as { title?: string; author_name?: string };
        return {
          ok: true,
          value: {
            source: 'youtube',
            videoId,
            title: clean(data.title, 100) || `Vidéo ${videoId}`,
            channel: clean(data.author_name, 60),
            durationSec: await durationOf(videoId),
          },
        };
      } catch {
        return { ok: false, code: 'error', message: UNREACHABLE };
      }
    },
  };
}
