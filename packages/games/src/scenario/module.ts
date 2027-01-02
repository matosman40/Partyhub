import { z } from 'zod';
import {
  dureeScenario,
  JETON_JOUEUR,
  lireNombre,
  type Etape,
  type EtapeDe,
  type GameContext,
  type GameModule,
  type PlayerRef,
  type Scenario,
  type ScoreEntry,
} from '@partyhub/shared';
import { addPoints, directory, everyConnectedDone, fail, ok, rankEntries, shuffle } from '../common/engine.js';
import { communs, entrer, memeChose, nom, passer, rang, SUITE, type EtatSoiree } from '../common/soiree.js';

/**
 * Moteur des jeux créés par les joueurs. Il lit un scénario (des données validées) et joue ses étapes une par une ; il
 * décide seul des tirages, des votes et des points. Un jeu créé n’apporte jamais de code.
 */
export type ScenarioPhase =
  | 'ready'
  /** Chacun répond, écrit ou vote sur son téléphone. */
  | 'saisie'
  /** La roue tourne. */
  | 'tirage'
  /** Un gage est en cours, on attend le verdict. */
  | 'gage'
  /** On attend que quelqu’un désigne un joueur. */
  | 'choix'
  | 'bilan'
  | 'final';
export type Issue = 'reussi' | 'rate' | 'egalite';

export const TEXTE_MAX = 120;
export const ROUE_MS = 6500;
const CHOIX_MS = 30_000;
/** Un gage sans verdict ne bloque pas la soirée : au bout de ce temps, il est raté. */
export const VERDICT_MAX_MS = 300_000;
const GAGE_SANS_VERDICT_MS = 25_000;
const OUI_NON = ['Oui', 'Non'] as const;

const reponseSchema = z.object({ valeur: z.union([z.string().trim().min(1).max(TEXTE_MAX), z.number().int()]) });
const verdictSchema = z.object({ ok: z.boolean() });
const designerSchema = z.object({ id: z.string().max(80) });
const videSchema = z.object({}).strict();

export interface LigneBilan {
  /** Nom du joueur, ou null quand la réponse est anonyme. */
  qui: string | null;
  texte: string;
  bon: boolean;
  /** Nombre de voix, quand c’est un vote. */
  voix?: number;
  votants?: string[];
}
interface CaseRoue {
  texte: string;
  poids: number;
  points: number;
  gage: boolean;
}

export interface ScenarioState extends EtatSoiree {
  phase: ScenarioPhase;
  tours: number;
  tour: number;
  /** Étape en cours dans le scénario. -1 avant la première. */
  index: number;
  /** Ligne tirée dans la liste de l’étape (question, consigne ou gage). */
  ligne: number;
  designe: string | null;
  precedent: string | null;
  issue: Issue | null;
  gagnants: string[];
  /** Textes de la dernière étape « Écrire », pour le vote qui suit. */
  textes: Array<{ auteur: string; texte: string }>;
  /** Lignes déjà sorties, par étape. */
  tires: Record<string, number[]>;
  /** Joueurs déjà passés avec « chacun son tour ». */
  passes: string[];
  reponses: Record<string, string | number>;
  /** Options du vote en cours : un joueur, un numéro de texte, ou oui / non. */
  options: string[];
  cases: CaseRoue[];
  gagnante: number;
  /** Gage en cours : l’étape « Gage », ou une case de la roue. */
  epreuve: { texte: string; points: number; validation: 'groupe' | 'vote' | 'aucune'; cibles: string[] } | null;
  lignes: LigneBilan[];
  /** Phrase du bilan. */
  mot: string;
}

const ids = (s: ScenarioState) => Object.keys(s.players);
const tirer = <T>(liste: readonly T[], random: () => number): T =>
  liste[Math.min(liste.length - 1, Math.floor(random() * liste.length))]!;
const pluriel = (n: number) => `${n} point${Math.abs(n) > 1 ? 's' : ''}`;

export const scenarioSettingsSchema = (tours: number) =>
  z.object({ tours: z.number().int().min(1).max(20).default(tours) });
export type ScenarioSettings = { tours: number };

export function createScenarioGame(
  jeu: Scenario,
  options: { id: string; version?: number; auteur?: string; listed?: boolean },
): GameModule<ScenarioState, ScenarioSettings> {
  const reglages = scenarioSettingsSchema(jeu.tours);
  const etapeDe = (s: ScenarioState): Etape | undefined => jeu.etapes[s.index];
  const manuel = (e: Etape) => jeu.mode === 'manuel' || (jeu.mode === 'hybride' && e.suite === 'manuel');
  const avecNom = (s: ScenarioState, texte: string) =>
    texte.replaceAll(JETON_JOUEUR, s.designe && s.designe in s.players ? nom(s, s.designe) : 'quelqu’un');

  /** Ligne au hasard, sans reprise tant que toutes ne sont pas passées. */
  function piocher(s: ScenarioState, cle: string, total: number, ctx: GameContext): [ScenarioState, number] {
    const deja = s.tires[cle] ?? [];
    const reste = Array.from({ length: total }, (_, i) => i).filter((i) => !deja.includes(i));
    const neuf = reste.length === 0;
    const i = tirer(neuf ? Array.from({ length: total }, (_, k) => k) : reste, ctx.random);
    return [{ ...s, tires: { ...s.tires, [cle]: neuf ? [i] : [...deja, i] } }, i];
  }

  const designer = (s: ScenarioState, id: string): ScenarioState => ({
    ...s,
    precedent: s.designe === id ? s.precedent : s.designe,
    designe: id,
  });
  /** Le joueur désigné, ou un joueur tiré au sort si personne ne l’est. */
  function assurer(s: ScenarioState, ctx: GameContext): ScenarioState {
    if (s.designe && s.designe in s.players) return s;
    return designer(s, tirer(presents(s, ctx), ctx.random));
  }
  /** Les joueurs connectés ; à défaut, tout le monde. */
  function presents(s: ScenarioState, ctx: GameContext): string[] {
    const la = ctx.connectedPlayerIds().filter((id) => id in s.players);
    return la.length > 0 ? la : ids(s);
  }

  function bilan(s: ScenarioState, ms: number, ctx: GameContext): ScenarioState {
    return passer(s, 'bilan', manuel(etapeDe(s)!) ? 0 : ms, ctx);
  }

  const condition = (s: ScenarioState, e: Etape) => e.si === 'toujours' || e.si === s.issue;

  /** Passe à l’étape suivante qui peut se jouer. */
  function suivante(depart: ScenarioState, ctx: GameContext): ScenarioState {
    let s = depart;
    const pas = jeu.etapes.length * s.tours + 1;
    for (let n = 0; n < pas; n++) {
      s = { ...s, index: s.index + 1 };
      if (s.index >= jeu.etapes.length) {
        if (s.tour >= s.tours) break;
        s = { ...s, tour: s.tour + 1, index: 0 };
      }
      const e = jeu.etapes[s.index]!;
      if (!e.actif || !condition(s, e)) continue;
      const ouverte = ouvrir({ ...s, reponses: {}, options: [], lignes: [], mot: '', epreuve: null }, e, ctx);
      if (ouverte) return ouverte;
    }
    return passer(s, 'final', 0, ctx);
  }

  /** Ouvre une étape. Null si elle n’a pas de sens maintenant (un vote sans texte à départager). */
  function ouvrir(s0: ScenarioState, e: Etape, ctx: GameContext): ScenarioState | null {
    switch (e.type) {
      case 'question': {
        const [s, ligne] = piocher(s0, e.id, e.questions.length, ctx);
        return passer({ ...s, ligne }, 'saisie', e.duree * 1000, ctx);
      }
      case 'texte': {
        const [s, ligne] = piocher(s0, e.id, e.consignes.length, ctx);
        return passer({ ...s, ligne, textes: [] }, 'saisie', e.duree * 1000, ctx);
      }
      case 'vote': {
        const choix =
          e.cible === 'ouinon'
            ? ['0', '1']
            : e.cible === 'joueurs'
              ? ids(s0)
              : shuffle(
                  s0.textes.map((_, i) => String(i)),
                  ctx.random,
                );
        if (choix.length < 2) return null;
        return passer({ ...s0, options: choix }, 'saisie', e.duree * 1000, ctx);
      }
      case 'roue':
        return ouvrirRoue(s0, e, ctx);
      case 'gage': {
        const [s1, ligne] = piocher(s0, e.id, e.gages.length, ctx);
        const s = e.qui === 'hasard' ? designer(s1, tirer(presents(s1, ctx), ctx.random)) : assurer(s1, ctx);
        return lancerGage(
          { ...s, ligne },
          {
            texte: e.gages[ligne]!,
            points: e.points,
            validation: e.validation,
            cibles: e.qui === 'tous' ? ids(s) : [s.designe!],
          },
          e.duree * 1000,
          ctx,
        );
      }
      case 'joueur':
        return ouvrirJoueur(s0, e, ctx);
      case 'points':
        return compterPoints(s0, e, ctx);
      case 'annonce':
        // Le compte à rebours a toujours une fin, même quand la suite attend un appui.
        return e.rebours ? passer(s0, 'bilan', e.duree * 1000, ctx) : bilan(s0, e.duree * 1000, ctx);
    }
  }

  function ouvrirRoue(s0: ScenarioState, e: EtapeDe<'roue'>, ctx: GameContext): ScenarioState | null {
    if (e.source === 'joueurs') {
      const la = presents(s0, ctx);
      const cases = la.map((id) => ({ texte: nom(s0, id), poids: 1, points: 0, gage: false }));
      const gagnante = la.indexOf(tirer(la, ctx.random));
      return passer({ ...s0, cases, gagnante, options: la }, 'tirage', ROUE_MS, ctx);
    }
    const actives = e.cases.flatMap((c, i) => (c.actif ? [i] : []));
    const deja = s0.tires[e.id] ?? [];
    const reste = e.repetition ? actives : actives.filter((i) => !deja.includes(i));
    const pool = reste.length > 0 ? reste : actives;
    const somme = pool.reduce((n, i) => n + e.cases[i]!.poids, 0);
    let x = ctx.random() * somme;
    const sortie = pool.find((i) => (x -= e.cases[i]!.poids) < 0) ?? pool.at(-1)!;
    const s = assurer(s0, ctx);
    return passer(
      {
        ...s,
        tires: { ...s.tires, [e.id]: reste.length > 0 ? [...deja, sortie] : [sortie] },
        cases: pool.map((i) => e.cases[i]!),
        gagnante: pool.indexOf(sortie),
      },
      'tirage',
      ROUE_MS,
      ctx,
    );
  }

  function finRoue(s: ScenarioState, e: EtapeDe<'roue'>, ctx: GameContext): ScenarioState {
    const c = s.cases[s.gagnante]!;
    if (e.source === 'joueurs') {
      const s1 = designer(s, s.options[s.gagnante]!);
      return bilan({ ...s1, mot: nom(s1, s1.designe!) }, 6000, ctx);
    }
    if (c.gage) {
      return lancerGage(
        s,
        { texte: c.texte, points: Math.max(0, c.points), validation: 'groupe', cibles: [s.designe!] },
        0,
        ctx,
      );
    }
    const points = c.points === 0 ? s.points : donner(s, [s.designe!], c.points);
    const suite =
      c.points === 0 ? '' : ` ${nom(s, s.designe!)} : ${c.points > 0 ? '+' : '−'}${pluriel(Math.abs(c.points))}`;
    return bilan({ ...s, points, mot: `${c.texte}${suite ? '.' : ''}${suite}` }, 7000, ctx);
  }

  /** Ajoute des points ; un total ne descend pas sous zéro. */
  const donner = (s: ScenarioState, qui: readonly string[], n: number) =>
    qui.filter((id) => id in s.players).reduce((p, id) => ({ ...p, [id]: Math.max(0, (p[id] ?? 0) + n) }), s.points);

  function lancerGage(
    s: ScenarioState,
    epreuve: NonNullable<ScenarioState['epreuve']>,
    ms: number,
    ctx: GameContext,
  ): ScenarioState {
    return passer({ ...s, epreuve, reponses: {} }, 'gage', ms || attenteGage(epreuve), ctx);
  }
  const attenteGage = (e: NonNullable<ScenarioState['epreuve']>) =>
    e.validation === 'aucune' ? GAGE_SANS_VERDICT_MS : VERDICT_MAX_MS;

  function verdict(s: ScenarioState, issue: Issue, ctx: GameContext): ScenarioState {
    const e = s.epreuve!;
    const gagne = issue === 'reussi';
    const quoi = e.cibles.length > 1 ? 'Tout le monde' : nom(s, e.cibles[0]!);
    return bilan(
      {
        ...s,
        issue,
        gagnants: gagne ? e.cibles : [],
        points: gagne ? donner(s, e.cibles, e.points) : s.points,
        mot: gagne
          ? `Réussi !${e.points > 0 ? ` ${quoi} : +${pluriel(e.points)}` : ''}`
          : issue === 'egalite'
            ? 'Égalité : ni réussi, ni raté.'
            : 'Raté !',
      },
      6000,
      ctx,
    );
  }

  /** Fin du temps d’un gage : le chrono est passé, mais on laisse encore le temps de trancher. */
  function finGage(s: ScenarioState, ctx: GameContext): ScenarioState {
    const e = s.epreuve!;
    if (e.validation === 'aucune') return verdict(s, 'reussi', ctx);
    if (e.validation === 'vote' && Object.keys(s.reponses).length > 0) return depouillerGage(s, ctx);
    if (s.dureeMs < VERDICT_MAX_MS) return passer(s, 'gage', VERDICT_MAX_MS, ctx);
    return verdict(s, 'rate', ctx);
  }
  function depouillerGage(s: ScenarioState, ctx: GameContext): ScenarioState {
    const voix = Object.values(s.reponses);
    const oui = voix.filter((v) => v === 0).length;
    const non = voix.length - oui;
    return verdict(s, oui > non ? 'reussi' : oui === non ? 'egalite' : 'rate', ctx);
  }
  /** Qui juge un gage : tous, sauf celui qui le fait (à moins que tout le monde ne le fasse). */
  const juges = (s: ScenarioState) => {
    const cibles = s.epreuve?.cibles ?? [];
    return cibles.length >= ids(s).length ? ids(s) : ids(s).filter((id) => !cibles.includes(id));
  };

  function ouvrirJoueur(s0: ScenarioState, e: EtapeDe<'joueur'>, ctx: GameContext): ScenarioState {
    const la = presents(s0, ctx);
    if (e.comment === 'choix') return passer(s0, 'choix', CHOIX_MS, ctx);
    let s = s0;
    let id: string;
    if (e.comment === 'chacun') {
      const reste = la.filter((x) => !s0.passes.includes(x));
      id = tirer(reste.length > 0 ? reste : la, ctx.random);
      s = { ...s0, passes: reste.length > 0 ? [...s0.passes, id] : [id] };
    } else if (e.comment === 'premier' || e.comment === 'dernier') {
      id = tirer(extremes(s0, e.comment, la), ctx.random);
    } else if (e.comment === 'precedent' && s0.precedent && s0.precedent in s0.players) {
      id = s0.precedent;
    } else {
      id = tirer(la, ctx.random);
    }
    return bilan({ ...designer(s, id), mot: nom(s, id) }, 5000, ctx);
  }
  function extremes(s: ScenarioState, lequel: 'premier' | 'dernier', parmi: readonly string[]): string[] {
    const valeurs = parmi.map((id) => s.points[id] ?? 0);
    const cible = lequel === 'premier' ? Math.max(...valeurs) : Math.min(...valeurs);
    return parmi.filter((id) => (s.points[id] ?? 0) === cible);
  }

  function compterPoints(s: ScenarioState, e: EtapeDe<'points'>, ctx: GameContext): ScenarioState {
    const qui =
      e.qui === 'tous'
        ? ids(s)
        : e.qui === 'gagnants'
          ? s.gagnants.filter((id) => id in s.players)
          : e.qui === 'designe'
            ? s.designe && s.designe in s.players
              ? [s.designe]
              : []
            : extremes(s, e.qui, ids(s));
    const points =
      e.operation === 'doubler'
        ? qui.reduce((p, id) => ({ ...p, [id]: (p[id] ?? 0) * 2 }), s.points)
        : donner(s, qui, e.operation === 'ajouter' ? e.montant : -e.montant);
    const noms =
      qui.length === ids(s).length && qui.length > 1 ? 'Tout le monde' : qui.map((id) => nom(s, id)).join(', ');
    const quoi =
      e.operation === 'doubler' ? 'points doublés' : `${e.operation === 'ajouter' ? '+' : '−'}${pluriel(e.montant)}`;
    return bilan({ ...s, points, mot: qui.length === 0 ? 'Personne ne marque.' : `${noms} : ${quoi}` }, 5000, ctx);
  }

  /** Fin de la saisie : on compte, on donne les points, on montre. */
  function depouiller(s: ScenarioState, ctx: GameContext): ScenarioState {
    const e = etapeDe(s)!;
    if (e.type === 'question') return corriger(s, e, ctx);
    if (e.type === 'texte') {
      const textes = Object.entries(s.reponses).map(([auteur, t]) => ({ auteur, texte: String(t) }));
      const lignes = shuffle(textes, ctx.random).map((t) => ({
        qui: e.anonyme ? null : nom(s, t.auteur),
        texte: t.texte,
        bon: false,
      }));
      return bilan(
        { ...s, textes, lignes, mot: textes.length === 0 ? 'Personne n’a rien écrit.' : '' },
        Math.min(22_000, 5000 + 3000 * textes.length),
        ctx,
      );
    }
    if (e.type === 'vote') return depouillerVote(s, e, ctx);
    return s;
  }

  function corriger(s: ScenarioState, e: EtapeDe<'question'>, ctx: GameContext): ScenarioState {
    const q = e.questions[s.ligne]!;
    const repondu = Object.entries(s.reponses);
    const libelles = e.forme === 'ouinon' ? OUI_NON : q.choix;
    const ferme = e.forme === 'choix' || e.forme === 'ouinon';
    const cible = lireNombre(q.reponse);
    const noter = ferme ? q.bonne >= 0 : q.reponse !== '';
    const ecart = (v: string | number) => Math.abs(Number(v) - cible!);
    const mieux =
      e.forme === 'nombre' && cible !== null ? Math.min(Infinity, ...repondu.map(([, v]) => ecart(v))) : Infinity;
    const juste = (v: string | number): boolean =>
      noter && (ferme ? v === q.bonne : e.forme === 'nombre' ? ecart(v) === mieux : memeChose(String(v), q.reponse));
    const gagnants = repondu.filter(([, v]) => juste(v)).map(([id]) => id);
    const lignes = repondu
      .map(([id, v]) => ({
        qui: e.anonyme ? null : nom(s, id),
        texte: ferme ? (libelles[Number(v)] ?? '') : String(v),
        bon: juste(v),
      }))
      .sort((a, b) => Number(b.bon) - Number(a.bon) || a.texte.localeCompare(b.texte, 'fr'));
    const bonne = ferme ? libelles[q.bonne] : q.reponse;
    // Le joueur désigné compte d’abord : « s’il rate, il tourne la roue ». Sinon, il suffit qu’un joueur ait trouvé.
    const vise = s.designe !== null && s.designe in s.reponses;
    const issue: Issue | null = !noter
      ? s.issue
      : (vise ? gagnants.includes(s.designe!) : gagnants.length > 0)
        ? 'reussi'
        : 'rate';
    return bilan(
      {
        ...s,
        issue,
        gagnants: noter ? gagnants : s.gagnants,
        points: donner(s, gagnants, e.points),
        textes: e.forme === 'texte' ? repondu.map(([auteur, t]) => ({ auteur, texte: String(t) })) : s.textes,
        lignes,
        mot: repondu.length === 0 ? 'Personne n’a répondu.' : noter ? `Réponse : ${bonne}` : '',
      },
      Math.min(16_000, 6000 + 1000 * lignes.length),
      ctx,
    );
  }

  function depouillerVote(s: ScenarioState, e: EtapeDe<'vote'>, ctx: GameContext): ScenarioState {
    const votants = (o: string) =>
      Object.entries(s.reponses)
        .filter(([, v]) => s.options[Number(v)] === o)
        .map(([id]) => id);
    const comptes = s.options.map((o) => ({ o, voix: votants(o) }));
    const max = Math.max(0, ...comptes.map((c) => c.voix.length));
    const tetes = max === 0 ? [] : comptes.filter((c) => c.voix.length === max).map((c) => c.o);
    const texteDe = (o: string) =>
      e.cible === 'ouinon' ? OUI_NON[Number(o)]! : e.cible === 'joueurs' ? nom(s, o) : s.textes[Number(o)]!.texte;
    const auteurDe = (o: string) =>
      e.cible === 'joueurs' ? o : e.cible === 'reponses' ? s.textes[Number(o)]!.auteur : null;
    const lignes = comptes
      .filter((c) => c.voix.length > 0 || e.cible !== 'joueurs')
      .sort((a, b) => b.voix.length - a.voix.length)
      .map((c) => ({
        // Le vote est fini : on révèle l’auteur d’un texte.
        qui: e.cible === 'reponses' ? nom(s, auteurDe(c.o)!) : null,
        texte: texteDe(c.o),
        bon: tetes.includes(c.o),
        voix: c.voix.length,
        ...(e.anonyme ? {} : { votants: c.voix.map((id) => nom(s, id)) }),
      }));
    let suite: ScenarioState = { ...s, lignes, mot: max === 0 ? 'Personne n’a voté.' : '' };
    if (e.cible === 'ouinon') {
      const issue: Issue = max === 0 || tetes.length === 2 ? 'egalite' : tetes[0] === '0' ? 'reussi' : 'rate';
      const vise = s.designe && s.designe in s.players ? [s.designe] : [];
      const gagne = issue === 'reussi' ? vise : [];
      suite = { ...suite, issue, gagnants: gagne, points: donner(s, gagne, e.points) };
    } else {
      const points = comptes.reduce((p, c) => {
        const auteur = auteurDe(c.o)!;
        return auteur in s.players && c.voix.length > 0 ? addPoints(p, auteur, e.points * c.voix.length) : p;
      }, s.points);
      const gagnants = [...new Set(tetes.map((o) => auteurDe(o)!))].filter((id) => id in s.players);
      suite = { ...suite, points, gagnants, issue: max === 0 ? 'rate' : gagnants.length > 1 ? 'egalite' : 'reussi' };
      // Un seul élu : il devient le joueur désigné, pour l’étape d’après.
      if (gagnants.length === 1) suite = designer(suite, gagnants[0]!);
    }
    return bilan(suite, Math.min(18_000, 7000 + 1000 * lignes.length), ctx);
  }

  /** Fin du minuteur, ou « Suivant ». */
  function avance(s: ScenarioState, ctx: GameContext): ScenarioState {
    const e = etapeDe(s);
    switch (s.phase) {
      case 'saisie':
        return depouiller(s, ctx);
      case 'tirage':
        return finRoue(s, e as EtapeDe<'roue'>, ctx);
      case 'gage':
        return finGage(s, ctx);
      case 'choix': {
        const id = tirer(presents(s, ctx), ctx.random);
        return bilan({ ...designer(s, id), mot: nom(s, id) }, 5000, ctx);
      }
      case 'bilan':
        return suivante(s, ctx);
      default:
        return s;
    }
  }

  const choixProposes = (s: ScenarioState): string[] => {
    const e = etapeDe(s);
    if (s.phase !== 'saisie' || !e) return [];
    if (e.type === 'question') return e.forme === 'ouinon' ? [...OUI_NON] : e.questions[s.ligne]!.choix;
    if (e.type !== 'vote') return [];
    return s.options.map((o) =>
      e.cible === 'ouinon' ? OUI_NON[Number(o)]! : e.cible === 'joueurs' ? nom(s, o) : s.textes[Number(o)]!.texte,
    );
  };
  /** Numéro de l’option qu’un joueur ne peut pas choisir : lui-même, ou son propre texte. */
  const interdit = (s: ScenarioState, id: string): number => {
    const e = etapeDe(s);
    if (s.phase !== 'saisie' || e?.type !== 'vote' || e.cible === 'ouinon') return -1;
    return s.options.findIndex((o) => (e.cible === 'joueurs' ? o === id : s.textes[Number(o)]!.auteur === id));
  };

  function enonce(s: ScenarioState): string {
    const e = etapeDe(s);
    if (!e) return '';
    if (s.epreuve) return avecNom(s, s.epreuve.texte);
    switch (e.type) {
      case 'question':
        return avecNom(s, e.questions[s.ligne]!.texte);
      case 'texte':
        return avecNom(s, e.consignes[s.ligne]!);
      case 'vote':
        return avecNom(s, e.consigne);
      case 'roue':
        return avecNom(s, e.titre);
      case 'annonce':
        return avecNom(s, e.texte);
      case 'joueur':
        return s.phase === 'choix' ? 'Qui s’y colle ?' : 'C’est tombé sur…';
      case 'points':
        return 'Les points';
      default:
        return '';
    }
  }

  const attendus = (s: ScenarioState): string[] =>
    s.phase === 'saisie' ? ids(s) : s.phase === 'gage' && s.epreuve?.validation === 'vote' ? juges(s) : [];

  function publicView(s: ScenarioState): ScenarioPublic {
    const e = etapeDe(s);
    const enJeu = s.phase !== 'ready' && s.phase !== 'final' && e;
    return {
      mode: 'scenario' as const,
      phase: s.phase,
      nom: jeu.nom,
      icone: jeu.icone,
      type: enJeu ? e.type : null,
      forme: enJeu
        ? e.type === 'question'
          ? e.forme
          : e.type === 'texte'
            ? ('texte' as const)
            : e.type === 'vote'
              ? ('choix' as const)
              : null
        : null,
      /** Change à chaque étape jouée : le téléphone repart d’un écran neuf. */
      cle: `${s.tour}-${s.index}`,
      tour: s.tour,
      tours: s.tours,
      enonce: enJeu ? enonce(s) : '',
      choix: choixProposes(s),
      designe: s.designe && s.designe in s.players ? nom(s, s.designe) : null,
      cibles: s.phase === 'gage' ? s.epreuve!.cibles.map((id) => nom(s, id)) : [],
      validation: s.phase === 'gage' ? s.epreuve!.validation : null,
      roue:
        enJeu && e.type === 'roue' && s.cases.length > 0
          ? { cases: s.cases.map((c) => ({ texte: c.texte, poids: c.poids })), gagnante: s.gagnante }
          : null,
      candidats: s.phase === 'choix' ? ids(s).map((id) => ({ id, nom: nom(s, id) })) : [],
      lignes: s.phase === 'bilan' ? s.lignes : [],
      mot: s.phase === 'bilan' ? s.mot : '',
      issue: s.phase === 'bilan' && e && ['question', 'gage', 'vote'].includes(e.type) ? s.issue : null,
      rebours: s.phase === 'bilan' && e?.type === 'annonce' && e.rebours,
      /** Vrai : rien ne bouge tant que personne n’appuie sur « Suivant ». */
      attendSuite: s.phase === 'bilan' && s.endsAt === 0,
      attente: attendus(s)
        .filter((id) => !(id in s.reponses))
        .map((id) => nom(s, id)),
      endsAt: s.endsAt,
      durationMs: s.dureeMs,
      ranking: rankEntries(s.players, s.points),
    };
  }

  function agir(s: ScenarioState, type: string, payload: unknown, ctx: GameContext, par: string | null) {
    if (type === 'suite') {
      if (s.phase !== 'bilan') return fail<ScenarioState>('Rien à passer maintenant');
      // Depuis un téléphone, on ne passe que ce qui attend un appui.
      if (par !== null && s.endsAt !== 0) return fail<ScenarioState>('La suite arrive toute seule');
      return ok(suivante(s, ctx));
    }
    if (type === 'verdict') {
      const parsed = verdictSchema.safeParse(payload);
      if (s.phase !== 'gage' || !parsed.success) return fail<ScenarioState>('Aucun gage à juger');
      if (s.epreuve!.validation === 'vote') return fail<ScenarioState>('Ce gage se juge au vote');
      if (par !== null && !juges(s).includes(par)) return fail<ScenarioState>('On ne juge pas son propre gage');
      return ok(verdict(s, parsed.data.ok ? 'reussi' : 'rate', ctx));
    }
    if (type === 'designer') {
      const parsed = designerSchema.safeParse(payload);
      if (s.phase !== 'choix' || !parsed.success || !(parsed.data.id in s.players))
        return fail<ScenarioState>('Aucun joueur à désigner');
      const { id } = parsed.data;
      return ok(bilan({ ...designer(s, id), mot: nom(s, id) }, 5000, ctx));
    }
    return fail<ScenarioState>('Action inconnue');
  }

  const etapesTexte: Record<Etape['type'], string> = {
    question: 'Répondez aux questions sur votre téléphone.',
    texte: 'Écrivez ce que demande la TV : plus c’est drôle, mieux c’est.',
    vote: 'Votez en secret.',
    roue: 'La roue décide.',
    gage: 'Faites le gage : les autres disent s’il est réussi.',
    joueur: 'Un joueur est désigné.',
    points: 'Des points changent de main.',
    annonce: 'Écoutez les annonces.',
  };
  const types = [...new Set(jeu.etapes.filter((e) => e.actif).map((e) => e.type))].filter(
    (t) => t !== 'annonce' && t !== 'points',
  );
  const signature = options.auteur ? `Créé par ${options.auteur}.` : '';

  return {
    manifest: {
      id: options.id,
      name: jeu.nom,
      description: [jeu.description, signature].filter(Boolean).join(' ') || 'Un jeu créé à la maison.',
      icon: jeu.icone,
      category: 'quiz',
      version: `1.0.${options.version ?? 0}`,
      apiVersion: 1,
      minPlayers: 2,
      maxPlayers: 16,
      durationMin: dureeScenario(jeu),
      listed: options.listed ?? true,
      notice: {
        goal: 'Marquer plus de points que les autres.',
        steps: [
          ...(types.length > 0 ? types.map((t) => etapesTexte[t]) : ['Suivez les annonces de la TV.']),
          `Le tout se joue ${jeu.tours > 1 ? `${jeu.tours} fois` : 'une fois'}.`,
        ],
        tips: ['Ce jeu a été créé par un joueur. Créez le vôtre depuis votre profil.'],
      },
    },
    settingsSchema: reglages,
    defaultSettings: reglages.parse({}),
    actions: { reponse: reponseSchema, verdict: verdictSchema, designer: designerSchema, suite: videSchema },
    hostActions: { verdict: verdictSchema, designer: designerSchema, suite: videSchema },

    initialize(settings, players) {
      return {
        phase: 'ready',
        players: directory(players),
        points: Object.fromEntries(players.map((p) => [p.id, 0])),
        endsAt: 0,
        dureeMs: 0,
        tours: reglages.parse(settings).tours,
        tour: 1,
        index: -1,
        ligne: 0,
        designe: null,
        precedent: null,
        issue: null,
        gagnants: [],
        textes: [],
        tires: {},
        passes: [],
        reponses: {},
        options: [],
        cases: [],
        gagnante: 0,
        epreuve: null,
        lignes: [],
        mot: '',
      };
    },

    ...communs<ScenarioState>(),
    accueille: (s) => s.phase !== 'final',
    onPlayerJoin: (s, p: PlayerRef) => entrer(s, p),

    start(s, ctx) {
      if (s.phase !== 'ready') return fail('La partie a déjà commencé');
      if (ids(s).length < 2) return fail('Il faut au moins deux joueurs');
      return ok(suivante(s, ctx));
    },

    handleAction(s, p, type, payload, ctx) {
      if (!(p.id in s.players)) return fail('Joueur inconnu dans cette partie');
      if (type !== 'reponse') return agir(s, type, payload, ctx, p.id);
      if (!attendus(s).includes(p.id)) return fail('Rien à répondre maintenant');
      if (p.id in s.reponses) return fail('Réponse déjà enregistrée');
      const parsed = reponseSchema.safeParse(payload);
      if (!parsed.success) return fail('Réponse vide ou trop longue');
      let valeur = parsed.data.valeur;
      const e = etapeDe(s)!;
      const libre = s.phase === 'saisie' && (e.type === 'texte' || (e.type === 'question' && e.forme === 'texte'));
      if (libre) {
        if (typeof valeur !== 'string') return fail('Écrivez votre réponse');
        valeur = valeur.replace(/\s+/g, ' ');
      } else if (s.phase === 'saisie' && e.type === 'question' && e.forme === 'nombre') {
        const n = typeof valeur === 'number' ? valeur : lireNombre(valeur);
        if (n === null) return fail('Écrivez un nombre');
        valeur = n;
      } else {
        const total = s.phase === 'gage' ? 2 : choixProposes(s).length;
        if (typeof valeur !== 'number' || valeur < 0 || valeur >= total) return fail('Choix inconnu');
        if (s.phase === 'saisie' && interdit(s, p.id) === valeur) return fail('Pas de vote pour soi-même');
      }
      const next = { ...s, reponses: { ...s.reponses, [p.id]: valeur } };
      if (!everyConnectedDone(ctx, attendus(next), (id) => id in next.reponses)) return ok(next);
      return ok(s.phase === 'gage' ? depouillerGage(next, ctx) : depouiller(next, ctx));
    },
    handleHostAction: (s, type, payload, ctx) => agir(s, type, payload, ctx, null),

    onTimer: (s, key, ctx) => (key === SUITE ? avance(s, ctx) : s),
    nextRound: avance,
    end: (s, ctx) => passer(s, 'final', 0, ctx),
    getPublicState: publicView,
    getPlayerState: (s, id) => ({
      points: s.points[id] ?? 0,
      rank: rang(s, id),
      rendu: id in s.reponses,
      attendu: attendus(s).includes(id),
      interdit: interdit(s, id),
      vise: s.phase === 'gage' ? s.epreuve!.cibles.includes(id) : s.designe === id,
      juge: s.phase === 'gage' && juges(s).includes(id),
    }),
    getHostState: () => ({}),

    suggest(s, id, random) {
      const cle = `${s.tour}-${s.index}-${s.phase}`;
      if (attendus(s).includes(id) && !(id in s.reponses)) {
        const e = etapeDe(s)!;
        let valeur: string | number;
        if (s.phase === 'gage') valeur = random() < 0.7 ? 0 : 1;
        else if (e.type === 'texte' || (e.type === 'question' && e.forme === 'texte'))
          valeur = tirer(['Aucune idée', 'Mon voisin', 'Une raclette', 'Jamais le lundi', 'Demandez au chat'], random);
        else if (e.type === 'question' && e.forme === 'nombre') valeur = Math.floor(random() * 100);
        else {
          const non = interdit(s, id);
          const choix = choixProposes(s).flatMap((_, i) => (i === non ? [] : [i]));
          if (choix.length === 0) return null;
          valeur = tirer(choix, random);
        }
        return { type: 'reponse', payload: { valeur }, key: cle };
      }
      // Un robot juge un gage quand aucun humain ne l’a fait, après un long moment.
      if (s.phase === 'gage' && s.epreuve!.validation === 'groupe' && juges(s)[0] === id)
        return { type: 'verdict', payload: { ok: random() < 0.7 }, key: cle, delayMs: 20_000 };
      return null;
    },
  };
}

/** Vue publique d’un jeu créé, telle que la TV et les téléphones la reçoivent. */
export interface ScenarioPublic {
  mode: 'scenario';
  phase: ScenarioPhase;
  nom: string;
  icone: string;
  type: Etape['type'] | null;
  forme: 'choix' | 'ouinon' | 'texte' | 'nombre' | null;
  cle: string;
  tour: number;
  tours: number;
  enonce: string;
  choix: string[];
  designe: string | null;
  cibles: string[];
  validation: 'groupe' | 'vote' | 'aucune' | null;
  roue: { cases: Array<{ texte: string; poids: number }>; gagnante: number } | null;
  candidats: Array<{ id: string; nom: string }>;
  lignes: LigneBilan[];
  mot: string;
  issue: Issue | null;
  rebours: boolean;
  attendSuite: boolean;
  attente: string[];
  endsAt: number;
  durationMs: number;
  ranking: ScoreEntry[];
}
export interface ScenarioPrive {
  points: number;
  rank: number | null;
  rendu: boolean;
  attendu: boolean;
  interdit: number;
  vise: boolean;
  juge: boolean;
}
