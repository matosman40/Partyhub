import { useEffect, useState, useSyncExternalStore } from 'react';
import {
  AMBIANCE,
  type Ambiance,
  isMuted,
  onMuteChange,
  playLoopFile,
  setSfxFiles,
  setSoundLevels,
  stopLoopFile,
} from '@partyhub/games/client';
import { authHeaders, readProfileToken } from './profile/session.js';
import { MUSIC_DEFAULTS, type MusicSlot, type SfxName } from '@partyhub/shared';
import { api } from './api.js';

/**
 * Sons choisis dans l’administration : musique de fond des menus, de l’accueil et de la fin de partie,
 * et bruitages des jeux. Chaque appareil joue ce qui concerne la page qu’il affiche.
 */

export interface PublicSounds {
  music: Record<MusicSlot, string | null>;
  /** Volume de chaque musique, de 0 à 100. */
  musicVolume: Record<MusicSlot, number>;
  /** Volume général des bruitages, de 0 à 100. */
  sfxVolume: number;
  sfx: Record<SfxName, string | null>;
}

/** Volume général (administration) et volume du profil connecté, en pourcentage. */
let adminSfxVolume = 100;
let profileVolume = { music: 100, sfx: 100 };

function applyVolumes(): void {
  setSoundLevels({ sfx: (adminSfxVolume * profileVolume.sfx) / 100, music: profileVolume.music });
}

/** Volume de la musique choisi par le profil, de 0 à 1 : multiplie le volume de l'emplacement. */
export function profileMusicFactor(): number {
  return profileVolume.music / 100;
}

/** Applique le volume du profil : les bruitages et la musique suivent tout de suite. */
export function setProfileSoundVolume(volume: { music: number; sfx: number }): void {
  profileVolume = volume;
  applyVolumes();
  publishSounds(sounds);
}

let sounds: PublicSounds | null = null;
const soundListeners = new Set<() => void>();
/** Bruitages du jeu affiché (paquet importé) : ils remplacent les bruitages globaux pendant que sa salle est ouverte. */
let gameSfx: Partial<Record<SfxName, string>> = {};

/** Fusion des bruitages : ceux du jeu affiché l’emportent, les réglages globaux restent pour le reste. Fonction pure. */
export function mergeSfxFiles(
  global: Partial<Record<SfxName, string | null>>,
  game: Partial<Record<SfxName, string>>,
): Partial<Record<SfxName, string | null>> {
  return { ...global, ...game };
}

/** Règle la table des bruitages : ceux du jeu affiché d’abord, puis les réglages globaux. */
function applySfx(): void {
  setSfxFiles(mergeSfxFiles(sounds?.sfx ?? {}, gameSfx));
}

function publishSounds(next: PublicSounds | null): void {
  sounds = next;
  adminSfxVolume = next?.sfxVolume ?? 100;
  applyVolumes();
  applySfx();
  for (const listener of soundListeners) listener();
}

/** Charge les sons publics. Un échec laisse les bruitages d’origine et la musique coupée. */
export async function loadSoundSettings(): Promise<void> {
  try {
    const res = await api<{ sounds: PublicSounds }>('/api/sound-settings');
    publishSounds(res.sounds);
  } catch {
    publishSounds(null);
  }
  // Le volume du profil connecté (s'il y en a un) s'applique à toutes les pages.
  if (readProfileToken()) {
    try {
      const me = await api<{ profile: { soundVolume: { music: number; sfx: number } } }>('/api/profiles/me', {
        headers: authHeaders(),
      });
      setProfileSoundVolume(me.profile.soundVolume);
    } catch {
      /* sans profil valide, le volume reste celui de l'administration */
    }
  }
}

export function usePublicSounds(): PublicSounds | null {
  return useSyncExternalStore(
    (listener) => {
      soundListeners.add(listener);
      return () => {
        soundListeners.delete(listener);
      };
    },
    () => sounds,
    () => null,
  );
}

/*
 * Sons d’un jeu importé (format 4) : bruitages et musique de partie, décrits par le paquet. Seuls les jeux du registre
 * importés (préfixes pkg-, pkgb-, pkgq-, pkgr-) en ont. Un jeu intégré à l’application garde les sons globaux.
 */

export interface GameSounds {
  sfx: Partial<Record<SfxName, string>>;
  music: { partie?: string };
}

const NO_GAME_SOUNDS: GameSounds = { sfx: {}, music: {} };
const IMPORTED_GAME = /^pkg[bqr]?-/;

/** Vrai pour un jeu importé d’un paquet (identifiant du registre). Les jeux intégrés n’ont pas de sons de paquet. */
export function isImportedGame(gameId: string): boolean {
  return IMPORTED_GAME.test(gameId);
}

/** Sons d’un jeu, par identifiant. Un échec laisse les sons globaux. */
export async function loadGameSounds(gameId: string): Promise<GameSounds> {
  try {
    const res = await api<GameSounds>(`/api/game-sounds/${encodeURIComponent(gameId)}`);
    return { sfx: res.sfx ?? {}, music: res.music ?? {} };
  } catch {
    return NO_GAME_SOUNDS;
  }
}

/**
 * Pendant que la salle d’un jeu importé est affichée : ses bruitages remplacent les globaux, et sa musique de partie
 * tourne quand `playing` est vrai (écran principal seulement). Tout est rendu à la sortie de la salle.
 */
export function usePackageSounds(gameId: string | null, playing: boolean): void {
  const [partie, setPartie] = useState<string | null>(null);
  useEffect(() => {
    setPartie(null);
    if (!gameId || !isImportedGame(gameId)) return;
    let current = true;
    void loadGameSounds(gameId).then((game) => {
      if (!current) return;
      gameSfx = game.sfx;
      applySfx();
      setPartie(game.music.partie ?? null);
    });
    return () => {
      current = false;
      gameSfx = {};
      applySfx();
    };
  }, [gameId]);
  useEffect(() => {
    if (!playing || !partie) return;
    playLoopFile(partie);
    return () => stopLoopFile();
  }, [playing, partie]);
}

/*
 * Demandes de musique : chaque page réclame un emplacement pendant qu’elle est affichée. La dernière
 * réclamation encore vivante l’emporte ; quand une page se ferme, elle libère sa place.
 */

interface Claim {
  token: symbol;
  slot: MusicSlot;
  /** Musique fournie propre au jeu : elle remplace la musique fournie de l’emplacement, jamais un choix de l’administrateur. */
  file?: string;
  /** Fond discret, derrière un jeu où l’on lit et où l’on parle. */
  doux?: boolean;
}

const claims: Claim[] = [];
const claimListeners = new Set<() => void>();

function notifyClaims(): void {
  for (const listener of claimListeners) listener();
}

/** Réclame un emplacement de musique ; renvoie la fonction qui le libère. */
export function claimMusic(slot: MusicSlot, file?: string, doux = false): () => void {
  const claim: Claim = { token: Symbol(slot), slot, file, doux };
  claims.push(claim);
  notifyClaims();
  return () => {
    const index = claims.indexOf(claim);
    if (index >= 0) claims.splice(index, 1);
    notifyClaims();
  };
}

/** Emplacement actif : celui de la dernière réclamation vivante. */
export function activeMusicSlot(): MusicSlot | null {
  return claims.at(-1)?.slot ?? null;
}

/** Réclame un emplacement pendant la durée de la page ; `null` ne réclame rien (silence). */
export function useMusicSlot(slot: MusicSlot | null, file?: string, doux = false): void {
  useEffect(() => {
    if (!slot) return;
    return claimMusic(slot, file, doux);
  }, [slot, file, doux]);
}

/**
 * Jeux où le son compte : un fond discret, qui s’efface aux étapes où l’on écoute une vidéo, un micro ou une voix
 * enregistrée. Sans lui, l’écriture et les votes se faisaient dans un silence de bibliothèque.
 */
const FONDS: Readonly<Record<string, { file: string; silence: readonly string[] }>> = {
  'nimporte-quoi': { file: '/sons/musique-folie.mp3', silence: ['montre'] },
  'qui-suis-je-cinema': { file: '/sons/musique-cartes.mp3', silence: [] },
  'realisateur-fou': { file: '/sons/musique-folie.mp3', silence: ['montage', 'projection'] },
  // Silence pendant les prises : les téléphones enregistreraient la musique.
  'bruitage-humain': { file: '/sons/musique-folie.mp3', silence: ['studio', 'devine', 'solution'] },
  bruitages: { file: '/sons/musique-folie.mp3', silence: ['studio', 'ecoute', 'solution'] },
  'faux-sous-titres': { file: '/sons/musique-cartes.mp3', silence: ['projection', 'diffusion'] },
  'vo-massacree': { file: '/sons/musique-cartes.mp3', silence: ['doublage', 'rediffusion', 'coulisses'] },
  doublage: { file: '/sons/musique-cartes.mp3', silence: ['projection', 'doublage', 'rediffusion'] },
  // Le temps de choisir une chanson et de noter : jamais sous la voix.
  karaoke: { file: '/sons/musique-salon.mp3', silence: ['load', 'repete', 'sing', 'replay'] },
};

/** Jeux silencieux pendant la partie : on y écoute une vidéo, un micro, ou le jeu a déjà ses sons. */
const QUIET_GAMES: ReadonlySet<string> = new Set([
  'grand-doublage',
  'enquete-impossible',
  'sons-impossibles',
  'cinema-interactif',
  'outils',
  'imite-moi',
  'boum',
  'aventure-ia',
  'essai-appareils',
  'plateau-test',
]);
const MACABRE_GAMES: ReadonlySet<string> = new Set([
  'mort-de-rire',
  'humour-noir',
  'loups-village',
  'imposteur',
  'cave-odile',
]);

/** Jeux d’adresse et de vitesse : le lofi de la partie, en plus entraînant. */
const ACTION_GAMES: ReadonlySet<string> = new Set([
  'sauteurs',
  'reflexe',
  'bombes-party',
  'banquise',
  'funambule',
  'micro-defis',
  'defi-synchronise',
]);

/** Jeux de fin de soirée : electro-swing. */
const FOLIE_GAMES: ReadonlySet<string> = new Set([
  'derniere-tournee',
  'zero-dignite',
  'sur-le-front',
  'patate-chaude',
  'ethylotest',
  'plutot-qui',
  'gags-en-rafale',
]);

/** Musique de l’écran principal selon la salle : le salon, la partie (choisie pour le jeu), ou les résultats. */
export function musicForRoom(
  status: string | undefined,
  gameId: string | undefined,
  category: string | undefined,
  phase?: string | null,
  /** Ambiance choisie par les joueurs : elle passe avant la musique du jeu. */
  ambiance?: Ambiance,
): { slot: MusicSlot | null; file?: string; doux?: boolean } {
  if (status !== 'in_game') return { slot: musicForLobby(status) };
  if (ambiance) {
    const { fichier } = AMBIANCE[ambiance];
    return fichier ? { slot: 'partie', file: fichier } : { slot: null };
  }
  const fond = gameId ? FONDS[gameId] : undefined;
  // Étape inconnue : on se tait, plutôt que de couvrir une voix.
  if (fond)
    return !phase || fond.silence.includes(phase) ? { slot: null } : { slot: 'partie', file: fond.file, doux: true };
  // Un jeu importé a ses propres sons ; un quiz vidéo a les siens.
  if (!gameId || QUIET_GAMES.has(gameId) || isImportedGame(gameId) || gameId.startsWith('media-'))
    return { slot: null };
  if (ACTION_GAMES.has(gameId)) return { slot: 'partie', file: '/sons/musique-action.mp3' };
  if (FOLIE_GAMES.has(gameId)) return { slot: 'partie', file: '/sons/musique-folie.mp3' };
  if (MACABRE_GAMES.has(gameId)) return { slot: 'partie', file: '/sons/musique-macabre.mp3' };
  if (category === 'cartes') return { slot: 'partie', file: '/sons/musique-cartes.mp3' };
  if (category === 'solo') return { slot: 'partie', file: '/sons/musique-salon.mp3' };
  return { slot: 'partie' };
}

/** Fichier à jouer pour la demande en cours, selon les réglages publics. */
export function musicFile(slot: MusicSlot, chosen: string | null, file: string | undefined): string | null {
  return file && chosen === MUSIC_DEFAULTS[slot] ? file : chosen;
}

export function activeMusicFile(): string | undefined {
  return claims.at(-1)?.file;
}

export function useActiveMusicDoux(): boolean {
  return useSyncExternalStore(
    (listener) => {
      claimListeners.add(listener);
      return () => {
        claimListeners.delete(listener);
      };
    },
    () => claims.at(-1)?.doux ?? false,
    () => false,
  );
}

export function useActiveMusicFile(): string | undefined {
  return useSyncExternalStore(
    (listener) => {
      claimListeners.add(listener);
      return () => {
        claimListeners.delete(listener);
      };
    },
    activeMusicFile,
    () => undefined,
  );
}

export function useActiveMusicSlot(): MusicSlot | null {
  return useSyncExternalStore(
    (listener) => {
      claimListeners.add(listener);
      return () => {
        claimListeners.delete(listener);
      };
    },
    activeMusicSlot,
    () => null,
  );
}

/** Slot de musique d’un salon, selon son état : menus avant la partie, fin de partie aux résultats. */
export function musicForLobby(status: string | undefined): MusicSlot | null {
  if (status === 'ended') return 'fin';
  if (status === 'waiting' || status === 'full') return 'menus';
  return null;
}

/** Vrai quand le bouton muet est coupé (le son reste réglable depuis le bouton de la page). */
export function useMuted(): boolean {
  return useSyncExternalStore(
    (listener) => onMuteChange(() => listener()),
    () => isMuted(),
    () => false,
  );
}
