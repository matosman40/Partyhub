import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import {
  TOUS_LES_BRUITS,
  type FilmWeb,
  type ImageWeb,
  type MediasWeb,
  type SonWeb,
  type VedetteWeb,
} from '@partyhub/games';
import { adresseImage, adresseSon, IMAGES_LIBRES, SONS_LIBRES } from './medias-libres.js';

/**
 * Images, sons, voix et films venus d’internet pour les jeux de soirée. Les clés restent sur le serveur : la TV et les
 * téléphones ne reçoivent que des fichiers servis par PartyHub, sous un identifiant.
 *
 * - Klipy : GIF. - Freesound : bruitages CC0. - TMDB : films. - ElevenLabs : la voix du présentateur.
 * - Wikimedia Commons : images et sons libres, sans clé (voir medias-libres.ts), quand Klipy ou Freesound manquent.
 *
 * Rien n’est indispensable : sans clé ou sans internet, chaque fonction renvoie null et le jeu continue autrement.
 */

export type ServiceWeb = 'youtube' | 'elevenlabs' | 'freesound' | 'klipy' | 'tmdb';
export const CLE_DU_SERVICE: Readonly<Record<ServiceWeb, string>> = {
  youtube: 'YOUTUBE_API_KEY',
  elevenlabs: 'ELEVENLABS_API_KEY',
  freesound: 'FREESOUND_API_KEY',
  klipy: 'KLIPY_API_KEY',
  tmdb: 'TMDB_API_KEY',
};

export interface FichierWeb {
  type: string;
  data: Buffer;
}
export interface MediasServeur extends MediasWeb {
  /** Fichier déjà choisi par un jeu. Rien d’autre n’est servi : ce n’est pas un relais ouvert. */
  contenu(id: string): Promise<FichierWeb | null>;
  /** Une douzaine de GIF pour une recherche. Null sans clé ou sans réponse. Les fichiers ne sont pas encore téléchargés. */
  gifs(recherche: string): Promise<ImageWeb[] | null>;
  /** Vrai son d’une image de Bruits de bouche, prise dans une liste fermée. */
  vraiBruit(nom: string): Promise<FichierWeb | null>;
  /** Fait dire une phrase au présentateur. Chaque phrase n’est demandée qu’une fois, puis gardée sur le disque. */
  dire(texte: string): Promise<FichierWeb | null>;
  disponible(service: ServiceWeb): boolean;
  /** Essaie la clé pour de vrai, avec l’appel le moins coûteux possible. */
  tester(service: ServiceWeb): Promise<{ ok: boolean; message: string }>;
}

const AGENT = 'PartyHub/1.0 (https://github.com/matosman40/Partyhub)';
const DELAI_MS = 9000;
const MAX_OCTETS = 9 * 1024 * 1024;
const MAX_CONNUS = 600;
const GIFS_PAR_RECHERCHE = 12;
/** Voix neuves par jour, en caractères : environ un dixième de l’offre gratuite du mois. Le reste est déjà gardé. */
const CARACTERES_PAR_JOUR = 5000;
const MAX_EN_MEMOIRE = 40;
/** Voix « George », donnée en exemple par ElevenLabs : sert si la clé n’a pas le droit de lister les voix. */
const VOIX_SECOURS = 'JBFqnCBsd6RMkjVDRZzb';
const TYPES = /^(image\/(gif|webp|png|jpeg)|video\/(mp4|webm)|audio\/(mpeg|mp3|ogg|wav|x-wav))$/;

const pioche = <T>(liste: readonly T[], random: () => number): T | undefined =>
  liste[Math.floor(random() * liste.length)];

/**
 * Meilleur fichier d’un GIF Klipy. Le service range les adresses par taille et par format : on les parcourt toutes, et
 * l’on préfère une vidéo légère de taille moyenne.
 */
export function fichierKlipy(gif: unknown): string | null {
  const trouves: Array<{ url: string; score: number }> = [];
  const visiter = (valeur: unknown, chemin: string, profondeur: number) => {
    if (profondeur > 6 || valeur === null) return;
    if (typeof valeur === 'string') {
      let url: URL;
      try {
        url = new URL(valeur);
      } catch {
        return;
      }
      const format = /\.(mp4|webm|webp|gif)$/i.exec(url.pathname)?.[1]?.toLowerCase();
      if (url.protocol !== 'https:' || !/(^|\.)klipy\.(com|co)$/.test(url.hostname) || !format) return;
      const taille = /(^|\.)(md|medium)\./.test(chemin) ? 3 : /(^|\.)(sm|small|hd)\./.test(chemin) ? 2 : 1;
      trouves.push({ url: valeur, score: { mp4: 40, webm: 30, webp: 20, gif: 10 }[format]! + taille });
      return;
    }
    if (typeof valeur === 'object') {
      for (const [cle, v] of Object.entries(valeur)) visiter(v, `${chemin}${cle}.`, profondeur + 1);
    }
  };
  visiter(gif, '', 0);
  return trouves.sort((a, b) => b.score - a.score)[0]?.url ?? null;
}

export function createMediasWeb(opts: {
  cle: (env: string) => string;
  dossier: string;
  fetchFn?: typeof fetch;
  random?: () => number;
}): MediasServeur {
  const { fetchFn = fetch, random = Math.random } = opts;
  const cle = (s: ServiceWeb) => opts.cle(CLE_DU_SERVICE[s]);
  /** Identifiant public → adresse d’origine. */
  const connus = new Map<string, string>();
  const fichiers = new Map<string, Promise<FichierWeb | null>>();
  const listes = new Map<string, { a: number; valeur: Promise<unknown> }>();
  const voix = new Map<string, Promise<FichierWeb | null>>();
  let voixChoisie: Promise<string> | null = null;

  const appeler = (url: string, init: RequestInit = {}) =>
    fetchFn(url, {
      ...init,
      headers: { 'User-Agent': AGENT, ...init.headers },
      signal: AbortSignal.timeout(DELAI_MS),
    });
  const json = async (url: string, init?: RequestInit): Promise<unknown> => {
    const res = await appeler(url, init);
    if (!res.ok) throw new Error(`Réponse ${res.status}`);
    return res.json();
  };
  /** Les listes servent une demi-heure : une soirée entière tient dans les quotas gratuits. */
  const liste = (url: string, init?: RequestInit): Promise<unknown> => {
    const gardee = listes.get(url);
    if (gardee && Date.now() - gardee.a < 30 * 60_000) return gardee.valeur;
    const valeur = json(url, init);
    valeur.catch(() => listes.delete(url));
    listes.set(url, { a: Date.now(), valeur });
    if (listes.size > 200) listes.delete(listes.keys().next().value!);
    return valeur;
  };

  const retenir = (url: string): string => {
    const id = createHash('sha256').update(url).digest('hex').slice(0, 24);
    connus.delete(id);
    connus.set(id, url);
    if (connus.size > MAX_CONNUS) connus.delete(connus.keys().next().value!);
    return id;
  };

  async function telecharger(url: string): Promise<FichierWeb | null> {
    if (url.startsWith('voix:')) return direTexte(url.slice(5));
    const res = await appeler(url);
    const type = (res.headers.get('content-type') ?? '').split(';')[0]!.trim().toLowerCase();
    if (!res.ok || !TYPES.test(type) || Number(res.headers.get('content-length') ?? 0) > MAX_OCTETS) return null;
    const data = Buffer.from(await res.arrayBuffer());
    return data.length > 0 && data.length <= MAX_OCTETS ? { type, data } : null;
  }

  const contenu = (id: string): Promise<FichierWeb | null> => {
    const url = connus.get(id);
    if (!url) return Promise.resolve(null);
    const attente =
      fichiers.get(id) ??
      telecharger(url)
        .catch(() => null)
        .then((f) => {
          if (!f) fichiers.delete(id);
          return f;
        });
    fichiers.delete(id);
    fichiers.set(id, attente);
    if (fichiers.size > MAX_EN_MEMOIRE) fichiers.delete(fichiers.keys().next().value!);
    return attente;
  };

  /** Le fichier est téléchargé avant d’être proposé : un jeu ne se retrouve pas avec une image vide. */
  const pret = async <T extends { id: string }>(candidat: T | null): Promise<T | null> =>
    candidat && (await contenu(candidat.id)) ? candidat : null;

  async function listeKlipy(theme: string): Promise<unknown[]> {
    const params = new URLSearchParams({
      q: theme,
      per_page: '40',
      customer_id: 'partyhub',
      locale: 'fr_FR',
      content_filter: 'medium',
    });
    const reponse = (await liste(
      `https://api.klipy.com/api/v1/${encodeURIComponent(cle('klipy'))}/gifs/search?${params}`,
    )) as { data?: { data?: unknown } | unknown[] };
    const brut = Array.isArray(reponse?.data) ? reponse.data : (reponse?.data as { data?: unknown } | undefined)?.data;
    return Array.isArray(brut) ? brut : [];
  }
  const imageKlipy = (gif: unknown): ImageWeb | null => {
    const url = fichierKlipy(gif);
    return url ? { id: retenir(url), video: /\.(mp4|webm)$/i.test(new URL(url).pathname), source: 'KLIPY' } : null;
  };
  const gifKlipy = async (theme: string) => imageKlipy(pioche(await listeKlipy(theme), random));

  /** Contenu suivant d’une liste fixe : on la parcourt en entier avant d’y revenir. */
  const suivants = new Map<string, number>();
  const suivant = <T>(nom: string, choix: readonly T[]): T => {
    const rang = suivants.get(nom) ?? Math.floor(random() * choix.length);
    suivants.set(nom, rang + 1);
    return choix[rang % choix.length]!;
  };
  /** Deux essais : un fichier peut avoir été renommé sur Commons. */
  async function imageLibre(): Promise<ImageWeb | null> {
    for (let i = 0; i < 2; i++) {
      const { fichier, credit } = suivant('images', IMAGES_LIBRES);
      const image = await pret({ id: retenir(adresseImage(fichier)), video: false, source: credit });
      if (image) return image;
    }
    return null;
  }
  async function sonLibre(): Promise<SonWeb | null> {
    for (let i = 0; i < 2; i++) {
      const { fichier, credit, solution } = suivant('sons', SONS_LIBRES);
      const son = await pret({ id: retenir(adresseSon(fichier)), source: credit, solution });
      if (son) return son;
    }
    return null;
  }

  async function sonFreesound(query: string): Promise<Omit<SonWeb, 'solution'> | null> {
    const params = new URLSearchParams({
      query,
      filter: 'duration:[0.6 TO 12] license:"Creative Commons 0" is_explicit:false',
      fields: 'id,name,previews',
      page_size: '30',
      token: cle('freesound'),
    });
    const data = (await liste(`https://freesound.org/apiv2/search/?${params}`)) as {
      results?: Array<{ previews?: Record<string, unknown> }>;
    };
    const url = pioche(data?.results ?? [], random)?.previews?.['preview-hq-mp3'];
    return typeof url === 'string' && /^https:\/\/([a-z]+\.)?freesound\.org\//.test(url)
      ? { id: retenir(url), source: 'Freesound' }
      : null;
  }

  /** Clé courte (v3) dans l’adresse, ou jeton long (v4) dans l’en-tête : TMDB donne les deux. */
  const tmdb = (chemin: string, params: Record<string, string> = {}, garder = true) => {
    const c = cle('tmdb');
    const long = c.length > 60;
    const url = `https://api.themoviedb.org/3${chemin}?${new URLSearchParams(long ? params : { ...params, api_key: c })}`;
    return (garder ? liste : json)(url, long ? { headers: { Authorization: `Bearer ${c}` } } : undefined);
  };

  function lireFilm(f: Record<string, unknown>, resumeMin: number): FilmWeb | null {
    const [titre, resume, image, date] = [f.title, f.overview, f.backdrop_path, f.release_date];
    if (typeof titre !== 'string' || typeof resume !== 'string') return null;
    if (resume.length < resumeMin || (resumeMin > 0 && resume.length > 420)) return null;
    return {
      titre,
      resume,
      annee: typeof date === 'string' ? date.slice(0, 4) : '',
      image:
        typeof image === 'string' && /^\/[\w-]+\.jpg$/.test(image)
          ? retenir(`https://image.tmdb.org/t/p/w1280${image}`)
          : null,
    };
  }

  async function choisirVoix(): Promise<string> {
    try {
      const data = (await json('https://api.elevenlabs.io/v1/voices', {
        headers: { 'xi-api-key': cle('elevenlabs') },
      })) as { voices?: Array<{ voice_id?: string; category?: string; labels?: { gender?: string } }> };
      const incluses = (data.voices ?? []).filter((v) => v.voice_id && v.category === 'premade');
      return (incluses.find((v) => v.labels?.gender === 'male') ?? incluses[0])?.voice_id ?? VOIX_SECOURS;
    } catch {
      return VOIX_SECOURS;
    }
  }

  async function prononcer(texte: string, fichier: string): Promise<FichierWeb | null> {
    const id = await (voixChoisie ??= choisirVoix());
    const res = await appeler(`https://api.elevenlabs.io/v1/text-to-speech/${id}?output_format=mp3_44100_64`, {
      method: 'POST',
      headers: { 'xi-api-key': cle('elevenlabs'), 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text: texte,
        model_id: 'eleven_flash_v2_5',
        language_code: 'fr',
        voice_settings: { stability: 0.35, similarity_boost: 0.8, style: 0.6 },
      }),
    });
    if (!res.ok) return null;
    const data = Buffer.from(await res.arrayBuffer());
    if (data.length < 500) return null;
    mkdirSync(path.dirname(fichier), { recursive: true });
    writeFileSync(fichier, data);
    return { type: 'audio/mpeg', data };
  }

  let budget = { jour: '', reste: CARACTERES_PAR_JOUR };
  const cheminVoix = (texte: string) =>
    path.join(opts.dossier, `${createHash('sha256').update(texte).digest('hex').slice(0, 24)}.mp3`);
  async function direTexte(texte: string): Promise<FichierWeb | null> {
    const fichier = cheminVoix(texte);
    if (existsSync(fichier)) return { type: 'audio/mpeg', data: readFileSync(fichier) };
    if (!cle('elevenlabs')) return null;
    let attente = voix.get(fichier);
    if (!attente) {
      attente = prononcer(texte, fichier)
        .catch(() => null)
        .finally(() => voix.delete(fichier));
      voix.set(fichier, attente);
    }
    return attente;
  }

  async function bruit(nom: string): Promise<string | null> {
    const query = Object.hasOwn(TOUS_LES_BRUITS, nom) ? TOUS_LES_BRUITS[nom]! : null;
    if (!query) return null;
    const trouve = cle('freesound') ? await sonFreesound(query).then(pret, () => null) : null;
    if (trouve) return trouve.id;
    const libre = SONS_LIBRES.find((x) => x.bruit === nom);
    return (libre && (await pret({ id: retenir(adresseSon(libre.fichier)) }))?.id) ?? null;
  }

  const essais: Record<ServiceWeb, () => Promise<string>> = {
    async youtube() {
      // Lire une vidéo coûte 1 unité sur 10 000 ; une recherche en coûterait cent fois plus.
      const params = new URLSearchParams({ part: 'id', id: 'dQw4w9WgXcQ', key: cle('youtube') });
      await json(`https://www.googleapis.com/youtube/v3/videos?${params}`);
      return 'Clé acceptée : les chansons entières sont prêtes.';
    },
    async elevenlabs() {
      const son = await prononcer('PartyHub est prêt.', path.join(opts.dossier, 'essai.mp3'));
      if (!son) throw new Error('Réponse 401');
      return 'Clé acceptée : le présentateur a trouvé sa voix.';
    },
    async freesound() {
      if (!(await pret(await sonFreesound('duck')))) throw new Error('vide');
      return 'Clé acceptée : un bruit de canard a bien été téléchargé.';
    },
    async klipy() {
      if (!(await pret(await gifKlipy('party')))) throw new Error('vide');
      return 'Clé acceptée : un GIF a bien été téléchargé.';
    },
    async tmdb() {
      await tmdb('/configuration', {}, false);
      return 'Clé acceptée.';
    },
  };

  return {
    contenu,
    disponible: (s) => cle(s) !== '',
    async image(theme) {
      const gif = cle('klipy') ? await gifKlipy(theme).then(pret, () => null) : null;
      return gif ?? imageLibre();
    },
    async gif(theme) {
      return cle('klipy') ? gifKlipy(theme).then(pret, () => null) : null;
    },
    async gifs(recherche) {
      if (!cle('klipy')) return null;
      const trouves = await listeKlipy(recherche).catch(() => null);
      if (!trouves) return null;
      const images = trouves.flatMap((g) => imageKlipy(g) ?? []);
      return [...new Map(images.map((g) => [g.id, g])).values()].slice(0, GIFS_PAR_RECHERCHE);
    },
    async son({ query, solution }) {
      const bruit = cle('freesound') ? await sonFreesound(query).then(pret, () => null) : null;
      return bruit ? { ...bruit, solution } : sonLibre();
    },
    bruit,
    bruitsConnus: () =>
      cle('freesound') ? Object.keys(TOUS_LES_BRUITS) : SONS_LIBRES.flatMap((x) => (x.bruit ? [x.bruit] : [])),
    async vraiBruit(nom) {
      return contenu((await bruit(nom)) ?? '');
    },
    async voix(texte) {
      const propre = texte.replace(/\s+/g, ' ').trim().slice(0, 600);
      if (!propre || !(cle('elevenlabs') || existsSync(cheminVoix(propre)))) return null;
      const neuf = !existsSync(cheminVoix(propre));
      const jour = new Date().toDateString();
      if (budget.jour !== jour) budget = { jour, reste: CARACTERES_PAR_JOUR };
      if (neuf && propre.length > budget.reste) return null;
      if (neuf) budget.reste -= propre.length;
      if (!(await direTexte(propre))) return null;
      return retenir(`voix:${propre}`);
    },
    async filmConnu(): Promise<FilmWeb | null> {
      if (!cle('tmdb')) return null;
      try {
        const data = (await tmdb('/discover/movie', {
          language: 'fr-FR',
          include_adult: 'false',
          sort_by: 'vote_count.desc',
          page: String(1 + Math.floor(random() * 6)),
        })) as { results?: Array<Record<string, unknown>> };
        const films = (data.results ?? []).flatMap((f) => lireFilm(f, 0) ?? []);
        return pioche(films, random) ?? null;
      } catch {
        return null;
      }
    },
    async vedettes(combien) {
      if (!cle('tmdb')) return [];
      const pages = await Promise.allSettled(
        [1, 2, 3, 4].map((page) => tmdb('/person/popular', { language: 'fr-FR', page: String(page) })),
      );
      const gens = pages.flatMap((p) =>
        p.status === 'fulfilled' ? ((p.value as { results?: Array<Record<string, unknown>> }).results ?? []) : [],
      );
      const toutes = gens.flatMap((g): VedetteWeb[] => {
        const films = (Array.isArray(g.known_for) ? (g.known_for as Array<Record<string, unknown>>) : [])
          // Un nom inconnu en France ferait une manche ennuyeuse : on garde ceux dont les films ont vraiment été vus.
          .filter((f) => typeof f.vote_count === 'number' && f.vote_count > 3000)
          .map((f) => (typeof f.title === 'string' ? f.title : f.name))
          .filter((t): t is string => typeof t === 'string');
        if (g.adult === true || typeof g.name !== 'string' || films.length < 2) return [];
        const photo =
          typeof g.profile_path === 'string' && /^\/[\w-]+\.jpg$/.test(g.profile_path) ? g.profile_path : null;
        return [
          {
            nom: g.name,
            films,
            femme: g.gender === 1,
            photo: photo && retenir(`https://image.tmdb.org/t/p/w342${photo}`),
          },
        ];
      });
      const sorties: VedetteWeb[] = [];
      while (sorties.length < combien && toutes.length > 0)
        sorties.push(toutes.splice(Math.floor(random() * toutes.length), 1)[0]!);
      return sorties;
    },
    async film(): Promise<FilmWeb | null> {
      if (!cle('tmdb')) return null;
      try {
        // Des films que personne n’a vus : comédies, horreur et science-fiction, mal notés, avec un résumé français.
        const data = (await tmdb('/discover/movie', {
          language: 'fr-FR',
          include_adult: 'false',
          with_genres: pioche(['27,35', '878,35', '27', '878', '35'], random)!,
          'vote_average.lte': '5.6',
          'vote_count.gte': '25',
          page: String(1 + Math.floor(random() * 12)),
        })) as { results?: Array<Record<string, unknown>> };
        const films = (data.results ?? []).flatMap((f) => lireFilm(f, 70) ?? []);
        return pioche(films, random) ?? null;
      } catch {
        return null;
      }
    },
    dire: direTexte,
    async tester(service) {
      if (!cle(service)) return { ok: false, message: 'Aucune clé enregistrée.' };
      try {
        return { ok: true, message: await essais[service]() };
      } catch (err) {
        // Le message ne reprend jamais l’adresse appelée : elle peut contenir la clé.
        const code = err instanceof Error ? /^Réponse (\d+)$/.exec(err.message)?.[1] : undefined;
        if (code === '400' || code === '401' || code === '403')
          return { ok: false, message: 'Clé refusée. Vérifiez qu’elle est entière et que le service est bien activé.' };
        if (code === '429')
          return { ok: false, message: 'Quota gratuit épuisé pour le moment. La clé, elle, est bonne.' };
        if (code) return { ok: false, message: `Le service répond par une erreur (${code}). Réessayez plus tard.` };
        if (err instanceof Error && err.message === 'vide')
          return { ok: false, message: 'Clé acceptée, mais le service n’a rien renvoyé d’utilisable.' };
        return { ok: false, message: 'Service injoignable. Vérifiez l’accès à internet du serveur.' };
      }
    },
  };
}
