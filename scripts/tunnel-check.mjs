/**
 * Essai réel des invités à distance, dans l’image Docker : ouvre une adresse Cloudflare et l’appelle depuis internet.
 *   docker run --rm -v "$PWD/scripts/tunnel-check.mjs:/app/tunnel-check.mjs:ro" partyhub:ci node tunnel-check.mjs
 */
import { Resolver } from 'node:dns/promises';
import { createServer } from 'node:http';
import { setTimeout as sleep } from 'node:timers/promises';
import { isRemote } from './packages/server/dist/tunnel/gateway.js';
import { TunnelService } from './packages/server/dist/tunnel/service.js';

const main = createServer((req, res) =>
  res.end(JSON.stringify({ distance: isRemote(req), adresse: Boolean(req.headers['x-forwarded-for']) })),
);
const kv = new Map();
const logger = { info: console.log, warn: console.warn, error: console.error };
const tunnel = new TunnelService({
  main,
  kv: { getKv: (k) => kv.get(k), setKv: (k, v) => kv.set(k, v) },
  logger,
  roomCount: () => 1,
});
tunnel.setAllowed(true);
const started = await tunnel.start();
if (!started.ok) throw new Error(started.error);
for (let i = 0; i < 60 && tunnel.view().state === 'starting'; i++) await sleep(1000);
const { state, url, error } = tunnel.view();
if (state !== 'on') throw new Error(error ?? state);
const host = new URL(url).hostname;
const direct = new Resolver();
direct.setServers(['1.1.1.1', '8.8.8.8']);
let answer = null;
let last = '';
const t0 = Date.now();
for (let i = 0; i < 40 && !answer; i++) {
  const note = await fetch(url, { headers: { 'cache-control': 'no-cache' } })
    .then(async (r) => {
      const text = await r.text();
      if (r.ok) answer = JSON.parse(text);
      return `HTTP ${r.status} ${r.ok ? '' : text.replace(/\s+/g, ' ').slice(0, 120)}`;
    })
    .catch((e) => `${e.cause?.code ?? e.message}`);
  const dns = await direct.resolve4(host).then(
    (a) => a.length,
    (e) => e.code,
  );
  const line = `${note} · DNS public : ${dns}`;
  if (line !== last) console.log(`${Math.round((Date.now() - t0) / 1000)} s : ${line}`);
  last = line;
  if (!answer) await sleep(1500);
}
tunnel.stop();
console.log('réponse reçue depuis internet :', answer);
process.exit(answer?.distance && answer.adresse ? 0 : 1);
