/** Musiques de fond qu’un joueur choisit depuis son téléphone, pour accompagner un vrai jeu posé sur la table. */
export const AMBIANCES = ['silence', 'calme', 'entrainante', 'bossa', 'cartes', 'folie', 'macabre'] as const;
export type Ambiance = (typeof AMBIANCES)[number];

export const AMBIANCE: Readonly<Record<Ambiance, { nom: string; fichier: string | null }>> = {
  silence: { nom: 'Silence', fichier: null },
  calme: { nom: 'Lofi calme', fichier: '/sons/musique-partie.mp3' },
  entrainante: { nom: 'Lofi qui bouge', fichier: '/sons/musique-action.mp3' },
  bossa: { nom: 'Bossa', fichier: '/sons/musique-salon.mp3' },
  cartes: { nom: 'Tripot', fichier: '/sons/musique-cartes.mp3' },
  folie: { nom: 'Swing déjanté', fichier: '/sons/musique-folie.mp3' },
  macabre: { nom: 'Macabre', fichier: '/sons/musique-macabre.mp3' },
};

/** Ambiance annoncée par la vue publique d’un jeu, ou undefined quand il ne laisse pas choisir. */
export function ambianceDe(vue: unknown): Ambiance | undefined {
  const a = (vue as { ambiance?: unknown } | null | undefined)?.ambiance;
  return typeof a === 'string' && Object.hasOwn(AMBIANCE, a) ? (a as Ambiance) : undefined;
}
