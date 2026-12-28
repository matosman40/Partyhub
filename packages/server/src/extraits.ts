import type { KaraokeGenre, KaraokeHit, KaraokeLigne, KaraokeLookup, KaraokeVideo } from '@partyhub/games';

/**
 * Chansons du karaoké : extraits officiels de trente secondes (interface publique de recherche d’iTunes) et paroles
 * minutées (LRCLIB), sans clé ni compte. Le serveur télécharge l’extrait puis le sert lui-même : l’écran lit un simple
 * fichier, sans lecteur externe, sans publicité, sans cookie à accepter.
 */

const SEARCH = 'https://itunes.apple.com';
const LYRICS = 'https://lrclib.net/api/search';
const COUNTRY = 'FR';
const TIMEOUT_MS = 9000;
const DOWNLOAD_MS = 30_000;
const MAX_BYTES = 60 * 1024 * 1024;
const MAX_CACHED = 4;
const MAX_KNOWN = 400;
const MAX_HITS = 12;
const UNREACHABLE = 'La recherche de chansons ne répond pas. Vérifiez l’accès à internet du serveur, puis réessayez.';
const AGENT = 'PartyHub (https://github.com/matosman40/Partyhub)';

interface Morceau {
  id: string;
  title: string;
  artist: string;
  genre: KaraokeGenre;
  /** Durée de la chanson entière, en secondes : elle aide à trouver les bonnes paroles. */
  duree: number | null;
  url: string;
}

export interface Contenu {
  type: string;
  data: Buffer;
}

export interface Extraits {
  search(query: string): Promise<KaraokeLookup<KaraokeHit[]>>;
  video(id: string): Promise<KaraokeLookup<KaraokeVideo>>;
  paroles(id: string): Promise<KaraokeLigne[]>;
  /** Fichier d’un extrait déjà trouvé ou vérifié ; null s’il est inconnu ou injoignable. */
  contenu(id: string): Promise<Contenu | null>;
}

const texte = (value: unknown, max: number) => (typeof value === 'string' ? value.trim().slice(0, max) : '');

/** Seuls les serveurs d’extraits d’Apple sont lus : une réponse trafiquée ne fait pas sortir le serveur ailleurs. */
export function adresseExtrait(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && /(^|\.)itunes\.apple\.com$/.test(url.hostname) && !url.port ? url.href : null;
  } catch {
    return null;
  }
}

const INSTRUMENTAL = /karaok|instrumental|backing|playback/i;

function lireMorceau(value: unknown): Morceau | null {
  const v = (value ?? {}) as Record<string, unknown>;
  const url = adresseExtrait(v.previewUrl);
  const title = texte(v.trackName, 100);
  if (!url || !title || typeof v.trackId !== 'number') return null;
  const artist = texte(v.artistName, 60);
  const clip = v.kind === 'music-video';
  return {
    id: String(v.trackId),
    title,
    artist,
    genre: clip ? 'clip' : INSTRUMENTAL.test(`${title} ${artist}`) ? 'instrumental' : 'chanson',
    duree: typeof v.trackTimeMillis === 'number' ? Math.round(v.trackTimeMillis / 1000) : null,
    url,
  };
}

/** « Cendrillon (Rendu célèbre par Téléphone) [Version karaoké] » : le titre et l’artiste d’origine. */
export function origine(title: string, artist: string): { title: string; artist: string } {
  const par = /(?:rendu(?:e)? célèbre par|originally performed by|in the style of)\s+([^)\]]+)/i.exec(title);
  const court = title
    .replace(/[([][^)\]]*[)\]]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return {
    title: court || title,
    artist: par?.[1]?.trim() ?? (INSTRUMENTAL.test(artist) ? '' : artist.split(/\s*(?:&|,|feat\.)\s*/i)[0]!),
  };
}

/** Paroles minutées (format LRC) : une ligne par instant, dans l’ordre. Les lignes vides sont des silences. */
export function lireLrc(lrc: string): KaraokeLigne[] {
  const lignes: KaraokeLigne[] = [];
  for (const ligne of lrc.split(/\r?\n/)) {
    const temps = [...ligne.matchAll(/\[(\d{1,3}):(\d{2}(?:\.\d{1,3})?)\]/g)];
    const contenu = ligne.replace(/\[[^\]]*\]/g, '').trim();
    for (const t of temps) {
      lignes.push({ t: Math.round((Number(t[1]) * 60 + Number(t[2])) * 1000), texte: contenu.slice(0, 120) });
    }
  }
  return lignes.sort((a, b) => a.t - b.t).slice(0, 200);
}

export function createExtraits(fetchFn: typeof fetch = fetch): Extraits {
  const connus = new Map<string, Morceau>();
  const paroles = new Map<string, Promise<KaraokeLigne[]>>();
  const fichiers = new Map<string, Promise<Contenu | null>>();

  const retenir = (m: Morceau) => {
    connus.delete(m.id);
    connus.set(m.id, m);
    if (connus.size > MAX_KNOWN) connus.delete(connus.keys().next().value!);
  };

  const json = async (url: string): Promise<unknown> => {
    const res = await fetchFn(url, { signal: AbortSignal.timeout(TIMEOUT_MS), headers: { 'User-Agent': AGENT } });
    if (!res.ok) throw new Error(`Réponse ${res.status}`);
    return res.json();
  };

  const itunes = async (path: string, params: Record<string, string>): Promise<Morceau[]> => {
    const data = (await json(`${SEARCH}${path}?${new URLSearchParams({ ...params, country: COUNTRY })}`)) as {
      results?: unknown[];
    };
    const liste = (Array.isArray(data?.results) ? data.results : []).flatMap((v) => lireMorceau(v) ?? []);
    liste.forEach(retenir);
    return liste;
  };

  async function chercherParoles(m: Morceau): Promise<KaraokeLigne[]> {
    const source = origine(m.title, m.artist);
    const params: Record<string, string> = { track_name: source.title };
    if (source.artist) params.artist_name = source.artist;
    const data = await json(`${LYRICS}?${new URLSearchParams(params)}`);
    const candidates = (Array.isArray(data) ? data : []) as Array<{ syncedLyrics?: unknown; duration?: unknown }>;
    const ecart = (d: unknown) => (typeof d === 'number' && m.duree !== null ? Math.abs(d - m.duree) : 999);
    const meilleures = candidates
      .filter((c): c is { syncedLyrics: string; duration?: unknown } => typeof c.syncedLyrics === 'string')
      .sort((a, b) => ecart(a.duration) - ecart(b.duration));
    return meilleures[0] ? lireLrc(meilleures[0].syncedLyrics) : [];
  }

  function lesParoles(m: Morceau): Promise<KaraokeLigne[]> {
    let attente = paroles.get(m.id);
    if (!attente) {
      attente = chercherParoles(m).catch(() => {
        // Service en panne : on réessaiera au prochain passage, et l’on chante sans paroles.
        paroles.delete(m.id);
        return [];
      });
      paroles.set(m.id, attente);
      if (paroles.size > MAX_KNOWN) paroles.delete(paroles.keys().next().value!);
    }
    return attente;
  }

  async function telecharger(m: Morceau): Promise<Contenu | null> {
    const res = await fetchFn(m.url, { signal: AbortSignal.timeout(DOWNLOAD_MS), headers: { 'User-Agent': AGENT } });
    if (!res.ok || Number(res.headers.get('content-length') ?? 0) > MAX_BYTES) return null;
    const data = Buffer.from(await res.arrayBuffer());
    if (data.length === 0 || data.length > MAX_BYTES) return null;
    return { type: m.genre === 'clip' ? 'video/mp4' : 'audio/mp4', data };
  }

  function leFichier(m: Morceau): Promise<Contenu | null> {
    let attente = fichiers.get(m.id);
    if (!attente) {
      attente = telecharger(m)
        .catch(() => null)
        .then((contenu) => {
          if (!contenu) fichiers.delete(m.id);
          return contenu;
        });
    }
    // Le dernier servi passe en tête : seuls quelques extraits restent en mémoire.
    fichiers.delete(m.id);
    fichiers.set(m.id, attente);
    if (fichiers.size > MAX_CACHED) fichiers.delete(fichiers.keys().next().value!);
    return attente;
  }

  const enHit = (m: Morceau): KaraokeHit => ({
    source: 'extrait',
    videoId: m.id,
    title: m.title,
    channel: m.artist,
    genre: m.genre,
  });

  return {
    async search(query) {
      const listes = await Promise.allSettled([
        itunes('/search', { term: query, entity: 'musicVideo', limit: '8' }),
        itunes('/search', { term: `karaoké ${query}`, entity: 'song', limit: '8' }),
        itunes('/search', { term: query, entity: 'song', limit: '10' }),
      ]);
      if (listes.every((l) => l.status === 'rejected')) return { ok: false, code: 'error', message: UNREACHABLE };
      const [clips, karaokes, chansons] = listes.map((l) => (l.status === 'fulfilled' ? l.value : []));
      const vus = new Set<string>();
      const uniques = [
        ...clips!.slice(0, 5),
        ...karaokes!.filter((m) => m.genre === 'instrumental').slice(0, 3),
        ...chansons!.filter((m) => m.genre === 'chanson'),
      ].filter((m) => {
        const cle = `${m.genre} ${m.title} ${m.artist}`.toLowerCase();
        return vus.has(cle) ? false : vus.add(cle);
      });
      return { ok: true, value: uniques.slice(0, MAX_HITS).map(enHit) };
    },

    async video(id) {
      try {
        const m = connus.get(id) ?? (await itunes('/lookup', { id })).find((x) => x.id === id);
        if (!m) return { ok: false, code: 'missing', message: 'Cet extrait n’existe plus. Essayez une autre version.' };
        // Tout est préparé pendant que le chanteur lit la fiche : la vidéo part alors tout de suite.
        void leFichier(m);
        void lesParoles(m);
        return { ok: true, value: { ...enHit(m), durationSec: null } };
      } catch {
        return { ok: false, code: 'error', message: UNREACHABLE };
      }
    },

    async paroles(id) {
      const m = connus.get(id);
      return m ? lesParoles(m) : [];
    },

    async contenu(id) {
      const m = connus.get(id);
      return m ? leFichier(m) : null;
    },
  };
}
