import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';

/** Charge le vrai service worker dans un bac à sable, avec un cache en mémoire et un réseau qu’on peut couper. */
function worker() {
  const code = readFileSync(fileURLToPath(new URL('../../sw/service-worker.js', import.meta.url)), 'utf8');
  const store = new Map<string, Response>();
  const listeners: Record<string, (event: unknown) => void> = {};
  let online = true;
  const sandbox = {
    URL,
    Response,
    Promise,
    caches: {
      open: async () => ({
        put: async (key: string, value: Response) => void store.set(key, value),
        match: async (key: string) => store.get(key)?.clone(),
      }),
    },
    fetch: async (request: { url: string }) => {
      if (!online) throw new TypeError('certificat non reconnu');
      return request.url.endsWith('.crt')
        ? new Response('CERT', { headers: { 'Content-Type': 'application/x-x509-ca-cert' } })
        : new Response('<html>', { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
    },
    self: {
      location: { origin: 'https://192.168.1.156' },
      registration: { unregister: async () => true },
      addEventListener: (name: string, fn: (event: unknown) => void) => void (listeners[name] = fn),
    },
  };
  vm.runInNewContext(code, sandbox);
  return {
    store,
    offline: () => (online = false),
    async open(path: string): Promise<Response | null> {
      let answer: Promise<Response> | null = null;
      listeners.fetch!({
        request: { method: 'GET', mode: 'navigate', url: `https://192.168.1.156${path}` },
        respondWith: (response: Promise<Response>) => (answer = response),
      });
      return answer;
    },
  };
}

describe('service worker et certificat', () => {
  it('ne garde jamais le fichier du certificat à la place de la page d’accueil', async () => {
    const sw = worker();
    expect(await sw.open('/certificat/racine.crt')).toBeNull();
    sw.offline();
    const page = await sw.open('/j/5943');
    expect(page!.headers.get('content-type')).toContain('text/html');
  });

  it('ignore un certificat déjà gardé par une ancienne version', async () => {
    const sw = worker();
    sw.store.set('/', new Response('CERT', { headers: { 'Content-Type': 'application/x-x509-ca-cert' } }));
    sw.offline();
    expect((await sw.open('/j/5943'))!.headers.get('content-type')).toContain('text/html');
  });
});
