import { useEffect, useLayoutEffect, useRef, useState } from 'react';

/** Taille de l’écran TV reproduit. Le téléphone le réduit, il ne le recompose pas : on voit exactement la TV. */
export const TELE = { w: 1280, h: 720 } as const;
type Place = 'cachee' | 'haut' | 'plein';
const CLE = 'ph:tele';

function lire(): Place {
  try {
    const v = sessionStorage.getItem(CLE);
    return v === 'haut' ? 'haut' : 'cachee';
  } catch {
    return 'cachee';
  }
}

/** Échelle et rotation pour remplir la place : tenu droit, le téléphone montre la TV couchée, en plus grand. */
export function cadrage(place: Place, w: number, h: number): { echelle: number; tourne: boolean } {
  const tourne = place === 'plein' && h > w;
  const [l, hh] = tourne ? [h, w] : [w, place === 'plein' ? h : Infinity];
  return { echelle: Math.min(l / TELE.w, hh / TELE.h), tourne };
}

/**
 * L’écran de la TV dans le téléphone d’un joueur, pour qui n’a pas de TV sous les yeux : au-dessus de la manette, ou en
 * plein écran. C’est la page des spectateurs, avec sa propre connexion : la manette ne la quitte jamais.
 */
export function TeleMobile({ code }: { code: string }) {
  const [place, setPlace] = useState<Place>(lire);
  const cadre = useRef<HTMLDivElement | null>(null);
  const [taille, setTaille] = useState({ w: 360, h: 640 });

  useEffect(() => {
    try {
      sessionStorage.setItem(CLE, place === 'plein' ? 'haut' : place);
    } catch {
      /* sans effet : le choix ne survivra pas au rechargement */
    }
  }, [place]);

  useLayoutEffect(() => {
    if (place === 'cachee') return undefined;
    const mesurer = () =>
      setTaille(
        place === 'plein'
          ? { w: window.innerWidth, h: window.innerHeight }
          : { w: cadre.current?.clientWidth ?? 360, h: 0 },
      );
    mesurer();
    window.addEventListener('resize', mesurer);
    return () => window.removeEventListener('resize', mesurer);
  }, [place]);

  if (place === 'cachee')
    return (
      <button type="button" className="btn small tele-ouvrir" onClick={() => setPlace('haut')}>
        📺 Voir la TV
      </button>
    );

  const { echelle, tourne } = cadrage(place, taille.w, taille.h);
  return (
    <section className={`tele-mobile is-${place}`} aria-label="Écran de la TV">
      <div
        ref={cadre}
        className="tele-cadre"
        style={place === 'haut' ? { height: Math.round(TELE.h * echelle) } : undefined}
      >
        {/* Le même cadre dans les deux tailles : passer en plein écran ne coupe pas la connexion. */}
        <iframe
          title="Écran de la TV"
          src={`/spectate/${encodeURIComponent(code)}?tele`}
          allow="autoplay; fullscreen"
          width={TELE.w}
          height={TELE.h}
          style={{
            transform: tourne
              ? `translate(-50%, -50%) rotate(90deg) scale(${echelle})`
              : `translate(-50%, -50%) scale(${echelle})`,
          }}
        />
      </div>
      <div className="tele-boutons">
        <button type="button" className="btn small" onClick={() => setPlace(place === 'plein' ? 'haut' : 'plein')}>
          {place === 'plein' ? 'Revenir à ma manette' : 'Plein écran'}
        </button>
        {place === 'haut' && (
          <button type="button" className="btn small" onClick={() => setPlace('cachee')}>
            Cacher la TV
          </button>
        )}
      </div>
    </section>
  );
}
