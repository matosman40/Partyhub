import type { CSSProperties } from 'react';
import { OBJETS } from './objets.data.js';

/** Accessoires peints pour PartyHub (`public/accessoires`), et l’emoji que chacun remplace partout. */
const ACCESSOIRES: Record<string, string | null> = {
  'appareil-photo': '📸',
  bandeau: null,
  'boule-disco': '🪩',
  'bouteille-champagne': '🍾',
  'buzzer-bleu': null,
  'buzzer-rose': null,
  canard: '🦆',
  carnet: '📖',
  casserole: '🍲',
  cerveau: '🧠',
  chevalet: '🎨',
  'coffre-fort': '🔐',
  cotillon: '🎊',
  'couronne-carton': '👑',
  crayon: '✏️',
  'detecteur-mensonge': null,
  loupe: '🔎',
  masque: '🎭',
  megaphone: '📣',
  micro: '🎤',
  projecteur: null,
  sablier: '⏱️',
  'trophee-absurde': '🏆',
  ventouse: null,
};
const PAR_EMOJI = new Map(Object.entries(ACCESSOIRES).flatMap(([nom, e]) => (e ? [[e, nom] as const] : [])));

/** Adresse de l’illustration d’un emoji ou d’un accessoire, ou null s’il n’en a pas. */
export function objetUrl(emoji: string): string | null {
  const accessoire = emoji in ACCESSOIRES ? emoji : PAR_EMOJI.get(emoji.trim());
  if (accessoire) return `/accessoires/${accessoire}.webp`;
  const code = [...emoji.trim()]
    .map((c) => c.codePointAt(0)!.toString(16).padStart(4, '0'))
    .filter((c) => c !== 'fe0f')
    .join('-');
  return OBJETS.has(code) ? `/objets/${code}.webp` : null;
}

/** Emoji dessiné en relief, à la taille du texte. Sans illustration, l’emoji du téléphone est gardé. Décoratif. */
export function Objet({ e }: { e: string }) {
  const url = objetUrl(e);
  return url ? <img className="objet" src={url} alt="" draggable={false} /> : <>{e}</>;
}

export type Humeur = 'neutre' | 'victoire' | 'defaite' | 'gene' | 'amoche';

/** Le présentateur de la soirée. Décoratif : ce qu’il pense est toujours écrit à côté. */
export function Animateur({ humeur }: { humeur: Humeur }) {
  return (
    <img key={humeur} className={`animateur is-${humeur}`} src={`/animateur/${humeur}.webp`} alt="" draggable={false} />
  );
}

/** La savante du Cerveau collectif. Décorative elle aussi. */
export function Savante({ contente }: { contente: boolean }) {
  const pose = contente ? 'victoire' : 'neutre';
  return <img key={pose} className="animateur is-savante" src={`/savante/${pose}.webp`} alt="" draggable={false} />;
}

export const PERSONNAGES = ['artiste', 'detective', 'photographe', 'bruiteur', 'mytho'] as const;

/** Un personnage au bord des écrans d’annonce, là où il ne cache ni réponse ni photo. Décoratif. */
export function Personnage({ nom }: { nom: (typeof PERSONNAGES)[number] }) {
  return <img className="animateur" src={`/personnages/${nom}.webp`} alt="" draggable={false} />;
}

/** Objets de chaque jeu, posés autour de l’écran de la TV. */
export const DECORS: Record<string, readonly string[]> = {
  'zero-dignite': ['🩲', '🤡', '🍆', '🤫', '💸', '🧦'],
  'mort-de-rire': ['💀', '🪦', '🕯️', '⚰️', '👻', '🦖'],
  'derniere-tournee': ['🍻', '📸', '🍸', '💋', '🍾', '🎤'],
  'sur-le-front': ['🤳', '🎭', '👀', '🎬', '🦖', '🍿'],
  'patate-chaude': ['🥔', '🔥', '🧨', '😱', '🍲', '💣'],
  ethylotest: ['🍺', '🥴', '👽', '🎯', '🍹', '🗿'],
  'cave-odile': ['🕯️', '🦇', '🍷', '🗝️', '🕸️', '💀'],
  doublage: ['🎬', '🍿', '🎤', '🎭', '⭐', '🎧'],
  'faux-sous-titres': ['💬', '🍿', '🎬', '🎭', '⭐', '🤡'],
  'bruitage-humain': ['micro', '😱', '🚨', 'megaphone', '👻', '💨'],
  'sons-impossibles': ['🎧', '🐷', 'megaphone', '🎤', '🐔', '🚨'],
  'cinema-interactif': ['🍿', '🪦', '🎬', '👻', 'projecteur', '😱'],
  'realisateur-fou': ['🎬', 'megaphone', '🍿', '🤡', '🏆', 'projecteur'],
  outils: ['🎲', '🏆', 'buzzer-rose', 'buzzer-bleu', '🃏', '🎯'],
  'grand-doublage': ['🎤', '🎧', '🎬', 'megaphone', '🎭', '🦆'],
  'qui-suis-je-cinema': ['🕶️', '🎬', '🎭', 'loupe', '🍿', '👀'],
  'enquete-impossible': ['🔎', '🔪', 'carnet', '🗝️', '💀', '👀'],
  'phrase-qui-tue': ['🔪', '💀', '⚰️', 'megaphone', '😈', '🤡'],
  'bluff-collectif': ['🎭', '🤥', 'detecteur-mensonge', '👀', 'loupe', '😇'],
  'nimporte-quoi': ['🤯', 'megaphone', '🍿', '🤡', 'loupe', '👀'],
  'vo-massacree': ['🎬', 'micro', '💬', 'megaphone', '🍿', 'masque'],
  'telephone-dessine': ['crayon', 'carnet', 'chevalet', '😂', 'megaphone', '🤯'],
  'dessinateur-bourre': ['bandeau', 'chevalet', '🍺', '🥴', 'crayon', '🍷'],
  bruitages: ['micro', 'canard', 'ventouse', 'casserole', '🐷', '💨'],
  'vrai-ou-mytho': ['detecteur-mensonge', '🤥', '😇', '👀', 'projecteur', '😈'],
  'trois-manches': ['masque', 'couronne-carton', '🎩', 'sablier', 'projecteur', '⭐'],
  'photo-impossible': ['appareil-photo', 'ventouse', '🧦', 'sablier', 'projecteur', 'canard'],
  'grand-sondage': ['buzzer-rose', 'buzzer-bleu', 'megaphone', 'trophee-absurde', 'micro', 'couronne-carton'],
  'cerveau-collectif': ['cerveau', 'coffre-fort', 'loupe', '🗝️', '🤯', 'sablier'],
  'defi-synchronise': ['sablier', 'appareil-photo', 'buzzer-rose', '🤡', 'buzzer-bleu', '🎯'],
  karaoke: ['🎤', '🎧', '🎸', '⭐', '🎶', '🪩'],
  'humour-noir': ['😈', '🃏', '🧻', '⚰️', '🤡', '😇'],
  'plutot-qui': ['👀', '😇', '😈', '👑', '🤥', '💋'],
  'bombes-party': ['💣', '🧨', '💥', '🔥', '😎', '🏆'],
  boum: ['💣', '🧨', '💥', '⏰', '😱', '🔥'],
  imposteur: ['🕶', '🤫', '👽', '👀', '🤥', '🎭'],
  'quiz-party': ['🧠', '🏆', '⚡', '🎯', '🤯', '⭐'],
};
const PAR_DEFAUT = ['🎲', 'cotillon', '🃏', 'trophee-absurde', '🎈', 'boule-disco'];

/** Décor flottant : ne prend ni clic ni place, et se tait pour les lecteurs d’écran. */
export function DecorObjets({ gameId, discret = false }: { gameId: string; discret?: boolean }) {
  return (
    <div className={`decor-objets${discret ? ' is-discret' : ''}`} aria-hidden="true">
      {(DECORS[gameId] ?? PAR_DEFAUT).map((e, i) => (
        <img
          key={e}
          src={objetUrl(e) ?? ''}
          alt=""
          style={{ '--i': i } as CSSProperties}
          className={`place-${i + 1}`}
        />
      ))}
    </div>
  );
}
