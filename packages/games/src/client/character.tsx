import { useId, useMemo } from 'react';
import {
  CHARACTER_EXPRESSIONS,
  characterColors,
  hashText,
  resolveLook,
  type CharacterExpression,
  type CharacterMood,
  type CharacterSpec,
} from '@partyhub/shared';
import { usePackInfo } from './character-packs.js';
import { PackFigure } from './character-pack-figure.js';
import { BOUCHES, COIFFURES, CRANE, LUNETTES, MOUSTACHE, SOURCILS, YEUX } from './tetes.data.js';

/**
 * Personnage dessiné en SVG : un corps articulé (bras, jambes, tête) dont la pose change avec l’humeur, et une tête
 * composée des pièces « Adventurer » de Lisa Wischofsky (CC BY 4.0). Le trait noir du corps est un trait plus épais
 * posé sous la couleur.
 * Aucune donnée libre n’arrive ici : tout passe par les index validés de `CharacterSpec`.
 */

const INK = '#120a22';
const PANTALON = '#2d2766';
const CHAUSSURE = '#ffffff';
const CX = 110;

type Pair = readonly [number, number];

/** Yeux, sourcils et bouche : numéros des pièces de tetes.data.ts. */
type Visage = readonly [yeux: string, sourcils: string, bouche: string];

interface Pose {
  /** Angles (degrés) du bras gauche / droit : épaule puis avant-bras, depuis la verticale. */
  L: Pair;
  R: Pair;
  /** Angles des jambes gauche / droite : cuisse puis mollet. */
  LL: Pair;
  RL: Pair;
  tilt: number;
  bounce: number;
  visage: Visage;
  wave?: boolean;
  sparkles?: boolean;
}

/** Visage de chaque expression du profil (au repos). */
const EXPRESSION_FACE: Record<CharacterExpression, Visage> = {
  calme: ['24', '10', '02'],
  souriant: ['25', '12', '23'],
  rieur: ['19', '13', '26'],
  clin: ['21', '09', '27'],
  triste: ['15', '07', '14'],
  etonne: ['26', '12', '03'],
};

/** Sans expression choisie, chacun garde son petit air à lui. */
const AIRS: readonly Visage[] = [
  ['24', '10', '02'],
  ['05', '08', '22'],
  ['04', '06', '19'],
  ['01', '12', '30'],
  ['12', '09', '10'],
  ['18', '05', '02'],
];

/**
 * Visage à montrer : celui qui est demandé (émotion du salon), sinon l’expression du profil.
 * L’expression du profil ne se voit qu’au repos : une attitude (joie, danse…) garde son visage.
 */
export function faceOf(
  spec: CharacterSpec,
  mood: CharacterMood,
  face?: CharacterExpression,
): CharacterExpression | undefined {
  if (face) return face;
  if (mood !== 'idle' || spec.expression === undefined) return undefined;
  return CHARACTER_EXPRESSIONS[spec.expression];
}

/** Une humeur par moment de jeu : idle au repos, joy, sad, wave (main levée), dance. */
const POSES: Record<CharacterMood, Pose> = {
  idle: {
    L: [-22, -10],
    R: [22, 10],
    LL: [-4, -2],
    RL: [4, 2],
    tilt: 0,
    bounce: 0,
    visage: AIRS[0]!,
  },
  joy: {
    L: [-155, -170],
    R: [155, 170],
    LL: [-14, -6],
    RL: [14, 6],
    tilt: -6,
    bounce: -10,
    sparkles: true,
    visage: ['19', '13', '26'],
  },
  sad: {
    L: [-18, -8],
    R: [18, 8],
    LL: [-4, -2],
    RL: [4, 2],
    tilt: 14,
    bounce: 6,
    visage: ['15', '07', '14'],
  },
  wave: {
    L: [-22, -12],
    R: [128, 168],
    LL: [-6, -4],
    RL: [6, 4],
    tilt: -4,
    bounce: 0,
    wave: true,
    visage: ['23', '12', '28'],
  },
  dance: {
    L: [-70, -125],
    R: [40, 12],
    LL: [-22, -6],
    RL: [26, 4],
    tilt: 8,
    bounce: -4,
    visage: ['22', '09', '16'],
  },
};

const rad = (deg: number) => (deg * Math.PI) / 180;
const f = (n: number) => n.toFixed(1);

/** Deux segments articulés : renvoie le tracé et la position de l’extrémité. */
function limb(x0: number, y0: number, a1: number, l1: number, a2: number, l2: number) {
  const x1 = x0 + l1 * Math.sin(rad(a1));
  const y1 = y0 + l1 * Math.cos(rad(a1));
  const x2 = x1 + l2 * Math.sin(rad(a2));
  const y2 = y1 + l2 * Math.cos(rad(a2));
  return { d: `M${f(x0)} ${f(y0)} L${f(x1)} ${f(y1)} L${f(x2)} ${f(y2)}`, end: [x2, y2] as const };
}

/** Membre dessiné : trait noir épais dessous, couleur par-dessus. */
function Limb({ d, color, width }: { d: string; color: string; width: number }) {
  return (
    <>
      <path d={d} stroke={INK} strokeWidth={width + 8} fill="none" strokeLinecap="round" strokeLinejoin="round" />
      <path d={d} stroke={color} strokeWidth={width} fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </>
  );
}

/** Centre et rayon du crâne dans le dessin d’origine, puis dans le personnage. */
const CRANE_X = 377;
const CRANE_Y = 387;
const RAYON = 60;
const ECHELLE = RAYON / 222;

/** Pièces fournies avec l’application, jamais saisies : seules les deux teintes, tirées de listes fermées, varient. */
function tete(visage: Visage, coiffure: string, peau: string, cheveux: string, poil: number, lunettes: string): string {
  const [yeux, sourcils, bouche] = visage;
  const barbe =
    poil === 2
      ? '<path d="M326 540c22 92 104 158 208 162 108 4 192-62 216-150-40 34-84 24-116 8-44-22-120-22-164 0-52 22-110 14-144-20Z" fill="@cheveux" stroke="#000" stroke-width="11" stroke-linejoin="round"/>'
      : '';
  const traits = [
    barbe,
    YEUX[yeux],
    SOURCILS[sourcils],
    BOUCHES[bouche],
    poil === 1 ? MOUSTACHE : '',
    COIFFURES[coiffure],
    LUNETTES[lunettes],
  ];
  return `${CRANE}<g transform="translate(-161 -83)">${traits.map((t) => t ?? '').join('')}</g>`
    .replaceAll('@peau', peau)
    .replaceAll('@cheveux', cheveux);
}

/** Sous une casquette, une coiffure haute s’aplatit au lieu de passer au travers. */
const SOUS_CASQUETTE: Record<string, string> = {
  spiky: 'short',
  crete: 'short',
  brosse: 'short',
  curly: 'boucles',
  bun: 'short',
  macarons: 'couettes',
};

/** Motif du haut : une étoile, des rayures, un cœur, des pois, une cravate ou un éclair. */
function Motif({ n, y, clip }: { n: number; y: number; clip: string }) {
  const encre = { stroke: INK, strokeWidth: 3, strokeLinejoin: 'round' as const };
  const c = y + 58;
  if (n === 1) {
    return (
      <g clipPath={`url(#${clip})`} fill="#fff" opacity={0.75}>
        {[34, 56, 78].map((d) => (
          <rect key={d} x={CX - 50} y={y + d} width={100} height={10} />
        ))}
      </g>
    );
  }
  if (n === 3) {
    return (
      <g clipPath={`url(#${clip})`} fill="#fff" opacity={0.7}>
        {[0, 1, 2, 3, 4, 5, 6, 7, 8].map((k) => (
          <circle key={k} cx={CX - 30 + (k % 3) * 30} cy={y + 38 + Math.floor(k / 3) * 24} r={6} />
        ))}
      </g>
    );
  }
  if (n === 4) {
    return <path d={`M${CX - 8} ${y + 14} h16 l-4 12 l10 38 l-14 14 l-14 -14 l10 -38 Z`} fill="#ff3d8b" {...encre} />;
  }
  const d =
    n === 2
      ? `M${CX} ${c + 18} C${CX - 34} ${c - 6} ${CX - 16} ${c - 24} ${CX} ${c - 8} C${CX + 16} ${c - 24} ${CX + 34} ${c - 6} ${CX} ${c + 18}Z`
      : n === 5
        ? `M${CX + 6} ${c - 22} L${CX - 16} ${c + 4} H${CX - 2} L${CX - 6} ${c + 22} L${CX + 16} ${c - 6} H${CX + 2}Z`
        : `M${CX} ${c - 20} l6 13 14 2 -10 10 2 14 -12 -7 -12 7 2 -14 -10 -10 14 -2Z`;
  return <path d={d} fill={n === 2 ? '#fff' : '#ffe27a'} {...encre} />;
}

/** Accessoires : posés sur la tête (ou sur le visage, pour les lunettes). */
function Accessory({ kind, hy }: { kind: string; hy: number }) {
  const ink = { stroke: INK, strokeWidth: 4, strokeLinejoin: 'round' as const };
  switch (kind) {
    case 'party':
      return (
        <>
          <path d={`M${CX - 22} ${hy - 44} L${CX + 2} ${hy - 94} L${CX + 22} ${hy - 44}Z`} fill="#ff3d8b" {...ink} />
          <circle cx={CX + 2} cy={hy - 94} r={8} fill="#ffe27a" stroke={INK} strokeWidth={3} />
        </>
      );
    case 'crown':
      return (
        <path
          d={`M${CX - 40} ${hy - 40} L${CX - 44} ${hy - 68} L${CX - 22} ${hy - 52} L${CX} ${hy - 76} L${CX + 22} ${hy - 52} L${CX + 44} ${hy - 68} L${CX + 40} ${hy - 40}Z`}
          fill="#ffc83d"
          {...ink}
        />
      );
    case 'cap':
      return (
        <>
          <path
            d={`M${CX - 50} ${hy - 14} Q${CX - 48} ${hy - 56} ${CX} ${hy - 54} Q${CX + 48} ${hy - 56} ${CX + 50} ${hy - 14}Z`}
            fill="#8b5cff"
            {...ink}
          />
          <path
            d={`M${CX + 14} ${hy - 22} Q${CX + 62} ${hy - 26} ${CX + 62} ${hy - 10} Q${CX + 40} ${hy - 12} ${CX + 14} ${hy - 14}Z`}
            fill="#8b5cff"
            {...ink}
          />
        </>
      );
    case 'horns':
      return (
        <>
          <path
            d={`M${CX - 40} ${hy - 32} Q${CX - 58} ${hy - 54} ${CX - 42} ${hy - 78} Q${CX - 36} ${hy - 56} ${CX - 16} ${hy - 48}Z`}
            fill="#ff3d4f"
            {...ink}
          />
          <path
            d={`M${CX + 40} ${hy - 32} Q${CX + 58} ${hy - 54} ${CX + 42} ${hy - 78} Q${CX + 36} ${hy - 56} ${CX + 16} ${hy - 48}Z`}
            fill="#ff3d4f"
            {...ink}
          />
        </>
      );
    case 'halo':
      return (
        <>
          <ellipse cx={CX} cy={hy - 72} rx={34} ry={9} fill="none" stroke={INK} strokeWidth={13} />
          <ellipse cx={CX} cy={hy - 72} rx={34} ry={9} fill="none" stroke="#ffd84d" strokeWidth={6} />
        </>
      );
    case 'headphones':
      return (
        <>
          <path
            d={`M${CX - 54} ${hy + 4} Q${CX - 56} ${hy - 66} ${CX} ${hy - 64} Q${CX + 56} ${hy - 66} ${CX + 54} ${hy + 4}`}
            stroke={INK}
            strokeWidth={12}
            fill="none"
          />
          <path
            d={`M${CX - 54} ${hy + 4} Q${CX - 56} ${hy - 66} ${CX} ${hy - 64} Q${CX + 56} ${hy - 66} ${CX + 54} ${hy + 4}`}
            stroke="#ff3d8b"
            strokeWidth={5}
            fill="none"
          />
          <circle cx={CX - 54} cy={hy + 8} r={14} fill="#ff3d8b" {...ink} />
          <circle cx={CX + 54} cy={hy + 8} r={14} fill="#ff3d8b" {...ink} />
        </>
      );
    case 'bow':
      return (
        <>
          <path d={`M${CX + 40} ${hy - 44} L${CX + 70} ${hy - 60} L${CX + 70} ${hy - 28}Z`} fill="#ff3d8b" {...ink} />
          <path d={`M${CX + 40} ${hy - 44} L${CX + 10} ${hy - 60} L${CX + 10} ${hy - 28}Z`} fill="#ff3d8b" {...ink} />
          <circle cx={CX + 40} cy={hy - 44} r={6} fill="#ffe27a" stroke={INK} strokeWidth={3} />
        </>
      );
    case 'flower':
      return (
        <>
          {[0, 1, 2, 3, 4].map((k) => {
            const a = rad(k * 72);
            return (
              <circle
                key={k}
                cx={CX + 44 + 8 * Math.cos(a)}
                cy={hy - 42 + 8 * Math.sin(a)}
                r={7}
                fill="#fff"
                stroke={INK}
                strokeWidth={3}
              />
            );
          })}
          <circle cx={CX + 44} cy={hy - 42} r={6} fill="#ffc83d" stroke={INK} strokeWidth={3} />
        </>
      );
    default:
      return null;
  }
}

function Star({ x, y }: { x: number; y: number }) {
  return (
    <path
      d={`M${x} ${y - 9} L${x + 3} ${y - 3} L${x + 9} ${y} L${x + 3} ${y + 3} L${x} ${y + 9} L${x - 3} ${y + 3} L${x - 9} ${y} L${x - 3} ${y - 3}Z`}
      fill="#ffe27a"
      stroke={INK}
      strokeWidth={2}
    />
  );
}

export interface CharacterProps {
  spec: CharacterSpec;
  mood?: CharacterMood;
  /** Visage demandé pour un instant (émotion du salon). Absent : l’expression du profil, au repos. */
  face?: CharacterExpression;
  /** `bust` : tête et buste, pour les bulles d’avatar. `full` : personnage entier. */
  framing?: 'full' | 'bust';
  /** Texte alternatif ; absent, le personnage est décoratif. */
  label?: string;
  className?: string;
}

const FRAMES = {
  full: { viewBox: '-20 -44 260 340', ratio: 340 / 260 },
  bust: { viewBox: '10 -46 200 200', ratio: 1 },
} as const;

/** Personnage dessiné (listes fermées). Le point d’entrée public est `Character`, qui gère aussi les packs. */
function DrawnCharacter({ spec, mood = 'idle', framing = 'full', label, className, face }: CharacterProps) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const c = characterColors(spec);
  const key = faceOf(spec, mood, face);
  const P = POSES[mood];
  const air = hashText(`${spec.body}.${spec.skin}.${spec.hair}.${spec.hairColor}`);
  const visage = key ? EXPRESSION_FACE[key] : mood === 'idle' ? AIRS[air % AIRS.length]! : P.visage;
  const bob = P.bounce;
  const hy = 54 + bob;
  const haut = 106 + bob;
  const frame = FRAMES[framing];
  const body = c.body;
  const coiffure = c.accessory === 'cap' ? (SOUS_CASQUETTE[c.hairStyle] ?? c.hairStyle) : c.hairStyle;
  const dessin = useMemo(
    () => ({ __html: tete(visage, coiffure, c.skin, c.hair, spec.facialHair ?? 0, c.accessory) }),
    [visage, coiffure, c.skin, c.hair, spec.facialHair, c.accessory],
  );

  const shoulderL = [CX - 34, 118 + bob] as const;
  const shoulderR = [CX + 34, 118 + bob] as const;
  const hipL = [CX - 14, 186 + bob] as const;
  const hipR = [CX + 14, 186 + bob] as const;

  const legL = limb(hipL[0], hipL[1], P.LL[0], 48, P.LL[1], 42);
  const legR = limb(hipR[0], hipR[1], P.RL[0], 48, P.RL[1], 42);
  const armL = limb(shoulderL[0], shoulderL[1], P.L[0], 52, P.L[1], 48);
  const armR = limb(shoulderR[0], shoulderR[1], P.R[0], 52, P.R[1], 48);

  const gradId = `g${uid}`;
  const clipId = `c${uid}`;

  return (
    <svg
      className={`chara chara--${mood}${className ? ` ${className}` : ''}`}
      viewBox={frame.viewBox}
      style={{ width: '100%', height: 'auto', display: 'block', aspectRatio: `${1 / frame.ratio}` }}
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      focusable="false"
    >
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={shade(body, 1.2)} />
          <stop offset=".55" stopColor={body} />
          <stop offset="1" stopColor={shade(body, 0.72)} />
        </linearGradient>
        <clipPath id={clipId}>
          <rect x={CX - 42} y={haut + 2} width={84} height={100} rx={36} />
        </clipPath>
      </defs>

      {/* ombre au sol (plein cadre seulement) */}
      {framing === 'full' && <ellipse cx={CX} cy={284} rx={56} ry={8} fill="rgba(0,0,0,.3)" />}

      {/* jambes, puis bras : sous le torse */}
      {framing === 'full' && (
        <>
          <Limb d={legL.d} color={PANTALON} width={26} />
          <Limb d={legR.d} color={PANTALON} width={26} />
          <ellipse
            cx={legL.end[0]}
            cy={legL.end[1] + 8}
            rx={19}
            ry={11}
            fill={CHAUSSURE}
            stroke={INK}
            strokeWidth={3.5}
          />
          <ellipse
            cx={legR.end[0]}
            cy={legR.end[1] + 8}
            rx={19}
            ry={11}
            fill={CHAUSSURE}
            stroke={INK}
            strokeWidth={3.5}
          />
        </>
      )}
      <Limb d={armL.d} color={shade(body, 0.88)} width={22} />
      <Limb d={armR.d} color={shade(body, 0.88)} width={22} />

      {/* torse et vêtement */}
      <rect
        x={CX - 44}
        y={haut}
        width={88}
        height={104}
        rx={38}
        fill={`url(#${gradId})`}
        stroke={INK}
        strokeWidth={4.5}
      />
      <Motif n={(air >>> 4) % 6} y={haut} clip={clipId} />

      {/* tête, en rotation selon l’humeur */}
      <g transform={`rotate(${P.tilt} ${CX} ${hy + 48})`}>
        <g
          transform={`translate(${CX} ${hy}) scale(${ECHELLE.toFixed(4)}) translate(${-CRANE_X} ${-CRANE_Y})`}
          dangerouslySetInnerHTML={dessin}
        />
        <g
          transform={`translate(${CX} ${hy}) scale(1.16) translate(${-CX} ${-hy + (c.accessory === 'party' ? 18 : 0)})`}
        >
          <Accessory kind={c.accessory} hy={hy} />
        </g>
      </g>

      {/* mains : sur les bras */}
      <circle cx={armL.end[0]} cy={armL.end[1]} r={13} fill={c.skin} stroke={INK} strokeWidth={3.5} />
      <circle cx={armR.end[0]} cy={armR.end[1]} r={13} fill={c.skin} stroke={INK} strokeWidth={3.5} />

      {P.wave && (
        <g className="chara-wave">
          {[22, 36].map((r, k) => (
            <path
              key={r}
              d={`M${f(armR.end[0] + 14 + k * 6)} ${f(armR.end[1] - 18 - k * 4)} Q${f(armR.end[0] + r + 14 + k * 6)} ${f(armR.end[1] - 4)} ${f(armR.end[0] + 14 + k * 6)} ${f(armR.end[1] + 12)}`}
              stroke={INK}
              strokeWidth={4}
              fill="none"
              strokeLinecap="round"
            />
          ))}
        </g>
      )}

      {P.sparkles && (
        <>
          <Star x={18} y={40} />
          <Star x={200} y={60} />
          <Star x={24} y={200} />
          <Star x={196} y={190} />
        </>
      )}
    </svg>
  );
}

/** Éclaircit ou assombrit une couleur hexadécimale (facteur multiplicatif). */
function shade(hex: string, factor: number): string {
  const h = hex.replace('#', '');
  const c = (i: number) => Math.max(0, Math.min(255, Math.round(parseInt(h.slice(i, i + 2), 16) * factor)));
  return `#${[c(0), c(2), c(4)].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}

/**
 * Personnage affiché partout (avatars, éditeur, vues de jeu). Si le joueur a choisi un pack de sprites
 * déjà chargé, son sprite est montré ; sinon le personnage dessiné.
 */
export function Character(props: CharacterProps) {
  const pack = usePackInfo(props.spec.pack);
  const look = pack ? resolveLook(pack, props.spec.look) : null;
  if (pack && look) {
    return (
      <PackFigure
        pack={pack}
        look={look}
        mood={props.mood}
        face={faceOf(props.spec, props.mood ?? 'idle', props.face)}
        framing={props.framing}
        label={props.label}
        className={props.className}
      />
    );
  }
  return <DrawnCharacter {...props} />;
}
