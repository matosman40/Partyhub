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
import { CORPS } from './corps.data.js';
import { BOUCHES, COIFFURES, CRANE, LUNETTES, MOUSTACHE, SOURCILS, YEUX } from './tetes.data.js';

/**
 * Personnage dessiné en SVG : un corps par humeur (corps.data.ts, une couleur par tracé) et une tête composée des pièces
 * « Adventurer » de Lisa Wischofsky (CC BY 4.0).
 * Aucune donnée libre n’arrive ici : tout passe par les index validés de `CharacterSpec`.
 */

const INK = '#120a22';
const PANTALON = '#2d2766';
const CHAUSSURE = '#ffffff';
const CX = 110;

/** Yeux, sourcils et bouche : numéros des pièces de tetes.data.ts. */
type Visage = readonly [yeux: string, sourcils: string, bouche: string];

interface Pose {
  /** Inclinaison de la tête (degrés), et hauteur du haut du cou. */
  tilt: number;
  cou: number;
  visage: Visage;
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
  idle: { tilt: 0, cou: 78, visage: AIRS[0]! },
  joy: { tilt: -5, cou: 84, sparkles: true, visage: ['19', '13', '26'] },
  sad: { tilt: 12, cou: 86, visage: ['15', '07', '14'] },
  wave: { tilt: 5, cou: 86, visage: ['23', '12', '28'] },
  dance: { tilt: -7, cou: 94, visage: ['22', '09', '16'] },
};

const rad = (deg: number) => (deg * Math.PI) / 180;

/** Centre et rayon du crâne dans le dessin d’origine, puis dans le personnage. */
const CRANE_X = 377;
const CRANE_Y = 387;
const RAYON = 54;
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

/** Motif du haut : une étoile, des rayures, un cœur, des pois, une cravate ou un éclair. Le tissu le découpe. */
function Motif({ n, x, y }: { n: number; x: number; y: number }) {
  const encre = { stroke: INK, strokeWidth: 2.5, strokeLinejoin: 'round' as const };
  if (n === 1) {
    return (
      <g fill="#fff" opacity={0.75}>
        {[-26, -10, 6, 22, 38].map((d) => (
          <rect key={d} x={x - 90} y={y + d} width={180} height={7} />
        ))}
      </g>
    );
  }
  if (n === 3) {
    return (
      <g fill="#fff" opacity={0.75}>
        {Array.from({ length: 45 }, (_, k) => (
          <circle key={k} cx={x - 64 + (k % 9) * 16} cy={y - 26 + Math.floor(k / 9) * 15} r={3.6} />
        ))}
      </g>
    );
  }
  if (n === 4) {
    return <path d={`M${x - 6} ${y - 17} h12 l-3 9 l8 28 l-11 11 l-11 -11 l8 -28 Z`} fill="#ff3d8b" {...encre} />;
  }
  const d =
    n === 2
      ? `M${x} ${y + 15} C${x - 28} ${y - 5} ${x - 13} ${y - 20} ${x} ${y - 7} C${x + 13} ${y - 20} ${x + 28} ${y - 5} ${x} ${y + 15}Z`
      : n === 5
        ? `M${x + 5} ${y - 18} L${x - 13} ${y + 3} H${x - 2} L${x - 5} ${y + 18} L${x + 13} ${y - 5} H${x + 2}Z`
        : `M${x} ${y - 17} l5 11 12 2 -8 8 2 12 -11 -6 -11 6 2 -12 -8 -8 12 -2Z`;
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
  const corps = CORPS[mood];
  // Le menton recouvre le haut du cou.
  const hy = P.cou - 46;
  const frame = FRAMES[framing];
  const body = c.body;
  const coiffure = c.accessory === 'cap' ? (SOUS_CASQUETTE[c.hairStyle] ?? c.hairStyle) : c.hairStyle;
  const dessin = useMemo(
    () => ({ __html: tete(visage, coiffure, c.skin, c.hair, spec.facialHair ?? 0, c.accessory) }),
    [visage, coiffure, c.skin, c.hair, spec.facialHair, c.accessory],
  );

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
          <path d={corps.haut} />
        </clipPath>
      </defs>

      {/* ombre au sol (plein cadre seulement) */}
      {framing === 'full' && <ellipse cx={CX} cy={284} rx={56} ry={8} fill="rgba(0,0,0,.3)" />}

      <g transform={`translate(${CX} ${P.cou})`}>
        <path d={corps.encre} fill={INK} />
        <path d={corps.pantalon} fill={PANTALON} />
        <path d={corps.blanc} fill={CHAUSSURE} />
        <path d={corps.jaune} fill="#ffe27a" />
        <path d={corps.peau} fill={c.skin} />
        <path d={corps.haut} fill={`url(#${gradId})`} />
        <g clipPath={`url(#${clipId})`}>
          <Motif n={(air >>> 4) % 6} x={corps.torse[0]} y={corps.torse[1]} />
        </g>
      </g>

      {/* tête, en rotation selon l’humeur */}
      <g transform={`rotate(${P.tilt} ${CX} ${P.cou})`}>
        <g
          transform={`translate(${CX} ${hy}) scale(${ECHELLE.toFixed(4)}) translate(${-CRANE_X} ${-CRANE_Y})`}
          dangerouslySetInnerHTML={dessin}
        />
        <g
          transform={`translate(${CX} ${hy}) scale(1.05) translate(${-CX} ${-hy + (c.accessory === 'party' ? 18 : 0)})`}
        >
          <Accessory kind={c.accessory} hy={hy} />
        </g>
      </g>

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
