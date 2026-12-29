import { useContext, useEffect, useRef, useState } from 'react';
import { isMuted, onMuteChange, play, soundOutput } from '../../client/audio.js';
import { PauseContext } from '../../client/hooks.js';
import type { DoublagePhase } from '../module.js';
import { ecrireSurUneLigne } from '../../client/une-ligne.js';
import { Bande } from './Bande.js';
import { useChargement } from './chargement.js';
import { useImages, usePosition } from './horloge.js';
import { insecable, repliqueA, type Extrait, type Video, type Voix } from './types.js';
import { jouerFond, jouerVoix, lireFond, type PisteVoix } from './voix.js';

interface FilmProps {
  phase: DoublagePhase;
  scene: Extrait;
  video: Video;
  voix: Voix | null;
  /** Musique d’ambiance du rejeu, ou vide. */
  fond: string;
  charge: boolean;
  endsAt: number;
  now: number;
  /** Rejeu avec les répliques en sous-titres, à la place de la bande. */
  sousTitres?: boolean;
  onAction?: (type: string, payload?: unknown) => Promise<{ ok: boolean; error?: string }>;
}

/** Écart toléré entre le film et l’horloge commune avant de le recaler. */
const DERIVE_S = 0.3;

/**
 * Le film sur l’écran principal. La même vidéo sert à la projection, au doublage et au rejeu : elle est déjà en mémoire
 * quand les comédiens parlent, et rien ne se recharge entre deux passages.
 */
export function Film({
  phase,
  scene,
  video,
  voix,
  fond,
  charge,
  endsAt,
  now,
  sousTitres = false,
  onAction,
}: FilmProps) {
  const el = useRef<HTMLVideoElement | null>(null);
  const cadre = useRef<HTMLDivElement | null>(null);
  const compte = useRef<HTMLParagraphElement | null>(null);
  const ligne = useRef<HTMLParagraphElement | null>(null);
  const paused = useContext(PauseContext);
  const [bloque, setBloque] = useState(false);
  const agir = useRef(onAction);
  useEffect(() => {
    agir.current = onAction;
  });
  const horloge = usePosition(endsAt, now, scene.dureeMs);
  const direct = phase === 'doublage';
  const rejeu = phase === 'rediffusion' || (phase === 'palme' && charge);
  const defile = phase === 'projection' || direct || rejeu;
  const dernierRecalage = useRef(0);
  const dernierBip = useRef(9);

  const position = useRef<() => number>(() => 0);
  position.current = () => (direct ? horloge() : ((el.current?.currentTime ?? video.debut) - video.debut) * 1000);
  const lire = useRef(() => position.current());

  useChargement(el, video, onAction);

  // Les dessins animés et les films récents sont en écran large : le cadre prend leur forme.
  useEffect(() => {
    const v = el.current;
    if (!v) return;
    const cadrer = () => {
      const forme = v.videoWidth / v.videoHeight;
      if (cadre.current && forme > 0)
        cadre.current.style.aspectRatio = String(Math.min(16 / 9, Math.max(4 / 3, forme)));
    };
    cadrer();
    v.addEventListener('loadedmetadata', cadrer);
    return () => v.removeEventListener('loadedmetadata', cadrer);
  }, []);

  // Projection : le vrai son, une fois.
  useEffect(() => {
    const v = el.current;
    if (!v || phase !== 'projection') return;
    v.currentTime = video.debut;
    v.muted = isMuted();
    v.volume = 0.9;
    v.play().catch(() => {
      v.muted = true;
      setBloque(true);
      void v.play().catch(() => undefined);
    });
    const muet = onMuteChange((value) => {
      v.muted = value;
    });
    return () => {
      muet();
      v.pause();
      setBloque(false);
    };
  }, [phase, video.cle, video.debut]);

  // Entre deux passages, l’extrait attend sur sa première image.
  useEffect(() => {
    const v = el.current;
    if (!v || defile) return;
    v.pause();
    if (v.readyState >= 1) v.currentTime = video.debut;
  }, [defile, video.debut]);

  // Rejeu : les voix partent en même temps que l’image.
  useEffect(() => {
    const v = el.current;
    if (!v || !rejeu) return;
    let arrete = false;
    let couper: (() => void) | null = null;
    const sortie = soundOutput();
    const lancer = async () => {
      const pistes: PisteVoix[] = [];
      for (const { role } of scene.roles) {
        const prise = voix?.[role];
        if (!prise || !sortie) continue;
        try {
          const son = await sortie.context.decodeAudioData(octets(prise.dataUrl));
          pistes.push({
            son,
            debut: prise.debut / 1000,
            fenetres: scene.repliques
              .filter((r) => r.role === role)
              .map((r) => [r.debut / 1000, r.fin / 1000] as const),
          });
        } catch {
          // Voix illisible : l’autre passe quand même.
        }
      }
      const musique = fond && sortie ? await lireFond(sortie.context, fond) : null;
      if (arrete) return;
      v.muted = true;
      v.currentTime = video.debut;
      v.addEventListener(
        'playing',
        () => {
          if (arrete || !sortie) return;
          const finVoix = jouerVoix(sortie.context, sortie.output, pistes, Math.max(0, v.currentTime - video.debut));
          const finFond = musique ? jouerFond(sortie.context, sortie.output, musique) : null;
          couper = () => {
            finVoix();
            finFond?.();
          };
        },
        { once: true },
      );
      await v.play().catch(() => undefined);
    };
    void lancer();
    return () => {
      arrete = true;
      couper?.();
      v.pause();
    };
    // Les voix arrivent avec la phase, et ne changent plus.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rejeu, video.cle]);

  useImages(defile && !paused, () => {
    const v = el.current;
    if (!v) return;
    if (direct) {
      const p = horloge();
      const reste = Math.ceil(-p / 1000);
      if (compte.current) compte.current.textContent = p < 0 && reste <= 3 ? String(reste) : '';
      if (reste !== dernierBip.current) {
        dernierBip.current = reste;
        if (reste >= 1 && reste <= 3) play('tic');
      }
      if (p < 0) {
        if (!v.paused) v.pause();
        // Nouvelle prise : la bobine revient au début pendant le compte à rebours.
        if (!v.seeking && Math.abs(v.currentTime - video.debut) > 0.5) v.currentTime = video.debut;
      } else if (p < scene.dureeMs) {
        v.muted = true;
        const cible = video.debut + p / 1000;
        if (v.paused) {
          v.currentTime = cible;
          void v.play().catch(() => undefined);
        } else if (Math.abs(v.currentTime - cible) > DERIVE_S && performance.now() - dernierRecalage.current > 2000) {
          dernierRecalage.current = performance.now();
          v.currentTime = cible + 0.05;
        }
      } else if (!v.paused) v.pause();
    } else if (v.currentTime >= video.fin && !v.paused) {
      v.pause();
      if (rejeu) void agir.current?.('fini', { cle: video.cle });
    }
    const i = repliqueA(scene.repliques, lire.current());
    if (cadre.current) cadre.current.dataset.parle = i >= 0 ? scene.repliques[i]!.role : '';
    if (ligne.current) {
      const texte = i >= 0 ? insecable(scene.repliques[i]!.texte) : '';
      ecrireSurUneLigne(ligne.current, texte);
    }
  });

  useEffect(() => {
    if (!paused) return;
    el.current?.pause();
    return () => {
      // Le doublage repart avec l’horloge ; les autres passages reprennent où ils en étaient.
      if (!direct && defile) void el.current?.play().catch(() => undefined);
    };
  }, [paused, direct, defile]);

  return (
    <>
      <div className={`db-cadre is-${phase}`} ref={cadre} data-parle="">
        <video ref={el} src={video.url} preload="auto" playsInline disablePictureInPicture tabIndex={-1} />
        {sousTitres && <p className="fst-ligne" ref={ligne} aria-live="off" />}
        <p className="db-compte" ref={compte} aria-hidden="true" />
        {direct && <p className="db-voyant">Ça enregistre</p>}
        {rejeu && (
          <p className="db-voyant is-rejeu">{phase === 'palme' ? 'La palme de la soirée' : 'Version doublée'}</p>
        )}
        {bloque && <p className="db-voyant is-rejeu">Touchez l’écran pour le son</p>}
      </div>
      {defile && !sousTitres && <Bande scene={scene} position={lire.current} actif={!paused} />}
    </>
  );
}

function octets(dataUrl: string): ArrayBuffer {
  const texte = atob(dataUrl.slice(dataUrl.indexOf(',') + 1));
  const out = new Uint8Array(texte.length);
  for (let i = 0; i < texte.length; i++) out[i] = texte.charCodeAt(i);
  return out.buffer;
}
