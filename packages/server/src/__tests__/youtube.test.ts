import { describe, expect, it } from 'vitest';
import { createYoutube, parseDuration } from '../youtube.js';

const reply = (status: number, body: unknown = {}) =>
  (async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;

describe('Accès YouTube du karaoké', () => {
  it('vérifie une vidéo sans clé', async () => {
    const yt = createYoutube(() => '', reply(200, { title: 'Chanson', author_name: 'Chaîne' }));
    expect(await yt.video('abcdefghijk')).toEqual({
      ok: true,
      value: { source: 'youtube', videoId: 'abcdefghijk', title: 'Chanson', channel: 'Chaîne', durationSec: null },
    });
  });
  it('signale une chaîne qui interdit la lecture ailleurs', async () => {
    expect(await createYoutube(() => '', reply(401)).video('abcdefghijk')).toMatchObject({
      ok: false,
      code: 'blocked',
    });
    expect(await createYoutube(() => '', reply(404)).video('abcdefghijk')).toMatchObject({
      ok: false,
      code: 'missing',
    });
  });
  it('ne cherche pas sans clé, et ne montre jamais la clé dans une erreur', async () => {
    expect(await createYoutube(() => '', reply(200)).search('abba')).toMatchObject({ ok: false, code: 'disabled' });
    const refused = await createYoutube(() => 'secret-123', reply(403)).search('abba');
    expect(JSON.stringify(refused)).not.toContain('secret-123');
  });
  it('ne cherche la même chanson qu’une fois, pour ménager le quota gratuit', async () => {
    let appels = 0;
    const item = { id: { videoId: 'abcdefghijk' }, snippet: { title: 'Mamma Mia karaoké', channelTitle: 'Chaîne' } };
    const fetchFn = (async () => {
      appels++;
      return new Response(JSON.stringify({ items: [item] }), { status: 200 });
    }) as unknown as typeof fetch;
    const yt = createYoutube(() => 'cle', fetchFn);
    const premier = await yt.search('ABBA Mamma Mia');
    expect(await yt.search(' abba mamma mia ')).toEqual(premier);
    expect(appels).toBe(1);
  });
  it('lit les durées', () => {
    expect(parseDuration('PT3M42S')).toBe(222);
    expect(parseDuration('P0D')).toBeNull();
  });
});
