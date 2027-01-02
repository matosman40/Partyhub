import { useState, type ReactNode } from 'react';
import { Objet } from '@partyhub/games/client';
import { JETON_JOUEUR, type Etape, type EtapeDe, type Scenario } from '@partyhub/shared';
import { enLignes, nouvelleCase, nouvelleQuestion, QUI_GAGE, QUI_JOUEUR, QUI_POINTS } from './etapes.js';

type Changer<E> = (patch: Partial<E>) => void;

function Champ({ label, aide, children }: { label: string; aide?: string; children: ReactNode }) {
  return (
    <label className="cr-champ">
      <span>{label}</span>
      {children}
      {aide && <small>{aide}</small>}
    </label>
  );
}

function Choix<T extends string>({
  label,
  valeur,
  options,
  onChange,
}: {
  label: string;
  valeur: T;
  options: Readonly<Record<T, string>>;
  onChange: (v: T) => void;
}) {
  return (
    <Champ label={label}>
      <select value={valeur} onChange={(e) => onChange(e.target.value as T)}>
        {(Object.keys(options) as T[]).map((k) => (
          <option key={k} value={k}>
            {options[k]}
          </option>
        ))}
      </select>
    </Champ>
  );
}

/** Nombre borné. Le champ peut être vide le temps de taper ; il reprend la dernière valeur en le quittant. */
function Nombre({
  label,
  valeur,
  min,
  max,
  pas = 1,
  onChange,
}: {
  label: string;
  valeur: number;
  min: number;
  max: number;
  pas?: number;
  onChange: (n: number) => void;
}) {
  const [texte, setTexte] = useState<string | null>(null);
  return (
    <Champ label={label}>
      <input
        type="number"
        inputMode="numeric"
        min={min}
        max={max}
        step={pas}
        value={texte ?? valeur}
        onChange={(e) => {
          setTexte(e.target.value);
          const n = Math.round(Number(e.target.value));
          if (e.target.value !== '' && n >= min && n <= max) onChange(n);
        }}
        onBlur={() => {
          const n = Math.round(Number(texte));
          if (texte !== null && texte !== '' && Number.isFinite(n)) onChange(Math.min(max, Math.max(min, n)));
          setTexte(null);
        }}
      />
    </Champ>
  );
}

function Case({ label, valeur, onChange }: { label: string; valeur: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="cr-case">
      <input type="checkbox" checked={valeur} onChange={(e) => onChange(e.target.checked)} />
      <span>{label}</span>
    </label>
  );
}

/** Liste tapée ou collée, une ligne par élément. */
function Lignes({
  label,
  valeur,
  max,
  placeholder,
  onChange,
}: {
  label: string;
  valeur: string[];
  max: number;
  placeholder: string;
  onChange: (v: string[]) => void;
}) {
  const [texte, setTexte] = useState(valeur.join('\n'));
  return (
    <Champ
      label={label}
      aide={`Une ligne par idée, ${max} au plus. Une seule est tirée à chaque tour. ${JETON_JOUEUR} affiche le nom du joueur désigné.`}
    >
      <textarea
        rows={Math.min(10, Math.max(4, texte.split('\n').length + 1))}
        value={texte}
        placeholder={placeholder}
        onChange={(e) => {
          setTexte(e.target.value);
          onChange(enLignes(e.target.value, max));
        }}
      />
    </Champ>
  );
}

const SECONDES = { min: 10, max: 180, pas: 5 };

function EditerQuestion({ e, changer }: { e: EtapeDe<'question'>; changer: Changer<EtapeDe<'question'>> }) {
  const modifier = (i: number, patch: Partial<(typeof e.questions)[number]>) =>
    changer({ questions: e.questions.map((q, k) => (k === i ? { ...q, ...patch } : q)) });
  return (
    <>
      <Choix
        label="Type de réponse"
        valeur={e.forme}
        options={{ choix: 'Choix multiple', ouinon: 'Oui ou non', texte: 'Texte libre', nombre: 'Un nombre' }}
        onChange={(forme) =>
          changer({
            forme,
            questions: e.questions.map((q) => ({
              ...q,
              bonne: -1,
              choix: forme !== 'choix' ? [] : q.choix.length < 2 ? ['', ''] : q.choix,
            })),
          })
        }
      />
      {e.questions.map((q, i) => (
        <fieldset key={i} className="cr-question">
          <legend>Question {i + 1}</legend>
          <textarea
            rows={2}
            maxLength={200}
            value={q.texte}
            aria-label={`Texte de la question ${i + 1}`}
            placeholder="Votre question…"
            onChange={(ev) => modifier(i, { texte: ev.target.value.replace(/\n/g, ' ') })}
          />
          {e.forme === 'choix' &&
            q.choix.map((c, k) => (
              <div key={k} className="cr-option">
                <input
                  type="radio"
                  name={`${e.id}-${i}`}
                  checked={q.bonne === k}
                  aria-label={`Le choix ${k + 1} est la bonne réponse`}
                  onChange={() => modifier(i, { bonne: k })}
                />
                <input
                  value={c}
                  maxLength={80}
                  aria-label={`Choix ${k + 1}`}
                  placeholder={`Choix ${k + 1}`}
                  onChange={(ev) => modifier(i, { choix: q.choix.map((x, n) => (n === k ? ev.target.value : x)) })}
                />
                {q.choix.length > 2 && (
                  <button
                    type="button"
                    className="btn small ghost"
                    aria-label={`Retirer le choix ${k + 1}`}
                    onClick={() =>
                      modifier(i, {
                        choix: q.choix.filter((_, n) => n !== k),
                        bonne: q.bonne === k ? -1 : q.bonne > k ? q.bonne - 1 : q.bonne,
                      })
                    }
                  >
                    ✕
                  </button>
                )}
              </div>
            ))}
          {e.forme === 'ouinon' && (
            <div className="cr-oui-non" role="group" aria-label="Bonne réponse">
              {['Oui', 'Non'].map((mot, k) => (
                <button
                  key={mot}
                  type="button"
                  className="chip"
                  aria-pressed={q.bonne === k}
                  onClick={() => modifier(i, { bonne: k })}
                >
                  {mot}
                </button>
              ))}
            </div>
          )}
          {(e.forme === 'texte' || e.forme === 'nombre') && (
            <input
              value={q.reponse}
              maxLength={80}
              inputMode={e.forme === 'nombre' ? 'decimal' : 'text'}
              aria-label="Bonne réponse"
              placeholder="Bonne réponse (facultative)"
              onChange={(ev) => modifier(i, { reponse: ev.target.value })}
            />
          )}
          <div className="cr-actions">
            {e.forme === 'choix' && q.choix.length < 6 && (
              <button
                type="button"
                className="btn small ghost"
                onClick={() => modifier(i, { choix: [...q.choix, ''] })}
              >
                Ajouter un choix
              </button>
            )}
            {q.bonne >= 0 && (
              <button type="button" className="btn small ghost" onClick={() => modifier(i, { bonne: -1 })}>
                Pas de bonne réponse
              </button>
            )}
            {e.questions.length > 1 && (
              <button
                type="button"
                className="btn small ghost"
                onClick={() => changer({ questions: e.questions.filter((_, k) => k !== i) })}
              >
                Supprimer la question
              </button>
            )}
          </div>
        </fieldset>
      ))}
      <p className="cr-aide">
        {e.forme === 'choix' ? 'Cochez le rond de la bonne réponse. ' : ''}
        {e.forme === 'nombre' ? 'Le plus proche gagne. ' : ''}
        Sans bonne réponse, la question devient un sondage.
      </p>
      {e.questions.length < 60 && (
        <button
          type="button"
          className="btn small"
          onClick={() => changer({ questions: [...e.questions, nouvelleQuestion(e.forme)] })}
        >
          Ajouter une question
        </button>
      )}
      <Nombre label="Points" valeur={e.points} min={0} max={1000} pas={10} onChange={(points) => changer({ points })} />
    </>
  );
}

function EditerRoue({ e, changer }: { e: EtapeDe<'roue'>; changer: Changer<EtapeDe<'roue'>> }) {
  const modifier = (i: number, patch: Partial<(typeof e.cases)[number]>) =>
    changer({ cases: e.cases.map((c, k) => (k === i ? { ...c, ...patch } : c)) });
  return (
    <>
      <Champ label="Titre">
        <input value={e.titre} maxLength={80} onChange={(ev) => changer({ titre: ev.target.value })} />
      </Champ>
      <Choix
        label="Sur la roue"
        valeur={e.source}
        options={{ cases: 'Mes cases', joueurs: 'Les joueurs présents' }}
        onChange={(source) => changer({ source })}
      />
      {e.source === 'cases' && (
        <>
          <ul className="cr-cases">
            {e.cases.map((c, i) => (
              <li key={i} className={c.actif ? undefined : 'is-off'}>
                <div className="cr-option">
                  <input
                    value={c.texte}
                    maxLength={80}
                    aria-label={`Case ${i + 1}`}
                    placeholder={`Case ${i + 1}`}
                    onChange={(ev) => modifier(i, { texte: ev.target.value })}
                  />
                  <button
                    type="button"
                    className="btn small ghost"
                    aria-label={`Retirer la case ${i + 1}`}
                    onClick={() => changer({ cases: e.cases.filter((_, k) => k !== i) })}
                  >
                    ✕
                  </button>
                </div>
                <div className="cr-duo">
                  <Nombre
                    label="Points"
                    valeur={c.points}
                    min={-1000}
                    max={1000}
                    pas={10}
                    onChange={(points) => modifier(i, { points })}
                  />
                  <Nombre
                    label="Chances (1 à 10)"
                    valeur={c.poids}
                    min={1}
                    max={10}
                    onChange={(poids) => modifier(i, { poids })}
                  />
                </div>
                <div className="cr-duo">
                  <Case label="C’est un gage à juger" valeur={c.gage} onChange={(gage) => modifier(i, { gage })} />
                  <Case label="Case active" valeur={c.actif} onChange={(actif) => modifier(i, { actif })} />
                </div>
              </li>
            ))}
          </ul>
          {e.cases.length < 16 && (
            <button
              type="button"
              className="btn small"
              onClick={() => changer({ cases: [...e.cases, nouvelleCase()] })}
            >
              Ajouter une case
            </button>
          )}
          <Case
            label="Une case déjà sortie peut ressortir"
            valeur={e.repetition}
            onChange={(repetition) => changer({ repetition })}
          />
        </>
      )}
      <p className="cr-aide">
        {e.source === 'cases'
          ? 'Les points vont au joueur désigné. S’il n’y en a pas, la roue en tire un au sort.'
          : 'Le joueur tiré devient le joueur désigné.'}
      </p>
    </>
  );
}

/** Réglages propres à chaque action. */
function Contenu({ etape, changer }: { etape: Etape; changer: Changer<Etape> }) {
  // Chaque branche connaît le type exact de l’étape ; le patch ne touche que ses propres champs.
  const c = changer as (patch: object) => void;
  switch (etape.type) {
    case 'question':
      return <EditerQuestion e={etape} changer={c} />;
    case 'roue':
      return <EditerRoue e={etape} changer={c} />;
    case 'texte':
      return (
        <Lignes
          label="Ce qu’il faut écrire"
          valeur={etape.consignes}
          max={60}
          placeholder={'La pire excuse pour arriver en retard.\nLe slogan d’un dentiste malhonnête.'}
          onChange={(consignes) => c({ consignes })}
        />
      );
    case 'vote':
      return (
        <>
          <Champ label="Question du vote">
            <input
              value={etape.consigne}
              maxLength={200}
              placeholder="Qui survivrait le moins longtemps ?"
              onChange={(ev) => c({ consigne: ev.target.value })}
            />
          </Champ>
          <Choix
            label="On vote pour"
            valeur={etape.cible}
            options={{ joueurs: 'Un joueur', reponses: 'Un des textes écrits avant', ouinon: 'Oui ou non' }}
            onChange={(cible) => c({ cible })}
          />
          <Nombre
            label={etape.cible === 'ouinon' ? 'Points si le oui gagne' : 'Points par voix reçue'}
            valeur={etape.points}
            min={0}
            max={1000}
            pas={10}
            onChange={(points) => c({ points })}
          />
          <p className="cr-aide">
            {etape.cible === 'ouinon'
              ? 'Une majorité de « oui » compte comme une réussite du joueur désigné.'
              : 'Le gagnant devient le joueur désigné pour la suite.'}
          </p>
        </>
      );
    case 'gage':
      return (
        <>
          <Lignes
            label="Gages"
            valeur={etape.gages}
            max={100}
            placeholder={'{joueur} imite son voisin.\n{joueur} vend un caillou à l’assemblée.'}
            onChange={(gages) => c({ gages })}
          />
          <Choix label="Pour qui ?" valeur={etape.qui} options={QUI_GAGE} onChange={(qui) => c({ qui })} />
          <Choix
            label="Qui juge ?"
            valeur={etape.validation}
            options={{ groupe: 'Un joueur tranche', vote: 'Tout le monde vote', aucune: 'Personne : toujours réussi' }}
            onChange={(validation) => c({ validation })}
          />
          <div className="cr-duo">
            <Nombre
              label="Points si réussi"
              valeur={etape.points}
              min={0}
              max={1000}
              pas={10}
              onChange={(points) => c({ points })}
            />
            <Nombre
              label="Chrono en secondes (0 : sans)"
              valeur={etape.duree}
              min={0}
              max={300}
              pas={5}
              onChange={(duree) => c({ duree })}
            />
          </div>
        </>
      );
    case 'joueur':
      return <Choix label="Qui ?" valeur={etape.comment} options={QUI_JOUEUR} onChange={(comment) => c({ comment })} />;
    case 'points':
      return (
        <>
          <Choix label="Pour qui ?" valeur={etape.qui} options={QUI_POINTS} onChange={(qui) => c({ qui })} />
          <div className="cr-duo">
            <Choix
              label="Action"
              valeur={etape.operation}
              options={{ ajouter: 'Ajouter', retirer: 'Retirer', doubler: 'Doubler' }}
              onChange={(operation) => c({ operation })}
            />
            {etape.operation !== 'doubler' && (
              <Nombre
                label="Points"
                valeur={etape.montant}
                min={0}
                max={1000}
                pas={10}
                onChange={(montant) => c({ montant })}
              />
            )}
          </div>
        </>
      );
    case 'annonce':
      return (
        <>
          <Champ label="Texte" aide={`${JETON_JOUEUR} affiche le nom du joueur désigné.`}>
            <textarea
              rows={3}
              maxLength={300}
              value={etape.texte}
              placeholder="Attention, ça va secouer !"
              onChange={(ev) => c({ texte: ev.target.value.replace(/\n/g, ' ') })}
            />
          </Champ>
          <Nombre label="Durée en secondes" valeur={etape.duree} min={3} max={60} onChange={(duree) => c({ duree })} />
          <Case label="Compte à rebours" valeur={etape.rebours} onChange={(rebours) => c({ rebours })} />
        </>
      );
  }
}

/** Formulaire complet d’une étape : l’essentiel d’abord, le reste sous « Plus de réglages ». */
export function EditeurEtape({
  etape,
  mode,
  changer,
}: {
  etape: Etape;
  mode: Scenario['mode'];
  changer: Changer<Etape>;
}) {
  const c = changer as (patch: object) => void;
  const minute = etape.type === 'question' || etape.type === 'texte' || etape.type === 'vote';
  return (
    <div className="cr-formulaire">
      <Contenu etape={etape} changer={changer} />
      <details className="cr-plus">
        <summary>Plus de réglages</summary>
        <div className="cr-formulaire">
          <Choix
            label="Jouer cette étape"
            valeur={etape.si}
            options={{
              toujours: 'Toujours',
              reussi: 'Seulement si c’était réussi',
              rate: 'Seulement si c’était raté',
              egalite: 'Seulement en cas d’égalité',
            }}
            onChange={(si) => c({ si })}
          />
          {mode === 'hybride' && (
            <Choix
              label="Ensuite"
              valeur={etape.suite}
              options={{ auto: 'La suite arrive toute seule', manuel: 'On attend que quelqu’un touche « Suivant »' }}
              onChange={(suite) => c({ suite })}
            />
          )}
          {minute && (
            <>
              <Nombre
                label="Temps de réponse en secondes"
                valeur={etape.duree}
                min={etape.type === 'texte' ? 15 : SECONDES.min}
                max={etape.type === 'texte' ? 240 : etape.type === 'vote' ? 120 : SECONDES.max}
                pas={SECONDES.pas}
                onChange={(duree) => c({ duree })}
              />
              <Case
                label={etape.type === 'vote' ? 'Vote secret' : 'Réponses anonymes'}
                valeur={etape.anonyme}
                onChange={(anonyme) => c({ anonyme })}
              />
            </>
          )}
        </div>
      </details>
    </div>
  );
}

const ICONES = '🎲 😈 💀 🤡 👻 🍻 🔥 💣 🎉 🎭 🎯 🎰 🧠 👑 🤯 😂 🥴 🙈 👽 🦄 🐸 🐔 🐷 🦖 🍕 🍌 🍑 🌶 ❤️ ⚡ 🔮'.split(' ');

export function ChoixIcone({ valeur, onChange }: { valeur: string; onChange: (e: string) => void }) {
  return (
    <div className="cr-icones" role="group" aria-label="Icône du jeu">
      {ICONES.map((e) => (
        <button key={e} type="button" aria-label={`Icône ${e}`} aria-pressed={e === valeur} onClick={() => onChange(e)}>
          <Objet e={e} />
        </button>
      ))}
    </div>
  );
}
