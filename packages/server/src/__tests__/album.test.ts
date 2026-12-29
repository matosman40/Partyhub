import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Store } from '../db/store.js';
import { ALBUM_JOURS, AlbumService, mediasDans, PAR_PARTIE } from '../profiles/album.js';
import { ProfileService } from '../profiles/service.js';

/** Album de la soirée : rien sans l’accord du joueur, et tout s’efface. */
let dir: string;
let store: Store;
let now: number;
let album: AlbumService;
let profils: ProfileService;
const PHOTO = `data:image/jpeg;base64,${Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(400, 7)]).toString('base64')}`;
const SON = `data:audio/ogg;codecs=opus;base64,${Buffer.concat([Buffer.from('OggS'), Buffer.alloc(400, 1)]).toString('base64')}`;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ph-album-'));
  store = new Store(path.join(dir, 'partyhub.db'));
  now = Date.parse('2026-12-31T21:00:00Z');
  album = new AlbumService(store, dir, () => now);
  profils = new ProfileService(store, () => now);
});
afterEach(() => {
  store.close();
  fs.rmSync(dir, { recursive: true, force: true });
});
const fichiers = () => (fs.existsSync(path.join(dir, 'album')) ? fs.readdirSync(path.join(dir, 'album')) : []);
async function joueur(displayName: string, accord: boolean) {
  const { profile } = await profils.register({ displayName });
  if (accord) profils.update(profile.id, { album: true });
  return profile.id;
}
const finir = (id: string, ...ids: string[]) =>
  album.terminer({
    id,
    gameId: 'bruitages',
    jeu: 'Bruits de bouche',
    joueurs: ids.map((profileId, i) => ({ profileId, name: `J${i}`, rank: i + 1, points: 100 - i })),
  });

describe('album de la soirée', () => {
  it('repère les photos et les sons d’une action, et rien d’autre', () => {
    expect(mediasDans({ n: 1, son: SON })).toHaveLength(1);
    expect(mediasDans({ lot: { a: PHOTO, b: SON } })).toHaveLength(2);
    expect(mediasDans({ texte: 'data:text/html;base64,AAAA', n: null })).toEqual([]);
  });

  it('ne garde rien si l’album est fermé, ou sans l’accord du joueur', async () => {
    const [oui, non] = [await joueur('Oui', true), await joueur('Non', false)];
    const capter = (profileId: string | null) => album.capter({ partieId: 'p1', profileId, payload: { image: PHOTO } });
    expect(album.on).toBe(false);
    expect(capter(oui)).toBe(0);
    album.setOn(true);
    expect([capter(non), capter(null), capter(oui)]).toEqual([0, 0, 1]);
    expect(fichiers()).toHaveLength(1);
  });

  it('refuse un fichier déguisé en image, et limite chaque joueur', async () => {
    album.setOn(true);
    const id = await joueur('Zoé', true);
    const svg = `data:image/svg;base64,${Buffer.from(`<svg onload="x()">${' '.repeat(300)}</svg>`).toString('base64')}`;
    expect(album.capter({ partieId: 'p1', profileId: id, payload: { image: svg } })).toBe(0);
    for (let i = 0; i < PAR_PARTIE + 3; i++) album.capter({ partieId: 'p1', profileId: id, payload: { son: SON } });
    expect(fichiers()).toHaveLength(PAR_PARTIE);
  });

  it('montre la partie à ses joueurs, avec qui et les souvenirs, et à personne d’autre', async () => {
    album.setOn(true);
    const [a, b, c] = [await joueur('A', true), await joueur('B', false), await joueur('C', true)];
    album.capter({ partieId: 'p1', profileId: a, payload: { image: PHOTO } });
    finir('p1', a, b);
    finir('p1', a, b);
    const [vue] = album.historique(b);
    expect(album.historique(b)).toHaveLength(1);
    expect(vue!.joueurs.map((j) => [j.name, j.rank, j.moi])).toEqual([
      ['J0', 1, false],
      ['J1', 2, true],
    ]);
    expect(vue!.souvenirs).toMatchObject([{ genre: 'image', auteur: 'J0', moi: false }]);
    expect(album.contenu(vue!.souvenirs[0]!.id)!.mime).toBe('image/jpeg');
    expect(album.historique(c)).toEqual([]);
    // On n’efface que les siens.
    expect(album.supprimer(b, vue!.souvenirs[0]!.id)).toBe(0);
    expect(album.supprimer(a)).toBe(1);
    expect(fichiers()).toEqual([]);
  });

  it('un profil supprimé emporte ses souvenirs et son nom', async () => {
    album.setOn(true);
    const [a, b] = [await joueur('A', true), await joueur('B', false)];
    album.capter({ partieId: 'p1', profileId: a, payload: { image: PHOTO } });
    finir('p1', a, b);
    album.oublier(a);
    profils.delete(a);
    expect(album.historique(b)[0]!.joueurs[0]!.name).toBe('Ancien joueur');
    expect(fichiers()).toEqual([]);
  });

  it('s’efface tout seul : trente jours, parties abandonnées, place sur le disque', async () => {
    album.setOn(true);
    const a = await joueur('A', true);
    const photo = (partieId: string) => album.capter({ partieId, profileId: a, payload: { image: PHOTO } });
    photo('finie');
    finir('finie', a);
    photo('abandonnée');
    now += 2 * 86_400_000;
    expect(album.purger()).toBe(1);
    photo('suivante');
    finir('suivante', a);
    expect(album.purger(500)).toBe(1);
    expect(album.historique(a).map((p) => p.souvenirs.length)).toEqual([1, 0]);
    now += (ALBUM_JOURS + 1) * 86_400_000;
    album.purger();
    expect(album.etat()).toEqual({ on: true, souvenirs: 0, octets: 0 });
    // L’historique, lui, reste.
    expect(album.historique(a)).toHaveLength(2);
  });
});
