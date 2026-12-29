import { useEffect } from 'react';
import { play } from '../../client/audio.js';
import { useRemaining } from '../../client/hooks.js';
import { Sons } from '../../client/media-web.js';
import { Ambiance, Narration } from '../../client/narration.js';
import { Objet } from '../../client/Objet.js';
import { EnCours } from '../../client/soiree.js';
import type { HostViewProps } from '../../client/types.js';
import { Avatar, FinalHost, WaitingScreen } from '../../client/ui.js';
import { adresseMedia } from '../../web/medias.js';
import type { EnquetePublic } from '../module.js';
import { TITRE_TRAIT } from './commun.js';

export function EnqueteHost({ publicState, now }: HostViewProps) {
  const pub = publicState as EnquetePublic | undefined;
  const remaining = useRemaining(pub?.endsAt, now);
  const phase = pub?.phase;
  const attrape = pub?.attrape;
  useEffect(() => {
    if (phase === 'crime') play('die');
    if (phase === 'trace') play('roulement');
    if (phase === 'verdict') play(attrape ? 'win' : 'trombone');
  }, [phase, attrape]);
  if (!pub) return null;
  if (phase === 'final') return <FinalHost ranking={pub.ranking} />;
  if (phase === 'ready')
    return <WaitingScreen title="Le commissaire arrive" text="Ne touchez à rien. Surtout au buffet." />;

  const consignes: Partial<Record<NonNullable<typeof phase>, string>> = {
    fiche: `Lisez votre fiche. Gardez votre téléphone pour vous. Prêts : ${pub.faits} / ${pub.attendus}`,
    debat: `Débattez ! Prêts à continuer : ${pub.faits} / ${pub.attendus}`,
    vote: `Qui est coupable ? ${pub.faits} / ${pub.attendus} votes`,
  };
  return (
    <section className={`game-host tl db mj eq is-${phase}`}>
      <p className="tl-etape">
        {phase === 'crime' ? 'L’affaire du soir' : pub.titre}
        {pub.manche > 0 && ` · trace ${pub.manche} / ${pub.manches}`}
        {pub.total > 1 && ` · affaire ${pub.numero} / ${pub.total}`}
      </p>
      <Ambiance nom={phase === 'verdict' ? 'espion' : 'suspense'} volume={0.16} />
      {phase === 'crime' && (
        <>
          {pub.audio.bruit && <Sons sources={[adresseMedia(pub.audio.bruit)]} />}
          <h2 className="tl-titre">{pub.titre}</h2>
        </>
      )}
      {phase === 'verdict' && <h2 className="tl-titre">{pub.attrape ? 'Arrêté !' : 'Le coupable s’échappe'}</h2>}
      {pub.texte && <Narration key={pub.texte} texte={pub.texte} voix={pub.audio.voix} />}
      {phase === 'fiche' && (
        <p className="si-grand" aria-hidden="true">
          <Objet e="🔎" />
        </p>
      )}
      {pub.traces.length > 0 && phase !== 'trace' && phase !== 'verdict' && (
        <ul className="eq-traces" aria-label="Traces du coupable">
          {pub.traces.map((t) => (
            <li key={t.trait}>
              <span aria-hidden="true">
                <Objet e={TITRE_TRAIT[t.trait].e} />
              </span>
              <small>{TITRE_TRAIT[t.trait].nom}</small>
              <strong>{t.valeur}</strong>
            </li>
          ))}
        </ul>
      )}
      <ul className={`ci-equipage eq-suspects ${phase === 'verdict' ? 'is-verdict' : ''}`}>
        {pub.suspects.map((x) => (
          <li key={x.name} className={x.role ? `is-${x.role}` : undefined}>
            <Avatar name={x.name} />
            <span>{x.name}</span>
            {phase === 'verdict' && (
              <em>
                {x.role === 'coupable'
                  ? 'Coupable'
                  : x.role === 'complice'
                    ? 'Complice'
                    : x.accuse
                      ? 'Accusé à tort'
                      : ''}
                {x.voix > 0 && ` · ${x.voix} vote${x.voix > 1 ? 's' : ''}`}
              </em>
            )}
          </li>
        ))}
      </ul>
      {phase && consignes[phase] && <EnCours remaining={remaining} total={pub.durationMs} texte={consignes[phase]} />}
    </section>
  );
}
