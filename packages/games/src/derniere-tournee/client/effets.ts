import { soundOutput } from '../../client/audio.js';
import type { Effet } from '../module.js';

/** Joue un cri abîmé : à l’envers, en écureuil, en démon, ou dans une grotte. Renvoie de quoi l’arrêter. */
export function jouerCri(url: string, effet: Effet): () => void {
  let stopped = false;
  let stop = () => undefined as void;
  const out = soundOutput();

  const plain = () => {
    // Format que Web Audio ne sait pas décoder ici : la balise audio le lit, avec la hauteur changée.
    const audio = new Audio(url);
    audio.preservesPitch = false;
    audio.playbackRate = effet === 'grave' ? 0.65 : effet === 'echo' ? 1 : 1.6;
    void audio.play().catch(() => undefined);
    stop = () => audio.pause();
  };

  if (!out) plain();
  else {
    const { context, output } = out;
    fetch(url)
      .then((res) => res.arrayBuffer())
      .then((bytes) => context.decodeAudioData(bytes))
      .then((buffer) => {
        if (stopped) return;
        if (effet === 'envers') {
          for (let c = 0; c < buffer.numberOfChannels; c++) buffer.getChannelData(c).reverse();
        }
        const source = context.createBufferSource();
        source.buffer = buffer;
        source.playbackRate.value = effet === 'aigu' ? 1.7 : effet === 'grave' ? 0.62 : 1;
        // Un téléphone enregistre souvent faible : on remonte, sans laisser saturer.
        const gain = context.createGain();
        gain.gain.value = 2.4;
        const limiter = context.createDynamicsCompressor();
        source.connect(gain).connect(limiter).connect(output);
        if (effet === 'echo') {
          const delay = context.createDelay(1);
          delay.delayTime.value = 0.28;
          const feedback = context.createGain();
          feedback.gain.value = 0.5;
          gain.connect(delay).connect(feedback).connect(delay);
          delay.connect(limiter);
        }
        source.start();
        stop = () => {
          try {
            source.stop();
          } catch {
            /* déjà terminé */
          }
        };
      })
      .catch(() => {
        if (!stopped) plain();
      });
  }
  return () => {
    stopped = true;
    stop();
  };
}

export const NOM_EFFET: Record<Effet, string> = {
  envers: 'à l’envers',
  aigu: 'version écureuil',
  grave: 'version démon',
  echo: 'au fond d’une grotte',
};
