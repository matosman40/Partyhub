import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type { MicroSignal } from '@partyhub/shared';
import { voiceOutput } from './audio.js';
import type { EffetVoix } from '../common/voix.js';
import { creerEffet, saturer, type Effet } from './voix-effets.js';
import { emettre, recevoir } from './micro-relais.js';
import { audioConstraints, canUseMedia, readMediaPrefs } from './media.js';

/**
 * Micro en direct : la voix va du téléphone à la TV par le réseau de la maison (WebRTC), sans enregistrement. Si ce
 * chemin est fermé, ou si la TV ne reçoit que du silence, elle passe par le serveur (micro-relais.ts). La TV l’amplifie, lui donne un peu d’écho, et la
 * baisse dès qu’elle se met à siffler (larsen).
 */

/** Passage des messages entre téléphone et TV, fourni par la page. `qui` : un joueur (TV) ou un écran (téléphone). */
export interface MicroLien {
  envoyer(signal: MicroSignal, qui?: string): void;
  ecouter(recevoir: (de: string, signal: MicroSignal) => void): () => void;
  /** Voix en paquets, par le serveur : envoyée par le téléphone, reçue par la TV. */
  envoyerSon?(son: ArrayBuffer, hz: number): void;
  ecouterSon?(recevoir: (de: string, son: ArrayBuffer, hz: number) => void): () => void;
}
export const MicroContext = createContext<MicroLien | null>(null);

export const microDirectPossible = (): boolean => typeof RTCPeerConnection === 'function';

export interface VolumesMicro {
  /** De 0 à 100. */
  voix: number;
  echo: number;
}

/** Curseur de 0 à 100 en gain : 50 garde le niveau du micro, 100 le multiplie par quatre. */
export const gainVoix = (niveau: number): number => (Math.min(100, Math.max(0, niveau)) / 50) ** 2;

/** Niveau visé pour la voix, et amplification maximale : au-delà, c’est la salle qu’on amplifie. */
const NIVEAU_VISE = 0.16;
const GAIN_MAX = 8;
/** En dessous, personne ne chante : on ne monte pas le souffle. */
const SEUIL_VOIX = 0.004;

/**
 * Niveau automatique : un téléphone donne une voix dix fois plus faible qu’un autre. `rms` : niveau mesuré avant
 * correction. La montée est lente (on ne pompe pas entre deux phrases), la descente rapide.
 */
export function gainAuto(actuel: number, rms: number): number {
  if (rms < SEUIL_VOIX) return actuel;
  const vise = Math.min(GAIN_MAX, Math.max(0.7, NIVEAU_VISE / rms));
  return actuel + (vise - actuel) * (vise < actuel ? 0.4 : 0.12);
}

/** Dix millisecondes de son par paquet : moins de retard entre la bouche et la TV. */
export function presser(sdp: string): string {
  const opus = /a=rtpmap:(\d+) opus\/48000/i.exec(sdp)?.[1];
  if (!opus || /a=ptime:/.test(sdp)) return sdp;
  return sdp.replace(new RegExp(`(a=rtpmap:${opus} opus/48000[^\\r\\n]*\\r?\\n)`, 'i'), '$1a=ptime:10\r\n');
}

/**
 * Un larsen est une seule note, très forte et très pure. Une voix a plusieurs harmoniques : une autre bande la suit
 * toujours de près. `spectre` : niveaux en décibels, `pas` : largeur d’une bande en hertz.
 */
export function siffle(spectre: Float32Array, pas: number): boolean {
  const debut = Math.ceil(250 / pas);
  const fin = Math.min(spectre.length, Math.floor(9000 / pas));
  let pic = debut;
  for (let i = debut; i < fin; i++) if (spectre[i]! > spectre[pic]!) pic = i;
  if (spectre[pic]! < -32) return false;
  let second = -Infinity;
  for (let i = debut; i < fin; i++) if (Math.abs(i - pic) > 8 && spectre[i]! > second) second = spectre[i]!;
  return spectre[pic]! - second > 26;
}

/** Service gratuit de Cloudflare : il dit à chaque appareil par où on peut le joindre, sans rien entendre. */
const connexion = () => new RTCPeerConnection({ iceServers: [{ urls: 'stun:stun.cloudflare.com:3478' }] });
const texte = (x: RTCSessionDescriptionInit | RTCIceCandidate) => JSON.stringify(x);

/** Chemins réseau reçus avant que la description ne soit posée : ils attendent leur tour. */
class Chemins {
  private attente: RTCIceCandidateInit[] = [];
  private pret = false;
  constructor(private readonly pc: RTCPeerConnection) {}
  ajouter(corps: string): void {
    const chemin = JSON.parse(corps) as RTCIceCandidateInit;
    if (this.pret) void this.pc.addIceCandidate(chemin).catch(() => undefined);
    else this.attente.push(chemin);
  }
  ouvrir(): void {
    this.pret = true;
    for (const chemin of this.attente.splice(0)) void this.pc.addIceCandidate(chemin).catch(() => undefined);
  }
}

/* ---------- Téléphone ---------- */

export type EtatMicro = 'coupe' | 'demande' | 'attente' | 'direct' | 'panne';

/** Au-delà, la TV ne répondra pas : autre réseau, ou navigateur trop ancien. */
const ATTENTE_MS = 9000;
/** La ligne directe s’établit en une seconde quand elle est possible : ensuite, on passe par le serveur. */
const DIRECT_MS = 3500;
/** La ligne directe a échoué une fois : pour la chanson suivante, on ne la réessaie pas. */
let parServeur = false;

export function useMicroEmis(): {
  etat: EtatMicro;
  erreur: string | null;
  ouvrir: () => Promise<boolean>;
  couper: () => void;
} {
  const lien = useContext(MicroContext);
  const [etat, setEtat] = useState<EtatMicro>('coupe');
  const [erreur, setErreur] = useState<string | null>(null);
  const flux = useRef<MediaStream | null>(null);
  const ecrans = useRef(new Map<string, { pc: RTCPeerConnection; chemins: Chemins }>());
  const minuterie = useRef<number | undefined>(undefined);
  const relais = useRef<(() => void) | null>(null);
  const contexte = useRef<AudioContext | null>(null);

  /** Passe par le serveur. Faux si ce chemin n’existe pas non plus. */
  const relayer = useCallback((): boolean => {
    if (relais.current) return true;
    if (!lien?.envoyerSon || !flux.current || !contexte.current) return false;
    window.clearTimeout(minuterie.current);
    for (const { pc } of ecrans.current.values()) pc.close();
    ecrans.current.clear();
    try {
      relais.current = emettre(contexte.current, flux.current, (son, hz) => lien.envoyerSon!(son, hz));
    } catch {
      return false;
    }
    parServeur = true;
    setEtat('direct');
    return true;
  }, [lien]);

  const fermer = useCallback(() => {
    window.clearTimeout(minuterie.current);
    relais.current?.();
    relais.current = null;
    void contexte.current?.close().catch(() => undefined);
    contexte.current = null;
    for (const { pc } of ecrans.current.values()) pc.close();
    ecrans.current.clear();
    flux.current?.getTracks().forEach((piste) => piste.stop());
    if (flux.current) lien?.envoyer({ type: 'fin' });
    flux.current = null;
  }, [lien]);

  useEffect(() => {
    if (!lien) return;
    const arreter = lien.ecouter((de, signal) => {
      const micro = flux.current;
      if (!micro) return;
      // La TV a une ligne, mais n’entend rien.
      if (signal.type === 'relais') return void relayer();
      if (relais.current) return;
      if (signal.type === 'appel') return lien.envoyer({ type: 'pret' }, de);
      if (signal.type === 'chemin' && signal.corps) return ecrans.current.get(de)?.chemins.ajouter(signal.corps);
      if (signal.type !== 'offre' || !signal.corps) return;
      ecrans.current.get(de)?.pc.close();
      const pc = connexion();
      const chemins = new Chemins(pc);
      ecrans.current.set(de, { pc, chemins });
      pc.onicecandidate = (e) => e.candidate && lien.envoyer({ type: 'chemin', corps: texte(e.candidate) }, de);
      pc.onconnectionstatechange = () => {
        if (ecrans.current.get(de)?.pc !== pc) return;
        if (pc.connectionState === 'connected') {
          window.clearTimeout(minuterie.current);
          setEtat('direct');
        }
        if (pc.connectionState === 'failed' && !relayer()) setEtat('panne');
      };
      for (const piste of micro.getAudioTracks()) pc.addTrack(piste, micro);
      void (async () => {
        await pc.setRemoteDescription(JSON.parse(signal.corps!) as RTCSessionDescriptionInit);
        chemins.ouvrir();
        await pc.setLocalDescription(await pc.createAnswer());
        lien.envoyer({ type: 'reponse', corps: texte(pc.localDescription!) }, de);
      })().catch(() => !relayer() && setEtat('panne'));
    });
    return () => {
      arreter();
      fermer();
    };
  }, [lien, fermer, relayer]);

  const ouvrir = useCallback(async () => {
    setErreur(null);
    if (!lien || !canUseMedia() || (!microDirectPossible() && !lien.envoyerSon)) {
      setErreur('Micro indisponible : ouvrez PartyHub par l’adresse Cloudflare, ou en HTTPS avec le certificat.');
      return false;
    }
    if (flux.current) return true;
    setEtat('demande');
    // Créé pendant l’appui : plus tard, l’iPhone le laisserait endormi.
    if (typeof AudioContext === 'function') {
      contexte.current ??= new AudioContext();
      void contexte.current.resume().catch(() => undefined);
    }
    try {
      const choix = audioConstraints(readMediaPrefs());
      flux.current = await navigator.mediaDevices.getUserMedia({
        // Les corrections du téléphone sont faites pour les appels : elles hachent le chant et ajoutent du retard.
        audio: {
          ...(choix === true ? {} : choix),
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
          channelCount: 1,
        },
        video: false,
      });
    } catch (err) {
      setEtat('coupe');
      setErreur(
        err instanceof Error && err.name === 'NotAllowedError'
          ? 'Accès au micro refusé. Autorisez-le dans les réglages du navigateur, puis réessayez.'
          : 'Micro indisponible : une autre application l’utilise peut-être.',
      );
      return false;
    }
    setEtat('attente');
    if ((parServeur || !microDirectPossible()) && relayer()) return true;
    lien.envoyer({ type: 'pret' });
    window.clearTimeout(minuterie.current);
    minuterie.current = window.setTimeout(
      () => !relayer() && setEtat((e) => (e === 'attente' ? 'panne' : e)),
      lien.envoyerSon ? DIRECT_MS : ATTENTE_MS,
    );
    return true;
  }, [lien, relayer]);

  const couper = useCallback(() => {
    fermer();
    setEtat('coupe');
  }, [fermer]);

  return { etat, erreur, ouvrir, couper };
}

/* ---------- TV ---------- */

interface Voix {
  changer(effet: EffetVoix): void;
  /** Niveau du son reçu, en décibels : un vrai micro n’est jamais tout à fait muet. */
  niveau(): number;
  regler(volumes: VolumesMicro): void;
  fermer(): void;
}

const SURVEILLE_MS = 90;
const BAISSE_MS = 1800;
/** Sous ce niveau, ce n’est pas du silence mais une ligne morte. */
const MORT_DB = -110;
const CONTROLE_MS = 1000;
const CONTROLES = 4;

/** Voix reçue par la ligne directe. */
function brancherFlux(flux: MediaStream, volumes: VolumesMicro): Voix | null {
  const sortie = voiceOutput();
  if (!sortie) return null;
  // Chrome ne fait couler un flux reçu dans Web Audio que s’il est aussi branché sur un élément, même muet.
  const element = new Audio();
  element.srcObject = flux;
  element.muted = true;
  void element.play().catch(() => undefined);

  const voix = brancher(sortie, sortie.context.createMediaStreamSource(flux), volumes);
  return {
    ...voix,
    fermer: () => {
      element.srcObject = null;
      voix.fermer();
    },
  };
}

/** Branche une voix sur les haut-parleurs : graves coupés, volume, limiteur, écho, et garde contre le larsen. */
function brancher(
  { context: ctx, output }: { context: AudioContext; output: AudioNode },
  source: AudioNode,
  volumes: VolumesMicro,
): Voix {
  const graves = ctx.createBiquadFilter();
  graves.type = 'highpass';
  graves.frequency.value = 110;
  const auto = ctx.createGain();
  auto.gain.value = 2;
  const volume = ctx.createGain();
  const limiteur = ctx.createDynamicsCompressor();
  limiteur.threshold.value = -20;
  limiteur.ratio.value = 8;
  limiteur.attack.value = 0.004;
  limiteur.release.value = 0.18;
  const garde = ctx.createGain();
  const retard = ctx.createDelay(1);
  retard.delayTime.value = 0.17;
  const retour = ctx.createGain();
  retour.gain.value = 0.32;
  const echo = ctx.createGain();
  // L’effet se glisse entre ces deux points, et se change pendant qu’on chante.
  const avant = ctx.createGain();
  const apres = ctx.createGain();
  source.connect(graves).connect(auto).connect(volume).connect(limiteur).connect(avant).connect(apres);
  // Dernier rempart : une voix trop forte s’arrondit au lieu de craquer dans les enceintes.
  const rempart = saturer(ctx, 1.2);
  rempart.connect(output);
  apres.connect(garde).connect(rempart);
  let effet: Effet | null = null;
  let nom: EffetVoix = 'normal';
  const mesure = ctx.createAnalyser();
  mesure.fftSize = 2048;
  graves.connect(mesure);
  const onde = new Float32Array(mesure.fftSize);
  let niveauAuto = auto.gain.value;
  garde.connect(retard).connect(echo).connect(rempart);
  retard.connect(retour).connect(retard);

  const oreille = ctx.createAnalyser();
  oreille.fftSize = 2048;
  oreille.smoothingTimeConstant = 0.3;
  limiteur.connect(oreille);
  const spectre = new Float32Array(oreille.frequencyBinCount);
  let suite = 0;
  const surveille = window.setInterval(() => {
    mesure.getFloatTimeDomainData(onde);
    niveauAuto = gainAuto(niveauAuto, Math.sqrt(onde.reduce((a, x) => a + x * x, 0) / onde.length));
    auto.gain.setTargetAtTime(niveauAuto, ctx.currentTime, 0.05);
    oreille.getFloatFrequencyData(spectre);
    suite = siffle(spectre, ctx.sampleRate / oreille.fftSize) ? suite + 1 : 0;
    if (suite < 5) return;
    suite = 0;
    const t = ctx.currentTime;
    garde.gain.cancelScheduledValues(t);
    garde.gain.setTargetAtTime(0.06, t, 0.02);
    garde.gain.setTargetAtTime(1, t + BAISSE_MS / 1000, 0.5);
  }, SURVEILLE_MS);

  const regler = (v: VolumesMicro) => {
    volume.gain.setTargetAtTime(gainVoix(v.voix), ctx.currentTime, 0.05);
    echo.gain.setTargetAtTime(v.echo / 130, ctx.currentTime, 0.05);
  };
  regler(volumes);
  return {
    regler,
    changer: (voulu) => {
      if (voulu === nom) return;
      nom = voulu;
      avant.disconnect();
      effet?.fermer();
      effet = creerEffet(ctx, voulu);
      if (effet) {
        avant.connect(effet.entree);
        effet.sortie.connect(apres);
      } else avant.connect(apres);
    },
    niveau: () => {
      oreille.getFloatFrequencyData(spectre);
      return spectre.reduce((a, b) => Math.max(a, b), -Infinity);
    },
    fermer: () => {
      window.clearInterval(surveille);
      effet?.fermer();
      for (const noeud of [
        source,
        graves,
        mesure,
        auto,
        avant,
        apres,
        rempart,
        volume,
        limiteur,
        garde,
        retard,
        retour,
        echo,
      ])
        noeud.disconnect();
    },
  };
}

/** TV : fait entendre les micros ouverts de ces joueurs. Rend les joueurs dont la voix arrive. */
export function useMicrosRecus(
  joueurs: readonly string[],
  volumes: VolumesMicro,
  effets: Readonly<Record<string, EffetVoix>> = {},
): string[] {
  const lien = useContext(MicroContext);
  const [entendus, setEntendus] = useState<string[]>([]);
  const lignes = useRef(new Map<string, { pc: RTCPeerConnection; chemins: Chemins; voix: Voix | null }>());
  const relayes = useRef(new Map<string, { voix: Voix; jouer: (son: ArrayBuffer, hz: number) => void }>());
  const permis = useRef(joueurs);
  permis.current = joueurs;
  const reglage = useRef(volumes);
  reglage.current = volumes;
  const effetsActuels = useRef(effets);
  effetsActuels.current = effets;
  const cle = joueurs.join('|');

  const raccrocher = useCallback((qui: string) => {
    const secours = relayes.current.get(qui);
    if (secours) {
      relayes.current.delete(qui);
      secours.voix.fermer();
      setEntendus((liste) => liste.filter((id) => id !== qui));
    }
    const ligne = lignes.current.get(qui);
    if (!ligne) return;
    lignes.current.delete(qui);
    ligne.voix?.fermer();
    ligne.pc.close();
    setEntendus((liste) => liste.filter((id) => id !== qui));
  }, []);

  useEffect(() => {
    if (!lien) return;
    const arreter = lien.ecouter((de, signal) => {
      if (signal.type === 'fin') return raccrocher(de);
      if (!microDirectPossible()) return;
      if (!permis.current.includes(de)) return;
      if (signal.type === 'chemin' && signal.corps) return lignes.current.get(de)?.chemins.ajouter(signal.corps);
      const ligne = lignes.current.get(de);
      if (signal.type === 'reponse' && signal.corps && ligne) {
        void ligne.pc
          .setRemoteDescription(JSON.parse(signal.corps) as RTCSessionDescriptionInit)
          .then(() => ligne.chemins.ouvrir())
          .catch(() => raccrocher(de));
        return;
      }
      if (signal.type !== 'pret') return;
      raccrocher(de);
      const pc = connexion();
      const nouvelle = { pc, chemins: new Chemins(pc), voix: null as Voix | null };
      lignes.current.set(de, nouvelle);
      pc.addTransceiver('audio', { direction: 'recvonly' });
      pc.onicecandidate = (e) => e.candidate && lien.envoyer({ type: 'chemin', corps: texte(e.candidate) }, de);
      pc.ontrack = (e) => {
        // Le moins de réserve possible : chanter demande de s’entendre tout de suite.
        const recepteur = e.receiver as { jitterBufferTarget?: number | null; playoutDelayHint?: number };
        recepteur.jitterBufferTarget = 0;
        recepteur.playoutDelayHint = 0;
        nouvelle.voix?.fermer();
        nouvelle.voix = brancherFlux(e.streams[0] ?? new MediaStream([e.track]), reglage.current);
        nouvelle.voix?.changer(effetsActuels.current[de] ?? 'normal');
      };
      pc.onconnectionstatechange = () => {
        if (lignes.current.get(de)?.pc !== pc) return;
        if (pc.connectionState === 'connected') setEntendus((liste) => [...liste.filter((id) => id !== de), de]);
        if (pc.connectionState === 'failed') raccrocher(de);
      };
      void (async () => {
        const offre = await pc.createOffer();
        await pc.setLocalDescription({ type: 'offer', sdp: presser(offre.sdp ?? '') });
        lien.envoyer({ type: 'offre', corps: texte(pc.localDescription!) }, de);
      })().catch(() => raccrocher(de));
    });
    const ouvertes = lignes.current;
    return () => {
      arreter();
      for (const qui of [...ouvertes.keys()]) raccrocher(qui);
    };
  }, [lien, raccrocher]);

  // Voix passée par le serveur : le premier paquet remplace la ligne directe, qui ne marchait pas.
  useEffect(() => {
    const secours = relayes.current;
    const arreter = lien?.ecouterSon?.((de, son, hz) => {
      if (!permis.current.includes(de)) return;
      let ligne = secours.get(de);
      if (!ligne) {
        const sortie = voiceOutput();
        if (!sortie) return;
        raccrocher(de);
        const entree = sortie.context.createGain();
        const voix = brancher(sortie, entree, reglage.current);
        voix.changer(effetsActuels.current[de] ?? 'normal');
        ligne = { voix, jouer: recevoir(sortie.context, entree) };
        secours.set(de, ligne);
        setEntendus((liste) => [...liste.filter((id) => id !== de), de]);
      }
      ligne.jouer(son, hz);
    });
    return () => {
      arreter?.();
      for (const { voix } of secours.values()) voix.fermer();
      secours.clear();
    };
  }, [lien, raccrocher]);

  // Une ligne ouverte qui ne donne aucun son du tout est morte : le téléphone passera par le serveur.
  useEffect(() => {
    const muets = new Map<string, number>();
    const controle = window.setInterval(() => {
      for (const [qui, { pc, voix }] of lignes.current) {
        if (pc.connectionState !== 'connected' || (voix && voix.niveau() > MORT_DB)) {
          muets.delete(qui);
          continue;
        }
        const n = (muets.get(qui) ?? 0) + 1;
        muets.set(qui, n);
        if (n === CONTROLES) lien?.envoyer({ type: 'relais' }, qui);
      }
    }, CONTROLE_MS);
    return () => window.clearInterval(controle);
  }, [lien]);

  // Un micro ouvert avant l’arrivée de cet écran se signale à nouveau ; celui d’un joueur parti est coupé.
  useEffect(() => {
    for (const qui of [...lignes.current.keys(), ...relayes.current.keys()])
      if (!permis.current.includes(qui)) raccrocher(qui);
    for (const qui of permis.current)
      if (!lignes.current.has(qui) && !relayes.current.has(qui)) lien?.envoyer({ type: 'appel' }, qui);
  }, [cle, lien, raccrocher]);

  useEffect(() => {
    for (const { voix } of [...lignes.current.values(), ...relayes.current.values()])
      voix?.regler({ voix: volumes.voix, echo: volumes.echo });
  }, [volumes.voix, volumes.echo]);

  const choix = joueurs.map((id) => `${id}:${effets[id] ?? 'normal'}`).join('|');
  useEffect(() => {
    for (const [id, { voix }] of [...lignes.current, ...relayes.current])
      voix?.changer(effetsActuels.current[id] ?? 'normal');
  }, [choix]);

  return entendus;
}
