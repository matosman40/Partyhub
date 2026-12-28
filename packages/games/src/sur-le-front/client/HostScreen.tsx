import { useEffect, useRef } from 'react';
import type { HostViewProps } from '../../client/types.js';
import { play } from '../../client/audio.js';
import { Cadran } from '../../client/Cadran.js';
import { useRemaining } from '../../client/hooks.js';
import { Avatar, FinalHost, WaitingScreen } from '../../client/ui.js';
import type { FrontPublic } from './types.js';

export function FrontHost({ publicState, now }: HostViewProps) {
  const pub = publicState as FrontPublic | undefined;
  const remaining = useRemaining(pub?.endsAt, now);
  const faits = pub?.faits.length ?? 0;
  const dernier = pub?.faits.at(-1);
  const vus = useRef(faits);
  useEffect(() => {
    if (faits > vus.current) play(dernier?.ok ? 'pickup' : 'boing');
    vus.current = faits;
  }, [faits, dernier]);

  if (!pub) return null;
  if (pub.phase === 'final') return <FinalHost ranking={pub.ranking} />;
  if (pub.phase === 'ready' || !pub.acteur) return <WaitingScreen title="Préparez vos fronts…" />;
  const name = pub.acteur.name;

  return (
    <section className={`game-host tl sf is-${pub.phase}`}>
      <p className="tl-etape">
        Passage {pub.passage} / {pub.total}
      </p>
      <div className="sf-scene">
        <div className="sf-tete">
          <span className="sf-tel" aria-hidden="true">
            {pub.phase === 'jeu' ? '?' : pub.consigne.icon}
          </span>
          <Avatar name={name} size="lg" />
          <strong>{name}</strong>
        </div>

        {pub.phase === 'pret' && (
          <div className="sf-texte">
            <h2 className="tl-titre">{name}, à vous !</h2>
            <p className="tl-grand">Prenez votre téléphone et touchez « Je suis prêt ».</p>
            <Consigne pub={pub} />
          </div>
        )}

        {pub.phase === 'pose' && (
          <div className="sf-texte">
            <h2 className="tl-titre">Téléphone sur le front !</h2>
            <p className="tl-compte" key={Math.ceil(remaining / 1000)}>
              {Math.max(1, Math.ceil(remaining / 1000))}
            </p>
            <Consigne pub={pub} />
          </div>
        )}

        {pub.phase === 'jeu' && (
          <div className="sf-texte">
            <Consigne pub={pub} grand />
            <p className="sf-score" key={pub.trouves}>
              {pub.trouves} <small>{pub.trouves > 1 ? 'trouvés' : 'trouvé'}</small>
            </p>
          </div>
        )}

        {pub.phase === 'bilan' && (
          <div className="sf-texte">
            <h2 className="tl-titre">{titreBilan(pub)}</h2>
            {pub.aide ? (
              <p className="tl-grand">
                Meilleur complice : <strong>{pub.aide}</strong> +100
              </p>
            ) : (
              !pub.saute && <p className="tl-grand">{name} choisit son meilleur complice…</p>
            )}
          </div>
        )}
        {pub.phase === 'jeu' && <Cadran remaining={remaining} total={pub.durationMs} />}
      </div>
      {pub.faits.length > 0 && (
        <ul className="sf-mots" aria-label="Mots joués">
          {pub.faits.slice(-9).map((f, i) => (
            <li key={`${pub.faits.length - i}-${f.mot}`} className={f.ok ? 'is-ok' : 'is-non'}>
              <span aria-hidden="true">{f.ok ? '✔' : '✖'}</span> {f.mot}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function titreBilan(pub: FrontPublic): string {
  const name = pub.acteur?.name ?? '';
  if (pub.saute) return `${name} passe son tour`;
  if (pub.trouves === 0) return `${name} n’a rien trouvé. Rien.`;
  return `${name} : ${pub.trouves} mot${pub.trouves > 1 ? 's' : ''}, ${pub.trouves * 100} points`;
}

function Consigne({ pub, grand = false }: { pub: FrontPublic; grand?: boolean }) {
  return (
    <div className={`sf-consigne${grand ? ' is-grand' : ''}`}>
      <span aria-hidden="true">{pub.consigne.icon}</span>
      <p>
        <strong>{pub.consigne.titre}</strong>
        {pub.consigne.texte}
      </p>
    </div>
  );
}
