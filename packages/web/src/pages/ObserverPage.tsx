import { Suspense, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import type { ChatMessage, ObserverRoomView } from '@partyhub/shared';
import { DEVICE_KIND_LABELS } from '@partyhub/shared';
import { canSend } from '../connection.js';
import { createSocket, type AppSocket } from '../realtime.js';
import { viewsFor } from '../games.js';
import { AvatarsContext, PauseContext, setMuted, unlockAudio } from '@partyhub/games/client';
import { FitStage } from '../components/FitStage.js';
import { GameViewBoundary } from '../components/GameView.js';
import { BackButton } from '../components/BackButton.js';
import { ChatPanel, EmoteBar, ReactionLayer } from '../components/Social.js';
import { ConnectingNotice } from '../components/ConnectingNotice.js';
import { GifLayer } from '../components/MediasSoiree.js';
import { StagePhoto } from '../components/StagePhoto.js';
import { fondIllustre, gameBackgroundUrl, menuImageUrl } from '../gameBackgrounds.js';
import { NoticeDialog } from '../components/NoticeDialog.js';
import { PlayerAvatar } from '../components/PlayerAvatar.js';
import { DeviceIcons } from '../components/DeviceIcons.js';
import { PlayerSeat } from '../seat/PlayerSeat.js';
import { getDevice } from '../device/device.js';
import { estADistance } from '../distance.js';
import { musicForRoom, useMusicSlot } from '../sounds.js';
import { phaseOf, useGameCues } from '../tv/gameCues.js';
import { useDevice } from '../device/useDevice.js';

/**
 * Spectateur : regarde le plateau sans jouer (aucune action de jeu, aucun secret de l’hôte).
 * Sur tablette, ordinateur ou TV, on peut aussi « jouer » à côté : la manette s’ouvre dans
 * une colonne, avec sa propre connexion, pendant que le plateau reste visible.
 */
export function ObserverPage() {
  const { code: rawCode = '' } = useParams();
  const code = rawCode.toUpperCase();
  /** Affichée dans le téléphone d’un joueur : l’écran de la TV seul, sans discussion ni boutons. */
  const incrustee = new URLSearchParams(window.location.search).has('tele');
  const [son, setSon] = useState(false);
  useEffect(() => {
    // Coupé au départ : chez lui, le joueur entend déjà la vraie TV.
    if (incrustee) setMuted(true, false);
  }, [incrustee]);
  const device = useDevice();

  const [socket] = useState<AppSocket>(() => createSocket());
  const [view, setView] = useState<ObserverRoomView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [closed, setClosed] = useState<string | null>(null);
  const [chat, setChat] = useState<ChatMessage[]>([]);
  const [chatError, setChatError] = useState<string | null>(null);
  const [noticeOpen, setNoticeOpen] = useState(false);
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    const join = () => {
      socket.emit('observer:join', { code, device: getDevice() }, (res) => {
        setError(res.ok ? null : res.error);
      });
    };
    const onView = (v: ObserverRoomView) => setView(v);
    const onClosed = (p: { reason: string }) =>
      setClosed(
        p.reason === 'kicked'
          ? 'L’hôte a mis fin à votre présence dans la salle.'
          : p.reason === 'inactive'
            ? 'La salle a expiré après une longue inactivité.'
            : 'La salle a été fermée.',
      );
    const onChat = (m: ChatMessage) => setChat((list) => [...list.slice(-49), m]);

    socket.on('room:observer', onView);
    socket.on('room:closed', onClosed);
    socket.on('room:chat', onChat);
    socket.on('connect', join);
    socket.connect();

    return () => {
      socket.off('room:observer', onView);
      socket.off('room:closed', onClosed);
      socket.off('room:chat', onChat);
      socket.off('connect', join);
      socket.disconnect();
    };
  }, [socket, code]);

  // Un invité à distance n’entend pas la TV : son écran joue la musique et les bruitages.
  const seul = estADistance();
  const music = musicForRoom(
    view?.lobby.status,
    view?.lobby.game.id,
    view?.lobby.game.category,
    phaseOf(view?.game?.public),
  );
  useMusicSlot(seul && view && !view.lobby.paused ? music.slot : null, music.file, music.doux);
  useGameCues(seul ? (view?.lobby.status ?? null) : null, seul ? phaseOf(view?.game?.public) : null);

  if (closed) {
    return (
      <main className="page center fade-in">
        <h1>{closed}</h1>
        <Link className="btn primary" to="/join">
          Rejoindre une autre salle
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
  const avatars = Object.fromEntries(lobby.players.map((p) => [p.name, p.avatar]));
  const sideBySide = device.kind !== 'phone';

  function sendChat(text: string) {
    setChatError(null);
    if (!canSend(socket, setChatError)) return;
    socket.emit('observer:chat', { text }, (res) => {
      if (!res.ok) setChatError(res.error);
    });
  }

  function sendReaction(emoji: string) {
    setChatError(null);
    if (!canSend(socket, setChatError)) return;
    socket.emit('observer:reaction', { emoji }, (res) => {
      if (!res.ok) setChatError(res.error);
    });
  }

  const board = inLobby ? (
    <section className="card stack observer-waiting" aria-label="Salon">
      <h2>En attente de la partie</h2>
      <p className="muted">
        {lobby.game.name} · {lobby.players.length}/{lobby.maxPlayers} joueur(s)
      </p>
      <ul className="players">
        {lobby.players.map((p) => (
          <li key={p.id}>
            <PlayerAvatar avatar={p.avatar} name={p.name} size="sm" />
            <span className="name">{p.name}</span>
            {p.devices.length > 0 && (
              <span
                className="device-icons"
                role="img"
                aria-label={p.devices.map((d) => DEVICE_KIND_LABELS[d]).join(', ')}
              >
                <DeviceIcons devices={p.devices} />
              </span>
            )}
            {p.ready && <span className="badge ready">Prêt</span>}
          </li>
        ))}
        {lobby.players.length === 0 && <li className="muted">Aucun joueur pour l’instant.</li>}
      </ul>
    </section>
  ) : (
    <FitStage>
      {views && game && (
        <Suspense fallback={<p className="muted">Chargement du jeu…</p>}>
          <GameViewBoundary gameId={lobby.game.id} publicState={game.public}>
            {/* Pas d’état d’hôte, sauf les sons : le spectateur ne voit ni les réponses secrètes ni les rôles cachés. */}
            <views.Host publicState={game.public} hostState={game.host ?? null} now={view.now} />
          </GameViewBoundary>
        </Suspense>
      )}
    </FitStage>
  );

  if (incrustee) {
    const fond = inLobby ? menuImageUrl('salon') : gameBackgroundUrl(lobby.game.id);
    return (
      <AvatarsContext.Provider value={avatars}>
        <PauseContext.Provider value={lobby.paused}>
          <main className="stage is-game tele-incrustee">
            {fond && (
              <StagePhoto
                key={fond}
                url={fond}
                variant={inLobby ? 'lobby' : fondIllustre(lobby.game.id) ? 'illustre' : 'game'}
              />
            )}
            <ReactionLayer socket={socket} />
            <GifLayer socket={socket} />
            <div className="stage-game">{board}</div>
            {lobby.paused && <p className="tele-pause">Partie en pause</p>}
            <button
              type="button"
              className="tele-son"
              aria-pressed={son}
              aria-label={son ? 'Couper le son de la TV' : 'Mettre le son de la TV'}
              onClick={() => {
                unlockAudio();
                setMuted(son, false);
                setSon(!son);
              }}
            >
              {son ? '🔊' : '🔇'}
            </button>
          </main>
        </PauseContext.Provider>
      </AvatarsContext.Provider>
    );
  }

  return (
    <AvatarsContext.Provider value={avatars}>
      <PauseContext.Provider value={lobby.paused}>
        <main className={`observer-page fade-in${sideBySide ? ' is-wide' : ''}`}>
          <ReactionLayer socket={socket} />

          <header className="tv-top">
            <div className="brand">
              <span aria-hidden="true">{lobby.game.icon}</span> {lobby.game.name}
            </div>
            <div className="room-code">
              Salle <strong>{lobby.code}</strong>
            </div>
            <div className="page-nav">
              <BackButton to="/">Quitter</BackButton>
              <span className="muted small" aria-live="polite">
                {lobby.observers.count} spectateur(s)
                {lobby.observers.devices.length > 0 && (
                  <span className="device-icons">
                    {' '}
                    <DeviceIcons devices={lobby.observers.devices} />
                  </span>
                )}
              </span>
              <button type="button" className="btn ghost" onClick={() => setNoticeOpen(true)}>
                Comment jouer
              </button>
            </div>
          </header>

          {error && (
            <p className="error" role="alert" onClick={() => setError(null)}>
              {error}
            </p>
          )}
          {lobby.paused && (
            <p className="observer-pause" role="status">
              Partie en pause.
            </p>
          )}

          <div className={`observer-layout${playing ? ' with-seat' : ''}`}>
            <div className="observer-board">
              {board}
              <div className="observer-actions">
                <button
                  type="button"
                  className={`btn ${playing ? 'ghost' : 'primary'}`}
                  aria-pressed={playing}
                  onClick={() => setPlaying((v) => !v)}
                >
                  {playing ? 'Arrêter de jouer' : 'Je joue aussi'}
                </button>
              </div>
            </div>

            <aside className="observer-side" aria-label="Discussion et manette">
              {playing && (
                <section className="stack" aria-label="Ma manette">
                  <h2>Ma manette</h2>
                  <PlayerSeat code={lobby.code} seatId="board" compact />
                </section>
              )}
              <section className="card stack">
                <h2>Discussion</h2>
                <ChatPanel messages={chat} onSend={sendChat} error={chatError} compact />
                <EmoteBar onPick={sendReaction} />
              </section>
            </aside>
          </div>

          {noticeOpen && <NoticeDialog game={lobby.game} onClose={() => setNoticeOpen(false)} />}
        </main>
      </PauseContext.Provider>
    </AvatarsContext.Provider>
  );
}
