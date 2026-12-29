import { describe, expect, it } from 'vitest';
import type { GameContext, PlayerRef } from '@partyhub/shared';
import { directionsAt } from '../client/Croix.js';
import { bombesParty, type BombesPartyState } from '../bombes-party/module.js';
import { CHANSONS, RAYONS } from '../karaoke/chansons.js';
import { karaoke, runKaraokeJob, setKaraokeVideos, type KaraokeState } from '../karaoke/module.js';
import { aToucher, caler, ligneA, REFLEXE_MS } from '../karaoke/paroles.js';
import { parseSongLink, validSongId } from '../karaoke/source.js';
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
  const players = crew(3);
  const song = { source: 'dailymotion', videoId: 'x2p20ai', title: 'Les lacs du Connemara', channel: '', startSec: 60 };
  function open(reglages: Partial<KaraokeState['settings']> = { formule: 'rejeu' }, qui = players) {
    const b = bench<KaraokeState>(karaoke, qui);
    const settings = { ...karaoke.defaultSettings, ...reglages };
    const state = must(karaoke.start(karaoke.initialize(settings, qui, b.ctx), b.ctx));
    const singer = players.find((p) => p.id === state.order[0])!;
    return { b, state, singer };
  }
  const host = (s: KaraokeState) =>
    karaoke.getHostState(s) as { media: { key: number; source: object } | null; muted: boolean };

  describe('en direct', () => {
    const youtube = { source: 'youtube' as const, videoId: 'N6KvA-_up_w', title: 'Titre', channel: 'Chaîne' };
    /** Chanson entière, vérifiée par le serveur, qui joue sur la TV. */
    function chante(durationSec: number | null, reglages: Partial<KaraokeState['settings']> = {}, qui = players) {
      const o = open(reglages, qui);
      const video = { ...youtube, durationSec };
      let s: KaraokeState = { ...o.state, answers: { [o.singer.id]: { kind: 'check', video } } };
      s = must(karaoke.handleAction(s, o.singer, 'sing', { ...youtube, startSec: 30 }, o.b.ctx));
      s = must(karaoke.handleHostAction!(s, 'video-joue', { key: s.playback }, o.b.ctx));
      expect(s.phase).toBe('sing');
      return { ...o, s, autres: qui.filter((p) => p.id !== o.singer.id) };
    }
    const agir = (s: KaraokeState, p: PlayerRef, type: string, b: { ctx: GameContext }, payload: unknown = {}) =>
      karaoke.handleAction(s, p, type, payload, b.ctx);

    it('laisse passer la chanson entière, et note dès que la TV annonce la fin', () => {
      const { b, s, singer, autres } = chante(240);
      expect(host(s).media).toMatchObject({ startSec: 30, durationSec: 222 });
      let t = b.run(s, 200_000);
      expect(t.phase).toBe('sing');
      expect(agir(t, singer, 'recording', b, { dataUrl: 'data:audio/webm;base64,AAAA' }).ok).toBe(false);
      expect(must(karaoke.handleHostAction!(t, 'video-finie', { key: t.playback - 1 }, b.ctx)).phase).toBe('sing');
      t = must(karaoke.handleHostAction!(t, 'video-finie', { key: t.playback }, b.ctx));
      expect(t.phase).toBe('vote');
      for (const p of autres) t = must(agir(t, p, 'rate', b, { stars: 4 }));
      expect(t.points[singer.id]).toBe(40);
    });
    it('ne reste jamais bloqué si la TV ne dit pas que la chanson est finie', () => {
      const { b, s } = chante(null);
      expect(b.run(s, 500_000).phase).not.toBe('sing');
    });
    it('ouvre un second micro en duo, pas un troisième, et partage les points', () => {
      const { b, s, singer, autres } = chante(200, { micros: 2 });
      const [duo, public_] = autres as [PlayerRef, PlayerRef];
      let t = must(agir(s, duo, 'rejoindre', b));
      expect(karaoke.getHostState(t)).toMatchObject({ enChant: [singer.id, duo.id] });
      expect(agir(t, public_, 'rejoindre', b).ok).toBe(false);
      expect(agir(t, duo, 'terminer', b).ok).toBe(false);
      t = must(agir(t, singer, 'terminer', b));
      expect(agir(t, duo, 'rate', b, { stars: 5 }).ok).toBe(false);
      t = must(agir(t, public_, 'rate', b, { stars: 5 }));
      expect(t.points).toMatchObject({ [singer.id]: 50, [duo.id]: 25 });
      // Au passage suivant, chacun a reposé son micro.
      expect(b.run(t, 10_000).choeur).toEqual([]);
    });
    it('règle la voix, la musique et l’écho depuis un téléphone ou la TV', () => {
      const { b, s, singer } = chante(200);
      let t = must(agir(s, singer, 'volumes', b, { voix: 90 }));
      t = must(karaoke.handleHostAction!(t, 'volumes', { musique: 40 }, b.ctx));
      expect(karaoke.getPublicState(t)).toMatchObject({ volumes: { voix: 90, musique: 40, echo: 25 } });
      expect(agir(t, singer, 'volumes', b, { voix: 900 }).ok).toBe(false);
    });
    /** Réponse du serveur à la recherche des paroles. */
    const avecParoles = (s: KaraokeState, b: { ctx: GameContext }, versions: object[][]) => {
      const job = s.requests.find((r) => r.kind === 'karaoke-paroles')!;
      return karaoke.completeJob!(s, job.id, { ok: true, value: { ok: true, value: versions } }, b.ctx);
    };
    const texte = [
      { t: 31_000, texte: 'un' },
      { t: 40_000, texte: 'deux' },
      { t: 50_000, texte: 'trois' },
    ];
    it('cherche les paroles de toute vidéo, les montre sur la TV et les suit avec la position de l’image', () => {
      const { b, s, singer } = chante(240);
      expect(s.requests.at(-1)).toMatchObject({
        kind: 'karaoke-paroles',
        demande: { title: 'Titre', durationSec: 240 },
      });
      let t = avecParoles(s, b, [texte, [{ t: 0, texte: 'autre' }]]);
      expect(karaoke.getHostState(t)).toMatchObject({ paroles: texte, decalage: 0 });
      expect(karaoke.getPlayerState(t, singer.id)).toMatchObject({ paroles: texte, autresParoles: true });
      const ici = (x: KaraokeState) => ligneA(x.paroles, x.decalage!, b.ctx.now() - x.origine!);
      // La chanson part de sa trentième seconde.
      t = b.run(t, 2000);
      expect(ici(t)).toBe(0);
      // La vidéo a attendu dix secondes : la TV le dit, les paroles attendent avec elle.
      t = b.run(t, 10_000);
      t = must(karaoke.handleHostAction!(t, 'video-position', { key: t.playback, ms: 32_000 }, b.ctx));
      expect(ici(t)).toBe(0);
      t = must(agir(t, singer, 'autres-paroles', b));
      expect(t.paroles[0]!.texte).toBe('autre');
      t = must(agir(t, singer, 'paroles-tv', b, { oui: false }));
      expect(karaoke.getHostState(t)).toMatchObject({ paroles: [] });
    });
    it('recale les paroles d’un doigt pendant la chanson', () => {
      const { b, s, singer, autres } = chante(240);
      let t = b.run(avecParoles(s, b, [texte]), 5000);
      expect(agir(t, autres[0]!, 'caler', b, { ligne: 2 }).ok).toBe(false);
      t = must(agir(t, singer, 'caler', b, { ligne: 2 }));
      expect(t.decalage).toBe(50_000 - 35_000 + REFLEXE_MS);
      t = must(agir(t, singer, 'decaler', b, { ms: -500 }));
      expect(t.decalage).toBe(50_000 - 35_000 + REFLEXE_MS - 500);
    });
    it('chacun choisit l’effet de sa voix, même pendant la chanson', () => {
      const { b, s, singer, autres } = chante(240);
      let t = must(agir(s, singer, 'effet', b, { effet: 'demon' }));
      t = must(agir(t, autres[0]!, 'effet', b, { effet: 'helium' }));
      expect(karaoke.getHostState(t)).toMatchObject({ effets: { [singer.id]: 'demon', [autres[0]!.id]: 'helium' } });
      expect(karaoke.getPlayerState(t, singer.id)).toMatchObject({ effet: 'demon' });
      expect(agir(t, singer, 'effet', b, { effet: 'pirate' }).ok).toBe(false);
    });
    it('essaie d’office une autre version quand YouTube refuse la vidéo', () => {
      const o = open({});
      const hit = (videoId: string, source: 'youtube' | 'dailymotion' = 'youtube') => ({ ...youtube, source, videoId });
      let s: KaraokeState = {
        ...o.state,
        trouves: [hit('AAAAAAAAAAA'), hit('BBBBBBBBBBB'), hit('x2p20ai', 'dailymotion')],
      };
      s = must(karaoke.handleAction(s, o.singer, 'sing', { ...hit('AAAAAAAAAAA'), startSec: 0 }, o.b.ctx));
      const refus = () =>
        (s = must(karaoke.handleHostAction!(s, 'video-refusee', { key: s.playback, code: 150 }, o.b.ctx)));
      expect(refus()).toMatchObject({ phase: 'load', song: { videoId: 'BBBBBBBBBBB' } });
      expect(refus()).toMatchObject({ phase: 'load', song: { videoId: 'x2p20ai', source: 'dailymotion' } });
      expect(refus().phase).toBe('pick');
      expect(s.notice).toContain('code 150');
    });
    it('chante un MP3 de la médiathèque, sans image', () => {
      const o = open({});
      const file = {
        source: 'fichier' as const,
        videoId: 'a'.repeat(32),
        title: 'Artiste - Titre',
        channel: 'Médiathèque',
      };
      let s: KaraokeState = { ...o.state, files: [{ ...file, genre: 'chanson' }] };
      s = must(karaoke.handleAction(s, o.singer, 'sing', { ...file, startSec: 0 }, o.b.ctx));
      expect(host(s).media!.source).toMatchObject({ type: 'asset', mediaKind: 'audio' });
      expect(s.requests.at(-1)!.demande).toMatchObject({ title: 'Artiste - Titre', channel: '' });
    });
    it('se joue seul, sur plusieurs chansons', () => {
      const { b, s, singer } = chante(200, { tours: 2 }, players.slice(0, 1));
      expect(s.order).toEqual([singer.id, singer.id]);
      let t = must(agir(s, singer, 'terminer', b));
      expect(t).toMatchObject({ phase: 'reveal', average: null });
      t = b.run(t, 10_000);
      expect(t).toMatchObject({ phase: 'pick', index: 1 });
    });
  });

  it('propose des vidéos distinctes et valides', () => {
    expect(new Set(CHANSONS.map((c) => c.videoId)).size).toBe(CHANSONS.length);
    for (const c of CHANSONS) expect(validSongId(c.source, c.videoId)).toBe(true);
  });
  it('range une centaine de titres par rayon, sans doublon ni ligne mal écrite', () => {
    const tous = RAYONS.flatMap((r) => r.titres);
    expect(tous.length).toBeGreaterThanOrEqual(100);
    expect(new Set(tous.map((t) => `${t.channel} ${t.title}`.toLowerCase())).size).toBe(tous.length);
    for (const t of tous) expect(t.channel && t.title).toBeTruthy();
  });
  it('retrouve une chanson de la liste dont l’extrait a disparu', async () => {
    const { source, videoId, title, channel } = CHANSONS[0]!;
    const autre = { source, videoId: '42', title, channel, genre: 'chanson' as const };
    const cherche: string[] = [];
    setKaraokeVideos({
      files: () => [],
      search: async (q) => (cherche.push(q), { ok: true, value: [autre] }),
      video: async (_s, id) =>
        id === '42'
          ? { ok: true, value: { ...autre, durationSec: null } }
          : { ok: false, code: 'missing', message: '' },
    });
    const res = await runKaraokeJob({ id: 'x', kind: 'karaoke-check', input: { source, videoId } });
    setKaraokeVideos(null);
    expect(res).toMatchObject({ ok: true, value: { videoId: '42' } });
    expect(cherche[0]).toContain(channel);
  });

  const lignes = [10, 14, 18, 22, 26].map((t, i) => ({
    t: t * 1000,
    texte: ['un', 'refrain', 'deux', 'Refrain !', ''][i]!,
  }));
  /** Extrait vérifié puis lancé, avec ses paroles. */
  function extrait(genre: 'clip' | 'chanson' | 'instrumental', videoId: string) {
    const o = open();
    const video = { source: 'extrait' as const, videoId, title: 'Titre', channel: 'Artiste', genre, durationSec: null };
    const { durationSec: _, genre: _g, ...choix } = video;
    expect(karaoke.handleAction(o.state, o.singer, 'sing', { ...choix, startSec: 0 }, o.b.ctx).ok).toBe(false);
    let s: KaraokeState = { ...o.state, requests: [], answers: { [o.singer.id]: { kind: 'check', video } } };
    s = must(karaoke.handleAction(s, o.singer, 'sing', { ...choix, startSec: 0 }, o.b.ctx));
    const job = karaoke.pendingJob!(s)!;
    expect(job.kind).toBe('karaoke-paroles');
    s = karaoke.completeJob!(s, job.id, { ok: true, value: { ok: true, value: [lignes] } }, o.b.ctx);
    const joue = (x: KaraokeState) =>
      must(karaoke.handleHostAction!(x, 'video-joue', { key: host(x).media!.key }, o.b.ctx));
    return { ...o, s, joue };
  }

  it('fait écouter l’extrait, cale les paroles d’un doigt, puis lance le passage', () => {
    const { b, s: charge, singer, joue } = extrait('clip', '777');
    expect(host(charge).media!.source).toMatchObject({ url: '/api/karaoke/extraits/777', mediaKind: 'video' });
    let s = joue(charge);
    expect(s.phase).toBe('repete');
    expect(host(s)).toMatchObject({ voixBaissee: false, paroles: [] });
    s = b.run(s, 4000);
    const autre = players.find((p) => p.id !== singer.id)!;
    expect(karaoke.handleAction(s, autre, 'caler', { ligne: 1 }, b.ctx).ok).toBe(false);
    s = must(karaoke.handleAction(s, singer, 'caler', { ligne: 1 }, b.ctx));
    expect(s.decalage).toBe(14_000 - 4000 + REFLEXE_MS);
    expect(host(s)).toMatchObject({ paroles: lignes });
    s = b.run(s, 22_000);
    expect(s.phase).toBe('load');
    s = joue(s);
    expect(s.phase).toBe('sing');
    expect(host(s)).toMatchObject({ voixBaissee: true });
    // Rejouée plus tard, la même chanson est déjà calée : on chante tout de suite.
    const encore = extrait('clip', '777');
    expect(encore.joue(encore.s).phase).toBe('sing');
  });
  it('se chante aussi sans paroles calées, sans rien baisser sur une version instrumentale', () => {
    const { b, s: charge, singer, joue } = extrait('instrumental', '778');
    expect(host(charge).media!.source).toMatchObject({ mediaKind: 'audio' });
    let s = must(karaoke.handleAction(joue(charge), singer, 'chanter', {}, b.ctx));
    s = joue(s);
    expect(s.phase).toBe('sing');
    expect(host(s)).toMatchObject({ voixBaissee: false, paroles: [], decalage: null });
  });
  it('suit les paroles, et ne propose un refrain qu’une fois', () => {
    const decalage = caler(lignes[1]!, 4000 + REFLEXE_MS);
    expect(decalage).toBe(10_000);
    expect(ligneA(lignes, decalage, 4000)).toBe(1);
    expect(ligneA(lignes, 5000, 0)).toBe(-1);
    expect(aToucher(lignes)).toEqual([
      { n: 0, texte: 'un', refrain: false },
      { n: 1, texte: 'refrain', refrain: true },
      { n: 2, texte: 'deux', refrain: false },
    ]);
  });
  it('lit les liens Dailymotion et YouTube', () => {
    for (const link of [
      'https://www.dailymotion.com/video/x2p20ai',
      'dai.ly/x2p20ai',
      'https://www.dailymotion.com/embed/video/x2p20ai?autoplay=1',
      'https://geo.dailymotion.com/player.html?video=x2p20ai',
    ])
      expect(parseSongLink(link)).toMatchObject({ source: 'dailymotion', videoId: 'x2p20ai' });
    expect(parseSongLink('https://youtu.be/N6KvA-_up_w?t=90')).toEqual({
      source: 'youtube',
      videoId: 'N6KvA-_up_w',
      start: 90,
    });
    expect(parseSongLink('https://exemple.fr/video/x2p20ai')).toBeNull();
  });
  it('ne lance le passage que lorsque la vidéo joue, puis garde le même lecteur pour le rejeu', () => {
    const { b, state, singer } = open();
    let s = must(karaoke.handleAction(state, singer, 'sing', song, b.ctx));
    expect(s.phase).toBe('load');
    s = b.run(s, 30_000);
    expect(s.phase).toBe('load');
    const { media } = host(s);
    s = must(karaoke.handleHostAction!(s, 'video-joue', { key: media!.key }, b.ctx));
    expect(s.phase).toBe('sing');
    s = must(karaoke.handleAction(s, singer, 'recording', { dataUrl: 'data:audio/webm;base64,AAAA' }, b.ctx));
    expect(host(s)).toMatchObject({ media: { key: media!.key }, muted: true });
  });
  it('rend la main au chanteur quand la vidéo est refusée, avec d’autres versions', () => {
    const { b, state, singer } = open();
    let s = must(karaoke.handleAction(state, singer, 'sing', song, b.ctx));
    // La réponse d’une lecture précédente ne compte pas.
    expect(must(karaoke.handleHostAction!(s, 'video-refusee', { key: 0 }, b.ctx)).phase).toBe('load');
    s = must(karaoke.handleHostAction!(s, 'video-refusee', { key: host(s).media!.key }, b.ctx));
    expect(s.phase).toBe('pick');
    expect(host(s).media).toBeNull();
    const job = s.requests.find((r) => r.kind === 'karaoke-search')!;
    expect(job.query).toBe(song.title);
    const hit = (videoId: string) => ({ source: 'dailymotion', videoId, title: 'Connemara', channel: '' });
    s = karaoke.completeJob!(
      s,
      job.id,
      { ok: true, value: { ok: true, value: [hit('x2p20ai'), hit('x2fgbgh')] } },
      b.ctx,
    );
    const view = karaoke.getPlayerState(s, singer.id) as { notice: string; lookup: { answer: { hits: object[] } } };
    expect(view.notice).toContain(song.title);
    expect(view.lookup.answer.hits).toEqual([hit('x2fgbgh')]);
  });
  it('ne reste jamais bloqué sur une vidéo muette', () => {
    const { b, state, singer } = open();
    const s = b.run(must(karaoke.handleAction(state, singer, 'sing', song, b.ctx)), 76_000);
    expect(s.phase).toBe('pick');
  });
  it('chante une vidéo de la médiathèque, mais pas un fichier inconnu', () => {
    const { b, state, singer } = open();
    const file = { source: 'fichier', videoId: 'a'.repeat(32), title: 'Ma chanson', channel: 'Médiathèque' };
    expect(karaoke.handleAction(state, singer, 'sing', { ...file, startSec: 0 }, b.ctx).ok).toBe(false);
    const job = karaoke.pendingJob!(state)!;
    expect(job.kind).toBe('karaoke-files');
    let s = karaoke.completeJob!(state, job.id, { ok: true, value: { ok: true, value: [file] } }, b.ctx);
    s = must(karaoke.handleAction(s, singer, 'sing', { ...file, startSec: 0 }, b.ctx));
    expect(host(s).media!.source).toEqual({ type: 'asset', assetId: file.videoId, mediaKind: 'video' });
  });
  it('les robots passent leur tour sans lancer de vidéo, et la partie se termine', () => {
    const { b, state } = open();
    let s = state;
    for (let i = 0; i < 40 && !karaoke.isFinished(s); i++) {
      for (const p of players) {
        const move = karaoke.suggest!(s, p.id, b.ctx.random, b.ctx.now());
        if (move) s = must(karaoke.handleAction(s, p, move.type, move.payload, b.ctx));
      }
      expect(host(s).media).toBeNull();
      s = b.run(s, 5000);
    }
    expect(s.phase).toBe('final');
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
