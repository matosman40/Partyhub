/**
 * Programme à déposer dans un projet Cloudflare Pages gratuit, ou à coller dans un Worker. Il donne à PartyHub une
 * adresse fixe (`https://nom.pages.dev` ou `https://nom.compte.workers.dev`) : le tunnel, lui, change d’adresse à chaque ouverture, et PartyHub vient dire
 * laquelle est la bonne. Le programme transmet ensuite pages et temps réel, sans rien garder.
 *
 * Écrit en JavaScript simple, sans outil à installer : il fonctionne tel quel.
 */
const SOURCE = String.raw`// PartyHub : adresse fixe. Ce programme contient une clé : ne le publiez pas.
const CLE = '__CLE__';
const TUNNEL = /^https:\/\/[a-z0-9-]+\.trycloudflare\.com$/;

const json = (corps, status = 200) =>
  new Response(JSON.stringify(corps), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
  });

const attente = () =>
  new Response(
    '<!doctype html><html lang="fr"><meta charset="utf-8"><meta name="viewport" content="width=device-width">' +
      '<meta http-equiv="refresh" content="8"><title>PartyHub</title>' +
      '<body style="margin:0;min-height:100vh;display:grid;place-content:center;gap:1rem;padding:1.5rem;' +
      'box-sizing:border-box;text-align:center;background:#14122e;color:#fff;font:1.2rem system-ui">' +
      '<h1 style="color:#ffd23f;margin:0">La fête n’est pas ouverte</h1>' +
      '<p style="margin:0">Sur la TV : « Inviter des amis à distance ».<br>' +
      'Cette page réessaie toute seule. Après l’ouverture, comptez une minute.</p></body></html>',
    { status: 503, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } },
  );

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/__partyhub/adresse') {
      if (request.headers.get('authorization') !== 'Bearer ' + CLE) return json({ error: 'Clé refusée.' }, 403);
      if (!env.ADRESSE) return json({ error: 'Liaison ADRESSE absente.' }, 500);
      if (request.method === 'PUT') {
        const { adresse } = await request.json();
        if (adresse !== '' && !TUNNEL.test(adresse)) return json({ error: 'Adresse refusée.' }, 400);
        await env.ADRESSE.put('tunnel', adresse);
      }
      return json({ ok: true });
    }
    const adresse = env.ADRESSE ? await env.ADRESSE.get('tunnel') : null;
    if (!adresse || !TUNNEL.test(adresse)) return attente();
    const suite = new Request(adresse + url.pathname + url.search, request);
    // PartyHub reçoit la vraie adresse du visiteur, avec la clé qui prouve qu’elle vient d’ici.
    suite.headers.set('x-partyhub-visiteur', request.headers.get('cf-connecting-ip') || '');
    suite.headers.set('x-partyhub-cle', CLE);
    let reponse;
    try {
      reponse = await fetch(suite, { redirect: 'manual' });
    } catch {
      return attente();
    }
    // 530 : Cloudflare ne connaît plus ce tunnel. La nouvelle adresse arrive.
    return reponse.status === 530 ? attente() : reponse;
  },
};
`;

export const workerSource = (cle: string): string => SOURCE.replace('__CLE__', cle);
