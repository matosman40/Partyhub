/**
 * Micro de secours : la voix passe par le serveur, en petits paquets, quand le téléphone et la TV ne se joignent pas
 * directement. Un peu plus de retard que la ligne directe, mais elle marche partout où la partie marche.
 */

/** Trames lues d’un coup : 21 ms à 48 kHz. */
const TRAME = 1024;
/** Assez pour une voix, quatre fois moins lourd qu’un son complet. */
const DEBIT_VISE = 16_000;
/** Réserve gardée par la TV contre les hoquets du réseau, puis retard maximal avant d’en jeter. */
const RESERVE_S = 0.08;
const RETARD_MAX_S = 0.3;

/** Réduit le débit en moyennant les échantillons voisins, et passe en 16 bits. */
export function compacter(son: Float32Array, facteur: number): ArrayBuffer {
  const n = Math.floor(son.length / facteur);
  const vue = new DataView(new ArrayBuffer(n * 2));
  for (let i = 0; i < n; i++) {
    let somme = 0;
    for (let k = 0; k < facteur; k++) somme += son[i * facteur + k]!;
    vue.setInt16(i * 2, Math.round(Math.max(-1, Math.min(1, somme / facteur)) * 32767), true);
  }
  return vue.buffer as ArrayBuffer;
}

export function deplier(paquet: ArrayBuffer): Float32Array<ArrayBuffer> {
  const vue = new DataView(paquet);
  const son = new Float32Array(Math.floor(paquet.byteLength / 2));
  for (let i = 0; i < son.length; i++) son[i] = vue.getInt16(i * 2, true) / 32768;
  return son;
}

/** Quand jouer le paquet suivant ; null : trop de retard accumulé, on le jette pour rester avec la musique. */
export function prochainDepart(prevu: number, maintenant: number): number | null {
  if (prevu < maintenant + 0.005) return maintenant + RESERVE_S;
  return prevu > maintenant + RETARD_MAX_S ? null : prevu;
}

/** Téléphone : envoie le micro par paquets. Rend de quoi arrêter. */
export function emettre(
  contexte: AudioContext,
  micro: MediaStream,
  envoyer: (son: ArrayBuffer, hz: number) => void,
): () => void {
  const facteur = Math.max(1, Math.floor(contexte.sampleRate / DEBIT_VISE));
  const source = contexte.createMediaStreamSource(micro);
  // Ancien, mais présent sur tous les téléphones, sans fichier à charger.
  const lecteur = contexte.createScriptProcessor(TRAME, 1, 1);
  const muet = contexte.createGain();
  muet.gain.value = 0;
  lecteur.onaudioprocess = (e) =>
    envoyer(compacter(e.inputBuffer.getChannelData(0), facteur), Math.round(contexte.sampleRate / facteur));
  source.connect(lecteur).connect(muet).connect(contexte.destination);
  void contexte.resume().catch(() => undefined);
  return () => {
    lecteur.onaudioprocess = null;
    for (const noeud of [source, lecteur, muet]) noeud.disconnect();
  };
}

/** TV : met les paquets bout à bout dans `sortie`. */
export function recevoir(contexte: AudioContext, sortie: AudioNode): (paquet: ArrayBuffer, hz: number) => void {
  let prevu = 0;
  return (paquet, hz) => {
    const son = deplier(paquet);
    if (son.length === 0) return;
    const depart = prochainDepart(prevu, contexte.currentTime);
    if (depart === null) return;
    const tampon = contexte.createBuffer(1, son.length, hz);
    tampon.copyToChannel(son, 0);
    const source = contexte.createBufferSource();
    source.buffer = tampon;
    source.connect(sortie);
    source.start(depart);
    prevu = depart + tampon.duration;
  };
}
