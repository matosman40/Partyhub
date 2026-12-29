import { describe, expect, it, vi } from 'vitest';
import { allowedIn, createDailymotion } from '../dailymotion.js';
import { adresseExtrait, createExtraits, lireLrc, origine } from '../extraits.js';
import { createKaraokeVideos } from '../karaoke-videos.js';
import { createYoutube } from '../youtube.js';
import { classer, createParolesWeb, nettoyerTitre, repartir } from '../paroles-web.js';

const reply = (status: number, body: unknown = {}) =>
  vi.fn(async (_url: string) => new Response(JSON.stringify(body), { status }));
/** Service d’extraits en panne. */
const panne = () => createExtraits(as(reply(500)));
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
    { id: 'b'.repeat(32), kind: 'audio', name: 'Joe - Taxi.mp3' },
    { id: 'c'.repeat(32), kind: 'image', name: 'indien.png' },
  ];
  const noKey = createYoutube(() => '', as(reply(200)));
  it('propose les chansons de la médiathèque, sans les images', () => {
    const videos = createKaraokeVideos(library, panne(), createDailymotion(as(reply(500))), noKey);
    expect(videos.files()).toEqual([
      { source: 'fichier', videoId: 'a'.repeat(32), title: 'Été indien', channel: 'Médiathèque' },
      { source: 'fichier', videoId: 'b'.repeat(32), title: 'Joe - Taxi', channel: 'Médiathèque', genre: 'chanson' },
    ]);
  });
  it('met la médiathèque en premier, même sans internet', async () => {
    const online = createKaraokeVideos(
      library,
      panne(),
      createDailymotion(as(reply(200, { list: [video('x2p20ai', 'Karaoké')] }))),
      noKey,
    );
    const res = await online.search('ete INDIEN');
    expect(res.ok && res.value.map((hit) => hit.source)).toEqual(['fichier', 'dailymotion']);
    const offline = createKaraokeVideos(library, panne(), createDailymotion(as(reply(500))), noKey);
    expect(await offline.search('indien')).toMatchObject({ ok: true, value: [{ source: 'fichier' }] });
    expect(await offline.search('sardou')).toMatchObject({ ok: false });
  });
});

describe('Paroles d’après le titre de la vidéo', () => {
  const demande = {
    source: 'youtube' as const,
    videoId: 'N6KvA-_up_w',
    title: 'KARAOKE MICHEL SARDOU - Les lacs du Connemara (HD)',
    channel: 'KaRaoKe WoRLD',
    durationSec: 350,
    query: null,
  };
  const r = (trackName: string, artistName: string, duration: number, synchro: string | null, plainLyrics = '') => ({
    trackName,
    artistName,
    duration,
    syncedLyrics: synchro,
    plainLyrics,
  });
  it('nettoie le titre', () => {
    expect(nettoyerTitre(demande.title)).toBe('MICHEL SARDOU Les lacs du Connemara');
    expect(nettoyerTitre('Rick Astley - Never Gonna Give You Up (Official Video) (4K Remaster)')).toBe(
      'Rick Astley Never Gonna Give You Up',
    );
    expect(nettoyerTitre('Karaoké')).toBe('Karaoké');
  });
  it('préfère le bon artiste, des paroles minutées et la bonne durée, et écarte les autres chansons', () => {
    const versions = classer(
      [
        r('Autre chanson', 'Michel Sardou', 350, '[00:01.00]non'),
        r('Les lacs du Connemara', 'Un inconnu', 350, '[00:02.00]reprise'),
        r('Les Lacs Du Connemara', 'Michel Sardou', 250, '[00:03.00]courte'),
        r('Les lacs du Connemara', 'Michel Sardou', 349, '[00:04.00]bonne'),
        r('Les lacs du Connemara', 'Michel Sardou', 350, null, 'sans minutage'),
      ],
      demande,
    );
    expect(versions[0]![0]!.texte).toBe('bonne');
    expect(versions.flat().some((l) => l.texte === 'non')).toBe(false);
    expect(versions.length).toBe(4);
  });
  it('répartit des paroles sans minutage, dans l’ordre et dans la chanson', () => {
    const lignes = repartir('un\n\ndeux plus long\ntrois', 200);
    expect(lignes.map((l) => l.texte)).toEqual(['un', 'deux plus long', 'trois']);
    expect(lignes[0]!.t).toBe(14_000);
    expect(lignes.every((l, i) => i === 0 || l.t > lignes[i - 1]!.t) && lignes[2]!.t < 186_000).toBe(true);
  });
  it('essaie plusieurs recherches, retient la réponse, et dit quand le service est en panne', async () => {
    const vus: string[] = [];
    const fn = vi.fn(async (u: string) => {
      const q = new URL(u).searchParams.get('q')!;
      vus.push(q);
      const trouve = q === 'Les lacs du Connemara';
      return new Response(JSON.stringify(trouve ? [r(q, 'Michel Sardou', 350, '[00:04.00]la la')] : []));
    });
    const chercher = createParolesWeb(fn as unknown as typeof fetch);
    expect((await chercher(demande))[0]).toEqual([{ t: 4000, texte: 'la la' }]);
    expect(vus[0]).toBe('MICHEL SARDOU Les lacs du Connemara');
    const n = vus.length;
    await chercher(demande);
    expect(vus.length).toBe(n);
    await expect(createParolesWeb(as(reply(500)))(demande)).rejects.toThrow();
  });
});

describe('Extraits officiels', () => {
  const URL_CLIP = 'https://video-ssl.itunes.apple.com/a/clip.m4v';
  const morceau = (id: number, more: object = {}) => ({
    trackId: id,
    kind: 'song',
    trackName: 'Titre',
    artistName: 'Artiste',
    trackTimeMillis: 200_000,
    previewUrl: `https://audio-ssl.itunes.apple.com/a/${id}.m4a`,
    ...more,
  });
  /** iTunes, LRCLIB et le serveur d’extraits, réunis. */
  const services = () =>
    vi.fn(async (adresse: string) => {
      const url = new URL(adresse);
      if (url.hostname === 'lrclib.net') {
        return new Response(
          JSON.stringify([
            { duration: 320, syncedLyrics: '[00:01.00]version longue' },
            { duration: 201, syncedLyrics: '[00:12.50]un\n[00:15.00]deux' },
            { duration: 200, syncedLyrics: null },
          ]),
        );
      }
      if (url.hostname !== 'itunes.apple.com') return new Response(new Uint8Array(1000).fill(7));
      const entity = url.searchParams.get('entity');
      const results =
        url.pathname === '/lookup'
          ? [morceau(5)]
          : entity === 'musicVideo'
            ? [morceau(1, { kind: 'music-video', previewUrl: URL_CLIP }), morceau(9, { previewUrl: null })]
            : url.searchParams.get('term')!.startsWith('karaoké')
              ? [morceau(2, { trackName: 'Titre (Version karaoké)', artistName: 'Univers Karaoké' }), morceau(3)]
              : [morceau(3), morceau(4)];
      return new Response(JSON.stringify({ results }));
    });
  const creer = (fn = services()) => ({ fn, extraits: createExtraits(fn as unknown as typeof fetch) });

  it('propose les clips, puis les versions instrumentales, puis les chansons, sans doublon', async () => {
    const res = await creer().extraits.search('titre');
    expect(res.ok && res.value.map((h) => [h.videoId, h.genre])).toEqual([
      ['1', 'clip'],
      ['2', 'instrumental'],
      ['3', 'chanson'],
    ]);
    expect(await panne().search('titre')).toMatchObject({ ok: false });
  });
  it('sert le fichier d’un extrait choisi, téléchargé une seule fois, et rien d’autre', async () => {
    const { fn, extraits } = creer();
    expect(await extraits.contenu('5')).toBeNull();
    expect(await extraits.video('5')).toMatchObject({ ok: true, value: { source: 'extrait', genre: 'chanson' } });
    const [a, b] = await Promise.all([extraits.contenu('5'), extraits.contenu('5')]);
    expect(a).toMatchObject({ type: 'audio/mp4' });
    expect(b!.data.length).toBe(1000);
    expect(fn.mock.calls.filter(([u]) => u.includes('audio-ssl')).length).toBe(1);
  });
  it('prend les paroles de la version à la bonne durée', async () => {
    const { extraits } = creer();
    await extraits.video('5');
    expect(await extraits.paroles('5')).toEqual([
      { t: 12_500, texte: 'un' },
      { t: 15_000, texte: 'deux' },
    ]);
  });
  it('ne sort que vers les serveurs d’extraits', () => {
    expect(adresseExtrait(URL_CLIP)).toBe(URL_CLIP);
    for (const url of [
      'http://audio-ssl.itunes.apple.com/a',
      'https://192.168.1.1/a',
      'https://x-itunes.apple.com.pirate.fr/a',
      3,
    ])
      expect(adresseExtrait(url)).toBeNull();
  });
  it('lit le format LRC et le titre d’origine d’une version karaoké', () => {
    expect(lireLrc('[ar:X]\n[00:20.5][01:00.00]refrain\n[00:10.00]')).toEqual([
      { t: 10_000, texte: '' },
      { t: 20_500, texte: 'refrain' },
      { t: 60_000, texte: 'refrain' },
    ]);
    expect(origine('Cendrillon (Rendu célèbre par Téléphone) [Version karaoké]', 'Univers Karaoké')).toEqual({
      title: 'Cendrillon',
      artist: 'Téléphone',
    });
    expect(origine('Titre', 'Artiste & Autre')).toEqual({ title: 'Titre', artist: 'Artiste' });
  });
});
