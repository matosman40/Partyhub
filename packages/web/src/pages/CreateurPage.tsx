import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Objet } from '@partyhub/games/client';
import {
  ETAPES_MAX,
  manquesScenario,
  TYPES_ETAPE,
  type Etape,
  type JeuCree,
  type Scenario,
  type TypeEtape,
} from '@partyhub/shared';
import { launchGame } from '../catalog/launch.js';
import { Breadcrumb } from '../components/Breadcrumb.js';
import { ChoixIcone, EditeurEtape } from '../createur/EditeurEtape.js';
import { ACTIONS, deplacer, nouvelId, nouvelleEtape, resume } from '../createur/etapes.js';
import { mesJeux, telecharger } from '../createur/jeux.js';

const ATTENTE_MS = 900;
const MODES: Readonly<Record<Scenario['mode'], string>> = {
  hybride: 'Étape par étape : chacune a son réglage',
  auto: 'Automatique : tout s’enchaîne seul',
  manuel: 'Manuel : on touche « Suivant » à chaque fois',
};

/** Éditeur d’un jeu. Tout changement s’enregistre seul, dans un brouillon ; « Publier » le rend visible de tous. */
export function CreateurPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const [fiche, setFiche] = useState<JeuCree | null>(null);
  const [jeu, setJeu] = useState<Scenario | null>(null);
  const [etat, setEtat] = useState<'enregistre' | 'en-cours' | 'echec'>('enregistre');
  const [error, setError] = useState<string | null>(null);
  const [ouverte, setOuverte] = useState<string | null>(null);
  const [ajout, setAjout] = useState(false);
  const [occupe, setOccupe] = useState(false);
  const [glisse, setGlisse] = useState<number | null>(null);

  /** Dernière version pas encore envoyée, et minuteur de l’envoi. */
  const attente = useRef<Scenario | null>(null);
  const minuteur = useRef<number | undefined>(undefined);
  /** Les envois se suivent : une réponse lente ne remplace jamais une version plus récente. */
  const file = useRef<Promise<void>>(Promise.resolve());

  const envoyer = useCallback(
    (keepalive = false): Promise<void> => {
      window.clearTimeout(minuteur.current);
      const suite = async () => {
        const version = attente.current;
        if (!version) return;
        attente.current = null;
        try {
          setFiche(await mesJeux.enregistrer(id, version, keepalive));
          setError(null);
          if (!attente.current) setEtat('enregistre');
        } catch (err) {
          // La version refusée reste à envoyer, sauf si le joueur a continué d’écrire.
          attente.current ??= version;
          setEtat('echec');
          setError((err as Error).message);
          throw err;
        }
      };
      const envoi = file.current.then(suite);
      file.current = envoi.catch(() => undefined);
      return envoi;
    },
    [id],
  );

  useEffect(() => {
    mesJeux
      .voir(id)
      .then((f) => {
        setFiche(f);
        setJeu(f.jeu);
        setAjout(f.jeu.etapes.length === 0);
      })
      .catch((e: Error) => setError(e.message));
  }, [id]);

  // Page quittée ou téléphone verrouillé : ce qui n’est pas encore parti est envoyé.
  useEffect(() => {
    const partir = () => {
      if (document.visibilityState === 'hidden') void envoyer(true).catch(() => undefined);
    };
    document.addEventListener('visibilitychange', partir);
    return () => {
      document.removeEventListener('visibilitychange', partir);
      void envoyer(true).catch(() => undefined);
    };
  }, [envoyer]);

  const modifier = (patch: Partial<Scenario> | ((j: Scenario) => Partial<Scenario>)) => {
    if (!jeu) return;
    const suite = { ...jeu, ...(typeof patch === 'function' ? patch(jeu) : patch) };
    setJeu(suite);
    attente.current = suite;
    setEtat('en-cours');
    window.clearTimeout(minuteur.current);
    minuteur.current = window.setTimeout(() => void envoyer().catch(() => undefined), ATTENTE_MS);
  };
  const modifierEtape = (i: number, patch: Partial<Etape>) =>
    modifier((j) => ({ etapes: j.etapes.map((e, k) => (k === i ? ({ ...e, ...patch } as Etape) : e)) }));

  async function faire(action: () => Promise<unknown>) {
    setOccupe(true);
    setError(null);
    try {
      await envoyer();
      await action();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setOccupe(false);
    }
  }

  if (!jeu || !fiche) {
    return (
      <main className="page createur">
        <p role={error ? 'alert' : undefined}>{error ?? 'Chargement…'}</p>
        <Breadcrumb
          items={[
            { label: 'Accueil', to: '/' },
            { label: 'Mes jeux', to: '/mes-jeux' },
          ]}
        />
      </main>
    );
  }

  const manques = manquesScenario(jeu);
  const pret = manques.length === 0;
  const aPublier = fiche.aPublier || etat !== 'enregistre';

  function ajouter(type: TypeEtape) {
    const e = nouvelleEtape(type);
    modifier((j) => ({ etapes: [...j.etapes, e] }));
    setOuverte(e.id);
    setAjout(false);
  }
  const bouger = (de: number, vers: number) => modifier((j) => ({ etapes: deplacer(j.etapes, de, vers) }));

  return (
    <main className="page createur fade-in">
      <h1 className="visually-hidden">Modifier mon jeu</h1>
      <div className="cr-tete">
        <span className="cr-jeu-icone" aria-hidden="true">
          <Objet e={jeu.icone} />
        </span>
        <input
          className="cr-nom"
          value={jeu.nom}
          maxLength={40}
          aria-label="Nom du jeu"
          placeholder="Nom de votre jeu"
          onChange={(e) => modifier({ nom: e.target.value })}
        />
      </div>
      <p className={`cr-etat is-${etat}`} role="status">
        {etat === 'enregistre' ? 'Enregistré' : etat === 'en-cours' ? 'Enregistrement…' : 'Pas enregistré'}
      </p>
      {error && (
        <p className="error" role="alert">
          {error}{' '}
          {etat === 'echec' && (
            <button type="button" className="btn small" onClick={() => void envoyer().catch(() => undefined)}>
              Réessayer
            </button>
          )}
        </p>
      )}

      <details className="card cr-plus">
        <summary>Icône, description et déroulement</summary>
        <div className="cr-formulaire">
          <ChoixIcone valeur={jeu.icone} onChange={(icone) => modifier({ icone })} />
          <label className="cr-champ">
            <span>Description</span>
            <textarea
              rows={2}
              maxLength={200}
              value={jeu.description}
              onChange={(e) => modifier({ description: e.target.value.replace(/\n/g, ' ') })}
            />
          </label>
          <label className="cr-champ">
            <span>Nombre de tours</span>
            <select value={jeu.tours} onChange={(e) => modifier({ tours: Number(e.target.value) })}>
              {Array.from({ length: 20 }, (_, i) => i + 1).map((n) => (
                <option key={n}>{n}</option>
              ))}
            </select>
            <small>À chaque tour, toutes les étapes sont rejouées avec d’autres lignes de vos listes.</small>
          </label>
          <label className="cr-champ">
            <span>Déroulement</span>
            <select value={jeu.mode} onChange={(e) => modifier({ mode: e.target.value as Scenario['mode'] })}>
              {(Object.keys(MODES) as Scenario['mode'][]).map((m) => (
                <option key={m} value={m}>
                  {MODES[m]}
                </option>
              ))}
            </select>
          </label>
        </div>
      </details>

      <h2>Les étapes d’un tour</h2>
      <ol className="cr-etapes">
        {jeu.etapes.map((e, i) => {
          const action = ACTIONS[e.type];
          const deplie = ouverte === e.id;
          const soucis = manques.filter((m) => m.etape === i);
          return (
            <li
              key={e.id}
              className={`${e.actif ? '' : 'is-off'} ${glisse === i ? 'is-glisse' : ''}`}
              onDragOver={(ev) => glisse !== null && ev.preventDefault()}
              onDrop={(ev) => {
                ev.preventDefault();
                if (glisse !== null) bouger(glisse, i);
                setGlisse(null);
              }}
            >
              <div
                className="cr-etape"
                draggable={!deplie}
                onDragStart={(ev) => {
                  ev.dataTransfer.effectAllowed = 'move';
                  setGlisse(i);
                }}
                onDragEnd={() => setGlisse(null)}
              >
                <button
                  type="button"
                  className="cr-deplier"
                  aria-expanded={deplie}
                  onClick={() => setOuverte(deplie ? null : e.id)}
                >
                  <span className="cr-jeu-icone" aria-hidden="true">
                    <Objet e={action.icone} />
                  </span>
                  <span>
                    <strong>
                      {i + 1}. {action.nom}
                      {!e.actif && ' (désactivée)'}
                    </strong>
                    <small>{resume(e)}</small>
                  </span>
                </button>
                <span className="cr-fleches">
                  <button
                    type="button"
                    className="btn small"
                    aria-label={`Monter l’étape ${i + 1}`}
                    disabled={i === 0}
                    onClick={() => bouger(i, i - 1)}
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    className="btn small"
                    aria-label={`Descendre l’étape ${i + 1}`}
                    disabled={i === jeu.etapes.length - 1}
                    onClick={() => bouger(i, i + 1)}
                  >
                    ↓
                  </button>
                </span>
              </div>
              {soucis.length > 0 && <p className="cr-souci">{soucis[0]!.message}</p>}
              {deplie && (
                <>
                  <EditeurEtape etape={e} mode={jeu.mode} changer={(patch) => modifierEtape(i, patch)} />
                  <div className="cr-actions">
                    <button
                      type="button"
                      className="btn small"
                      disabled={jeu.etapes.length >= ETAPES_MAX}
                      onClick={() => {
                        const copie = { ...structuredClone(e), id: nouvelId() };
                        modifier((j) => ({ etapes: [...j.etapes.slice(0, i + 1), copie, ...j.etapes.slice(i + 1)] }));
                        setOuverte(copie.id);
                      }}
                    >
                      Dupliquer
                    </button>
                    <button type="button" className="btn small" onClick={() => modifierEtape(i, { actif: !e.actif })}>
                      {e.actif ? 'Désactiver' : 'Réactiver'}
                    </button>
                    <button
                      type="button"
                      className="btn small ghost"
                      onClick={() => modifier((j) => ({ etapes: j.etapes.filter((_, k) => k !== i) }))}
                    >
                      Supprimer
                    </button>
                  </div>
                </>
              )}
            </li>
          );
        })}
      </ol>

      {jeu.etapes.length < ETAPES_MAX && (
        <section aria-label="Ajouter une étape">
          <button type="button" className="btn cr-ajouter" aria-expanded={ajout} onClick={() => setAjout(!ajout)}>
            Ajouter une étape
          </button>
          {ajout && (
            <ul className="cr-palette">
              {TYPES_ETAPE.map((type) => (
                <li key={type}>
                  <button type="button" aria-label={`Ajouter : ${ACTIONS[type].nom}`} onClick={() => ajouter(type)}>
                    <span className="cr-jeu-icone" aria-hidden="true">
                      <Objet e={ACTIONS[type].icone} />
                    </span>
                    <span>
                      <strong>{ACTIONS[type].nom}</strong>
                      <small>{ACTIONS[type].aide}</small>
                      <em>{ACTIONS[type].exemple}</em>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      <div className="cr-actions">
        <button
          type="button"
          className="btn small"
          disabled={occupe}
          onClick={() => void faire(async () => telecharger({ ...fiche, jeu }))}
        >
          Exporter dans un fichier
        </button>
        {fiche.publie && (
          <button
            type="button"
            className="btn small ghost"
            disabled={occupe}
            onClick={() => void faire(async () => setFiche(await mesJeux.retirer(id)))}
          >
            Retirer du catalogue
          </button>
        )}
      </div>
      <Breadcrumb
        items={[
          { label: 'Accueil', to: '/' },
          { label: 'Mes jeux', to: '/mes-jeux' },
          { label: jeu.nom || 'Sans nom' },
        ]}
      />

      <div className="cr-barre">
        <p role="status">
          {!pret
            ? `À compléter ${manques[0]!.etape === null ? ': ' : `à l’étape ${manques[0]!.etape + 1} : `}${manques[0]!.message}`
            : fiche.publie && !aPublier
              ? 'Publié : il est au catalogue.'
              : fiche.publie
                ? 'Modifié depuis la publication.'
                : 'Prêt à jouer.'}
        </p>
        <button
          type="button"
          className="btn"
          disabled={occupe || !pret}
          onClick={() => void faire(async () => navigate(`/tv/${await launchGame(`${id}-essai`, true)}`))}
        >
          Essayer
        </button>
        <button
          type="button"
          className="btn primary"
          disabled={occupe || !pret || (fiche.publie !== null && !aPublier)}
          onClick={() => void faire(async () => setFiche(await mesJeux.publier(id)))}
        >
          Publier
        </button>
      </div>
    </main>
  );
}
