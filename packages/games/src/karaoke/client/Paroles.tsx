import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { ligneA, type KaraokeLigne } from '../paroles.js';

/** Paroles calées sur l’extrait : la phrase à chanter, et la suivante en dessous. */
export function Paroles({
  lignes,
  decalage,
  ecoule,
}: {
  lignes: readonly KaraokeLigne[];
  decalage: number;
  ecoule: number;
}) {
  // Entre deux vues du serveur, le temps avance ici : la phrase change au bon moment, pas au quart de seconde près.
  const [, avancer] = useState(0);
  useEffect(() => {
    const id = window.setInterval(() => avancer((n) => n + 1), 80);
    return () => window.clearInterval(id);
  }, []);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const recu = useMemo(() => performance.now(), [ecoule]);
  // Partie en pause : `ecoule` ne bouge plus, et les paroles s’arrêtent avec lui.
  const instant = ecoule + Math.min(300, performance.now() - recu);
  const index = ligneA(lignes, decalage, instant);
  const debut = lignes[index]?.t ?? 0;
  const fin = lignes[index + 1]?.t ?? debut + 4000;
  const avance = Math.min(1, Math.max(0, (decalage + instant - debut) / Math.max(400, fin - debut)));
  return (
    <div className="karaoke-paroles">
      <p key={index} className="is-ici" style={{ '--avance': `${Math.round(avance * 100)}%` } as CSSProperties}>
        {lignes[index]?.texte || '♪'}
      </p>
      <p className="is-apres">{lignes[index + 1]?.texte || ''}</p>
    </div>
  );
}
