import { useContext, useEffect } from 'react';
import { play, setMusicTension } from './audio.js';
import { PauseContext } from './hooks.js';

/** Décompte rond pour la TV : lisible du fond du canapé, rouge dans les dix dernières secondes. */
export function Cadran({ remaining, total }: { remaining: number; total: number }) {
  const seconds = Math.ceil(remaining / 1000);
  const part = total > 0 ? Math.max(0, Math.min(1, remaining / total)) : 0;
  const paused = useContext(PauseContext);
  // Les dix dernières secondes s’entendent : tic-tac, et musique qui s’emballe.
  useEffect(() => {
    if (paused || seconds > 10 || seconds < 1) return;
    play('tic');
    setMusicTension(seconds > 5 ? 1 : 2);
  }, [seconds, paused]);
  useEffect(() => () => setMusicTension(0), []);
  const around = 2 * Math.PI * 52;
  return (
    <div className={`tl-cadran${seconds <= 10 ? ' is-court' : ''}`} role="timer" aria-label={`${seconds} secondes`}>
      <svg viewBox="0 0 120 120" aria-hidden="true">
        <circle cx="60" cy="60" r="52" />
        <circle cx="60" cy="60" r="52" className="tl-arc" strokeDasharray={`${around * part} ${around}`} />
      </svg>
      <span>{seconds}</span>
    </div>
  );
}
