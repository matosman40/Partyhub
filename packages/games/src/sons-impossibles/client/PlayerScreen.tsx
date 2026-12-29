import { useWakeLock } from '../../client/device.js';
import { Enregistreur } from '../../client/enregistreur.js';
import { useRemaining } from '../../client/hooks.js';
import { Objet } from '../../client/Objet.js';
import { Erreur, Patience, useEnvoi } from '../../client/soiree.js';
import type { PlayerViewProps } from '../../client/types.js';
import { FinalScreen, TimerBar, WaitingScreen } from '../../client/ui.js';
import { BRUIT_MS, type SonsImpossiblesPrivate, type SonsImpossiblesPublic } from '../module.js';

export function SonsImpossiblesPlayer({ publicState, playerState, send, now }: PlayerViewProps) {
  const pub = publicState as SonsImpossiblesPublic | undefined;
  const me = playerState as SonsImpossiblesPrivate | undefined;
  const remaining = useRemaining(pub?.endsAt, now);
  const { busy, error, envoyer } = useEnvoi(send);
  useWakeLock(Boolean(pub) && pub?.phase !== 'final');
  if (!pub || !me) return null;
  if (pub.phase === 'final') return <FinalScreen points={me.points} rank={me.rank} />;
  if (pub.phase === 'studio' && me.commande && !me.pret)
    return (
      <section className="player-game fade-in tl-phone">
        <h2>Faites ce bruit</h2>
        <p className="tl-secret">
          <Objet e={me.commande.e} /> {me.commande.nom}
        </p>
        <p className="muted">Quatre secondes, à la bouche, sans dire le mot. Les autres devront deviner.</p>
        <Enregistreur ms={BRUIT_MS} fait={me.enregistre} disabled={busy} onSon={(son) => envoyer('bruit', { son })} />
        <Erreur texte={error} />
        <button type="button" className="btn" disabled={busy} onClick={() => void envoyer('pret')}>
          {me.enregistre ? 'C’est bon, je le garde' : 'Passer mon tour'}
        </button>
      </section>
    );
  if (pub.phase === 'studio')
    return <Patience icone="🎧" titre="C’est dans la boîte" texte="On attend les autres artistes." />;
  if (me.auteur && (pub.phase === 'annonce' || pub.phase === 'reponse'))
    return <Patience icone="🤐" titre="C’est votre bruit" texte="Gardez un visage neutre." />;
  if (pub.phase === 'reponse' && me.choix === null)
    return (
      <section className="player-game fade-in tl-phone">
        <h2>{pub.consigne ?? 'Vous entendez quoi ?'}</h2>
        <TimerBar remaining={remaining} total={pub.durationMs} />
        <div className="mj-choix is-liste si-reponses">
          {pub.choix.map((c, i) => (
            <button
              key={c.nom}
              type="button"
              className="btn"
              disabled={busy}
              onClick={() => void envoyer('reponse', { choix: i })}
            >
              <span aria-hidden="true">
                <Objet e={c.e} />
              </span>
              <strong>{c.nom}</strong>
            </button>
          ))}
        </div>
        <Erreur texte={error} />
      </section>
    );
  if (pub.phase === 'reponse') return <Patience icone="✅" titre="C’est noté" texte="Prenez un air sûr de vous." />;
  if (pub.phase === 'solution' && me.juste !== null)
    return me.juste ? (
      <Patience icone="🎯" titre="Bonne oreille !" texte={`${me.points} points pour vous.`} />
    ) : (
      <Patience icone="🙉" titre="Raté" texte={`C’était : ${pub.noms.map((n) => n.nom).join(' + ')}.`} />
    );
  if (pub.phase === 'annonce') return <Patience icone="👂" titre="Tendez l’oreille" texte="Le son arrive sur la TV." />;
  return <WaitingScreen title="Regardez la TV" text={`${me.points} points pour vous.`} />;
}
