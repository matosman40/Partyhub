import { z } from 'zod';
import { ROLES, type Replique, type Role, type Scene } from './scenes.js';
import type { FilmId } from './films.js';
import raw from './repliques.fr.json' with { type: 'json' };

/**
 * Découpe d’un film en scènes à doubler, d’après ses sous-titres anglais : des centaines d’extraits sans rien écrire à
 * la main. Les sous-titres ne servent qu’aux minutages et à deviner qui parle ; les textes viennent de notre banque de
 * répliques, choisies à la longueur de chaque prise de parole.
 */

export interface SousTitre {
  debut: number;
  fin: number;
  texte: string;
}

const TEXTES = z.object({ questions: z.array(z.string()), repliques: z.array(z.string()) }).parse(raw);
export type Banque = Readonly<Record<'questions' | 'repliques', readonly string[]>>;
export const BANQUE: Banque = TEXTES;

const HEURE = /(\d{1,2}):(\d{2}):(\d{2})(?:[.,](\d{1,3}))?/;

function secondes(texte: string): number | null {
  const m = HEURE.exec(texte);
  if (!m) return null;
  return Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) + Number((m[4] ?? '0').padEnd(3, '0')) / 1000;
}

/** Lit un fichier SRT, même un peu abîmé : un bloc illisible est sauté. */
export function lireSrt(srt: string): SousTitre[] {
  const out: SousTitre[] = [];
  for (const bloc of srt.replace(/\r/g, '').split(/\n\s*\n/)) {
    const lignes = bloc.split('\n').map((l) => l.trim());
    const i = lignes.findIndex((l) => l.includes('-->'));
    if (i < 0) continue;
    const [a, b] = lignes[i]!.split('-->').map((x) => secondes(x));
    const texte = lignes
      .slice(i + 1)
      .join('\n')
      .replace(/<[^>]+>/g, '')
      .trim();
    if (a == null || b == null || b <= a || !texte) continue;
    out.push({ debut: a, fin: b, texte });
  }
  return out.sort((x, y) => x.debut - y.debut);
}

/** Passages qui n’ont rien à faire dans une soirée, et chansons ou bruits que personne ne dit. */
const ECARTE =
  /suicid|\brap(e|ed|ist)\b|\bn[i1]gg|\bnegro|\bcolou?red\b|\bjaps?\b|\bnazi|concentration camp|\bchild|\bkids?\b|\bbab(y|ies)\b|little (girl|boy)|schoolgirl/i;
const MUET = /♪|^[[(][^)\]]*[)\]]$|^radio:|^tv:|narrator/i;

/** Scène découpée, avec les sous-titres d’où elle vient : ils servent à trouver qui parle, puis sont oubliés. */
export interface SceneBrute extends Scene {
  titres: SousTitre[];
}

interface Parole {
  debut: number;
  fin: number;
  role: Role;
  question: boolean;
}

const autre = (r: Role): Role => (r === 'A' ? 'B' : 'A');

/** Attribue chaque sous-titre à une voix : tirets et noms quand il y en a, sinon chacun son tour, phrase par phrase. */
export function paroles(titres: readonly SousTitre[]): Parole[] {
  const out: Parole[] = [];
  const noms: string[] = [];
  let role: Role = 'A';
  let finie = true;
  const dire = (debut: number, fin: number, texte: string, qui: Role) => {
    const avant = out[out.length - 1];
    const question = texte.trim().endsWith('?');
    // Une même voix qui enchaîne garde une seule réplique, plus facile à suivre.
    if (avant && avant.role === qui && debut - avant.fin < 0.7 && fin - avant.debut < 9) {
      avant.fin = fin;
      avant.question = question;
    } else out.push({ debut, fin, role: qui, question });
    role = qui;
    finie = /[.!?…"”]$/.test(texte.trim()) && !/\.\.\.$/.test(texte.trim());
  };
  for (const t of titres) {
    const tirets = t.texte.split('\n').filter((l) => /^[-–—]/.test(l));
    if (tirets.length === 2) {
      const total = tirets[0]!.length + tirets[1]!.length;
      const coupe = t.debut + (t.fin - t.debut) * Math.min(0.75, Math.max(0.25, tirets[0]!.length / total));
      const premier = finie ? autre(role) : role;
      dire(t.debut, coupe - 0.05, tirets[0]!, premier);
      dire(coupe + 0.05, t.fin, tirets[1]!, autre(premier));
      continue;
    }
    const nom = /^([A-Z][A-Z' ]{1,18}\d?):/.exec(t.texte)?.[1];
    if (nom) {
      if (!noms.includes(nom)) noms.push(nom);
      dire(t.debut, t.fin, t.texte, noms.indexOf(nom) % 2 === 0 ? 'A' : 'B');
      continue;
    }
    dire(t.debut, t.fin, t.texte, finie ? autre(role) : role);
  }
  return out;
}

const DUREE_MIN = 14;
const DUREE_MAX = 27;
const SILENCE_MAX = 4.5;

/** Toutes les scènes possibles d’un film, sans chevauchement, chacune avec assez d’échanges pour deux voix. */
export function decouper(film: FilmId, titres: readonly SousTitre[]): SceneBrute[] {
  const out: SceneBrute[] = [];
  let i = 0;
  while (i < titres.length) {
    const groupe: SousTitre[] = [];
    let j = i;
    for (; j < titres.length; j++) {
      const t = titres[j]!;
      const avant = groupe[groupe.length - 1];
      if (MUET.test(t.texte) || t.fin - t.debut > 9) break;
      if (avant && t.debut - avant.fin > SILENCE_MAX) break;
      if (groupe.length > 0 && t.fin - groupe[0]!.debut > DUREE_MAX - 2) break;
      groupe.push(t);
    }
    const suite = Math.max(j, i + 1);
    const propre = groupe.length > 0 && !groupe.some((t) => ECARTE.test(t.texte));
    const dits = propre ? paroles(groupe).filter((p) => p.fin - p.debut >= 0.7) : [];
    if (dits.length > 0) {
      const debut = Math.max(0, dits[0]!.debut - 1);
      const fin = dits[dits.length - 1]!.fin + 0.8;
      const parRole = { A: 0, B: 0, C: 0, D: 0 };
      for (const p of dits) parRole[p.role]++;
      const parle = dits.reduce((n, p) => n + p.fin - p.debut, 0);
      if (
        fin - debut >= DUREE_MIN &&
        fin - debut <= DUREE_MAX + 1 &&
        dits.length <= 12 &&
        parRole.A >= 2 &&
        parRole.B >= 2 &&
        parle / (fin - debut) > 0.45
      ) {
        // Le premier à parler est toujours le rôle A.
        const inverse = dits[0]!.role === 'B';
        out.push({
          id: `${film}-${Math.round(debut)}`,
          film,
          titre: '',
          roles: { A: 'Première voix', B: 'Deuxième voix' },
          muette: true,
          titres: groupe,
          debut,
          fin,
          repliques: dits.map(
            (p) => [inverse ? autre(p.role) : p.role, p.debut, p.fin, p.question ? '?' : ''] as Replique,
          ),
        });
      }
    }
    i = suite;
  }
  return out;
}

/** Débit confortable, en caractères par seconde. */
const DEBIT = 14;

/**
 * Remplit une scène découpée avec des répliques de la banque : la plus longue qui tient dans le temps donné, jamais deux
 * fois la même. Le résultat n’a aucun sens, et c’est le but.
 */
export function souffler(
  repliques: readonly Replique[],
  banque: Banque,
  dejaDit: ReadonlySet<string>,
  random: () => number,
): string[] {
  const pris = new Set(dejaDit);
  return repliques.map(([, debut, fin, genre]) => {
    const place = Math.max(5, (fin - debut) * DEBIT + 3);
    const source = genre === '?' ? banque.questions : banque.repliques;
    const tiennent = source.filter((t) => t.length <= place);
    const libres = tiennent.filter((t) => !pris.has(t));
    const choix = (libres.length > 0 ? libres : tiennent.length > 0 ? tiennent : [...source])
      .slice()
      .sort((a, b) => b.length - a.length)
      .slice(0, 6);
    const texte = choix[Math.floor(random() * choix.length)]!;
    pris.add(texte);
    return texte;
  });
}

/** Une ligne par prise de parole : « - Oui. - Non. » en fait deux. */
export function lignesDites(titres: readonly SousTitre[]): SousTitre[] {
  return titres.flatMap((t) => {
    const l = t.texte.split('\n').filter((x) => /^[-–—]/.test(x));
    if (l.length !== 2) return [{ ...t, texte: t.texte.replace(/\s+/g, ' ') }];
    const part = Math.min(0.75, Math.max(0.25, l[0]!.length / (l[0]!.length + l[1]!.length)));
    const coupe = t.debut + (t.fin - t.debut) * part;
    return [
      { debut: t.debut, fin: coupe - 0.05, texte: l[0]! },
      { debut: coupe + 0.05, fin: t.fin, texte: l[1]! },
    ];
  });
}

const REPONSE = z.object({
  scenes: z.array(
    z.object({
      n: z.number().int(),
      personnages: z.array(z.string().trim().min(1).max(40)).min(1).max(8),
      qui: z.array(z.number().int().min(0).max(7)),
    }),
  ),
});

export function demandeVoix(scenes: readonly SceneBrute[], titreDe: (film: FilmId) => string): string {
  return scenes
    .map(
      (s, n) =>
        `Scène ${n} (${titreDe(s.film)}, à ${Math.floor(s.debut / 60)} min)\n${lignesDites(s.titres)
          .map((l, i) => `${i}. ${l.texte}`)
          .join('\n')}`,
    )
    .join('\n\n');
}

/** Applique la réponse de l’IA. Une scène douteuse (mauvais compte, une seule voix, plus de quatre) est écartée. */
export function attribuer(scenes: readonly SceneBrute[], brut: unknown): Scene[] {
  const lu = REPONSE.safeParse(brut);
  if (!lu.success) return [];
  return lu.data.scenes.flatMap(({ n, personnages, qui }) => {
    const s = scenes[n];
    if (!s) return [];
    const lignes = lignesDites(s.titres);
    if (qui.length !== lignes.length || qui.some((q) => q >= personnages.length)) return [];
    const ordre = [...new Set(qui)];
    if (ordre.length < 2 || ordre.length > ROLES.length) return [];
    const repliques: Array<[Role, number, number, string]> = [];
    lignes.forEach((l, i) => {
      const role = ROLES[ordre.indexOf(qui[i]!)]!;
      const avant = repliques[repliques.length - 1];
      const genre = l.texte.trim().endsWith('?') ? '?' : '';
      if (avant && avant[0] === role && l.debut - avant[2] < 0.7 && l.fin - avant[1] < 9) {
        avant[2] = l.fin;
        avant[3] = genre;
      } else repliques.push([role, l.debut, l.fin, genre]);
    });
    if (repliques.length > 14) return [];
    const { titres: _titres, ...scene } = s;
    const roles = Object.fromEntries(ordre.map((q, i) => [ROLES[i]!, personnages[q]!.slice(0, 26)]));
    return [{ ...scene, id: `${s.id}-ia`, roles, repliques }];
  });
}
