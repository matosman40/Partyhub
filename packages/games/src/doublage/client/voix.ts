import { readAsDataUrl } from '../../imite-moi/client/media-capture.js';
import { VOIX_MAX_CHARS } from '../module.js';

/** Enregistrement d’une voix, avec l’instant exact de son début : c’est lui qui la cale sur le film au rejeu. */
export interface Prise {
  fin: Promise<string>;
  arreter(): void;
}

const TYPES = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/webm', 'audio/ogg;codecs=opus'];
const DEBIT = 40_000;

export function enregistrer(stream: MediaStream, auDebut: () => void): Prise {
  let recorder: MediaRecorder | null = null;
  const fin = new Promise<string>((resolve, reject) => {
    if (typeof MediaRecorder === 'undefined') {
      reject(new Error('Ce navigateur ne sait pas enregistrer la voix.'));
      return;
    }
    const mimeType = TYPES.find((type) => MediaRecorder.isTypeSupported?.(type));
    recorder = new MediaRecorder(stream, { ...(mimeType ? { mimeType } : {}), audioBitsPerSecond: DEBIT });
    const morceaux: Blob[] = [];
    recorder.onstart = auDebut;
    recorder.ondataavailable = (e) => {
      if (e.data.size > 0) morceaux.push(e.data);
    };
    recorder.onerror = () => reject(new Error('L’enregistrement a été interrompu.'));
    recorder.onstop = () => {
      const blob = new Blob(morceaux, { type: recorder?.mimeType || mimeType || 'audio/webm' });
      if (blob.size === 0) reject(new Error('Rien n’a été enregistré.'));
      else alleger(blob).then(resolve, reject);
    };
    recorder.start();
  });
  return {
    fin,
    arreter: () => {
      if (recorder && recorder.state !== 'inactive') recorder.stop();
    },
  };
}

/** Certains téléphones ignorent le débit demandé : une voix trop lourde est réduite au lieu d’être refusée. */
async function alleger(blob: Blob): Promise<string> {
  const url = (await readAsDataUrl(blob)).replace('; codecs', ';codecs');
  if (url.length <= VOIX_MAX_CHARS) return url;
  const Ctor =
    window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const ctx = new Ctor();
  try {
    const son = await ctx.decodeAudioData(await blob.arrayBuffer());
    return await readAsDataUrl(
      new Blob([wav8(son.getChannelData(0), son.sampleRate).buffer as ArrayBuffer], { type: 'audio/wav' }),
    );
  } finally {
    void ctx.close();
  }
}

/** WAV mono, 8 bits, échantillonné pour tenir sous le plafond d’envoi. */
export function wav8(source: Float32Array, frequence: number): Uint8Array {
  const place = Math.floor((VOIX_MAX_CHARS * 3) / 4) - 200;
  const cible = Math.floor(Math.min(11_025, frequence, (place / source.length) * frequence));
  const pas = frequence / cible;
  const n = Math.floor(source.length / pas);
  const out = new Uint8Array(44 + n);
  const v = new DataView(out.buffer);
  const mot = (at: number, texte: string) => [...texte].forEach((c, i) => v.setUint8(at + i, c.charCodeAt(0)));
  mot(0, 'RIFF');
  v.setUint32(4, 36 + n, true);
  mot(8, 'WAVEfmt ');
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, cible, true);
  v.setUint32(28, cible, true);
  v.setUint16(32, 1, true);
  v.setUint16(34, 8, true);
  mot(36, 'data');
  v.setUint32(40, n, true);
  for (let i = 0; i < n; i++) {
    const a = Math.floor(i * pas);
    const b = Math.max(a + 1, Math.floor((i + 1) * pas));
    let somme = 0;
    for (let j = a; j < b; j++) somme += source[j] ?? 0;
    out[44 + i] = Math.max(0, Math.min(255, Math.round(128 + (somme / (b - a)) * 127)));
  }
  return out;
}

export interface PisteVoix {
  son: AudioBuffer;
  /** Début de l’enregistrement, en secondes depuis la première image. */
  debut: number;
  /** Répliques du rôle, en secondes. */
  fenetres: ReadonlyArray<readonly [number, number]>;
}

export interface VoixTrouvee {
  /** Où la voix commence dans l’enregistrement, et combien de temps elle dure. */
  de: number;
  duree: number;
  vitesse: number;
}

const TRAME = 0.02;
/** On peut partir un peu en avance, ou finir en retard. */
const AVANCE = 0.45;
const RETARD = 1.1;
const VITESSE_MAX = 1.2;

/**
 * Trouve la voix d’une réplique dans l’enregistrement : du premier au dernier son, autour du moment prévu. Trop longue
 * pour la bouche du personnage, elle est légèrement accélérée. Null : personne n’a parlé.
 */
export function trouverVoix(
  data: Float32Array,
  frequence: number,
  debutEnregistrement: number,
  [a, b]: readonly [number, number],
  suivante: number | null,
): VoixTrouvee | null {
  const de = Math.max(0, a - AVANCE - debutEnregistrement);
  const jusque = Math.min(data.length / frequence, Math.min(b + RETARD, suivante ?? Infinity) - debutEnregistrement);
  const pas = Math.max(1, Math.round(TRAME * frequence));
  const volumes: number[] = [];
  for (let i = Math.round(de * frequence); i + pas <= jusque * frequence; i += pas) {
    let somme = 0;
    for (let j = i; j < i + pas; j++) somme += data[j]! * data[j]!;
    volumes.push(Math.sqrt(somme / pas));
  }
  const max = Math.max(0, ...volumes);
  if (max < 0.004) return null;
  const seuil = max * 0.2;
  let premier = volumes.findIndex((v, i) => v > seuil && (volumes[i + 1] ?? 0) > seuil);
  if (premier < 0) return null;
  // Du son dès l’ouverture : c’est la fin de la réplique d’avant, on garde l’instant prévu.
  if (premier === 0) premier = Math.round((a - debutEnregistrement - de) / TRAME);
  let dernier = volumes.length - 1;
  while (dernier > premier && volumes[dernier]! <= seuil) dernier--;
  const duree = (dernier - premier + 1) * TRAME + 0.15;
  return {
    de: Math.max(0, de + premier * TRAME - 0.04),
    duree,
    vitesse: Math.min(VITESSE_MAX, Math.max(1, duree / (b - a + 0.35))),
  };
}

/**
 * Lance les voix sur le film qui vient de démarrer à `position`. Chaque réplique est posée à l’instant où son personnage
 * ouvre la bouche, même si le joueur est parti en retard. Renvoie de quoi tout couper.
 */
export function jouerVoix(ctx: AudioContext, sortie: AudioNode, pistes: PisteVoix[], position: number): () => void {
  const t0 = ctx.currentTime + 0.05 - (ctx.outputLatency || 0) - position;
  const sources: AudioBufferSourceNode[] = [];
  for (const { son, debut, fenetres } of pistes) {
    const data = son.getChannelData(0);
    const volume = gainDe(son);
    fenetres.forEach((f, i) => {
      const suivante = fenetres[i + 1]?.[0] ?? null;
      const prise = trouverVoix(data, son.sampleRate, debut, f, suivante === null ? null : suivante - 0.1);
      if (!prise) return;
      const quand = Math.max(ctx.currentTime, t0 + f[0]);
      const fin = quand + prise.duree / prise.vitesse;
      const source = ctx.createBufferSource();
      source.buffer = son;
      source.playbackRate.value = prise.vitesse;
      const porte = ctx.createGain();
      porte.gain.setValueAtTime(0, quand);
      porte.gain.linearRampToValueAtTime(volume, quand + 0.025);
      porte.gain.setValueAtTime(volume, Math.max(quand + 0.03, fin - 0.08));
      porte.gain.linearRampToValueAtTime(0, Math.max(quand + 0.04, fin));
      source.connect(porte).connect(sortie);
      source.start(quand, prise.de, prise.duree);
      sources.push(source);
    });
  }
  return () => {
    for (const s of sources) {
      try {
        s.stop();
      } catch {
        // La source s’est déjà tue.
      }
    }
  };
}

/** Un téléphone tenu loin de la bouche s’entend autant qu’un autre. */
function gainDe(son: AudioBuffer): number {
  const data = son.getChannelData(0);
  let max = 0.001;
  for (let i = 0; i < data.length; i += 7) max = Math.max(max, Math.abs(data[i]!));
  return Math.min(8, 1.1 / max);
}

const VOLUME_FOND = 0.22;

/** Musique d’ambiance fournie avec PartyHub. Injoignable, le film passe sans elle. */
export async function lireFond(ctx: AudioContext, nom: string): Promise<AudioBuffer | null> {
  try {
    const res = await fetch(`/sons/ambiance-${encodeURIComponent(nom)}.mp3`);
    return res.ok ? await ctx.decodeAudioData(await res.arrayBuffer()) : null;
  } catch {
    return null;
  }
}

/** Joue la musique en boucle, sous les voix. Renvoie de quoi la fondre. */
export function jouerFond(ctx: AudioContext, sortie: AudioNode, son: AudioBuffer): () => void {
  const source = ctx.createBufferSource();
  source.buffer = son;
  source.loop = true;
  const volume = ctx.createGain();
  volume.gain.value = VOLUME_FOND;
  source.connect(volume).connect(sortie);
  source.start();
  return () => {
    volume.gain.setTargetAtTime(0, ctx.currentTime, 0.25);
    source.stop(ctx.currentTime + 1.2);
  };
}

/** Suit le volume d’un micro ouvert, de 0 à 1 : pour dire au joueur qu’on l’entend bien. */
export function ecouterNiveau(flux: MediaStream, dire: (niveau: number) => void): () => void {
  const Ctor =
    window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const ctx = new Ctor();
  void ctx.resume();
  const analyse = ctx.createAnalyser();
  analyse.fftSize = 1024;
  ctx.createMediaStreamSource(flux).connect(analyse);
  const data = new Float32Array(analyse.fftSize);
  const id = window.setInterval(() => {
    analyse.getFloatTimeDomainData(data);
    let max = 0;
    for (const x of data) max = Math.max(max, Math.abs(x));
    dire(Math.min(1, max * 2.5));
  }, 80);
  return () => {
    window.clearInterval(id);
    void ctx.close();
  };
}
