import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { GameContext, PlayerRef } from '@partyhub/shared';
import {
  bruitageHumain,
  POINTS_ARTISTE,
  POINTS_TROUVE,
  POINTS_VITE,
  PRISE_MAX_CHARS,
  type BruitageHumainPrivate,
  type BruitageHumainPublic,
  type BruitageHumainState,
} from '../bruitage-humain/module.js';
import { SCENES_BRUIT } from '../bruitage-humain/scenes.js';
import { forgetDrawn } from '../common/deck.js';
import { setMediasWeb, type MediasWeb } from '../web/medias.js';

const SON = 'data:audio/webm;codecs=opus;base64,AAAA';
const faux = (freesound: boolean) =>
  ({
    gif: async (q: string) => ({ id: `gif ${q}`, video: true, source: 'KLIPY' }),
    son: async ({ query, solution }: { query: string; solution: string }) =>
      freesound
        ? { id: `son ${query}`, source: 'Freesound', solution }
        : { id: 'au hasard', source: 'Commons', solution: 'Un canard' },
  }) as unknown as MediasWeb;

function bench(n: number, settings: object = {}) {
  const players: PlayerRef[] = Array.from({ length: n }, (_, i) => ({ id: `p${i}`, name: `Joueur ${i}` }));
  const timers = new Map<string, number>();
  let now = 1_000_000;
  let graine = 5;
  const ctx: GameContext = {
    now: () => now,
    schedule: (key, delay) => void timers.set(key, now + delay),
    cancel: (key) => void timers.delete(key),
    random: () => (graine = (graine * 16807) % 2147483647) / 2147483647,
    connectedPlayerIds: () => players.map((p) => p.id),
  };
  const jeu = bruitageHumain;
  const res = jeu.start(jeu.initialize({ ...jeu.defaultSettings, ...settings }, players, ctx), ctx);
  if (!res.ok) throw new Error(res.error);
  let s: BruitageHumainState = res.state;
  return {
    players,
    ctx,
    act(id: string, type: string, payload: unknown = {}) {
      const r = jeu.handleAction(s, { id, name: id }, type, payload, ctx);
      if (r.ok) s = r.state;
      return r.ok;
    },
    async medias() {
      const job = jeu.pendingJob!(s)!;
      const value = await jeu.runJob!(job, ctx, new AbortController().signal);
      s = jeu.completeJob!(s, job.id, { ok: true, value }, ctx);
    },
    jusqua(phase: string) {
      for (let i = 0; i < 5000 && s.phase !== phase; i++) {
        now += 100;
        for (const [key, at] of [...timers]) {
          if (at > now) continue;
          timers.delete(key);
          s = jeu.onTimer(s, key, ctx);
        }
      }
      expect(s.phase).toBe(phase);
    },
    enregistrer(qui = players.map((p) => p.id)) {
      for (const { id } of players) {
        if (qui.includes(id))
          s.lots[id]!.forEach((_, k) => expect(this.act(id, 'prise', { n: k, son: SON })).toBe(true));
        this.act(id, 'pret');
      }
    },
    entrer(id: string) {
      s = jeu.onPlayerJoin!(s, { id, name: 'Retard' }, ctx);
    },
    get s() {
      return s;
    },
    get pub() {
      return jeu.getPublicState(s) as BruitageHumainPublic;
    },
    prive: (id: string) => jeu.getPlayerState(s, id) as BruitageHumainPrivate,
    hote: () => jeu.getHostState(s) as { son: string | null },
  };
}

beforeEach(forgetDrawn);
afterEach(() => setMediasWeb(null));

describe('Le bruitage humain', () => {
  it('donne à chacun ses scènes, avec vidéo et exemple, sans rien montrer aux autres', async () => {
    setMediasWeb(faux(true));
    const b = bench(4);
    await b.medias();
    const toutes = Object.values(b.s.lots).flat();
    expect(new Set(toutes).size).toBe(8);
    for (const { id } of b.players) {
      const { scenes } = b.prive(id);
      expect(scenes).toHaveLength(2);
      const attendue = SCENES_BRUIT.find((x) => x.id === b.s.lots[id]![0])!;
      expect(scenes[0]).toMatchObject({ nom: attendue.nom, video: { video: true }, son: `son ${attendue.son}` });
      expect(JSON.stringify(b.pub)).not.toContain(attendue.nom);
      expect(JSON.stringify(b.pub)).not.toContain(attendue.video);
    }
  });

  it('sans Freesound, un son au hasard n’est pas présenté comme un exemple ; sans internet, on joue quand même', async () => {
    setMediasWeb(faux(false));
    const b = bench(3);
    await b.medias();
    expect(b.prive('p0').scenes[0]!.son).toBeNull();
    setMediasWeb(null);
    const c = bench(3);
    await c.medias();
    expect(c.prive('p0').scenes[0]).toMatchObject({ video: null, son: null });
    c.enregistrer();
    expect(c.s.phase).toBe('devine');
  });

  it('fait deviner chaque prise, paie les devins et l’artiste, et ne dévoile la vidéo qu’à la fin', async () => {
    setMediasWeb(faux(true));
    const b = bench(3, { scenes: 1 });
    await b.medias();
    b.enregistrer();
    const { auteur, choix } = b.s.passages[0]!;
    const bon = choix.indexOf(b.s.lots[auteur]![0]!);
    expect(new Set(choix).size).toBe(5);
    expect(b.pub.solution).toBeNull();
    expect(JSON.stringify(b.pub)).not.toContain('gif ');
    expect(b.hote().son).toBe(SON);
    const [un, deux] = b.players.map((p) => p.id).filter((id) => id !== auteur) as [string, string];
    expect(b.act(auteur, 'reponse', { choix: bon })).toBe(false);
    b.act(un, 'reponse', { choix: bon });
    b.act(deux, 'reponse', { choix: (bon + 1) % 5 });
    expect(b.s.phase).toBe('solution');
    expect(b.s.points).toMatchObject({ [un]: POINTS_TROUVE + POINTS_VITE, [deux]: 0, [auteur]: POINTS_ARTISTE });
    expect(b.pub.solution).toMatchObject({ bon, video: { video: true } });
    b.jusqua('final');
    expect(b.s.index).toBe(2);
  });

  it('saute ceux qui n’ont rien enregistré, et finit si tout le monde s’est tu', () => {
    const b = bench(3, { scenes: 3 });
    b.enregistrer(['p1']);
    expect(b.s.passages.map((p) => p.auteur)).toEqual(['p1', 'p1', 'p1']);
    const c = bench(2);
    c.enregistrer([]);
    expect(c.pub).toMatchObject({ phase: 'final', silence: true });
    const d = bench(2);
    d.jusqua('final');
  });

  it('refuse un enregistrement trop lourd, truqué, ou pour une scène inconnue', () => {
    const b = bench(2, { scenes: 1 });
    expect(b.act('p0', 'prise', { n: 0, son: `data:audio/webm;base64,${'A'.repeat(PRISE_MAX_CHARS)}` })).toBe(false);
    expect(b.act('p0', 'prise', { n: 0, son: 'https://ailleurs.test/son.mp3' })).toBe(false);
    expect(b.act('p0', 'prise', { n: 1, son: SON })).toBe(false);
    expect(b.act('p0', 'prise', { n: 0, son: 'data:audio/mp4;codecs=mp4a.40.2;base64,AAAA' })).toBe(true);
  });

  it('un retardataire devine sans bloquer le studio', () => {
    const b = bench(2, { scenes: 1 });
    b.entrer('p9');
    expect(b.prive('p9').scenes).toEqual([]);
    b.enregistrer();
    expect(b.s.phase).toBe('devine');
    expect(b.act('p9', 'reponse', { choix: 0 })).toBe(true);
  });

  it('assez de scènes pour douze joueurs, toutes différentes', () => {
    expect(new Set(SCENES_BRUIT.map((x) => x.id)).size).toBe(SCENES_BRUIT.length);
    expect(new Set(SCENES_BRUIT.map((x) => x.nom)).size).toBe(SCENES_BRUIT.length);
    for (const x of SCENES_BRUIT) expect(x.nom).not.toContain("'");
    const b = bench(12, { scenes: 3 });
    expect(new Set(Object.values(b.s.lots).flat()).size).toBe(36);
  });
});
