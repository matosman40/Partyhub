/**
 * Recherche d’images pour les jeux, sans clé : les illustrations de Wikipédia (personnes, lieux, objets connus), puis
 * Wikimedia Commons. Le téléphone ne parle qu’à ce serveur : il lui demande les résultats, puis chaque vignette.
 */

const TIMEOUT_MS = 8000;
const MAX_RESULTS = 18;
export const THUMB_MAX_BYTES = 3 * 1024 * 1024;
const THUMB_WIDTH = 500;
const THUMB_HOST = 'upload.wikimedia.org';
const HEADERS = { 'User-Agent': 'PartyHub (https://github.com/matosman40/Partyhub)' };

export interface WebImage {
  title: string;
  /** Vignette d’origine ; le téléphone la demande à ce serveur. */
  thumb: string;
}

type FetchFn = typeof fetch;

/** Seules les vignettes de Wikimedia passent : ce serveur ne sert pas de relais vers d’autres adresses. */
export function allowedThumb(raw: string): URL | null {
  try {
    const url = new URL(raw);
    const safe = url.protocol === 'https:' && url.host === THUMB_HOST && !url.username && !url.password;
    return safe && /\.(?:jpe?g|png|webp)$/i.test(url.pathname) ? url : null;
  } catch {
    return null;
  }
}

interface WikiPage {
  title?: unknown;
  index?: unknown;
  thumbnail?: { source?: unknown };
  imageinfo?: Array<{ thumburl?: unknown }>;
}

function read(data: unknown): WebImage[] {
  const pages = (data as { query?: { pages?: Record<string, WikiPage> } } | null)?.query?.pages ?? {};
  return Object.values(pages)
    .sort((a, b) => Number(a.index ?? 0) - Number(b.index ?? 0))
    .flatMap((page) => {
      const thumb = String(page.thumbnail?.source ?? page.imageinfo?.[0]?.thumburl ?? '');
      const title = String(page.title ?? '')
        .replace(/^(?:File|Fichier):/, '')
        .replace(/\.\w{3,4}$/, '')
        .slice(0, 80);
      return allowedThumb(thumb) ? [{ title, thumb }] : [];
    });
}

export function createWebImages(fetchFn: FetchFn = fetch) {
  const ask = async (host: string, params: Record<string, string>): Promise<WebImage[]> => {
    const query = new URLSearchParams({ action: 'query', format: 'json', ...params });
    const res = await fetchFn(`https://${host}/w/api.php?${query}`, {
      headers: HEADERS,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) throw new Error(`${host} : ${res.status}`);
    return read(await res.json());
  };

  return {
    /** Résultats mêlés, sans doublon. Une source en panne laisse la place à l’autre ; les deux en panne lèvent. */
    async search(q: string): Promise<WebImage[]> {
      const answers = await Promise.allSettled([
        ask('fr.wikipedia.org', {
          generator: 'search',
          gsrsearch: q,
          gsrlimit: '8',
          prop: 'pageimages',
          piprop: 'thumbnail',
          pithumbsize: String(THUMB_WIDTH),
          pilimit: '8',
        }),
        ask('commons.wikimedia.org', {
          generator: 'search',
          gsrsearch: `filetype:bitmap ${q}`,
          gsrnamespace: '6',
          gsrlimit: '16',
          prop: 'imageinfo',
          iiprop: 'url',
          iiurlwidth: String(THUMB_WIDTH),
        }),
      ]);
      const found = answers.flatMap((a) => (a.status === 'fulfilled' ? a.value : []));
      if (answers.every((a) => a.status === 'rejected')) throw new Error('Recherche d’images indisponible');
      return [...new Map(found.map((image) => [image.thumb, image])).values()].slice(0, MAX_RESULTS);
    },

    async thumb(raw: string): Promise<{ mime: string; bytes: Buffer } | null> {
      const url = allowedThumb(raw);
      if (!url) return null;
      const res = await fetchFn(url, {
        headers: HEADERS,
        redirect: 'error',
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      const mime = (res.headers.get('content-type') ?? '').split(';')[0]!.trim();
      if (!res.ok || !/^image\/(?:jpeg|png|webp)$/.test(mime)) return null;
      if (Number(res.headers.get('content-length') ?? 0) > THUMB_MAX_BYTES) return null;
      const bytes = Buffer.from(await res.arrayBuffer());
      return bytes.length > THUMB_MAX_BYTES ? null : { mime, bytes };
    },
  };
}

export type WebImages = ReturnType<typeof createWebImages>;
