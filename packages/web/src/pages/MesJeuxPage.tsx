import { useEffect, useState, type ChangeEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Objet } from '@partyhub/games/client';
import { SCENARIOS_PAR_PROFIL, type JeuCree, type Scenario } from '@partyhub/shared';
import { launchGame } from '../catalog/launch.js';
import { Breadcrumb } from '../components/Breadcrumb.js';
import { jeuVide } from '../createur/etapes.js';
import { lireFichier, mesJeux, telecharger } from '../createur/jeux.js';
import { MODELES } from '../createur/modeles.js';

/** « Mes jeux » : ce que ce profil a créé, et les trois façons d’en commencer un. */
export function MesJeuxPage() {
  const navigate = useNavigate();
  const [jeux, setJeux] = useState<JeuCree[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);
  const [aSupprimer, setASupprimer] = useState<string | null>(null);

  const charger = () =>
    mesJeux
      .lister()
      .then(setJeux)
      .catch((e: Error) => {
        setJeux([]);
        setError(e.message);
      });
  useEffect(() => void charger(), []);

  async function faire(action: () => Promise<unknown>) {
    setOccupe(true);
    setError(null);
    setNote(null);
    try {
      await action();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setOccupe(false);
    }
  }
  const creer = (jeu: Scenario) => faire(async () => navigate(`/mes-jeux/${(await mesJeux.creer(jeu)).id}`));
  const importer = (e: ChangeEvent<HTMLInputElement>) => {
    const fichier = e.target.files?.[0];
    e.target.value = '';
    if (!fichier) return;
    void faire(async () => {
      const jeu = await mesJeux.importer(await lireFichier(fichier));
      setNote(`« ${jeu.jeu.nom || 'Sans nom'} » est importé.`);
      await charger();
    });
  };
  const plein = (jeux?.length ?? 0) >= SCENARIOS_PAR_PROFIL;

  return (
    <main className="page createur fade-in">
      <h1>Créer mon jeu</h1>
      <p>Assemblez des actions simples, essayez tout de suite, puis publiez votre jeu pour toute la maison.</p>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {note && <p role="status">{note}</p>}
      <div className="cr-actions">
        <button type="button" className="btn primary" disabled={occupe || plein} onClick={() => void creer(jeuVide())}>
          Partir de zéro
        </button>
        <label className="btn cr-fichier">
          Importer un fichier
          <input
            type="file"
            accept=".json,application/json"
            className="visually-hidden"
            disabled={occupe || plein}
            onChange={importer}
          />
        </label>
      </div>

      <h2>Mes jeux</h2>
      {jeux === null ? (
        <p>Chargement…</p>
      ) : jeux.length === 0 ? (
        <p>Aucun jeu pour l’instant. Le plus rapide : prendre un modèle ci-dessous et changer les textes.</p>
      ) : (
        <ul className="cr-jeux">
          {jeux.map((j) => (
            <li key={j.id}>
              <Link className="cr-jeu" to={`/mes-jeux/${j.id}`}>
                <span className="cr-jeu-icone" aria-hidden="true">
                  <Objet e={j.jeu.icone} />
                </span>
                <span>
                  <strong>{j.jeu.nom || 'Sans nom'}</strong>
                  <small>
                    {j.publie ? (j.aPublier ? 'Publié, modifié depuis' : 'Publié') : 'Brouillon'}, {j.jeu.etapes.length}{' '}
                    étape{j.jeu.etapes.length > 1 ? 's' : ''}
                  </small>
                </span>
              </Link>
              <div className="cr-actions">
                <button
                  type="button"
                  className="btn small primary"
                  disabled={occupe || !(j.publie ?? j.essai)}
                  onClick={() =>
                    void faire(async () => navigate(`/tv/${await launchGame((j.publie ?? j.essai)!, false)}`))
                  }
                >
                  Jouer
                </button>
                <button
                  type="button"
                  className="btn small"
                  disabled={occupe || plein}
                  onClick={() => void faire(() => mesJeux.dupliquer(j.id).then(charger))}
                >
                  Dupliquer
                </button>
                <button
                  type="button"
                  className="btn small"
                  disabled={occupe}
                  onClick={() => void faire(() => telecharger(j))}
                >
                  Exporter
                </button>
                <button
                  type="button"
                  className={`btn small ${aSupprimer === j.id ? 'danger' : 'ghost'}`}
                  disabled={occupe}
                  onClick={() => {
                    if (aSupprimer !== j.id) return setASupprimer(j.id);
                    setASupprimer(null);
                    void faire(() => mesJeux.supprimer(j.id).then(charger));
                  }}
                >
                  {aSupprimer === j.id ? 'Supprimer pour de bon ?' : 'Supprimer'}
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      <h2>Partir d’un modèle</h2>
      <ul className="cr-modeles">
        {MODELES.map((m) => (
          <li key={m.id}>
            <button type="button" disabled={occupe || plein} onClick={() => void creer(m.creer())}>
              <span className="cr-jeu-icone" aria-hidden="true">
                <Objet e={m.icone} />
              </span>
              <span>
                <strong>{m.nom}</strong>
                <small>{m.description}</small>
              </span>
            </button>
          </li>
        ))}
      </ul>
      <Breadcrumb items={[{ label: 'Accueil', to: '/' }, { label: 'Profil', to: '/profil' }, { label: 'Mes jeux' }]} />
    </main>
  );
}
