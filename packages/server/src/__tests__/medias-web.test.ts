import { existsSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { createMediasWeb, fichierKlipy } from '../medias-web.js';

const PHOTO = { gif: 'cat fail', photo: 'grumpy cat' };

/** Internet de démonstration : une réponse par site, et la liste des adresses appelées. */
function bench(cles: Record<string, string>, sites: Record<string, (url: URL, init?: RequestInit) => Response>) {
  const appels: string[] = [];
  const fetchFn = (async (adresse: string, init?: RequestInit) => {
    const url = new URL(adresse);
    appels.push(adresse);
    const site = sites[url.hostname];
    if (!site) throw new Error('injoignable');
    return site(url, init);
  }) as unknown as typeof fetch;
  const dossier = path.join(mkdtempSync(path.join(tmpdir(), 'medias-')), 'voix');
  return {
    appels,
    dossier,
    web: createMediasWeb({ cle: (env) => cles[env] ?? '', dossier, fetchFn, random: () => 0 }),
  };
}
const json = (x: unknown, status = 200) => new Response(JSON.stringify(x), { status });
const fichier = (type: string, taille = 900) =>
  new Response(Buffer.alloc(taille, 1), { headers: { 'content-type': type } });
const GIF = {
  title: 'Chat',
  file: {
    hd: { gif: { url: 'https://static.klipy.com/a/hd.gif' }, mp4: { url: 'https://static.klipy.com/a/hd.mp4' } },
    md: { gif: { url: 'https://static.klipy.com/a/md.gif' }, mp4: { url: 'https://static.klipy.com/a/md.mp4' } },
  },
};

describe('Contenus d’internet pour les jeux', () => {
  it('préfère la vidéo légère d’un GIF, et refuse un autre site', () => {
    expect(fichierKlipy(GIF)).toBe('https://static.klipy.com/a/md.mp4');
    expect(fichierKlipy({ url: 'https://pirate.example/x.mp4' })).toBeNull();
    expect(fichierKlipy({ url: 'http://static.klipy.com/x.mp4' })).toBeNull();
    expect(fichierKlipy(undefined)).toBeNull();
  });
  it('sert un GIF sous un identifiant, sans jamais montrer la clé', async () => {
    const { web, appels } = bench(
      { KLIPY_API_KEY: 'secret-1' },
      {
        'api.klipy.com': () => json({ result: true, data: { data: [GIF] } }),
        'static.klipy.com': () => fichier('video/mp4'),
      },
    );
    const image = (await web.image(PHOTO))!;
    expect(image).toMatchObject({ video: true, source: 'KLIPY' });
    expect(image.id).toMatch(/^[a-f0-9]{24}$/);
    expect((await web.contenu(image.id))!.type).toBe('video/mp4');
    // La même recherche ne repart pas, et un identifiant inventé ne déclenche rien.
    await web.gif('cat fail');
    expect(await web.contenu('a'.repeat(24))).toBeNull();
    expect(appels.filter((u) => u.includes('api.klipy.com'))).toHaveLength(1);
  });
  it('sans clé, prend une photo et un son libres ; les GIF et les films restent absents', async () => {
    const { web } = bench(
      {},
      {
        'api.openverse.org': (url) =>
          url.pathname.endsWith('/thumb/')
            ? fichier('image/jpeg')
            : url.pathname.includes('/audio/')
              ? json({ results: [{ url: 'https://cdn.freesound.org/x.mp3', duration: 3000 }] })
              : json({ results: [{ thumbnail: 'https://api.openverse.org/v1/images/1/thumb/' }] }),
        'cdn.freesound.org': () => fichier('audio/mpeg'),
      },
    );
    expect(await web.image(PHOTO)).toMatchObject({ video: false, source: 'Openverse' });
    expect(await web.son('snoring')).toMatchObject({ source: 'Openverse' });
    expect(await web.gif('bravo')).toBeNull();
    expect(await web.film()).toBeNull();
  });
  it('passe à la photo libre si la clé Klipy est refusée, et renonce sans internet', async () => {
    const libre = {
      'api.openverse.org': (url: URL) =>
        url.pathname.endsWith('/thumb/')
          ? fichier('image/jpeg')
          : json({ results: [{ thumbnail: 'https://api.openverse.org/v1/images/1/thumb/' }] }),
    };
    const refuse = bench({ KLIPY_API_KEY: 'x' }, { ...libre, 'api.klipy.com': () => json({}, 401) });
    expect(await refuse.web.image(PHOTO)).toMatchObject({ source: 'Openverse' });
    expect(await bench({ KLIPY_API_KEY: 'x', TMDB_API_KEY: 'y' }, {}).web.image(PHOTO)).toBeNull();
    expect(await bench({ TMDB_API_KEY: 'y' }, {}).web.film()).toBeNull();
  });
  it('n’accepte ni page web ni fichier vide à la place d’une image', async () => {
    const { web } = bench(
      { KLIPY_API_KEY: 'x' },
      { 'api.klipy.com': () => json({ data: { data: [GIF] } }), 'static.klipy.com': () => fichier('text/html') },
    );
    expect(await web.gif('bravo')).toBeNull();
  });
  it('choisit un film avec un vrai résumé français, avec les deux sortes de clé', async () => {
    const bon = {
      title: 'Les Tondeuses de l’enfer',
      overview: 'Un jardinier découvre '.padEnd(120, 'x'),
      backdrop_path: '/abc.jpg',
      release_date: '1987-01-01',
    };
    for (const [cle, entete] of [
      ['courte', null],
      ['e'.repeat(120), `Bearer ${'e'.repeat(120)}`],
    ] as const) {
      let recu: string | null = null;
      const { web, appels } = bench(
        { TMDB_API_KEY: cle },
        {
          'api.themoviedb.org': (_url, init) => {
            recu = (init?.headers as Record<string, string>).Authorization ?? null;
            return json({ results: [{ title: 'Vide', overview: '' }, bon] });
          },
        },
      );
      expect(await web.film()).toMatchObject({ titre: bon.title, annee: '1987', resume: bon.overview });
      expect(recu).toBe(entete);
      expect(appels[0]!.includes('api_key=courte')).toBe(entete === null);
    }
  });
  it('ne fait dire chaque phrase qu’une fois, et la garde même si la clé disparaît', async () => {
    const cles: Record<string, string> = { ELEVENLABS_API_KEY: 'x' };
    const { web, appels, dossier } = bench(cles, {
      'api.elevenlabs.io': (url) =>
        url.pathname === '/v1/voices'
          ? json({
              voices: [
                { voice_id: 'zoe', category: 'premade', labels: { gender: 'female' } },
                { voice_id: 'jean', category: 'premade', labels: { gender: 'male' } },
              ],
            })
          : fichier('audio/mpeg'),
    });
    await Promise.all([web.dire('Bonsoir'), web.dire('Bonsoir')]);
    expect(appels.filter((u) => u.includes('/text-to-speech/jean'))).toHaveLength(1);
    expect(existsSync(dossier)).toBe(true);
    cles.ELEVENLABS_API_KEY = '';
    expect((await web.dire('Bonsoir'))!.data.length).toBe(900);
    expect(await web.dire('Autre chose')).toBeNull();
  });
  it('explique en clair pourquoi une clé ne marche pas, sans la répéter', async () => {
    const essai = (reponse: () => Response) =>
      bench({ TMDB_API_KEY: 'secret-9' }, { 'api.themoviedb.org': reponse }).web.tester('tmdb');
    expect(await essai(() => json({}))).toMatchObject({ ok: true });
    expect((await essai(() => json({}, 401))).message).toContain('refusée');
    expect((await essai(() => json({}, 429))).message).toContain('Quota');
    expect((await essai(() => json({}, 500))).message).toContain('500');
    expect(JSON.stringify(await bench({ TMDB_API_KEY: 'secret-9' }, {}).web.tester('tmdb'))).not.toContain('secret-9');
    expect(await bench({}, {}).web.tester('klipy')).toEqual({ ok: false, message: 'Aucune clé enregistrée.' });
  });
});
