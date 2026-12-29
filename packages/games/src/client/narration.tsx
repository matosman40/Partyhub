import { useEffect, useRef, useState } from 'react';
import { LETTRES_PAR_SECONDE } from '../common/narration.js';
import { adresseMedia } from '../web/medias.js';
import { isMuted, onMuteChange } from './audio.js';

/**
 * Le narrateur : le texte s’écrit au rythme de la voix. Avec une clé ElevenLabs, `voix` est le fichier à jouer. Sans
 * elle, la voix du navigateur prend le relais si la TV en a une française ; sinon, on lit.
 */
export function Narration({ texte, voix, className = '' }: { texte: string; voix: string | null; className?: string }) {
  const [n, setN] = useState(0);
  const son = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    setN(0);
    const depart = performance.now();
    const id = window.setInterval(() => {
      const lettres = Math.floor(((performance.now() - depart) / 1000) * LETTRES_PAR_SECONDE);
      setN(lettres);
      if (lettres >= texte.length) window.clearInterval(id);
    }, 60);
    let parler: SpeechSynthesisUtterance | null = null;
    const synthese = typeof window.speechSynthesis === 'undefined' ? null : window.speechSynthesis;
    if (voix) {
      const a = new Audio(adresseMedia(voix));
      a.muted = isMuted();
      son.current = a;
      void a.play().catch(() => undefined);
    } else if (synthese && !isMuted()) {
      const francaise = synthese.getVoices().find((v) => v.lang.toLowerCase().startsWith('fr'));
      if (francaise) {
        parler = new SpeechSynthesisUtterance(texte);
        parler.voice = francaise;
        parler.pitch = 0.6;
        parler.rate = 0.95;
        synthese.speak(parler);
      }
    }
    const muet = onMuteChange((v) => {
      if (son.current) son.current.muted = v;
      if (v && parler) synthese?.cancel();
    });
    return () => {
      window.clearInterval(id);
      muet();
      son.current?.pause();
      son.current = null;
      if (parler) synthese?.cancel();
    };
  }, [texte, voix]);

  return (
    <p className={`narration ${className}`}>
      <span>{texte.slice(0, n)}</span>
      {/* Le reste occupe déjà sa place : les lignes ne sautent pas pendant que le texte s’écrit. */}
      <span className="narration-reste" aria-hidden="true">
        {texte.slice(n)}
      </span>
    </p>
  );
}

/** Musique d’ambiance d’un jeu, douce, sous la voix. `nom` : un fichier `ambiance-…` de l’application. */
export function Ambiance({ nom, volume = 0.22 }: { nom: string; volume?: number }) {
  const el = useRef<HTMLAudioElement | null>(null);
  useEffect(() => {
    const a = el.current;
    if (!a) return;
    a.volume = volume;
    a.muted = isMuted();
    void a.play().catch(() => undefined);
    return onMuteChange((v) => {
      a.muted = v;
    });
  }, [nom, volume]);
  return <audio ref={el} src={`/sons/ambiance-${nom}.mp3`} loop preload="auto" />;
}
