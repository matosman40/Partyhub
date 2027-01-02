import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { SCENARIOS_PAR_PROFIL, type JeuCree } from '@partyhub/shared';
import { createServer, type PartyServer } from '../server.js';
import { createLogger } from '../logger.js';
import { resolveGame } from '../games-registry.js';

/** Jeux créés par les joueurs : chacun les siens, publication figée, export et import. */
let server: PartyServer;
let base: string;

beforeAll(async () => {
  server = await createServer({
    config: {
      port: 0,
      host: '127.0.0.1',
      dataDir: '/tmp/partyhub-tests',
      dbFile: ':memory:',
      staticDir: '/nonexistent',
      adminPassword: 'test-password-123',
      logLevel: 'silent',
      secureCookies: false,
    },
    logger: createLogger('silent', true),
    sweepEveryMs: 0,
  });
  base = `http://127.0.0.1:${await server.listen(0, '127.0.0.1')}`;
});
afterAll(() => server.close());

async function appel<T = JeuCree & { error?: string; jeux: JeuCree[] }>(
  chemin: string,
  jeton?: string,
  method = 'GET',
  corps?: unknown,
): Promise<{ status: number; body: T }> {
  const res = await fetch(`${base}${chemin}`, {
    method,
    headers: { 'content-type': 'application/json', ...(jeton ? { authorization: `Bearer ${jeton}` } : {}) },
    ...(corps === undefined ? {} : { body: JSON.stringify(corps) }),
  });
  return { status: res.status, body: (await res.json()) as T };
}
const JEUX = '/api/profiles/me/jeux';
async function profil(): Promise<string> {
  const r = await appel<{ token: string }>('/api/profiles/register', undefined, 'POST', {
    username: `j${randomUUID().slice(0, 8)}`,
    password: 'motdepasse1',
    displayName: `J${randomUUID().slice(0, 6)}`,
  });
  expect(r.status).toBeLessThan(300);
  return r.body.token;
}
const jeu = (nom: string, etapes: object[] = [{ id: 'a', type: 'annonce', texte: 'Bonjour' }]) => ({
  v: 1,
  nom,
  etapes,
});
const auCatalogue = async (nom: string) => {
  const r = await appel<{ games: Array<{ id: string; name: string; origin: string; description: string }> }>(
    '/api/catalog',
  );
  return r.body.games.find((g) => g.name === nom);
};

describe('Jeux créés par les joueurs', () => {
  it('demande un profil', async () => {
    expect((await appel(JEUX)).status).toBe(401);
    expect((await appel(JEUX, undefined, 'POST', jeu('x'))).status).toBe(401);
  });

  it('un brouillon se joue à l’essai, puis se publie ; la version publiée ne bouge plus seule', async () => {
    const lea = await profil();
    const { status, body } = await appel(JEUX, lea, 'POST', jeu('Mon jeu A'));
    expect(status).toBe(201);
    expect(body).toMatchObject({ publie: null, version: 0, aPublier: true, essai: `${body.id}-essai` });
    expect(await auCatalogue('Mon jeu A')).toBeUndefined();
    const salle = await appel('/api/rooms', undefined, 'POST', { gameId: body.essai, practice: true });
    expect(salle.status).toBeLessThan(300);

    const publie = await appel(`${JEUX}/${body.id}/publier`, lea, 'POST', {});
    expect(publie.body).toMatchObject({ publie: body.id, version: 1, aPublier: false });
    expect(await auCatalogue('Mon jeu A')).toMatchObject({ id: body.id, origin: 'player' });
    expect((await auCatalogue('Mon jeu A'))!.description).toContain('Créé par J');

    const modifie = await appel(`${JEUX}/${body.id}`, lea, 'PUT', jeu('Mon jeu B'));
    expect(modifie.body).toMatchObject({ aPublier: true });
    expect(await auCatalogue('Mon jeu A')).toBeDefined();
    expect(await auCatalogue('Mon jeu B')).toBeUndefined();

    await appel(`${JEUX}/${body.id}/retirer`, lea, 'POST', {});
    expect(await auCatalogue('Mon jeu A')).toBeUndefined();
  });

  it('garde un jeu inachevé sans pouvoir le publier', async () => {
    const lea = await profil();
    const { body } = await appel(JEUX, lea, 'POST', jeu('', []));
    expect(body.essai).toBeNull();
    const r = await appel(`${JEUX}/${body.id}/publier`, lea, 'POST', {});
    expect(r.status).toBe(400);
    expect(r.body.error).toBeTruthy();
  });

  it('le jeu d’un autre profil n’existe pas : ni lu, ni modifié, ni exporté, ni supprimé', async () => {
    const lea = await profil();
    const tom = await profil();
    const { body } = await appel(JEUX, lea, 'POST', jeu('Secret'));
    const un = `${JEUX}/${body.id}`;
    for (const [chemin, methode, corps] of [
      [un, 'GET', undefined],
      [un, 'PUT', jeu('Volé')],
      [un, 'DELETE', undefined],
      [`${un}/export`, 'GET', undefined],
      [`${un}/publier`, 'POST', {}],
      [`${un}/dupliquer`, 'POST', {}],
    ] as const)
      expect((await appel(chemin, tom, methode, corps)).status, `${methode} ${chemin}`).toBe(404);
    expect((await appel(JEUX, tom)).body.jeux).toEqual([]);
    expect((await appel(un, lea)).body.jeu.nom).toBe('Secret');
  });

  it('s’exporte sans rien dire de son auteur, et s’importe chez un autre en copie indépendante', async () => {
    const lea = await profil();
    const tom = await profil();
    const { body } = await appel(JEUX, lea, 'POST', jeu('À partager'));
    const fichier = (await appel<Record<string, unknown>>(`${JEUX}/${body.id}/export`, lea)).body;
    expect(Object.keys(fichier).sort()).toEqual(['format', 'jeu', 'version']);
    const copie = await appel(`${JEUX}/import`, tom, 'POST', fichier);
    expect(copie.status).toBe(201);
    expect(copie.body.id).not.toBe(body.id);
    await appel(`${JEUX}/${copie.body.id}`, tom, 'PUT', jeu('Changé'));
    expect((await appel(`${JEUX}/${body.id}`, lea)).body.jeu.nom).toBe('À partager');
    for (const faux of [{}, { ...fichier, format: 'autre' }, { ...fichier, jeu: { ...jeu('x'), code: 'x' } }])
      expect((await appel(`${JEUX}/import`, tom, 'POST', faux)).status).toBe(400);
  });

  it('refuse un jeu trop gros, et un jeu de trop', async () => {
    const lea = await profil();
    const gros = jeu(
      'Gros',
      Array.from({ length: 5 }, (_, i) => ({
        id: `e${i}`,
        type: 'gage',
        gages: Array.from({ length: 80 }, () => 'x'.repeat(190)),
      })),
    );
    expect((await appel(JEUX, lea, 'POST', gros)).status).toBe(413);
    for (let i = 0; i < SCENARIOS_PAR_PROFIL; i++)
      expect((await appel(JEUX, lea, 'POST', jeu(`n${i}`))).status).toBe(201);
    expect((await appel(JEUX, lea, 'POST', jeu('trop'))).status).toBe(409);
  });

  it('disparaît avec son jeu, ou avec le profil', async () => {
    const lea = await profil();
    const a = (await appel(JEUX, lea, 'POST', jeu('Un'))).body.id;
    const b = (await appel(JEUX, lea, 'POST', jeu('Deux'))).body.id;
    await appel(`${JEUX}/${b}/publier`, lea, 'POST', {});
    await appel(`${JEUX}/${a}`, lea, 'DELETE');
    expect(resolveGame(`${a}-essai`)).toBeUndefined();
    expect(resolveGame(b)).toBeDefined();
    await appel('/api/profiles/me', lea, 'DELETE');
    expect(resolveGame(b)).toBeUndefined();
  });
});
