import { beforeEach, describe, expect, it } from 'vitest';
import type { GameContext, GameModule, PlayerRef } from '@partyhub/shared';
import { bruitages, POINTS_RECONNU, POINTS_TROUVE, type BruitagesState } from '../bruitages/module.js';
import { BRUITS } from '../bruitages/textes.js';
import { chemin, croquisSchema } from '../common/croquis.js';
import { forgetDrawn } from '../common/deck.js';
import { formerEquipes, memeChose, passage } from '../common/soiree.js';
import { dessinateurBourre, type BourreState } from '../dessinateur-bourre/module.js';
import { imposteur, type ImposteurState } from '../imposteur/module.js';
import { photoImpossible, type PhotoState } from '../photo-impossible/module.js';
import { SCENES } from '../photo-impossible/scenes.js';
import { nombreDePages, telephoneDessine, type TelephoneState } from '../telephone-dessine/module.js';
import { PHRASES } from '../telephone-dessine/textes.js';
import { troisManches, type TroisManchesState } from '../trois-manches/module.js';
import { PERSONNAGES } from '../trois-manches/personnages.js';
import { POINTS_JUSTE, POINTS_PIEGE, vraiOuMytho, type MythoState } from '../vrai-ou-mytho/module.js';

function bench<S>(jeu: GameModule<S, any>, n: number, settings: object = {}) {
  const players: PlayerRef[] = Array.from({ length: n }, (_, i) => ({ id: `p${i}`, name: `Joueur ${i}` }));
  const timers = new Map<string, number>();
  let now = 1_000_000;
  let graine = 7;
  const ctx: GameContext = {
    now: () => now,
    schedule: (key, delay) => void timers.set(key, now + delay),
    cancel: (key) => void timers.delete(key),
    random: () => (graine = (graine * 16807) % 2147483647) / 2147483647,
    connectedPlayerIds: () => players.map((p) => p.id),
  };
  const res = jeu.start(jeu.initialize({ ...jeu.defaultSettings, ...settings }, players, ctx), ctx);
  if (!res.ok) throw new Error(res.error);
  let s = res.state;
  const act = (id: string, type: string, payload: unknown = {}) => {
    const r = jeu.handleAction(
      s,
      players.find((p) => p.id === id)!,
      type,
      payload,
      ctx,
    );
    if (r.ok) s = r.state;
    return r.ok;
  };
  return {
    act,
    ids: players.map((p) => p.id),
    wait: (ms: number) => {
      const fin = now + ms;
      for (;;) {
        const suivant = [...timers].filter(([, t]) => t <= fin).sort((a, b) => a[1] - b[1])[0];
        if (!suivant) break;
        timers.delete(suivant[0]);
        now = suivant[1];
        s = jeu.onTimer!(s, suivant[0], ctx);
      }
      now = fin;
    },
    /** Tout le monde joue comme un robot. */
    robots: () => {
      for (const p of players) {
        const m = jeu.suggest!(s, p.id, ctx.random, now);
        if (m) act(p.id, m.type, m.payload);
      }
    },
    jusqua(phase: string) {
      for (let i = 0; i < 200 && (s as { phase: string }).phase !== phase; i++) this.wait(1000);
      expect((s as { phase: string }).phase).toBe(phase);
    },
    get s() {
      return s;
    },
    set s(v: S) {
      s = v;
    },
    pub: () => jeu.getPublicState(s) as any,
    priv: (id: string) => jeu.getPlayerState(s, id) as any,
    host: () => jeu.getHostState(s) as any,
    points: () => Object.fromEntries(jeu.calculateScores(s).map((e) => [e.playerId, e.points])),
  };
}

beforeEach(forgetDrawn);
const JEUX = [
  telephoneDessine,
  dessinateurBourre,
  bruitages,
  vraiOuMytho,
  troisManches,
  photoImpossible,
  imposteur,
] as GameModule<any, any>[];

describe.each(JEUX.map((j) => [j.manifest.id, j] as const))('%s', (_id, jeu) => {
  it.each([jeu.manifest.minPlayers, 4, jeu.manifest.maxPlayers])('se termine à %i joueurs, avec des robots', (n) => {
    const b = bench(jeu, n);
    for (let i = 0; i < 4000 && !jeu.isFinished(b.s); i++) {
      b.robots();
      // Les vues se construisent à chaque instant, sans jamais échouer.
      JSON.stringify([b.pub(), b.host(), ...b.ids.map(b.priv)]);
      b.wait(1000);
    }
    expect(jeu.isFinished(b.s)).toBe(true);
  });
  it('se termine aussi si personne ne touche à rien', () => {
    const b = bench(jeu, jeu.manifest.minPlayers);
    b.wait(4 * 3_600_000);
    expect(jeu.isFinished(b.s)).toBe(true);
  });
  it('refuse les données abusives', () => {
    const b = bench(jeu, 4);
    for (const type of Object.keys(jeu.actions))
      for (const payload of [null, 3, 'x', { texte: 'a'.repeat(5000) }, { choix: -1 }, { image: 'http://x' }])
        expect(() => b.act('p0', type, payload)).not.toThrow();
  });
});

describe('Textes', () => {
  it('sont uniques et propres', () => {
    for (const liste of [PHRASES, SCENES, BRUITS.map((x) => x.nom), PERSONNAGES.map((p) => p.nom)]) {
      expect(new Set(liste).size).toBe(liste.length);
      for (const t of liste) {
        expect(t, t).not.toContain("'");
        expect(t.length, t).toBeLessThanOrEqual(80);
      }
    }
    for (const p of PERSONNAGES) {
      expect(p.interdits, p.nom).toHaveLength(3);
      for (const mot of p.interdits) expect(memeChose(p.nom, mot), `${p.nom} / ${mot}`).toBe(false);
    }
    expect(PERSONNAGES.length).toBeGreaterThan(120);
  });
});

describe('Outils communs', () => {
  it('forme deux équipes à partir de quatre, et fait passer tout le monde', () => {
    expect(formerEquipes(['a', 'b', 'c'], Math.random)).toBeNull();
    const equipes = formerEquipes(['a', 'b', 'c', 'd', 'e'], Math.random)!;
    expect(equipes.map((e) => e.length)).toEqual([3, 2]);
    expect(new Set(Array.from({ length: 6 }, (_, i) => passage(equipes, [], i))).size).toBe(5);
  });
  it('reconnaît une réponse tapée vite', () => {
    expect(memeChose('Brosse a dent', 'une brosse à dents')).toBe(true);
    expect(memeChose('un GRAND requin !', 'un requin')).toBe(true);
    expect(memeChose('requ', 'un requin')).toBe(false);
    expect(memeChose('le', 'un requin')).toBe(false);
  });
  it('trace un point, un trait, et refuse un dessin démesuré', () => {
    expect(chemin([5, 6])).toBe('M5 6h.1');
    expect(chemin([0, 0, 10, 10, 20, 0])).toMatch(/^M0 0Q10 10 15 5L20 0$/);
    const trait = { c: 0, l: 8, p: Array(1600).fill(1) };
    expect(croquisSchema.safeParse([trait]).success).toBe(true);
    expect(croquisSchema.safeParse(Array(26).fill(trait)).success).toBe(false);
    expect(croquisSchema.safeParse([{ ...trait, p: [1, 2, 3] }]).success).toBe(false);
  });
});

describe('Le téléphone dessiné', () => {
  it('fait tourner les carnets, sans montrer autre chose que la page d’avant', () => {
    const b = bench<TelephoneState>(telephoneDessine, 5);
    expect([3, 4, 5, 6, 10].map(nombreDePages)).toEqual([3, 3, 5, 5, 7]);
    for (const id of b.ids) b.act(id, 'texte', { texte: `phrase de ${id}` });
    expect(b.s.phase).toBe('dessiner');
    const recus = b.ids.map((id) => b.priv(id).recu.texte);
    b.ids.forEach((id, i) => expect(recus[i]).not.toBe(`phrase de ${id}`));
    expect(JSON.stringify(b.pub())).not.toContain('phrase de');
    for (const id of b.ids) b.act(id, 'dessin', { traits: [{ c: 1, l: 8, p: [1, 1, 9, 9] }], fini: true });
    expect(b.priv('p0').recu).toMatchObject({ texte: null, dessin: [{ c: 1 }] });
    for (let k = 0; k < 3; k++) b.robots();
    expect(b.s.phase).toBe('lecture');
    for (const c of b.s.carnets) expect(new Set(c.map((p) => p.auteur)).size).toBe(5);
  });
  it('garde le brouillon quand le temps s’arrête', () => {
    const b = bench<TelephoneState>(telephoneDessine, 3);
    b.robots();
    b.act('p1', 'dessin', { traits: [{ c: 2, l: 8, p: [5, 5] }], fini: false });
    b.wait(80_000);
    expect(b.s.phase).toBe('deviner');
    expect(b.s.carnets.flat().find((p) => p.auteur === 'p1' && p.dessin)!.dessin).toHaveLength(1);
  });
  it('récompense la page préférée, et le miracle', () => {
    const b = bench<TelephoneState>(telephoneDessine, 3);
    for (const id of b.ids) b.act(id, 'texte', { texte: 'La même' });
    for (const id of b.ids) b.act(id, 'dessin', { traits: [], fini: true });
    for (const id of b.ids) b.act(id, 'texte', { texte: 'la MEME !' });
    b.jusqua('vote');
    const page = b.s.carnets[0]!.findIndex((p) => p.auteur !== 'p0');
    const auteur = b.s.carnets[0]![page]!.auteur;
    expect(b.act('p0', 'vote', { page: b.s.carnets[0]!.findIndex((p) => p.auteur === 'p0') })).toBe(false);
    b.act('p0', 'vote', { page });
    b.jusqua('bilan');
    expect(b.pub().carnet.miracle).toBe(true);
    expect(b.points()[auteur]).toBe(80);
  });
});

describe('Bruits de bouche', () => {
  const son = 'data:audio/webm;codecs=opus;base64,AAAA';
  it('ne donne le bruit qu’à la TV, et note l’image retrouvée', () => {
    const b = bench<BruitagesState>(bruitages, 3, { images: 1, mysteres: 1 });
    for (const id of b.ids) for (const n of [0, 1]) expect(b.act(id, 'bruit', { n, son })).toBe(true);
    expect(b.act('p0', 'bruit', { n: 2, son })).toBe(false);
    for (const id of b.ids) b.act(id, 'pret');
    expect(b.s.phase).toBe('ecoute');
    expect(b.host().son).toBe(son);
    expect(JSON.stringify([b.pub(), b.priv('p0')])).not.toContain('base64');
    b.jusqua('devine');
    const m = b.s.mysteres[0]!;
    const bon = m.choix.indexOf(b.s.lots[m.auteur]![m.n]!);
    expect(new Set(m.choix).size).toBe(6);
    expect(b.pub().mystere.bon).toBeNull();
    const [x, y] = b.ids.filter((id) => id !== m.auteur);
    expect(b.act(m.auteur, 'vote', { choix: bon })).toBe(false);
    const avant = b.points();
    b.act(x!, 'vote', { choix: bon });
    b.act(y!, 'vote', { choix: (bon + 1) % 6 });
    expect(b.s.phase).toBe('solution');
    expect(b.points()[x!]! - avant[x!]!).toBe(POINTS_TROUVE);
    expect(b.points()[m.auteur]! - avant[m.auteur]!).toBe(POINTS_RECONNU);
    expect(b.points()[y!]).toBe(avant[y!]);
  });
});

describe('Vrai ou mytho', () => {
  it('cache la vérité jusqu’au verdict, puis compte', () => {
    const b = bench<MythoState>(vraiOuMytho, 3, { manches: 1 });
    for (const id of b.ids) b.act(id, 'anecdote', { texte: `Une histoire de ${id}`, vraie: false });
    expect(b.s.phase).toBe('vote');
    const auteur = b.s.ordre[0]!;
    const [x, y] = b.ids.filter((id) => id !== auteur);
    expect(JSON.stringify([b.pub(), b.priv(x!)])).not.toMatch(/"vraie":(true|false)/);
    expect(b.act(auteur, 'vote', { vraie: true })).toBe(false);
    b.act(x!, 'vote', { vraie: false });
    b.act(y!, 'vote', { vraie: true });
    expect(b.points()).toMatchObject({ [x!]: POINTS_JUSTE, [y!]: 0, [auteur]: POINTS_PIEGE });
    expect(b.pub().verdict).toMatchObject({ vraie: false });
  });
});

describe('Trois manches', () => {
  const acteur = (b: { ids: string[]; priv: (id: string) => any }) => b.ids.find((id) => b.priv(id).acteur)!;
  it('garde le personnage secret, et remplace celui qu’on ne connaît pas', () => {
    const b = bench<TroisManchesState>(troisManches, 4, { cartes: 6, jokers: 1 });
    b.jusqua('annonce');
    const a = acteur(b);
    b.act(a, 'pret');
    const carte = b.priv(a).carte.nom;
    expect(b.priv(a).carte.interdits).toEqual([]);
    expect(JSON.stringify([b.pub(), ...b.ids.filter((id) => id !== a).map(b.priv)])).not.toContain(carte);
    expect(b.act(a, 'joker')).toBe(true);
    expect(b.s.paquet).not.toContain(carte);
    expect(b.act(a, 'joker')).toBe(false);
    b.act(a, 'trouve');
    const equipe = b.s.equipes!.find((e) => e.includes(a))!;
    for (const id of b.ids) expect(b.points()[id]).toBe(equipe.includes(id) ? 10 : 0);
  });
  it('rejoue les mêmes personnages, avec les mots interdits à la deuxième manche', () => {
    const b = bench<TroisManchesState>(troisManches, 3, { cartes: 6 });
    const vus: string[][] = [[], [], []];
    for (let i = 0; i < 400 && b.s.phase !== 'final'; i++) {
      const a = acteur(b);
      if (a && b.s.phase === 'annonce') b.act(a, 'pret');
      else if (a && b.s.phase === 'jeu') {
        const { nom, interdits } = b.priv(a).carte;
        expect(interdits.length).toBe(b.s.manche === 2 ? 3 : 0);
        vus[b.s.manche - 1]!.push(nom);
        expect(b.act(a, 'trouve')).toBe(false);
        b.act(a, 'trouve', { par: b.ids.find((id) => id !== a) });
      } else b.wait(1000);
    }
    expect(vus.map((v) => [...v].sort())).toEqual([0, 1, 2].map(() => [...b.s.paquet].sort()));
  });
});

describe('Dessinateur bourré', () => {
  it('fait dessiner l’idée des adversaires, et donne un point à l’équipe qui reconnaît', () => {
    const b = bench<BourreState>(dessinateurBourre, 4);
    for (const id of b.ids) b.act(id, 'objets', { liste: [`un truc${id}`, ''] });
    expect(b.s.phase).toBe('annonce');
    const a = b.ids.find((id) => b.priv(id).artiste)!;
    const equipe = b.s.equipes!.find((e) => e.includes(a))!;
    const ami = equipe.find((id) => id !== a)!;
    const rival = b.ids.find((id) => !equipe.includes(id))!;
    expect(equipe).not.toContain(b.s.source);
    expect(b.priv(ami).objet).toBeNull();
    expect(b.priv(rival).objet).toBe(b.s.objet);
    expect(JSON.stringify(b.pub())).not.toContain(b.s.objet);
    b.act(a, 'pret');
    expect(b.act(ami, 'trait', { n: 0, trait: { c: 0, l: 8, p: [1, 1] } })).toBe(false);
    b.act(a, 'trait', { n: 0, trait: { c: 0, l: 8, p: [1, 1] } });
    b.act(a, 'trait', { n: 0, trait: { c: 0, l: 8, p: [1, 1, 50, 50] } });
    expect(b.pub().traits).toHaveLength(1);
    expect(b.act(rival, 'deviner', { texte: b.s.objet })).toBe(false);
    b.act(ami, 'deviner', { texte: 'une banane' });
    b.act(ami, 'deviner', { texte: b.s.objet.replace('un ', '') });
    expect(b.s.phase).toBe('bilan');
    for (const id of b.ids) expect(b.points()[id]).toBe(equipe.includes(id) ? 1 : 0);
  });
});

describe('La photo impossible', () => {
  it('le maître annonce, les autres photographient, et sa voix compte double', () => {
    const b = bench<PhotoState>(photoImpossible, 3);
    const m = b.ids.find((id) => b.priv(id).maitre)!;
    const [x, y] = b.ids.filter((id) => id !== m);
    expect(b.act(x!, 'scene', { texte: 'Un poil' })).toBe(false);
    b.act(m, 'scene', { texte: 'Un poil' });
    expect(b.pub().scene).toBe('Un poil');
    const image = 'data:image/jpeg;base64,AAAA';
    expect(b.act(m, 'photo', { image })).toBe(false);
    b.act(x!, 'photo', { image });
    b.act(y!, 'photo', { image });
    expect(JSON.stringify(b.pub())).not.toMatch(/base64|Joueur \d.*expo/);
    b.jusqua('vote');
    b.act(x!, 'vote', { photo: b.s.expo.indexOf(y!) });
    b.act(y!, 'vote', { photo: b.s.expo.indexOf(x!) });
    b.act(m, 'vote', { photo: b.s.expo.indexOf(x!) });
    expect(b.points()).toMatchObject({ [x!]: 150, [y!]: 50, [m]: 0 });
  });
});

describe('L’Imposteur à voix haute', () => {
  it('ne demande que le vote, et cache le mot à l’imposteur', () => {
    const b = bench<ImposteurState>(imposteur, 4);
    const imp = b.s.impostorId!;
    expect(b.priv(imp).word).toBeNull();
    expect(b.pub().parole).toHaveLength(4);
    for (const id of b.ids) b.act(id, 'dit');
    expect(b.s.phase).toBe('vote');
  });
  it('garde les indices écrits si on les préfère', () => {
    const b = bench<ImposteurState>(imposteur, 3, { oral: false });
    expect(b.act('p0', 'dit')).toBe(false);
    for (const id of b.ids) b.act(id, 'clue', { text: 'rond' });
    expect(b.s.phase).toBe('vote');
  });
});
