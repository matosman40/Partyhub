import type { DemandeParoles, KaraokeLigne } from '@partyhub/games';
import { lireLrc } from './extraits.js';

/**
 * Paroles de n’importe quelle chanson, d’après le titre de sa vidéo (LRCLIB, gratuit, sans clé). Une vidéo de karaoké
 * ne dit pas proprement ce qu’elle contient (« KARAOKÉ Michel SARDOU - Les lacs… [HD] ») : on nettoie, on cherche, et
 * l’on ne garde que les réponses qui portent vraiment sur cette chanson.
 */
const API = 'https://lrclib.net/api/search';
const TIMEOUT_MS = 9000;
const AGENT = 'PartyHub (https://github.com/matosman40/Partyhub)';
const MAX_VERSIONS = 4;
const MAX_CONNUES = 200;

interface Reponse {
  trackName?: unknown;
  artistName?: unknown;
  duration?: unknown;
  syncedLyrics?: unknown;
  plainLyrics?: unknown;
}

const BRUIT =
  /\b(?:karaok[eé]s?|instrumentale?|playback|lyrics?|avec|with|sans|paroles?|sous titres?|clip|officiel(?:le)?|official|video|vid[eé]o|audio|music|hd|hq|4k|remaster(?:ed|is[eé]e?)?|version|live|cover|backing track|sing along|ch(?:œ|oe)urs?|tv|karafun|sing king|top 50)\b/giu;

const mots = (texte: string): string[] =>
  texte
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/œ/gi, 'oe')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(' ')
    .filter(Boolean);

/** « KARAOKÉ Michel SARDOU - Les lacs du Connemara (HD) » → « Michel SARDOU Les lacs du Connemara ». */
export function nettoyerTitre(titre: string): string {
  const net = titre
    .replace(/[([{][^)\]}]*[)\]}]/g, ' ')
    .replace(BRUIT, ' ')
    .replace(/[|•·*_~#"«»–—:-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return net || titre;
}

/** Part des mots de `a` présents dans `b`, de 0 à 1. */
const part = (a: string[], b: ReadonlySet<string>) => (a.length ? a.filter((m) => b.has(m)).length / a.length : 0);

/** Paroles sans minutage : réparties sur la chanson, au prorata de leur longueur. Le chanteur les recale d’un doigt. */
export function repartir(texte: string, dureeSec: number): KaraokeLigne[] {
  const lignes = texte
    .split(/\r?\n/)
    .map((l) => l.trim().slice(0, 120))
    .filter(Boolean)
    .slice(0, 200);
  const poids = lignes.map((l) => 12 + l.length);
  const total = poids.reduce((a, b) => a + b, 0);
  // Presque toutes les chansons ont une introduction et une fin sans voix.
  const debut = dureeSec * 0.07;
  const utile = dureeSec * 0.86;
  let avant = 0;
  return lignes.map((l, i) => {
    const t = Math.round((debut + (utile * avant) / total) * 1000);
    avant += poids[i]!;
    return { t, texte: l };
  });
}

/** Réponses utiles, de la meilleure à la moins bonne : le bon titre, le bon artiste, minutées, à la bonne durée. */
export function classer(reponses: readonly Reponse[], demande: DemandeParoles): KaraokeLigne[][] {
  const voulus = new Set([...mots(demande.title), ...mots(demande.channel), ...mots(demande.query ?? '')]);
  const duree = demande.durationSec;
  const notees = reponses.flatMap((r) => {
    const titre = mots(nettoyerTitre(String(r.trackName ?? '')));
    const ressemble = part(titre, voulus);
    if (ressemble < 0.7) return [];
    const synchro = typeof r.syncedLyrics === 'string' && r.syncedLyrics.trim() !== '';
    const texte = typeof r.plainLyrics === 'string' && r.plainLyrics.trim() !== '';
    if (!synchro && !texte) return [];
    const longueur = typeof r.duration === 'number' ? r.duration : null;
    const ecart = duree !== null && longueur !== null ? Math.abs(longueur - duree) : 20;
    const note =
      ressemble * 40 +
      // Un titre court (« Belle ») se retrouve partout : l’artiste départage, et les mots en trop pèsent.
      Math.min(titre.length, 6) * 4 +
      part(mots(String(r.artistName ?? '')), voulus) * 60 +
      (synchro ? 45 : 0) -
      Math.min(ecart, 60) * 0.7;
    const lignes = synchro
      ? lireLrc(r.syncedLyrics as string)
      : repartir(r.plainLyrics as string, duree ?? longueur ?? 210);
    return lignes.some((l) => l.texte) ? [{ note, lignes }] : [];
  });
  notees.sort((a, b) => b.note - a.note);
  const vues = new Set<string>();
  return notees
    .filter(({ lignes }) => {
      const cle = `${lignes[0]!.t}:${lignes.length}`;
      return vues.has(cle) ? false : vues.add(cle);
    })
    .slice(0, MAX_VERSIONS)
    .map((n) => n.lignes);
}

export type ChercherParoles = (demande: DemandeParoles) => Promise<KaraokeLigne[][]>;

export function createParolesWeb(fetchFn: typeof fetch = fetch): ChercherParoles {
  const connues = new Map<string, KaraokeLigne[][]>();
  async function lire(q: string): Promise<Reponse[]> {
    const res = await fetchFn(`${API}?${new URLSearchParams({ q })}`, {
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: { 'User-Agent': AGENT },
    });
    if (!res.ok) throw new Error(`Réponse ${res.status}`);
    const data: unknown = await res.json();
    return Array.isArray(data) ? (data as Reponse[]) : [];
  }
  return async (demande) => {
    const cle = `${demande.source}:${demande.videoId}`;
    const deja = connues.get(cle);
    if (deja) return deja;
    const titre = nettoyerTitre(demande.title);
    // Le titre de la vidéo d’abord ; la recherche tapée ensuite ; puis sans l’artiste, si le titre a deux parties.
    const parties = demande.title.split(/\s[-–—|]\s/).map(nettoyerTitre);
    const essais = [titre, nettoyerTitre(demande.query ?? ''), `${demande.channel} ${titre}`, ...parties.reverse()];
    let panne: unknown = null;
    for (const q of new Set(essais.map((e) => e.trim().slice(0, 100)).filter((e) => e.length > 1))) {
      try {
        const versions = classer(await lire(q), demande);
        if (versions.length === 0) continue;
        if (connues.size >= MAX_CONNUES) connues.delete(connues.keys().next().value!);
        connues.set(cle, versions);
        return versions;
      } catch (err) {
        panne = err;
      }
    }
    if (panne) throw panne;
    return [];
  };
}
