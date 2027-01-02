import { fieldSettings } from './settings.js';
import { lazyViews } from './lazy-views.js';
import type { GameClientViews } from './types.js';

export type { GameClientViews, HostViewProps, PlayerViewProps, SettingsProps } from './types.js';
export { Avatar, Podium } from './ui.js';
export { AMBIANCE, ambianceDe, type Ambiance } from '../common/ambiances.js';
export { Animateur, DECORS, DecorObjets, Objet, objetUrl, PERSONNAGES, Personnage, Savante } from './Objet.js';
export { MicroContext } from './micro-direct.js';
export type { MicroLien } from './micro-direct.js';
export { AvatarsContext, MoodsContext, SonPersoContext } from './avatar-context.js';
export type { AvatarData } from './avatar-context.js';
export { Character } from './character.js';
export { PixelSprite, pixelBitmapFor } from './PixelSprite.js';
export type { PixelSpriteProps } from './PixelSprite.js';
export { Plateau, PLATEAU_KEY_STEP } from './plateau.js';
export { GrilleView } from './grille/GrilleView.js';
export type { GrilleApparence, GrilleViewProps } from './grille/GrilleView.js';
export { GrilleControleur, actionDepuisTouche, libelleDevant } from './grille/GrilleControleur.js';
export type { ActionTouche, CibleTouche, GrilleControleurProps, ToucheInfo } from './grille/GrilleControleur.js';
export type { PlateauFigure, PlateauProps } from './plateau.js';
export { PrairieScene } from './plateau-scene.js';
export type { CharacterProps } from './character.js';
export { PackFigure, packAtlasUrl, PACK_BUST_FACE, PACK_FULL_POSE } from './character-pack-figure.js';
export type { PackFigureProps } from './character-pack-figure.js';
export { refreshCharacterPacks, useCharacterPacks, usePackInfo } from './character-packs.js';
export type { CharacterPackState } from './character-packs.js';
export { useWakeLock, vibrate, canVibrate } from './device.js';
export {
  audioConstraints,
  canUseMedia,
  parseMediaPrefs,
  readMediaPrefs,
  deviceReady,
  onDevicesChange,
  prepareDevices,
  releaseDevices,
  requestCamera,
  requestMicrophone,
  saveMediaPrefs,
  useMediaPrefs,
  videoConstraints,
  EMPTY_MEDIA_PREFS,
  MEDIA_PREFS_EVENT,
  MEDIA_PREFS_KEY,
} from './media.js';
export type { MediaPrefs } from './media.js';
export {
  cueYieldsToGame,
  isMuted,
  onMuteChange,
  play as playSfx,
  playCue,
  setMuted,
  setSfxFiles,
  setSoundLevels,
  startMusic,
  stopMusic,
  playLoopFile,
  stopLoopFile,
  unlockAudio,
  unlockOnFirstGesture,
  musicTension,
  onMusicTension,
  setMusicTension,
} from './audio.js';
export { SoundToggle } from './SoundToggle.js';
export {
  motionAvailable,
  motionNeedsPermission,
  motionToAsk,
  requestMotionAccess,
  SensorsContext,
  SensorSenderContext,
  useMicLevel,
  useMotionFeed,
  useSensorBroadcast,
  useSensors,
} from './sensors.js';
export type { MicStatus, MotionAccess, MotionFrame, SensorReading, SignalState } from './sensors.js';
export {
  angleDelta,
  GRAVITY,
  HoldTimer,
  levelFromBytes,
  Pulses,
  ShakeDetector,
  SpinTracker,
  Throttle,
  TILT_FULL_DEG,
  tiltFrom,
} from './sensors-core.js';
// Banques BOUM ! : libellés, types et règles de saisie, partagés avec l’administration et le profil.
export { BANK_TYPES, BANK_TYPE_INFO, LEVELS, LEVEL_LABELS, STATUSES, STATUS_LABELS } from '../boum/bank/types.js';
export type { AnswerRule, BankType, EntryStatus, Level } from '../boum/bank/types.js';
export type { ImportCandidate, ImportPreview, ImportRejection } from '../boum/bank/validate.js';
export { cardGamePresets } from '../cards/presets.js';
export { cardGameTemplates, type CardGameTemplate } from '../cards/templates.js';
export { validatePlay, rankValue, RANKS, PRESIDENT_DEFINITION } from '../president/rules.js';
export { CardFace } from '../cards/client/CardFace.js';
export { assetFontFamily } from '../cards/client/fonts.js';
export { entryOf, familyOf, rankingOf } from '../cards/client/common.js';
export type { CardsPublic, CardsPlayerState } from '../cards/client/common.js';

/*
 * Chaque jeu est chargé à la demande (découpage du bundle) : le navigateur ne télécharge
 * le code d’un jeu que lorsqu’on le règle, l’affiche ou le joue. Les vues rendues par les
 * pages doivent donc être sous une frontière Suspense.
 */

/** Vues communes à tous les jeux de cartes (intégrés et personnalisés). */
export const cardViews = lazyViews(() => import('../cards/client/index.js').then((m) => m.cardViews));

/** Vues communes à tous les jeux de plateau (intégrés et personnalisés). */
export const boardViews = lazyViews(() => import('../board/client/index.js').then((m) => m.boardViews));

/** Vues communes à tous les jeux de questions médias (chacun a sa définition côté serveur). */
export const mediaQuizViews = lazyViews(() => import('../media-quiz/client/index.js').then((m) => m.mediaQuizViews));

/** Vues communes à toutes les recettes des paquets de format 3 (chacune a sa disposition côté serveur). */
export const recipeViews = lazyViews(() => import('../recipes/client/index.js').then((m) => m.recipeViews));

/** Vues communes aux jeux créés par les joueurs (« Créer mon jeu »). */
export const scenarioViews = lazyViews(async () => {
  const [{ ScenarioHost }, { ScenarioPlayer }, { ScenarioSettingsForm }] = await Promise.all([
    import('../scenario/client/HostScreen.js'),
    import('../scenario/client/PlayerScreen.js'),
    import('../scenario/client/Settings.js'),
  ]);
  return { Settings: ScenarioSettingsForm, Host: ScenarioHost, Player: ScenarioPlayer };
});

const soloViews = (id: string) =>
  lazyViews(() => import('../solo/client/index.js').then((m) => m.soloClientViews[id]!));

/**
 * Vues navigateur de chaque jeu, indexées par identifiant de jeu.
 * Un nouveau jeu doit ajouter son entrée ici (voir docs/ADDING-A-GAME.md).
 */
export const clientViews: Record<string, GameClientViews> = {
  'quiz-party': lazyViews(async () => {
    const [{ QuizHost }, { QuizPlayer }, { QuizSettings }] = await Promise.all([
      import('../quiz-party/client/HostScreen.js'),
      import('../quiz-party/client/PlayerScreen.js'),
      import('../quiz-party/client/Settings.js'),
    ]);
    return { Settings: QuizSettings, Host: QuizHost, Player: QuizPlayer };
  }),
  'tirage-surprise': lazyViews(async () => {
    const [{ TirageHost }, { TiragePlayer }, { TirageSettings }] = await Promise.all([
      import('../tirage/client/HostScreen.js'),
      import('../tirage/client/PlayerScreen.js'),
      import('../tirage/client/Settings.js'),
    ]);
    return {
      Settings: TirageSettings,
      Host: TirageHost,
      Player: TiragePlayer,
    };
  }),
  'photo-mystere': lazyViews(async () => {
    const [{ PhotoHost }, { PhotoPlayer }, { PhotoSettings }] = await Promise.all([
      import('../photo-mystere/client/HostScreen.js'),
      import('../photo-mystere/client/PlayerScreen.js'),
      import('../photo-mystere/client/Settings.js'),
    ]);
    return { Settings: PhotoSettings, Host: PhotoHost, Player: PhotoPlayer };
  }),
  'phrases-trous': lazyViews(async () => {
    const [{ PhrasesHost }, { PhrasesPlayer }, { PhrasesSettings }] = await Promise.all([
      import('../phrases-trous/client/HostScreen.js'),
      import('../phrases-trous/client/PlayerScreen.js'),
      import('../phrases-trous/client/Settings.js'),
    ]);
    return { Settings: PhrasesSettings, Host: PhrasesHost, Player: PhrasesPlayer };
  }),
  association: lazyViews(async () => {
    const [{ AssociationHost }, { AssociationPlayer }] = await Promise.all([
      import('../association/client/HostScreen.js'),
      import('../association/client/PlayerScreen.js'),
    ]);
    return {
      Settings: fieldSettings([
        { key: 'rounds', label: 'Manches', min: 1, max: 10 },
        { key: 'writeSeconds', label: 'Secondes pour écrire', min: 10, max: 120 },
      ]),
      Host: AssociationHost,
      Player: AssociationPlayer,
    };
  }),
  karaoke: lazyViews(async () => {
    const [{ KaraokeHost }, { KaraokePlayer }, { KaraokeSettingsForm }] = await Promise.all([
      import('../karaoke/client/HostScreen.js'),
      import('../karaoke/client/PlayerScreen.js'),
      import('../karaoke/client/Settings.js'),
    ]);
    return { Settings: KaraokeSettingsForm, Host: KaraokeHost, Player: KaraokePlayer };
  }),
  'humour-noir': recipeViews,
  'derniere-tournee': lazyViews(async () => {
    const [{ TourneeHost }, { TourneePlayer }, { TourneeSettingsForm }] = await Promise.all([
      import('../derniere-tournee/client/HostScreen.js'),
      import('../derniere-tournee/client/PlayerScreen.js'),
      import('../derniere-tournee/client/Settings.js'),
    ]);
    return { Settings: TourneeSettingsForm, Host: TourneeHost, Player: TourneePlayer };
  }),
  'zero-dignite': lazyViews(async () => {
    const [{ DigniteHost }, { DignitePlayer }, { DigniteSettingsForm }] = await Promise.all([
      import('../zero-dignite/client/HostScreen.js'),
      import('../zero-dignite/client/PlayerScreen.js'),
      import('../zero-dignite/client/Settings.js'),
    ]);
    return { Settings: DigniteSettingsForm, Host: DigniteHost, Player: DignitePlayer };
  }),
  'sur-le-front': lazyViews(async () => {
    const [{ FrontHost }, { FrontPlayer }, { FrontSettingsForm }] = await Promise.all([
      import('../sur-le-front/client/HostScreen.js'),
      import('../sur-le-front/client/PlayerScreen.js'),
      import('../sur-le-front/client/Settings.js'),
    ]);
    return { Settings: FrontSettingsForm, Host: FrontHost, Player: FrontPlayer };
  }),
  'patate-chaude': lazyViews(async () => {
    const [{ PatateHost }, { PatatePlayer }, { PatateSettingsForm }] = await Promise.all([
      import('../patate-chaude/client/HostScreen.js'),
      import('../patate-chaude/client/PlayerScreen.js'),
      import('../patate-chaude/client/Settings.js'),
    ]);
    return { Settings: PatateSettingsForm, Host: PatateHost, Player: PatatePlayer };
  }),
  ethylotest: lazyViews(async () => {
    const [{ EthylotestHost }, { EthylotestPlayer }, { EthylotestSettingsForm }] = await Promise.all([
      import('../ethylotest/client/HostScreen.js'),
      import('../ethylotest/client/PlayerScreen.js'),
      import('../ethylotest/client/Settings.js'),
    ]);
    return { Settings: EthylotestSettingsForm, Host: EthylotestHost, Player: EthylotestPlayer };
  }),
  'cave-odile': lazyViews(async () => {
    const [{ CaveHost }, { CavePlayer }, { CaveSettingsForm }] = await Promise.all([
      import('../cave-odile/client/HostScreen.js'),
      import('../cave-odile/client/PlayerScreen.js'),
      import('../cave-odile/client/Settings.js'),
    ]);
    return { Settings: CaveSettingsForm, Host: CaveHost, Player: CavePlayer };
  }),
  doublage: lazyViews(async () => {
    const [{ DoublageHost }, { DoublagePlayer }, { DoublageSettingsForm }] = await Promise.all([
      import('../doublage/client/HostScreen.js'),
      import('../doublage/client/PlayerScreen.js'),
      import('../doublage/client/Settings.js'),
    ]);
    return { Settings: DoublageSettingsForm, Host: DoublageHost, Player: DoublagePlayer };
  }),
  'faux-sous-titres': lazyViews(async () => {
    const [{ SousTitresHost }, { SousTitresPlayer }, { SousTitresSettingsForm }] = await Promise.all([
      import('../faux-sous-titres/client/HostScreen.js'),
      import('../faux-sous-titres/client/PlayerScreen.js'),
      import('../faux-sous-titres/client/Settings.js'),
    ]);
    return { Settings: SousTitresSettingsForm, Host: SousTitresHost, Player: SousTitresPlayer };
  }),
  'phrase-qui-tue': lazyViews(async () => {
    const [{ PhraseHost }, { PhrasePlayer }, { PhraseSettingsForm }] = await Promise.all([
      import('../phrase-qui-tue/client/HostScreen.js'),
      import('../phrase-qui-tue/client/PlayerScreen.js'),
      import('../phrase-qui-tue/client/Settings.js'),
    ]);
    return { Settings: PhraseSettingsForm, Host: PhraseHost, Player: PhrasePlayer };
  }),
  'bluff-collectif': lazyViews(async () => {
    const [{ BluffHost }, { BluffPlayer }, { BluffSettingsForm }] = await Promise.all([
      import('../bluff-collectif/client/HostScreen.js'),
      import('../bluff-collectif/client/PlayerScreen.js'),
      import('../bluff-collectif/client/Settings.js'),
    ]);
    return { Settings: BluffSettingsForm, Host: BluffHost, Player: BluffPlayer };
  }),
  'nimporte-quoi': lazyViews(async () => {
    const [{ NimporteQuoiHost }, { NimporteQuoiPlayer }, { NimporteQuoiSettingsForm }] = await Promise.all([
      import('../nimporte-quoi/client/HostScreen.js'),
      import('../nimporte-quoi/client/PlayerScreen.js'),
      import('../nimporte-quoi/client/Settings.js'),
    ]);
    return { Settings: NimporteQuoiSettingsForm, Host: NimporteQuoiHost, Player: NimporteQuoiPlayer };
  }),
  'bruitage-humain': lazyViews(async () => {
    const [{ BruitageHumainHost }, { BruitageHumainPlayer }, { BruitageHumainSettingsForm }] = await Promise.all([
      import('../bruitage-humain/client/HostScreen.js'),
      import('../bruitage-humain/client/PlayerScreen.js'),
      import('../bruitage-humain/client/Settings.js'),
    ]);
    return { Settings: BruitageHumainSettingsForm, Host: BruitageHumainHost, Player: BruitageHumainPlayer };
  }),
  'sons-impossibles': lazyViews(async () => {
    const [{ SonsImpossiblesHost }, { SonsImpossiblesPlayer }, { SonsImpossiblesSettingsForm }] = await Promise.all([
      import('../sons-impossibles/client/HostScreen.js'),
      import('../sons-impossibles/client/PlayerScreen.js'),
      import('../sons-impossibles/client/Settings.js'),
    ]);
    return { Settings: SonsImpossiblesSettingsForm, Host: SonsImpossiblesHost, Player: SonsImpossiblesPlayer };
  }),
  'cinema-interactif': lazyViews(async () => {
    const [{ CinemaInteractifHost }, { CinemaInteractifPlayer }, { CinemaInteractifSettingsForm }] = await Promise.all([
      import('../cinema-interactif/client/HostScreen.js'),
      import('../cinema-interactif/client/PlayerScreen.js'),
      import('../cinema-interactif/client/Settings.js'),
    ]);
    return { Settings: CinemaInteractifSettingsForm, Host: CinemaInteractifHost, Player: CinemaInteractifPlayer };
  }),
  'realisateur-fou': lazyViews(async () => {
    const [{ RealisateurFouHost }, { RealisateurFouPlayer }, { RealisateurFouSettingsForm }] = await Promise.all([
      import('../realisateur-fou/client/HostScreen.js'),
      import('../realisateur-fou/client/PlayerScreen.js'),
      import('../realisateur-fou/client/Settings.js'),
    ]);
    return { Settings: RealisateurFouSettingsForm, Host: RealisateurFouHost, Player: RealisateurFouPlayer };
  }),
  table: lazyViews(async () => {
    const [{ TableHost }, { TablePlayer }, { TableSettingsForm }] = await Promise.all([
      import('../table/client/HostScreen.js'),
      import('../table/client/PlayerScreen.js'),
      import('../table/client/Settings.js'),
    ]);
    return { Settings: TableSettingsForm, Host: TableHost, Player: TablePlayer };
  }),
  outils: lazyViews(async () => {
    const [{ OutilsHost }, { OutilsPlayer }, { OutilsSettingsForm }] = await Promise.all([
      import('../outils/client/HostScreen.js'),
      import('../outils/client/PlayerScreen.js'),
      import('../outils/client/Settings.js'),
    ]);
    return { Settings: OutilsSettingsForm, Host: OutilsHost, Player: OutilsPlayer };
  }),
  'grand-doublage': lazyViews(async () => {
    const [{ GrandDoublageHost }, { GrandDoublagePlayer }, { GrandDoublageSettingsForm }] = await Promise.all([
      import('../grand-doublage/client/HostScreen.js'),
      import('../grand-doublage/client/PlayerScreen.js'),
      import('../grand-doublage/client/Settings.js'),
    ]);
    return { Settings: GrandDoublageSettingsForm, Host: GrandDoublageHost, Player: GrandDoublagePlayer };
  }),
  'qui-suis-je-cinema': lazyViews(async () => {
    const [{ QuiSuisJeHost }, { QuiSuisJePlayer }, { QuiSuisJeSettingsForm }] = await Promise.all([
      import('../qui-suis-je-cinema/client/HostScreen.js'),
      import('../qui-suis-je-cinema/client/PlayerScreen.js'),
      import('../qui-suis-je-cinema/client/Settings.js'),
    ]);
    return { Settings: QuiSuisJeSettingsForm, Host: QuiSuisJeHost, Player: QuiSuisJePlayer };
  }),
  'enquete-impossible': lazyViews(async () => {
    const [{ EnqueteHost }, { EnquetePlayer }, { EnqueteSettingsForm }] = await Promise.all([
      import('../enquete-impossible/client/HostScreen.js'),
      import('../enquete-impossible/client/PlayerScreen.js'),
      import('../enquete-impossible/client/Settings.js'),
    ]);
    return { Settings: EnqueteSettingsForm, Host: EnqueteHost, Player: EnquetePlayer };
  }),
  'vo-massacree': lazyViews(async () => {
    const [{ VoMassacreeHost }, { VoMassacreePlayer }, { VoMassacreeSettingsForm }] = await Promise.all([
      import('../vo-massacree/client/HostScreen.js'),
      import('../vo-massacree/client/PlayerScreen.js'),
      import('../vo-massacree/client/Settings.js'),
    ]);
    return { Settings: VoMassacreeSettingsForm, Host: VoMassacreeHost, Player: VoMassacreePlayer };
  }),
  'telephone-dessine': lazyViews(async () => {
    const [{ TelephoneHost }, { TelephonePlayer }, { TelephoneSettingsForm }] = await Promise.all([
      import('../telephone-dessine/client/HostScreen.js'),
      import('../telephone-dessine/client/PlayerScreen.js'),
      import('../telephone-dessine/client/Settings.js'),
    ]);
    return { Settings: TelephoneSettingsForm, Host: TelephoneHost, Player: TelephonePlayer };
  }),
  'dessinateur-bourre': lazyViews(async () => {
    const [{ BourreHost }, { BourrePlayer }, { BourreSettingsForm }] = await Promise.all([
      import('../dessinateur-bourre/client/HostScreen.js'),
      import('../dessinateur-bourre/client/PlayerScreen.js'),
      import('../dessinateur-bourre/client/Settings.js'),
    ]);
    return { Settings: BourreSettingsForm, Host: BourreHost, Player: BourrePlayer };
  }),
  bruitages: lazyViews(async () => {
    const [{ BruitagesHost }, { BruitagesPlayer }, { BruitagesSettingsForm }] = await Promise.all([
      import('../bruitages/client/HostScreen.js'),
      import('../bruitages/client/PlayerScreen.js'),
      import('../bruitages/client/Settings.js'),
    ]);
    return { Settings: BruitagesSettingsForm, Host: BruitagesHost, Player: BruitagesPlayer };
  }),
  'vrai-ou-mytho': lazyViews(async () => {
    const [{ MythoHost }, { MythoPlayer }, { MythoSettingsForm }] = await Promise.all([
      import('../vrai-ou-mytho/client/HostScreen.js'),
      import('../vrai-ou-mytho/client/PlayerScreen.js'),
      import('../vrai-ou-mytho/client/Settings.js'),
    ]);
    return { Settings: MythoSettingsForm, Host: MythoHost, Player: MythoPlayer };
  }),
  'trois-manches': lazyViews(async () => {
    const [{ TroisManchesHost }, { TroisManchesPlayer }, { TroisManchesSettingsForm }] = await Promise.all([
      import('../trois-manches/client/HostScreen.js'),
      import('../trois-manches/client/PlayerScreen.js'),
      import('../trois-manches/client/Settings.js'),
    ]);
    return { Settings: TroisManchesSettingsForm, Host: TroisManchesHost, Player: TroisManchesPlayer };
  }),
  'photo-impossible': lazyViews(async () => {
    const [{ PhotoHost }, { PhotoPlayer }, { PhotoSettingsForm }] = await Promise.all([
      import('../photo-impossible/client/HostScreen.js'),
      import('../photo-impossible/client/PlayerScreen.js'),
      import('../photo-impossible/client/Settings.js'),
    ]);
    return { Settings: PhotoSettingsForm, Host: PhotoHost, Player: PhotoPlayer };
  }),
  'grand-sondage': lazyViews(async () => {
    const [{ SondageHost }, { SondagePlayer }, { SondageSettingsForm }] = await Promise.all([
      import('../grand-sondage/client/HostScreen.js'),
      import('../grand-sondage/client/PlayerScreen.js'),
      import('../grand-sondage/client/Settings.js'),
    ]);
    return { Settings: SondageSettingsForm, Host: SondageHost, Player: SondagePlayer };
  }),
  'cerveau-collectif': lazyViews(async () => {
    const [{ CerveauHost }, { CerveauPlayer }, { CerveauSettingsForm }] = await Promise.all([
      import('../cerveau-collectif/client/HostScreen.js'),
      import('../cerveau-collectif/client/PlayerScreen.js'),
      import('../cerveau-collectif/client/Settings.js'),
    ]);
    return { Settings: CerveauSettingsForm, Host: CerveauHost, Player: CerveauPlayer };
  }),
  'defi-synchronise': lazyViews(async () => {
    const [{ DefiHost }, { DefiPlayer }, { DefiSettingsForm }] = await Promise.all([
      import('../defi-synchronise/client/HostScreen.js'),
      import('../defi-synchronise/client/PlayerScreen.js'),
      import('../defi-synchronise/client/Settings.js'),
    ]);
    return { Settings: DefiSettingsForm, Host: DefiHost, Player: DefiPlayer };
  }),
  'mort-de-rire': lazyViews(async () => {
    const [{ MortHost }, { MortPlayer }] = await Promise.all([
      import('../mort-de-rire/client/HostScreen.js'),
      import('../mort-de-rire/client/PlayerScreen.js'),
    ]);
    return {
      Settings: fieldSettings([
        { key: 'tours', label: 'Tours', min: 1, max: 4 },
        { key: 'writeSeconds', label: 'Secondes pour écrire', min: 30, max: 120 },
        { key: 'voteSeconds', label: 'Secondes pour voter', min: 10, max: 60 },
      ]),
      Host: MortHost,
      Player: MortPlayer,
    };
  }),
  'plutot-qui': lazyViews(async () => {
    const [{ PlutotQuiHost }, { PlutotQuiPlayer }] = await Promise.all([
      import('../plutot-qui/client/HostScreen.js'),
      import('../plutot-qui/client/PlayerScreen.js'),
    ]);
    return {
      Settings: fieldSettings([
        { key: 'rounds', label: 'Questions', min: 1, max: 15 },
        { key: 'voteSeconds', label: 'Secondes pour voter', min: 10, max: 90 },
      ]),
      Host: PlutotQuiHost,
      Player: PlutotQuiPlayer,
    };
  }),
  imposteur: lazyViews(async () => {
    const [{ ImposteurHost }, { ImposteurPlayer }, { ImposteurSettingsForm }] = await Promise.all([
      import('../imposteur/client/HostScreen.js'),
      import('../imposteur/client/PlayerScreen.js'),
      import('../imposteur/client/Settings.js'),
    ]);
    return {
      Settings: ImposteurSettingsForm,
      Host: ImposteurHost,
      Player: ImposteurPlayer,
    };
  }),
  'essai-appareils': lazyViews(async () => {
    const [{ EssaiHost }, { EssaiPlayer }, { EssaiSettings }] = await Promise.all([
      import('../essai-appareils/client/HostScreen.js'),
      import('../essai-appareils/client/PlayerScreen.js'),
      import('../essai-appareils/client/Settings.js'),
    ]);
    return { Settings: EssaiSettings, Host: EssaiHost, Player: EssaiPlayer };
  }),
  'micro-defis': lazyViews(async () => {
    const [{ MicroDefisHost }, { MicroDefisPlayer }] = await Promise.all([
      import('../micro-defis/client/HostScreen.js'),
      import('../micro-defis/client/PlayerScreen.js'),
    ]);
    return {
      Settings: fieldSettings([{ key: 'rounds', label: 'Défis', min: 1, max: 12 }]),
      Host: MicroDefisHost,
      Player: MicroDefisPlayer,
    };
  }),
  'gags-en-rafale': lazyViews(async () => {
    const [{ GagsHost }, { GagsPlayer }] = await Promise.all([
      import('../gags-en-rafale/client/HostScreen.js'),
      import('../gags-en-rafale/client/PlayerScreen.js'),
    ]);
    return {
      Settings: fieldSettings([{ key: 'rounds', label: 'Gags', min: 1, max: 20 }]),
      Host: GagsHost,
      Player: GagsPlayer,
    };
  }),
  funambule: lazyViews(async () => {
    const [{ FunambuleHost }, { FunambulePlayer }] = await Promise.all([
      import('../funambule/client/HostScreen.js'),
      import('../funambule/client/PlayerScreen.js'),
    ]);
    return {
      Settings: fieldSettings([{ key: 'rounds', label: 'Manches', min: 1, max: 6 }]),
      Host: FunambuleHost,
      Player: FunambulePlayer,
    };
  }),
  sauteurs: lazyViews(async () => {
    const [{ SauteursHost }, { SauteursPlayer }] = await Promise.all([
      import('../sauteurs/client/HostScreen.js'),
      import('../sauteurs/client/PlayerScreen.js'),
    ]);
    return {
      Settings: fieldSettings([
        { key: 'levelCount', label: 'Niveaux (1 à 3)', min: 1, max: 3 },
        { key: 'singleLevel', label: 'Niveau joué si un seul (1 à 3)', min: 1, max: 3 },
      ]),
      Host: SauteursHost,
      Player: SauteursPlayer,
    };
  }),
  'aventure-ia': lazyViews(async () => {
    const [{ AventureHost }, { AventurePlayer }, { AventureSettings }] = await Promise.all([
      import('../aventure/client/HostScreen.js'),
      import('../aventure/client/PlayerScreen.js'),
      import('../aventure/client/Settings.js'),
    ]);
    return {
      Settings: AventureSettings,
      Host: AventureHost,
      Player: AventurePlayer,
    };
  }),
  'plus-ou-moins': lazyViews(async () => {
    const [{ PlusOuMoinsHost }, { PlusOuMoinsPlayer }] = await Promise.all([
      import('../plus-ou-moins/client/HostScreen.js'),
      import('../plus-ou-moins/client/PlayerScreen.js'),
    ]);
    return {
      Settings: fieldSettings([
        { key: 'rounds', label: 'Cartes', min: 1, max: 30 },
        { key: 'betSeconds', label: 'Secondes pour parier', min: 5, max: 60 },
      ]),
      Host: PlusOuMoinsHost,
      Player: PlusOuMoinsPlayer,
    };
  }),
  reflexe: lazyViews(async () => {
    const [{ ReflexeHost }, { ReflexePlayer }] = await Promise.all([
      import('../reflexe/client/HostScreen.js'),
      import('../reflexe/client/PlayerScreen.js'),
    ]);
    return {
      Settings: fieldSettings([{ key: 'rounds', label: 'Manches', min: 1, max: 15 }]),
      Host: ReflexeHost,
      Player: ReflexePlayer,
    };
  }),
  'imite-moi': lazyViews(async () => {
    const [{ ImiteHost }, { ImitePlayer }, { ImiteSettings }] = await Promise.all([
      import('../imite-moi/client/HostScreen.js'),
      import('../imite-moi/client/PlayerScreen.js'),
      import('../imite-moi/client/Settings.js'),
    ]);
    return { Settings: ImiteSettings, Host: ImiteHost, Player: ImitePlayer };
  }),
  'bombes-party': lazyViews(async () => {
    const [{ BombesPartyHost }, { BombesPartyPlayer }] = await Promise.all([
      import('../bombes-party/client/HostScreen.js'),
      import('../bombes-party/client/PlayerScreen.js'),
    ]);
    return {
      Settings: fieldSettings([{ key: 'rounds', label: 'Manches', min: 1, max: 5 }]),
      Host: BombesPartyHost,
      Player: BombesPartyPlayer,
    };
  }),
  banquise: lazyViews(async () => {
    const [{ BanquiseHost }, { BanquisePlayer }, { BanquiseSettings }] = await Promise.all([
      import('../banquise/client/HostScreen.js'),
      import('../banquise/client/PlayerScreen.js'),
      import('../banquise/client/Settings.js'),
    ]);
    return { Settings: BanquiseSettings, Host: BanquiseHost, Player: BanquisePlayer };
  }),
  boum: lazyViews(async () => {
    const [{ BoumHost }, { BoumPlayer }, { BoumSettings }] = await Promise.all([
      import('../boum/client/HostScreen.js'),
      import('../boum/client/PlayerScreen.js'),
      import('../boum/client/Settings.js'),
    ]);
    return { Settings: BoumSettings, Host: BoumHost, Player: BoumPlayer };
  }),
  'cartes-couleurs': cardViews,
  'cartes-coco': cardViews,
  president: lazyViews(() => import('../president/client/index.js').then((m) => m.presidentViews)),
  promoteur: lazyViews(async () => {
    const [{ PromoteurHost }, { PromoteurPlayer }] = await Promise.all([
      import('../promoteur/client/HostScreen.js'),
      import('../promoteur/client/PlayerScreen.js'),
    ]);
    return {
      Settings: fieldSettings([
        { key: 'rounds', label: 'Tours', min: 5, max: 60 },
        { key: 'turnSeconds', label: 'Secondes par tour (0 = libre)', min: 0, max: 120 },
      ]),
      Host: PromoteurHost,
      Player: PromoteurPlayer,
    };
  }),
  'loups-village': lazyViews(async () => {
    const [{ LoupsHostScreen }, { LoupsPlayerScreen }] = await Promise.all([
      import('../loups-village/client/HostScreen.js'),
      import('../loups-village/client/PlayerScreen.js'),
    ]);
    return {
      Settings: fieldSettings([{ key: 'debateSeconds', label: 'Secondes de débat', min: 30, max: 300 }]),
      Host: LoupsHostScreen,
      Player: LoupsPlayerScreen,
    };
  }),
  sudoku: soloViews('sudoku'),
  solitaire: soloViews('solitaire'),
  taquin: soloViews('taquin'),
  'mots-croises': soloViews('mots-croises'),
  'rami-51': lazyViews(() => import('../rami51/client/index.js').then((m) => m.ramiViews)),
  tarot: lazyViews(() => import('../tarot/client/index.js').then((m) => m.tarotViews)),
  'poker-texas': lazyViews(() => import('../poker/client/index.js').then((m) => m.pokerViews)),
};

// Briques partagées avec la vue 3D du Promoteur (écran TV, chargement différé côté web).
export { cellOf, GROUP_COLOR, GROUP_LABEL, STACK_OFFSETS, groupSquares } from '../promoteur/board.js';
export type { Group } from '../promoteur/board.js';
export type { PlayerPub, PromoteurPub, TilePub } from '../promoteur/client/types.js';
export { useSteppedPositions } from '../promoteur/client/useStepped.js';
export { usePrefersReducedMotion } from './motion.js';
export { BotsContext, PauseContext, useRemaining } from './hooks.js';
export { TimerBar } from './ui.js';
export { ANNONCES, type MomentAnnonce } from '../web/annonces.js';

export { MediaStage, type HostMedia } from '../media-quiz/client/MediaStage.js';
