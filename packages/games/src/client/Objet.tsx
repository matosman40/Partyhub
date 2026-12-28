import type { CSSProperties } from 'react';
import { OBJETS } from './objets.data.js';

/** Adresse de l’illustration d’un emoji, ou null s’il n’en a pas. */
export function objetUrl(emoji: string): string | null {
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

/** Objets de chaque jeu, posés autour de l’écran de la TV. */
const DECORS: Record<string, readonly string[]> = {
  'zero-dignite': ['🩲', '🤡', '🍆', '🤫', '💸', '🧦'],
  'mort-de-rire': ['💀', '🪦', '🕯️', '⚰️', '👻', '🦖'],
  'derniere-tournee': ['🍻', '📸', '🍸', '💋', '🍾', '🎤'],
  'sur-le-front': ['🤳', '🎭', '👀', '🎬', '🦖', '🍿'],
  'patate-chaude': ['🥔', '🔥', '🧨', '😱', '🍲', '💣'],
  ethylotest: ['🍺', '🥴', '👽', '🎯', '🍹', '🗿'],
  'cave-odile': ['🕯️', '🦇', '🍷', '🗝️', '🕸️', '💀'],
  doublage: ['🎬', '🍿', '🎤', '🎭', '⭐', '🎧'],
  'faux-sous-titres': ['💬', '🍿', '🎬', '🎭', '⭐', '🤡'],
  'telephone-dessine': ['✏️', '📞', '🎨', '🖍️', '📖', '😂'],
  'dessinateur-bourre': ['🍺', '🖍️', '🥴', '🙈', '🍷', '🎨'],
  bruitages: ['📢', '🐷', '🚽', '🎤', '🐔', '💨'],
  'vrai-ou-mytho': ['🤥', '😇', '🤨', '👀', '🤐', '😈'],
  'trois-manches': ['🎭', '👑', '🎩', '🃏', '⭐', '🕺'],
  'photo-impossible': ['📸', '🚽', '🧦', '⏱️', '🏃', '⭐'],
  'grand-sondage': ['📊', '❌', '🏠', '👑', '🎯', '📣'],
  'cerveau-collectif': ['🧠', '🔐', '🔎', '💡', '🧩', '🗝️'],
  'defi-synchronise': ['🫵', '⏱️', '🤝', '📸', '🤡', '🎯'],
  karaoke: ['🎤', '🎧', '🎸', '⭐', '🎶', '🪩'],
  'humour-noir': ['😈', '🃏', '🧻', '⚰️', '🤡', '😇'],
  'plutot-qui': ['👀', '😇', '😈', '👑', '🤥', '💋'],
  'bombes-party': ['💣', '🧨', '💥', '🔥', '😎', '🏆'],
  boum: ['💣', '🧨', '💥', '⏰', '😱', '🔥'],
  imposteur: ['🕶', '🤫', '👽', '👀', '🤥', '🎭'],
  'quiz-party': ['🧠', '🏆', '⚡', '🎯', '🤯', '⭐'],
};
const PAR_DEFAUT = ['🎲', '🎉', '🃏', '🏆', '🎈', '⭐'];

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
