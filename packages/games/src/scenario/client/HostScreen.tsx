import { useEffect, useState } from 'react';
import { play } from '../../client/audio.js';
import { useRemaining } from '../../client/hooks.js';
import { Objet } from '../../client/Objet.js';
import { EnCours } from '../../client/soiree.js';
import type { HostViewProps } from '../../client/types.js';
import { Avatar, FinalHost, TimerBar, WaitingScreen } from '../../client/ui.js';
import { VERDICT_MAX_MS, type ScenarioPublic } from '../module.js';
import { Roue } from './Roue.js';

export function ScenarioHost({ publicState, now, onAction }: HostViewProps) {
  const pub = publicState as ScenarioPublic | undefined;
  const remaining = useRemaining(pub?.endsAt, now);
  const phase = pub?.phase;
  const issue = pub?.issue;
  const type = pub?.type;
  const cle = pub?.cle;
  useEffect(() => {
    if (phase === 'bilan' && issue === 'reussi') play('applaudir');
    if (phase === 'bilan' && issue === 'rate') play('trombone');
    if (phase === 'bilan' && type === 'joueur') play('tada');
  }, [phase, issue, type, cle]);

  if (!pub) return null;
  if (pub.phase === 'final') return <FinalHost ranking={pub.ranking} />;
  if (pub.phase === 'ready') return <WaitingScreen title={pub.nom} text="C’est parti…" />;

  return (
    <section className={`game-host tl db pqt sc is-${pub.phase} sc-${pub.type}`}>
      <p className="tl-etape">
        <Objet e={pub.icone} /> {pub.tours > 1 ? `Tour ${pub.tour} / ${pub.tours}` : pub.nom}
      </p>
      <h2 className="pqt-phrase">{pub.enonce}</h2>

      {pub.phase === 'saisie' && (
        <>
          {pub.choix.length > 0 && (
            <ol className="nq-liste sc-choix">
              {pub.choix.map((c, i) => (
                <li key={i}>
                  <strong>{i + 1}</strong> <span>{c}</span>
                </li>
              ))}
            </ol>
          )}
          <EnCours remaining={remaining} total={pub.durationMs} attente={pub.attente} />
        </>
      )}

      {pub.phase === 'tirage' && pub.roue && (
        <Roue key={pub.cle} {...pub.roue} dureeMs={Math.max(0, pub.durationMs - 1900)} />
      )}

      {pub.phase === 'choix' && (
        <>
          <div className="sc-candidats">
            {pub.candidats.map((c) =>
              onAction ? (
                <button
                  key={c.id}
                  type="button"
                  className="btn"
                  onClick={() => void onAction('designer', { id: c.id })}
                >
                  {c.nom}
                </button>
              ) : (
                <span key={c.id}>{c.nom}</span>
              ),
            )}
          </div>
          <EnCours
            remaining={remaining}
            total={pub.durationMs}
            texte="Désignez un joueur, ici ou sur un téléphone. Sinon, c’est le hasard."
          />
        </>
      )}

      {pub.phase === 'gage' && (
        <>
          <p className="sc-vedettes">
            {pub.cibles.slice(0, 6).map((n) => (
              <span key={n}>
                <Avatar name={n} /> {n}
              </span>
            ))}
          </p>
          {pub.durationMs < VERDICT_MAX_MS && <TimerBar remaining={remaining} total={pub.durationMs} />}
          <p className="tl-grand">
            {pub.validation === 'vote'
              ? `Réussi ou raté ? On attend : ${pub.attente.join(', ')}`
              : pub.validation === 'groupe'
                ? 'Réussi ou raté ? Un joueur tranche sur son téléphone.'
                : 'À vous de jouer !'}
          </p>
          {pub.validation === 'groupe' && onAction && (
            <Boutons
              choix={[
                { label: 'Réussi', faire: () => onAction('verdict', { ok: true }) },
                { label: 'Raté', faire: () => onAction('verdict', { ok: false }) },
              ]}
            />
          )}
        </>
      )}

      {pub.phase === 'bilan' && (
        <>
          {pub.rebours && <p className="sc-rebours">{Math.ceil(remaining / 1000)}</p>}
          {pub.type === 'joueur' && pub.designe && (
            <p className="sc-vedettes">
              <span>
                <Avatar name={pub.designe} />
              </span>
            </p>
          )}
          {pub.mot && <p className={`sc-mot is-${pub.issue ?? 'neutre'}`}>{pub.mot}</p>}
          {pub.lignes.length > 0 && (
            <ol className="nq-liste">
              {pub.lignes.map((l, i) => (
                <li key={i} className={l.bon ? 'is-vrai' : undefined}>
                  {l.qui ? <Avatar name={l.qui} /> : <span aria-hidden="true">{l.bon ? '✔' : ''}</span>}
                  <span>
                    {l.qui && <strong>{l.qui} </strong>}
                    {l.texte}
                  </span>
                  <em>
                    {l.voix === undefined ? '' : `${l.voix} voix`}
                    {l.votants && l.votants.length > 0 && ` (${l.votants.join(', ')})`}
                  </em>
                </li>
              ))}
            </ol>
          )}
          {pub.attendSuite && <p className="tl-grand">Touchez « Suivant » sur un téléphone pour continuer.</p>}
        </>
      )}
    </section>
  );
}

function Boutons({ choix }: { choix: Array<{ label: string; faire: () => Promise<unknown> }> }) {
  const [occupe, setOccupe] = useState(false);
  return (
    <div className="sc-boutons">
      {choix.map((c) => (
        <button
          key={c.label}
          type="button"
          className="btn"
          disabled={occupe}
          onClick={() => {
            setOccupe(true);
            void c.faire().finally(() => setOccupe(false));
          }}
        >
          {c.label}
        </button>
      ))}
    </div>
  );
}
