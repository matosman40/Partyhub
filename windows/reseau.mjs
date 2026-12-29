/**
 * Adresse à donner aux téléphones : une adresse privée d'une vraie carte réseau. Les cartes virtuelles (Hyper-V, WSL,
 * VirtualBox, VPN) ont aussi des adresses privées, mais aucun téléphone ne peut les joindre.
 */
const VIRTUELLE =
  /vethernet|virtualbox|vmware|hyper-v|wsl|docker|loopback|tailscale|zerotier|vpn|tap-|tun\d|bluetooth/i;

/** Plus le score est haut, plus l'adresse a des chances d'être celle de la box. 0 : inutilisable. */
export function noter(nom, adresse) {
  const [a, b] = adresse.split('.').map(Number);
  const privee = (a === 192 && b === 168) || a === 10 || (a === 172 && b >= 16 && b <= 31);
  if (!privee) return 0;
  let score = a === 192 ? 3 : a === 10 ? 2 : 1;
  if (!VIRTUELLE.test(nom)) score += 10;
  if (/wi-?fi|ethernet|wlan|sans fil/i.test(nom) && !VIRTUELLE.test(nom)) score += 5;
  return score;
}

export function adresseLocale(interfaces) {
  const candidates = Object.entries(interfaces).flatMap(([nom, adresses]) =>
    (adresses ?? [])
      .filter((x) => !x.internal && (x.family === 'IPv4' || x.family === 4))
      .map((x) => ({ nom, adresse: x.address, score: noter(nom, x.address) })),
  );
  candidates.sort((x, y) => y.score - x.score);
  return candidates[0]?.score > 0 ? candidates[0].adresse : null;
}
