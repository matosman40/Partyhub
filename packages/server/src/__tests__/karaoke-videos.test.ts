import { describe, expect, it, vi } from 'vitest';
import { allowedIn, createDailymotion } from '../dailymotion.js';
import { createKaraokeVideos } from '../karaoke-videos.js';
import { createYoutube } from '../youtube.js';

const reply = (status: number, body: unknown = {}) =>
  vi.fn(async (_url: string) => new Response(JSON.stringify(body), { status }));
const as = (fn: ReturnType<typeof reply>) => fn as unknown as typeof fetch;
const video = (id: string, title: string, more: object = {}) => ({
  id,
  title,
  'owner.screenname': 'KaRaoKe WoRLD',
  duration: 350,
  allow_embed: true,
  private: false,
  geoblocking: ['allow'],
  ...more,
});

describe('Dailymotion', () => {
  it('cherche sans clé, garde les vidéos lisibles ici, les karaokés d’abord', async () => {
    const fetchFn = reply(200, {
      list: [
        video('x3g8w7', 'Les lacs du Connemara', { 'owner.screenname': 'aluman59' }),
        video('x2p20ai', 'KARAOKE MICHEL SARDOU - Les lacs du Connemara'),
        video('x111111', 'Karaoké bloqué', { allow_embed: false }),
        video('x222222', 'Karaoké privé', { private: true }),
        video('x333333', 'Karaoké ailleurs', { geoblocking: ['deny', 'fr'] }),
      ],
    });
    const res = await createDailymotion(as(fetchFn)).search('connemara');
    expect(res.ok && res.value.map((hit) => hit.videoId)).toEqual(['x2p20ai', 'x3g8w7']);
    expect(new URL(fetchFn.mock.calls[0]![0]).searchParams.get('search')).toBe('karaoke connemara');
  });
  it('vérifie une vidéo, et dit pourquoi elle est refusée', async () => {
    const ok = await createDailymotion(as(reply(200, video('x2p20ai', 'Connemara')))).video('x2p20ai');
    expect(ok).toMatchObject({ ok: true, value: { source: 'dailymotion', durationSec: 350 } });
    expect(await createDailymotion(as(reply(404))).video('x0000000')).toMatchObject({ ok: false, code: 'missing' });
    const blocked = createDailymotion(as(reply(200, video('x2p20ai', 'Connemara', { allow_embed: false }))));
    expect(await blocked.video('x2p20ai')).toMatchObject({ ok: false, code: 'blocked' });
  });
  it('lit les règles de pays', () => {
    expect(allowedIn(['allow'], 'fr')).toBe(true);
    expect(allowedIn(['allow', 'us'], 'fr')).toBe(false);
    expect(allowedIn(['allow', 'fr', 'be'], 'fr')).toBe(true);
    expect(allowedIn(['deny', 'us'], 'fr')).toBe(true);
    expect(allowedIn(['deny', 'fr'], 'fr')).toBe(false);
  });
});

describe('Vidéos du karaoké', () => {
  const library = () => [
    { id: 'a'.repeat(32), kind: 'video', name: 'Été indien.mp4' },
    { id: 'b'.repeat(32), kind: 'audio', name: 'indien.mp3' },
  ];
  const noKey = createYoutube(() => '', as(reply(200)));
  it('propose les vidéos de la médiathèque, sans les autres fichiers', () => {
    const videos = createKaraokeVideos(library, createDailymotion(as(reply(500))), noKey);
    expect(videos.files()).toEqual([
      { source: 'fichier', videoId: 'a'.repeat(32), title: 'Été indien', channel: 'Médiathèque' },
    ]);
  });
  it('met la médiathèque en premier, même sans internet', async () => {
    const online = createKaraokeVideos(
      library,
      createDailymotion(as(reply(200, { list: [video('x2p20ai', 'Karaoké')] }))),
      noKey,
    );
    const res = await online.search('ete INDIEN');
    expect(res.ok && res.value.map((hit) => hit.source)).toEqual(['fichier', 'dailymotion']);
    const offline = createKaraokeVideos(library, createDailymotion(as(reply(500))), noKey);
    expect(await offline.search('indien')).toMatchObject({ ok: true, value: [{ source: 'fichier' }] });
    expect(await offline.search('sardou')).toMatchObject({ ok: false });
  });
});
