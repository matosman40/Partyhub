import { Resolver } from 'node:dns/promises';
import { setTimeout as sleep } from 'node:timers/promises';

const ZONE = 'trycloudflare.com';
/** Au-delà, l’adresse est montrée quand même : certains réseaux interdisent ces questions directes. */
export const DNS_WAIT_MS = 40_000;

/**
 * Attend que l’adresse existe dans l’annuaire d’internet. Un téléphone qui la demande trop tôt retient « introuvable »
 * pendant plusieurs minutes. La question est donc posée aux serveurs de la zone eux-mêmes, qui ne gardent rien en
 * mémoire, et jamais au résolveur de la maison.
 */
export async function waitForDns(url: string, signal: AbortSignal): Promise<void> {
  const host = new URL(url).hostname;
  const until = Date.now() + DNS_WAIT_MS;
  const resolver = new Resolver({ timeout: 2000, tries: 1 });
  try {
    const names = await resolver.resolveNs(ZONE);
    const addresses = (await Promise.all(names.slice(0, 3).map((n) => resolver.resolve4(n).catch(() => [])))).flat();
    if (addresses.length > 0) resolver.setServers(addresses);
  } catch {
    // Sans la liste des serveurs, le résolveur habituel troublerait les téléphones : on attend simplement.
    await sleep(25_000, undefined, { signal }).catch(() => undefined);
    return;
  }
  while (!signal.aborted && Date.now() < until) {
    const found = await resolver.resolve4(host).catch(() => []);
    if (found.length > 0) return;
    await sleep(1000, undefined, { signal }).catch(() => undefined);
  }
}
