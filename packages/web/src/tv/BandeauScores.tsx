import type { ScoreEntry } from '@partyhub/shared';
import { Avatar } from '@partyhub/games/client';

/** Jeux de soirée qui n’affichent pas eux-mêmes les scores pendant la partie. */
const JEUX: ReadonlySet<string> = new Set(['zero-dignite', 'sur-le-front', 'patate-chaude', 'mort-de-rire']);

/** Bandeau du bas de la TV : la tête et les points de chacun, sans attendre la fin. */
export function BandeauScores({ gameId, publicState }: { gameId: string; publicState: unknown }) {
  const state = publicState as { phase?: string; ia?: boolean; ranking?: ScoreEntry[] } | null;
  const ranking = state?.ranking;
  if (!JEUX.has(gameId) || !Array.isArray(ranking) || ranking.length === 0) return null;
  if (state?.phase === 'final' || state?.phase === 'ready') return null;
  const enTete = ranking.some((e) => e.points > 0);
  return (
    <ul className="bandeau-scores" aria-label="Scores">
      {ranking.slice(0, 8).map((e) => (
        <li key={e.playerId} className={enTete && e.rank === 1 ? 'is-tete' : undefined}>
          <Avatar name={e.name} />
          <span>{e.name}</span>
          <strong>{e.points}</strong>
        </li>
      ))}
      {state?.ia && (
        <li className="is-ia" title="Des cartes inédites ont été écrites pour cette partie">
          <span>✨ Cartes inédites</span>
        </li>
      )}
    </ul>
  );
}
