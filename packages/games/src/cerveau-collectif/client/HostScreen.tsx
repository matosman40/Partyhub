import { useEffect } from 'react';
import { play } from '../../client/audio.js';
import { Cadran } from '../../client/Cadran.js';
import { useRemaining } from '../../client/hooks.js';
import { Savante } from '../../client/Objet.js';
import type { HostViewProps } from '../../client/types.js';
import { FinalHost, WaitingScreen } from '../../client/ui.js';
import type { CerveauPublic } from '../module.js';

export function CerveauHost({ publicState, now }: HostViewProps) {
  const pub = publicState as CerveauPublic | undefined;
  const remaining = useRemaining(pub?.endsAt, now);
  const son = pub?.bilan ? (pub.bilan.trouveur ? 'tada' : 'trombone') : null;
  const essais = pub?.essais.length ?? 0;
  useEffect(() => {
    if (son) play(son);
  }, [son]);
  useEffect(() => {
    if (essais > 0) play('buzz');
  }, [essais]);
  if (!pub) return null;
  if (pub.phase === 'final') return <FinalHost ranking={pub.ranking} />;
  if (pub.phase === 'ready' || !pub.enigme) return <WaitingScreen title="Connexion des cerveaux…" />;
  const { enigme, bilan } = pub;
  return (
    <section className={`game-host tl db mj a-animateur is-${pub.phase}`}>
      {/* Les huit suspects prennent toute la largeur. */}
      {(bilan || enigme.commun.length <= 1) && <Savante contente={Boolean(bilan?.trouveur)} />}
      <p className="tl-etape">
        🧠 Énigme {pub.numero} / {pub.total} · {pub.reussies} réussie{pub.reussies > 1 ? 's' : ''}
      </p>
      <h2 className="tl-titre mj-question">{bilan ? bilan.solution : enigme.titre}</h2>
      {bilan ? (
        <>
          <p className="tl-grand">
            {bilan.trouveur
              ? `Trouvé par ${bilan.trouveur} : ${bilan.gain} points pour tout le monde.`
              : 'Perdu, tous ensemble.'}
          </p>
          <ul className="mj-parts">
            {bilan.parts.map((p) => (
              <li key={p.name}>
                <strong>{p.name}</strong> {p.indices.join(' · ')}
              </li>
            ))}
          </ul>
        </>
      ) : (
        <>
          <p className="tl-grand">{enigme.consigne}</p>
          {pub.phase === 'jeu' && (
            <div className="mj-enigme">
              <Cadran remaining={remaining} total={pub.durationMs} />
              {enigme.commun.length > 0 && (
                <ul className={enigme.commun.length > 1 ? 'mj-suspects' : 'mj-indice-commun'}>
                  {enigme.commun.map((x) => {
                    const [nom, traits] = x.split(' : ');
                    return (
                      <li key={x}>
                        <strong>{nom}</strong>
                        {traits && <span>{traits}</span>}
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          )}
          {pub.phase === 'jeu' && (
            <p className="db-pied tl-grand">
              {pub.essais.length > 0
                ? `${pub.essais.map((e) => `❌ ${e.texte}`).join('  ')}. Encore ${pub.restants} essai${pub.restants > 1 ? 's' : ''}.`
                : 'Lisez vos indices à voix haute. Trois essais, pas un de plus.'}
            </p>
          )}
        </>
      )}
    </section>
  );
}
