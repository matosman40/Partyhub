import { readAsDataUrl } from '../imite-moi/client/media-capture.js';

/** Enregistrement de voix à faible débit, arrêtable, pour les jeux qui chantent ou parlent. */
export interface VoiceRecording {
  /** La voix en data URL. Rejette si rien n’a été enregistré, ou après `cancel`. */
  done: Promise<string>;
  cancel(): void;
}

const TYPES = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/webm', 'audio/ogg;codecs=opus'];
/** Débit demandé ; un iPhone peut enregistrer plus lourd. */
const BITRATE = 48_000;

export function recordVoice(stream: MediaStream, ms: number): VoiceRecording {
  let recorder: MediaRecorder | null = null;
  let cancelled = false;
  let timer = 0;
  const release = () => stream.getTracks().forEach((track) => track.stop());
  const stop = () => {
    window.clearTimeout(timer);
    if (recorder && recorder.state !== 'inactive') recorder.stop();
    else release();
  };
  const done = new Promise<string>((resolve, reject) => {
    if (typeof MediaRecorder === 'undefined') {
      release();
      reject(new Error('Ce navigateur ne sait pas enregistrer la voix.'));
      return;
    }
    const mimeType = TYPES.find((type) => MediaRecorder.isTypeSupported?.(type));
    recorder = new MediaRecorder(stream, { ...(mimeType ? { mimeType } : {}), audioBitsPerSecond: BITRATE });
    const chunks: Blob[] = [];
    recorder.ondataavailable = (event) => {
      if (event.data.size > 0) chunks.push(event.data);
    };
    recorder.onerror = () => {
      release();
      reject(new Error('L’enregistrement a été interrompu.'));
    };
    recorder.onstop = () => {
      release();
      const blob = new Blob(chunks, { type: recorder?.mimeType || mimeType || 'audio/webm' });
      if (cancelled || blob.size === 0) reject(new Error('Rien n’a été enregistré.'));
      else readAsDataUrl(blob).then((url) => resolve(url.replace('; codecs', ';codecs')), reject);
    };
    recorder.start();
    timer = window.setTimeout(stop, ms);
  });
  return {
    done,
    cancel: () => {
      cancelled = true;
      stop();
    },
  };
}
