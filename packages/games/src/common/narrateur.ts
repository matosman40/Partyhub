import type { GameJob, JobOutcome } from '@partyhub/shared';
import { mediasWeb, sansErreur } from '../web/medias.js';

/**
 * Le narrateur : chaque texte fixe reçoit sa voix, et parfois un bruit, demandés à l’avance et jamais attendus. Un
 * texte sans prénom n’est fabriqué qu’une fois : le serveur garde le fichier.
 */
export interface AudioNarre {
  voix: string | null;
  bruit: string | null;
}
export interface EtatNarre {
  audio: Record<string, AudioNarre>;
  enCours: { texte: string; bruit: string | null } | null;
}
export const SILENCE: AudioNarre = { voix: null, bruit: null };
export const narrationVide = (): EtatNarre => ({ audio: {}, enCours: null });

type ATraiter = ReadonlyArray<{ texte: string; bruit?: string | null }>;
/** `aPreparer` donne les textes utiles, du plus pressé au moins pressé. */
export function narrateur<S extends EtatNarre>(aPreparer: (s: S) => ATraiter) {
  const demander = (s: S): S => {
    if (s.enCours) return s;
    const suivant = aPreparer(s).find((x) => !(x.texte in s.audio));
    return suivant ? { ...s, enCours: { texte: suivant.texte, bruit: suivant.bruit ?? null } } : s;
  };
  return {
    demander,
    pendingJob: (s: S): GameJob | null =>
      s.enCours ? { id: `voix:${s.enCours.texte}`, kind: 'web', input: s.enCours } : null,
    async runJob(job: GameJob): Promise<AudioNarre> {
      const { texte, bruit } = job.input as NonNullable<EtatNarre['enCours']>;
      const web = mediasWeb();
      const [v, b] = await Promise.all([
        sansErreur(web?.voix(texte), null),
        bruit ? sansErreur(web?.bruit(bruit), null) : null,
      ]);
      return { voix: v, bruit: b };
    },
    completeJob(s: S, jobId: string, outcome: JobOutcome): S {
      if (!s.enCours || jobId !== `voix:${s.enCours.texte}`) return s;
      const audio = outcome.ok ? (outcome.value as AudioNarre) : SILENCE;
      return demander({ ...s, enCours: null, audio: { ...s.audio, [s.enCours.texte]: audio } });
    },
  };
}
