import { AnnonceHandicap, ListeHandicaps, Minuit, SuiteSoiree } from '../components/Soiree.js';
import { Suspense, lazy, useEffect, useState, type CSSProperties } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import type { ChampionshipSettings, ChatMessage, HostRoomView } from '@partyhub/shared';
import { DEVICE_KIND_LABELS } from '@partyhub/shared';
import { microsDeLaTv } from '../micro.js';
import { getSocket } from '../realtime.js';
import { viewsFor } from '../games.js';
import { PlayerAvatar } from '../components/PlayerAvatar.js';
import { DeviceIcons } from '../components/DeviceIcons.js';
import { GameLogo } from '../components/GameLogo.js';
import { jouerSonPerso, useSonDuGagnant } from '../sonPerso.js';
import { Qr } from '../components/Qr.js';
import { useDistance } from '../distance.js';
import { GameScene } from '../components/GameScene.js';
import { StagePhoto } from '../components/StagePhoto.js';
import { decorEtapeUrl, fondIllustre, gameBackgroundUrl, menuImageUrl } from '../gameBackgrounds.js';
import { logoFor } from '../components/gameLogos.js';
import { useArrivalMoods } from '../components/useArrivalMoods.js';
import { useLobbyMoods } from '../components/useLobbyMoods.js';
import { RoomSensors } from '../components/RoomSensors.js';
import { ChatPanel, EmoteBar, ReactionLayer } from '../components/Social.js';
import { GifLayer, Presentateur, useMedias } from '../components/MediasSoiree.js';
import { VoiceLayer } from '../components/VoiceLayer.js';
import { ConnectingNotice } from '../components/ConnectingNotice.js';
import { NoticeDialog } from '../components/NoticeDialog.js';
import { PlayerSeat } from '../seat/PlayerSeat.js';
import { FitStage } from '../components/FitStage.js';
import { Boundary } from '../components/Boundary.js';
import { GameViewBoundary } from '../components/GameView.js';
import { read3DPreference, supportsWebGL, write3DPreference } from '../three/prefs.js';
import {
  DecorObjets,
  AvatarsContext,
  SonPersoContext,
  MicroContext,
  BotsContext,
  MoodsContext,
  PauseContext,
  useWakeLock,
  type PromoteurPub,
  ambianceDe,
} from '@partyhub/games/client';
import { BandeauScores } from '../tv/BandeauScores.js';
import { TvLobby, type HandoffCode } from './tv/TvLobby.js';
import { CornerMenu, DrawerSection } from '../components/CornerMenu.js';
import {
  ChampionshipSettingsForm,
  GameEndPanel,
  championshipPill,
  hasEndResults,
  replayLabel,
} from '../components/Championship.js';
import { useActiveProfile } from '../profile/useProfile.js';
import { useActivity } from './tv/useActivity.js';
import { useGamePhotoCapture } from '../tv/useGamePhotoCapture.js';
import { musicForRoom, useMusicSlot, usePackageSounds } from '../sounds.js';
import { phaseOf, useGameCues } from '../tv/gameCues.js';
import { canSend, OFFLINE_ACTION_ERROR, useConnection } from '../connection.js';

/** Plateau 3D du Promoteur : chargé seulement quand il est affiché (Three.js reste hors du premier chargement). */
const PromoteurStage = lazy(() => import('../three/PromoteurStage.js'));

/**
 * Écran principal (TV ou ordinateur) : salon avec QR code, puis affichage de la partie.
 * Le socket s’authentifie avec le jeton d’hôte gardé dans cet onglet.
 * L’hôte peut aussi jouer depuis cet écran (« Je joue aussi ») et ajouter des robots.
 */
export function TvPage() {
  const { code = '' } = useParams();
  const navigate = useNavigate();
  const hostToken = sessionStorage.getItem(`ph:host:${code}`);
  // Le profil actif de cet appareil joue la place « Jouer depuis cet écran » : même personnage partout.
  const seatProfile = useActiveProfile();

  const [micros] = useState(() => microsDeLaTv(getSocket()));
  const [view, setView] = useState<HostRoomView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [closed, setClosed] = useState<string | null>(null);
  const [chat, setChat] = useState<ChatMessage[]>([]);
  const medias = useMedias();
  const [chatError, setChatError] = useState<string | null>(null);
  const [noticeOpen, setNoticeOpen] = useState(false);
  const [board3d, setBoard3d] = useState(read3DPreference);
  const [board3dFailed, setBoard3dFailed] = useState(false);
  // Personnages qui viennent d’arriver saluent ; un jeu qui fournit ses propres humeurs les remplace.
  const arrivals = useArrivalMoods(view ? view.lobby.players.map((p) => p.name) : []);
  // Émotions du salon (par identifiant) et saluts d’arrivée (par pseudo) réunis par identifiant.
  const emotes = useLobbyMoods(getSocket());
  // Menu discret et commandes de partie : elles reviennent au moindre mouvement, puis s’effacent.
  // Code pour ouvrir l’écran hôte sur un téléphone (affiché dans le salon, jamais envoyé aux joueurs).
  const [handoff, setHandoff] = useState<HandoffCode | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [barFocused, setBarFocused] = useState(false);
  const active = useActivity(menuOpen || barFocused);
  // Captures de la première partie de chaque jeu : tant que l’hôte a autorisé le partage, elles se prennent seules.
  const photos = useGamePhotoCapture({ code, hostToken, lobby: view?.lobby ?? null });

  // Mise en page « console » : l’écran tient exactement dans la fenêtre (voir styles.css).
  useEffect(() => {
    document.documentElement.classList.add('is-tv');
    return () => document.documentElement.classList.remove('is-tv');
  }, []);

  // L’écran de la salle reste allumé pendant toute la session (si le navigateur le permet).
  useWakeLock(hostToken !== null && !closed);

  useEffect(() => {
    if (!hostToken) return;
    const socket = getSocket();

    const authenticate = () => {
      // screen : cet écran joue les voix des joueurs (le téléphone de l’hôte, non).
      socket.emit('host:connect', { code, hostToken, screen: true }, (res) => {
        if (res.ok) setError(null);
        else setError(res.error);
      });
    };
    const onView = (v: HostRoomView) => setView(v);
    const onClosed = (p: { reason: string }) =>
      setClosed(p.reason === 'inactive' ? 'La salle a expiré après une longue inactivité.' : 'La salle a été fermée.');
    const onChat = (m: ChatMessage) => setChat((list) => [...list.slice(-49), m]);
    const onConnect = () => authenticate();

    socket.on('room:host', onView);
    socket.on('room:closed', onClosed);
    socket.on('room:chat', onChat);
    socket.on('connect', onConnect);
    if (socket.connected) authenticate();

    return () => {
      socket.off('room:host', onView);
      socket.off('room:closed', onClosed);
      socket.off('room:chat', onChat);
      socket.off('connect', onConnect);
    };
  }, [code, hostToken]);

  // Musique de la salle : salon, partie (selon le jeu), résultats. En pause, tout se tait.
  const phase = phaseOf(view?.game?.public);
  const music = musicForRoom(
    view?.lobby.status,
    view?.lobby.game.id,
    view?.lobby.game.category,
    phase,
    ambianceDe(view?.game?.public),
  );
  // Pendant qu’un cri est rejoué, la musique se tait aussi.
  const listening = phase === 'ecoute';
  useMusicSlot(view?.lobby.paused || listening ? null : music.slot, music.file, music.doux);
  // Sons du jeu importé (paquet) : bruitages et musique de partie pendant la partie.
  usePackageSounds(view?.lobby.game.id ?? null, view?.lobby.status === 'in_game');
  // Bruitages de partie (début, bilan, fin) : tous les jeux qui annoncent leur étape en profitent.
  useGameCues(view?.lobby.status ?? null, phaseOf(view?.game?.public));
  // Une coupure est annoncée sur l’écran : sinon, il reste figé sans que personne ne sache pourquoi.
  const connection = useConnection(getSocket());
  useSonDuGagnant(view?.lobby ?? null);
  const distance = useDistance(getSocket(), view !== null && connection.connected);

  if (!hostToken) {
    return (
      <main className="page center fade-in">
        <h1>Salle indisponible sur cet appareil</h1>
        <p>Cette salle a été créée depuis un autre écran. Créez une nouvelle partie depuis l’accueil.</p>
        <Link className="btn primary" to="/">
          Accueil
        </Link>
      </main>
    );
  }

  if (closed) {
    return (
      <main className="page center fade-in">
        <h1>{closed}</h1>
        <Link className="btn primary" to="/">
          Retour au catalogue
        </Link>
      </main>
    );
  }

  if (!view) {
    return (
      <main className="page center">
        <ConnectingNotice error={error} />
      </main>
    );
  }

  const { lobby, game } = view;
  const views = viewsFor(lobby.game);
  const inLobby = lobby.status === 'waiting' || lobby.status === 'full';
  const canStart = lobby.players.filter((p) => p.connected).length >= lobby.game.minPlayers;
  // Avec Cloudflare ouvert, tout le monde passe par son adresse : pas de certificat à installer.
  const origine = distance.acces.voie === 'public' ? distance.acces.origine : window.location.origin;
  const joinUrl = `${origine}/j/${lobby.code}`;
  const spectateUrl = `${origine}/spectate/${lobby.code}`;
  const socket = getSocket();
  // Avatars de la salle par pseudo : les jeux affichent photo ou emoji sans rien transmettre de plus.
  const avatars = Object.fromEntries(lobby.players.map((p) => [p.name, p.avatar]));
  const sonPerso = (name: string) => jouerSonPerso(lobby.players.find((p) => p.name === name)?.buzzer);
  const bots = new Set(lobby.players.filter((p) => p.bot).map((p) => p.id));
  // Équipe d’un joueur (nom, icône, couleur) : null sans équipes.
  const teamNameOf = (index: number | null) => (index === null ? null : (lobby.series?.teams?.[index] ?? null));
  // Pastille du salon : réglage du championnat, ou manche en cours.
  // Grand bordel : la pastille reste pendant la partie, pour annoncer où l’on en est et les points doublés.
  const pill = inLobby || (lobby.evening?.programme && lobby.status === 'in_game') ? championshipPill(lobby) : null;
  // Plateau du Promoteur : vue 3D par défaut quand le navigateur sait l’afficher, 2D sinon ou en cas d’erreur.
  const can3d = lobby.game.id === 'promoteur' && !board3dFailed && supportsWebGL();
  const use3d = can3d && board3d;
  const flat = (
    <RoomSensors socket={socket}>
      <FitStage>
        {views && game && (
          <GameViewBoundary gameId={lobby.game.id} publicState={game.public}>
            <Suspense fallback={<p className="muted">Chargement du jeu…</p>}>
              <MicroContext.Provider value={micros}>
                <views.Host publicState={game.public} hostState={game.host} now={view.now} onAction={sendGameAction} />
              </MicroContext.Provider>
            </Suspense>
          </GameViewBoundary>
        )}
      </FitStage>
    </RoomSensors>
  );
  const sky = logoFor(lobby.game.id, lobby.game.name).sky;
  // Photo d'ambiance : le salon, puis le fond du jeu ; en fin de partie, victoire, égalité ou résultats.
  const ranking = lobby.lastResult?.ranking ?? [];
  const winners = ranking.filter((r) => r.rank === 1).length;
  const decor = inLobby ? null : decorEtapeUrl(lobby.game.id, game?.public);
  const photo: { url: string; variant: 'lobby' | 'game' | 'illustre' | 'decor' | 'end' } | null = inLobby
    ? { url: menuImageUrl(lobby.evening?.programme ? 'grand-bordel' : 'salon'), variant: 'lobby' }
    : decor
      ? { url: decor, variant: 'decor' }
      : lobby.status === 'ended' && hasEndResults(lobby)
        ? {
            url: menuImageUrl(winners > 1 ? 'egalite' : winners === 1 ? 'victoire' : 'fin-de-partie'),
            variant: 'end',
          }
        : gameBackgroundUrl(lobby.game.id)
          ? { url: gameBackgroundUrl(lobby.game.id)!, variant: fondIllustre(lobby.game.id) ? 'illustre' : 'game' }
          : null;
  const fondPeint = photo !== null && photo.variant !== 'game' && photo.variant !== 'lobby';
  const skyStyle = { '--sky-a': sky[0], '--sky-b': sky[1] } as CSSProperties;

  /** Action propre au jeu, demandée par l’écran principal (ex. générer des personnages). */
  function sendGameAction(type: string, payload?: unknown): Promise<{ ok: boolean; error?: string }> {
    return new Promise((resolve) => {
      if (!canSend(socket, setError)) {
        resolve({ ok: false, error: OFFLINE_ACTION_ERROR });
        return;
      }
      socket.emit('host:game-action', { type, payload }, (res) => {
        if (!res.ok) setError(res.error);
        resolve(res.ok ? { ok: true } : { ok: false, error: res.error });
      });
    });
  }

  function emitAck(event: 'host:start' | 'host:next' | 'host:end' | 'host:replay') {
    if (!canSend(socket, setError)) return;
    const done = (res: { ok: true } | { ok: false; error: string }) => setError(res.ok ? null : res.error);
    if (event === 'host:start') socket.emit('host:start', done);
    else if (event === 'host:next') socket.emit('host:next', done);
    else if (event === 'host:end') socket.emit('host:end', done);
    else socket.emit('host:replay', done);
  }

  /** Jeu suivant de la soirée, dans la même salle : il démarre aussitôt. */
  function changeGame(gameId: string) {
    if (!canSend(socket, setError)) return;
    socket.emit('host:change-game', { gameId, start: true }, (res) => setError(res.ok ? null : res.error));
  }

  function setHandicaps(handicaps: boolean) {
    if (!canSend(socket, setError)) return;
    socket.emit('host:evening', { on: true, handicaps }, (res) => setError(res.ok ? null : res.error));
  }

  function attendreSuite() {
    if (!canSend(socket, setError)) return;
    socket.emit('host:evening', { on: true, attendre: true }, (res) => setError(res.ok ? null : res.error));
  }

  function setEvening(on: boolean) {
    if (!canSend(socket, setError)) return;
    socket.emit('host:evening', { on }, (res) => setError(res.ok ? null : res.error));
  }

  /** Met la partie en pause ou la reprend : les décomptes, les robots et les actions des joueurs suivent. */
  function setPause(paused: boolean) {
    if (!canSend(socket, setError)) return;
    socket.emit('host:pause', { paused }, (res) => setError(res.ok ? null : res.error));
  }

  function createHandoff() {
    if (!canSend(socket, setError)) return;
    socket.emit('host:handoff', (res) => {
      if (res.ok) setHandoff({ code: res.code, expiresAt: res.expiresAt });
      else setError(res.error);
    });
  }

  function configure(gameSettings: Record<string, unknown>) {
    if (!canSend(socket, setError)) return;
    socket.emit('host:configure', { gameSettings }, (res) => {
      if (!res.ok) setError(res.error);
    });
  }

  /** Championnat du salon (manches et équipes) : réglé avant la partie, il reste en place d’une manche à l’autre. */
  function setChampionship(next: ChampionshipSettings) {
    if (!canSend(socket, setError)) return;
    socket.emit('host:championship', next, (res) => {
      if (!res.ok) setError(res.error);
    });
  }

  function kick(playerId: string) {
    if (!canSend(socket, setError)) return;
    socket.emit('host:kick', { playerId }, (res) => {
      if (!res.ok) setError(res.error);
    });
  }

  function addBot() {
    if (!canSend(socket, setError)) return;
    socket.emit('host:addBot', (res) => {
      if (!res.ok) setError(res.error);
    });
  }

  function removeBot(playerId: string) {
    if (!canSend(socket, setError)) return;
    socket.emit('host:removeBot', { playerId }, (res) => {
      if (!res.ok) setError(res.error);
    });
  }

  function sendChat(text: string) {
    setChatError(null);
    if (!canSend(socket, setChatError)) return;
    socket.emit('host:chat', { text }, (res) => {
      if (!res.ok) setChatError(res.error);
    });
  }

  function sendReaction(emoji: string) {
    setChatError(null);
    if (!canSend(socket, setChatError)) return;
    socket.emit('host:reaction', { emoji }, (res) => {
      if (!res.ok) setChatError(res.error);
    });
  }

  function toggle3d() {
    const next = !board3d;
    setBoard3d(next);
    write3DPreference(next);
  }

  function backToCatalog() {
    if (!canSend(socket, setError)) return;
    socket.emit('host:close', () => {
      sessionStorage.removeItem(`ph:host:${code}`);
      navigate('/');
    });
  }

  function closeMenu() {
    setMenuOpen(false);
  }

  const menu = (
    <>
      <DrawerSection title="Salle">
        <p className="corner-line">
          Code <strong>{lobby.code}</strong>
        </p>
        {!inLobby && distance.acces.voie !== 'attente' && (
          <>
            <p className="corner-line">Scannez pour entrer dans la partie, ou seulement regarder :</p>
            <div className="menu-qr">
              <Qr value={`${origine}/invite/${lobby.code}`} size={180} />
            </div>
          </>
        )}
        <p className="corner-line muted small">Joueurs : {joinUrl}</p>
        <p className="corner-line muted small">Spectateurs : {spectateUrl}</p>
      </DrawerSection>

      {inLobby && (
        <DrawerSection title={`Joueurs (${lobby.players.length}/${lobby.maxPlayers})`}>
          <p className="muted small">
            {lobby.readyCount} prêt(s) · minimum {lobby.game.minPlayers}
            {lobby.observers.count > 0 && <> · {lobby.observers.count} spectateur(s)</>}
          </p>
          <ul className="corner-players">
            {lobby.players.map((p) => (
              <li key={p.id}>
                <PlayerAvatar avatar={p.avatar} name={p.name} size="sm" />
                <span className="corner-name">{p.name}</span>
                {teamNameOf(p.team) && (
                  <span className="team-chip" style={{ '--team': teamNameOf(p.team)?.color } as CSSProperties}>
                    <span aria-hidden="true">{teamNameOf(p.team)?.icon}</span> Équipe {teamNameOf(p.team)?.name}
                  </span>
                )}
                {p.devices.length > 0 && (
                  <span className="device-icons" title={p.devices.map((d) => DEVICE_KIND_LABELS[d]).join(', ')}>
                    <DeviceIcons devices={p.devices} />
                  </span>
                )}
                {p.bot ? (
                  <button
                    type="button"
                    className="link-btn"
                    onClick={() => removeBot(p.id)}
                    aria-label={`Retirer le robot ${p.name}`}
                  >
                    Retirer
                  </button>
                ) : (
                  <button
                    type="button"
                    className="link-btn"
                    onClick={() => kick(p.id)}
                    aria-label={`Retirer ${p.name}`}
                  >
                    Retirer
                  </button>
                )}
              </li>
            ))}
          </ul>
          <button
            type="button"
            className="btn small"
            onClick={addBot}
            disabled={lobby.players.length >= lobby.maxPlayers}
          >
            Ajouter un robot
          </button>
        </DrawerSection>
      )}

      {inLobby && views && (
        <DrawerSection title="Réglages du jeu">
          <Suspense fallback={<p className="muted">Chargement des réglages…</p>}>
            <views.Settings
              settings={lobby.gameSettings}
              disabled={false}
              onChange={configure}
              bounds={lobby.game.settingsBounds}
            />
          </Suspense>
        </DrawerSection>
      )}

      {!lobby.evening && lobby.status !== 'in_game' && (
        <DrawerSection title="Mode Soirée">
          <p className="muted small">Les jeux s’enchaînent dans cette salle, avec un seul classement.</p>
          <button type="button" className="btn small" onClick={() => setEvening(true)}>
            Activer le mode Soirée
          </button>
        </DrawerSection>
      )}

      {inLobby && !lobby.evening && (
        <DrawerSection title="Championnat">
          <ChampionshipSettingsForm value={lobby.championship} onChange={setChampionship} />
        </DrawerSection>
      )}

      {can3d && game && (
        <DrawerSection title="Affichage">
          <button type="button" className="btn ghost small" onClick={toggle3d} aria-pressed={board3d}>
            {board3d ? 'Passer en vue 2D' : 'Passer en vue 3D'}
          </button>
        </DrawerSection>
      )}

      <DrawerSection title="Photos de la partie">
        <p className="muted small">
          À la première partie de chaque jeu, deux captures de l’écran sont prises pendant la partie, une troisième sur
          l’écran des résultats. Elles montrent les pseudos et les personnages de la salle. Le navigateur demande de
          partager cet onglet.
        </p>
        {photos.status === 'on' ? (
          <button type="button" className="btn ghost small" onClick={photos.stop}>
            Arrêter les captures
          </button>
        ) : (
          <button
            type="button"
            className="btn ghost small"
            onClick={() => void photos.start()}
            disabled={photos.status === 'asking'}
          >
            {photos.status === 'asking' ? 'Choix de l’onglet…' : 'Activer les captures'}
          </button>
        )}
        {photos.note && (
          <p className="small" role="status">
            {photos.note}
          </p>
        )}
      </DrawerSection>

      <DrawerSection title="Discussion">
        <ChatPanel messages={chat} onSend={sendChat} error={chatError} />
        <EmoteBar onPick={sendReaction} />
      </DrawerSection>

      <DrawerSection title="Jouer depuis cet écran">
        <p className="muted small">Prenez une manette sur cet écran pour jouer avec les autres.</p>
        <PlayerSeat
          key={`tv:${seatProfile?.id ?? 'sans-profil'}`}
          code={lobby.code}
          seatId="tv"
          compact
          profileToken={seatProfile?.token ?? null}
          profileName={seatProfile?.name ?? null}
          profileId={seatProfile?.id ?? null}
        />
      </DrawerSection>

      <div className="corner-actions">
        <button
          type="button"
          className="btn ghost small"
          onClick={() => {
            closeMenu();
            setNoticeOpen(true);
          }}
        >
          Comment jouer
        </button>
        <button type="button" className="btn ghost small" onClick={backToCatalog}>
          Retour au catalogue
        </button>
      </div>
    </>
  );

  return (
    <SonPersoContext.Provider value={sonPerso}>
      <AvatarsContext.Provider value={avatars}>
        <MoodsContext.Provider value={arrivals}>
          <PauseContext.Provider value={lobby.paused}>
            <BotsContext.Provider value={bots}>
              <main
                className={`stage ${inLobby ? 'is-lobby' : 'is-game'}${lobby.status === 'ended' && hasEndResults(lobby) ? ' has-results' : ''}`}
                style={skyStyle}
              >
                {/* Un fond peint se suffit : ni scène dessinée ni objets flottants par-dessus. */}
                {!fondPeint && (
                  <GameScene
                    gameId={lobby.game.id}
                    name={lobby.game.name}
                    className={`stage-scene${inLobby ? '' : ' is-quiet'}`}
                  />
                )}
                {!fondPeint && <DecorObjets gameId={lobby.game.id} discret={!inLobby} />}
                {photo && <StagePhoto key={photo.url} url={photo.url} variant={photo.variant} />}
                <ReactionLayer socket={socket} />
                <GifLayer socket={socket} />
                <Presentateur actif={medias.voix} statut={lobby.status} phase={phaseOf(game?.public)} />
                <VoiceLayer socket={socket} />

                {error && (
                  <p className="stage-toast" role="alert" onClick={() => setError(null)}>
                    {error}
                  </p>
                )}
                {connection.lost && !connection.connected && (
                  <p className="stage-toast" role="status">
                    Connexion au serveur perdue. Reconnexion en cours…
                  </p>
                )}

                <Minuit
                  evening={Boolean(lobby.evening)}
                  onLastMinute={() => {
                    if (lobby.status === 'in_game' && !lobby.paused) setPause(true);
                  }}
                />
                {pill && <p className="champ-pill">{pill}</p>}
                {lobby.status === 'ended' && <AnnonceHandicap handicaps={lobby.evening?.handicaps} />}
                {inLobby && <ListeHandicaps handicaps={lobby.evening?.handicaps} />}
                {inLobby ? (
                  <TvLobby
                    lobby={lobby}
                    joinUrl={joinUrl}
                    canStart={canStart}
                    emotes={emotes}
                    onStart={() => emitAck('host:start')}
                    handoff={handoff}
                    onHandoff={createHandoff}
                    onAddBot={addBot}
                    distance={distance}
                  />
                ) : (
                  <>
                    <div className={`stage-mini${active ? ' is-visible' : ''}`} aria-hidden={!active}>
                      <GameLogo gameId={lobby.game.id} name={lobby.game.name} className="stage-mini-logo" />
                      <span>Salle {lobby.code}</span>
                    </div>

                    <div className="stage-game">
                      {use3d && game?.public ? (
                        <Boundary fallback={flat} onError={() => setBoard3dFailed(true)}>
                          <Suspense fallback={flat}>
                            <PromoteurStage pub={game.public as PromoteurPub} now={view.now} flat={flat} />
                          </Suspense>
                        </Boundary>
                      ) : (
                        flat
                      )}
                    </div>

                    {lobby.status === 'in_game' && !active && (
                      <BandeauScores gameId={lobby.game.id} publicState={game?.public} />
                    )}

                    {lobby.status === 'ended' && <GameEndPanel lobby={lobby} />}

                    {lobby.paused && lobby.status === 'in_game' && (
                      <div className="stage-pause" role="status">
                        <p className="stage-pause-title">Partie en pause</p>
                        <p className="muted">
                          {lobby.pausedBy ? `Pause demandée par ${lobby.pausedBy}. ` : ''}
                          Le chrono est arrêté. Reprenez ici ou sur un téléphone.
                        </p>
                        <button type="button" className="btn primary" onClick={() => setPause(false)}>
                          Reprendre la partie
                        </button>
                      </div>
                    )}

                    <div
                      className={`stage-bar${active || (lobby.status === 'ended' && lobby.evening) ? ' is-visible' : ''}`}
                      onFocus={() => setBarFocused(true)}
                      onBlur={() => setBarFocused(false)}
                    >
                      {lobby.status === 'in_game' && (
                        <>
                          <button type="button" className="btn primary" onClick={() => emitAck('host:next')}>
                            Étape suivante
                          </button>
                          <button type="button" className="btn ghost" onClick={() => setPause(!lobby.paused)}>
                            {lobby.paused ? 'Reprendre la partie' : 'Mettre en pause'}
                          </button>
                          <button type="button" className="btn ghost" onClick={() => emitAck('host:end')}>
                            Arrêter la partie
                          </button>
                        </>
                      )}
                      {lobby.status === 'ended' && lobby.evening && (
                        <SuiteSoiree
                          evening={lobby.evening}
                          onPick={changeGame}
                          onReplay={() => emitAck('host:replay')}
                          onEnd={() => setEvening(false)}
                          onHandicaps={setHandicaps}
                          onAttendre={attendreSuite}
                          now={view.now}
                        />
                      )}
                      {lobby.status === 'ended' && !lobby.evening && (
                        <>
                          <button type="button" className="btn primary" onClick={() => emitAck('host:replay')}>
                            {replayLabel(lobby)}
                          </button>
                          <button type="button" className="btn ghost" onClick={backToCatalog}>
                            Retour au catalogue
                          </button>
                        </>
                      )}
                    </div>
                  </>
                )}

                <CornerMenu open={menuOpen} visible={active} onOpen={() => setMenuOpen(true)} onClose={closeMenu}>
                  {menu}
                </CornerMenu>

                {noticeOpen && <NoticeDialog game={lobby.game} onClose={() => setNoticeOpen(false)} />}
              </main>
            </BotsContext.Provider>
          </PauseContext.Provider>
        </MoodsContext.Provider>
      </AvatarsContext.Provider>
    </SonPersoContext.Provider>
  );
}
