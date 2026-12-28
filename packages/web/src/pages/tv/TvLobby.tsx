import { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import { PLATEAU_TEST_ID, type HostRoomView } from '@partyhub/shared';
import { Qr } from '../../components/Qr.js';
import { GameLogo } from '../../components/GameLogo.js';
import { LobbyHeads } from '../../components/LobbyPlateau.js';
import { LobbyGrille, apparencesGrille } from '../../components/LobbyGrille.js';
import { Boundary } from '../../components/Boundary.js';
import { supportsWebGL } from '../../three/prefs.js';
import { TestModeBadge } from '../../components/TestModeBadge.js';
import { lienCertificat, usesLocalCertificate } from '../../certificate/local.js';
import { jouableADistance, type Distance } from '../../distance.js';
import type { LobbyEmote } from '../../components/useLobbyMoods.js';

/** Le plateau 3D charge Three.js : il n’est chargé que sur le salon de test. */
const GrilleBoard3D = lazy(() => import('../../three/GrilleBoard3D.js'));

/** Code affiché pour qu’un téléphone devienne l’hôte de la salle (valable quelques minutes, une fois). */
export interface HandoffCode {
  code: string;
  expiresAt: number;
}

/** Ce que l’on attend avant de montrer l’invitation. */
function messageAttente({ view, error }: Distance): string {
  if (error) return error;
  if (view?.state === 'error') return view.error ?? 'La connexion à Cloudflare a échoué.';
  return 'Ouverture de l’adresse internet : comptez jusqu’à une minute.';
}

/** Le QR code du certificat laisse la place à celui du jeu après ce délai. */
const CERTIFICAT_MS = 90_000;

/**
 * Salon de l’écran hôte (TV, ordinateur, tablette ou téléphone de l’hôte) : le code pour rejoindre,
 * les joueurs, et le bouton de lancement toujours visible. Le salon de test est un plateau 3D plein écran.
 */
export function TvLobby({
  lobby,
  joinUrl,
  canStart,
  emotes,
  onStart,
  handoff,
  onHandoff,
  onAddBot,
  distance,
}: {
  lobby: HostRoomView['lobby'];
  joinUrl: string;
  canStart: boolean;
  emotes: Record<string, LobbyEmote>;
  onStart: () => void;
  handoff: HandoffCode | null;
  onHandoff: () => void;
  /** Ajoute un robot (utile pour essayer seul ou compléter une salle). Absent : pas de bouton. */
  onAddBot?: () => void;
  /** Invités à distance. Absent : pas de bouton. */
  distance?: Distance;
}) {
  const certificate = usesLocalCertificate(new URL(joinUrl))
    ? `${new URL(joinUrl).origin}${lienCertificat(new URL(joinUrl).pathname)}`
    : null;
  // Un seul QR code à la fois : avec deux à l’écran, l’appareil photo ouvrait souvent le mauvais.
  const [montreCertificat, setMontreCertificat] = useState(false);
  useEffect(() => {
    if (!montreCertificat) return undefined;
    const id = window.setTimeout(() => setMontreCertificat(false), CERTIFICAT_MS);
    return () => window.clearTimeout(id);
  }, [montreCertificat]);
  const qrCertificat = montreCertificat ? certificate : null;
  // Invitation à distance : son QR code remplace celui du salon tant qu’on le demande.
  const [montreInvitation, setMontreInvitation] = useState(false);
  const tunnel = distance?.view?.available ? distance.view : null;
  const invitation =
    montreInvitation && tunnel?.state === 'on' && tunnel.url ? `${tunnel.url}/invite/${lobby.code}` : null;
  const attente = montreInvitation && !invitation;
  const connected = lobby.players.filter((p) => p.connected).length;
  const apparences = useMemo(() => apparencesGrille(lobby.players), [lobby.players]);
  // Sans WebGL, ou si le plateau 3D échoue : le plateau 2D prend le relais (comme le Promoteur).
  const [echec3d, setEchec3d] = useState(false);
  if (lobby.game.id === PLATEAU_TEST_ID && lobby.grille) {
    const plat = (
      <div className="tv-monde-plat">
        <LobbyGrille
          etat={lobby.grille}
          players={lobby.players}
          label="Plateau de test"
          theme={lobby.grille.theme}
          className="grille-plein"
        />
      </div>
    );
    // Le plateau de test prend tout l’écran de la TV ; le code pour rejoindre reste dans un coin.
    return (
      <section className="tv-monde" aria-label="Plateau de test">
        {echec3d || !supportsWebGL() ? (
          plat
        ) : (
          <Boundary fallback={plat} onError={() => setEchec3d(true)}>
            <Suspense fallback={<p className="muted tv-monde-chargement">Chargement du plateau…</p>}>
              <GrilleBoard3D
                etat={lobby.grille}
                apparences={apparences}
                label="Plateau de test"
                theme={lobby.grille.theme}
              />
            </Suspense>
          </Boundary>
        )}
        <div className="tv-monde-info">
          <Qr value={joinUrl} size={132} />
          <div>
            <p className="stage-label">Rejoignez avec votre téléphone</p>
            <p className="tv-monde-code">{lobby.code}</p>
            <TestModeBadge />
          </div>
        </div>
      </section>
    );
  }
  return (
    <section className="stage-lobby" aria-label="Salon de la partie">
      <GameLogo gameId={lobby.game.id} name={lobby.game.name} className="stage-logo" />

      {lobby.practice && (
        <p className="stage-note">Entraînement : les robots jouent avec vous. Rien n’est enregistré.</p>
      )}

      <div className="stage-lobby-main">
        <div className="stage-join">
          <div className="stage-qr">
            <Qr value={qrCertificat ?? invitation ?? joinUrl} size={240} />
          </div>
          <div className="stage-code">
            {qrCertificat ? (
              <>
                <p className="stage-label">Certificat, une seule fois par téléphone</p>
                <p className="stage-hint">Il sert au micro et à la caméra. La page ramène ensuite au jeu.</p>
              </>
            ) : invitation ? (
              <>
                <p className="stage-label">Invités à distance</p>
                <p className="stage-hint">
                  Scannez, puis touchez « Envoyer le lien à un ami ». Il ouvre le lien sur son téléphone pour jouer, et
                  sur un ordinateur pour voir l’écran.
                </p>
                {!jouableADistance(lobby.game.id) && (
                  <p className="stage-hint">Ce jeu se joue dans la même pièce : choisissez-en un autre pour eux.</p>
                )}
              </>
            ) : attente ? (
              <>
                <p className="stage-label">Invités à distance</p>
                <p className="stage-hint" role="status">
                  {messageAttente(distance!)}
                </p>
              </>
            ) : (
              <>
                <p className="stage-label">Rejoignez avec votre téléphone</p>
                <p className="stage-code-big">{lobby.code}</p>
                {/* Adresse entière : sans « https:// », le téléphone ouvre l’autre site du serveur (CasaOS). */}
                <p className="stage-hint stage-url">ou tapez {joinUrl}</p>
              </>
            )}
          </div>
        </div>

        <TestModeBadge />
        <div className="stage-people">
          <p className="stage-label">
            {connected === 0 ? 'Personne pour l’instant' : `${connected} joueur${connected > 1 ? 's' : ''}`}
            {connected < lobby.game.minPlayers ? ` · il en faut ${lobby.game.minPlayers}` : ''}
          </p>
          <LobbyHeads players={lobby.players} emotes={emotes} size="lg" />
        </div>
      </div>

      <div className="stage-start">
        <button type="button" className="stage-launch" disabled={!canStart} onClick={onStart}>
          Lancer la partie
        </button>
        {!canStart && <p className="stage-hint">Scannez le code avec l’appareil photo de votre téléphone.</p>}
        {onAddBot && lobby.players.length < lobby.maxPlayers && (
          <button type="button" className="link-btn" onClick={onAddBot}>
            Ajouter un robot
          </button>
        )}
      </div>

      <div className="stage-handoff">
        {handoff ? (
          <>
            <p className="stage-label">
              Sur votre téléphone : ouvrez la salle, touchez « Je suis l’hôte », puis entrez
            </p>
            <p className="stage-handoff-code">
              {handoff.code.slice(0, 3)} {handoff.code.slice(3)}
            </p>
            <p className="stage-hint">
              Valable jusqu’à{' '}
              {new Date(handoff.expiresAt).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}, une
              seule fois.
            </p>
            <button type="button" className="link-btn" onClick={onHandoff}>
              Nouveau code
            </button>
          </>
        ) : (
          <button type="button" className="link-btn" onClick={onHandoff}>
            Lancer depuis mon téléphone (je suis l’hôte)
          </button>
        )}
        {tunnel && (
          <button
            type="button"
            className="stage-distance"
            onClick={() => {
              setMontreCertificat(false);
              setMontreInvitation((on) => !on);
              if (!montreInvitation && tunnel.state !== 'on') distance?.set(true);
            }}
          >
            {montreInvitation ? 'Revenir au code du jeu' : '🌍 Inviter des amis à distance'}
          </button>
        )}
        {montreInvitation && tunnel?.state === 'on' && (
          <button
            type="button"
            className="link-btn"
            onClick={() => {
              distance?.set(false);
              setMontreInvitation(false);
            }}
          >
            Fermer l’accès à distance
          </button>
        )}
        {/* Tout en bas : à la télécommande, la première sélection doit rester « Lancer la partie ». */}
        {certificate && (
          <button
            type="button"
            className="link-btn"
            onClick={() => {
              setMontreInvitation(false);
              setMontreCertificat((on) => !on);
            }}
          >
            {qrCertificat ? 'Revenir au code du jeu' : 'Micro bloqué ? Certificat'}
          </button>
        )}
      </div>
    </section>
  );
}
