import { deviceInfoSchema } from './devices.js';
import { z } from 'zod';
import { ROOM_CODE_PATTERN } from './room-codes.js';
import { AVATAR_EMOJIS } from './avatars.js';
import { characterSchema } from './characters.js';
import { themeIdSchema } from './grille-themes.js';

export const PLAYER_NAME_MAX = 16;

export const roomCodeSchema = z.string().trim().regex(ROOM_CODE_PATTERN, 'Code de salle invalide : 4 à 6 chiffres.');

export const playerNameSchema = z
  .string()
  .trim()
  .min(1, 'Entrez un pseudo')
  .max(PLAYER_NAME_MAX, `Pseudo trop long (${PLAYER_NAME_MAX} caractères maximum)`)
  .regex(/^[\p{L}\p{N} _.'-]+$/u, "Pseudo : lettres, chiffres, espaces et - _ . ' uniquement");

const tokenSchema = z.string().min(20).max(128);

/** Jeux au plus dans un grand bordel. */
export const PROGRAMME_MAX = 12;

export const createRoomSchema = z.object({
  gameId: z
    .string()
    .min(1)
    .max(64)
    .regex(/^[a-z0-9-]+$/),
  practice: z.boolean().optional(),
  /** Mode Soirée : les jeux s’enchaînent dans la même salle. */
  evening: z.boolean().optional(),
  /** Grand bordel : ces jeux à la suite, dans cet ordre. Le dernier compte double. */
  programme: z
    .array(
      z
        .string()
        .max(64)
        .regex(/^[a-z0-9-]+$/),
    )
    .min(2)
    .max(PROGRAMME_MAX)
    .optional(),
  /** Décor du plateau, pour les jeux qui en ont un (salon de test). */
  theme: themeIdSchema.optional(),
});

export const handoffClaimSchema = z.object({
  code: roomCodeSchema,
  handoffCode: z.string().regex(/^\d{6}$/, 'Code à 6 chiffres.'),
});

export const hostConnectSchema = z.object({
  code: roomCodeSchema,
  hostToken: tokenSchema,
  screen: z.boolean().optional(),
});

export const joinSchema = z.object({
  code: roomCodeSchema,
  name: playerNameSchema,
  token: tokenSchema.optional(),
  profileToken: tokenSchema.optional(),
  device: deviceInfoSchema.optional(),
});

export const observerJoinSchema = z.object({
  code: roomCodeSchema,
  device: deviceInfoSchema.optional(),
});

export const chatSchema = z.object({
  text: z.string().trim().min(1).max(120),
});

/** Réactions autorisées : petit jeu fermé pour éviter les abus. */
export const REACTION_EMOJIS = ['👏', '😂', '🔥', '😱', '🎉', '👀', '💀', '❤️'] as const;
export const microSignalSchema = z.object({
  type: z.enum(['pret', 'appel', 'offre', 'reponse', 'chemin', 'fin', 'relais']),
  corps: z.string().max(12_000).optional(),
});
export const playerMicroSchema = z.object({ vers: z.string().max(64).optional(), signal: microSignalSchema });
export const hostMicroSchema = z.object({ playerId: z.string().min(1).max(64), signal: microSignalSchema });
export const hostTunnelSchema = z.object({ on: z.boolean().optional() });
/** Humeurs proposées pour chercher un GIF en un appui. */
export const GIF_THEMES = [
  { id: 'mort-de-rire', e: '😂', label: 'Mort de rire', q: 'laughing hard' },
  { id: 'bravo', e: '👏', label: 'Bravo', q: 'applause' },
  { id: 'gene', e: '🫣', label: 'La gêne', q: 'awkward' },
  { id: 'consterne', e: '🤦', label: 'Consterné', q: 'facepalm' },
  { id: 'choque', e: '😱', label: 'Choqué', q: 'shocked face' },
  { id: 'danse', e: '🕺', label: 'Danse', q: 'funny dance' },
  { id: 'menace', e: '🔪', label: 'Menace', q: 'i am watching you' },
  { id: 'sante', e: '🍻', label: 'Santé !', q: 'cheers drinks' },
] as const;
/** Recherche de GIF depuis un téléphone. Les résultats passent par le filtre de contenu de Klipy. */
export const gifSearchSchema = z.object({ q: z.string().trim().min(2).max(40) });
/** GIF choisi parmi les résultats : seul un identifiant déjà proposé par le serveur est accepté. */
export const gifSchema = z.object({ media: z.string().regex(/^[a-f0-9]{24}$/) });
export const reactionSchema = z.object({
  emoji: z.enum(REACTION_EMOJIS),
});

export const PROFILE_USERNAME_PATTERN = /^[a-z0-9_]{3,20}$/;
export const usernameSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(PROFILE_USERNAME_PATTERN, 'Identifiant : 3 à 20 caractères, lettres sans accent, chiffres ou _');

export const passwordSchema = z
  .string()
  .min(8, 'Mot de passe : 8 caractères minimum')
  .max(128, 'Mot de passe trop long');

/** Image de profil : data URL JPEG ou PNG, redimensionnée côté navigateur. */
export const avatarImageSchema = z
  .string()
  .max(60_000, 'Image trop lourde')
  .regex(/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/, 'Format d’image non reconnu');

/** Code secret d’un profil : il le retrouve sur un autre téléphone, avec le nom. */
export const profileCodeSchema = z.string().regex(/^\d{4,6}$/, 'Le code compte 4 à 6 chiffres.');

/** Son personnel : un bruitage de l’application, ou une voix du profil. */
export const BUZZER_SFX = ['buzz', 'prout', 'trombone', 'boing', 'explode', 'applaudir', 'tada'] as const;
export const buzzerSchema = z.union([
  z.literal(''),
  z.enum(BUZZER_SFX.map((n) => `sfx:${n}`) as [string, ...string[]]),
  z.string().regex(/^voix:[A-Za-z0-9-]{8,64}$/),
]);

/**
 * Création d’un profil. Par défaut : le pseudo seul, sans mot de passe (le profil se garde sur cet appareil).
 * Les anciens comptes, créés avec un identifiant et un mot de passe, restent acceptés.
 */
export const registerSchema = z
  .object({
    displayName: playerNameSchema,
    username: usernameSchema.optional(),
    password: passwordSchema.optional(),
    code: profileCodeSchema.optional(),
  })
  .refine((v) => (v.username === undefined) === (v.password === undefined), {
    message: 'Identifiant et mot de passe vont ensemble.',
  });

export const loginSchema = z.object({
  username: usernameSchema,
  password: z.string().min(1).max(128),
});

export const profileUpdateSchema = z.object({
  displayName: playerNameSchema.optional(),
  avatarHue: z.number().int().min(0).max(359).optional(),
  avatarEmoji: z.enum(AVATAR_EMOJIS).optional(),
  avatarImage: avatarImageSchema.nullable().optional(),
  avatarShared: z.boolean().optional(),
  avatarCharacter: characterSchema.nullable().optional(),
  buzzer: buzzerSchema.optional(),
  album: z.boolean().optional(),
  /** Chaîne vide : plus de code secret. */
  code: z.union([z.literal(''), profileCodeSchema]).optional(),
  soundVolume: z.object({ music: z.number().int().min(0).max(100), sfx: z.number().int().min(0).max(100) }).optional(),
});

export const profileFindSchema = z.object({ displayName: playerNameSchema, code: profileCodeSchema });

export const passwordChangeSchema = z.object({
  current: z.string().min(1).max(128),
  next: passwordSchema,
});

export const noticeSchema = z.object({
  goal: z.string().trim().min(1).max(400),
  steps: z.array(z.string().trim().min(1).max(240)).max(12),
  tips: z.array(z.string().trim().min(1).max(240)).max(8),
});

/** Présentation d’un jeu intégré, modifiable par l’administrateur (le code du jeu reste le même). */
export const gameDetailsSchema = z.object({
  name: z.string().trim().min(3, 'Le nom doit compter au moins 3 caractères.').max(40),
  icon: z.string().trim().min(1).max(8),
  description: z.string().trim().min(1).max(200),
  /** Durée estimée affichée dans le catalogue, en minutes. Absente : celle du code. */
  durationMin: z.number().int().min(1).max(240).optional(),
});

export type GameDetails = z.infer<typeof gameDetailsSchema>;

export const configureSchema = z.object({
  gameSettings: z.record(z.string(), z.unknown()),
});

/** Championnat du salon : 1 à 10 manches, et 0 (sans équipes) ou 2, 3, 4 équipes. */
export const championshipSchema = z.object({
  length: z.number().int().min(1).max(10),
  teams: z.union([z.literal(0), z.literal(2), z.literal(3), z.literal(4)]),
});

export const changeGameSchema = z.object({
  gameId: createRoomSchema.shape.gameId,
  start: z.boolean().optional(),
});

export const eveningSchema = z.object({
  on: z.boolean(),
  handicaps: z.boolean().optional(),
  /** Suspend le départ automatique du jeu suivant. */
  attendre: z.literal(true).optional(),
});

export const kickSchema = z.object({
  playerId: z.string().min(1).max(64),
});

/** Action de l’écran principal : type court, payload libre (validé ensuite par le jeu). */
export const hostGameActionSchema = z.object({
  type: z.string().min(1).max(40),
  payload: z.unknown().optional(),
});

export const pauseSchema = z.object({
  paused: z.boolean(),
});

export const readySchema = z.object({
  ready: z.boolean(),
});

export const actionSchema = z.object({
  commandId: z.string().min(1).max(64),
  type: z.string().min(1).max(40),
  payload: z.unknown().optional(),
});

/** Selfie : un petit carré JPEG, réduit par le téléphone. En base64, environ un tiers de plus que le fichier. */
export const SELFIE_MAX_CHARS = 200_000;
export const selfieSchema = z.object({
  image: z
    .string()
    .max(SELFIE_MAX_CHARS)
    .regex(/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/)
    .nullable(),
});
