import { useEffect, useMemo, useState, type CSSProperties, type MouseEvent } from 'react';
import { Link, useSearchParams, useNavigate } from 'react-router-dom';
import { launchGame } from '../catalog/launch.js';
import type { CatalogGame } from '@partyhub/shared';
import { api } from '../api.js';
import { ThemeToggle } from '../components/ThemeToggle.js';
import { DeviceChoice } from '../components/DeviceChoice.js';
import { CornerMenu, DrawerSection } from '../components/CornerMenu.js';
import { GameListRow } from '../components/GameListRow.js';
import { GameCard } from '../components/GameCard.js';
import { CatalogFilterPanel } from '../components/CatalogFilterPanel.js';
import { useMusicSlot } from '../sounds.js';
import { ProfileSwitcher } from '../profile/ProfileSwitcher.js';
import { CATEGORY_ORDER } from '../catalog/labels.js';
import {
  SORT_LABEL,
  applyFilters,
  countActiveFilters,
  parseFilters,
  resetFilters,
  writeFilters,
  type CatalogFilters,
  type SortKey,
} from '../catalog/filters.js';
import { readRecent } from '../catalog/recentGames.js';
import { MyRooms } from '../components/MyRooms.js';
import { Icon } from '../components/Icon.js';
import { CatalogCategoryPills } from '../components/CatalogCategoryPills.js';
import { ConfettiBurst } from '../components/ConfettiBurst.js';

const SORT_CHOICES = Object.keys(SORT_LABEL) as SortKey[];
const MAX_RECENT_SHOWN = 6;
/** Sélection « Ce soir » : jeux qui font rire, vite expliqués. L’ordre est celui de l’affichage. */
/** Premier jeu du mode Soirée : court, sans rien à écrire, le temps que chacun s’installe. */
const EVENING_FIRST = 'derniere-tournee';
const PARTY_PICKS = [
  'derniere-tournee',
  'zero-dignite',
  'sur-le-front',
  'doublage',
  'faux-sous-titres',
  'vo-massacree',
  'phrase-qui-tue',
  'bluff-collectif',
  'nimporte-quoi',
  'grand-doublage',
  'qui-suis-je-cinema',
  'enquete-impossible',
  'sons-impossibles',
  'cinema-interactif',
  'realisateur-fou',
  'outils',
  'telephone-dessine',
  'dessinateur-bourre',
  'bruitages',
  'vrai-ou-mytho',
  'trois-manches',
  'photo-impossible',
  'grand-sondage',
  'cerveau-collectif',
  'defi-synchronise',
  'cave-odile',
  'patate-chaude',
  'mort-de-rire',
  'humour-noir',
  'karaoke',
  'plutot-qui',
  'bombes-party',
  'ethylotest',
  'imposteur',
];

function countLabel(n: number): string {
  if (n === 0) return 'Aucun jeu';
  return n === 1 ? '1 jeu' : `${n} jeux`;
}

export function countHiddenFilters(filters: CatalogFilters): number {
  return (
    Number(filters.players !== null) +
    Number(filters.duration !== 'any') +
    Number(filters.ai !== 'any') +
    Number(filters.recent)
  );
}

/**
 * Catalogue de l’accueil. Les filtres, le tri, la recherche et l’affichage sont dans l’URL :
 * revenir d’une fiche de jeu retrouve la même liste.
 */
export function HomePage() {
  useMusicSlot('accueil');
  const [params, setParams] = useSearchParams();
  const [games, setGames] = useState<CatalogGame[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [panelOpen, setPanelOpen] = useState(false);
  const navigate = useNavigate();
  const [starting, setStarting] = useState(false);
  const [playTrigger, setPlayTrigger] = useState(0);
  const [recentIds] = useState<string[]>(() => readRecent());

  // Les filtres vivent dans l’écran (saisie instantanée) et sont reportés dans l’URL sans nouvelle entrée d’historique.
  // L’URL n’est relue qu’au montage : un retour depuis une fiche remonte la page.
  const [filters, setFilters] = useState<CatalogFilters>(() => parseFilters(params));
  const activeCount = countActiveFilters(filters);
  const hiddenFilterCount = countHiddenFilters(filters);

  useEffect(() => {
    api<{ games: CatalogGame[] }>('/api/catalog')
      .then((r) => setGames(r.games))
      .catch((e: Error) => setError(e.message));
  }, []);

  const presentCategories = useMemo(() => {
    const present = new Set((games ?? []).map((g) => g.category));
    return CATEGORY_ORDER.filter((c) => present.has(c));
  }, [games]);

  const visible = useMemo(() => applyFilters(games ?? [], filters, recentIds), [games, filters, recentIds]);

  const recentGames = useMemo(
    () =>
      recentIds
        .map((id) => (games ?? []).find((g) => g.id === id))
        .filter((g): g is CatalogGame => g !== undefined)
        .slice(0, MAX_RECENT_SHOWN),
    [games, recentIds],
  );

  const picks = useMemo(
    () =>
      PARTY_PICKS.map((id) => (games ?? []).find((g) => g.id === id)).filter((g): g is CatalogGame => g !== undefined),
    [games],
  );

  function commit(next: CatalogFilters) {
    setFilters(next);
    setParams(writeFilters(next, params), { replace: true });
  }

  function update(patch: Partial<CatalogFilters>) {
    commit({ ...filters, ...patch });
  }

  function clearFilters() {
    commit(resetFilters(filters));
  }

  async function startEvening(gameId: string) {
    setStarting(true);
    setError(null);
    try {
      navigate(`/tv/${await launchGame(gameId, false, true)}`);
    } catch (err) {
      setError((err as Error).message);
      setStarting(false);
    }
  }

  function play(event: MouseEvent<HTMLAnchorElement>) {
    event.preventDefault();
    setPlayTrigger((current) => current + 1);
    const catalog = document.getElementById('catalog');
    if (!catalog) return;
    // Télécommande et clavier : la suite se parcourt depuis le catalogue, pas depuis le bouton « Jouer ».
    document.getElementById('catalog-title')?.focus({ preventScroll: true });
    catalog.scrollIntoView({
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
      block: 'start',
    });
  }

  return (
    <main className="page home fade-in">
      <CornerMenu open={menuOpen} onOpen={() => setMenuOpen(true)} onClose={() => setMenuOpen(false)}>
        <DrawerSection title="Aller à">
          <nav className="corner-links" aria-label="Navigation">
            <Link to="/join" onClick={() => setMenuOpen(false)}>
              Rejoindre une salle
            </Link>
            <Link to="/magasin" onClick={() => setMenuOpen(false)}>
              Magasin de jeux
            </Link>
            <Link to="/profil" onClick={() => setMenuOpen(false)}>
              Mon profil
            </Link>
            <Link to="/admin" onClick={() => setMenuOpen(false)}>
              Administration
            </Link>
            <Link to="/test-appareils" onClick={() => setMenuOpen(false)}>
              Tester micro, caméra, image
            </Link>
            <Link to="/certificat" onClick={() => setMenuOpen(false)}>
              Installer le certificat HTTPS
            </Link>
          </nav>
        </DrawerSection>
        <DrawerSection title="Préférences">
          <DeviceChoice />
          <ThemeToggle />
        </DrawerSection>
      </CornerMenu>

      <div className="home-profile">
        <ProfileSwitcher />
      </div>

      <header className="hero">
        <h1 className="brand-title anim-registre" data-text="PartyHub">
          PartyHub
        </h1>
        <p>Choisissez un jeu, affichez la salle sur l’écran, et chacun rejoint depuis son téléphone.</p>
        <ul className="steps" aria-label="Le principe en trois temps">
          <li>
            <Icon name="tv" />
            Ouvrez la salle sur l’écran
          </li>
          <li>
            <Icon name="phone" />
            Rejoignez avec votre téléphone
          </li>
          <li>
            <Icon name="players" />
            Jouez ensemble
          </li>
        </ul>
      </header>

      <nav className="home-actions" aria-label="Actions principales">
        <a className="home-action home-action--play" href="#catalog" onClick={play}>
          <span className="home-action-icon" aria-hidden="true">
            <Icon name="play" />
          </span>
          <span className="home-action-text">Jouer</span>
        </a>
        <Link className="home-action home-action--join" to="/join">
          <span className="home-action-icon" aria-hidden="true">
            <Icon name="join" />
          </span>
          <span className="home-action-text">Rejoindre</span>
        </Link>
        {picks.length > 0 && (
          <button
            type="button"
            className="soiree-lancer"
            disabled={starting}
            onClick={() => void startEvening(picks.find((g) => g.id === EVENING_FIRST)?.id ?? picks[0]!.id)}
          >
            <strong>{starting ? 'On ouvre le bar…' : 'Lancer la soirée'}</strong>
            <span>Les jeux s’enchaînent, les points s’additionnent.</span>
          </button>
        )}
      </nav>
      <ConfettiBurst trigger={playTrigger} />

      {picks.length > 0 && activeCount === 0 && (
        <section className="tonight" aria-labelledby="tonight-title">
          <h2 id="tonight-title" className="catalog-title">
            Ce soir, on joue à
          </h2>
          <ul>
            {picks.map((g) => (
              <li key={g.id}>
                <GameCard game={g} />
              </li>
            ))}
          </ul>
        </section>
      )}

      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {games === null && !error && <p className="muted">Chargement du catalogue…</p>}
      {games?.length === 0 && <p className="notice">Aucun jeu n’est disponible pour le moment.</p>}

      {games && games.length > 0 && (
        <section className="catalog" id="catalog" aria-labelledby="catalog-title">
          <div className="catalog-head">
            <h2 id="catalog-title" className="catalog-title" tabIndex={-1}>
              Jeux
            </h2>
            <p className="catalog-count" role="status">
              {countLabel(visible.length)}
            </p>
          </div>

          <div className="catalog-toolbar">
            <input
              className="catalog-search"
              type="search"
              aria-label="Rechercher un jeu"
              placeholder="Rechercher un jeu"
              maxLength={80}
              value={filters.query}
              onChange={(e) => update({ query: e.target.value })}
            />
            <div className="catalog-sort">
              <label htmlFor="catalog-sort">Trier par</label>
              <select
                id="catalog-sort"
                value={filters.sort}
                onChange={(e) => update({ sort: e.target.value as SortKey })}
              >
                {SORT_CHOICES.map((s) => (
                  <option key={s} value={s}>
                    {SORT_LABEL[s]}
                  </option>
                ))}
              </select>
            </div>
            <div className="view-toggle" role="group" aria-label="Affichage">
              <button type="button" aria-pressed={filters.view === 'cards'} onClick={() => update({ view: 'cards' })}>
                Fiches
              </button>
              <button type="button" aria-pressed={filters.view === 'list'} onClick={() => update({ view: 'list' })}>
                Liste
              </button>
            </div>
            <button
              type="button"
              className="filters-toggle"
              aria-expanded={panelOpen}
              aria-controls="catalog-filters"
              onClick={() => setPanelOpen((open) => !open)}
            >
              Plus de filtres{hiddenFilterCount > 0 ? ` · ${hiddenFilterCount}` : ''}
            </button>
          </div>

          <CatalogCategoryPills
            categories={presentCategories}
            selected={filters.categories}
            onChange={(categories) => update({ categories })}
          />

          <div className="catalog-body">
            <CatalogFilterPanel
              id="catalog-filters"
              hidden={!panelOpen}
              filters={filters}
              recentCount={recentIds.length}
              activeCount={activeCount}
              onChange={update}
              onReset={clearFilters}
            />

            <MyRooms />

            <div className="catalog-results">
              {activeCount === 0 && recentGames.length > 0 && (
                <section className="recent-strip" aria-labelledby="recent-title">
                  <h3 id="recent-title">Joués récemment</h3>
                  <ul>
                    {recentGames.map((g) => (
                      <li key={g.id}>
                        <GameCard game={g} compact />
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              {visible.length === 0 ? (
                <div className="catalog-empty">
                  <p>Aucun jeu ne correspond à ces critères.</p>
                  <button type="button" className="btn" onClick={clearFilters}>
                    Effacer les filtres
                  </button>
                </div>
              ) : filters.view === 'cards' ? (
                <ul className="game-grid" aria-label="Jeux disponibles">
                  {visible.map((g, index) => (
                    <li key={g.id} style={{ '--card-delay': `${Math.min(index, 16) * 35}ms` } as CSSProperties}>
                      <GameCard game={g} />
                    </li>
                  ))}
                </ul>
              ) : (
                <ul className="game-list" aria-label="Jeux disponibles">
                  {visible.map((g) => (
                    <GameListRow key={g.id} game={g} />
                  ))}
                </ul>
              )}
            </div>
          </div>
        </section>
      )}
    </main>
  );
}
