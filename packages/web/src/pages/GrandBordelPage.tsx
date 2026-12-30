import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Objet } from '@partyhub/games/client';
import { PROGRAMME_MAX, type CatalogGame } from '@partyhub/shared';
import { api } from '../api.js';
import { auHasard, basculer, garderSelection, jouable, lireSelection } from '../catalog/bordel.js';
import { launchGame } from '../catalog/launch.js';
import { PARTY_PICKS } from '../catalog/picks.js';
import { Breadcrumb } from '../components/Breadcrumb.js';
import { hasGameIcon } from '../components/gameIcons.js';
import { useMusicSlot } from '../sounds.js';

const AU_HASARD = 5;
/** Nombre de joueurs supposé pour le tirage au hasard : une petite bande. */
const JOUEURS = 4;

/** Le grand bordel : on coche des jeux, ils s’enchaînent tout seuls, et le dernier compte double. */
export function GrandBordelPage() {
  useMusicSlot('accueil');
  const navigate = useNavigate();
  const [jeux, setJeux] = useState<CatalogGame[]>([]);
  const [choisis, setChoisis] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [depart, setDepart] = useState(false);

  useEffect(() => {
    api<{ games: CatalogGame[] }>('/api/catalog')
      .then((r) => {
        // Les jeux de soirée d’abord, dans l’ordre de l’accueil ; les autres par ordre alphabétique.
        const place = (id: string) => (PARTY_PICKS.includes(id) ? PARTY_PICKS.indexOf(id) : PARTY_PICKS.length);
        const liste = r.games
          .filter(jouable)
          .sort((a, b) => place(a.id) - place(b.id) || a.name.localeCompare(b.name, 'fr'));
        setJeux(liste);
        setChoisis(lireSelection(liste));
      })
      .catch((e: Error) => setError(e.message));
  }, []);

  const selection = useMemo(() => choisis.flatMap((id) => jeux.find((g) => g.id === id) ?? []), [choisis, jeux]);
  const minutes = selection.reduce((n, g) => n + g.durationMin, 0);
  const minimum = Math.max(0, ...selection.map((g) => g.minPlayers));
  const maximum = Math.min(99, ...selection.map((g) => g.maxPlayers));

  function choisir(ids: string[]) {
    setChoisis(ids);
    garderSelection(ids);
  }

  async function lancer() {
    setDepart(true);
    setError(null);
    try {
      navigate(`/tv/${await launchGame(choisis[0]!, false, true, choisis)}`);
    } catch (err) {
      setError((err as Error).message);
      setDepart(false);
    }
  }

  const resume =
    selection.length === 0
      ? 'Touchez les jeux dans l’ordre où vous voulez y jouer.'
      : selection.length === 1
        ? 'Encore un jeu, au moins.'
        : `${selection.length} jeux, environ ${minutes} min, ${minimum === maximum ? minimum : `de ${minimum} à ${maximum}`} joueurs. ${selection.at(-1)!.name} compte double.`;

  return (
    <main className="page bordel fade-in">
      <h1 className="bordel-titre">
        <img src="/game-titres/grand-bordel.webp" alt="Le grand bordel" />
      </h1>
      <p>Choisissez vos jeux : ils s’enchaînent tout seuls, avec un seul classement. Le dernier compte double.</p>
      {minimum > maximum && (
        <p className="error" role="alert">
          Aucun nombre de joueurs ne convient à tous ces jeux : certains seront sautés.
        </p>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <div className="bordel-barre">
        <p role="status">{resume}</p>
        <div className="bordel-actions">
          <button
            type="button"
            className="btn primary"
            disabled={depart || selection.length < 2}
            onClick={() => void lancer()}
          >
            {depart ? 'On ouvre la salle…' : 'Lancer le bordel'}
          </button>
          <button
            type="button"
            className="btn"
            disabled={jeux.length === 0}
            onClick={() =>
              choisir(
                auHasard(
                  jeux.filter((g) => PARTY_PICKS.includes(g.id)),
                  AU_HASARD,
                  JOUEURS,
                ),
              )
            }
          >
            {AU_HASARD} au hasard
          </button>
          {choisis.length > 0 && (
            <button type="button" className="btn ghost" onClick={() => choisir([])}>
              Tout retirer
            </button>
          )}
        </div>
      </div>
      <ul className="bordel-jeux">
        {jeux.map((g) => {
          const rang = choisis.indexOf(g.id);
          const plein = rang < 0 && choisis.length >= PROGRAMME_MAX;
          return (
            <li key={g.id}>
              <button
                type="button"
                className={`bordel-jeu${rang >= 0 ? ' is-choisi' : ''}`}
                aria-pressed={rang >= 0}
                disabled={plein}
                onClick={() => choisir(basculer(choisis, g.id))}
              >
                <span className="bordel-rang" aria-hidden="true">
                  {hasGameIcon(g.id) ? (
                    <img src={`/game-icons/${g.id}.webp`} alt="" loading="lazy" width={64} height={64} />
                  ) : (
                    <Objet e={g.icon} />
                  )}
                  {rang >= 0 && <b>{rang + 1}</b>}
                </span>
                <span className="bordel-nom">
                  <strong>{g.name}</strong>
                  <small>
                    {g.durationMin} min, {g.minPlayers} joueur{g.minPlayers > 1 ? 's' : ''} minimum
                    {rang >= 0 && rang === choisis.length - 1 && rang > 0 && ' · compte double'}
                  </small>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      <Breadcrumb items={[{ label: 'Accueil', to: '/' }, { label: 'Le grand bordel' }]} />
    </main>
  );
}
