import { HANDICAPS, tirerHandicap, type Handicap } from '../rooms/handicaps.js';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { selfieSchema } from '@partyhub/shared';
import { findGame } from '@partyhub/games';
import { allowedThumb, createWebImages } from '../images-web.js';
import { eveningNext } from '../rooms/evening.js';
import { ROOM_MEDIA_PATH, RoomMediaStore } from '../rooms/media.js';
import { Room, SUITE_AUTO_MS, type RoomEnv } from '../rooms/room.js';

const JPEG = `data:image/jpeg;base64,${Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]).toString('base64')}`;

function setup(evening = true, programme?: string[]) {
  const media = new RoomMediaStore();
  const env: RoomEnv = {
    now: () => Date.now(),
    random: () => 0.5,
    logger: { info: vi.fn(), debug: vi.fn(), warn: vi.fn(), error: vi.fn() } as unknown as RoomEnv['logger'],
    maxPlayers: () => 12,
    graceMs: () => 60_000,
    notice: () => ({ goal: '', steps: [], tips: [] }),
    findGame: (id) => findGame(id),
    media,
  };
  const hooks = { onChange: () => {}, onGameStarted: () => {}, onGameEnded: () => {} };
  const room = new Room('1234', findGame('derniere-tournee')!, env, hooks, {
    practice: false,
    evening,
    ...(programme ? { programme } : {}),
  });
  const ids = ['Ana', 'Bruno', 'Chloé'].map((name) => {
    const res = room.join(name, undefined, `sock-${name}`);
    if (!res.ok) throw new Error(res.error);
    return res.playerId;
  });
  return { room, media, ids, lobby: () => room.hostView().lobby };
}

describe('selfie des joueurs', () => {
  const imageOf = (view: ReturnType<ReturnType<typeof setup>['lobby']>, id: string) =>
    view.players.find((p) => p.id === id)!.avatar.imageUrl;

  it('remplace l’avatar le temps de la salle, change d’adresse à chaque prise, puis se retire', () => {
    const { room, ids, lobby } = setup();
    const id = ids[0]!;
    expect(room.setSelfie(id, Buffer.from('un')).ok).toBe(true);
    const premiere = imageOf(lobby(), id);
    expect(premiere).toContain(`/api/rooms/1234/selfies/${id}?v=1`);
    expect(room.selfieOf(id)?.toString()).toBe('un');
    room.setSelfie(id, Buffer.from('deux'));
    expect(imageOf(lobby(), id)).not.toBe(premiere);
    room.start();
    room.end();
    room.changeGame('mort-de-rire');
    expect(imageOf(lobby(), id)).toContain('/selfies/');
    room.setSelfie(id, null);
    expect(imageOf(lobby(), id)).toBeNull();
    expect(room.selfieOf(id)).toBeNull();
    expect(room.setSelfie('inconnu', null).ok).toBe(false);
    room.destroy();
  });

  it('n’accepte qu’un petit JPEG', () => {
    expect(selfieSchema.safeParse({ image: JPEG }).success).toBe(true);
    expect(selfieSchema.safeParse({ image: null }).success).toBe(true);
    expect(selfieSchema.safeParse({ image: 'data:image/svg+xml;base64,AAAA' }).success).toBe(false);
    expect(selfieSchema.safeParse({ image: `data:image/jpeg;base64,${'A'.repeat(200_000)}` }).success).toBe(false);
  });
});

describe('mode Soirée', () => {
  it('enchaîne les jeux dans la même salle, avec les mêmes joueurs et un classement cumulé', () => {
    const { room, ids, lobby } = setup();
    expect(room.start().ok).toBe(true);
    expect(room.changeGame('karaoke').ok).toBe(false);
    expect(room.end().ok).toBe(true);
    expect(lobby()).toMatchObject({ status: 'ended', evening: { played: 1 }, series: { played: 1, finished: false } });
    const next = lobby().evening!.next;
    expect(next[0]?.id).toBe('sur-le-front');
    expect(next.map((g) => g.id)).not.toContain('derniere-tournee');

    expect(room.changeGame('mort-de-rire', true).ok).toBe(true);
    expect(lobby()).toMatchObject({ code: '1234', status: 'in_game', game: { id: 'mort-de-rire' } });
    expect(lobby().players.map((p) => p.id)).toEqual(ids);
    room.end();
    expect(lobby().series!.standings[0]!.points).toBe(20);

    expect(room.setEvening(false).ok).toBe(true);
    expect(lobby()).toMatchObject({ evening: null, series: { finished: true, played: 2 } });
    expect(lobby().series!.champion).not.toBeNull();
    room.destroy();
  });

  it('refuse un jeu inconnu ou qui ne convient pas au nombre de joueurs', () => {
    const { room } = setup();
    expect(room.changeGame('nexiste-pas').ok).toBe(false);
    expect(room.changeGame('tarot', true).ok).toBe(false);
    expect(room.hostView().lobby.game.id).toBe('derniere-tournee');
    room.destroy();
  });

  it('ne propose que des jeux jouables, jamais celui qui vient de finir', () => {
    expect(eveningNext([], 2, findGame).map((g) => g.id)).not.toContain('mort-de-rire');
    expect(eveningNext(['karaoke'], 4, findGame).map((g) => g.id)).not.toContain('karaoke');
    const long = Array.from({ length: 40 }, () => 'derniere-tournee');
    expect(eveningNext(long, 4, findGame)).toHaveLength(4);
  });
});

describe('grand bordel', () => {
  afterEach(() => vi.useRealTimers());

  it('enchaîne tout seul les jeux choisis, puis double les points du dernier et arrête le classement', () => {
    vi.useFakeTimers();
    const { room, lobby } = setup(true, ['derniere-tournee', 'mort-de-rire', 'karaoke']);
    expect(lobby().evening!.programme).toMatchObject({ rang: 0, double: false, suiteA: null });
    room.start();
    room.end();
    expect(lobby().evening!.next.map((g) => g.id)).toEqual(['mort-de-rire']);
    expect(lobby().evening!.programme!.suiteA).toBe(Date.now() + SUITE_AUTO_MS);
    vi.advanceTimersByTime(SUITE_AUTO_MS);
    expect(lobby()).toMatchObject({ status: 'in_game', game: { id: 'mort-de-rire' } });
    expect(lobby().evening!.programme).toMatchObject({ rang: 1, double: false });
    room.end();
    const avant = lobby().series!.standings[0]!.points;
    room.changeGame('karaoke', true);
    expect(lobby().evening!.programme).toMatchObject({ rang: 2, double: true, suiteA: null });
    room.end();
    expect(lobby().series!.standings[0]!.points).toBe(avant + 20);
    expect(lobby()).toMatchObject({ status: 'ended', evening: null, series: { played: 3, finished: true } });
    vi.advanceTimersByTime(SUITE_AUTO_MS * 2);
    expect(lobby().status).toBe('ended');
    room.destroy();
  });

  it('« Attendre » suspend le départ, et rejouer ne saute rien', () => {
    vi.useFakeTimers();
    const { room, lobby } = setup(true, ['derniere-tournee', 'karaoke']);
    room.start();
    room.end();
    expect(room.setEvening(true, undefined, true).ok).toBe(true);
    expect(lobby().evening!.programme!.suiteA).toBeNull();
    vi.advanceTimersByTime(SUITE_AUTO_MS * 2);
    expect(lobby().status).toBe('ended');
    room.replay();
    room.start();
    room.end();
    expect(lobby().evening!.next[0]!.id).toBe('karaoke');
    room.destroy();
  });

  it('saute un jeu qui ne convient pas au nombre de joueurs : le dernier jouable compte double', () => {
    const { room, lobby } = setup(true, ['derniere-tournee', 'karaoke', 'tarot', 'nexiste-pas']);
    room.start();
    room.end();
    expect(room.changeGame('karaoke', true).ok).toBe(true);
    expect(lobby().evening!.programme!.double).toBe(true);
    room.destroy();
  });

  it('n’annonce pas les points doublés au premier jeu quand la salle est encore vide', () => {
    const { room, ids, lobby } = setup(true, ['derniere-tournee', 'mort-de-rire', 'karaoke']);
    for (const id of ids) room.kick(id);
    expect(lobby().players).toHaveLength(0);
    expect(lobby().evening!.programme).toMatchObject({ rang: 0, double: false });
    room.destroy();
  });

  it('ne lance rien dans une salle désertée', () => {
    vi.useFakeTimers();
    const { room, lobby } = setup(true, ['derniere-tournee', 'karaoke']);
    room.start();
    room.end();
    for (const nom of ['Ana', 'Bruno', 'Chloé']) room.removeSocket(`sock-${nom}`);
    vi.advanceTimersByTime(SUITE_AUTO_MS);
    expect(lobby()).toMatchObject({ status: 'ended', evening: { programme: { suiteA: null } } });
    room.destroy();
  });
});

describe('handicaps évolutifs', () => {
  const r = (...points: number[]) => points.map((p, i) => ({ playerId: `p${i}`, points: p }));

  it('punit le dernier, épargne une égalité générale, et ne donne jamais deux fois le même', () => {
    expect(tirerHandicap(r(10, 10, 10), [])).toBeNull();
    expect(tirerHandicap(r(10, 5, 0), [])?.playerId).toBe('p2');
    // Deux derniers : celui qui en a déjà un est épargné.
    expect(tirerHandicap(r(10, 0, 0), [{ playerId: 'p1', texte: 'x' }])?.playerId).toBe('p2');
    const tous: Handicap[] = [];
    for (let i = 0; i < HANDICAPS.length; i++) tous.push(tirerHandicap(r(1, 0), tous)!);
    expect(new Set(tous.map((h) => h.texte)).size).toBe(HANDICAPS.length);
    expect(tirerHandicap(r(1, 0), tous)).toBeNull();
    for (const h of HANDICAPS) expect(h, h).not.toContain("'");
  });

  it('suit la soirée : tiré après un jeu, gardé au suivant, oublié à la fin ou si l’on coupe', () => {
    const { room, lobby } = setup();
    const vue = () => lobby().evening!.handicaps!;
    expect(vue()).toEqual({ on: true, liste: [], dernier: null });
    for (let i = 0; i < 6 && vue().liste.length === 0; i++) {
      room.start();
      room.end();
      room.changeGame(i % 2 ? 'derniere-tournee' : 'mort-de-rire');
    }
    expect(room.setEvening(true, false).ok).toBe(true);
    expect(vue()).toEqual({ on: false, liste: [], dernier: null });
    expect(room.setEvening(false).ok).toBe(true);
    expect(lobby().evening).toBeNull();
    room.destroy();
  });
});

describe('photos et sons de la salle', () => {
  it('garde une image, la rend par son adresse, et l’efface avec la salle', () => {
    const { room, media } = setup(false);
    const url = media.forRoom(room.id).put(JPEG)!;
    const id = url.slice(ROOM_MEDIA_PATH.length + 1);
    expect(id).toHaveLength(32);
    expect(media.get(id)).toMatchObject({ mime: 'image/jpeg' });
    room.destroy();
    expect(media.get(id)).toBeUndefined();
  });

  it('refuse un contenu déguisé ou d’un autre type, et reste borné', () => {
    const media = new RoomMediaStore();
    const box = media.forRoom('r');
    expect(box.put(`data:image/jpeg;base64,${Buffer.from('<script>').toString('base64')}`)).toBeNull();
    expect(box.put(`data:text/html;base64,${Buffer.from('<b>').toString('base64')}`)).toBeNull();
    const first = box.put(JPEG)!;
    for (let i = 0; i < 130; i++) box.put(JPEG);
    expect(media.get(first.slice(ROOM_MEDIA_PATH.length + 1))).toBeUndefined();
  });

  it('accepte les enregistrements d’iPhone et de Chrome', () => {
    const box = new RoomMediaStore().forRoom('r');
    const mp4 = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypiso5')]).toString('base64');
    const webm = Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 0, 0]).toString('base64');
    expect(box.put(`data:audio/mp4;base64,${mp4}`)).not.toBeNull();
    expect(box.put(`data:audio/webm;codecs=opus;base64,${webm}`)).not.toBeNull();
  });
});

describe('recherche d’images', () => {
  const page = (title: string, index: number, extra: object) => ({ title, index, ...extra });
  const T = 'https://upload.wikimedia.org/wikipedia/commons/thumb/a/ab';

  it('mêle Wikipédia et Commons, et survit à la panne de l’un', async () => {
    const answer = (url: string) =>
      url.includes('fr.wikipedia')
        ? { query: { pages: { 1: page('Tour Eiffel', 1, { thumbnail: { source: `${T}/t.jpg/500px-t.jpg` } }) } } }
        : {
            query: { pages: { 2: page('File:Paris.jpg', 1, { imageinfo: [{ thumburl: `${T}/p.jpg/500px-p.jpg` }] }) } },
          };
    const fetchFn = vi.fn(async (url: string | URL) => Response.json(answer(String(url))));
    const images = await createWebImages(fetchFn as unknown as typeof fetch).search('tour');
    expect(images.map((i) => i.title)).toEqual(['Tour Eiffel', 'Paris']);

    const half = vi.fn(async (url: string | URL) =>
      String(url).includes('commons') ? new Response('', { status: 500 }) : Response.json(answer(String(url))),
    );
    expect(await createWebImages(half as unknown as typeof fetch).search('tour')).toHaveLength(1);
    const down = vi.fn(async () => Promise.reject(new Error('réseau')));
    await expect(createWebImages(down as unknown as typeof fetch).search('tour')).rejects.toThrow();
  });

  it('ne sert de relais que pour les vignettes de Wikimedia', async () => {
    for (const bad of [
      'http://upload.wikimedia.org/a.jpg',
      'https://upload.wikimedia.org.evil.test/a.jpg',
      'https://192.168.1.1/a.jpg',
      'https://x@upload.wikimedia.org/a.jpg',
      'https://upload.wikimedia.org/a.svg',
      'file:///etc/passwd',
    ])
      expect(allowedThumb(bad)).toBeNull();
    const fetchFn = vi.fn();
    expect(await createWebImages(fetchFn as unknown as typeof fetch).thumb('https://192.168.1.1/a.jpg')).toBeNull();
    expect(fetchFn).not.toHaveBeenCalled();
  });
});
