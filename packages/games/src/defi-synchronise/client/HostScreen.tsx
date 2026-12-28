import { useEffect } from 'react';
import { play } from '../../client/audio.js';
import { useRemaining } from '../../client/hooks.js';
import { EnCours } from '../../client/soiree.js';
import type { HostViewProps } from '../../client/types.js';
import { Avatar, FinalHost, WaitingScreen } from '../../client/ui.js';
import type { DefiPublic } from '../module.js';

export const REGLES: Record<string, [string, string]> = {
  meme: ['Tous pareils', 'Répondez comme les autres.'],
  unique: ['Soyez unique', 'Personne ne doit dire comme vous.'],
  vote: ['Au vote', 'La meilleure réponse gagne.'],
  photo: ['Devant la caméra', 'Tous en même temps. Le groupe vote.'],
};

export function DefiHost({ publicState, hostState, now }: HostViewProps) {
  const pub = publicState as DefiPublic | undefined;
  const photos = ((hostState as { photos?: string[] } | undefined)?.photos ?? []) as string[];
  const remaining = useRemaining(pub?.endsAt, now);
  const phase = pub?.phase;
  useEffect(() => {
    if (phase === 'roulement') play('roulement');
    if (phase === 'revelation') play('tada');
    if (phase === 'bilan') play('applaudir');
  }, [phase]);
  if (!pub) return null;
  if (pub.phase === 'final') return <FinalHost ranking={pub.ranking} />;
  if (pub.phase === 'ready' || !pub.consigne) return <WaitingScreen title="On synchronise les montres…" />;
  const { genre, texte } = pub.consigne;
  const [regle, detail] = REGLES[genre]!;
  const comptes = genre === 'meme' || genre === 'unique';
  return (
    <section className={`game-host tl db mj is-${pub.phase}`}>
      <p className="tl-etape">
        🫵 Défi {pub.manche} / {pub.total} · {regle}
      </p>
      <h2 className="tl-titre mj-question">{texte}</h2>
      {phase === 'reponse' && (
        <>
          <p className="tl-grand">{detail}</p>
          <ul className="mj-prets">
            {pub.prets.map((p) => (
              <li key={p.name} className={p.pret ? 'is-pret' : undefined}>
                <Avatar name={p.name} size="lg" />
                <span>{p.pret ? 'Prêt' : p.name}</span>
              </li>
            ))}
          </ul>
          <EnCours remaining={remaining} total={pub.durationMs} texte="Répondez en secret, sur votre téléphone." />
        </>
      )}
      {phase === 'roulement' && (
        <div className="fst-panneau">
          <p className="tl-compte">3, 2, 1…</p>
        </div>
      )}
      {(phase === 'revelation' || phase === 'vote' || phase === 'bilan') && (
        <>
          <ol className={`mj-carnet ${genre === 'photo' ? 'mj-galerie' : 'mj-reponses'}`}>
            {pub.reponses.map((r, i) => (
              <li key={r.name} className={r.gain > 0 ? 'is-gagnante' : undefined}>
                {genre === 'photo' ? (
                  <img src={photos[i]} alt={`Photo de ${r.name}`} />
                ) : (
                  <p className="mj-reponse">{r.texte}</p>
                )}
                <strong>{r.name}</strong>
                {r.gain > 0 && <span>+{r.gain}</span>}
              </li>
            ))}
          </ol>
          {phase === 'vote' ? (
            <EnCours remaining={remaining} total={pub.durationMs} texte={`Votez ! ${pub.votants} / ${pub.electeurs}`} />
          ) : (
            <p className="db-pied tl-grand">
              {comptes
                ? pub.reponses.some((r) => r.gain > 0)
                  ? genre === 'meme'
                    ? 'Les grands esprits se rencontrent. Les autres aussi.'
                    : 'Bravo aux originaux.'
                  : genre === 'meme'
                    ? 'Aucun point commun. Pourquoi êtes-vous amis ?'
                    : 'Vous êtes tous interchangeables.'
                : phase === 'bilan'
                  ? 'Le peuple a parlé.'
                  : 'Admirez.'}
            </p>
          )}
        </>
      )}
    </section>
  );
}
