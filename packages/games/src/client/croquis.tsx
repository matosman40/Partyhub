import { useRef, useState, type PointerEvent } from 'react';
import { chemin, COULEURS, EPAISSEURS, TRAITS_MAX, type Trait } from '../common/croquis.js';

/** Dessin sur sa feuille. `anime` : les traits se tracent l’un après l’autre. */
export function CroquisVue({
  traits,
  anime = false,
  label,
}: {
  traits: readonly Trait[];
  anime?: boolean;
  label: string;
}) {
  return (
    <svg className={`mj-feuille ${anime ? 'is-anime' : ''}`} viewBox="0 0 1000 1000" role="img" aria-label={label}>
      <Traits traits={traits} anime={anime} />
    </svg>
  );
}

function Traits({ traits, anime = false }: { traits: readonly Trait[]; anime?: boolean }) {
  return (
    <>
      {traits.map((t, i) => (
        <path
          key={i}
          d={chemin(t.p)}
          pathLength={anime ? 1 : undefined}
          fill="none"
          stroke={COULEURS[t.c]}
          strokeWidth={t.l}
          strokeLinecap="round"
          strokeLinejoin="round"
          style={anime ? { animationDelay: `${(i * 2400) / Math.max(1, traits.length)}ms` } : undefined}
        />
      ))}
    </>
  );
}

const ECART = 7;

/**
 * Feuille à dessiner au doigt. `aveugle` : l’écran reste noir et sans outil, le dessinateur a les yeux fermés.
 * `onTrait` suit le trait en cours, `onChange` donne le dessin à chaque trait fini.
 */
export function CroquisPad({
  aveugle = false,
  onChange,
  onTrait,
}: {
  aveugle?: boolean;
  onChange?: (traits: Trait[]) => void;
  onTrait?: (n: number, trait: Trait, fini: boolean) => void;
}) {
  const [traits, setTraits] = useState<Trait[]>([]);
  const [encours, setEncours] = useState<Trait | null>(null);
  const [couleur, setCouleur] = useState(0);
  const [taille, setTaille] = useState(1);
  // Le doigt va plus vite que l’affichage : le trait en cours vit ici.
  const vif = useRef<Trait | null>(null);
  const doigt = useRef<number | null>(null);

  const point = (e: PointerEvent<SVGSVGElement>): [number, number] => {
    const r = e.currentTarget.getBoundingClientRect();
    const borne = (v: number) => Math.min(1000, Math.max(0, Math.round(v)));
    return [borne(((e.clientX - r.left) / r.width) * 1000), borne(((e.clientY - r.top) / r.height) * 1000)];
  };
  const garder = (t: Trait[]) => {
    setTraits(t);
    onChange?.(t);
  };
  const debut = (e: PointerEvent<SVGSVGElement>) => {
    if (doigt.current !== null || traits.length >= TRAITS_MAX) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    doigt.current = e.pointerId;
    vif.current = { c: aveugle ? 0 : couleur, l: aveugle ? 18 : EPAISSEURS[taille]!, p: point(e) };
    setEncours(vif.current);
  };
  const suite = (e: PointerEvent<SVGSVGElement>) => {
    const t = vif.current;
    if (!t || doigt.current !== e.pointerId || t.p.length >= 1598) return;
    const [x, y] = point(e);
    if (Math.hypot(x - t.p[t.p.length - 2]!, y - t.p[t.p.length - 1]!) < ECART) return;
    vif.current = { ...t, p: [...t.p, x, y] };
    setEncours(vif.current);
    onTrait?.(traits.length, vif.current, false);
  };
  const fin = (e: PointerEvent<SVGSVGElement>) => {
    const t = vif.current;
    if (!t || doigt.current !== e.pointerId) return;
    doigt.current = null;
    vif.current = null;
    setEncours(null);
    onTrait?.(traits.length, t, true);
    garder([...traits, t]);
  };

  return (
    <div className={`mj-dessin ${aveugle ? 'is-aveugle' : ''}`}>
      <svg
        className="mj-feuille"
        viewBox="0 0 1000 1000"
        role="img"
        aria-label="Feuille à dessiner"
        onPointerDown={debut}
        onPointerMove={suite}
        onPointerUp={fin}
        onPointerCancel={fin}
      >
        {!aveugle && <Traits traits={encours ? [...traits, encours] : traits} />}
      </svg>
      {!aveugle && (
        <div className="mj-outils">
          <div role="group" aria-label="Couleurs">
            {COULEURS.map((c, i) => (
              <button
                key={c}
                type="button"
                className="mj-couleur"
                style={{ background: c }}
                aria-label={`Couleur ${i + 1}`}
                aria-pressed={couleur === i}
                onClick={() => setCouleur(i)}
              />
            ))}
          </div>
          <div role="group" aria-label="Trait">
            {['Fin', 'Moyen', 'Épais'].map((t, i) => (
              <button
                key={t}
                type="button"
                className={`btn small ${taille === i ? 'primary' : ''}`}
                aria-pressed={taille === i}
                onClick={() => setTaille(i)}
              >
                {t}
              </button>
            ))}
            <button
              type="button"
              className="btn small"
              disabled={traits.length === 0}
              onClick={() => garder(traits.slice(0, -1))}
            >
              Annuler
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
