import { z } from 'zod';
import type { GameContext, GameModule, PlayerRef } from '@partyhub/shared';
import { freshDeck, markDrawn } from '../common/deck.js';
import { addPoints, directory, everyConnectedDone, fail, ok, rankEntries, shuffle } from '../common/engine.js';
import {
  cartesRecues,
  ecrireCartes,
  meler,
  nouveauTravailIa,
  travailIa,
  type RecettesIa,
} from '../common/ia-cartes.js';
import raw from './textes.fr.json' with { type: 'json' };

/**
 * Zéro Dignité : le jeu le plus trash de la soirée, pour adultes. Cinq épreuves, rien à écrire.
 *
 * - aveu : une question gênante, réponse secrète ; on parie sur le nombre de « oui ». Seul le total s’affiche ;
 * - dos : un joueur tranche un dilemme infâme, les autres devinent son choix ;
 * - enchère : chacun dit son prix pour un gage, le moins cher y passe ;
 * - mytho : un joueur raconte une histoire honteuse, vraie ou inventée ; les autres votent ;
 * - vanne : chacun joue une vacherie contre la cible, qui élit la meilleure.
 *
 * On peut toujours refuser : un refus ne coûte aucun point. Les réponses des aveux ne sortent jamais du serveur.
 */

const texts = z.array(z.string().min(1)).min(1);
const DATA = z
  .object({
    aveux: texts,
    dilemmes: z.array(z.object({ a: z.string().min(1), b: z.string().min(1) })).min(1),
    gages: texts,
    mythos: texts,
    vannes: texts,
    repliques: z.record(z.string(), texts),
  })
  .parse(raw);

/** Textes fournis par pioche. Un dilemme est une seule carte : « ceci | cela ». */
const SOURCES: Record<string, readonly string[]> = {
  aveux: DATA.aveux,
  dilemmes: DATA.dilemmes.map((d) => `${d.a} | ${d.b}`),
  gages: DATA.gages,
  mythos: DATA.mythos,
  vannes: DATA.vannes,
};

const RECETTES: RecettesIa = {
  aveux: {
    quoi: 'Question gênante à laquelle on répond par oui ou non, commençant par « Avez-vous déjà ».',
    exemples: SOURCES.aveux!,
    combien: 10,
    max: 150,
    valide: (c) => c.startsWith('Avez-vous déjà') && c.includes('?'),
  },
  dilemmes: {
    quoi: 'Dilemme infâme entre deux choix aussi mauvais l’un que l’autre, séparés par « | ».',
    exemples: SOURCES.dilemmes!,
    combien: 10,
    max: 190,
    valide: (c) => c.split(' | ').length === 2 && c.split(' | ').every((x) => x.trim().length > 3),
  },
  gages: {
    quoi: 'Gage ridicule à faire tout de suite dans un salon, à l’impératif, sans accessoire.',
    exemples: SOURCES.gages!,
    combien: 8,
    max: 150,
  },
  mythos: {
    quoi: 'Sujet d’une histoire honteuse à raconter, vraie ou inventée. Un groupe nominal, sans question.',
    exemples: SOURCES.mythos!,
    combien: 8,
    max: 100,
  },
  vannes: {
    quoi: 'Vacherie affectueuse contre un joueur, écrit « {nom} », sans accord de genre qui le vise.',
    exemples: SOURCES.vannes!,
    combien: 16,
    max: 130,
    valide: (c) => c.includes('{nom}'),
  },
};

export const digniteSettingsSchema = z.object({
  manches: z.number().int().min(5).max(25).default(10),
});
export type DigniteSettings = z.infer<typeof digniteSettingsSchema>;

export const EPREUVES = ['aveu', 'dos', 'enchere', 'mytho', 'vanne'] as const;
export type Epreuve = (typeof EPREUVES)[number];
/** `repondre` : les téléphones choisissent. `scene` : un joueur parle ou s’exécute. `vote` : les autres jugent. */
export type DignitePhase = 'ready' | 'annonce' | 'repondre' | 'scene' | 'vote' | 'revele' | 'final';

export const PRIX = ['100', '200', '300', '400', '500'] as const;
const MAIN = 4;
const TIMER = 'suite';
const ANNONCE_MS = 5000;
const REVELE_MS = 9000;
const VOTE_MS = 25_000;
const REPONDRE_MS: Record<Epreuve, number> = { aveu: 40_000, dos: 30_000, enchere: 25_000, mytho: 0, vanne: 40_000 };
const SCENE_MS = 75_000;

const PARI_EXACT = 300;
const PARI_PROCHE = 100;
const DEVINE = 200;
const INSONDABLE = 100;
const DEMASQUE = 150;
const DUPE = 150;
const MEILLEURE_VANNE = 300;
const ENCAISSE = 100;

const FICHES: Record<Epreuve, { icon: string; title: string; rule: string }> = {
  aveu: {
    icon: '🤫',
    title: 'Aveu anonyme',
    rule: 'Répondez en secret, puis pariez : combien de « oui » autour de la table ? Seul le total s’affiche.',
  },
  dos: {
    icon: '🔮',
    title: 'On te connaît',
    rule: 'Un joueur tranche un dilemme infâme. Les autres devinent son choix.',
  },
  enchere: {
    icon: '💸',
    title: 'Ton prix sera le mien',
    rule: 'Pour combien de points le feriez-vous ? Le moins cher y passe, et le public juge.',
  },
  mytho: {
    icon: '🤥',
    title: 'Vrai ou mytho',
    rule: 'Un joueur raconte une histoire honteuse, vraie ou inventée. Aux autres de trancher.',
  },
  vanne: {
    icon: '🔪',
    title: 'Achevez-le',
    rule: 'Choisissez votre pire vacherie contre la cible. Elle élit la meilleure.',
  },
};

interface Option {
  id: string;
  text: string;
  auteur: string;
}

export interface DigniteState {
  phase: DignitePhase;
  settings: DigniteSettings;
  manche: number;
  epreuve: Epreuve;
  /** Épreuves à venir : les cinq passent avant qu’une seule revienne. */
  sac: Epreuve[];
  players: Record<string, string>;
  points: Record<string, number>;
  decks: Record<string, string[]>;
  line: string;
  prompt: string;
  choix: { a: string; b: string } | null;
  /** Joueur sur la sellette. Vide pour l’aveu, et pour l’enchère tant que personne n’est désigné. */
  sujet: string;
  passages: Record<string, number>;
  /** Réponse de chacun. Pour l’aveu, elle ne quitte jamais le serveur. */
  reponses: Record<string, string>;
  /** Paris (aveu) et votes. */
  votes: Record<string, string>;
  mains: Record<string, string[]>;
  options: Option[];
  /** Le joueur sur la sellette a refusé : pas de points, pas de reproche. */
  refus: boolean;
  verdict: string;
  gagnante: string | null;
  gains: Record<string, number>;
  endsAt: number;
  dureeMs: number;
  /** Cartes de l’IA : travail en cours, puis vrai quand elle en a fourni. */
  iaJob: string | null;
  ia: boolean;
}

const choixSchema = z.object({ choix: z.string().min(1).max(20) });

const ids = (s: DigniteState) => Object.keys(s.players);
const nom = (s: DigniteState, id: string) => s.players[id] ?? '?';
const autres = (s: DigniteState) => ids(s).filter((id) => id !== s.sujet);

function pick<T>(items: readonly T[], random: () => number): T {
  return items[Math.floor(random() * items.length)]!;
}

/** Prend `count` cartes d’une pioche, en la remplissant au besoin. Les cartes sorties ne reviennent pas de sitôt. */
function draw(s: DigniteState, deck: string, source: readonly string[], count: number, ctx: GameContext) {
  let pile = s.decks[deck] ?? [];
  if (pile.length < count) pile = freshDeck(`zero-dignite:${deck}`, source, ctx.random);
  const cards = pile.slice(0, count);
  for (const card of cards) markDrawn(`zero-dignite:${deck}`, card);
  return { cards, state: { ...s, decks: { ...s.decks, [deck]: pile.slice(count) } } };
}

function go(s: DigniteState, phase: DignitePhase, ms: number, ctx: GameContext): DigniteState {
  ctx.cancel(TIMER);
  if (ms > 0) ctx.schedule(TIMER, ms);
  return { ...s, phase, endsAt: ms > 0 ? ctx.now() + ms : 0, dureeMs: ms };
}

function finish(s: DigniteState, ctx: GameContext): DigniteState {
  return { ...go(s, 'final', 0, ctx), line: pick(DATA.repliques.final!, ctx.random) };
}

/** Le joueur le moins passé sur la sellette, au hasard parmi les ex æquo. */
function nextSujet(s: DigniteState, ctx: GameContext): string {
  const here = ctx.connectedPlayerIds().filter((id) => id in s.players);
  const pool = here.length > 0 ? here : ids(s);
  const least = Math.min(...pool.map((id) => s.passages[id] ?? 0));
  return pick(
    pool.filter((id) => (s.passages[id] ?? 0) === least),
    ctx.random,
  );
}

function openManche(prev: DigniteState, ctx: GameContext): DigniteState {
  if (prev.manche >= prev.settings.manches) return finish(prev, ctx);
  let sac = prev.sac;
  if (sac.length === 0) {
    sac = shuffle(EPREUVES, ctx.random);
    // Jamais deux fois la même épreuve de suite, même entre deux séries.
    if (prev.manche > 0 && sac[0] === prev.epreuve) sac = [...sac.slice(1), sac[0]!];
  }
  const epreuve = sac[0]!;
  let s: DigniteState = {
    ...prev,
    manche: prev.manche + 1,
    epreuve,
    sac: sac.slice(1),
    line: pick(DATA.repliques[epreuve]!, ctx.random),
    prompt: '',
    choix: null,
    sujet: '',
    reponses: {},
    votes: {},
    mains: {},
    options: [],
    refus: false,
    verdict: '',
    gagnante: null,
    gains: {},
  };
  if (epreuve === 'dos' || epreuve === 'mytho' || epreuve === 'vanne') {
    const sujet = nextSujet(s, ctx);
    s = { ...s, sujet, passages: addPoints(s.passages, sujet, 1) };
  }
  const one = (deck: string) => {
    const drawn = draw(s, deck, SOURCES[deck]!, 1, ctx);
    s = drawn.state;
    return drawn.cards[0]!;
  };
  if (epreuve === 'aveu') s = { ...s, prompt: one('aveux') };
  if (epreuve === 'enchere') s = { ...s, prompt: one('gages') };
  if (epreuve === 'mytho') s = { ...s, prompt: one('mythos') };
  if (epreuve === 'dos') {
    const [a = '', b = ''] = one('dilemmes').split(' | ');
    s = { ...s, prompt: `${nom(s, s.sujet)} préfère…`, choix: { a, b } };
  }
  if (epreuve === 'vanne') {
    s = { ...s, prompt: `Achevez ${nom(s, s.sujet)}` };
    for (const id of autres(s)) {
      const hand = draw(s, 'vannes', DATA.vannes, MAIN, ctx);
      s = { ...hand.state, mains: { ...hand.state.mains, [id]: hand.cards } };
    }
  }
  return go(s, 'annonce', ANNONCE_MS, ctx);
}

function openJeu(s: DigniteState, ctx: GameContext): DigniteState {
  return s.epreuve === 'mytho' ? go(s, 'scene', SCENE_MS, ctx) : go(s, 'repondre', REPONDRE_MS[s.epreuve], ctx);
}

const vanneDe = (s: DigniteState, card: string) => card.replaceAll('{nom}', nom(s, s.sujet));

function reveal(s: DigniteState, verdict: string, gains: Record<string, number>, ctx: GameContext): DigniteState {
  let points = s.points;
  for (const [id, gain] of Object.entries(gains)) points = addPoints(points, id, gain);
  return go({ ...s, verdict, gains, points }, 'revele', REVELE_MS, ctx);
}

function closeAveu(s: DigniteState, ctx: GameContext): DigniteState {
  const values = Object.values(s.reponses);
  const oui = values.filter((v) => v === 'oui').length;
  const jokers = values.filter((v) => v === 'joker').length;
  const gains: Record<string, number> = {};
  for (const [id, pari] of Object.entries(s.votes)) {
    const gap = Math.abs(Number(pari) - oui);
    if (gap <= 1) gains[id] = gap === 0 ? PARI_EXACT : PARI_PROCHE;
  }
  const repondu = values.length - jokers;
  const suite = jokers > 0 ? ` Et ${jokers} joker${jokers > 1 ? 's' : ''}, ce qui en dit long.` : '';
  const verdict =
    repondu === 0
      ? 'Personne n’a répondu. C’est encore plus louche.'
      : oui === 0
        ? `Aucun « oui ». Une table de saints, ou de menteurs.${suite}`
        : oui === repondu
          ? `Que des « oui ». Vous êtes irrécupérables.${suite}`
          : `${oui} « oui » sur ${repondu}. Cherchez qui regarde ses chaussures.${suite}`;
  return reveal(s, verdict, gains, ctx);
}

function closeDos(s: DigniteState, ctx: GameContext): DigniteState {
  const vrai = s.reponses[s.sujet];
  if (vrai !== 'a' && vrai !== 'b')
    return reveal({ ...s, refus: true }, `${nom(s, s.sujet)} refuse de choisir.`, {}, ctx);
  const gains: Record<string, number> = {};
  let rates = 0;
  for (const id of autres(s)) {
    if (s.reponses[id] === vrai) gains[id] = DEVINE;
    else if (s.reponses[id]) rates++;
  }
  if (rates > 0) gains[s.sujet] = rates * INSONDABLE;
  return reveal({ ...s, gagnante: vrai }, `${nom(s, s.sujet)} préfère : ${s.choix![vrai]}`, gains, ctx);
}

/** Enchères closes : le moins cher y passe, au hasard entre ex æquo. */
function closeEnchere(s: DigniteState, ctx: GameContext): DigniteState {
  const offres = Object.entries(s.reponses).filter(([, v]) => v !== 'non');
  if (offres.length === 0) return reveal(s, 'Personne n’a osé. Il vous reste donc un peu de dignité.', {}, ctx);
  const least = Math.min(...offres.map(([, v]) => Number(v)));
  const sujet = pick(
    offres.filter(([, v]) => Number(v) === least),
    ctx.random,
  )[0];
  return go({ ...s, sujet, passages: addPoints(s.passages, sujet, 1) }, 'scene', SCENE_MS, ctx);
}

function closeRepondre(s: DigniteState, ctx: GameContext): DigniteState {
  if (s.epreuve === 'aveu') return closeAveu(s, ctx);
  if (s.epreuve === 'dos') return closeDos(s, ctx);
  if (s.epreuve === 'enchere') return closeEnchere(s, ctx);
  const plays = Object.entries(s.reponses).filter(([, v]) => v !== 'joker');
  if (plays.length === 0) return reveal(s, `Personne n’ose attaquer ${nom(s, s.sujet)}. Touchant.`, {}, ctx);
  const options = shuffle(plays, ctx.random).map(([auteur, card], i) => ({
    id: String(i + 1),
    text: vanneDe(s, s.mains[auteur]![Number(card)]!),
    auteur,
  }));
  return go({ ...s, options }, 'vote', VOTE_MS, ctx);
}

function refuse(s: DigniteState, ctx: GameContext): DigniteState {
  return reveal({ ...s, refus: true }, `${nom(s, s.sujet)} se dégonfle. C’est permis, et c’est noté.`, {}, ctx);
}

function closeScene(s: DigniteState, ctx: GameContext): DigniteState {
  // Histoire jamais déclarée vraie ou fausse : il n’y a rien à deviner.
  if (s.epreuve === 'mytho' && !s.reponses[s.sujet]) return refuse(s, ctx);
  return go(s, 'vote', VOTE_MS, ctx);
}

function closeVote(s: DigniteState, ctx: GameContext): DigniteState {
  const votes = Object.entries(s.votes);
  const gains: Record<string, number> = {};
  if (s.epreuve === 'vanne') {
    const best = s.options.find((o) => o.id === s.votes[s.sujet]);
    if (!best) return reveal(s, `${nom(s, s.sujet)} n’a pas trouvé ça drôle.`, {}, ctx);
    gains[best.auteur] = MEILLEURE_VANNE;
    gains[s.sujet] = ENCAISSE;
    return reveal({ ...s, gagnante: best.id }, `${nom(s, best.auteur)} a porté le coup fatal.`, gains, ctx);
  }
  if (s.epreuve === 'enchere') {
    const prix = Number(s.reponses[s.sujet]);
    const contre = votes.filter(([, v]) => v === 'non').length;
    if (contre * 2 > votes.length) return reveal(s, `Refusé ! ${nom(s, s.sujet)} a tout donné pour rien.`, {}, ctx);
    return reveal(
      s,
      `Validé : ${prix} points pour ${nom(s, s.sujet)}, et une réputation en moins.`,
      { [s.sujet]: prix },
      ctx,
    );
  }
  const vrai = s.reponses[s.sujet]!;
  let dupes = 0;
  for (const [id, v] of votes) {
    if (v === vrai) gains[id] = DEMASQUE;
    else dupes++;
  }
  if (dupes > 0) gains[s.sujet] = dupes * DUPE;
  const verdict =
    vrai === 'vrai' ? `C’était vrai. Pauvre ${nom(s, s.sujet)}.` : `Mytho ! ${nom(s, s.sujet)} a tout inventé.`;
  return reveal(s, verdict, gains, ctx);
}

/** Joueurs dont on attend un geste pendant cette étape. */
function expected(s: DigniteState): string[] {
  if (s.phase === 'repondre') return s.epreuve === 'vanne' ? autres(s) : ids(s);
  if (s.phase === 'scene') return [s.sujet];
  if (s.phase === 'vote') return s.epreuve === 'vanne' ? [s.sujet] : autres(s);
  return [];
}

function done(s: DigniteState, id: string): boolean {
  if (s.phase === 'repondre') return id in s.reponses && (s.epreuve !== 'aveu' || id in s.votes);
  if (s.phase === 'vote') return id in s.votes;
  return false;
}

/** Réponses permises à ce joueur pendant `repondre`. */
function allowed(s: DigniteState, id: string): readonly string[] {
  if (s.epreuve === 'aveu') return ['oui', 'non', 'joker'];
  if (s.epreuve === 'dos') return ['a', 'b'];
  if (s.epreuve === 'enchere') return [...PRIX, 'non'];
  return [...(s.mains[id] ?? []).map((_, i) => String(i)), 'joker'];
}

function advance(s: DigniteState, ctx: GameContext): DigniteState {
  if (s.phase === 'annonce') return openJeu(s, ctx);
  if (s.phase === 'repondre') return closeRepondre(s, ctx);
  if (s.phase === 'scene') return closeScene(s, ctx);
  if (s.phase === 'vote') return closeVote(s, ctx);
  if (s.phase === 'revele') return openManche(s, ctx);
  return s;
}

function settle(s: DigniteState, ctx: GameContext) {
  return ok(everyConnectedDone(ctx, expected(s), (id) => done(s, id)) ? advance(s, ctx) : s);
}

export const zeroDignite: GameModule<DigniteState, DigniteSettings> = {
  manifest: {
    id: 'zero-dignite',
    name: 'Zéro Dignité',
    description:
      'Aveux anonymes, dilemmes infâmes, enchères de la honte, mythos et vacheries. Le jeu le plus trash de la maison. Réservé aux adultes.',
    icon: '🔞',
    category: 'quiz',
    version: '1.0.0',
    apiVersion: 1,
    minPlayers: 3,
    maxPlayers: 10,
    durationMin: 15,
    notice: {
      goal: 'Perdre sa dignité avant les autres, et gagner des points en échange.',
      steps: Object.values(FICHES).map((f) => `${f.title} : ${f.rule}`),
      tips: [
        'Pour adultes consentants : on peut refuser à chaque manche, sans perdre de points.',
        'Aveu anonyme : personne ne voit qui a répondu quoi, même après la partie. À trois, on devine vite : pensez au joker.',
        'Ce qui est raconté ici reste ici.',
      ],
    },
  },

  settingsSchema: digniteSettingsSchema,
  defaultSettings: digniteSettingsSchema.parse({}),
  actions: { choix: choixSchema, pari: choixSchema, secret: choixSchema, fini: z.object({}), refus: z.object({}) },

  initialize(settings, players) {
    return {
      phase: 'ready',
      settings: digniteSettingsSchema.parse(settings),
      manche: 0,
      epreuve: 'aveu',
      sac: [],
      players: directory(players),
      points: Object.fromEntries(players.map((p) => [p.id, 0])),
      decks: {},
      line: '',
      prompt: '',
      choix: null,
      sujet: '',
      passages: {},
      reponses: {},
      votes: {},
      mains: {},
      options: [],
      refus: false,
      verdict: '',
      gagnante: null,
      gains: {},
      endsAt: 0,
      dureeMs: 0,
      iaJob: null,
      ia: false,
    };
  },

  onPlayerJoin(s, p: PlayerRef) {
    if (s.phase !== 'ready') return s;
    return { ...s, players: { ...s.players, [p.id]: p.name }, points: { ...s.points, [p.id]: s.points[p.id] ?? 0 } };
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
    if (ids(s).length < 3) return fail('Il faut au moins trois joueurs');
    return ok(openManche({ ...s, iaJob: nouveauTravailIa(ctx) }, ctx));
  },

  handleAction(s, p, type, payload, ctx) {
    if (!(p.id in s.players)) return fail('Joueur inconnu dans cette partie');
    if (type === 'fini' || type === 'refus') {
      if (s.phase !== 'scene' || p.id !== s.sujet) return fail('Ce n’est pas à vous');
      if (type === 'refus') return ok(refuse(s, ctx));
      if (s.epreuve === 'mytho' && !s.reponses[p.id]) return fail('Choisissez d’abord : vrai ou mytho');
      return ok(closeScene(s, ctx));
    }
    const parsed = choixSchema.safeParse(payload);
    if (!parsed.success) return fail('Réponse invalide');
    const { choix } = parsed.data;

    // Le conteur dit au serveur, en secret, si son histoire est vraie.
    if (type === 'secret') {
      if (s.phase !== 'scene' || s.epreuve !== 'mytho' || p.id !== s.sujet) return fail('Ce n’est pas à vous');
      if (choix !== 'vrai' && choix !== 'mytho') return fail('Réponse invalide');
      return ok({ ...s, reponses: { [p.id]: choix } });
    }
    if (type === 'pari') {
      if (s.phase !== 'repondre' || s.epreuve !== 'aveu') return fail('Pas de pari maintenant');
      if (p.id in s.votes) return fail('Pari déjà enregistré');
      if (!/^\d{1,2}$/.test(choix) || Number(choix) > ids(s).length) return fail('Pari invalide');
      return settle({ ...s, votes: { ...s.votes, [p.id]: choix } }, ctx);
    }
    if (type !== 'choix') return fail('Action inconnue');
    if (!expected(s).includes(p.id) || s.phase === 'scene') return fail('Rien à choisir maintenant');
    if (s.phase === 'repondre') {
      if (p.id in s.reponses) return fail('Réponse déjà enregistrée');
      if (!allowed(s, p.id).includes(choix)) return fail('Réponse invalide');
      return settle({ ...s, reponses: { ...s.reponses, [p.id]: choix } }, ctx);
    }
    if (p.id in s.votes) return fail('Vote déjà enregistré');
    const votes =
      s.epreuve === 'vanne' ? s.options.map((o) => o.id) : s.epreuve === 'enchere' ? ['oui', 'non'] : ['vrai', 'mytho'];
    if (!votes.includes(choix)) return fail('Vote invalide');
    return settle({ ...s, votes: { ...s.votes, [p.id]: choix } }, ctx);
  },

  pendingJob: (s) => travailIa(s.iaJob, s.phase),
  runJob: (_job, ctx, signal) => ecrireCartes(RECETTES, ctx, signal),
  completeJob(s, jobId, outcome, ctx) {
    if (jobId !== s.iaJob) return s;
    const cartes = cartesRecues(outcome);
    const ia = Object.values(cartes).some((list) => list.length > 0);
    const decks = { ...s.decks };
    for (const [nom, list] of Object.entries(cartes)) {
      if (list.length > 0)
        decks[nom] = meler(list, decks[nom] ?? freshDeck(`zero-dignite:${nom}`, SOURCES[nom]!, ctx.random));
    }
    return { ...s, iaJob: null, ia, decks };
  },

  onTimer: (s, key, ctx) => (key === TIMER ? advance(s, ctx) : s),
  nextRound: advance,
  calculateScores: (s) => rankEntries(s.players, s.points),
  end: finish,

  getPublicState(s) {
    const shown = s.phase === 'revele';
    const fiche = FICHES[s.epreuve];
    // Pendant l’annonce, le sujet reste caché : la règle d’abord, la mauvaise nouvelle ensuite.
    const visible = s.phase !== 'annonce' && s.phase !== 'ready' && s.phase !== 'final';
    return {
      mode: 'dignite' as const,
      phase: s.phase,
      ia: s.ia,
      epreuve: s.epreuve,
      ...fiche,
      manche: s.manche,
      total: s.settings.manches,
      line: s.line,
      prompt: visible ? s.prompt : '',
      choix: visible ? s.choix : null,
      sujet: visible && s.sujet ? { id: s.sujet, name: nom(s, s.sujet) } : null,
      prix: s.epreuve === 'enchere' && s.sujet && visible ? Number(s.reponses[s.sujet]) : null,
      joueurs: ids(s).length,
      options:
        s.phase === 'vote' || shown
          ? s.options.map((o) => ({
              id: o.id,
              text: o.text,
              auteur: shown ? nom(s, o.auteur) : null,
              gagnante: shown && o.id === s.gagnante,
            }))
          : [],
      verdict: shown ? s.verdict : '',
      gagnante: shown ? s.gagnante : null,
      gains: shown
        ? Object.entries(s.gains)
            .map(([id, points]) => ({ name: nom(s, id), points }))
            .sort((a, b) => b.points - a.points)
        : [],
      pending: expected(s)
        .filter((id) => !done(s, id))
        .map((id) => nom(s, id)),
      endsAt: s.endsAt,
      durationMs: s.dureeMs,
      ranking: rankEntries(s.players, s.points),
    };
  },

  getPlayerState(s, playerId) {
    return {
      points: s.points[playerId] ?? 0,
      rank: rankEntries(s.players, s.points).find((e) => e.playerId === playerId)?.rank ?? null,
      jeSuisSujet: s.sujet === playerId,
      reponse: s.reponses[playerId] ?? null,
      vote: s.votes[playerId] ?? null,
      main: s.phase === 'repondre' ? (s.mains[playerId] ?? []).map((card) => vanneDe(s, card)) : [],
      gain: s.phase === 'revele' ? (s.gains[playerId] ?? 0) : 0,
    };
  },

  getHostState: () => ({}),
  isFinished: (s) => s.phase === 'final',

  suggest(s, playerId, random) {
    if (!expected(s).includes(playerId) || done(s, playerId)) return null;
    const key = `${s.manche}-${s.phase}`;
    if (s.phase === 'scene') {
      if (s.epreuve === 'mytho' && !s.reponses[playerId])
        return { type: 'secret', payload: { choix: random() < 0.5 ? 'vrai' : 'mytho' }, key: `${key}-secret` };
      return { type: 'fini', payload: {}, key };
    }
    if (s.phase === 'repondre') {
      if (!(playerId in s.reponses))
        return { type: 'choix', payload: { choix: pick(allowed(s, playerId), random) }, key };
      const pari = String(Math.floor(random() * (ids(s).length + 1)));
      return { type: 'pari', payload: { choix: pari }, key: `${key}-pari` };
    }
    const votes =
      s.epreuve === 'vanne' ? s.options.map((o) => o.id) : s.epreuve === 'enchere' ? ['oui', 'non'] : ['vrai', 'mytho'];
    return { type: 'choix', payload: { choix: pick(votes, random) }, key };
  },
};
