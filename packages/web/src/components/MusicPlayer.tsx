import { useEffect, useRef } from 'react';
import { isMuted, musicTension, onMusicTension, SoundToggle } from '@partyhub/games/client';
import {
  loadSoundSettings,
  profileMusicFactor,
  musicFile,
  useActiveMusicDoux,
  useActiveMusicFile,
  useActiveMusicSlot,
  useMuted,
  usePublicSounds,
} from '../sounds.js';

/** Vitesse de la piste selon la tension : plus rapide et plus aiguë, comme un manège qui s’emballe. */
const VITESSES = [1, 1.12, 1.28];

/**
 * Lecteur de la musique de fond : une seule piste à la fois, celle de l’emplacement actif, en boucle.
 * Le navigateur peut refuser le démarrage avant tout geste : la lecture reprend au premier clic ou toucher.
 */
export function MusicPlayer() {
  const sounds = usePublicSounds();
  const slot = useActiveMusicSlot();
  const muted = useMuted();
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const file = useActiveMusicFile();
  const url = slot && sounds ? musicFile(slot, sounds.music[slot], file) : null;
  // Pendant la partie, la musique passe derrière les voix.
  const doux = useActiveMusicDoux();
  const duck = slot === 'partie' ? (doux ? 0.25 : 0.55) : 1;
  const volume = slot && sounds ? (sounds.musicVolume[slot] / 100) * profileMusicFactor() * duck : 0.5;

  useEffect(() => {
    void loadSoundSettings();
  }, []);

  useEffect(() => {
    if (!url) return;
    const audio = new Audio(url);
    audio.loop = true;
    audio.volume = volume;
    audio.preservesPitch = false;
    audio.playbackRate = VITESSES[musicTension()] ?? 1;
    audioRef.current = audio;

    // Après un refus du navigateur, `paused` peut rester faux : on ne se fie pas à lui, on retente la lecture
    // à chaque geste jusqu’à réussir, puis on retire les écouteurs.
    const detach = () => {
      document.removeEventListener('pointerdown', resume);
      document.removeEventListener('keydown', resume);
    };
    function resume() {
      if (isMuted()) return;
      audio.play().then(detach, () => undefined);
    }
    const start = () => {
      if (isMuted()) return;
      audio.play().catch(() => {
        // Lecture refusée avant un geste : on attend le premier clic ou toucher.
        document.addEventListener('pointerdown', resume);
        document.addEventListener('keydown', resume);
      });
    };
    start();

    return () => {
      detach();
      audio.pause();
      audio.removeAttribute('src');
      audioRef.current = null;
    };
    // Le bouton muet et le volume sont gérés par les effets suivants, sans relancer la piste.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url]);

  useEffect(
    () =>
      onMusicTension((value) => {
        if (audioRef.current) audioRef.current.playbackRate = VITESSES[value] ?? 1;
      }),
    [],
  );

  // Le volume se règle sans relancer la piste.
  useEffect(() => {
    const audio = audioRef.current;
    if (audio) audio.volume = volume;
  }, [volume]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    if (muted) {
      audio.pause();
    } else {
      void audio.play().catch(() => undefined);
    }
  }, [muted]);

  // Le bouton muet n’apparaît que lorsqu’une piste peut jouer, pour la couper sur place.
  if (!url) return null;
  return (
    <div className="music-toggle">
      <SoundToggle />
    </div>
  );
}
