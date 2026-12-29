import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { io as connect, type Socket } from 'socket.io-client';
import { createServer as createHttp } from 'node:http';
import { ADRESSE_FIXE, TunnelService, TUNNEL_IDLE_MS, TUNNEL_MAX_MS, tunnelUrlIn } from '../tunnel/service.js';
import { openGateway } from '../tunnel/gateway.js';
import { workerSource } from '../tunnel/worker.js';
import { createServer, type PartyServer } from '../server.js';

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

const URL_TEST = 'https://petit-ours-brun.trycloudflare.com';
const silent = { info() {}, warn() {}, error() {}, debug() {}, child: () => silent } as never;

/** Faux cloudflared : note le port reçu, puis annonce l’adresse comme le vrai (ou s’arrête). */
function fakeTool(mode: 'ok' | 'panne'): { command: string[]; seen: () => { url: string; env: string[] } } {
  const dir = mkdtempSync(path.join(tmpdir(), 'tunnel-'));
  const script = path.join(dir, 'faux.mjs');
  const out = path.join(dir, 'vu.json');
  writeFileSync(
    script,
    `import { writeFileSync } from 'node:fs';
     const i = process.argv.indexOf('--url');
     writeFileSync(${JSON.stringify(out)}, JSON.stringify({ url: process.argv[i + 1], env: Object.keys(process.env) }));
     console.error('INF Requesting new quick Tunnel on trycloudflare.com...');
     if (${JSON.stringify(mode)} === 'panne') { console.error('ERR failed to request quick Tunnel: https://api.trycloudflare.com/tunnel'); process.exit(1); }
     console.error('INF |  ${URL_TEST}  |');
     console.error('INF Registered tunnel connection connIndex=0');
     setInterval(() => {}, 1000);`,
  );
  return {
    command: [process.execPath, script],
    seen: () => JSON.parse(readFileSync(out, 'utf8')) as { url: string; env: string[] },
  };
}

function memoryKv(): { getKv(k: string): string | undefined; setKv(k: string, v: string): void } {
  const map = new Map<string, string>();
  return { getKv: (k) => map.get(k), setKv: (k, v) => void map.set(k, v) };
}

describe('adresse annoncée par l’outil', () => {
  it('reconnaît l’adresse publique, pas celle du service de Cloudflare', () => {
    expect(tunnelUrlIn(`INF | ${URL_TEST} |`)).toBe(URL_TEST);
    expect(tunnelUrlIn('ERR Post "https://api.trycloudflare.com/tunnel": timeout')).toBeNull();
    expect(tunnelUrlIn('https://petit-ours.trycloudflare.com.pirate.fr'.replace('.com', '.net'))).toBeNull();
  });
});

describe('service du tunnel', () => {
  function service(mode: 'ok' | 'panne' = 'ok') {
    const clock = { now: 1_000_000, rooms: 1, reachable: Promise.resolve() };
    const tool = fakeTool(mode);
    const views: string[] = [];
    const tunnel = new TunnelService({
      main: createHttp(),
      kv: memoryKv(),
      logger: silent,
      roomCount: () => clock.rooms,
      onChange: (v) => views.push(v.state),
      command: tool.command,
      now: () => clock.now,
      reachable: async () => void (await clock.reachable),
    });
    return { tunnel, clock, views, tool };
  }

  it('reste fermé tant que l’administrateur ne l’a pas autorisé', async () => {
    const { tunnel } = service();
    expect((await tunnel.start()).ok).toBe(false);
    expect(tunnel.view()).toMatchObject({ allowed: false, state: 'off', url: null });
  });

  it('s’ouvre, ne transmet aucun secret à l’outil, puis se ferme quand l’autorisation est retirée', async () => {
    process.env.GEMINI_API_KEY = 'secret-de-test';
    const { tunnel, views, tool } = service();
    tunnel.setAllowed(true);
    expect((await tunnel.start()).ok).toBe(true);
    await vi.waitFor(() => expect(tunnel.view().state).toBe('on'), 5000);
    delete process.env.GEMINI_API_KEY;
    expect(tunnel.view().url).toBe(URL_TEST);
    expect(tool.seen().url).toMatch(/^http:\/\/127\.0\.0\.1:\d+$/);
    expect(tool.seen().env).not.toContain('GEMINI_API_KEY');
    tunnel.setAllowed(false);
    expect(tunnel.view()).toMatchObject({ state: 'off', url: null });
    expect(views).toContain('starting');
  });

  it('ne montre l’adresse que lorsqu’elle est joignable, et un arrêt pendant l’attente est respecté', async () => {
    const { tunnel, clock, tool } = service();
    let arrive = () => {};
    clock.reachable = new Promise<void>((resolve) => (arrive = resolve));
    tunnel.setAllowed(true);
    await tunnel.start();
    await vi.waitFor(() => expect(tool.seen().url).toBeTruthy(), 5000);
    await new Promise((r) => setTimeout(r, 300));
    expect(tunnel.view()).toMatchObject({ state: 'starting', url: null });
    tunnel.stop();
    arrive();
    await new Promise((r) => setTimeout(r, 20));
    expect(tunnel.view().state).toBe('off');
  });

  it('se ferme seul sans salle ouverte, ou après huit heures', async () => {
    for (const cas of ['vide', 'long']) {
      const { tunnel, clock } = service();
      tunnel.setAllowed(true);
      await tunnel.start();
      await vi.waitFor(() => expect(tunnel.view().state).toBe('on'), 5000);
      clock.now += TUNNEL_IDLE_MS - 1;
      tunnel.check();
      expect(tunnel.view().state).toBe('on');
      if (cas === 'vide') {
        clock.rooms = 0;
        clock.now += TUNNEL_IDLE_MS;
      } else clock.now += TUNNEL_MAX_MS;
      tunnel.check();
      expect(tunnel.view().state, cas).toBe('off');
    }
  });

  it('reste ouvert en permanence si on le demande, et se rouvre tout seul', async () => {
    const { tunnel, clock } = service();
    tunnel.setAllowed(true);
    tunnel.setPermanent(true);
    await vi.waitFor(() => expect(tunnel.view().state).toBe('on'), 5000);
    clock.rooms = 0;
    clock.now += TUNNEL_MAX_MS * 3;
    tunnel.check();
    expect(tunnel.view().state).toBe('on');
    tunnel.stop();
    tunnel.veiller();
    await vi.waitFor(() => expect(tunnel.view().state).toBe('on'), 5000);
    // L’autorisation générale reste la plus forte.
    tunnel.setAllowed(false);
    tunnel.veiller();
    expect(tunnel.view().state).toBe('off');
  });

  it('une adresse permanente en panne est relancée de moins en moins souvent, sans cacher la raison', async () => {
    const { tunnel, clock } = service('panne');
    tunnel.setAllowed(true);
    tunnel.setPermanent(true);
    await vi.waitFor(() => expect(tunnel.view().state).toBe('error'), 5000);
    tunnel.veiller();
    expect(tunnel.view().state).toBe('error');
    clock.now += 60_000;
    tunnel.veiller();
    expect(tunnel.view().state).toBe('starting');
    expect(tunnel.view().error).toBeTruthy();
    await vi.waitFor(() => expect(tunnel.view().state).toBe('error'), 5000);
    clock.now += 60_000;
    tunnel.veiller();
    expect(tunnel.view().state).toBe('error');
    tunnel.stop();
  });

  it('une panne donne un message clair et se relance', async () => {
    const { tunnel } = service('panne');
    tunnel.setAllowed(true);
    await tunnel.start();
    await vi.waitFor(() => expect(tunnel.view().state).toBe('error'), 5000);
    expect(tunnel.view().error).toMatch(/Cloudflare/);
    expect((await tunnel.start()).ok).toBe(true);
    tunnel.stop();
  });
});

describe('entrée des invités à distance', () => {
  let server: PartyServer | undefined;
  const sockets: Socket[] = [];
  afterEach(async () => {
    sockets.splice(0).forEach((s) => s.disconnect());
    await server?.close();
    server = undefined;
  });

  async function open() {
    const tool = fakeTool('ok');
    server = await createServer({
      config: testConfig(),
      logger: silent,
      tunnelCommand: tool.command,
      tunnelReachable: async () => undefined,
      sweepEveryMs: 0,
    });
    const home = `http://127.0.0.1:${await server.listen(0, '127.0.0.1')}`;
    server.store.setKv('tunnel_allowed', '1');
    server.store.setGameEnabled('zero-dignite', true);
    const room = (await (
      await fetch(`${home}/api/rooms`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ gameId: 'zero-dignite' }),
      })
    ).json()) as { code: string; hostToken: string };
    const host = connect(home, { transports: ['websocket'] });
    sockets.push(host);
    const emit = (s: Socket, name: string, p: unknown) =>
      new Promise<any>((resolve) => s.emit(name, p, (r: unknown) => resolve(r)));
    expect((await emit(host, 'host:connect', { ...room, screen: true })).ok).toBe(true);
    const announced = new Promise<string>((resolve) =>
      host.on('host:tunnel', (v: { url: string | null }) => v.url && resolve(v.url)),
    );
    expect((await emit(host, 'host:tunnel', { on: true })).ok).toBe(true);
    expect(await announced).toBe(URL_TEST);
    return { home, away: tool.seen().url, room, emit };
  }

  it('laisse jouer, mais ferme administration, magasin et création de salles', async () => {
    const { home, away, room, emit } = await open();
    expect((await fetch(`${away}/api/health`)).status).toBe(200);
    expect(await (await fetch(`${away}/api/rooms/${room.code}`)).json()).toMatchObject({ exists: true });
    // Les en-têtes envoyés par un visiteur n’ouvrent rien, et la casse ou les barres non plus.
    const lies = { 'x-forwarded-for': '192.168.1.10', 'x-real-ip': '127.0.0.1' };
    for (const p of ['/api/admin/session', '/API/ADMIN/session', '/api/admin/', '/admin', '/api/store']) {
      expect((await fetch(away + p, { headers: lies })).status, p).toBe(403);
    }
    for (const p of ['//api/admin/session', '/api/%61dmin/session', '/api/./admin/session'])
      expect(await (await fetch(away + p, { headers: lies })).text(), p).not.toContain('authenticated');
    const create = {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{"gameId":"zero-dignite"}',
    };
    expect((await fetch(`${away}/api/rooms`, create)).status).toBe(403);
    expect((await fetch(`${home}/api/rooms`, create)).status).toBe(201);
    expect((await fetch(`${home}/api/admin/session`)).status).toBe(200);

    // Le temps réel passe aussi, dans les deux modes de connexion.
    for (const transport of ['websocket', 'polling'] as const) {
      const guest = connect(away, { transports: [transport], forceNew: true });
      sockets.push(guest);
      expect((await emit(guest, 'observer:join', { code: room.code })).ok, transport).toBe(true);
      expect((await emit(guest, 'host:tunnel', { on: false })).ok).toBe(false);
    }
  });

  it('crée une partie de loin avec le mot de passe d’hôte, sans ouvrir l’administration', async () => {
    const { home, away } = await open();
    const json = { 'content-type': 'application/json' };
    const creer = (cookie = '') =>
      fetch(`${away}/api/rooms`, {
        method: 'POST',
        headers: { ...json, cookie },
        body: '{"gameId":"zero-dignite"}',
      });
    const entrer = (motDePasse: string, ip = '203.0.113.7') =>
      fetch(`${away}/api/hote-distance`, {
        method: 'POST',
        headers: { ...json, 'cf-connecting-ip': ip },
        body: JSON.stringify({ motDePasse }),
      });
    // Sans mot de passe choisi, un mot de passe vide n’ouvre rien.
    expect((await entrer('')).status).toBe(401);
    const login = await fetch(`${home}/api/admin/login`, {
      method: 'POST',
      headers: json,
      body: JSON.stringify({ password: 'mot-de-passe-de-test' }),
    });
    const admin = login.headers.get('set-cookie')!.split(';')[0]!;
    const regler = (corps: object) =>
      fetch(`${home}/api/admin/tunnel/hote`, {
        method: 'PUT',
        headers: { ...json, cookie: admin },
        body: JSON.stringify(corps),
      });
    expect((await regler({ motDePasse: 'court' })).status).toBe(400);
    expect(await (await regler({ motDePasse: 'soirée-du-31', permanent: true })).json()).toEqual({
      motDePasse: true,
      permanent: true,
    });
    expect((await creer()).status).toBe(401);
    // Le mot de passe de l’administration n’est pas celui de l’hôte.
    expect((await entrer('mot-de-passe-de-test')).status).toBe(401);
    const admis = await entrer('soirée-du-31');
    expect(admis.status).toBe(200);
    expect(admis.headers.get('set-cookie')).toMatch(/HttpOnly; Secure; SameSite=Strict/);
    const cookie = admis.headers.get('set-cookie')!.split(';')[0]!;
    expect((await creer(cookie)).status).toBe(201);
    for (const p of ['/api/admin/session', '/api/store', '/api/admin/tunnel/hote'])
      expect((await fetch(away + p, { headers: { cookie } })).status, p).toBe(403);
    // Cinq essais par adresse, puis plus rien, même avec le bon.
    for (let i = 0; i < 5; i++) await entrer('devine', '203.0.113.9');
    expect((await entrer('soirée-du-31', '203.0.113.9')).status).toBe(429);
    // Changer ou retirer le mot de passe oublie les appareils déjà admis.
    expect(await (await regler({ motDePasse: '' })).json()).toEqual({ motDePasse: false, permanent: true });
    expect((await creer(cookie)).status).toBe(403);
  });

  it('distingue les visiteurs par l’adresse que donne Cloudflare', async () => {
    const { away } = await open();
    const look = (ip: string) => fetch(`${away}/api/rooms/9999`, { headers: { 'cf-connecting-ip': ip } });
    for (let i = 0; i < 60; i++) await look('203.0.113.7');
    expect((await look('203.0.113.7')).status).toBe(429);
    expect((await look('203.0.113.8')).status).toBe(200);
  });
});

describe('adresse fixe', () => {
  it('l’administrateur télécharge un zip à déposer, avec le programme et sa clé', async () => {
    const server = await createServer({ config: testConfig(), logger: silent, sweepEveryMs: 0 });
    const home = `http://127.0.0.1:${await server.listen(0, '127.0.0.1')}`;
    const adresse = `${home}/api/admin/tunnel/adresse-fixe.zip`;
    expect((await fetch(adresse)).status).toBe(401);
    const login = await fetch(`${home}/api/admin/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ password: 'mot-de-passe-de-test' }),
    });
    const res = await fetch(adresse, { headers: { cookie: login.headers.get('set-cookie')!.split(';')[0]! } });
    expect(res.headers.get('cache-control')).toBe('no-store');
    const dir = mkdtempSync(path.join(tmpdir(), 'zip-'));
    const fichier = path.join(dir, 'a.zip');
    writeFileSync(fichier, Buffer.from(await res.arrayBuffer()));
    const liste = readFileSync(fichier).toString('latin1');
    expect(liste).toContain('_worker.js');
    expect(liste).toContain('index.html');
    await server.close();
  });

  const FIXE = 'https://ma-soiree.pages.dev';
  type Worker = { fetch: (r: Request, env: unknown) => Promise<Response> };

  /** Le vrai programme, exécuté ici avec un faux espace KV. */
  async function installer(source: string) {
    const kv = new Map<string, string>();
    const env = {
      ADRESSE: { get: async (k: string) => kv.get(k) ?? null, put: async (k: string, v: string) => void kv.set(k, v) },
    };
    const code = (await import(/* @vite-ignore */ `data:text/javascript,${encodeURIComponent(source)}`)) as {
      default: Worker;
    };
    return {
      kv,
      env,
      appel: (url: string, init?: RequestInit, e: unknown = env) => code.default.fetch(new Request(url, init), e),
    };
  }

  function service(appel: () => typeof fetch) {
    return new TunnelService({
      propagationMs: 0,
      relanceMs: 20,
      stabiliteMs: 30,
      main: createHttp(),
      kv: memoryKv(),
      logger: silent,
      roomCount: () => 1,
      command: fakeTool('ok').command,
      reachable: async () => undefined,
      fetch: (...a) => appel()(...a),
    });
  }

  it('annonce le tunnel au Worker, l’utilise pour inviter, puis le retire', async () => {
    let appel: typeof fetch = fetch;
    const tunnel = service(() => appel);
    const w = await installer(tunnel.worker());
    expect(tunnel.worker()).toBe(tunnel.worker());
    appel = ((url: string, init: RequestInit) => {
      if (url === `${FIXE}/api/health`) return Promise.resolve(Response.json({ ok: true }));
      const { signal: _s, redirect: _r, ...reste } = init;
      return w.appel(url, reste);
    }) as typeof fetch;
    expect((await tunnel.setFixed(`${FIXE}/`)).ok).toBe(true);
    expect(tunnel.view().fixed).toEqual({ url: FIXE, error: null, ready: false });
    tunnel.setAllowed(true);
    await tunnel.start();
    await vi.waitFor(() => expect(tunnel.view().state).toBe('on'), 5000);
    await vi.waitFor(() => expect(tunnel.view().url).toBe(FIXE), 5000);
    expect(w.kv.get('tunnel')).toBe(URL_TEST);
    tunnel.stop();
    await vi.waitFor(() => expect(w.kv.get('tunnel')).toBe(''));
    expect((await w.appel(`${FIXE}/invite/1234`)).status).toBe(503);
  });

  it('garde l’adresse temporaire si l’adresse fixe est en panne, et dit pourquoi', async () => {
    const tunnel = service(() => async () => new Response('Hello World!'));
    for (const faux of [
      'https://pirate.fr',
      'http://a.pages.dev',
      'https://pages.dev',
      'https://a.pages.dev.pirate.fr',
    ]) {
      expect((await tunnel.setFixed(faux)).ok, faux).toBe(false);
    }
    expect(ADRESSE_FIXE.test('https://partyhub.compte.workers.dev')).toBe(true);
    await tunnel.setFixed(FIXE);
    expect(tunnel.view().fixed!.error).toMatch(/Téléchargez/);
    tunnel.worker();
    await tunnel.setFixed(FIXE);
    expect(tunnel.view().fixed!.error).toMatch(/ne répond pas|ne contient pas/);
    tunnel.setAllowed(true);
    await tunnel.start();
    await vi.waitFor(() => expect(tunnel.view().state).toBe('on'), 5000);
    expect(tunnel.view().url).toBe(URL_TEST);
    await tunnel.setFixed('');
    expect(tunnel.view().fixed).toBeNull();
    tunnel.stop();
  });

  it('montre tout de suite l’adresse temporaire, puis la fixe dès qu’elle mène au serveur', async () => {
    let suit = false;
    const tunnel = service(
      () => (async (url: string) => Response.json({ ok: suit || !url.endsWith('/api/health') })) as typeof fetch,
    );
    tunnel.worker();
    await tunnel.setFixed(FIXE);
    expect(tunnel.view().fixed!.error).toBeNull();
    tunnel.setAllowed(true);
    await tunnel.start();
    await vi.waitFor(() => expect(tunnel.view().state).toBe('on'), 5000);
    expect(tunnel.view().url).toBe(URL_TEST);
    // Même une bonne réponse immédiate ne suffit pas : les téléphones passent par d’autres serveurs de Cloudflare.
    await vi.waitFor(() => expect(tunnel.view().fixed!.error).toMatch(/tarde/));
    expect(tunnel.publiques()).toEqual([URL_TEST]);
    // Elle n’est pas condamnée pour la soirée : on insiste.
    suit = true;
    await vi.waitFor(() => expect(tunnel.view().url).toBe(FIXE), 5000);
    expect(tunnel.view().fixed!.error).toBeNull();
    expect(tunnel.publiques()).toEqual([FIXE, URL_TEST]);
    tunnel.stop();
  });

  it('rouvre l’accès quand Cloudflare a perdu l’adresse, mais pas pour un simple filtre de la maison', async () => {
    let tunnelDit: number | 'coupé' = 200;
    let fixeDit = 200;
    const tunnel = service(
      () =>
        (async (url: string) => {
          if (url.startsWith(FIXE)) return Response.json({ ok: fixeDit === 200 }, { status: fixeDit });
          if (tunnelDit === 'coupé') throw new Error('introuvable');
          return new Response('', { status: tunnelDit });
        }) as typeof fetch,
    );
    tunnel.worker();
    await tunnel.setFixed(FIXE);
    tunnel.setAllowed(true);
    await tunnel.start();
    await vi.waitFor(() => expect(tunnel.view().fixed!.ready).toBe(true), 5000);
    tunnelDit = 'coupé';
    for (let i = 0; i < 4; i++) await tunnel.controler();
    expect(tunnel.view().state).toBe('on');
    // L’adresse fixe ne mène plus ici : l’adresse temporaire reprend la main pendant qu’on la relance.
    tunnelDit = 200;
    fixeDit = 503;
    await tunnel.controler();
    expect(tunnel.view().url).toBe(FIXE);
    await tunnel.controler();
    expect(tunnel.view()).toMatchObject({ state: 'on', url: URL_TEST });
    tunnelDit = 530;
    await tunnel.controler();
    expect(tunnel.view().state).toBe('on');
    await tunnel.controler();
    expect(tunnel.view().state).toBe('starting');
    await vi.waitFor(() => expect(tunnel.view().state).toBe('on'), 5000);
    tunnel.stop();
  });

  it('le Worker refuse une mauvaise clé et une adresse étrangère, et signale la liaison oubliée', async () => {
    const w = await installer(workerSource('bonne'));
    const put = (cle: string, adresse: string, env?: unknown) =>
      w.appel(
        `${FIXE}/__partyhub/adresse`,
        { method: 'PUT', headers: { authorization: `Bearer ${cle}` }, body: JSON.stringify({ adresse }) },
        env,
      );
    expect((await put('mauvaise', URL_TEST)).status).toBe(403);
    expect((await put('bonne', 'https://pirate.fr')).status).toBe(400);
    expect((await put('bonne', URL_TEST, {})).status).toBe(500);
    expect((await put('bonne', URL_TEST)).status).toBe(200);
    expect(w.kv.get('tunnel')).toBe(URL_TEST);
  });

  it('le visiteur annoncé n’est cru qu’avec la clé, et l’administration reste fermée', async () => {
    const server = await createServer({
      config: testConfig(),
      logger: silent,
      tunnelReachable: async () => undefined,
      sweepEveryMs: 0,
    });
    await server.listen(0, '127.0.0.1');
    const entree = await openGateway(server.httpServer, () => 'bonne');
    const look = (cle: string, ip: string) =>
      fetch(`http://127.0.0.1:${entree.port}/api/rooms/9999`, {
        headers: { 'cf-connecting-ip': '203.0.113.1', 'x-partyhub-cle': cle, 'x-partyhub-visiteur': ip },
      });
    // Sans la bonne clé, changer d’adresse annoncée ne contourne pas la limite.
    for (let i = 0; i < 60; i++) await look('fausse', `198.51.100.${i}`);
    expect((await look('fausse', '198.51.100.99')).status).toBe(429);
    expect((await look('bonne', '198.51.100.99')).status).toBe(200);
    const admin = await fetch(`http://127.0.0.1:${entree.port}/api/admin/tunnel/adresse-fixe.zip`, {
      headers: { 'x-partyhub-cle': 'bonne', 'x-partyhub-visiteur': '127.0.0.1' },
    });
    expect(admin.status).toBe(403);
    entree.close();
    await server.close();
  });

  it('salles ouvertes : visibles à la maison, et de loin seulement pour qui a déjà joué ici', async () => {
    const server = await createServer({
      config: testConfig(),
      logger: silent,
      tunnelReachable: async () => undefined,
      sweepEveryMs: 0,
    });
    const port = await server.listen(0, '127.0.0.1');
    const entree = await openGateway(server.httpServer, () => null);
    const creer = async (practice = false) =>
      (await (
        await fetch(`http://127.0.0.1:${port}/api/rooms`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ gameId: 'karaoke', practice }),
        })
      ).json()) as { code: string };
    const voir = async (p: number, jeton?: string) => {
      const res = await fetch(`http://127.0.0.1:${p}/api/salles-ouvertes`, {
        headers: jeton ? { 'x-place': jeton } : {},
      });
      return ((await res.json()) as { salles: { code: string }[] }).salles.map((s) => s.code);
    };
    const ancienne = await creer();
    const salle = server.manager.getByCode(ancienne.code)!;
    const place = salle.join('Léa', undefined, 's1');
    const exclu = salle.join('Max', undefined, 's2');
    if (!place.ok || !exclu.ok) throw new Error('entrée refusée');
    salle.kick(exclu.playerId);
    server.manager.close(salle, 'closed');
    await creer(true);
    const suivante = await creer();

    expect(await voir(port)).toEqual([suivante.code]);
    expect(await voir(entree.port)).toEqual([]);
    expect(await voir(entree.port, 'inventé')).toEqual([]);
    expect(await voir(entree.port, exclu.token)).toEqual([]);
    expect(await voir(entree.port, place.token)).toEqual([suivante.code]);
    entree.close();
    await server.close();
  });
});

it('l’image contient l’outil officiel, à une version fixée, et ses certificats', () => {
  const root = path.resolve(import.meta.dirname, '../../../..');
  const docker = readFileSync(path.join(root, 'Dockerfile'), 'utf8');
  expect(docker).toMatch(/FROM cloudflare\/cloudflared:\d{4}\.\d+\.\d+ AS cloudflared/);
  expect(docker).toContain('/etc/ssl/certs/cloudflared-ca.crt');
  expect(existsSync(path.join(root, 'compose.yaml'))).toBe(true);
});
