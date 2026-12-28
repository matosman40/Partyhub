import { z } from 'zod';
import type { BotSuggestion, GameContext, GameModule, GameResult, PlayerRef } from '@partyhub/shared';
import { directory, fail, normalizeText, ok, rankEntries, shuffle } from '../common/engine.js';
import { CADRAN, COULEURS, MUR, OFFRANDE_MAX, RAYON, chaleur, ecartCadran, type Couleur } from './regles.js';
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
 * La Cave d’Odile : une salle d’escape game, coopérative. La TV montre la cave et le chrono ; chaque téléphone sait
 * quelque chose que les autres ignorent, donc il faut parler. Six énigmes, dans l’ordre, avec capteurs, micro ou
 * caméra, et toujours une manière de faire sans.
 *
 * Tout ce qui est secret reste sur le serveur : un chiffre n’est envoyé que s’il est éclairé, une réponse jamais.
 */

const texts = z.array(z.string().min(1)).min(1);
const enigme = z.object({ titre: z.string(), consigne: z.string(), reussite: z.string(), indices: texts.length(2) });
const DATA = z
  .object({
    intro: z.string(),
    enigmes: z.object({
      noir: enigme,
      bougies: enigme,
      gardien: enigme,
      offrandes: enigme,
      coffre: enigme,
      porte: enigme,
    }),
    maris: texts.length(6),
    tues: texts,
    naturels: texts,
    tentations: texts,
    couleurs: z.object({ rouge: texts, vert: texts, bleu: texts, jaune: texts }),
    mots: z.array(z.object({ mot: z.string().regex(/^[A-Z]{5,10}$/), devinette: z.string() })).min(1),
    refus: z.object({ code: texts, bougie: texts, couleur: texts, coffre: texts, mot: texts }),
    bouges: z.object({ mouvement: texts, bruit: texts, lache: texts }),
    gagne: texts,
    perdu: texts,
  })
  .parse(raw);

export type EnigmeId = keyof typeof DATA.enigmes;
export const ORDRE: readonly EnigmeId[] = ['noir', 'bougies', 'gardien', 'offrandes', 'coffre', 'porte'];
const ICONES: Record<EnigmeId, string> = {
  noir: '🕯️',
  bougies: '💨',
  gardien: '👻',
  offrandes: '📸',
  coffre: '🎯',
  porte: '📢',
};

/** Seules les moqueries du gardien viennent de l’IA : une énigme, elle, doit rester juste. */
const RECETTES: RecettesIa = {
  tentations: {
    quoi: 'Phrase courte pour faire rire quelqu’un qui doit rester immobile et muet. Le joueur visé s’écrit « {nom} », sans accord de genre qui le vise.',
    exemples: DATA.tentations.filter((t) => t.includes('{nom}')),
    combien: 12,
    max: 90,
    valide: (c) => c.includes('{nom}'),
  },
};

export const caveSettingsSchema = z.object({
  /** Minutes au chrono ; 0 : sans limite. */
  minutes: z.union([z.literal(0), z.literal(15), z.literal(20), z.literal(30)]).default(20),
});
export type CaveSettings = z.infer<typeof caveSettingsSchema>;

export type CavePhase = 'ready' | 'intro' | 'enigme' | 'ouvert' | 'final';
const INTRO_MS = 12_000;
const OUVERT_MS = 7000;
const TIC_MS = 4000;
/** Un indice coûte une minute de chrono. */
export const INDICE_MS = 60_000;
export const GARDIEN_MS = 15_000;
/** Tous les cris doivent tomber dans cette fenêtre. */
export const CRI_MS = 3500;

const SYMBOLES = ['étoile', 'lune', 'cœur', 'éclair'] as const;
const LEURRES = ['crâne', 'goutte', 'crâne'] as const;

interface Chiffre {
  x: number;
  y: number;
  valeur: string;
  symbole: string;
}

interface Etats {
  noir: { chiffres: Chiffre[]; code: string; pistes: string[]; lampes: Record<string, { x: number; y: number }> };
  bougies: { maris: Array<{ nom: string; tue: boolean; allumee: boolean; histoire: string }> };
  gardien: { prets: string[]; passe: boolean; finAt: number; essais: number; tentation: string };
  offrandes: { voulues: Array<{ couleur: Couleur; devinette: string; par: string | null; url: string | null }> };
  coffre: { combinaison: number[]; rang: number; cadran: number };
  porte: { mot: string; devinette: string; lettres: string[]; trouve: boolean; cris: Record<string, number> };
}

export interface CaveState {
  phase: CavePhase;
  settings: CaveSettings;
  players: Record<string, string>;
  /** Joueurs connectés : les secrets d’un téléphone éteint passent aux autres. */
  presents: string[];
  etape: number;
  e: Partial<Etats>;
  indices: number;
  indicesPris: number;
  debutAt: number;
  finAt: number;
  phaseAt: number;
  message: { no: number; ton: 'bien' | 'mal' | 'odile'; texte: string };
  album: Array<{ url: string; auteur: string; couleur: Couleur }>;
  bourdes: Record<string, number>;
  iaJob: string | null;
  /** Moqueries à venir du gardien. */
  tentations: string[];
  gagne: boolean;
  reste: number;
  duree: number;
}

const lampeSchema = z.object({ x: z.number().min(0).max(1), y: z.number().min(0).max(1) });
const codeSchema = z.object({ valeur: z.string().regex(/^\d{4}$/) });
const souffleSchema = z.object({ i: z.number().int().min(0).max(5) });
const videSchema = z.object({}).passthrough();
const bougeSchema = z.object({ raison: z.enum(['mouvement', 'bruit', 'lache']) });
const offrandeSchema = z.object({
  couleur: z.enum(COULEURS),
  image: z.string().max(OFFRANDE_MAX).startsWith('data:image/').optional(),
});
const cadranSchema = z.object({
  v: z
    .number()
    .int()
    .min(0)
    .max(CADRAN - 1),
});
const motSchema = z.object({ valeur: z.string().trim().min(2).max(20) });

const nom = (s: CaveState, id: string) => s.players[id] ?? '?';
const pick = <T>(list: readonly T[], random: () => number): T => list[Math.floor(random() * list.length)]!;
export const idDe = (s: CaveState): EnigmeId => ORDRE[Math.min(s.etape, ORDRE.length - 1)]!;

/** Le téléphone chargé du k-ième secret. */
const porteur = (s: CaveState, k: number): string | null =>
  s.presents.length === 0 ? null : s.presents[k % s.presents.length]!;
/** Bougies : l’histoire d’un mari est chez un autre que celui qui peut le souffler. */
const conteur = (s: CaveState, k: number) => porteur(s, k + 1);
const mesK = (s: CaveState, id: string, n: number, qui = porteur) =>
  Array.from({ length: n }, (_, k) => k).filter((k) => qui(s, k) === id);

const dire = (s: CaveState, ton: CaveState['message']['ton'], texte: string): CaveState => ({
  ...s,
  message: { no: s.message.no + 1, ton, texte },
});

const remplir = (texte: string, valeurs: Record<string, string>) =>
  texte.replace(/\{(\w+)\}/g, (_, cle: string) => valeurs[cle] ?? '');

/** Place les chiffres sans qu’ils se touchent : au plus près, une lampe n’en éclaire qu’un ou deux. */
function placer(n: number, random: () => number): Array<{ x: number; y: number }> {
  const cases = shuffle(
    Array.from({ length: 10 }, (_, i) => ({ c: i % 5, l: Math.floor(i / 5) })),
    random,
  ).slice(0, n);
  return cases.map(({ c, l }) => ({
    x: 0.12 + c * 0.19 + (random() - 0.5) * 0.06,
    y: 0.28 + l * 0.44 + (random() - 0.5) * 0.14,
  }));
}

function preparer(id: EnigmeId, ctx: GameContext): Partial<Etats> {
  const r = () => ctx.random();
  if (id === 'noir') {
    const ordre = shuffle(SYMBOLES, r);
    const [a, b, c, d] = ordre as [string, string, string, string];
    const code = ordre.map(() => String(Math.floor(r() * 10)));
    const places = placer(ordre.length + LEURRES.length, r);
    const chiffres = [
      ...ordre.map((symbole, i) => ({ symbole, valeur: code[i]! })),
      ...LEURRES.map((symbole) => ({ symbole, valeur: String(Math.floor(r() * 10)) })),
    ].map((x, i) => ({ ...x, ...places[i]! }));
    const le = (x: string) => (x === 'cœur' ? 'le cœur' : x === 'éclair' || x === 'étoile' ? `l’${x}` : 'la lune');
    const pistes = shuffle(
      [
        `Le code commence par ${le(a)}.`,
        `Juste après ${le(b)}, il y a ${le(c)}.`,
        `Le code finit par ${le(d)}.`,
        'Les crânes et les gouttes mentent. Ignorez leurs chiffres.',
      ],
      r,
    );
    return { noir: { chiffres: shuffle(chiffres, r), code: code.join(''), pistes, lampes: {} } };
  }
  if (id === 'bougies') {
    const tues = shuffle(DATA.tues, r);
    const naturels = shuffle(DATA.naturels, r);
    const sort = shuffle([true, true, true, false, false, false], r);
    return {
      bougies: {
        maris: shuffle(DATA.maris, r).map((qui, i) => ({
          nom: qui,
          tue: sort[i]!,
          allumee: true,
          histoire: remplir((sort[i] ? tues : naturels)[i]!, { nom: qui }),
        })),
      },
    };
  }
  if (id === 'gardien') return { gardien: { prets: [], passe: false, finAt: 0, essais: 0, tentation: '' } };
  if (id === 'offrandes') {
    return {
      offrandes: {
        voulues: shuffle(COULEURS, r)
          .slice(0, 3)
          .map((couleur) => ({ couleur, devinette: pick(DATA.couleurs[couleur], r), par: null, url: null })),
      },
    };
  }
  if (id === 'coffre') {
    const combinaison: number[] = [];
    while (combinaison.length < 3) {
      const v = Math.floor(r() * CADRAN);
      if (ecartCadran(v, combinaison.at(-1) ?? 0) >= 20) combinaison.push(v);
    }
    return { coffre: { combinaison, rang: 0, cadran: 0 } };
  }
  const { mot, devinette } = pick(DATA.mots, r);
  let lettres = shuffle([...mot], r);
  if (lettres.join('') === mot) lettres = lettres.reverse();
  return { porte: { mot, devinette, lettres, trouve: false, cris: {} } };
}

const limite = (s: CaveState) => s.settings.minutes > 0;

function entrer(s: CaveState, etape: number, ctx: GameContext): CaveState {
  const id = ORDRE[etape]!;
  ctx.schedule('tic', TIC_MS);
  if (limite(s)) ctx.schedule('fin', Math.max(0, s.finAt - ctx.now()));
  return {
    ...s,
    phase: 'enigme',
    etape,
    e: preparer(id, ctx),
    indices: 0,
    phaseAt: ctx.now(),
    presents: connectes(s, ctx),
    message: { no: s.message.no + 1, ton: 'odile', texte: '' },
  };
}

function connectes(s: CaveState, ctx: GameContext): string[] {
  const ici = new Set(ctx.connectedPlayerIds());
  return Object.keys(s.players).filter((id) => ici.has(id));
}

function reussir(s: CaveState, ctx: GameContext): CaveState {
  ctx.cancel('gardien');
  const texte = DATA.enigmes[idDe(s)].reussite;
  if (s.etape + 1 >= ORDRE.length) return terminer(dire(s, 'bien', texte), true, ctx);
  // Le chrono s’arrête pendant l’annonce : on a le droit de savourer.
  ctx.cancel('fin');
  ctx.schedule('ouvert', OUVERT_MS);
  return dire({ ...s, phase: 'ouvert', finAt: s.finAt + OUVERT_MS, phaseAt: ctx.now() }, 'bien', texte);
}

function terminer(s: CaveState, gagne: boolean, ctx: GameContext): CaveState {
  for (const key of ['fin', 'tic', 'ouvert', 'gardien', 'cri']) ctx.cancel(key);
  const texte = remplir(
    pick(gagne ? DATA.gagne : DATA.perdu, () => ctx.random()),
    {
      n: String(Object.keys(s.players).length),
    },
  );
  return dire(
    {
      ...s,
      phase: 'final',
      gagne,
      reste: gagne && limite(s) ? Math.max(0, s.finAt - ctx.now()) : 0,
      duree: ctx.now() - s.debutAt,
    },
    gagne ? 'bien' : 'mal',
    texte,
  );
}

const bourde = (s: CaveState, id: string): CaveState => ({
  ...s,
  bourdes: { ...s.bourdes, [id]: (s.bourdes[id] ?? 0) + 1 },
});

/** Étape suivante, à la demande de l’hôte ou du minuteur. */
function avancer(s: CaveState, ctx: GameContext): CaveState {
  if (s.phase === 'intro') {
    const debut = ctx.now();
    return entrer({ ...s, debutAt: debut, finAt: debut + s.settings.minutes * 60_000 }, 0, ctx);
  }
  if (s.phase === 'enigme') return reussir(s, ctx);
  if (s.phase === 'ouvert') return entrer(s, s.etape + 1, ctx);
  return s;
}

function passage(s: CaveState, ctx: GameContext): CaveState {
  const g = s.e.gardien!;
  const tous = s.presents.length > 0 && s.presents.every((id) => g.prets.includes(id));
  if (g.passe || !tous) return s;
  // Après trois ratés, Gaston se lasse : il passe plus vite.
  const ms = g.essais >= 3 ? GARDIEN_MS / 2 : GARDIEN_MS;
  ctx.schedule('gardien', ms);
  ctx.schedule('tentation', 3000);
  return { ...s, e: { gardien: { ...g, passe: true, finAt: ctx.now() + ms, tentation: '' } } };
}

function crier(s: CaveState, ctx: GameContext): CaveState {
  const p = s.e.porte!;
  const depuis = ctx.now() - CRI_MS;
  const tous = s.presents.length > 0 && s.presents.every((id) => (p.cris[id] ?? 0) >= depuis);
  return tous ? reussir(s, ctx) : s;
}

function indice(s: CaveState, ctx: GameContext): GameResult<CaveState> {
  if (s.phase !== 'enigme') return fail('Pas d’indice maintenant');
  if (s.indices >= 3) return fail('Odile n’a plus rien à dire');
  let next: CaveState = { ...s, indices: s.indices + 1, indicesPris: s.indicesPris + 1 };
  if (limite(s)) {
    next = { ...next, finAt: s.finAt - INDICE_MS };
    if (next.finAt <= ctx.now()) return ok(terminer(next, false, ctx));
    ctx.schedule('fin', next.finAt - ctx.now());
  }
  return ok(next.indices === 3 ? reussir(next, ctx) : next);
}

/** Textes d’indices déjà payés. */
function indicesVisibles(s: CaveState): string[] {
  const debut = s.e.porte?.mot.slice(0, 2) ?? '';
  return DATA.enigmes[idDe(s)].indices.slice(0, s.indices).map((t) => remplir(t, { debut }));
}

const distance = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot((a.x - b.x) * MUR, a.y - b.y);

type Actions = Record<string, (s: CaveState, id: string, payload: unknown, ctx: GameContext) => GameResult<CaveState>>;

const ACTIONS: Record<EnigmeId, Actions> = {
  noir: {
    lampe(s, id, payload) {
      const p = lampeSchema.parse(payload);
      const e = s.e.noir!;
      return ok({ ...s, e: { noir: { ...e, lampes: { ...e.lampes, [id]: p } } } });
    },
    code(s, id, payload, ctx) {
      if (codeSchema.parse(payload).valeur === s.e.noir!.code) return ok(reussir(s, ctx));
      return ok(dire(bourde(s, id), 'mal', pick(DATA.refus.code, ctx.random)));
    },
  },
  bougies: {
    souffler(s, id, payload, ctx) {
      const { i } = souffleSchema.parse(payload);
      const { maris } = s.e.bougies!;
      if (porteur(s, i) !== id) return fail('Cette bougie est trop loin de vous');
      const mari = maris[i]!;
      if (!mari.allumee) return fail('Elle est déjà éteinte');
      if (!mari.tue) {
        return ok(
          dire(
            { ...bourde(s, id), e: { bougies: { maris: maris.map((m) => ({ ...m, allumee: true })) } } },
            'mal',
            remplir(pick(DATA.refus.bougie, ctx.random), { mari: mari.nom }),
          ),
        );
      }
      const suite = maris.map((m, k) => (k === i ? { ...m, allumee: false } : m));
      const next = dire({ ...s, e: { bougies: { maris: suite } } }, 'bien', `${mari.nom} peut reposer en paix.`);
      return ok(suite.some((m) => m.tue && m.allumee) ? next : reussir(next, ctx));
    },
  },
  gardien: {
    pret(s, id, _payload, ctx) {
      const g = s.e.gardien!;
      if (g.passe) return fail('Gaston passe déjà');
      if (g.prets.includes(id)) return ok(s);
      return ok(passage({ ...s, e: { gardien: { ...g, prets: [...g.prets, id] } } }, ctx));
    },
    bouge(s, id, payload, ctx) {
      const { raison } = bougeSchema.parse(payload);
      const g = s.e.gardien!;
      if (!g.passe) return fail('Gaston n’est pas là');
      ctx.cancel('gardien');
      ctx.cancel('tentation');
      return ok(
        dire(
          {
            ...bourde(s, id),
            e: { gardien: { prets: [], passe: false, finAt: 0, essais: g.essais + 1, tentation: '' } },
          },
          'mal',
          remplir(pick(DATA.bouges[raison], ctx.random), { nom: nom(s, id) }),
        ),
      );
    },
  },
  offrandes: {
    offrande(s, id, payload, ctx) {
      const { couleur, image } = offrandeSchema.parse(payload);
      const { voulues } = s.e.offrandes!;
      const k = voulues.findIndex((v) => v.couleur === couleur && v.par === null);
      if (k < 0) return ok(dire(bourde(s, id), 'mal', pick(DATA.refus.couleur, ctx.random)));
      if (porteur(s, k) === id && s.presents.length > 1) {
        return fail('C’est votre devinette : faites-la trouver par quelqu’un d’autre.');
      }
      const url = image ? (ctx.media?.put(image) ?? null) : null;
      const suite = voulues.map((v, i) => (i === k ? { ...v, par: id, url } : v));
      const next = dire(
        {
          ...s,
          e: { offrandes: { voulues: suite } },
          album: url ? [...s.album, { url, auteur: nom(s, id), couleur }] : s.album,
        },
        'bien',
        `${nom(s, id)} apporte du ${couleur}. Odile accepte.`,
      );
      return ok(suite.every((v) => v.par !== null) ? reussir(next, ctx) : next);
    },
  },
  coffre: {
    cadran(s, id, payload) {
      const c = s.e.coffre!;
      if (porteur(s, c.rang) !== id) return fail('Ce n’est pas vous qui tournez');
      return ok({ ...s, e: { coffre: { ...c, cadran: cadranSchema.parse(payload).v } } });
    },
    valider(s, id, _payload, ctx) {
      const c = s.e.coffre!;
      if (porteur(s, c.rang) !== id) return fail('Ce n’est pas vous qui tournez');
      if (ecartCadran(c.cadran, c.combinaison[c.rang]!) > 1) {
        return ok(dire(bourde(s, id), 'mal', pick(DATA.refus.coffre, ctx.random)));
      }
      const next = { ...s, e: { coffre: { ...c, rang: c.rang + 1 } } };
      if (c.rang + 1 >= c.combinaison.length) return ok(reussir(next, ctx));
      return ok(
        dire(next, 'bien', `Cran ${c.rang + 1} ouvert. ${nom(s, porteur(next, c.rang + 1) ?? '')} prend le cadran.`),
      );
    },
  },
  porte: {
    mot(s, id, payload, ctx) {
      const p = s.e.porte!;
      if (p.trouve) return fail('Le mot est trouvé : criez-le !');
      const { valeur } = motSchema.parse(payload);
      if (normalizeText(valeur).replaceAll(' ', '') === p.mot.toLowerCase()) {
        return ok(dire({ ...s, e: { porte: { ...p, trouve: true } } }, 'bien', `${p.mot} ! Hurlez-le tous ensemble.`));
      }
      return ok(dire(bourde(s, id), 'mal', remplir(pick(DATA.refus.mot, ctx.random), { mot: valeur })));
    },
    cri(s, id, _payload, ctx) {
      const p = s.e.porte!;
      if (!p.trouve) return fail('Trouvez d’abord le mot');
      ctx.schedule('cri', CRI_MS + 100);
      return ok(crier({ ...s, e: { porte: { ...p, cris: { ...p.cris, [id]: ctx.now() } } } }, ctx));
    },
  },
};

const points = (s: CaveState) => {
  const n = s.gagne ? 1000 + Math.round(s.reste / 1000) : s.etape * 100;
  return Object.fromEntries(Object.keys(s.players).map((id) => [id, n]));
};

/** Ce que la TV et tous les téléphones peuvent voir de l’énigme en cours. */
function scene(s: CaveState) {
  const { noir, bougies, gardien, offrandes, coffre, porte } = s.e;
  if (noir) {
    const lampes = Object.entries(noir.lampes).filter(([id]) => s.presents.includes(id));
    return {
      lampes: lampes.map(([id, p]) => ({ id, name: nom(s, id), ...p })),
      vus: noir.chiffres.map((c, i) => ({ ...c, i })).filter((c) => lampes.some(([, p]) => distance(p, c) <= RAYON)),
    };
  }
  if (bougies) {
    return {
      bougies: bougies.maris.map((m, i) => ({
        nom: m.nom,
        allumee: m.allumee,
        souffleur: nom(s, porteur(s, i) ?? ''),
      })),
    };
  }
  if (gardien) {
    return {
      passe: gardien.passe,
      gardienFin: gardien.finAt,
      tentation: gardien.tentation,
      prets: gardien.prets.map((id) => nom(s, id)),
      attendus: s.presents.filter((id) => !gardien.prets.includes(id)).map((id) => nom(s, id)),
    };
  }
  if (offrandes) {
    return {
      cadres: offrandes.voulues.map((v, i) => ({
        rempli: v.par !== null,
        couleur: v.par !== null ? v.couleur : null,
        url: v.url,
        auteur: v.par ? nom(s, v.par) : null,
        devin: nom(s, porteur(s, i) ?? ''),
      })),
    };
  }
  if (coffre) {
    return { cadran: coffre.cadran, rang: coffre.rang, crans: 3, tourneur: nom(s, porteur(s, coffre.rang) ?? '') };
  }
  if (porte) {
    return {
      devinette: porte.devinette,
      longueur: porte.mot.length,
      mot: porte.trouve ? porte.mot : null,
      crient: Object.keys(porte.cris)
        .filter((id) => s.presents.includes(id))
        .map((id) => nom(s, id)),
    };
  }
  return {};
}

/** Ce qu’un seul téléphone sait, ou peut faire. */
function secret(s: CaveState, id: string) {
  const { noir, bougies, gardien, offrandes, coffre, porte } = s.e;
  if (noir) return { pistes: mesK(s, id, noir.pistes.length).map((k) => noir.pistes[k]!) };
  if (bougies) {
    return {
      bougies: mesK(s, id, 6).map((i) => ({ i, nom: bougies.maris[i]!.nom, allumee: bougies.maris[i]!.allumee })),
      histoires: mesK(s, id, 6, conteur).map((i) => bougies.maris[i]!.histoire),
    };
  }
  if (gardien) return { pret: gardien.prets.includes(id) };
  if (offrandes) {
    return {
      devinettes: mesK(s, id, 3)
        .filter((k) => offrandes.voulues[k]!.par === null)
        .map((k) => offrandes.voulues[k]!.devinette),
    };
  }
  if (coffre) {
    const tourne = porteur(s, coffre.rang) === id;
    const seul = s.presents.length < 2;
    return {
      tourne,
      chaleur: tourne && !seul ? null : chaleur(ecartCadran(coffre.cadran, coffre.combinaison[coffre.rang] ?? 0)),
    };
  }
  if (porte) {
    return {
      lettres: mesK(s, id, porte.lettres.length).map((k) => porte.lettres[k]!),
      crie: id in porte.cris,
    };
  }
  return {};
}

export const caveOdile: GameModule<CaveState, CaveSettings> = {
  manifest: {
    id: 'cave-odile',
    name: 'La Cave d’Odile',
    description:
      'Escape game : enfermés dans la cave d’une veuve très joyeuse. Éclairez, soufflez, photographiez, hurlez. Vingt minutes pour sortir, tous ensemble.',
    icon: '🗝️',
    category: 'role',
    version: '1.0.0',
    apiVersion: 1,
    minPlayers: 2,
    maxPlayers: 6,
    durationMin: 20,
    notice: {
      goal: 'Sortir de la cave avant la fin du chrono. On gagne ou on perd ensemble.',
      steps: [
        'La TV montre la cave et le chrono. Six énigmes s’enchaînent.',
        'Chaque téléphone sait quelque chose que les autres ignorent : lisez à voix haute, ne montrez pas.',
        'Bloqués ? Touchez « Un indice ». Il coûte une minute, et le troisième ouvre la porte.',
      ],
      tips: [
        'Acceptez le mouvement, le micro et la caméra au début : la cave s’en sert. Chaque énigme se joue aussi sans.',
        'Gardez de quoi noter, et quelques objets colorés pas loin.',
        'Un seul mort est acceptable : Odile.',
      ],
    },
  },

  settingsSchema: caveSettingsSchema,
  defaultSettings: caveSettingsSchema.parse({}),
  actions: {
    lampe: lampeSchema,
    code: codeSchema,
    souffler: souffleSchema,
    pret: videSchema,
    bouge: bougeSchema,
    offrande: offrandeSchema,
    cadran: cadranSchema,
    valider: videSchema,
    mot: motSchema,
    cri: videSchema,
    indice: videSchema,
  },

  initialize(settings, players) {
    return {
      phase: 'ready',
      settings: caveSettingsSchema.parse(settings),
      players: directory(players),
      presents: [],
      etape: 0,
      e: {},
      indices: 0,
      indicesPris: 0,
      debutAt: 0,
      finAt: 0,
      phaseAt: 0,
      message: { no: 0, ton: 'odile', texte: '' },
      album: [],
      bourdes: {},
      iaJob: null,
      tentations: [],
      gagne: false,
      reste: 0,
      duree: 0,
    };
  },

  onPlayerJoin(s, p: PlayerRef) {
    return s.phase === 'ready' ? { ...s, players: { ...s.players, [p.id]: p.name } } : s;
  },

  onPlayerLeave(s, p: PlayerRef) {
    if (s.phase === 'ready') {
      const players = { ...s.players };
      delete players[p.id];
      return { ...s, players };
    }
    return { ...s, presents: s.presents.filter((id) => id !== p.id) };
  },

  start(s, ctx) {
    if (s.phase !== 'ready') return fail('La partie a déjà commencé');
    if (Object.keys(s.players).length < 2) return fail('Il faut être au moins deux dans la cave');
    ctx.schedule('intro', INTRO_MS);
    return ok(
      dire(
        {
          ...s,
          phase: 'intro',
          phaseAt: ctx.now(),
          presents: connectes(s, ctx),
          iaJob: nouveauTravailIa(ctx),
          tentations: shuffle(DATA.tentations, ctx.random),
        },
        'odile',
        DATA.intro,
      ),
    );
  },

  handleAction(s, p, type, payload, ctx) {
    if (!(p.id in s.players)) return fail('Joueur inconnu dans cette partie');
    if (s.phase !== 'enigme') return fail('Attendez la prochaine énigme');
    // Un téléphone revenu retrouve sa part tout de suite.
    const here = s.presents.includes(p.id) ? s : { ...s, presents: connectes(s, ctx) };
    if (type === 'indice') return indice(here, ctx);
    const action = ACTIONS[idDe(s)][type];
    return action ? action(here, p.id, payload, ctx) : fail('Cette énigme est passée');
  },

  onTimer(s, key, ctx) {
    if (key === 'intro' && s.phase === 'intro') return avancer(s, ctx);
    if (key === 'ouvert' && s.phase === 'ouvert') return avancer(s, ctx);
    if (s.phase !== 'enigme') return s;
    if (key === 'fin') return terminer(s, false, ctx);
    if (key === 'gardien' && s.e.gardien?.passe) return reussir(s, ctx);
    if (key === 'tentation' && s.e.gardien?.passe) {
      ctx.schedule('tentation', 3500);
      const cible = nom(s, pick(s.presents.length > 0 ? s.presents : Object.keys(s.players), ctx.random));
      const [texte = '', ...suite] = s.tentations;
      const tentation = remplir(texte, { nom: cible });
      return { ...s, tentations: [...suite, texte], e: { gardien: { ...s.e.gardien, tentation } } };
    }
    if (key === 'cri' && s.e.porte) {
      const depuis = ctx.now() - CRI_MS;
      const cris = Object.fromEntries(Object.entries(s.e.porte.cris).filter(([, t]) => t >= depuis));
      return { ...s, e: { porte: { ...s.e.porte, cris } } };
    }
    if (key === 'tic') {
      ctx.schedule('tic', TIC_MS);
      const presents = connectes(s, ctx);
      if (presents.join() === s.presents.join()) return s;
      const next = { ...s, presents };
      return next.e.gardien ? passage(next, ctx) : next;
    }
    return s;
  },

  pendingJob: (s) => travailIa(s.iaJob, s.phase),
  runJob: (_job, ctx, signal) => ecrireCartes(RECETTES, ctx, signal),
  completeJob: (s, jobId, outcome) =>
    jobId === s.iaJob ? { ...s, iaJob: null, tentations: meler(cartesRecues(outcome).tentations, s.tentations) } : s,

  nextRound: avancer,
  calculateScores: (s) => rankEntries(s.players, points(s)),
  end: (s, ctx) => (s.phase === 'final' ? s : terminer(s, false, ctx)),

  getPublicState(s) {
    const id = idDe(s);
    const pire = Object.entries(s.bourdes).sort((a, b) => b[1] - a[1])[0];
    const enCours = s.phase === 'enigme' || s.phase === 'ouvert';
    return {
      phase: s.phase,
      enigme: id,
      titre: DATA.enigmes[id].titre,
      consigne: DATA.enigmes[id].consigne,
      icone: ICONES[id],
      etape: s.etape,
      total: ORDRE.length,
      endsAt: s.phase === 'enigme' && limite(s) ? s.finAt : 0,
      dureeMs: s.settings.minutes * 60_000,
      /** Chrono figé pendant l’annonce d’une porte ouverte. */
      resteFige: s.phase === 'ouvert' && limite(s) ? s.finAt - OUVERT_MS - s.phaseAt : 0,
      message: s.message,
      indices: enCours ? indicesVisibles(s) : [],
      indicesPris: s.indicesPris,
      scene: s.phase === 'enigme' ? scene(s) : {},
      joueurs: Object.entries(s.players).map(([pid, name]) => ({ name, present: s.presents.includes(pid) })),
      final:
        s.phase === 'final'
          ? {
              gagne: s.gagne,
              dureeMs: s.duree,
              portes: s.gagne ? ORDRE.length : s.etape,
              album: s.album,
              boulet: pire ? { name: nom(s, pire[0]), bourdes: pire[1] } : null,
            }
          : null,
      ranking: rankEntries(s.players, points(s)),
    };
  },

  getPlayerState(s, playerId) {
    return {
      points: points(s)[playerId] ?? 0,
      rank: 1,
      gagne: s.gagne,
      ...(s.phase === 'enigme' && playerId in s.players ? secret(s, playerId) : {}),
    };
  },

  getHostState: () => ({}),
  isFinished: (s) => s.phase === 'final',

  /** Les robots connaissent la réponse, mais prennent leur temps : ils laissent chercher. */
  suggest(s, id, random, now): BotSuggestion | null {
    if (s.phase !== 'enigme' || !s.presents.includes(id)) return null;
    const { noir, bougies, gardien, offrandes, coffre, porte } = s.e;
    const acte = (type: string, payload: unknown, cle: string, delayMs: number): BotSuggestion => ({
      type,
      payload,
      key: `${s.etape}-${cle}`,
      delayMs,
    });
    if (noir) {
      if (now - s.phaseAt > 30_000) return acte('code', { valeur: noir.code }, 'code', 20_000);
      return acte('lampe', { x: random(), y: random() }, 'lampe', 2500);
    }
    if (bougies) {
      const i = mesK(s, id, 6).find((k) => bougies.maris[k]!.tue && bougies.maris[k]!.allumee);
      return i === undefined ? null : acte('souffler', { i }, `souffle-${i}`, 9000);
    }
    if (gardien) return gardien.prets.includes(id) ? null : acte('pret', {}, `pret-${gardien.essais}`, 2500);
    if (offrandes) {
      const k = offrandes.voulues.findIndex((v, i) => v.par === null && porteur(s, i) !== id);
      return k < 0 ? null : acte('offrande', { couleur: offrandes.voulues[k]!.couleur }, `offre-${k}`, 14_000);
    }
    if (coffre) {
      if (porteur(s, coffre.rang) !== id) return null;
      const but = coffre.combinaison[coffre.rang]!;
      return coffre.cadran === but
        ? acte('valider', {}, `valide-${coffre.rang}`, 2500)
        : acte('cadran', { v: but }, `tourne-${coffre.rang}`, 5000);
    }
    if (porte) {
      if (!porte.trouve) return acte('mot', { valeur: porte.mot }, 'mot', 45_000);
      return acte('cri', {}, 'cri', 1500);
    }
    return null;
  },
};
