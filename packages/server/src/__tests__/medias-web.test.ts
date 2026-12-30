import { existsSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { FAMILLES, TOUS_LES_BRUITS } from '@partyhub/games';
import { adresseSon, IMAGES_LIBRES, SONS_LIBRES } from '../medias-libres.js';
import { createMediasWeb, fichierKlipy } from '../medias-web.js';

const PHOTO = 'cat fail';
const COMMONS = {
  'commons.wikimedia.org': () => fichier('image/jpeg'),
  'upload.wikimedia.org': () => fichier('audio/mpeg'),
};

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
  it('propose une douzaine de GIF différents pour une recherche, sans les télécharger', async () => {
    const liste = Array.from({ length: 20 }, (_, i) => ({ md: { mp4: { url: `https://static.klipy.com/${i}.mp4` } } }));
    const { web, appels } = bench(
      { KLIPY_API_KEY: 'secret-1' },
      {
        'api.klipy.com': () => json({ data: { data: [liste[0], ...liste, { url: 'https://pirate.example/x.mp4' }] } }),
      },
    );
    const gifs = (await web.gifs('chat'))!;
    expect(gifs).toHaveLength(12);
    expect(new Set(gifs.map((g) => g.id)).size).toBe(12);
    expect(appels).toHaveLength(1);
    expect(JSON.stringify(gifs)).not.toContain('secret-1');
    expect(await bench({}, {}).web.gifs('chat')).toBeNull();
  });

  it('sans clé, prend une photo et un son libres ; les GIF et les films restent absents', async () => {
    const { web } = bench({}, COMMONS);
    const image = (await web.image(PHOTO))!;
    expect(IMAGES_LIBRES.map((x) => x.credit)).toContain(image.source);
    const son = (await web.son({ query: 'snoring', solution: 'un ronfleur' }))!;
    // La solution est celle du son réellement choisi, pas celle de la recherche.
    expect(SONS_LIBRES.map((x) => x.solution)).toContain(son.solution);
    expect(await web.gif('bravo')).toBeNull();
    expect(await web.film()).toBeNull();
  });
  it('parcourt toute la liste libre avant de se répéter', async () => {
    const { web } = bench({}, COMMONS);
    const ids = new Set<string>();
    for (let i = 0; i < IMAGES_LIBRES.length; i++) ids.add((await web.image(PHOTO))!.id);
    expect(ids.size).toBe(IMAGES_LIBRES.length);
  });
  it('passe à la photo libre si la clé Klipy est refusée, et renonce sans internet', async () => {
    const refuse = bench({ KLIPY_API_KEY: 'x' }, { ...COMMONS, 'api.klipy.com': () => json({}, 401) });
    expect(await refuse.web.image(PHOTO)).toMatchObject({ video: false });
    expect(await bench({ KLIPY_API_KEY: 'x', TMDB_API_KEY: 'y' }, {}).web.image(PHOTO)).toBeNull();
    expect(await bench({ TMDB_API_KEY: 'y' }, {}).web.film()).toBeNull();
  });
  it('donne le vrai bruit d’une image connue, avec ou sans clé, et rien d’autre', async () => {
    const { web } = bench({}, COMMONS);
    expect((await web.vraiBruit('Un coq'))!.type).toBe('audio/mpeg');
    expect(await web.vraiBruit('Une baleine')).toBeNull();
    expect(await web.vraiBruit('constructor')).toBeNull();
    for (const { bruit } of SONS_LIBRES) if (bruit) expect(TOUS_LES_BRUITS, bruit).toHaveProperty([bruit]);
    for (const noms of Object.values(FAMILLES)) for (const n of noms) expect(TOUS_LES_BRUITS, n).toHaveProperty([n]);
    expect(adresseSon('Toilet-flush.ogg')).toMatch(/transcoded\/.\/..\/Toilet-flush\.ogg\/Toilet-flush\.ogg\.mp3$/);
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
  it('fait dire un texte neuf dans la limite du jour, puis le sert comme un fichier', async () => {
    const { web, appels } = bench(
      { ELEVENLABS_API_KEY: 'x' },
      { 'api.elevenlabs.io': (url) => (url.pathname === '/v1/voices' ? json({ voices: [] }) : fichier('audio/mpeg')) },
    );
    const texte = (i: number) => `${i} `.padEnd(500, 'mot ');
    const id = (await web.voix(texte(0)))!;
    expect((await web.contenu(id))!.type).toBe('audio/mpeg');
    const suite = [];
    for (let i = 1; i < 14; i++) suite.push(await web.voix(texte(i)));
    expect(suite.filter(Boolean).length).toBeLessThan(11);
    // Un texte déjà dit reste gratuit, même budget épuisé.
    expect(await web.voix(texte(0))).toBe(id);
    expect(appels.filter((u) => u.includes('text-to-speech')).length).toBeLessThan(12);
    expect(await bench({}, {}).web.voix('Bonsoir')).toBeNull();
  });
  it('ne garde que des vedettes aux films vraiment vus', async () => {
    const films = [1, 2].map((i) => ({ title: `Film ${i}`, vote_count: 9000 }));
    const { web } = bench(
      { TMDB_API_KEY: 'x' },
      {
        'api.themoviedb.org': () =>
          json({
            results: [
              { name: 'Connue', gender: 1, profile_path: '/a.jpg', known_for: films },
              { name: 'Inconnu', known_for: [{ title: 'Rien', vote_count: 3 }] },
              { name: 'Interdit', adult: true, known_for: films },
            ],
          }),
      },
    );
    const v = await web.vedettes(9);
    expect(new Set(v.map((x) => x.nom))).toEqual(new Set(['Connue']));
    expect(v[0]).toMatchObject({ femme: true, films: ['Film 1', 'Film 2'] });
    expect(await bench({}, {}).web.vedettes(3)).toEqual([]);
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
