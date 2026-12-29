import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, expect, it } from 'vitest';
import { io as connect, type Socket } from 'socket.io-client';
import { createServer, type PartyServer } from '../server.js';

const silent = { info() {}, warn() {}, error() {}, debug() {}, child: () => silent } as never;
let server: PartyServer | undefined;
const sockets: Socket[] = [];
afterEach(async () => {
  sockets.splice(0).forEach((s) => s.disconnect());
  await server?.close();
});

it('le micro met en relation un joueur et la TV de sa salle, et personne d’autre', async () => {
  server = await createServer({
    config: {
      port: 0,
      host: '127.0.0.1',
      dataDir: mkdtempSync(path.join(tmpdir(), 'micro-')),
      dbFile: ':memory:',
      staticDir: '/nonexistent',
      adminPassword: 'mot-de-passe-de-test',
      logLevel: 'silent',
      secureCookies: false,
    },
    logger: silent,
    sweepEveryMs: 0,
  });
  const base = `http://127.0.0.1:${await server.listen(0, '127.0.0.1')}`;
  server.store.setGameEnabled('karaoke', true);
  const emit = (s: Socket, nom: string, p: unknown) =>
    new Promise<any>((resolve) => s.emit(nom, p, (r: unknown) => resolve(r)));
  const vu = (s: Socket) => {
    const recus: Array<{ de: string; signal: { type: string } }> = [];
    s.on('room:micro', (e) => recus.push(e));
    return recus;
  };
  const socket = () => {
    const s = connect(base, { transports: ['websocket'], forceNew: true });
    sockets.push(s);
    return s;
  };
  async function salle() {
    const room = (await (
      await fetch(`${base}/api/rooms`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: '{"gameId":"karaoke"}',
      })
    ).json()) as { code: string; hostToken: string };
    const tv = socket();
    expect((await emit(tv, 'host:connect', { ...room, screen: true })).ok).toBe(true);
    return { room, tv, recus: vu(tv) };
  }
  const a = await salle();
  const autre = await salle();
  const [zoe, karim] = [socket(), socket()];
  const { playerId } = await emit(zoe, 'player:join', { code: a.room.code, name: 'Zoé' });
  await emit(karim, 'player:join', { code: a.room.code, name: 'Karim' });
  const [chezZoe, chezKarim] = [vu(zoe), vu(karim)];

  zoe.emit('player:micro', { signal: { type: 'pret' } });
  a.tv.emit('host:micro', { playerId, signal: { type: 'offre', corps: 'x' } });
  // Mal formé, ou d’une autre salle : ignoré.
  zoe.emit('player:micro', { signal: { type: 'pirate' } });
  zoe.emit('player:micro', { vers: autre.tv.id, signal: { type: 'pret' } });
  autre.tv.emit('host:micro', { playerId, signal: { type: 'fin' } });
  await emit(zoe, 'player:ready', { ready: true });
  await emit(autre.tv, 'host:tunnel', {});
  await emit(a.tv, 'host:tunnel', {});

  // Secours : la voix en paquets va aux écrans de la salle, jamais aux autres joueurs ni aux autres salles.
  const sons = (s: Socket) => {
    const liste: Array<{ de: string; son: Buffer; hz: number }> = [];
    s.on('room:son', (e) => liste.push(e));
    return liste;
  };
  const [surTv, surKarim, ailleurs] = [sons(a.tv), sons(karim), sons(autre.tv)];
  const son = Buffer.from([1, 0, 2, 0]);
  zoe.emit('player:son', { son, hz: 16_000 });
  zoe.emit('player:son', { son: 'texte', hz: 16_000 });
  zoe.emit('player:son', { son: Buffer.alloc(9000), hz: 16_000 });
  zoe.emit('player:son', { son, hz: 1 });
  zoe.emit('player:son', null);
  await emit(zoe, 'player:ready', { ready: true });
  await emit(a.tv, 'host:tunnel', {});
  await emit(autre.tv, 'host:tunnel', {});
  expect(surTv).toEqual([{ de: playerId, son, hz: 16_000 }]);
  expect(surKarim).toEqual([]);
  expect(ailleurs).toEqual([]);

  expect(a.recus).toEqual([{ de: playerId, signal: { type: 'pret' } }]);
  expect(chezZoe).toEqual([{ de: a.tv.id, signal: { type: 'offre', corps: 'x' } }]);
  expect(chezKarim).toEqual([]);
  expect(autre.recus).toEqual([]);
});
