import type { EffetVoix } from '../common/voix.js';

/** Un effet posé entre le micro et les haut-parleurs. */
export interface Effet {
  entree: AudioNode;
  sortie: AudioNode;
  fermer(): void;
}

/** Durée des grains du changement de hauteur : plus court, la voix grésille ; plus long, elle prend du retard. */
const GRAIN_S = 0.06;

/**
 * Change la hauteur sans changer la vitesse : deux lectures du son, retardées de plus en plus (ou de moins en moins),
 * se relaient en fondu. `rapport` : 0,5 pour une octave plus bas, 2 pour une octave plus haut.
 */
function hauteur(ctx: BaseAudioContext, rapport: number): Effet {
  const entree = ctx.createGain();
  const sortie = ctx.createGain();
  const pente = 1 - rapport;
  const n = Math.max(2, Math.round((GRAIN_S / Math.abs(pente)) * ctx.sampleRate));
  const sources: AudioBufferSourceNode[] = [];
  const noeuds: AudioNode[] = [entree, sortie];
  for (const decalage of [0, 0.5]) {
    const rampe = ctx.createBuffer(1, n, ctx.sampleRate);
    const fondu = ctx.createBuffer(1, n, ctx.sampleRate);
    const [r, f] = [rampe.getChannelData(0), fondu.getChannelData(0)];
    for (let i = 0; i < n; i++) {
      const x = (i / n + decalage) % 1;
      r[i] = 0.003 + GRAIN_S * (pente > 0 ? x : 1 - x);
      f[i] = Math.sin(Math.PI * x) ** 2;
    }
    const retard = ctx.createDelay(GRAIN_S + 0.02);
    retard.delayTime.value = 0;
    const volume = ctx.createGain();
    volume.gain.value = 0;
    for (const [tampon, cible] of [
      [rampe, retard.delayTime],
      [fondu, volume.gain],
    ] as const) {
      const source = ctx.createBufferSource();
      source.buffer = tampon;
      source.loop = true;
      source.connect(cible);
      sources.push(source);
    }
    entree.connect(retard).connect(volume).connect(sortie);
    noeuds.push(retard, volume);
  }
  const debut = ctx.currentTime;
  for (const source of sources) source.start(debut);
  return {
    entree,
    sortie,
    fermer: () => {
      for (const source of sources) source.stop();
      for (const noeud of [...sources, ...noeuds]) noeud.disconnect();
    },
  };
}

/** Écrase en douceur ce qui dépasse. Avec une petite force, la voix ne s’abîme pas. */
export function saturer(ctx: BaseAudioContext, force: number): WaveShaperNode {
  const courbe = new Float32Array(1025);
  for (let i = 0; i < courbe.length; i++) courbe[i] = Math.tanh((i / 512 - 1) * force) / Math.tanh(force);
  const noeud = ctx.createWaveShaper();
  noeud.curve = courbe;
  return noeud;
}

function filtre(ctx: BaseAudioContext, type: BiquadFilterType, hz: number, gain = 0): BiquadFilterNode {
  const noeud = ctx.createBiquadFilter();
  noeud.type = type;
  noeud.frequency.value = hz;
  noeud.gain.value = gain;
  return noeud;
}

/** Grande salle : un bruit qui s’éteint, vu comme l’écho de milliers de murs. */
function salle(ctx: BaseAudioContext, secondes: number): ConvolverNode {
  const n = Math.round(ctx.sampleRate * secondes);
  const tampon = ctx.createBuffer(2, n, ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const d = tampon.getChannelData(c);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n) ** 2.6;
  }
  const noeud = ctx.createConvolver();
  noeud.buffer = tampon;
  return noeud;
}

/** Fabrique un effet ; null pour la voix normale. */
export function creerEffet(ctx: BaseAudioContext, nom: EffetVoix): Effet | null {
  if (nom === 'normal') return null;
  const entree = ctx.createGain();
  const sortie = ctx.createGain();
  const noeuds: AudioNode[] = [entree, sortie];
  const fins: Array<() => void> = [];
  const garder = <T extends AudioNode>(noeud: T): T => (noeuds.push(noeud), noeud);
  const gain = (valeur: number) => {
    const noeud = garder(ctx.createGain());
    noeud.gain.value = valeur;
    return noeud;
  };
  const ton = (rapport: number, niveau = 1) => {
    const h = hauteur(ctx, rapport);
    fins.push(h.fermer);
    entree.connect(h.entree);
    const g = gain(niveau);
    h.sortie.connect(g);
    return g;
  };
  /** Oscillateur branché sur un réglage. */
  const onduler = (hz: number, force: number, cible: AudioParam) => {
    const osc = ctx.createOscillator();
    osc.frequency.value = hz;
    osc.connect(gain(force)).connect(cible);
    osc.start();
    fins.push(() => (osc.stop(), osc.disconnect()));
  };

  switch (nom) {
    case 'grave':
      ton(0.72, 1.15)
        .connect(garder(filtre(ctx, 'lowshelf', 220, 5)))
        .connect(sortie);
      break;
    case 'aigu':
      ton(1.4).connect(sortie);
      break;
    case 'helium':
      ton(1.8)
        .connect(garder(filtre(ctx, 'highpass', 260)))
        .connect(sortie);
      break;
    case 'demon': {
      const sale = garder(saturer(ctx, 3));
      ton(0.55, 1.2).connect(sale);
      ton(0.5, 0.6).connect(sale);
      const doux = gain(0.6);
      sale.connect(doux);
      doux.connect(garder(filtre(ctx, 'lowpass', 3200))).connect(sortie);
      doux
        .connect(garder(salle(ctx, 1.4)))
        .connect(gain(0.35))
        .connect(sortie);
      break;
    }
    case 'robot': {
      // Voix hachée par une note fixe, puis un tuyau très court qui la fait sonner métallique.
      const hachoir = gain(0);
      onduler(55, 1.5, hachoir.gain);
      entree.connect(hachoir).connect(sortie);
      const tuyau = garder(ctx.createDelay(0.05));
      tuyau.delayTime.value = 0.011;
      const retour = gain(0.55);
      hachoir.connect(tuyau).connect(sortie);
      tuyau.connect(retour).connect(tuyau);
      break;
    }
    case 'megaphone':
      entree
        .connect(garder(filtre(ctx, 'highpass', 600)))
        .connect(garder(filtre(ctx, 'lowpass', 2800)))
        .connect(gain(2.2))
        .connect(garder(saturer(ctx, 5)))
        .connect(gain(0.75))
        .connect(sortie);
      break;
    case 'cathedrale':
      entree.connect(gain(0.75)).connect(sortie);
      entree
        .connect(garder(salle(ctx, 3.2)))
        .connect(gain(0.6))
        .connect(sortie);
      break;
    case 'choeur':
      entree.connect(gain(0.7)).connect(sortie);
      ton(1.25, 0.45).connect(sortie);
      ton(0.75, 0.45).connect(sortie);
      ton(0.5, 0.35).connect(sortie);
      break;
    case 'ivre': {
      // La hauteur monte et descend toute seule, comme la dignité.
      const vague = garder(ctx.createDelay(0.1));
      vague.delayTime.value = 0.03;
      onduler(0.9, 0.022, vague.delayTime);
      onduler(5.5, 0.0012, vague.delayTime);
      ton(0.88).connect(vague).connect(sortie);
      break;
    }
  }
  return {
    entree,
    sortie,
    fermer: () => {
      for (const fin of fins) fin();
      for (const noeud of noeuds) noeud.disconnect();
    },
  };
}
