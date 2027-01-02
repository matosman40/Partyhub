import { Suspense, useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import {
  PLATEAU_TEST_ID,
  PROFILE_SESSION_EXPIRED,
  type ActionGrille,
  type ChatMessage,
  type GifTrouve,
  type LobbyMoodChoice,
  type PlayerRoomView,
  type SensorSample,
} from '@partyhub/shared';
import { createSocket, type AppSocket } from '../realtime.js';
import { api, newId } from '../api.js';
import { viewsFor } from '../games.js';
import {
  AvatarsContext,
  GrilleControleur,
  MicroContext,
  PauseContext,
  SensorSenderContext,
} from '@partyhub/games/client';
import { PlayerAvatar } from '../components/PlayerAvatar.js';
import { ChatPanel, EmoteBar } from '../components/Social.js';
import { BoutonGif, useMedias } from '../components/MediasSoiree.js';
import { Link } from 'react-router-dom';
import { VoiceBar } from './VoiceBar.js';
import { microDuJoueur } from '../micro.js';
import { ExpressionRow } from './ExpressionRow.js';
import { CreateProfileForm } from '../profile/CreateProfileForm.js';
import { ConnectingNotice } from '../components/ConnectingNotice.js';
import { PendingNotice } from '../components/PendingNotice.js';
import { rememberMyRoom } from './my-rooms.js';
import { garderDernierePlace, lireDernierePlace } from './derniere-place.js';
import { EntrerSalle } from '../components/EntrerSalle.js';
import { Icon } from '../components/Icon.js';
import { releaseDevices } from '@partyhub/games/client';
import { ACK_TIMEOUT_MS, canSend, NO_ANSWER_ERROR, OFFLINE_ACTION_ERROR, useConnection } from '../connection.js';
import { LobbyHeads, LobbyMoodBar } from '../components/LobbyPlateau.js';
import { LobbyGrille } from '../components/LobbyGrille.js';
import { TestModeBadge } from '../components/TestModeBadge.js';
import { useLobbyMoods } from '../components/useLobbyMoods.js';
import { NoticeDialog } from '../components/NoticeDialog.js';
import { GameViewBoundary } from '../components/GameView.js';
import { Qr } from '../components/Qr.js';
import { CornerMenu, DrawerSection } from '../components/CornerMenu.js';
import { MyResult, TeamBadge, championshipSummary, hasChampionship, replayLabel } from '../components/Championship.js';
import { getDevice } from '../device/device.js';
import { SHARED_PLACE_PARAM } from './share.js';
import { phaseOf, useGameCues } from '../tv/gameCues.js';
import { CertificatNotice } from '../components/CertificatNotice.js';
import { MesHandicaps, SuiteSoiree } from '../components/Soiree.js';
import { PreparerTelephone } from './PreparerTelephone.js';
import { TeleMobile } from './TeleMobile.js';
import { InstallerAppli } from '../components/InstallerAppli.js';
import { AccordAlbum } from '../profile/HistoriqueSection.js';
import { Selfie, selfieGarde } from './Selfie.js';
import { musicForLobby, useMusicSlot, usePackageSounds } from '../sounds.js';

/**
 * Un siège : un joueur avec sa propre connexion, son jeton et sa place dans la salle.
 * Un téléphone peut tenir plusieurs sièges (plusieurs joueurs sur le même appareil),
 * et l’écran principal peut en tenir un pour l’hôte qui joue aussi.
 * Le siège se reconnecte tout seul après une coupure grâce au jeton gardé sur l’appareil.
 */

export interface Stored {
  token: string;
  name: string;
  /** Profil avec lequel la place a été prise : une autre identité sur l’appareil ne la reprend pas. */
  profileId?: string;
}

export const seatStorageKey = (code: string, seatId: string) =>
  seatId === 'main' ? `ph:player:${code}` : `ph:player:${code}:${seatId}`;

export function readSeat(code: string, seatId: string): Stored | null {
  try {
    const raw = localStorage.getItem(seatStorageKey(code, seatId));
    return raw ? (JSON.parse(raw) as Stored) : null;
  } catch {
    return null;
  }
}

/** Enregistre la place (jeton et pseudo) sur cet appareil. */
export function writeSeat(code: string, seatId: string, value: Stored): void {
  rememberMyRoom(code);
  garderDernierePlace(value);
  try {
    localStorage.setItem(seatStorageKey(code, seatId), JSON.stringify(value));
  } catch {
    // Stockage indisponible : la reconnexion automatique sera désactivée.
  }
}

export function removeSeat(code: string, seatId: string): void {
  try {
    localStorage.removeItem(seatStorageKey(code, seatId));
  } catch {
    /* sans effet */
  }
}

/** Jeton d’hôte gardé par cet onglet pour la salle (transféré depuis l’écran hôte), sans erreur si absent. */
function readHostToken(code: string): string | null {
  try {
    return sessionStorage.getItem(`ph:host:${code}`);
  } catch {
    return null;
  }
}

export interface PlayerSeatProps {
  code: string;
  seatId: string;
  /** Jeton du profil connecté : le siège entre sous ce profil (pseudo et image imposés). */
  profileToken?: string | null;
  profileName?: string | null;
  /** Identifiant du profil (sert à retrouver la place prise avec ce profil). */
  profileId?: string | null;
  /** Vue réduite (écran principal) : pas de liste des joueurs dans le salon. */
  compact?: boolean;
  hidden?: boolean;
  /** Options de l’appareil (changer de salle, ajouter un joueur…), rangées dans le tiroir. */
  deviceMenu?: ReactNode;
  onIdentity?: (seatId: string, name: string | null) => void;
  onProfileRejected?: () => void;
}

export function PlayerSeat({
  code,
  seatId,
  profileToken = null,
  profileName = null,
  profileId = null,
  compact = false,
  hidden = false,
  deviceMenu,
  onIdentity,
  onProfileRejected,
}: PlayerSeatProps) {
  const [socket] = useState<AppSocket>(() => createSocket());
  const micro = useMemo(() => microDuJoueur(socket), [socket]);
  // Lu par les callbacks de connexion, qui sont figés au premier rendu : toujours le profil courant.
  const profileRef = useRef({ profileId, profileToken });
  profileRef.current = { profileId, profileToken };
  const emotes = useLobbyMoods(socket);
  const [joined, setJoined] = useState(false);
  const [view, setView] = useState<PlayerRoomView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const medias = useMedias();
  const [socialError, setSocialError] = useState<string | null>(null);
  // Information (pas une erreur) : la place a été recréée après une absence trop longue.
  const [rejoinNotice, setRejoinNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const { connected } = useConnection(socket);
  // Case « Je suis prêt » : le choix s’affiche tout de suite, le salon le confirme ensuite.
  const [readyPending, setReadyPending] = useState<boolean | null>(null);
  const [ended, setEnded] = useState<string | null>(null);
  // Jeton d’hôte de cet appareil (transféré par l’écran hôte) : le siège reste joueur, et ouvre
  // en plus une connexion d’hôte pour lancer la partie depuis ce téléphone.
  const [hostToken, setHostToken] = useState<string | null>(() => readHostToken(code));
  const [hostSocket, setHostSocket] = useState<AppSocket | null>(null);
  const [isHost, setIsHost] = useState(false);
  const [claimOpen, setClaimOpen] = useState(false);
  const [claimCode, setClaimCode] = useState('');
  const [claimError, setClaimError] = useState<string | null>(null);

  useEffect(() => {
    if (!hostToken || compact) return;
    const hs = createSocket();
    hs.connect();
    setHostSocket(hs);
    hs.emit('host:connect', { code, hostToken }, (res) => setIsHost(res.ok));
    return () => {
      hs.disconnect();
      setHostSocket(null);
      setIsHost(false);
    };
  }, [code, hostToken, compact]);
  const [chat, setChat] = useState<ChatMessage[]>([]);
  const [name, setName] = useState(() => readSeat(code, seatId)?.name ?? lireDernierePlace()?.name ?? '');
  const [noticeOpen, setNoticeOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const closeMenu = useCallback(() => setMenuOpen(false), []);

  useEffect(() => {
    const rejoin = () => {
      const stored = readSeat(code, seatId);
      if (!stored) return;
      // Place prise avec un autre profil de l’appareil : elle n’est pas reprise, le joueur entre à nouveau.
      const current = profileRef.current.profileId;
      if (stored.profileId && current && stored.profileId !== current) {
        removeSeat(code, seatId);
        setJoined(false);
        setView(null);
        return;
      }
      socket.emit('player:join', { code, name: stored.name, token: stored.token, device: getDevice() }, (res) => {
        if (res.ok) {
          // Après le délai de grâce, le serveur recrée le joueur : nouveau jeton, retour au départ.
          if (res.token !== stored.token) {
            writeSeat(code, seatId, { ...stored, token: res.token });
            setRejoinNotice('Vous avez été absent trop longtemps : vous revenez au départ.');
          } else {
            setRejoinNotice(null);
          }
          setJoined(true);
          setError(null);
          setEnded(null);
          onIdentity?.(seatId, stored.name);
        } else {
          // Jeton non reconnu : le siège repart d’un formulaire vierge.
          removeSeat(code, seatId);
          setJoined(false);
          setView(null);
          setError(res.error);
          onIdentity?.(seatId, null);
        }
      });
    };

    const onView = (v: PlayerRoomView) => setView(v);
    const onClosed = (p: { reason: string }) => {
      removeSeat(code, seatId);
      setJoined(false);
      setView(null);
      setEnded(
        p.reason === 'kicked'
          ? 'L’hôte vous a retiré de la salle.'
          : p.reason === 'inactive'
            ? 'La salle a expiré.'
            : 'La salle a été fermée.',
      );
      onIdentity?.(seatId, null);
    };
    const onChat = (m: ChatMessage) => setChat((list) => [...list.slice(-49), m]);

    socket.on('room:player', onView);
    socket.on('room:closed', onClosed);
    socket.on('room:chat', onChat);
    socket.on('connect', rejoin);
    socket.connect();

    return () => {
      socket.off('room:player', onView);
      socket.off('room:closed', onClosed);
      socket.off('room:chat', onChat);
      socket.off('connect', rejoin);
      socket.disconnect();
    };
    // Le siège ne dépend que de la salle et de son identifiant ; les callbacks parents sont stables.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [socket, code, seatId]);

  function join(e?: FormEvent) {
    e?.preventDefault();
    const pseudo = profileToken ? (profileName ?? '') : name.trim();
    if (!profileToken && !pseudo) {
      setError('Entrez un pseudo.');
      return;
    }
    if (!canSend(socket, setError)) return;
    setBusy(true);
    setError(null);
    socket.emit(
      'player:join',
      { code, name: pseudo || 'Joueur', profileToken: profileToken ?? undefined, device: getDevice() },
      (res) => {
        setBusy(false);
        if (!res.ok) {
          // Seule une session de profil perdue retire le profil ; un pseudo déjà pris ne doit pas le faire.
          if (profileToken && res.error === PROFILE_SESSION_EXPIRED) onProfileRejected?.();
          setError(res.error);
          return;
        }
        const finalName = pseudo || profileName || 'Joueur';
        writeSeat(code, seatId, { token: res.token, name: finalName, profileId: profileId ?? undefined });
        setJoined(true);
        setEnded(null);
        onIdentity?.(seatId, finalName);
      },
    );
  }

  // Le choix en attente est abandonné dès que le salon envoie l’état réel de la case.
  useEffect(() => {
    setReadyPending(null);
  }, [view?.you.ready]);

  function toggleReady() {
    if (!view) return;
    if (!connected) {
      setError(OFFLINE_ACTION_ERROR);
      return;
    }
    const next = !(readyPending ?? view.you.ready);
    setReadyPending(next);
    socket.timeout(ACK_TIMEOUT_MS).emit('player:ready', { ready: next }, (err, res) => {
      if (err) {
        setReadyPending(null);
        setError(NO_ANSWER_ERROR);
      } else if (!res.ok) {
        setReadyPending(null);
        setError(res.error);
      }
    });
  }

  function leave() {
    if (!canSend(socket, setError)) return;
    socket.emit('player:leave', (res) => {
      if (!res.ok) {
        setError(res.error);
        return;
      }
      removeSeat(code, seatId);
      setJoined(false);
      setView(null);
      onIdentity?.(seatId, null);
    });
  }

  // Une action ne part qu’en ligne : rien n’est gardé pour plus tard. Gardée pendant une coupure, elle arriverait
  // avant la reconnexion et le salon la refuserait avec un message trompeur. Sans réponse dans le délai, le
  // bouton redevient utilisable.
  const send = (type: string, payload?: unknown) =>
    new Promise<{ ok: boolean; error?: string }>((resolve) => {
      if (!socket.connected) {
        resolve({ ok: false, error: OFFLINE_ACTION_ERROR });
        return;
      }
      socket.timeout(ACK_TIMEOUT_MS).emit('player:action', { commandId: newId(), type, payload }, (err, res) => {
        if (err) resolve({ ok: false, error: NO_ANSWER_ERROR });
        else resolve(res.ok ? { ok: true } : { ok: false, error: res.error });
      });
    });

  function sendChat(text: string) {
    setSocialError(null);
    if (!connected) {
      setSocialError(OFFLINE_ACTION_ERROR);
      return;
    }
    socket.emit('player:chat', { text }, (res) => {
      if (!res.ok) setSocialError(res.error);
    });
  }

  /**
   * Capteurs du téléphone : relayés à l’écran pendant la partie seulement (le serveur filtre le reste).
   * Volatile : un échantillon n’est pas gardé pendant une coupure, il serait périmé au retour.
   */
  function sendSensor(sample: SensorSample) {
    socket.volatile.emit('player:sensor', sample);
  }

  /** Un geste sur le plateau en grille. Le message d’erreur (refus du plateau) est rendu par les commandes. */
  function sendGrille(action: ActionGrille): Promise<string | null> {
    if (!socket.connected) return Promise.resolve(OFFLINE_ACTION_ERROR);
    return new Promise((resolve) => {
      socket.timeout(ACK_TIMEOUT_MS).emit('player:grille', action, (err, res) => {
        if (err) resolve(NO_ANSWER_ERROR);
        else resolve(res.ok ? null : res.error);
      });
    });
  }

  /** Pose ou retire le selfie. Renvoie le refus à afficher, ou null. */
  function sendSelfie(image: string | null): Promise<string | null> {
    if (!socket.connected) return Promise.resolve(OFFLINE_ACTION_ERROR);
    return new Promise((resolve) => {
      socket.timeout(ACK_TIMEOUT_MS).emit('player:selfie', { image }, (err, res) => {
        if (err) resolve(NO_ANSWER_ERROR);
        else resolve(res.ok ? null : res.error);
      });
    });
  }

  /** Photo gardée dans le profil, avec l’accord du joueur : elle revient d’elle-même aux prochaines soirées. */
  async function garderPhoto(image: string): Promise<string | null> {
    try {
      await api('/api/profiles/me', {
        method: 'PUT',
        headers: { Authorization: `Bearer ${profileToken}` },
        body: JSON.stringify({ avatarImage: image, avatarShared: true }),
      });
      return null;
    } catch (err) {
      return `Photo affichée, mais pas gardée : ${(err as Error).message}`;
    }
  }

  // Nouvelle salle de la soirée : le selfie gardé sur ce téléphone revient tout seul, une fois par salle.
  const selfieEnvoye = useRef<string | null>(null);
  const maPlace = view?.you.id ?? null;
  const aSelfie = Boolean(view?.you.avatar.imageUrl?.includes('/selfies/'));
  useEffect(() => {
    if (!maPlace || !connected || selfieEnvoye.current === maPlace) return;
    selfieEnvoye.current = maPlace;
    const garde = aSelfie ? null : selfieGarde(seatId);
    if (garde) void sendSelfie(garde);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [maPlace, connected]);

  function sendLobbyMood(choice: LobbyMoodChoice) {
    setSocialError(null);
    if (!connected) {
      setSocialError(OFFLINE_ACTION_ERROR);
      return;
    }
    socket.emit('player:lobby-mood', choice, (res) => {
      if (!res.ok) setSocialError(res.error);
    });
  }

  function chercherGif(q: string): Promise<GifTrouve[] | string> {
    if (!connected) return Promise.resolve(OFFLINE_ACTION_ERROR);
    return new Promise((resolve) => {
      socket.emit('player:gif-search', { q }, (res) => resolve(res.ok ? res.gifs : res.error));
    });
  }

  function sendGif(media: string): Promise<string | null> {
    if (!connected) return Promise.resolve(OFFLINE_ACTION_ERROR);
    return new Promise((resolve) => {
      socket.emit('player:gif', { media }, (res) => resolve(res.ok ? null : res.error));
    });
  }

  function sendReaction(emoji: string) {
    setSocialError(null);
    if (!connected) {
      setSocialError(OFFLINE_ACTION_ERROR);
      return;
    }
    socket.emit('player:reaction', { emoji }, (res) => {
      if (!res.ok) setSocialError(res.error);
    });
  }

  const wrapper = (children: ReactNode, drawer?: ReactNode) => (
    <section className="seat-panel" hidden={hidden} aria-label={`Joueur, siège ${seatId}`}>
      <CornerMenu open={menuOpen} onOpen={() => setMenuOpen(true)} onClose={closeMenu}>
        {drawer}
        {deviceMenu}
      </CornerMenu>
      {children}
    </section>
  );

  // Bruitages du téléphone (début, bilan, fin) : un son propre au jeu passe avant, sans doublon.
  useGameCues(view?.lobby.status ?? null, phaseOf(view?.game?.public));
  // Musique des menus et de la fin : jouée par le téléphone quand aucun écran principal n’est relié.
  useMusicSlot(view && !view.lobby.screenConnected ? musicForLobby(view.lobby.status) : null);
  // Bruitages du jeu importé (paquet) : la musique de partie reste sur l’écran principal.
  usePackageSounds(view?.lobby.game.id ?? null, false);

  // Salle disparue pendant que le téléphone était en veille : même page que si elle fermait sous nos yeux.
  const fin = ended ?? (!joined && error?.startsWith('Code de salle inconnu') ? 'Cette salle n’existe plus.' : null);
  // Sans nouvelle salle, micro et caméra s’éteignent. Le délai évite de tout redemander entre deux salles.
  useEffect(() => {
    if (!fin) return;
    const extinction = window.setTimeout(releaseDevices, 30_000);
    return () => window.clearTimeout(extinction);
  }, [fin]);

  if (fin) {
    return wrapper(
      <div className="card stack">
        <h2 className="sous-menu">La salle est terminée</h2>
        <p>{fin}</p>
        {!compact && !hidden && <EntrerSalle />}
      </div>,
    );
  }

  if (!joined || !view) {
    if (joined && !view) {
      return wrapper(<ConnectingNotice />);
    }
    if (!profileToken && compact) {
      return wrapper(<CreateProfileForm title="Votre profil pour jouer sur cet écran" onCreated={() => undefined} />);
    }
    return wrapper(
      <form className="card join-card" onSubmit={join}>
        <h2>{profileToken ? 'Entrer avec mon profil' : `Entrer dans la salle ${code}`}</h2>
        {profileToken ? (
          <p>
            Vous entrez comme <strong>{profileName ?? 'joueur'}</strong>. Votre image et vos statistiques suivent.
          </p>
        ) : (
          <label className="field big-field">
            <span>Votre pseudo</span>
            <input value={name} maxLength={16} autoComplete="nickname" onChange={(e) => setName(e.target.value)} />
          </label>
        )}
        <button type="submit" className="btn primary big" disabled={busy}>
          {busy ? 'Connexion…' : 'Entrer dans la salle'}
        </button>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        {!profileToken && <p className="muted small">Aucun compte nécessaire.</p>}
        <CertificatNotice />
      </form>,
    );
  }

  const { lobby, you, game } = view;
  const inLobby = lobby.status === 'waiting' || lobby.status === 'full';
  const views = viewsFor(lobby.game);
  const readyNow = readyPending ?? you.ready;
  // Entré pendant une partie qui ne prend plus personne.
  const attend = !inLobby && lobby.players.some((p) => p.id === you.id && p.attend);

  const avatars = Object.fromEntries(lobby.players.map((p) => [p.name, p.avatar]));
  const drawer = (
    <>
      <DrawerSection title="Ce joueur">
        <button
          type="button"
          className="link-btn"
          onClick={() => {
            closeMenu();
            setNoticeOpen(true);
          }}
        >
          Comment jouer
        </button>
        <button type="button" className="link-btn" aria-expanded={shareOpen} onClick={() => setShareOpen((v) => !v)}>
          {shareOpen ? 'Fermer le partage' : 'Jouer ce joueur sur un autre appareil'}
        </button>
        {shareOpen && <SeatShare code={code} seatId={seatId} />}
        <button
          type="button"
          className="link-btn"
          onClick={() => {
            closeMenu();
            leave();
          }}
        >
          Quitter la salle
        </button>
      </DrawerSection>
      <DrawerSection title="Discussion">
        <ChatPanel messages={chat} onSend={sendChat} error={socialError} compact />
      </DrawerSection>
    </>
  );

  /** L’hôte a ouvert « Lancer depuis mon téléphone » sur l’écran : le code donne accès aux commandes d’hôte. */
  function claimHost(e: FormEvent) {
    e.preventDefault();
    setClaimError(null);
    if (!canSend(socket, setClaimError)) return;
    socket.emit('host:claim', { code, handoffCode: claimCode.trim() }, (res) => {
      if (!res.ok) {
        setClaimError(res.error);
        return;
      }
      try {
        sessionStorage.setItem(`ph:host:${code}`, res.hostToken);
      } catch {
        /* sans effet : le jeton reste valable pour cet onglet */
      }
      setClaimOpen(false);
      setClaimCode('');
      setHostToken(res.hostToken);
    });
  }

  function startAsHost() {
    if (!hostSocket || !canSend(hostSocket, setError)) return;
    hostSocket.emit('host:start', (res) => setError(res.ok ? null : res.error));
  }

  /** Commande d’hôte depuis ce téléphone (même règles que l’écran TV : elles passent par la connexion d’hôte). */
  function hostCommand(event: 'host:next' | 'host:end' | 'host:replay' | 'host:addBot') {
    if (!hostSocket || !canSend(hostSocket, setError)) return;
    const done = (res: { ok: true } | { ok: false; error: string }) => setError(res.ok ? null : res.error);
    if (event === 'host:next') hostSocket.emit('host:next', done);
    else if (event === 'host:end') hostSocket.emit('host:end', done);
    else if (event === 'host:replay') hostSocket.emit('host:replay', done);
    else hostSocket.emit('host:addBot', done);
  }

  function hostChangeGame(gameId: string) {
    if (!hostSocket || !canSend(hostSocket, setError)) return;
    hostSocket.emit('host:change-game', { gameId, start: true }, (res) => setError(res.ok ? null : res.error));
  }

  function hostAttendre() {
    if (!hostSocket || !canSend(hostSocket, setError)) return;
    hostSocket.emit('host:evening', { on: true, attendre: true }, (res) => setError(res.ok ? null : res.error));
  }

  function hostEndEvening() {
    if (!hostSocket || !canSend(hostSocket, setError)) return;
    hostSocket.emit('host:evening', { on: false }, (res) => setError(res.ok ? null : res.error));
  }

  /** Pause de l’écran principal : elle se commande depuis l’hôte, et elle suspend aussi les actions de ce téléphone. */
  function hostPause(paused: boolean) {
    if (!hostSocket || !canSend(hostSocket, setError)) return;
    hostSocket.emit('host:pause', { paused }, (res) => setError(res.ok ? null : res.error));
  }

  /** Pause depuis n’importe quel téléphone : on sonne à la porte, la pizza arrive, et n’importe qui relance. */
  function pauser(paused: boolean) {
    if (!canSend(socket, setError)) return;
    socket.emit('player:pause', { paused }, (res) => setError(res.ok ? null : res.error));
  }

  // La manette du plateau de test couvre la page : les avis de connexion s’affichent dans sa bande.
  const manetteAffichee = inLobby && lobby.game.id === PLATEAU_TEST_ID && !compact && !hidden && !!lobby.grille;
  const avisBande = (
    <>
      {!connected && (
        <span className="grille-bande-avis" role="status">
          Connexion perdue. Reconnexion en cours…
        </span>
      )}
      {rejoinNotice && (
        <button type="button" className="grille-bande-avis" onClick={() => setRejoinNotice(null)}>
          {rejoinNotice}
        </button>
      )}
      {error && (
        <span role="alert">
          <button type="button" className="grille-bande-avis" onClick={() => setError(null)}>
            {error}
          </button>
        </span>
      )}
    </>
  );

  return wrapper(
    <AvatarsContext.Provider value={avatars}>
      <PauseContext.Provider value={lobby.paused}>
        <div
          className="seat-lueur"
          aria-hidden="true"
          style={{
            background: `radial-gradient(90% 60% at 50% 0%, hsl(${you.avatar.hue} 70% 32% / 0.55), transparent)`,
          }}
        />
        <div className="seat-head">
          <PlayerAvatar avatar={you.avatar} name={you.name} size="md" highlight />
          <span className="name">{you.name}</span>
          <span className="muted small">Salle {lobby.code}</span>
          {!compact && lobby.status === 'in_game' && !lobby.paused && (
            <button
              type="button"
              className="seat-pauser"
              aria-label="Mettre la partie en pause"
              onClick={() => pauser(true)}
            >
              <Icon name="pause" />
            </button>
          )}
        </div>
        <MesHandicaps handicaps={lobby.evening?.handicaps} playerId={you.id} />

        {!manetteAffichee && (
          <>
            {!connected && (
              <p className="notice" role="status">
                Connexion perdue. Reconnexion en cours…
              </p>
            )}

            {rejoinNotice && (
              <p className="notice" role="status" onClick={() => setRejoinNotice(null)}>
                {rejoinNotice}
              </p>
            )}

            {error && (
              <p className="error" role="alert" onClick={() => setError(null)}>
                {error}
              </p>
            )}
          </>
        )}

        {inLobby ? (
          <section className="stack">
            <div className="lobby-game">
              <span className="lobby-icon" aria-hidden="true">
                {lobby.game.icon}
              </span>
              <p className="big">{lobby.game.name}</p>
            </div>
            <p className="muted small">
              {lobby.players.length} joueur{lobby.players.length > 1 ? 's' : ''} · {lobby.readyCount} prêt
              {lobby.readyCount > 1 ? 's' : ''}
            </p>
            <button type="button" className={`btn big ${readyNow ? 'ready' : 'primary'}`} onClick={toggleReady}>
              {readyNow ? 'Prêt ! Annuler' : 'Je suis prêt'}
            </button>
            {!compact && <PreparerTelephone />}
            {!compact && lobby.game.id !== PLATEAU_TEST_ID && (
              <Selfie
                seatId={seatId}
                actuel={aSelfie}
                onSend={sendSelfie}
                onGarder={profileToken ? garderPhoto : undefined}
              />
            )}
            {lobby.album && profileToken && <AccordAlbum token={profileToken} />}
            <InstallerAppli />
            {isHost && lobby.game.id !== PLATEAU_TEST_ID ? (
              <div className="stack host-start">
                <p className="muted small">Vous êtes l’hôte de la salle.</p>
                <button
                  type="button"
                  className="btn primary big"
                  disabled={lobby.players.filter((p) => p.connected).length < lobby.game.minPlayers}
                  onClick={startAsHost}
                >
                  Lancer la partie
                </button>
                {lobby.players.filter((p) => p.connected).length < lobby.game.minPlayers && (
                  <p className="muted small">Il faut au moins {lobby.game.minPlayers} joueur(s) connecté(s).</p>
                )}
                <button
                  type="button"
                  className="btn small"
                  onClick={() => hostCommand('host:addBot')}
                  disabled={lobby.players.length >= lobby.maxPlayers}
                >
                  Ajouter un robot
                </button>
              </div>
            ) : (
              <p className="muted small">En attente de l’hôte : il lance la partie depuis son écran.</p>
            )}
            {!compact &&
              !isHost &&
              lobby.game.id !== PLATEAU_TEST_ID &&
              (claimOpen ? (
                <form className="stack claim-host" onSubmit={claimHost}>
                  <p className="muted small">Entrez le code à 6 chiffres affiché sur l’écran de la salle.</p>
                  <label className="field">
                    <span>Code hôte</span>
                    <input
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      maxLength={6}
                      value={claimCode}
                      onChange={(e) => setClaimCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    />
                  </label>
                  {claimError && (
                    <p className="error" role="alert">
                      {claimError}
                    </p>
                  )}
                  <button type="submit" className="btn primary" disabled={!/^\d{6}$/.test(claimCode)}>
                    Je suis l’hôte
                  </button>
                  <button type="button" className="link-btn" onClick={() => setClaimOpen(false)}>
                    Annuler
                  </button>
                </form>
              ) : (
                <button type="button" className="link-btn" onClick={() => setClaimOpen(true)}>
                  Je suis l’hôte de cette salle
                </button>
              ))}
            {lobby.game.id === PLATEAU_TEST_ID ? (
              !compact &&
              !hidden &&
              lobby.grille && (
                <GrilleControleur
                  etat={lobby.grille}
                  moi={you.id}
                  onAction={sendGrille}
                  disabled={!connected}
                  clavier={!hidden}
                  theme={lobby.grille.theme}
                  tiroir={<EmoteBar onPick={sendReaction} />}
                  avis={avisBande}
                >
                  <LobbyGrille
                    etat={lobby.grille}
                    players={lobby.players}
                    me={you.id}
                    label="Plateau de test"
                    theme={lobby.grille.theme}
                    className="grille-plein"
                  />
                </GrilleControleur>
              )
            ) : (
              <>
                {!compact && hasChampionship(lobby.championship) && (
                  <p className="muted small">
                    Championnat : {championshipSummary(lobby.championship)}{' '}
                    <TeamBadge lobby={lobby} playerId={you.id} />
                  </p>
                )}
                <LobbyHeads players={lobby.players} me={you.id} emotes={emotes} />
              </>
            )}
            {!compact && <TestModeBadge />}
            {!compact && !aSelfie && you.profile && you.avatar.character && profileToken && (
              <ExpressionRow character={you.avatar.character} token={profileToken} />
            )}
            {!compact && !aSelfie && lobby.game.id !== PLATEAU_TEST_ID && <LobbyMoodBar onPick={sendLobbyMood} />}
            {(compact || lobby.game.id !== PLATEAU_TEST_ID) && <EmoteBar onPick={sendReaction} />}
            {!compact && you.profile && <VoiceBar socket={socket} token={profileToken} />}
            {!compact && you.profile && (
              <Link className="link-btn" to="/profil">
                Modifier mon personnage et mon profil
              </Link>
            )}
          </section>
        ) : (
          views &&
          game && (
            <section className="stack">
              {isHost && (lobby.status === 'in_game' || lobby.status === 'ended') && (
                <div className="host-bar" role="group" aria-label="Commandes de l’hôte">
                  {lobby.status === 'in_game' ? (
                    <>
                      <button type="button" className="btn primary small" onClick={() => hostCommand('host:next')}>
                        Étape suivante
                      </button>
                      <button type="button" className="btn ghost small" onClick={() => hostPause(!lobby.paused)}>
                        {lobby.paused ? 'Reprendre la partie' : 'Mettre en pause'}
                      </button>
                      <button type="button" className="btn ghost small" onClick={() => hostCommand('host:end')}>
                        Arrêter la partie
                      </button>
                    </>
                  ) : lobby.evening ? (
                    <SuiteSoiree
                      compact
                      evening={lobby.evening}
                      onPick={hostChangeGame}
                      onReplay={() => hostCommand('host:replay')}
                      onEnd={hostEndEvening}
                      onAttendre={hostAttendre}
                      now={view.now}
                    />
                  ) : (
                    <button type="button" className="btn primary small" onClick={() => hostCommand('host:replay')}>
                      {replayLabel(lobby)}
                    </button>
                  )}
                </div>
              )}
              {lobby.paused && lobby.status === 'in_game' && (
                <div className="seat-pause" role="status">
                  <p>
                    <strong>Partie en pause</strong>
                    {lobby.pausedBy && ` (${lobby.pausedBy})`}
                  </p>
                  <button type="button" className="btn primary" onClick={() => pauser(false)}>
                    Reprendre la partie
                  </button>
                </div>
              )}
              {!compact && !hidden && <TeleMobile code={lobby.code} />}
              {lobby.status === 'ended' && !attend && <MyResult lobby={lobby} playerId={you.id} />}
              {attend ? (
                <section className="player-game tl-phone" role="status">
                  <h2>Vous êtes dans la salle</h2>
                  <p>Cette partie est déjà lancée : vous jouerez dès la prochaine, sans rien toucher.</p>
                  <p className="muted">En attendant, regardez la TV et envoyez des réactions.</p>
                </section>
              ) : (
                <GameViewBoundary gameId={lobby.game.id} publicState={game.public}>
                  <Suspense fallback={<p className="muted">Chargement du jeu…</p>}>
                    <MicroContext.Provider value={micro}>
                      <SensorSenderContext.Provider value={sendSensor}>
                        <views.Player
                          publicState={game.public}
                          playerState={game.player}
                          playerId={you.id}
                          now={view.now}
                          send={send}
                          connected={connected}
                        />
                      </SensorSenderContext.Provider>
                    </MicroContext.Provider>
                  </Suspense>
                </GameViewBoundary>
              )}
              <PendingNotice gameId={lobby.game.id} publicState={game.public} />
              <EmoteBar onPick={sendReaction}>
                {medias.gif && <BoutonGif onSearch={chercherGif} onPick={sendGif} />}
              </EmoteBar>
              {!compact && you.profile && <VoiceBar socket={socket} token={profileToken} />}
            </section>
          )
        )}

        {noticeOpen && <NoticeDialog game={lobby.game} onClose={() => setNoticeOpen(false)} />}
      </PauseContext.Provider>
    </AvatarsContext.Provider>,
    drawer,
  );
}

/**
 * Lien et QR code pour ouvrir la même place sur un deuxième appareil (tablette, téléphone d’un proche).
 * Le jeton est dans le fragment de l’adresse (#place=…) : il n’est jamais envoyé au serveur.
 */
function SeatShare({ code, seatId }: { code: string; seatId: string }) {
  const token = readSeat(code, seatId)?.token ?? null;
  const [copied, setCopied] = useState(false);
  if (!token) return null;
  const url = `${window.location.origin}/j/${code}#${SHARED_PLACE_PARAM}=${token}`;

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  return (
    <section className="card stack seat-share" aria-label="Partager cette place">
      <p>Ouvrez ce lien ou scannez le QR code sur un autre appareil : vous y jouerez avec la même place.</p>
      <Qr value={url} size={200} />
      <button type="button" className="btn small" onClick={copy}>
        {copied ? 'Lien copié' : 'Copier le lien'}
      </button>
      <p className="muted small">
        Ne partagez ce lien qu’avec une personne de confiance : il donne la main sur cette place.
      </p>
    </section>
  );
}
