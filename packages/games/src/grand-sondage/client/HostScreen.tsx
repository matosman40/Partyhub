import { useEffect } from 'react';
import { play } from '../../client/audio.js';
import { useRemaining } from '../../client/hooks.js';
import { Animateur, type Humeur } from '../../client/Objet.js';
import { EnCours, Equipes, EQUIPES } from '../../client/soiree.js';
import type { HostViewProps } from '../../client/types.js';
import { FinalHost, WaitingScreen } from '../../client/ui.js';
import { ERREURS_MAX, type SondagePublic } from '../module.js';

export function SondageHost({ publicState, now }: HostViewProps) {
  const pub = publicState as SondagePublic | undefined;
  const remaining = useRemaining(pub?.endsAt, now);
  const trouvees = pub?.tableau.filter((r) => r.par).length ?? 0;
  const erreurs = pub?.erreurs.length ?? 0;
  const phase = pub?.phase;
  useEffect(() => {
    if (trouvees > 0) play('win');
  }, [trouvees]);
  useEffect(() => {
    if (erreurs > 0) play('buzz');
  }, [erreurs]);
  useEffect(() => {
    if (phase === 'vol') play('roulement');
  }, [phase]);
  if (!pub) return null;
  if (pub.phase === 'final') return <FinalHost ranking={pub.ranking} />;
  if (pub.phase === 'ready' || !pub.question) return <WaitingScreen title="On dépouille les sondages…" />;
  const equipe = pub.main !== null ? EQUIPES[pub.main]! : null;
  const humeur: Humeur =
    pub.phase === 'vol'
      ? 'gene'
      : pub.phase !== 'bilan'
        ? 'neutre'
        : pub.tableau.some((r) => r.par)
          ? 'victoire'
          : 'defaite';
  return (
    <section className={`game-host tl db mj a-animateur is-${pub.phase}`}>
      <Animateur humeur={humeur} />
      <p className="tl-etape">
        📊 Question {pub.numero} / {pub.total} ·{' '}
        {pub.reel ? 'Vrai sondage, une centaine de personnes' : 'Classement maison'}
      </p>
      <h2 className="tl-titre mj-question">{pub.question.replace(/-/g, '\u2011')}</h2>
      {pub.phase === 'annonce' ? (
        <div className="fst-panneau">
          <p className="tl-grand">{equipe ? `${equipe} ont la main.` : 'Chacun pour soi, trois erreurs chacun.'}</p>
        </div>
      ) : (
        <ol className={`mj-sondage ${pub.tableau.length > 4 ? 'is-double' : ''}`}>
          {pub.tableau.map((r, i) => (
            <li key={i} className={r.par ? 'is-trouvee' : r.texte ? 'is-ratee' : undefined}>
              <span>{r.texte ?? i + 1}</span>
              {r.points !== null && <strong>{r.points}</strong>}
            </li>
          ))}
        </ol>
      )}
      {pub.phase !== 'annonce' && (
        <p className="mj-erreurs">
          {equipe && (
            <>
              <span role="img" aria-label={`${pub.erreurs.length} erreurs`}>
                {'❌'.repeat(Math.min(ERREURS_MAX, pub.erreurs.length)) || '·'}
              </span>{' '}
              Cagnotte : <strong>{pub.cagnotte}</strong>
            </>
          )}
          {pub.erreurs.length > 0 && <em> {pub.erreurs[pub.erreurs.length - 1]!.texte} ?</em>}
        </p>
      )}
      {pub.phase === 'jeu' && (
        <EnCours
          remaining={remaining}
          total={pub.durationMs}
          texte={equipe ? `${equipe}, répondez !` : 'Répondez tous, vite !'}
        />
      )}
      {pub.phase === 'vol' && (
        <EnCours
          remaining={remaining}
          total={pub.durationMs}
          texte={`${equipe}, une seule réponse pour tout voler !`}
        />
      )}
      {pub.phase === 'bilan' && pub.gagnants !== null && (
        <p className="db-pied tl-grand">
          {EQUIPES[pub.gagnants]} {pub.vole ? 'volent' : 'empochent'} {pub.cagnotte} points !
        </p>
      )}
      <Equipes equipes={pub.equipes} active={pub.phase === 'bilan' ? pub.gagnants : pub.main} />
    </section>
  );
}
