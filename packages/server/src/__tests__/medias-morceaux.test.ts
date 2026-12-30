import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import pino from 'pino';
import { mediasWeb } from '@partyhub/games';
import { createServer } from '../server.js';

const testConfig = () => ({
  port: 0,
  host: '127.0.0.1',
  dataDir: mkdtempSync(path.join(tmpdir(), 'tunnel-data-')),
  dbFile: ':memory:',
  staticDir: '/nonexistent',
  adminPassword: 'mot-de-passe-de-test',
  logLevel: 'silent',
  secureCookies: false,
  // Comme dans CasaOS : le proxy est sur le réseau Docker.
  trustProxy: '172.16.0.0/12',
});

afterEach(() => vi.unstubAllGlobals());

it('un fichier venu d’internet se lit par morceaux, comme Safari l’exige sur iPhone', async () => {
  const vraiFetch = globalThis.fetch;
  vi.stubGlobal(
    'fetch',
    async () => new Response(Buffer.from('0123456789'), { headers: { 'content-type': 'image/png' } }),
  );
  const server = await createServer({ config: testConfig(), logger: pino({ level: 'silent' }), sweepEveryMs: 0 });
  const port = await server.listen(0, '127.0.0.1');
  const image = await mediasWeb()!.image('essai');
  const lire = (range?: string) =>
    vraiFetch(`http://127.0.0.1:${port}/api/medias/${image!.id}`, { headers: range ? { Range: range } : {} });

  const entier = await lire();
  expect([entier.status, await entier.text()]).toEqual([200, '0123456789']);
  expect(entier.headers.get('accept-ranges')).toBe('bytes');
  // Safari commence par demander les deux premiers octets, et renonce sans réponse 206.
  const debut = await lire('bytes=0-1');
  expect([debut.status, await debut.text()]).toEqual([206, '01']);
  expect(debut.headers.get('content-range')).toBe('bytes 0-1/10');
  expect((await lire('bytes=99-')).status).toBe(416);
  await server.close();
});
