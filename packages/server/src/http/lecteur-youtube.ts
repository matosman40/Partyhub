/**
 * Page qui porte le lecteur YouTube, servie par l’adresse publique de PartyHub (Cloudflare).
 *
 * YouTube interdit les vraies chansons sur une page ouverte par une adresse IP (erreur 150, « vidéo indisponible ») :
 * c’est le cas de la TV à la maison, en https://192.168.x.x. La TV affiche donc cette page, qui a un vrai nom de
 * domaine, dans un cadre. Elle ne fait que passer les messages entre la TV et le lecteur : ni salle, ni compte, ni clé.
 */
export const PAGE_LECTEUR = `<!doctype html><html lang="fr"><meta charset="utf-8"><title>Lecteur</title>
<style>html,body{margin:0;height:100%;overflow:hidden;background:#000}iframe{position:absolute;inset:0;width:100%;height:100%;border:0}</style>
<script src="/lecteur-youtube.js" defer></script></html>`;

export const SCRIPT_LECTEUR = `(function () {
  'use strict';
  var SITE = 'https://www.youtube-nocookie.com';
  var q = new URLSearchParams(location.search);
  var v = q.get('v') || '';
  if (!/^[A-Za-z0-9_-]{11}$/.test(v) || window.parent === window) return;
  var p = new URLSearchParams({
    autoplay: '1', mute: q.get('m') === '1' ? '1' : '0', start: String(parseInt(q.get('d') || '0', 10) || 0),
    controls: '0', disablekb: '1', fs: '0', rel: '0', playsinline: '1', iv_load_policy: '3', enablejsapi: '1',
    hl: 'fr', origin: location.origin
  });
  var cadre = document.createElement('iframe');
  cadre.title = 'Vidéo YouTube';
  cadre.allow = 'autoplay; encrypted-media; picture-in-picture';
  cadre.referrerPolicy = 'strict-origin-when-cross-origin';
  cadre.src = SITE + '/embed/' + v + '?' + p;
  addEventListener('message', function (e) {
    if (typeof e.data !== 'string') return;
    if (e.source === cadre.contentWindow && e.origin === SITE) window.parent.postMessage(e.data, '*');
    else if (e.source === window.parent) cadre.contentWindow.postMessage(e.data, SITE);
  });
  document.body.appendChild(cadre);
  window.parent.postMessage('{"event":"relais"}', '*');
})();
`;

export const CSP_LECTEUR =
  "default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; frame-src https://www.youtube-nocookie.com; " +
  // La TV peut avoir n’importe quelle adresse locale.
  "base-uri 'none'; form-action 'none'; frame-ancestors *";
