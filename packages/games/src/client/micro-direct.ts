import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type { MicroSignal } from '@partyhub/shared';
import { soundOutput } from './audio.js';
import { audioConstraints, canUseMedia, readMediaPrefs } from './media.js';

/**
 * Micro en direct : la voix va du téléphone à la TV par le réseau de la maison (WebRTC), sans enregistrement et sans
 * passer par le serveur, qui ne fait que mettre les deux d’accord. La TV l’amplifie, lui donne un peu d’écho, et la
 * baisse dès qu’elle se met à siffler (larsen).
 */

/** Passage des messages entre téléphone et TV, fourni par la page. `qui` : un joueur (TV) ou un écran (téléphone). */
export interface MicroLien {
  envoyer(signal: MicroSignal, qui?: string): void;
  ecouter(recevoir: (de: string, signal: MicroSignal) => void): () => void;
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

const connexion = () => new RTCPeerConnection({ iceServers: [] });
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

  const fermer = useCallback(() => {
    window.clearTimeout(minuterie.current);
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
        if (pc.connectionState === 'failed') setEtat('panne');
      };
      for (const piste of micro.getAudioTracks()) pc.addTrack(piste, micro);
      void (async () => {
        await pc.setRemoteDescription(JSON.parse(signal.corps!) as RTCSessionDescriptionInit);
        chemins.ouvrir();
        await pc.setLocalDescription(await pc.createAnswer());
        lien.envoyer({ type: 'reponse', corps: texte(pc.localDescription!) }, de);
      })().catch(() => setEtat('panne'));
    });
    return () => {
      arreter();
      fermer();
    };
  }, [lien, fermer]);

  const ouvrir = useCallback(async () => {
    setErreur(null);
    if (!lien || !canUseMedia() || !microDirectPossible()) {
      setErreur('Micro indisponible : ouvrez PartyHub en HTTPS, certificat installé.');
      return false;
    }
    if (flux.current) return true;
    setEtat('demande');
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
    lien.envoyer({ type: 'pret' });
    window.clearTimeout(minuterie.current);
    minuterie.current = window.setTimeout(() => setEtat((e) => (e === 'attente' ? 'panne' : e)), ATTENTE_MS);
    return true;
  }, [lien]);

  const couper = useCallback(() => {
    fermer();
    setEtat('coupe');
  }, [fermer]);

  return { etat, erreur, ouvrir, couper };
}

/* ---------- TV ---------- */

interface Voix {
  regler(volumes: VolumesMicro): void;
  fermer(): void;
}

const SURVEILLE_MS = 90;
const BAISSE_MS = 1800;

/** Branche une voix reçue sur les haut-parleurs : graves coupés, volume, limiteur, écho, et garde contre le larsen. */
function brancher(flux: MediaStream, volumes: VolumesMicro): Voix | null {
  const sortie = soundOutput();
  if (!sortie) return null;
  const { context: ctx, output } = sortie;
  // Chrome ne fait couler un flux reçu dans Web Audio que s’il est aussi branché sur un élément, même muet.
  const element = new Audio();
  element.srcObject = flux;
  element.muted = true;
  void element.play().catch(() => undefined);

  const source = ctx.createMediaStreamSource(flux);
  const graves = ctx.createBiquadFilter();
  graves.type = 'highpass';
  graves.frequency.value = 110;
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
  source.connect(graves).connect(volume).connect(limiteur).connect(garde).connect(output);
  garde.connect(retard).connect(echo).connect(output);
  retard.connect(retour).connect(retard);

  const oreille = ctx.createAnalyser();
  oreille.fftSize = 2048;
  oreille.smoothingTimeConstant = 0.3;
  limiteur.connect(oreille);
  const spectre = new Float32Array(oreille.frequencyBinCount);
  let suite = 0;
  const surveille = window.setInterval(() => {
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
    fermer: () => {
      window.clearInterval(surveille);
      element.srcObject = null;
      for (const noeud of [source, graves, volume, limiteur, garde, retard, retour, echo]) noeud.disconnect();
    },
  };
}

/** TV : fait entendre les micros ouverts de ces joueurs. Rend les joueurs dont la voix arrive. */
export function useMicrosRecus(joueurs: readonly string[], volumes: VolumesMicro): string[] {
  const lien = useContext(MicroContext);
  const [entendus, setEntendus] = useState<string[]>([]);
  const lignes = useRef(new Map<string, { pc: RTCPeerConnection; chemins: Chemins; voix: Voix | null }>());
  const permis = useRef(joueurs);
  permis.current = joueurs;
  const reglage = useRef(volumes);
  reglage.current = volumes;
  const cle = joueurs.join('|');

  const raccrocher = useCallback((qui: string) => {
    const ligne = lignes.current.get(qui);
    if (!ligne) return;
    lignes.current.delete(qui);
    ligne.voix?.fermer();
    ligne.pc.close();
    setEntendus((liste) => liste.filter((id) => id !== qui));
  }, []);

  useEffect(() => {
    if (!lien || !microDirectPossible()) return;
    const arreter = lien.ecouter((de, signal) => {
      if (signal.type === 'fin') return raccrocher(de);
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
        nouvelle.voix = brancher(e.streams[0] ?? new MediaStream([e.track]), reglage.current);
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

  // Un micro ouvert avant l’arrivée de cet écran se signale à nouveau ; celui d’un joueur parti est coupé.
  useEffect(() => {
    for (const qui of [...lignes.current.keys()]) if (!permis.current.includes(qui)) raccrocher(qui);
    for (const qui of permis.current) if (!lignes.current.has(qui)) lien?.envoyer({ type: 'appel' }, qui);
  }, [cle, lien, raccrocher]);

  useEffect(() => {
    for (const { voix } of lignes.current.values()) voix?.regler({ voix: volumes.voix, echo: volumes.echo });
  }, [volumes.voix, volumes.echo]);

  return entendus;
}
