import { useContext, useEffect, useRef } from 'react';
import { isMuted, onMuteChange } from '../../client/audio.js';
import { PauseContext } from '../../client/hooks.js';
import { ecrireSurUneLigne } from '../../client/une-ligne.js';
import type { HostViewProps } from '../../client/types.js';
import { useChargement } from '../../doublage/client/chargement.js';
import { useImages } from '../../doublage/client/horloge.js';
import type { SousTitresPublic } from './types.js';

type Video = NonNullable<SousTitresPublic['video']>;

/** L’extrait et ses sous-titres. Celui du joueur (`trou`) ressort des sous-titres fournis. */
export function Projecteur({
  video,
  joue,
  repliques,
  lignes,
  trou,
  etiquette,
  onAction,
}: {
  video: Video;
  joue: boolean;
  repliques: SousTitresPublic['repliques'];
  lignes: string[];
  trou: number;
  etiquette: string;
  onAction: HostViewProps['onAction'];
}) {
  const el = useRef<HTMLVideoElement | null>(null);
  const texte = useRef<HTMLParagraphElement | null>(null);
  const paused = useContext(PauseContext);
  const fini = useRef(-1);
  // Seul le film compte pour le chargement : chaque lecture a sa clé, mais la vidéo reste en mémoire.
  useChargement(el, video, onAction);

  useEffect(() => {
    const v = el.current;
    if (!v || !joue || paused) return;
    v.muted = isMuted();
    v.volume = 0.9;
    v.play().catch(() => {
      v.muted = true;
      void v.play().catch(() => undefined);
    });
    const muet = onMuteChange((value) => {
      v.muted = value;
    });
    return () => {
      muet();
      v.pause();
    };
  }, [joue, video.cle, paused]);

  useImages(joue && !paused, () => {
    const v = el.current;
    if (!v) return;
    const p = (v.currentTime - video.debut) * 1000;
    if (texte.current) {
      const i = repliques.findIndex((r) => p >= r.debut && p < r.fin + 350);
      const ligne = i >= 0 ? (lignes[i] ?? '') : '';
      ecrireSurUneLigne(texte.current, ligne);
      texte.current.classList.toggle('is-invente', i === trou);
    }
    if (v.currentTime >= video.fin && fini.current !== video.cle) {
      fini.current = video.cle;
      v.pause();
      void onAction?.('fini', { cle: video.cle });
    }
  });

  return (
    <div className="db-cadre fst-cadre">
      <video ref={el} src={video.url} preload="auto" playsInline disablePictureInPicture tabIndex={-1} />
      <p className="fst-ligne" ref={texte} aria-live="off" />
      {etiquette && <p className="db-voyant is-rejeu">{etiquette}</p>}
    </div>
  );
}
