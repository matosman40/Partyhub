import type { KaraokeHit, KaraokeLookup, KaraokeVideo } from '@partyhub/games';

/**
 * Accès à Dailymotion pour le karaoké, par son interface publique : chercher et vérifier ne demandent ni clé ni compte.
 * On ne garde que les vidéos publiques, lisibles en France et dont l’auteur autorise la lecture sur un autre site.
 */

const API = 'https://api.dailymotion.com';
const FIELDS = 'id,title,owner.screenname,duration,allow_embed,private,geoblocking';
const COUNTRY = 'fr';
const TIMEOUT_MS = 8000;
const MAX_HITS = 10;
const UNREACHABLE = 'Dailymotion ne répond pas. Vérifiez l’accès à internet du serveur, puis réessayez.';

interface DailymotionVideo {
  id?: unknown;
  title?: unknown;
  'owner.screenname'?: unknown;
  duration?: unknown;
  allow_embed?: unknown;
  private?: unknown;
  geoblocking?: unknown;
}

/** Règle de pays : ["allow"] partout, ["allow","fr"] seulement là, ["deny","fr"] partout sauf là. */
export function allowedIn(rule: unknown, country: string): boolean {
  if (!Array.isArray(rule) || rule.length < 2) return true;
  const listed = rule.slice(1).some((code) => String(code).toLowerCase() === country);
  return rule[0] === 'deny' ? !listed : listed;
}

const playable = (v: DailymotionVideo) =>
  v.allow_embed !== false && v.private !== true && allowedIn(v.geoblocking, COUNTRY);

const text = (value: unknown, max: number) => (typeof value === 'string' ? value.trim().slice(0, max) : '');

function toHit(v: DailymotionVideo): KaraokeHit | null {
  if (typeof v.id !== 'string' || !/^[A-Za-z0-9]{4,20}$/.test(v.id)) return null;
  return {
    source: 'dailymotion',
    videoId: v.id,
    title: text(v.title, 100) || 'Sans titre',
    channel: text(v['owner.screenname'], 60),
  };
}

export interface Dailymotion {
  search(query: string): Promise<KaraokeLookup<KaraokeHit[]>>;
  video(videoId: string): Promise<KaraokeLookup<KaraokeVideo>>;
}

export function createDailymotion(fetchFn: typeof fetch = fetch): Dailymotion {
  const get = (path: string, params: Record<string, string>) =>
    fetchFn(`${API}${path}?${new URLSearchParams(params)}`, { signal: AbortSignal.timeout(TIMEOUT_MS) });

  return {
    async search(query) {
      try {
        const res = await get('/videos', {
          fields: FIELDS,
          search: /karaok/i.test(query) ? query : `karaoke ${query}`,
          limit: '30',
        });
        if (!res.ok) return { ok: false, code: 'error', message: UNREACHABLE };
        const data = (await res.json()) as { list?: DailymotionVideo[] };
        const hits = (data.list ?? []).filter(playable).flatMap((v) => toHit(v) ?? []);
        // Les vraies versions karaoké d’abord : la recherche renvoie aussi des clips ordinaires.
        const isKaraoke = (hit: KaraokeHit) => /karaok|instrumental/i.test(`${hit.title} ${hit.channel}`);
        const sorted = [...hits.filter(isKaraoke), ...hits.filter((hit) => !isKaraoke(hit))];
        return { ok: true, value: sorted.slice(0, MAX_HITS) };
      } catch {
        return { ok: false, code: 'error', message: UNREACHABLE };
      }
    },

    async video(videoId) {
      try {
        const res = await get(`/video/${encodeURIComponent(videoId)}`, { fields: FIELDS });
        if (res.status === 404 || res.status === 400 || res.status === 403) {
          return { ok: false, code: 'missing', message: 'Vidéo introuvable, privée ou supprimée.' };
        }
        if (!res.ok) return { ok: false, code: 'error', message: UNREACHABLE };
        const data = (await res.json()) as DailymotionVideo;
        const hit = toHit(data);
        if (!hit || !playable(data)) {
          return {
            ok: false,
            code: 'blocked',
            message: 'Cette vidéo ne peut pas être lue ici (pays ou auteur). Essayez une autre version.',
          };
        }
        const duration = typeof data.duration === 'number' && data.duration > 0 ? Math.floor(data.duration) : null;
        return { ok: true, value: { ...hit, durationSec: duration } };
      } catch {
        return { ok: false, code: 'error', message: UNREACHABLE };
      }
    },
  };
}
