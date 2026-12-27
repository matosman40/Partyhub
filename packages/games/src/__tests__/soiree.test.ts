import { describe, expect, it } from 'vitest';
import type { GameContext, PlayerRef } from '@partyhub/shared';
import { directionsAt } from '../client/Croix.js';
import { bombesParty, type BombesPartyState } from '../bombes-party/module.js';
import { CHANSONS } from '../karaoke/chansons.js';
import { karaoke, runKaraokeJob, setKaraokeYoutube } from '../karaoke/module.js';
import { humourNoir } from '../humour-noir/module.js';
import { mortDeRire, pairUp, type MortState } from '../mort-de-rire/module.js';

/** Horloge et minuteurs maîtrisés : `run(ms)` avance le temps et déclenche les échéances dans l’ordre. */
function bench<S>(module: { onTimer(state: S, key: string, ctx: GameContext): S }, players: PlayerRef[], seed = 1) {
  let now = 1_000_000;
  let value = seed;
  const timers = new Map<string, number>();
  const ctx: GameContext = {
    now: () => now,
    schedule: (key, delay) => void timers.set(key, now + delay),
    cancel: (key) => void timers.delete(key),
    random: () => {
      value = (value * 16807) % 2147483647;
      return value / 2147483647;
    },
    connectedPlayerIds: () => players.map((p) => p.id),
  };
  return {
    ctx,
    run(state: S, ms: number): S {
      const end = now + ms;
      for (;;) {
        const next = [...timers].filter(([, at]) => at <= end).sort((a, b) => a[1] - b[1])[0];
        if (!next) break;
        timers.delete(next[0]);
        now = Math.max(now, next[1]);
        state = module.onTimer(state, next[0], ctx);
      }
      now = end;
      return state;
    },
  };
}

const must = <S>(res: { ok: true; state: S } | { ok: false; error: string }): S => {
  if (!res.ok) throw new Error(res.error);
  return res.state;
};
const crew = (n: number): PlayerRef[] => Array.from({ length: n }, (_, i) => ({ id: `p${i}`, name: `Joueur ${i}` }));

describe('croix de direction', () => {
  it('suit le doigt et ignore le centre', () => {
    expect(directionsAt(0.05, 0.1, false, [])).toEqual([]);
    expect(directionsAt(0.8, 0.1, false, [])).toEqual(['right']);
    expect(directionsAt(-0.1, -0.9, false, ['right'])).toEqual(['up']);
  });
  it('garde l’axe en cours dans une diagonale, ou rend les deux en huit directions', () => {
    expect(directionsAt(0.6, 0.65, false, ['right'])).toEqual(['right']);
    expect(directionsAt(0.6, -0.6, true, [])).toEqual(['right', 'up']);
  });
});

describe('Bombes party : direction maintenue', () => {
  const players = crew(2);
  function open(): { state: BombesPartyState; b: ReturnType<typeof bench<BombesPartyState>> } {
    const b = bench<BombesPartyState>(bombesParty, players);
    let state = bombesParty.initialize({ rounds: 1 }, players, b.ctx);
    state = must(bombesParty.start(state, b.ctx));
    // Couloir libre sur la première rangée.
    const grid = state.grid.map((row, y) => (y === 1 ? `#${'.'.repeat(row.length - 2)}#` : row));
    state = { ...state, grid, powerups: [], units: { ...state.units, p1: { ...state.units.p1!, x: 1, y: 3 } } };
    return { state, b };
  }
  it('avance seul tant que la touche est tenue, et s’arrête au relâchement', () => {
    const { state, b } = open();
    let s = must(bombesParty.handleAction(state, players[0]!, 'hold', { dir: 'right' }, b.ctx));
    s = b.run(s, 700);
    const x = s.units.p0!.x;
    expect(x).toBeGreaterThanOrEqual(5);
    s = must(bombesParty.handleAction(s, players[0]!, 'hold', { dir: null }, b.ctx));
    s = b.run(s, 700);
    expect(s.units.p0!.x).toBe(x);
  });
  it('poser une bombe n’arrête pas la marche', () => {
    const { state, b } = open();
    let s = must(bombesParty.handleAction(state, players[0]!, 'hold', { dir: 'right' }, b.ctx));
    s = b.run(s, 200);
    s = must(bombesParty.handleAction(s, players[0]!, 'bomb', undefined, b.ctx));
    const x = s.units.p0!.x;
    s = b.run(s, 500);
    expect(s.units.p0!.x).toBeGreaterThan(x);
  });
  it('un appui bref, même entre deux pas, vaut un pas', () => {
    const { state, b } = open();
    let s = must(bombesParty.handleAction(state, players[0]!, 'hold', { dir: 'right' }, b.ctx));
    s = must(bombesParty.handleAction(s, players[0]!, 'hold', { dir: null }, b.ctx));
    s = must(bombesParty.handleAction(s, players[0]!, 'hold', { dir: 'right' }, b.ctx));
    s = must(bombesParty.handleAction(s, players[0]!, 'hold', { dir: null }, b.ctx));
    s = b.run(s, 600);
    expect(s.units.p0!.x).toBe(3);
  });
});

describe('Karaoké', () => {
  it('propose des vidéos distinctes et valides', () => {
    expect(new Set(CHANSONS.map((c) => c.videoId)).size).toBe(CHANSONS.length);
    for (const song of CHANSONS) expect(song.videoId).toMatch(/^[\w-]{11}$/);
  });
  it('accepte une chanson de la liste sans accès à YouTube', async () => {
    setKaraokeYoutube(null);
    const song = CHANSONS[0]!;
    const res = await runKaraokeJob({ id: 'x', kind: 'youtube-check', input: { videoId: song.videoId } });
    expect(res).toMatchObject({ ok: true, value: { title: song.title } });
  });
  it('accepte la voix lourde d’un iPhone', () => {
    const dataUrl = `data:audio/mp4;codecs=mp4a.40.2;base64,${'A'.repeat(420_000)}`;
    expect(karaoke.actions.recording!.safeParse({ dataUrl }).success).toBe(true);
  });
});

describe('Humour noir', () => {
  it('est un jeu intégré de cent situations', () => {
    expect(humourNoir.manifest.id).toBe('humour-noir');
    expect(humourNoir.manifest.listed).not.toBe(false);
  });
});

describe('Mort de rire', () => {
  it('forme des duels de deux, avec un trio à effectif impair', () => {
    for (let n = 3; n <= 12; n++) {
      const groups = pairUp(
        crew(n).map((p) => p.id),
        () => 0.4,
      );
      expect(groups.flat()).toHaveLength(n);
      expect(new Set(groups.flat()).size).toBe(n);
      expect(groups.every((g) => g.length === 2 || g.length === 3)).toBe(true);
    }
  });

  /** Une partie entière jouée par les robots du moteur. */
  function play(n: number, seed: number, silent = false) {
    const players = crew(n);
    const b = bench<MortState>(mortDeRire, players, seed);
    let s = must(
      mortDeRire.start(mortDeRire.initialize({ tours: 2, writeSeconds: 30, voteSeconds: 10 }, players, b.ctx), b.ctx),
    );
    const seen = new Set<string>();
    for (let i = 0; i < 400 && !mortDeRire.isFinished(s); i++) {
      seen.add(`${s.steps[s.step]}:${s.phase}`);
      if (!silent)
        for (const p of players) {
          const move = mortDeRire.suggest!(s, p.id, b.ctx.random, b.ctx.now());
          if (move) s = must(mortDeRire.handleAction(s, p, move.type, move.payload, b.ctx));
        }
      s = b.run(s, 5000);
    }
    return { s, seen };
  }
  it.each([3, 4, 5, 8, 12])('va jusqu’au bout à %i joueurs, avec toutes les épreuves', (n) => {
    const { s, seen } = play(n, 11 + n);
    expect(s.phase).toBe('final');
    for (const step of ['accusation:vote', 'duel:vote', 'bluff:reveal', 'bilan:bilan', 'testament:reveal'])
      expect(seen).toContain(step);
    expect(Math.max(...Object.values(s.points))).toBeGreaterThan(0);
  });
  it('se termine même si personne ne répond', () => {
    expect(play(4, 3, true).s.phase).toBe('final');
  });

  it('ne laisse pas sortir la vérité ni les auteurs avant la révélation', () => {
    const players = crew(4);
    const b = bench<MortState>(mortDeRire, players, 5);
    let s = must(mortDeRire.start(mortDeRire.initialize({ tours: 1 }, players, b.ctx), b.ctx));
    while (s.steps[s.step] !== 'bluff') s = mortDeRire.nextRound(s, b.ctx);
    s = mortDeRire.nextRound(s, b.ctx);
    expect(s.phase).toBe('write');
    const truth = s.options[0]!.text;
    expect(JSON.stringify(mortDeRire.getPublicState(s))).not.toContain(truth);
    expect(mortDeRire.handleAction(s, players[0]!, 'write', { text: truth }, b.ctx).ok).toBe(false);
    for (const [i, p] of players.entries())
      s = must(mortDeRire.handleAction(s, p, 'write', { text: `Mensonge ${i}` }, b.ctx));
    expect(s.phase).toBe('vote');
    const pub = JSON.stringify(mortDeRire.getPublicState(s));
    expect(pub).toContain(truth);
    expect(pub).not.toContain('"truth"');
    expect(pub).not.toContain('"authors"');
  });
});
