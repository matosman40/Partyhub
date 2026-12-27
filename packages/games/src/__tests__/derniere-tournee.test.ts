import { beforeEach, describe, expect, it } from 'vitest';
import type { GameContext, PlayerRef } from '@partyhub/shared';
import { forgetDrawn, freshDeck, markDrawn } from '../common/deck.js';
import { derniereTournee as jeu, type Kind, type TourneeState } from '../derniere-tournee/module.js';
import { mortDeRire, type MortState } from '../mort-de-rire/module.js';

const JPEG = `data:image/jpeg;base64,${'A'.repeat(60)}`;
const crew = (n: number): PlayerRef[] => Array.from({ length: n }, (_, i) => ({ id: `p${i}`, name: `Joueur ${i}` }));

function bench(players: PlayerRef[], seed = 1) {
  let now = 1_000_000;
  let value = seed;
  let files = 0;
  const timers = new Map<string, number>();
  const ctx: GameContext = {
    now: () => now,
    schedule: (key, delay) => void timers.set(key, now + delay),
    cancel: (key) => void timers.delete(key),
    random: () => (value = (value * 16807) % 2147483647) / 2147483647,
    connectedPlayerIds: () => players.map((p) => p.id),
    media: { put: () => `/api/media-salle/${++files}` },
  };
  /** Avance jusqu’à la prochaine échéance. */
  const tick = <S>(module: { onTimer(s: S, key: string, c: GameContext): S }, state: S): S => {
    const next = [...timers].sort((a, b) => a[1] - b[1])[0];
    if (!next) return state;
    timers.delete(next[0]);
    now = Math.max(now, next[1]);
    return module.onTimer(state, next[0], ctx);
  };
  return { ctx, tick, pass: (ms: number) => (now += ms) };
}

const must = <S>(res: { ok: true; state: S } | { ok: false; error: string }): S => {
  if (!res.ok) throw new Error(res.error);
  return res.state;
};

/** Ouvre une partie et va jusqu’à la première manche du type voulu, à l’étape de jeu. */
function jusqua(kind: Kind, players: PlayerRef[], couples = false, reglages = {}) {
  const b = bench(players, 7);
  let s = must(jeu.start(jeu.initialize({ manches: 30, ...reglages }, players, b.ctx), b.ctx));
  for (const [i, p] of players.entries()) {
    const partner = couples && i < 2 ? `p${1 - i}` : '';
    s = must(jeu.handleAction(s, p, 'choix', { choix: partner }, b.ctx));
  }
  for (let i = 0; i < 2000 && !(s.kind === kind && s.phase === 'jeu'); i++) {
    // Les photos se prennent vraiment : elles servent aux légendes.
    if (s.phase === 'jeu' && s.kind === 'photo') {
      for (const p of players) if (s.phase === 'jeu') s = must(jeu.handleAction(s, p, 'photo', { image: JPEG }, b.ctx));
    } else s = b.tick(jeu, s);
    if (jeu.isFinished(s)) throw new Error(`Pas de manche « ${kind} »`);
  }
  return { b, s };
}

beforeEach(forgetDrawn);

describe('La Dernière Tournée', () => {
  it.each([2, 3, 4, 8])('se termine seule à %i joueurs, sans personne qui répond', (n) => {
    const players = crew(n);
    const b = bench(players, n);
    let s = must(jeu.start(jeu.initialize({}, players, b.ctx), b.ctx));
    for (let i = 0; i < 1000 && !jeu.isFinished(s); i++) s = b.tick(jeu, s);
    expect(jeu.isFinished(s)).toBe(true);
    expect(s.historique).toHaveLength(12);
    expect(s.historique).toContain('eau');
  });

  it('ne joue jamais deux fois de suite la même manche, et réserve les couples aux couples', () => {
    const { s } = jusqua('regle', crew(3));
    for (let i = 1; i < s.historique.length; i++) expect(s.historique[i]).not.toBe(s.historique[i - 1]);
    expect(s.historique).not.toContain('couple');
    expect(jusqua('couple', crew(4), true).s.couples).toEqual([['p0', 'p1']]);
  });

  it('sans rangement de médias, ne propose ni photo, ni cri, ni concours', () => {
    const players = crew(3);
    const b = bench(players);
    delete b.ctx.media;
    let s = must(jeu.start(jeu.initialize({ manches: 20 }, players, b.ctx), b.ctx));
    for (let i = 0; i < 1000 && !jeu.isFinished(s); i++) s = b.tick(jeu, s);
    for (const kind of ['photo', 'son', 'concours', 'legende'] as const) expect(s.historique).not.toContain(kind);
  });

  it('cache l’auteur d’une photo pendant le vote, et refuse de voter pour soi', () => {
    const players = crew(3);
    const { b, s: start } = jusqua('concours', players);
    let s = start;
    for (const p of players) s = must(jeu.handleAction(s, p, 'photo', { image: JPEG }, b.ctx));
    expect(s.phase).toBe('vote');
    const pub = jeu.getPublicState(s) as { envois: object[] };
    expect(pub.envois).toHaveLength(3);
    expect(JSON.stringify(pub.envois)).not.toContain('auteur');
    const own = s.envois.find((e) => e.auteur === 'p0')!;
    expect(jeu.handleAction(s, players[0]!, 'choix', { choix: own.id }, b.ctx).ok).toBe(false);
  });

  it('le gagnant désigne sa victime, qui choisit sa peine ; seul le gage rapporte', () => {
    const players = crew(3);
    const { b, s: start } = jusqua('concours', players);
    let s = start;
    for (const p of players) s = must(jeu.handleAction(s, p, 'photo', { image: JPEG }, b.ctx));
    const cible = s.envois.find((e) => e.auteur === 'p0')!.id;
    const autre = s.envois.find((e) => e.auteur === 'p1')!.id;
    s = must(jeu.handleAction(s, players[1]!, 'choix', { choix: cible }, b.ctx));
    s = must(jeu.handleAction(s, players[2]!, 'choix', { choix: cible }, b.ctx));
    s = must(jeu.handleAction(s, players[0]!, 'choix', { choix: autre }, b.ctx));
    expect(s).toMatchObject({ phase: 'revele', gagnant: 'p0' });
    s = b.tick(jeu, s);
    expect(jeu.handleAction(s, players[1]!, 'choix', { choix: 'p2' }, b.ctx).ok).toBe(false);
    s = must(jeu.handleAction(s, players[0]!, 'choix', { choix: 'p2' }, b.ctx));
    expect(s.phase).toBe('peine');
    const avant = s.points.p2!;
    const gorgee = must(jeu.handleAction(s, players[2]!, 'peine', { choix: 'gorgee' }, b.ctx));
    expect(jeu.nextRound(gorgee, b.ctx).points.p2).toBe(avant);
    const gage = must(jeu.handleAction(s, players[2]!, 'peine', { choix: 'gage' }, b.ctx));
    expect(jeu.nextRound(gage, b.ctx).points.p2).toBe(avant + 150);
  });

  it('après deux gorgées, la suivante est de l’eau ; sans boisson, il reste les gages', () => {
    const { b, s } = jusqua('vote', crew(3));
    const peine: TourneeState = {
      ...s,
      phase: 'peine',
      peines: { p0: { choix: 'attente', gage: 'x' } },
      gorgees: { p0: 2 },
    };
    expect(jeu.handleAction(peine, crew(1)[0]!, 'peine', { choix: 'gorgee' }, b.ctx).ok).toBe(false);
    expect(jeu.handleAction(peine, crew(1)[0]!, 'peine', { choix: 'eau' }, b.ctx).ok).toBe(true);
    const sobre = { ...peine, gorgees: {}, settings: { ...peine.settings, boisson: false } };
    expect(jeu.handleAction(sobre, crew(1)[0]!, 'peine', { choix: 'gorgee' }, b.ctx).ok).toBe(false);
  });

  it('réflexe : partir avant le signal fait perdre, et le signal n’est pas annoncé', () => {
    const players = crew(3);
    const { b, s: start } = jusqua('reflexe', players);
    expect(JSON.stringify(jeu.getPublicState(start))).not.toContain('TRINQUEZ !"');
    let s = must(jeu.handleAction(start, players[0]!, 'trinquer', {}, b.ctx));
    while (!s.feu.go) s = b.tick(jeu, s);
    b.pass(300);
    s = must(jeu.handleAction(s, players[1]!, 'trinquer', {}, b.ctx));
    b.pass(200);
    s = must(jeu.handleAction(s, players[2]!, 'trinquer', {}, b.ctx));
    expect(s.phase).toBe('revele');
    expect(Object.keys(s.peines)).toEqual(['p0']);
    expect(s.gains.p1).toBe(200);
  });

  it('une balance par manche et par joueur, seulement quand une règle court', () => {
    const players = crew(3);
    const { b, s: start } = jusqua('vote', players);
    expect(jeu.handleAction({ ...start, regle: null }, players[0]!, 'balancer', { choix: 'p1' }, b.ctx).ok).toBe(false);
    const s = must(
      jeu.handleAction(
        { ...start, regle: { text: 'Chut', reste: 1 } },
        players[0]!,
        'balancer',
        { choix: 'p1' },
        b.ctx,
      ),
    );
    expect(jeu.getPublicState(s)).toMatchObject({ balance: { par: 'Joueur 0', qui: 'Joueur 1' } });
    expect(jeu.handleAction(s, players[0]!, 'balancer', { choix: 'p2' }, b.ctx).ok).toBe(false);
  });
});

describe('Mort de rire à quatre : l’épreuve éclair', () => {
  it('départage un duel à égalité, et élimine celui qui part trop tôt', () => {
    const players = crew(4);
    const b = bench(players, 3);
    let s: MortState = must(mortDeRire.start(mortDeRire.initialize({}, players, b.ctx), b.ctx));
    while (!(s.steps[s.step] === 'duel' && s.phase === 'write')) s = mortDeRire.nextRound(s, b.ctx);
    for (const [i, p] of players.entries())
      s = must(mortDeRire.handleAction(s, p, 'write', { text: `Réponse ${i}` }, b.ctx));
    const authors = s.duels[0]!.authors;
    const judges = players.filter((p) => !authors.includes(p.id));
    s = must(mortDeRire.handleAction(s, judges[0]!, 'vote', { choice: s.options[0]!.id }, b.ctx));
    s = must(mortDeRire.handleAction(s, judges[1]!, 'vote', { choice: s.options[1]!.id }, b.ctx));
    expect(s.phase).toBe('eclair');
    const duelist = (id: string) => players.find((p) => p.id === id)!;
    expect(mortDeRire.handleAction(s, judges[0]!, 'eclair', {}, b.ctx).ok).toBe(false);
    const early = must(mortDeRire.handleAction(s, duelist(authors[0]!), 'eclair', {}, b.ctx));
    expect(early).toMatchObject({ phase: 'reveal', eclair: { gagnant: authors[1] } });
    // Le faux départ a annulé le signal du banc d’essai : on le remet pour l’autre branche.
    b.ctx.schedule('feu', 10);
    s = b.tick(mortDeRire, s);
    expect(s.eclair?.go).toBe(true);
    s = must(mortDeRire.handleAction(s, duelist(authors[0]!), 'eclair', {}, b.ctx));
    expect(s.eclair?.gagnant).toBe(authors[0]);
    expect(s.gains[authors[0]!]).toBe(s.gains[authors[1]!]! + 250);
  });
});

describe('pioche sans répétition', () => {
  it('met les cartes déjà sorties à la fin, puis repart de zéro', () => {
    markDrawn('t', 'a');
    markDrawn('t', 'b');
    const deck = freshDeck('t', ['a', 'b', 'c', 'd'], () => 0.4);
    expect(new Set(deck.slice(0, 2))).toEqual(new Set(['c', 'd']));
    markDrawn('t', 'c');
    markDrawn('t', 'd');
    expect(freshDeck('t', ['a', 'b', 'c', 'd'], () => 0.4)).toHaveLength(4);
  });
});
