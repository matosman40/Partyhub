import { z } from 'zod';
import type { GameContext, GameModule, PlayerRef } from '@partyhub/shared';
import { freshDeck, markDrawn } from '../common/deck.js';
import { directory, everyConnectedDone, fail, ok, rankEntries, shuffle } from '../common/engine.js';
import { BANQUE, souffler } from '../doublage/decoupe.js';
import { FILMS, GENRES, type FilmId } from '../doublage/films.js';
import { TOUTES, voixSchema, type Voix } from '../doublage/module.js';
import { dureeMs, ROLES, rolesDe, type Role, type Scene } from '../doublage/scenes.js';

/**
 * VO massacrée : un extrait passe en version originale, chaque équipe lui écrit des sous-titres, puis les équipes
 * échangent leurs textes. Chacune double les mots des autres, téléphone pour micro. La TV rejoue le tout, sous-titres
 * et voix, et chacun note le texte d’un côté, les voix de l’autre.
 *
 * Seul, on écrit et on double son propre texte, sans vote. Les films et leurs minutages sont ceux du Doublage sauvage.
 */

export const voMassacreeSettingsSchema = z.object({
  manches: z.number().int().min(1).max(4).default(2),
  genre: z.enum(['tout', ...GENRES]).default('tout'),
});
export type VoMassacreeSettings = z.infer<typeof voMassacreeSettingsSchema>;

export type VoMassacreePhase =
  | 'ready'
  | 'casting'
  | 'projection'
  | 'ecriture'
  | 'coulisses'
  | 'doublage'
  | 'rediffusion'
  | 'vote'
  | 'bilan'
  | 'final';

export const LIGNE_MAX = 90;
export const POINTS_ETOILE = 20;
const SUITE = 'suite';
const EQUIPES_MAX = 3;
/** Jeux d’idées par joueur : « Souffler » en propose un autre à chaque appui. */
const IDEES = 3;
const CASTING_MS = 7000;
const CHARGE_MS = 25_000;
const COULISSES_MS = 45_000;
/** Compte à rebours avant chaque prise : le temps de voir quelle équipe passe. */
const ELAN_MS = 6000;
const ENVOI_MS = 9000;
const REJEU_MARGE_MS = 6000;
const VOTE_MS = 60_000;
const BILAN_MS = 12_000;
const ECHECS_MAX = 3;

const lignesSchema = z.object({ lignes: z.array(z.string().trim().max(LIGNE_MAX)).max(12) });
const pretSchema = z.object({ micro: z.boolean() });
const etoile = z.number().int().min(1).max(5).nullable();
const noteSchema = z.object({ textes: z.array(etoile).max(EQUIPES_MAX), voix: z.array(etoile).max(EQUIPES_MAX) });
const cleSchema = z.object({ cle: z.number().int().min(0) });
type Notes = z.infer<typeof noteSchema>;

export interface VoMassacreeState {
  phase: VoMassacreePhase;
  settings: VoMassacreeSettings;
  players: Record<string, string>;
  points: Record<string, number>;
  manche: number;
  scene: Scene | null;
  scenes: string[];
  horsService: FilmId[];
  equipes: string[][];
  idees: Record<string, string[][]>;
  dits: string[];
  /** Lignes rendues par chaque joueur, une case par réplique. */
  lignes: Record<string, string[]>;
  /** Texte complet de chaque équipe, une fois l’écriture finie. */
  textes: string[][];
  prets: Record<string, { micro: boolean }>;
  /** Version en cours de doublage ou de rejeu : le texte de l’équipe `version`, joué par la suivante. */
  version: number;
  voix: Record<string, Voix>;
  muets: string[];
  notes: Record<string, Notes>;
  cle: number;
  charge: boolean;
  echecs: number;
  panne: boolean;
  debutAt: number;
  endsAt: number;
  dureeMs: number;
}

const ids = (s: VoMassacreeState) => Object.keys(s.players);
const nom = (s: VoMassacreeState, id: string) => s.players[id] ?? '?';
const courante = (s: VoMassacreeState): Scene => s.scene ?? TOUTES[0]!;
const equipeDe = (s: VoMassacreeState, id: string) => s.equipes.findIndex((e) => e.includes(id));
/** L’équipe qui double le texte de l’équipe `version`. Seule en lice, elle double le sien. */
const doubleurs = (s: VoMassacreeState, version: number): number => (version + 1) % Math.max(1, s.equipes.length);

/** Un, deux ou trois joueurs : chacun pour soi. Au-delà, deux ou trois équipes. */
export function former(joueurs: readonly string[]): string[][] {
  const n = joueurs.length <= 3 ? joueurs.length : joueurs.length <= 5 ? 2 : EQUIPES_MAX;
  const equipes: string[][] = Array.from({ length: n }, () => []);
  joueurs.forEach((id, i) => equipes[i % n]!.push(id));
  return equipes;
}

/** Qui, dans une équipe de `n`, s’occupe de chaque réplique : un personnage chacun, ou une ligne sur `n`. */
export function repartir(scene: Scene, n: number): number[] {
  const roles = rolesDe(scene);
  return scene.repliques.map((r, i) => (n <= roles.length ? roles.indexOf(r[0]) : i) % Math.max(1, n));
}

const convient = (x: Scene) => x.repliques.length >= 4 && x.repliques.length <= 10;
const JOUABLES = TOUTES.filter(convient);
const parId = (id: string): Scene => JOUABLES.find((x) => x.id === id) ?? JOUABLES[0]!;

function go(s: VoMassacreeState, phase: VoMassacreePhase, ms: number, ctx: GameContext): VoMassacreeState {
  ctx.cancel(SUITE);
  if (ms > 0) ctx.schedule(SUITE, ms);
  return { ...s, phase, debutAt: ctx.now(), endsAt: ms > 0 ? ctx.now() + ms : 0, dureeMs: ms };
}

function tirer(prev: VoMassacreeState, ctx: GameContext): VoMassacreeState {
  const { genre } = prev.settings;
  const lisible = (x: Scene) => !prev.horsService.includes(x.film);
  const voulu = (x: Scene) => lisible(x) && (genre === 'tout' || FILMS[x.film].genre === genre);
  const pile = [
    ...prev.scenes,
    ...freshDeck(
      'vo-massacree:scenes',
      JOUABLES.map((x) => x.id),
      ctx.random,
    ),
  ].map(parId);
  const scene = pile.find(voulu) ?? pile.find(lisible) ?? pile[0]!;
  markDrawn('vo-massacree:scenes', scene.id);
  // On passe les questions en questions : l’idée soufflée tombe mieux.
  const patron = scene.repliques.map((r) => [r[0], r[1], r[2], r[3].endsWith('?') ? '?' : ''] as const);
  const dits = new Set(prev.dits);
  const idees: Record<string, string[][]> = {};
  for (let jeu = 0; jeu < IDEES; jeu++) {
    for (const id of ids(prev)) {
      const textes = souffler(patron, BANQUE, dits, ctx.random);
      for (const t of textes) dits.add(t);
      (idees[id] ??= []).push(textes.map((t) => t.slice(0, LIGNE_MAX)));
    }
  }
  return go(
    {
      ...prev,
      scene,
      scenes: prev.scenes.filter((id) => id !== scene.id),
      idees,
      dits: Object.values(idees).flat(2),
      lignes: {},
      textes: [],
      prets: {},
      version: 0,
      voix: {},
      muets: [],
      notes: {},
      cle: prev.cle + 1,
      charge: false,
    },
    'casting',
    CHARGE_MS,
    ctx,
  );
}

function ouvrir(s: VoMassacreeState, ctx: GameContext): VoMassacreeState {
  if (s.manche >= s.settings.manches) return go(s, 'final', 0, ctx);
  const ici = ctx.connectedPlayerIds().filter((id) => id in s.players);
  const equipes = former(shuffle(ici.length > 0 ? ici : ids(s), ctx.random));
  return tirer({ ...s, manche: s.manche + 1, equipes, echecs: 0 }, ctx);
}

function echec(prev: VoMassacreeState, ctx: GameContext, film?: FilmId): VoMassacreeState {
  const s = film ? { ...prev, horsService: [...prev.horsService, film] } : prev;
  if (s.echecs + 1 >= ECHECS_MAX) return go({ ...s, panne: true }, 'final', 0, ctx);
  return tirer({ ...s, echecs: s.echecs + 1 }, ctx);
}

const equipiers = (s: VoMassacreeState) => s.equipes.flat();
const mesRepliques = (s: VoMassacreeState, id: string): number[] => {
  const equipe = s.equipes[equipeDe(s, id)];
  if (!equipe) return [];
  const moi = equipe.indexOf(id);
  return repartir(courante(s), equipe.length).flatMap((qui, i) => (qui === moi ? [i] : []));
};

/** Lignes à écrire par la personne la plus chargée : c’est elle qui fixe le temps. */
const tempsEcriture = (s: VoMassacreeState) =>
  40_000 + Math.max(...equipiers(s).map((id) => mesRepliques(s, id).length)) * 14_000;

/** Assemble les textes. Une ligne oubliée prend une idée soufflée : personne ne double du vide. */
function apresEcriture(s: VoMassacreeState, ctx: GameContext): VoMassacreeState {
  const scene = courante(s);
  const textes = s.equipes.map((equipe) => {
    const part = repartir(scene, equipe.length);
    return scene.repliques.map((_, i) => {
      const id = equipe[part[i]!]!;
      return s.lignes[id]?.[i] || s.idees[id]?.[0]?.[i] || '…';
    });
  });
  return go({ ...s, textes }, 'coulisses', COULISSES_MS, ctx);
}

const enPrise = (s: VoMassacreeState): string[] => s.equipes[doubleurs(s, s.version)] ?? [];
const attendus = (s: VoMassacreeState) => enPrise(s).filter((id) => s.prets[id]?.micro && !s.muets.includes(id));
const voixCompletes = (s: VoMassacreeState) => attendus(s).every((id) => s.voix[id]);

const doubler = (s: VoMassacreeState, version: number, ctx: GameContext) =>
  go({ ...s, version }, 'doublage', ELAN_MS + dureeMs(courante(s)), ctx);

function rejouer(s: VoMassacreeState, version: number, ctx: GameContext): VoMassacreeState {
  return go({ ...s, version, cle: s.cle + 1 }, 'rediffusion', dureeMs(courante(s)) + REJEU_MARGE_MS, ctx);
}

function apresPrise(s: VoMassacreeState, ctx: GameContext): VoMassacreeState {
  return s.version + 1 < s.equipes.length ? doubler(s, s.version + 1, ctx) : rejouer(s, 0, ctx);
}

function apresRejeu(s: VoMassacreeState, ctx: GameContext): VoMassacreeState {
  if (s.version + 1 < s.equipes.length) return rejouer(s, s.version + 1, ctx);
  return s.equipes.length < 2 ? compter(s, ctx) : go(s, 'vote', VOTE_MS, ctx);
}

/** Ce qu’un joueur a le droit de noter : ni son texte, ni ses voix. */
function aNoter(s: VoMassacreeState, id: string): { textes: boolean[]; voix: boolean[] } {
  const e = equipeDe(s, id);
  return {
    textes: s.equipes.map((_, v) => e >= 0 && v !== e),
    voix: s.equipes.map((_, v) => e >= 0 && doubleurs(s, v) !== e),
  };
}

function moyenne(notes: Array<number | null | undefined>): number | null {
  const n = notes.filter((x): x is number => typeof x === 'number');
  return n.length > 0 ? n.reduce((a, b) => a + b, 0) / n.length : null;
}

function resultats(s: VoMassacreeState) {
  const notes = Object.values(s.notes);
  const lignes = s.equipes.map((_, v) => ({
    texte: moyenne(notes.map((n) => n.textes[v])),
    voix: moyenne(notes.map((n) => n.voix[v])),
  }));
  const seulPremier = (cle: 'texte' | 'voix') => {
    const max = Math.max(0, ...lignes.map((l) => l[cle] ?? 0));
    const premiers = lignes.flatMap((l, i) => (max > 0 && l[cle] === max ? [i] : []));
    return premiers.length === 1 ? premiers[0]! : -1;
  };
  return { lignes, plume: seulPremier('texte'), voix: seulPremier('voix') };
}

function compter(s: VoMassacreeState, ctx: GameContext): VoMassacreeState {
  const points = { ...s.points };
  resultats(s).lignes.forEach((l, v) => {
    for (const id of s.equipes[v]!) points[id] = (points[id] ?? 0) + Math.round((l.texte ?? 0) * POINTS_ETOILE);
    for (const id of s.equipes[doubleurs(s, v)]!)
      points[id] = (points[id] ?? 0) + Math.round((l.voix ?? 0) * POINTS_ETOILE);
  });
  return go({ ...s, points }, 'bilan', BILAN_MS, ctx);
}

function avance(s: VoMassacreeState, ctx: GameContext): VoMassacreeState {
  switch (s.phase) {
    case 'casting':
      return s.charge ? go(s, 'projection', dureeMs(courante(s)) + 1500, ctx) : echec(s, ctx);
    case 'projection':
      return go(s, 'ecriture', tempsEcriture(s), ctx);
    case 'ecriture':
      return apresEcriture(s, ctx);
    case 'coulisses':
      return doubler(s, 0, ctx);
    case 'doublage': {
      if (voixCompletes(s) || ctx.now() > s.endsAt + ENVOI_MS / 2) return apresPrise(s, ctx);
      ctx.schedule(SUITE, ENVOI_MS);
      return s;
    }
    case 'rediffusion':
      return apresRejeu(s, ctx);
    case 'vote':
      return compter(s, ctx);
    case 'bilan':
      return ouvrir(s, ctx);
    default:
      return s;
  }
}

/** Distribution d’une version : un rôle de la bande par comédien, avec les personnages qu’il joue. */
function distribution(s: VoMassacreeState, version: number) {
  const scene = courante(s);
  const equipe = s.equipes[doubleurs(s, version)] ?? [];
  const part = repartir(scene, equipe.length);
  const roles = equipe.map((id, i) => {
    const joues = [...new Set(scene.repliques.filter((_, k) => part[k] === i).map((r) => scene.roles[r[0]] ?? ''))];
    return { role: ROLES[i]!, personnage: joues.join(' / '), id, name: nom(s, id) };
  });
  return { roles, part };
}

function sceneVue(s: VoMassacreeState) {
  const c = courante(s);
  const film = FILMS[c.film];
  const enScene = s.phase === 'coulisses' || s.phase === 'doublage' || s.phase === 'rediffusion';
  const { roles, part } = enScene
    ? distribution(s, s.version)
    : {
        // Avant l’échange, la bande montre les personnages d’origine, sans texte.
        roles: rolesDe(c).map((r) => ({ role: r, personnage: '', id: r as string, name: c.roles[r] ?? '' })),
        part: null,
      };
  return {
    titre: c.titre || film.titre,
    film: film.titre,
    annee: film.annee,
    dureeMs: dureeMs(c),
    roles,
    repliques: c.repliques.map((r, i) => ({
      role: (part ? ROLES[part[i]!] : r[0]) as Role,
      debut: Math.round((r[1] - c.debut) * 1000),
      fin: Math.round((r[2] - c.debut) * 1000),
      texte: enScene && s.phase !== 'coulisses' ? (s.textes[s.version]?.[i] ?? '') : '',
    })),
  };
}

const noms = (s: VoMassacreeState, equipe: number) => (s.equipes[equipe] ?? []).map((id) => nom(s, id));

function publicView(s: VoMassacreeState) {
  const joue = s.phase !== 'ready' && s.phase !== 'final';
  const c = courante(s);
  const r = s.phase === 'bilan' ? resultats(s) : null;
  return {
    mode: 'vo-massacree' as const,
    phase: s.phase,
    manche: s.manche,
    total: s.settings.manches,
    scene: joue ? sceneVue(s) : null,
    video: joue ? { cle: s.cle, url: FILMS[c.film].url, debut: c.debut, fin: c.fin } : null,
    charge: s.charge,
    equipes: joue ? s.equipes.map((_, i) => noms(s, i)) : [],
    version: s.version,
    auteurs: joue ? noms(s, s.version) : [],
    comediens: joue ? enPrise(s).map((id) => nom(s, id)) : [],
    attente:
      s.phase === 'ecriture'
        ? equipiers(s)
            .filter((id) => !s.lignes[id])
            .map((id) => nom(s, id))
        : s.phase === 'coulisses'
          ? equipiers(s)
              .filter((id) => !s.prets[id])
              .map((id) => nom(s, id))
          : [],
    versions:
      s.phase === 'vote'
        ? s.equipes.map((_, v) => ({ textes: noms(s, v), voix: noms(s, doubleurs(s, v)), extrait: s.textes[v] ?? [] }))
        : [],
    votants: Object.keys(s.notes).length,
    joueurs: equipiers(s).length,
    bilan: r
      ? s.equipes.map((_, v) => ({
          textes: noms(s, v),
          voix: noms(s, doubleurs(s, v)),
          noteTexte: r.lignes[v]!.texte,
          noteVoix: r.lignes[v]!.voix,
          plume: r.plume === v,
          vedettes: r.voix === v,
          replique: [...(s.textes[v] ?? [])].sort((a, b) => b.length - a.length)[0] ?? '',
        }))
      : null,
    panne: s.panne,
    endsAt: s.endsAt,
    durationMs: s.dureeMs,
    ranking: rankEntries(s.players, s.points),
  };
}
export type VoMassacreePublic = ReturnType<typeof publicView>;

/** Ce que chacun doit jouer, et quand : visible dès les coulisses. */
function partition(s: VoMassacreeState, id: string) {
  const equipe = equipeDe(s, id);
  if (equipe < 0 || s.textes.length === 0) return null;
  const version = s.equipes.findIndex((_, v) => doubleurs(s, v) === equipe);
  const { part } = distribution(s, version);
  const moi = s.equipes[equipe]!.indexOf(id);
  return {
    role: ROLES[moi]!,
    rang: version + 1,
    auteurs: noms(s, version),
    lignes: courante(s).repliques.map((r, i) => ({
      moi: part[i] === moi,
      qui: courante(s).roles[r[0]] ?? '',
      texte: s.textes[version]![i]!,
      secondes: Math.max(1, Math.round(r[2] - r[1])),
    })),
  };
}

export const voMassacree: GameModule<VoMassacreeState, VoMassacreeSettings> = {
  manifest: {
    id: 'vo-massacree',
    name: 'VO massacrée',
    description:
      'Chaque équipe écrit de faux sous-titres pour le même extrait, puis les équipes échangent : à vous de doubler le texte des autres, au micro du téléphone. Réservé aux adultes.',
    icon: '📼',
    category: 'quiz',
    version: '1.0.0',
    apiVersion: 1,
    minPlayers: 1,
    maxPlayers: 8,
    durationMin: 15,
    notice: {
      goal: 'Écrire le pire texte possible, et le faire dire aux autres.',
      steps: [
        'La TV passe un extrait en version originale. Film, dessin animé ou vieille pub : c’est au choix.',
        'Chaque équipe écrit ses sous-titres sur les téléphones. Jusqu’à trois joueurs, c’est chacun pour soi.',
        'Les équipes échangent leurs textes : vous découvrez ce que vous allez devoir dire.',
        'Chaque équipe double à son tour, dès que sa ligne touche le repère.',
        'Tout repasse à la TV, avec les sous-titres et vos voix. Notez les textes d’un côté, les voix de l’autre.',
      ],
      tips: [
        'Pensez à celui qui devra le dire à voix haute.',
        'En panne ? « Souffler » propose une réplique.',
        'Seul, vous doublez votre propre texte, sans vote : parfait pour s’entraîner.',
      ],
    },
  },

  settingsSchema: voMassacreeSettingsSchema,
  defaultSettings: voMassacreeSettingsSchema.parse({}),
  actions: { lignes: lignesSchema, pret: pretSchema, voix: voixSchema, muet: z.object({}), note: noteSchema },
  hostActions: { charge: cleSchema, refus: cleSchema, fini: cleSchema },

  handleHostAction(s, type, payload, ctx) {
    const parsed = cleSchema.safeParse(payload);
    if (!parsed.success) return fail('Données invalides');
    if (parsed.data.cle !== s.cle) return ok(s);
    if (type === 'charge') {
      if (s.phase !== 'casting' || s.charge) return ok(s);
      const reste = Math.max(1500, CASTING_MS - (ctx.now() - s.debutAt));
      return ok({ ...go(s, 'casting', reste, ctx), charge: true });
    }
    if (type === 'refus') return ok(s.phase === 'casting' && !s.charge ? echec(s, ctx, courante(s).film) : s);
    if (type === 'fini') return ok(s.phase === 'rediffusion' ? apresRejeu(s, ctx) : s);
    return fail('Action inconnue');
  },

  initialize(settings, players) {
    return {
      phase: 'ready',
      settings: voMassacreeSettingsSchema.parse(settings),
      players: directory(players),
      points: Object.fromEntries(players.map((p) => [p.id, 0])),
      manche: 0,
      scene: null,
      scenes: [],
      horsService: [],
      equipes: [],
      idees: {},
      dits: [],
      lignes: {},
      textes: [],
      prets: {},
      version: 0,
      voix: {},
      muets: [],
      notes: {},
      cle: 0,
      charge: false,
      echecs: 0,
      panne: false,
      debutAt: 0,
      endsAt: 0,
      dureeMs: 0,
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
    if (ids(s).length < 1) return fail('Il faut au moins un joueur');
    return ok(ouvrir(s, ctx));
  },

  handleAction(s, p, type, payload, ctx) {
    if (equipeDe(s, p.id) < 0) return fail('Vous jouerez à la prochaine manche');

    if (type === 'lignes') {
      if (s.phase !== 'ecriture') return fail('Ce n’est pas le moment d’écrire');
      const parsed = lignesSchema.safeParse(payload);
      if (!parsed.success) return fail('Sous-titre trop long');
      const miennes = mesRepliques(s, p.id);
      const lignes = courante(s).repliques.map((_, i) =>
        miennes.includes(i) ? (parsed.data.lignes[miennes.indexOf(i)] ?? '') : '',
      );
      const next = { ...s, lignes: { ...s.lignes, [p.id]: lignes } };
      return ok(everyConnectedDone(ctx, equipiers(s), (id) => id in next.lignes) ? apresEcriture(next, ctx) : next);
    }
    if (type === 'pret') {
      if (s.phase !== 'coulisses') return fail('Trop tard pour se préparer');
      const parsed = pretSchema.safeParse(payload);
      if (!parsed.success) return fail('Données invalides');
      const next = { ...s, prets: { ...s.prets, [p.id]: parsed.data } };
      return ok(everyConnectedDone(ctx, equipiers(s), (id) => id in next.prets) ? doubler(next, 0, ctx) : next);
    }
    if (type === 'voix' || type === 'muet') {
      if (s.phase !== 'doublage' || !enPrise(s).includes(p.id)) return fail('Aucune voix attendue maintenant');
      let next: VoMassacreeState;
      if (type === 'voix') {
        const parsed = voixSchema.safeParse(payload);
        if (!parsed.success) return fail('Enregistrement invalide');
        const { dataUrl, debut } = parsed.data;
        next = { ...s, voix: { ...s.voix, [p.id]: { dataUrl, debut } } };
      } else next = { ...s, muets: [...s.muets, p.id] };
      return ok(ctx.now() >= s.endsAt - 400 && voixCompletes(next) ? apresPrise(next, ctx) : next);
    }
    if (type === 'note') {
      if (s.phase !== 'vote') return fail('Pas de note attendue maintenant');
      if (p.id in s.notes) return fail('Notes déjà enregistrées');
      const parsed = noteSchema.safeParse(payload);
      if (!parsed.success) return fail('Notes invalides');
      const droit = aNoter(s, p.id);
      const garder = (notes: Array<number | null>, permis: boolean[]) =>
        permis.map((oui, i) => (oui ? (notes[i] ?? null) : null));
      const notes = { textes: garder(parsed.data.textes, droit.textes), voix: garder(parsed.data.voix, droit.voix) };
      if ([...notes.textes, ...notes.voix].every((n) => n === null)) return fail('Donnez au moins une note');
      const next = { ...s, notes: { ...s.notes, [p.id]: notes } };
      return ok(everyConnectedDone(ctx, equipiers(s), (id) => id in next.notes) ? compter(next, ctx) : next);
    }
    return fail('Action inconnue');
  },

  onTimer: (s, key, ctx) => (key === SUITE ? avance(s, ctx) : s),
  nextRound: (s, ctx) => (s.phase === 'doublage' ? apresPrise(s, ctx) : avance(s, ctx)),
  calculateScores: (s) => rankEntries(s.players, s.points),
  end: (s, ctx) => go(s, 'final', 0, ctx),
  getPublicState: publicView,

  getPlayerState(s, playerId) {
    const miennes = s.phase === 'ecriture' ? mesRepliques(s, playerId) : [];
    const scene = s.phase === 'doublage' && enPrise(s).includes(playerId);
    return {
      points: s.points[playerId] ?? 0,
      rank: rankEntries(s.players, s.points).find((e) => e.playerId === playerId)?.rank ?? null,
      equipe: equipeDe(s, playerId),
      aEcrire: miennes.map((i) => {
        const [role, debut, fin] = courante(s).repliques[i]!;
        return {
          numero: i + 1,
          qui: courante(s).roles[role] ?? '',
          secondes: Math.max(1, Math.round(fin - debut)),
          idees: (s.idees[playerId] ?? []).map((jeu) => jeu[i] ?? ''),
        };
      }),
      rendu: playerId in s.lignes,
      partition: s.phase === 'coulisses' ? partition(s, playerId) : null,
      pret: playerId in s.prets,
      role: scene ? ROLES[enPrise(s).indexOf(playerId)]! : null,
      aNoter: s.phase === 'vote' && !(playerId in s.notes) ? aNoter(s, playerId) : null,
    };
  },

  /** Les voix ne vont qu’à l’écran principal, le temps du rejeu de leur version. */
  getHostState: (s) => ({
    voix:
      s.phase === 'rediffusion'
        ? Object.fromEntries(enPrise(s).flatMap((id, i) => (s.voix[id] ? [[ROLES[i]!, s.voix[id]]] : [])))
        : null,
  }),
  isFinished: (s) => s.phase === 'final',

  /** Un robot écrit avec la banque, se tait au micro et note au hasard. */
  suggest(s, playerId, random) {
    if (equipeDe(s, playerId) < 0) return null;
    if (s.phase === 'ecriture' && !(playerId in s.lignes))
      return {
        type: 'lignes',
        payload: { lignes: mesRepliques(s, playerId).map((i) => s.idees[playerId]?.[1]?.[i] ?? '') },
        key: `lignes-${s.manche}`,
      };
    if (s.phase === 'coulisses' && !(playerId in s.prets))
      return { type: 'pret', payload: { micro: false }, key: `pret-${s.manche}` };
    if (s.phase === 'vote' && !(playerId in s.notes)) {
      const n = () => s.equipes.map(() => 1 + Math.floor(random() * 5));
      return { type: 'note', payload: { textes: n(), voix: n() }, key: `note-${s.manche}` };
    }
    return null;
  },
};
