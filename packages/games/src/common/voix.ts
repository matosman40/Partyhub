/** Effets de voix du micro en direct : ce que le téléphone propose et que la TV applique. */
export const EFFETS_VOIX = [
  { id: 'normal', emoji: '🎤', nom: 'Normale' },
  { id: 'grave', emoji: '🐻', nom: 'Grave' },
  { id: 'aigu', emoji: '🐭', nom: 'Aiguë' },
  { id: 'helium', emoji: '🎈', nom: 'Hélium' },
  { id: 'demon', emoji: '👹', nom: 'Démon' },
  { id: 'robot', emoji: '🤖', nom: 'Robot' },
  { id: 'megaphone', emoji: '📢', nom: 'Mégaphone' },
  { id: 'cathedrale', emoji: '⛪', nom: 'Cathédrale' },
  { id: 'choeur', emoji: '👥', nom: 'Chœur' },
  { id: 'ivre', emoji: '🥴', nom: 'Trois grammes' },
] as const;

export type EffetVoix = (typeof EFFETS_VOIX)[number]['id'];
export const IDS_EFFETS = EFFETS_VOIX.map((e) => e.id) as [EffetVoix, ...EffetVoix[]];
