import { z } from 'zod';
import type { GameContext, GameModule, PlayerRef } from '@partyhub/shared';
import { freshDeck, markDrawn } from '../common/deck.js';
import { addPoints, directory, everyConnectedDone, fail, ok, rankEntries, shuffle } from '../common/engine.js';
import { PHOTO_MAX_CHARS, SON_MAX_CHARS } from './limits.js';
import {
  cartesRecues,
  ecrireCartes,
  nouveauTravailIa,
  travailIa,
  type CartesIa,
  type RecettesIa,
} from '../common/ia-cartes.js';
import raw from './textes.fr.json' with { type: 'json' };

/**
 * La Dernière Tournée : un jeu d’apéro. Des manches courtes, rien à écrire, un seul geste à faire. Le perdant choisit
 * entre une gorgée et un gage, ou passe : refuser ne coûte jamais rien, et boire ne rapporte aucun point.
 *
 * Une manche : annonce → jeu (→ écoute) (→ vote) → révélation (→ désignation) (→ peine) → manche suivante.
 */

const texts = z.array(z.string().min(1)).min(1);
const levels = z.object({ soft: texts, trash: texts });
const DATA = z
  .object({
    vote: levels,
    jamais: levels,
    couple: levels,
    photo: levels,
    concours: levels,
    legende: levels,
    son: levels,
    regle: levels,
    gage: levels,
    eau: texts,
    leurres: texts,
    repliques: z.record(z.string(), texts),
  })
  .parse(raw);

/** Écrites pour le niveau « trash » seulement : le niveau doux garde ses textes relus. */
const RECETTES: RecettesIa = {
  vote: {
    quoi: 'Question commençant par « Qui de nous », qui désigne un joueur de la table.',
    exemples: DATA.vote.trash,
    combien: 8,
    max: 110,
    valide: (c) => c.startsWith('Qui de nous') && c.includes('?'),
  },
  jamais: {
    quoi: 'Phrase commençant par « Je n’ai jamais », sur une chose honteuse que beaucoup ont faite.',
    exemples: DATA.jamais.trash,
    combien: 8,
    max: 110,
    valide: (c) => c.startsWith('Je n’ai jamais'),
  },
  couple: {
    quoi: 'Question commençant par « Qui de vous deux », pour un couple.',
    exemples: DATA.couple.trash,
    combien: 5,
    max: 110,
    valide: (c) => c.startsWith('Qui de vous deux') && c.includes('?'),
  },
  photo: {
    quoi: 'Titre d’une photo à prendre tout de suite avec son téléphone, dans le salon.',
    exemples: DATA.photo.trash,
    combien: 6,
    max: 80,
  },
  legende: {
    quoi: 'Légende drôle et méchante qui va avec n’importe quelle photo de soirée.',
    exemples: DATA.legende.trash,
    combien: 10,
    max: 80,
  },
  son: {
    quoi: 'Bruit ridicule à faire avec la bouche en quatre secondes.',
    exemples: DATA.son.trash,
    combien: 6,
    max: 80,
  },
  gage: {
    quoi: 'Gage ridicule à faire tout de suite dans un salon, à l’impératif, sans accessoire.',
    exemples: DATA.gage.trash,
    combien: 8,
    max: 110,
  },
};

export const tourneeSettingsSchema = z.object({
  manches: z.number().int().min(4).max(30).default(12),
  niveau: z.enum(['soft', 'trash']).default('trash'),
  boisson: z.boolean().default(true),
});
export type TourneeSettings = z.infer<typeof tourneeSettingsSchema>;

export const KINDS = [
  'vote',
  'jamais',
  'reflexe',
  'photo',
  'concours',
  'legende',
  'son',
  'couple',
  'regle',
  'eau',
] as const;
export type Kind = (typeof KINDS)[number];
type Phase =
  'ready' | 'couples' | 'annonce' | 'jeu' | 'ecoute' | 'vote' | 'revele' | 'designe' | 'peine' | 'sanction' | 'final';
export const EFFETS = ['envers', 'aigu', 'grave', 'echo'] as const;
export type Effet = (typeof EFFETS)[number];
type Peine = 'attente' | 'gorgee' | 'eau' | 'gage' | 'passe';

const TIMER = 'suite';
const FEU = 'feu';
const COUPLES_MS = 25_000;
const ANNONCE_MS = 4500;
const JEU_MS: Record<Kind, number> = {
  vote: 20_000,
  jamais: 15_000,
  reflexe: 25_000,
  photo: 40_000,
  concours: 90_000,
  legende: 30_000,
  son: 35_000,
  couple: 20_000,
  regle: 12_000,
  eau: 20_000,
};
const ECOUTE_MS = 6500;
const VOTE_MS = 25_000;
const REVELE_MS = 6500;
const DESIGNE_MS = 15_000;
const PEINE_MS = 20_000;
const SANCTION_MS = 5000;
const GAGE_MS = 16_000;
const REFLEXE_LIMITE_MS = 4000;
/** Manches pendant lesquelles une règle absurde reste en vigueur. */
const REGLE_DUREE = 3;
/** Une tournée d’eau toutes les cinq manches ; et au-delà de deux gorgées, la suivante se boit à l’eau. */
const EAU_TOUTES_LES = 5;
const GORGEES_MAX = 2;

interface Envoi {
  id: string;
  auteur: string;
  url: string;
  effet: Effet;
  texte: string;
}

export interface TourneeState {
  phase: Phase;
  settings: TourneeSettings;
  /** Vrai si la salle sait garder photos et sons. */
  media: boolean;
  manche: number;
  kind: Kind;
  historique: Kind[];
  players: Record<string, string>;
  points: Record<string, number>;
  decks: Record<string, string[]>;
  line: string;
  prompt: string;
  /** Réponse de chacun pendant le jeu (joueur, choix, ou numéro de légende). */
  reponses: Record<string, string>;
  /** Partenaire de chacun ; chaîne vide pour « personne ». */
  partenaires: Record<string, string>;
  couples: Array<[string, string]>;
  envois: Envoi[];
  votes: Record<string, string>;
  ecoute: number;
  feu: { mot: string; go: boolean; goAt: number; suite: string[] };
  photoVedette: { url: string; auteur: string } | null;
  mains: Record<string, string[]>;
  gains: Record<string, number>;
  verdict: string;
  gagnant: string | null;
  peines: Record<string, { choix: Peine; gage: string }>;
  gorgees: Record<string, number>;
  regle: { text: string; reste: number } | null;
  /** Dernières dénonciations pour la règle en cours. */
  balances: Array<{ par: string; qui: string; no: number }>;
  balancesFaites: Record<string, number>;
  album: Array<{ url: string; auteur: string; titre: string }>;
  endsAt: number;
  dureeMs: number;
  /** Cartes de l’IA : travail en cours, puis cartes reçues, tirées une fois sur deux. */
  iaJob: string | null;
  cartesIa: CartesIa;
}

const choixSchema = z.object({ choix: z.string().max(64) });
const photoSchema = z.object({ image: z.string().min(30).max(PHOTO_MAX_CHARS).startsWith('data:image/') });
const sonSchema = z.object({ son: z.string().min(30).max(SON_MAX_CHARS).startsWith('data:audio/') });
const peineSchema = z.object({ choix: z.enum(['gorgee', 'eau', 'gage', 'passe']) });
const videSchema = z.object({}).passthrough();

const ids = (s: TourneeState) => Object.keys(s.players);
const pick = <T>(items: readonly T[], random: () => number): T =>
  items[Math.floor(random() * items.length)] ?? items[0]!;
const ENVOI: ReadonlySet<Kind> = new Set(['photo', 'concours', 'legende', 'son']);

function arm(s: TourneeState, phase: Phase, ms: number, ctx: GameContext): TourneeState {
  ctx.cancel(TIMER);
  ctx.schedule(TIMER, ms);
  return { ...s, phase, endsAt: ctx.now() + ms, dureeMs: ms };
}

/** Tire une carte de la pioche `name` ; la pioche se remplit de nouveau quand elle est vide. */
function draw(s: TourneeState, name: string, ctx: GameContext): [string, TourneeState] {
  const [nouvelle, ...reste] = s.cartesIa[name] ?? [];
  if (nouvelle && ctx.random() < 0.5) return [nouvelle, { ...s, cartesIa: { ...s.cartesIa, [name]: reste } }];
  const source = DATA[name as 'vote'][s.settings.niveau];
  // Le niveau « trash » garde les meilleures cartes « soft » pour varier, sauf pour les votes déjà nombreux.
  const items = s.settings.niveau === 'trash' ? [...source, ...DATA[name as 'vote'].soft] : source;
  const deck = s.decks[name]?.length ? s.decks[name]! : freshDeck(`tournee:${name}`, items, ctx.random);
  // En « trash », on prend dans les cartes trash deux fois sur trois.
  const trash = new Set(source);
  const wanted = s.settings.niveau === 'trash' && ctx.random() < 0.7 ? deck.findIndex((c) => trash.has(c)) : 0;
  const at = Math.max(0, wanted);
  const card = deck[at] ?? items[0]!;
  markDrawn(`tournee:${name}`, card);
  return [card, { ...s, decks: { ...s.decks, [name]: deck.filter((_, i) => i !== at) } }];
}

/** Manche suivante : la moins jouée parmi celles qui sont possibles, jamais deux fois de suite la même. */
export function nextKind(s: TourneeState, random: () => number): Kind {
  const n = s.historique.length;
  if (n > 0 && n % EAU_TOUTES_LES === EAU_TOUTES_LES - 1 && s.settings.boisson) return 'eau';
  const possible = KINDS.filter((k) => {
    if (k === 'eau') return false;
    if (k === 'couple') return s.couples.length > 0;
    if (k === 'legende') return s.media && s.album.length > 0;
    if (k === 'photo' || k === 'son' || k === 'concours') return s.media;
    return true;
  });
  const recent = new Set(s.historique.slice(-2));
  const free = possible.filter((k) => !recent.has(k));
  const count = (k: Kind) => s.historique.filter((x) => x === k).length;
  // Les deux premières manches lancent la soirée : un vote facile, puis les photos (elles serviront aux légendes).
  if (n === 0) return 'vote';
  if (n === 1 && s.media) return 'photo';
  const least = Math.min(...free.map(count));
  return pick(
    free.filter((k) => count(k) === least),
    random,
  );
}

function openManche(s: TourneeState, ctx: GameContext): TourneeState {
  if (s.historique.length >= s.settings.manches) return finish(s, ctx);
  const kind = nextKind(s, ctx.random);
  const regle = s.regle && s.regle.reste > 0 ? { ...s.regle, reste: s.regle.reste - 1 } : null;
  return arm(
    {
      ...s,
      kind,
      manche: s.manche + 1,
      historique: [...s.historique, kind],
      regle: kind === 'regle' ? null : regle,
      balancesFaites: {},
      balances: [],
      line: pick(DATA.repliques[kind] ?? [''], ctx.random),
      prompt: '',
      reponses: {},
      envois: [],
      votes: {},
      ecoute: 0,
      mains: {},
      gains: {},
      verdict: '',
      gagnant: null,
      peines: {},
      photoVedette: null,
    },
    'annonce',
    ANNONCE_MS,
    ctx,
  );
}

function begin(s: TourneeState, ctx: GameContext): TourneeState {
  const { kind } = s;
  if (kind === 'eau') return arm({ ...s, prompt: pick(DATA.eau, ctx.random), gorgees: {} }, 'jeu', JEU_MS.eau, ctx);
  if (kind === 'reflexe') {
    const traps = shuffle(DATA.leurres, ctx.random).slice(0, 1 + Math.floor(ctx.random() * 3));
    const next = { ...s, feu: { mot: 'ATTENDEZ…', go: false, goAt: 0, suite: [...traps, 'TRINQUEZ !'] } };
    ctx.schedule(FEU, 1800 + Math.floor(ctx.random() * 1800));
    return arm(next, 'jeu', JEU_MS.reflexe, ctx);
  }
  if (kind === 'legende') {
    const vedette = pick(s.album, ctx.random);
    let next: TourneeState = { ...s, photoVedette: vedette, prompt: 'Choisissez la pire légende' };
    const mains: Record<string, string[]> = {};
    for (const id of ids(s)) {
      const main: string[] = [];
      for (let i = 0; i < 4; i++) {
        const [card, after] = draw(next, 'legende', ctx);
        next = after;
        main.push(card);
      }
      mains[id] = main;
    }
    return arm({ ...next, mains }, 'jeu', JEU_MS.legende, ctx);
  }
  const [prompt, next] = draw(s, kind, ctx);
  if (kind === 'regle') {
    return arm({ ...next, prompt, regle: { text: prompt, reste: REGLE_DUREE } }, 'jeu', JEU_MS.regle, ctx);
  }
  return arm({ ...next, prompt }, 'jeu', JEU_MS[kind], ctx);
}

/** Joueurs dont on attend un geste. */
function expected(s: TourneeState): string[] {
  if (s.phase === 'couples') return ids(s);
  if (s.phase === 'jeu') return s.kind === 'regle' ? [] : ids(s);
  if (s.phase === 'vote') return ids(s).filter((id) => s.envois.some((e) => e.auteur !== id));
  if (s.phase === 'designe') return s.gagnant ? [s.gagnant] : [];
  if (s.phase === 'peine') return Object.keys(s.peines);
  return [];
}

function done(s: TourneeState, id: string): boolean {
  if (s.phase === 'couples') return id in s.partenaires;
  if (s.phase === 'vote') return id in s.votes;
  if (s.phase === 'peine') return s.peines[id]?.choix !== 'attente';
  return id in s.reponses;
}

/** Tout le monde a joué : la suite n’attend pas la fin du décompte. */
function advanceIfDone(s: TourneeState, ctx: GameContext): TourneeState {
  const wait = expected(s);
  if (wait.length === 0) return s;
  // Réflexe : la dernière main levée suffit, mais jamais avant le vrai signal sauf si tous sont partis trop tôt.
  return everyConnectedDone(ctx, wait, (id) => done(s, id)) ? forward(s, ctx) : s;
}

function closeCouples(s: TourneeState, ctx: GameContext): TourneeState {
  const couples: Array<[string, string]> = [];
  const taken = new Set<string>();
  for (const [a, b] of Object.entries(s.partenaires)) {
    // Un couple vaut si l’autre confirme, ou s’il n’a pas répondu.
    if (!b || taken.has(a) || taken.has(b) || !(b in s.players)) continue;
    if (s.partenaires[b] !== undefined && s.partenaires[b] !== a) continue;
    couples.push([a, b]);
    taken.add(a).add(b);
  }
  return openManche({ ...s, couples }, ctx);
}

function openVote(s: TourneeState, ctx: GameContext): TourneeState {
  // Une seule contribution : elle gagne sans débat. Aucune : la manche s’arrête là.
  if (s.envois.length <= 1) return reveal(s, ctx);
  return arm({ ...s, votes: {} }, 'vote', VOTE_MS, ctx);
}

function endJeu(s: TourneeState, ctx: GameContext): TourneeState {
  ctx.cancel(FEU);
  if (!ENVOI.has(s.kind)) return reveal(s, ctx);
  const envois = shuffle(s.envois, ctx.random).map((e, i) => ({ ...e, id: String(i + 1) }));
  const next = { ...s, envois };
  if (s.kind === 'son' && envois.length > 0) return arm({ ...next, ecoute: 0 }, 'ecoute', ECOUTE_MS, ctx);
  return openVote(next, ctx);
}

const liste = (names: string[]) =>
  names.length <= 1 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} et ${names.at(-1)}`;

function reveal(s: TourneeState, ctx: GameContext): TourneeState {
  const name = (id: string) => s.players[id] ?? '?';
  const gains: Record<string, number> = {};
  const give = (id: string, n: number) => {
    gains[id] = (gains[id] ?? 0) + n;
  };
  let losers: string[] = [];
  let verdict = '';
  let gagnant: string | null = null;
  const { reponses } = s;

  if (s.kind === 'vote') {
    const votes = new Map<string, string[]>();
    for (const [voter, target] of Object.entries(reponses)) votes.set(target, [...(votes.get(target) ?? []), voter]);
    const top = Math.max(0, ...[...votes.values()].map((v) => v.length));
    losers = [...votes].filter(([, v]) => v.length === top).map(([id]) => id);
    for (const id of losers) for (const voter of votes.get(id) ?? []) give(voter, 100);
    if (losers.length === 0) verdict = 'Personne n’a voté. Vous êtes déjà morts ?';
    else if (losers.length === ids(s).length) verdict = 'Égalité parfaite : tournée générale !';
    else verdict = `${liste(losers.map(name))}, évidemment.`;
  } else if (s.kind === 'jamais') {
    losers = ids(s).filter((id) => reponses[id] === 'fait');
    for (const id of ids(s)) if (reponses[id] === 'jamais') give(id, 50);
    verdict =
      losers.length === 0
        ? 'Que des saints. Je n’en crois pas un mot.'
        : losers.length === ids(s).length
          ? 'Tous coupables. Belle bande.'
          : `${liste(losers.map(name))} : aux aveux !`;
  } else if (s.kind === 'reflexe') {
    const early = ids(s).filter((id) => reponses[id] === 'tot');
    const valid = Object.entries(reponses)
      .filter(([, v]) => v !== 'tot')
      .map(([id, v]) => ({ id, ms: Number(v) }))
      .sort((a, b) => a.ms - b.ms);
    const asleep = ids(s).filter((id) => !(id in reponses));
    if (valid[0]) give(valid[0].id, 200);
    if (early.length > 0) losers = early;
    else if (asleep.length > 0) losers = asleep;
    else if (valid.length > 1) losers = [valid.at(-1)!.id];
    verdict =
      early.length > 0
        ? `${liste(early.map(name))} : parti${early.length > 1 ? 's' : ''} trop tôt.`
        : asleep.length > 0
          ? `${liste(asleep.map(name))} ${asleep.length > 1 ? 'dorment' : 'dort'} encore.`
          : losers[0]
            ? `${name(losers[0])}, réflexes de paresseux.`
            : 'Personne à punir. Dommage.';
  } else if (s.kind === 'couple') {
    const notes: string[] = [];
    let first: boolean | null = null;
    for (const [a, b] of s.couples) {
      const same = reponses[a] !== undefined && reponses[a] === reponses[b];
      first ??= same;
      if (same) {
        give(a, 200);
        give(b, 200);
        notes.push(`${name(a)} et ${name(b)} : d’accord. C’est ${name(reponses[a]!)}.`);
      } else {
        losers.push(a, b);
        notes.push(`${name(a)} et ${name(b)} : pas d’accord. Bonne nuit.`);
      }
    }
    for (const id of ids(s)) {
      const bet = reponses[id];
      if (bet === 'accord' || bet === 'desaccord') if ((bet === 'accord') === first) give(id, 100);
    }
    verdict = notes.join(' ');
  } else if (s.kind === 'eau') {
    for (const id of Object.keys(reponses)) give(id, 50);
    verdict = 'Hydratés. Prêts à recommencer les bêtises.';
  } else if (ENVOI.has(s.kind)) {
    const count = (e: Envoi) => Object.values(s.votes).filter((v) => v === e.id).length;
    for (const e of s.envois) if (count(e) > 0) give(e.auteur, 100 * count(e));
    const top = Math.max(0, ...s.envois.map(count));
    const best = s.envois.filter((e) => count(e) === top);
    if (best.length > 0) {
      gagnant = pick(best, ctx.random).auteur;
      give(gagnant, 100);
      verdict = `${name(gagnant)} l’emporte${best.length > 1 ? ', au tirage au sort' : ''}, et choisit sa victime.`;
    } else verdict = 'Rien du tout. Quelle soirée.';
  }

  let points = s.points;
  for (const [id, gain] of Object.entries(gains)) points = addPoints(points, id, gain);
  let next: TourneeState = { ...s, points, gains, verdict, gagnant, peines: {} };
  if (s.kind === 'photo' || s.kind === 'concours') {
    const added = s.envois.map((e) => ({ url: e.url, auteur: e.auteur, titre: s.prompt }));
    // Les images d’un concours viennent souvent du web : l’album ne garde que les photos de la soirée.
    next = { ...next, album: s.kind === 'photo' ? [...s.album, ...added] : s.album };
  }
  next = punish(next, losers, ctx);
  return arm(next, 'revele', REVELE_MS, ctx);
}

/** Prépare la peine de chaque perdant : un gage l’attend s’il préfère ça à la gorgée. */
function punish(s: TourneeState, losers: readonly string[], ctx: GameContext): TourneeState {
  let next = s;
  const peines: TourneeState['peines'] = {};
  for (const id of losers) {
    const [gage, after] = draw(next, 'gage', ctx);
    next = after;
    peines[id] = { choix: 'attente', gage };
  }
  return { ...next, peines };
}

function finish(s: TourneeState, ctx: GameContext): TourneeState {
  ctx.cancel(TIMER);
  ctx.cancel(FEU);
  return { ...s, phase: 'final', endsAt: 0, line: pick(DATA.repliques.final!, ctx.random) };
}

function forward(s: TourneeState, ctx: GameContext): TourneeState {
  switch (s.phase) {
    case 'couples':
      return closeCouples(s, ctx);
    case 'annonce':
      return begin(s, ctx);
    case 'jeu':
      return s.kind === 'regle' ? openManche(s, ctx) : endJeu(s, ctx);
    case 'ecoute':
      if (s.ecoute + 1 < s.envois.length) return arm({ ...s, ecoute: s.ecoute + 1 }, 'ecoute', ECOUTE_MS, ctx);
      return openVote(s, ctx);
    case 'vote':
      return reveal(s, ctx);
    case 'revele':
      if (s.gagnant && ids(s).length > 1) return arm({ ...s, reponses: {} }, 'designe', DESIGNE_MS, ctx);
      if (Object.keys(s.peines).length > 0) return arm(s, 'peine', PEINE_MS, ctx);
      return openManche(s, ctx);
    case 'designe': {
      // Pas de choix à temps : le sort s’en charge.
      const others = ids(s).filter((id) => id !== s.gagnant);
      const victim = s.reponses[s.gagnant ?? ''] ?? pick(others, ctx.random);
      return arm(punish(s, [victim], ctx), 'peine', PEINE_MS, ctx);
    }
    case 'peine': {
      const gages = Object.values(s.peines).some((p) => p.choix === 'gage');
      return arm(s, 'sanction', gages ? GAGE_MS : SANCTION_MS, ctx);
    }
    case 'sanction': {
      let { points } = s;
      const gorgees = { ...s.gorgees };
      for (const [id, p] of Object.entries(s.peines)) {
        // Le gage rapporte ; la gorgée, jamais.
        if (p.choix === 'gage') points = addPoints(points, id, 150);
        if (p.choix === 'gorgee') gorgees[id] = (gorgees[id] ?? 0) + 1;
        if (p.choix === 'eau') gorgees[id] = 0;
      }
      return openManche({ ...s, points, gorgees }, ctx);
    }
    default:
      return s;
  }
}

export const RULES: Record<Kind, { title: string; icon: string; rule: string }> = {
  vote: { title: 'Qui de nous…', icon: '👉', rule: 'Votez pour quelqu’un. Le plus désigné prend.' },
  jamais: { title: 'Je n’ai jamais', icon: '🤫', rule: 'Ceux qui l’ont déjà fait prennent.' },
  reflexe: { title: 'Réflexe', icon: '⚡', rule: 'Appuyez quand la TV dit « TRINQUEZ ! ». Pas avant. Rien d’autre.' },
  photo: { title: 'Photo-défi', icon: '📸', rule: 'Prenez la photo demandée. La meilleure choisit une victime.' },
  concours: {
    title: 'Le concours',
    icon: '🏆',
    rule: 'Trouvez l’image parfaite, dans votre galerie ou sur internet. On vote ensuite.',
  },
  legende: { title: 'Légende', icon: '💬', rule: 'Une photo de ce soir, quatre légendes : prenez la pire.' },
  son: { title: 'Le cri', icon: '📢', rule: 'Quatre secondes dans le téléphone. La TV s’occupe de l’abîmer.' },
  couple: {
    title: 'Scène de ménage',
    icon: '💔',
    rule: 'Les couples répondent en secret. Pas d’accord ? Ils prennent.',
  },
  regle: { title: 'Nouvelle règle', icon: '📜', rule: 'Elle vaut trois manches. Balancez les tricheurs.' },
  eau: { title: 'Tournée d’eau', icon: '💧', rule: 'Un grand verre d’eau pour tout le monde.' },
};

export const derniereTournee: GameModule<TourneeState, TourneeSettings> = {
  manifest: {
    id: 'derniere-tournee',
    category: 'quiz',
    name: 'La Dernière Tournée',
    description:
      'Le jeu d’apéro de la Faucheuse : photos, cris, aveux et réflexes. Rien à écrire, un seul geste par manche. Réservé aux adultes.',
    icon: '🍻',
    version: '1.0.0',
    apiVersion: 1,
    minPlayers: 2,
    maxPlayers: 8,
    durationMin: 20,
    notice: {
      goal: 'Passer une bonne soirée et finir avec le moins de casseroles.',
      steps: [
        'Au début, dites avec qui vous êtes en couple (ou personne).',
        'Chaque manche tient en un geste : voter, avouer, appuyer, photographier, crier ou choisir une légende.',
        'Le perdant choisit : une gorgée, un gage (150 points), ou « Je passe », sans pénalité.',
        'Une règle absurde vaut trois manches. Le bouton « Balancer » dénonce ceux qui l’oublient.',
        'À la fin, l’album de la soirée défile sur la TV. Appuyez longtemps sur une photo pour la garder.',
      ],
      tips: [
        'Idéal à trois ou quatre, avec un ou deux couples.',
        'Boire ne rapporte aucun point. Le réglage « Gorgées » se coupe : il reste les gages.',
        'Une gorgée, jamais un cul sec. Personne ne reprend le volant.',
        'Les photos restent dans la mémoire du serveur et disparaissent avec la salle.',
      ],
    },
  },

  settingsSchema: tourneeSettingsSchema,
  defaultSettings: tourneeSettingsSchema.parse({}),
  actions: {
    choix: choixSchema,
    photo: photoSchema,
    son: sonSchema,
    trinquer: videSchema,
    absent: videSchema,
    peine: peineSchema,
    balancer: choixSchema,
  },

  initialize(settings, players, ctx) {
    return {
      phase: 'ready',
      settings: tourneeSettingsSchema.parse(settings),
      media: ctx.media !== undefined,
      manche: 0,
      kind: 'vote',
      historique: [],
      players: directory(players),
      points: Object.fromEntries(players.map((p) => [p.id, 0])),
      decks: {},
      line: '',
      prompt: '',
      reponses: {},
      partenaires: {},
      couples: [],
      envois: [],
      votes: {},
      ecoute: 0,
      feu: { mot: '', go: false, goAt: 0, suite: [] },
      photoVedette: null,
      mains: {},
      gains: {},
      verdict: '',
      gagnant: null,
      peines: {},
      gorgees: {},
      regle: null,
      balances: [],
      balancesFaites: {},
      album: [],
      endsAt: 0,
      dureeMs: 0,
      iaJob: null,
      cartesIa: {},
    };
  },

  onPlayerJoin(s, p: PlayerRef) {
    if (s.phase !== 'ready') return s;
    return { ...s, players: { ...s.players, [p.id]: p.name }, points: { ...s.points, [p.id]: 0 } };
  },
  onPlayerLeave(s, p: PlayerRef) {
    if (s.phase !== 'ready') return s;
    const players = { ...s.players };
    const points = { ...s.points };
    delete players[p.id];
    delete points[p.id];
    return { ...s, players, points };
  },

  start(s, ctx) {
    if (s.phase !== 'ready') return fail('La partie a déjà commencé');
    if (ids(s).length < 2) return fail('On ne trinque pas tout seul');
    const iaJob = s.settings.niveau === 'trash' ? nouveauTravailIa(ctx) : null;
    return ok(arm({ ...s, iaJob, line: pick(DATA.repliques.couples!, ctx.random) }, 'couples', COUPLES_MS, ctx));
  },

  pendingJob: (s) => travailIa(s.iaJob, s.phase),
  runJob: (_job, ctx, signal) => ecrireCartes(RECETTES, ctx, signal),
  completeJob: (s, jobId, outcome) => (jobId === s.iaJob ? { ...s, iaJob: null, cartesIa: cartesRecues(outcome) } : s),

  handleAction(s, p, type, payload, ctx) {
    const me = p.id;
    if (!(me in s.players)) return fail('Joueur inconnu dans cette partie');

    if (type === 'balancer') {
      const { choix } = choixSchema.parse(payload);
      if (!s.regle || s.phase === 'final') return fail('Aucune règle en cours');
      if (choix === me || !(choix in s.players)) return fail('Choisissez quelqu’un d’autre');
      if (s.balancesFaites[me]) return fail('Une balance par manche, ça suffit');
      const no = (s.balances.at(-1)?.no ?? 0) + 1;
      return ok({
        ...s,
        balances: [...s.balances, { par: me, qui: choix, no }].slice(-3),
        balancesFaites: { ...s.balancesFaites, [me]: 1 },
      });
    }

    if (type === 'trinquer') {
      if (s.phase !== 'jeu' || s.kind !== 'reflexe') return fail('Trop tard');
      if (me in s.reponses) return fail('Déjà appuyé');
      const value = s.feu.go ? String(ctx.now() - s.feu.goAt) : 'tot';
      return ok(advanceIfDone({ ...s, reponses: { ...s.reponses, [me]: value } }, ctx));
    }

    if (type === 'peine') {
      if (s.phase !== 'peine') return fail('Pas de peine en cours');
      const mine = s.peines[me];
      if (!mine || mine.choix !== 'attente') return fail('Rien à choisir');
      const { choix } = peineSchema.parse(payload);
      if (choix === 'gorgee' && (!s.settings.boisson || (s.gorgees[me] ?? 0) >= GORGEES_MAX)) {
        return fail('Pour vous, ce sera de l’eau');
      }
      return ok(advanceIfDone({ ...s, peines: { ...s.peines, [me]: { ...mine, choix } } }, ctx));
    }

    if (type === 'photo' || type === 'son') {
      const wanted = type === 'son' ? s.kind === 'son' : s.kind === 'photo' || s.kind === 'concours';
      if (s.phase !== 'jeu' || !wanted) return fail('Trop tard');
      if (me in s.reponses) return fail('Déjà envoyé');
      const data = type === 'son' ? sonSchema.parse(payload).son : photoSchema.parse(payload).image;
      const url = ctx.media?.put(data);
      if (!url) return fail('Fichier illisible. Réessayez.');
      const envoi: Envoi = { id: '', auteur: me, url, effet: pick(EFFETS, ctx.random), texte: '' };
      const next = { ...s, envois: [...s.envois, envoi], reponses: { ...s.reponses, [me]: 'envoye' } };
      return ok(advanceIfDone(next, ctx));
    }

    if (type === 'absent') {
      // Pas de caméra, pas d’idée, pas envie : on ne bloque pas les autres.
      if (s.phase !== 'jeu' || !ENVOI.has(s.kind) || me in s.reponses) return fail('Rien à passer');
      return ok(advanceIfDone({ ...s, reponses: { ...s.reponses, [me]: 'absent' } }, ctx));
    }

    if (type !== 'choix') return fail('Action inconnue');
    const { choix } = choixSchema.parse(payload);

    if (s.phase === 'couples') {
      if (choix !== '' && (choix === me || !(choix in s.players))) return fail('Joueur inconnu');
      return ok(advanceIfDone({ ...s, partenaires: { ...s.partenaires, [me]: choix } }, ctx));
    }
    if (s.phase === 'designe') {
      if (me !== s.gagnant) return fail('Ce n’est pas à vous de choisir');
      if (choix === me || !(choix in s.players)) return fail('Choisissez quelqu’un d’autre');
      return ok(forward({ ...s, reponses: { [me]: choix } }, ctx));
    }
    if (s.phase === 'vote') {
      if (me in s.votes) return fail('Vote déjà enregistré');
      const envoi = s.envois.find((e) => e.id === choix);
      if (!envoi) return fail('Choix inconnu');
      if (envoi.auteur === me) return fail('Voter pour soi ? Même pas honte.');
      return ok(advanceIfDone({ ...s, votes: { ...s.votes, [me]: choix } }, ctx));
    }
    if (s.phase !== 'jeu') return fail('Trop tard');
    if (me in s.reponses) return fail('Réponse déjà enregistrée');

    const couple = s.couples.find((c) => c.includes(me));
    const valid =
      s.kind === 'vote'
        ? choix in s.players
        : s.kind === 'jamais'
          ? choix === 'fait' || choix === 'jamais'
          : s.kind === 'couple'
            ? couple
              ? couple.includes(choix)
              : choix === 'accord' || choix === 'desaccord'
            : s.kind === 'eau'
              ? choix === 'bu'
              : s.kind === 'legende'
                ? s.mains[me]?.[Number(choix)] !== undefined
                : false;
    if (!valid) return fail('Choix inconnu');
    let next: TourneeState = { ...s, reponses: { ...s.reponses, [me]: choix } };
    if (s.kind === 'legende') {
      const texte = s.mains[me]![Number(choix)]!;
      next = { ...next, envois: [...s.envois, { id: '', auteur: me, url: '', effet: 'aigu', texte }] };
    }
    return ok(advanceIfDone(next, ctx));
  },

  onTimer(s, key, ctx) {
    if (key === FEU) {
      if (s.phase !== 'jeu' || s.kind !== 'reflexe' || s.feu.go) return s;
      const [mot = 'TRINQUEZ !', ...suite] = s.feu.suite;
      const go = suite.length === 0;
      const next = { ...s, feu: { mot, go, goAt: go ? ctx.now() : 0, suite } };
      if (go) return arm(next, 'jeu', REFLEXE_LIMITE_MS, ctx);
      ctx.schedule(FEU, 1100 + Math.floor(ctx.random() * 1500));
      return next;
    }
    return key === TIMER ? forward(s, ctx) : s;
  },
  nextRound: (s, ctx) => forward(s, ctx),
  calculateScores: (s) => rankEntries(s.players, s.points),
  end: (s, ctx) => finish(s, ctx),

  getPublicState(s) {
    const name = (id: string) => s.players[id] ?? '?';
    const shown = s.phase === 'revele' || s.phase === 'designe';
    const envoisVisibles = s.phase === 'ecoute' || s.phase === 'vote' || shown;
    return {
      phase: s.phase,
      kind: s.kind,
      ...RULES[s.kind],
      manche: s.manche,
      total: s.settings.manches,
      boisson: s.settings.boisson,
      line: s.line,
      endsAt: s.endsAt,
      durationMs: s.dureeMs,
      prompt: s.phase === 'annonce' ? '' : s.prompt,
      joueurs: Object.entries(s.players).map(([id, n]) => ({ id, name: n })),
      couples: s.couples.map((c) => c.map(name)),
      photo: s.phase !== 'annonce' && s.photoVedette ? s.photoVedette.url : null,
      feu: s.kind === 'reflexe' && s.phase === 'jeu' ? { mot: s.feu.mot, go: s.feu.go } : null,
      envois: envoisVisibles
        ? s.envois.map((e) => ({
            id: e.id,
            url: e.url,
            texte: e.texte,
            effet: e.effet,
            ...(shown
              ? {
                  auteur: name(e.auteur),
                  votes: Object.values(s.votes).filter((v) => v === e.id).length,
                  gagnant: e.auteur === s.gagnant,
                }
              : {}),
          }))
        : [],
      ecoute: s.ecoute,
      temps:
        s.phase === 'revele' && s.kind === 'reflexe'
          ? Object.entries(s.reponses)
              .map(([id, v]) => ({ name: name(id), ms: v === 'tot' ? null : Number(v) }))
              .sort((a, b) => (a.ms ?? 1e9) - (b.ms ?? 1e9))
          : [],
      verdict: shown || s.phase === 'peine' ? s.verdict : '',
      gagnant: s.gagnant && shown ? name(s.gagnant) : null,
      peines:
        s.phase === 'peine' || s.phase === 'sanction' || s.phase === 'revele'
          ? Object.entries(s.peines).map(([id, p]) => ({
              name: name(id),
              choix: p.choix,
              gage: p.choix === 'gage' ? p.gage : null,
            }))
          : [],
      regle: s.regle && s.kind !== 'regle' ? s.regle : null,
      balance:
        s.balances.length > 0
          ? { par: name(s.balances.at(-1)!.par), qui: name(s.balances.at(-1)!.qui), no: s.balances.at(-1)!.no }
          : null,
      album: s.phase === 'final' ? s.album.map((a) => ({ url: a.url, titre: a.titre, auteur: name(a.auteur) })) : [],
      pending: expected(s)
        .filter((id) => !done(s, id))
        .map(name),
      ranking: rankEntries(s.players, s.points),
    };
  },

  getPlayerState(s, playerId) {
    const couple = s.couples.find((c) => c.includes(playerId));
    const mien = s.envois.find((e) => e.auteur === playerId);
    return {
      points: s.points[playerId] ?? 0,
      rank: rankEntries(s.players, s.points).find((e) => e.playerId === playerId)?.rank ?? null,
      reponse: s.phase === 'couples' ? (s.partenaires[playerId] ?? null) : (s.reponses[playerId] ?? null),
      vote: s.votes[playerId] ?? null,
      monEnvoi: s.phase === 'vote' ? (mien?.id ?? null) : null,
      couple: couple ? couple.map((id) => ({ id, name: s.players[id] ?? '?' })) : null,
      main: s.phase === 'jeu' && s.kind === 'legende' ? (s.mains[playerId] ?? []) : [],
      gain: s.gains[playerId] ?? 0,
      jeDesigne: s.phase === 'designe' && s.gagnant === playerId,
      peine: s.phase === 'peine' || s.phase === 'sanction' ? (s.peines[playerId] ?? null) : null,
      soif: (s.gorgees[playerId] ?? 0) >= GORGEES_MAX,
      balanceFaite: Boolean(s.balancesFaites[playerId]),
    };
  },

  getHostState: () => ({}),
  isFinished: (s) => s.phase === 'final',

  suggest(s, playerId, random) {
    const key = `${s.manche}-${s.phase}-${s.kind}`;
    if (!expected(s).includes(playerId) || done(s, playerId)) return null;
    const others = ids(s).filter((id) => id !== playerId);
    const choix = (value: string) => ({ type: 'choix', payload: { choix: value }, key });
    if (s.phase === 'couples') return choix('');
    if (s.phase === 'designe') return choix(pick(others, random));
    if (s.phase === 'vote')
      return choix(
        pick(
          s.envois.filter((e) => e.auteur !== playerId),
          random,
        ).id,
      );
    if (s.phase === 'peine') {
      const peine = pick(['gage', 'passe', s.settings.boisson ? 'eau' : 'passe'] as const, random);
      return { type: 'peine', payload: { choix: peine }, key };
    }
    const couple = s.couples.find((c) => c.includes(playerId));
    switch (s.kind) {
      case 'vote':
        return choix(pick(others, random));
      case 'jamais':
        return choix(random() < 0.5 ? 'fait' : 'jamais');
      case 'couple':
        return choix(couple ? pick(couple, random) : random() < 0.5 ? 'accord' : 'desaccord');
      case 'eau':
        return choix('bu');
      case 'legende':
        return choix(String(Math.floor(random() * (s.mains[playerId]?.length ?? 1))));
      case 'reflexe':
        return s.feu.go ? { type: 'trinquer', payload: {}, key: `${key}-go`, delayMs: 350 + random() * 500 } : null;
      default:
        return { type: 'absent', payload: {}, key };
    }
  },
};
