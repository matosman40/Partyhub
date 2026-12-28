import type { CharacterExpression, CharacterSpec } from '@partyhub/shared';
import { Character } from '../../client/character.js';

/** Teint de cire, chignon, cornes discrètes : le portrait officiel, commandé de son vivant. */
const ODILE: CharacterSpec = { body: 2, skin: 0, hair: 5, hairColor: 5, accessory: 4 };

const VISAGES: Record<string, CharacterExpression> = { bien: 'clin', mal: 'rieur', odile: 'souriant' };

/** Le tableau d’Odile : ses yeux et sa bouche réagissent à ce que font les héritiers. */
export function Odile({ ton }: { ton: string }) {
  return (
    <div className={`cv-odile is-${ton}`} aria-hidden="true">
      <Character spec={ODILE} framing="bust" face={VISAGES[ton] ?? 'calme'} />
      <span>Odile</span>
    </div>
  );
}
