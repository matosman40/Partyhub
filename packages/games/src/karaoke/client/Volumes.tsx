import { useEffect, useRef, useState } from 'react';
import type { KaraokeVolumes } from '../module.js';

const CURSEURS = [
  ['voix', '🎤 Voix'],
  ['musique', '🎵 Musique'],
  ['echo', '✨ Écho'],
] as const;

/** Curseurs du direct, sur le téléphone. Le doigt bouge tout de suite ; la TV suit, sans être noyée de messages. */
export function CurseursVolumes({
  volumes,
  envoyer,
}: {
  volumes: KaraokeVolumes;
  envoyer: (volumes: Partial<KaraokeVolumes>) => void;
}) {
  const [local, setLocal] = useState<Partial<KaraokeVolumes>>({});
  const minuterie = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(minuterie.current), []);
  // La valeur confirmée par la salle reprend la main.
  useEffect(() => setLocal({}), [volumes.voix, volumes.musique, volumes.echo]);
  return (
    <div className="karaoke-volumes">
      {CURSEURS.map(([cle, nom]) => (
        <label key={cle}>
          <span>{nom}</span>
          <input
            type="range"
            min={0}
            max={100}
            step={5}
            value={local[cle] ?? volumes[cle]}
            onChange={(e) => {
              const valeur = Number(e.target.value);
              setLocal((v) => ({ ...v, [cle]: valeur }));
              window.clearTimeout(minuterie.current);
              minuterie.current = window.setTimeout(() => envoyer({ [cle]: valeur }), 120);
            }}
          />
        </label>
      ))}
    </div>
  );
}

/** Les mêmes réglages sur la TV, à la télécommande : la voix à gauche de la vidéo, la musique à droite. */
export function BoutonsVolume({
  cle,
  volumes,
  envoyer,
}: {
  cle: 'voix' | 'musique';
  volumes: KaraokeVolumes;
  envoyer: (volumes: Partial<KaraokeVolumes>) => void;
}) {
  const nom = cle === 'voix' ? 'Voix' : 'Musique';
  const pas = (de: number) => envoyer({ [cle]: Math.min(100, Math.max(0, volumes[cle] + de)) });
  return (
    <div className="karaoke-tele" role="group" aria-label={`Volume : ${nom}`}>
      <button type="button" onClick={() => pas(10)} aria-label={`Monter : ${nom}`}>
        +
      </button>
      <span>
        {cle === 'voix' ? '🎤' : '🎵'} {nom}
      </span>
      <strong>{volumes[cle]}</strong>
      <button type="button" onClick={() => pas(-10)} aria-label={`Baisser : ${nom}`}>
        −
      </button>
    </div>
  );
}
