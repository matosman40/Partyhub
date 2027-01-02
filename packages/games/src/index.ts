import type { GameModule } from '@partyhub/shared';
import { quizParty } from './quiz-party/module.js';
import { phrasesTrous } from './phrases-trous/module.js';
import { association } from './association/module.js';
import { plutotQui } from './plutot-qui/module.js';
import { imposteur } from './imposteur/module.js';
import { plusOuMoins } from './plus-ou-moins/module.js';
import { reflexe } from './reflexe/module.js';
import { microDefis } from './micro-defis/module.js';
import { essaiAppareils } from './essai-appareils/module.js';
import { gagsEnRafale } from './gags-en-rafale/module.js';
import { funambule } from './funambule/module.js';
import { bombesParty } from './bombes-party/module.js';
import { createCardGame } from './cards/engine.js';
import { cardGamePresets } from './cards/presets.js';
import { president } from './president/module.js';
import { promoteur } from './promoteur/module.js';
import { loupsVillage } from './loups-village/module.js';
import { sudoku, solitaire, taquin, motsCroises } from './solo/index.js';
import { rami51 } from './rami51/module.js';
import { tarot } from './tarot/module.js';
import { pokerTexas } from './poker/module.js';
import { imiteMoi } from './imite-moi/module.js';
import { banquise } from './banquise/module.js';
import { boum } from './boum/module.js';
import { plateauTest } from './plateau-test/module.js';
import { aventureIa } from './aventure/module.js';
import { sauteurs } from './sauteurs/module.js';
import { tirageSurprise } from './tirage/module.js';
import { photoMystere } from './photo-mystere/module.js';
import { karaoke } from './karaoke/module.js';
import { humourNoir } from './humour-noir/module.js';
import { derniereTournee } from './derniere-tournee/module.js';
import { zeroDignite } from './zero-dignite/module.js';
import { surLeFront } from './sur-le-front/module.js';
import { patateChaude } from './patate-chaude/module.js';
import { ethylotest } from './ethylotest/module.js';
import { caveOdile } from './cave-odile/module.js';
import { doublage } from './doublage/module.js';
import { fauxSousTitres } from './faux-sous-titres/module.js';
import { voMassacree } from './vo-massacree/module.js';
import { sonsImpossibles } from './sons-impossibles/module.js';
import { bruitageHumain } from './bruitage-humain/module.js';
import { cinemaInteractif } from './cinema-interactif/module.js';
import { realisateurFou } from './realisateur-fou/module.js';
import { outils } from './outils/module.js';
import { table } from './table/module.js';
import { grandDoublage } from './grand-doublage/module.js';
import { quiSuisJeCinema } from './qui-suis-je-cinema/module.js';
import { enqueteImpossible } from './enquete-impossible/module.js';
import { nimporteQuoi } from './nimporte-quoi/module.js';
import { phraseQuiTue } from './phrase-qui-tue/module.js';
import { bluffCollectif } from './bluff-collectif/module.js';
import { telephoneDessine } from './telephone-dessine/module.js';
import { dessinateurBourre } from './dessinateur-bourre/module.js';
import { bruitages } from './bruitages/module.js';
import { vraiOuMytho } from './vrai-ou-mytho/module.js';
import { troisManches } from './trois-manches/module.js';
import { photoImpossible } from './photo-impossible/module.js';
import { grandSondage } from './grand-sondage/module.js';
import { cerveauCollectif } from './cerveau-collectif/module.js';
import { defiSynchronise } from './defi-synchronise/module.js';
import { mortDeRire } from './mort-de-rire/module.js';

/**
 * Registre explicite des jeux disponibles.
 * Ajouter un jeu = créer son dossier puis l’ajouter ICI (aucun chargement
 * dynamique depuis le disque ou la configuration). Voir docs/ADDING-A-GAME.md.
 */
export const gameRegistry: GameModule[] = [
  derniereTournee,
  zeroDignite,
  surLeFront,
  patateChaude,
  ethylotest,
  caveOdile,
  doublage,
  fauxSousTitres,
  voMassacree,
  nimporteQuoi,
  phraseQuiTue,
  bluffCollectif,
  enqueteImpossible,
  quiSuisJeCinema,
  grandDoublage,
  outils,
  table,
  realisateurFou,
  cinemaInteractif,
  sonsImpossibles,
  bruitageHumain,
  telephoneDessine,
  dessinateurBourre,
  bruitages,
  vraiOuMytho,
  troisManches,
  photoImpossible,
  grandSondage,
  cerveauCollectif,
  defiSynchronise,
  mortDeRire,
  humourNoir,
  karaoke,
  quizParty,
  phrasesTrous,
  association,
  plutotQui,
  imposteur,
  aventureIa,
  plusOuMoins,
  reflexe,
  microDefis,
  essaiAppareils,
  gagsEnRafale,
  funambule,
  bombesParty,
  createCardGame(cardGamePresets['cartes-couleurs'], { id: 'cartes-couleurs' }),
  createCardGame(cardGamePresets['cartes-coco'], { id: 'cartes-coco' }),
  president,
  promoteur,
  loupsVillage,
  sudoku,
  solitaire,
  taquin,
  motsCroises,
  rami51,
  tarot,
  pokerTexas,
  imiteMoi,
  banquise,
  boum,
  plateauTest,
  sauteurs,
  photoMystere,
  tirageSurprise,
];

export function findGame(id: string): GameModule | undefined {
  return gameRegistry.find((g) => g.manifest.id === id);
}

export { karaoke, setKaraokeVideos } from './karaoke/module.js';
export type { KaraokeGenre, KaraokeSource } from './karaoke/source.js';
export type { KaraokeLigne } from './karaoke/paroles.js';
export type { DemandeParoles, KaraokeHit, KaraokeLookup, KaraokeVideo, KaraokeVideos } from './karaoke/module.js';
export { humourNoir } from './humour-noir/module.js';
export { derniereTournee } from './derniere-tournee/module.js';
export { surLeFront } from './sur-le-front/module.js';
export { patateChaude } from './patate-chaude/module.js';
export { ethylotest } from './ethylotest/module.js';
export { caveOdile } from './cave-odile/module.js';
export { doublage } from './doublage/module.js';
export { fauxSousTitres } from './faux-sous-titres/module.js';
export { sonsImpossibles } from './sons-impossibles/module.js';
export { bruitageHumain } from './bruitage-humain/module.js';
export { SCENES_BRUIT, SCENES_DESSINEES, dessinDe } from './bruitage-humain/scenes.js';
export { cinemaInteractif } from './cinema-interactif/module.js';
export { realisateurFou } from './realisateur-fou/module.js';
export { outils } from './outils/module.js';
export { table } from './table/module.js';
export { AMBIANCE, ambianceDe, type Ambiance } from './common/ambiances.js';
export { grandDoublage } from './grand-doublage/module.js';
export { quiSuisJeCinema } from './qui-suis-je-cinema/module.js';
export { enqueteImpossible } from './enquete-impossible/module.js';
export { nimporteQuoi } from './nimporte-quoi/module.js';
export { phraseQuiTue } from './phrase-qui-tue/module.js';
export { bluffCollectif } from './bluff-collectif/module.js';
export { adresseMedia, mediasWeb, setMediasWeb } from './web/medias.js';
export type { FilmWeb, ImageWeb, MediasWeb, SonWeb, VedetteWeb } from './web/medias.js';
export { ANNONCES, VRAIS_BRUITS, type MomentAnnonce } from './web/annonces.js';
export { FAMILLES, TOUS_LES_BRUITS } from './web/sons.js';
export { voMassacree } from './vo-massacree/module.js';
export { telephoneDessine } from './telephone-dessine/module.js';
export { dessinateurBourre } from './dessinateur-bourre/module.js';
export { bruitages } from './bruitages/module.js';
export { vraiOuMytho } from './vrai-ou-mytho/module.js';
export { troisManches } from './trois-manches/module.js';
export { photoImpossible } from './photo-impossible/module.js';
export { grandSondage } from './grand-sondage/module.js';
export { cerveauCollectif } from './cerveau-collectif/module.js';
export { defiSynchronise } from './defi-synchronise/module.js';
export { zeroDignite } from './zero-dignite/module.js';
export { mortDeRire } from './mort-de-rire/module.js';
export { quizParty } from './quiz-party/module.js';
export { phrasesTrous } from './phrases-trous/module.js';
export type { QuizSettings, QuizState } from './quiz-party/module.js';
export { association } from './association/module.js';
export { plutotQui } from './plutot-qui/module.js';
export { imposteur } from './imposteur/module.js';
export { aventureIa } from './aventure/module.js';
export { plusOuMoins } from './plus-ou-moins/module.js';
export { reflexe } from './reflexe/module.js';
export { microDefis, microDefisSettingsSchema } from './micro-defis/module.js';
export type { MicroDefisState, MicroDefisSettings } from './micro-defis/module.js';
export { MICROGAMES, MICROGAME_IDS, judge as judgeMicrogame, pileMarker } from './micro-defis/microgames.js';
export type { Microgame, MicrogameId } from './micro-defis/microgames.js';
export { gagsEnRafale, gagsSettingsSchema } from './gags-en-rafale/module.js';
export type { GagsState, GagsSettings } from './gags-en-rafale/module.js';
export { GAGS, GAG_IDS, judge as judgeGag, flyAt } from './gags-en-rafale/gags.js';
export type { Gag, GagId } from './gags-en-rafale/gags.js';
export { funambule, funambuleSettingsSchema } from './funambule/module.js';
export type { FunambuleState, FunambuleSettings, FunambulePhase } from './funambule/module.js';
export { judgeWalk, windAt, windStrength, FallDetector, WALK_MS } from './funambule/rules.js';
export { sauteurs, sauteursSettingsSchema, minFinishTicks, maxFinishTicks, scoreLevel } from './sauteurs/module.js';
export type { SauteursState, SauteursSettings, SauteursPhase, LevelScore } from './sauteurs/module.js';
export { bombesParty } from './bombes-party/module.js';
export { banquise, LEVEL_RULES as BANQUISE_LEVELS, LEVEL_COUNT as BANQUISE_LEVEL_COUNT } from './banquise/module.js';
export type { BanquiseState, BanquiseSettings } from './banquise/module.js';
export { boum, createBoum } from './boum/module.js';
export type { BoumState, BoumSettings } from './boum/module.js';
export { setBoumBank, currentBoumBank } from './boum/bank/registry.js';
export type { BankSnapshot, BankSnapshotEntry } from './boum/bank/registry.js';
export {
  ANSWER_MAX_LENGTH,
  BANK_TYPES,
  BANK_TYPE_INFO,
  LEVELS,
  LEVEL_LABELS,
  STATUSES,
  STATUS_LABELS,
  isBankType,
  isLevel,
  isStatus,
} from './boum/bank/types.js';
export type { BankType, EntryStatus, Level } from './boum/bank/types.js';
export {
  IMPORT_MAX_BYTES,
  IMPORT_MAX_LINES,
  duplicateKey,
  forbiddenReason,
  normalizeText,
  parseBankText,
  serializeBankEntries,
  validateEntry,
} from './boum/bank/validate.js';
export type { ImportPreview, ValidEntry, ValidationResult, CandidateInput } from './boum/bank/validate.js';
export { SEED_TEXT } from './boum/bank/seed.js';
export {
  COLS as BANQUISE_COLS,
  ROWS as BANQUISE_ROWS,
  ROW_H as BANQUISE_ROW_H,
  banquiseNeighbors,
  cellCenter as banquiseCellCenter,
  holeCount,
  iceAt as banquiseIceAt,
  makeIce,
  newBody,
  jump as banquiseJump,
  push as banquisePush,
  setInput as banquiseSetInput,
  separate as banquiseSeparate,
  stepBody as banquiseStepBody,
  supported as banquiseSupported,
  spawnCells as banquiseSpawnCells,
  erode as banquiseErode,
  inMask as banquiseInMask,
} from './banquise/physics.js';
export type { Body as BanquiseBody } from './banquise/physics.js';
export type { BombesPartyState, BombesPartySettings } from './bombes-party/module.js';
export { createCardGame, canPlayCard } from './cards/engine.js';
export type { CardGameState, CardInstance, CardPhase } from './cards/engine.js';
export { cardGamePresets, cartesCouleurs, blancMangerCoco } from './cards/presets.js';
export { president, createPresidentGame } from './president/module.js';
export { pokerTexas } from './poker/module.js';
export type { PokerSettings, PokerState } from './poker/module.js';
export type { PresidentState, PresidentSettings } from './president/module.js';
export { validatePlay, rankValue, RANKS, PRESIDENT_DEFINITION } from './president/rules.js';
export { promoteur } from './promoteur/module.js';
export type { PromoteurState, PromoteurSettings } from './promoteur/module.js';
export { loupsVillage } from './loups-village/module.js';
export type { LoupsState, LoupsSettings } from './loups-village/module.js';
export { cellOf, nextSquare, stepsBetween, BOARD_SIZE } from './promoteur/board.js';
export { createMediaQuiz, mediaRanking, type MediaQuizSettings, type MediaQuizState } from './media-quiz/module.js';
export { createScenarioGame, type ScenarioState } from './scenario/module.js';
export { createMediaGame } from './media-game.js';
export * from './solo/index.js';
export { createCaptionGame, type CaptionState, type CaptionSettings } from './captions/module.js';
export { imiteMoi, imiteSettingsSchema, LEVELS as IMITE_LEVELS, MEDIA_MAX_CHARS } from './imite-moi/module.js';
export type { ImiteState, ImiteSettings, ImitePhase, Level as ImiteLevel } from './imite-moi/module.js';
export { matchAnswer, normalizeAnswer, editDistance } from './media-quiz/answer.js';
export { rami51, createRamiGame, ramiSettingsSchema } from './rami51/module.js';
export type { RamiState, RamiSettings, RamiPhase, RamiRoundResult } from './rami51/module.js';
export {
  RAMI_DEFINITION,
  RAMI_NOTICE,
  checkMeld,
  checkLayoff,
  checkSwap,
  checkOpening,
  handPenalty,
  penaltyValue,
  positionValue,
  meldPoints,
  meldTitle,
  jokerText,
  fullDeck,
  sortCards,
} from './rami51/rules.js';
export type { RamiCard, Meld, MeldCard, MeldCheck, OpeningCheck, SwapCheck } from './rami51/rules.js';
export { planOpening, planMeld, planLayoff, planDiscard, meldCandidates } from './rami51/bot.js';
export { tarot, createTarotGame, tarotSettingsSchema } from './tarot/module.js';
export type {
  TarotState,
  TarotSettings,
  TarotPhase,
  TarotBid,
  TarotTrick,
  TarotSummary,
  PlayedCard,
} from './tarot/module.js';
export {
  TAROT_DEFINITION,
  TAROT_DECK,
  TAROT_NOTICE,
  CONTRACTS,
  CONTRACT_LABEL,
  CONTRACT_COEF,
  POINTS_NEEDED,
  TOTAL_HALF_POINTS,
  EXCUSE,
  PETIT,
  VINGT_ET_UN,
  OUDLERS,
  autoEcart,
  canDiscard,
  cardHalfPoints,
  cardName,
  cardSymbol,
  contractsAbove,
  countHalfPoints,
  dealDeltas,
  ecartError,
  formatHalf,
  hasPetitSec,
  isOudler,
  legalCards,
  playError,
  scoreDeal,
  sortHand,
  trickWinner,
} from './tarot/rules.js';
export type { Contract, DealInput, DealScore, Side } from './tarot/rules.js';
export { botBid, botEcart, botPlay, handStrength } from './tarot/bot.js';

export { createBoardGame, boardSettingsSchema } from './board/module.js';
export type { BoardState, BoardSettings } from './board/module.js';
export {
  playTurn as playBoardTurn,
  ranking as boardRanking,
  rollDice as boardRollDice,
  currentPlayer as boardCurrentPlayer,
} from './board/rules.js';
export { createRecipeGame } from './recipes/index.js';
