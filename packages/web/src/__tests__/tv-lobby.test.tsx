import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import type { HostRoomView, PublicPlayer, TunnelView } from '@partyhub/shared';
import { accesDe } from '../distance.js';
import { TvLobby } from '../pages/tv/TvLobby.js';

/**
 * Salon de l'écran hôte : le bouton de lancement est toujours rendu (désactivé tant que le minimum
 * de joueurs n'est pas atteint), les joueurs sont affichés comme sur le téléphone, et le code hôte
 * n'apparaît que lorsqu'il a été demandé.
 */

function player(over: Partial<PublicPlayer> & { id: string; name: string }): PublicPlayer {
  return {
    connected: true,
    ready: false,
    bot: false,
    profile: false,
    devices: [],
    team: null,
    avatar: { hue: 200, emoji: '🙂', imageUrl: null },
    ...over,
  };
}

function lobby(over: Partial<HostRoomView['lobby']> = {}): HostRoomView['lobby'] {
  return {
    code: '5363',
    status: 'waiting',
    practice: false,
    game: { id: 'reflexe', name: 'Réflexe', minPlayers: 2, maxPlayers: 8 },
    players: [],
    maxPlayers: 8,
    readyCount: 0,
    gameSettings: {},
    ...over,
  } as unknown as HostRoomView['lobby'];
}

const noop = () => undefined;

describe('TvLobby', () => {
  it('affiche le bouton de lancement, désactivé sans assez de joueurs, avec la raison', () => {
    const html = renderToStaticMarkup(
      <TvLobby
        lobby={lobby({ players: [player({ id: 'a', name: 'Ana' })] })}
        joinUrl="http://x/j/5363"
        canStart={false}
        emotes={{}}
        onStart={noop}
        handoff={null}
        onHandoff={noop}
      />,
    );
    expect(html).toContain('Lancer la partie');
    expect(html).toMatch(/<button[^>]*disabled[^>]*>Lancer la partie/);
    expect(html).toContain('il en faut 2');
    expect(html).toContain('Ana');
    expect(html).toContain('Lancer depuis mon téléphone');
    expect(html).not.toContain('stage-handoff-code');
  });

  it('active le bouton quand le minimum de joueurs est atteint', () => {
    const html = renderToStaticMarkup(
      <TvLobby
        lobby={lobby({ players: [player({ id: 'a', name: 'Ana' }), player({ id: 'b', name: 'Ben' })] })}
        joinUrl="http://x/j/5363"
        canStart
        emotes={{}}
        onStart={noop}
        handoff={null}
        onHandoff={noop}
      />,
    );
    expect(html).toMatch(/<button(?![^>]*disabled)[^>]*class="stage-launch"[^>]*>Lancer la partie/);
  });

  it('affiche le code hôte en deux blocs, avec son heure limite', () => {
    const html = renderToStaticMarkup(
      <TvLobby
        lobby={lobby()}
        joinUrl="http://x/j/5363"
        canStart={false}
        emotes={{}}
        onStart={noop}
        handoff={{ code: '819000', expiresAt: Date.now() + 180_000 }}
        onHandoff={noop}
      />,
    );
    expect(html).toContain('819 000');
    expect(html).toContain('une seule fois');
    expect(html).toContain('Nouveau code');
  });
});

describe('Salon : accès par Cloudflare', () => {
  const vue = (state: TunnelView['state'], plus: Partial<TunnelView> = {}): TunnelView => ({
    available: true,
    allowed: true,
    state,
    url: state === 'on' ? 'https://fete.pages.dev' : null,
    error: state === 'error' ? 'Cloudflare ne répond pas.' : null,
    fixed: null,
    ...plus,
  });
  it('choisit Cloudflare dès qu’il est autorisé, et la maison sinon', () => {
    expect(accesDe(vue('on'), false)).toEqual({ voie: 'public', origine: 'https://fete.pages.dev' });
    expect(accesDe(vue('off'), false).voie).toBe('attente');
    expect(accesDe(vue('starting'), false).voie).toBe('attente');
    // Reprise après une panne : on ne laisse pas l’écran attendre sans rien dire.
    expect(accesDe(vue('starting', { error: 'Cloudflare ne répond pas.' }), false).voie).toBe('local');
    expect(accesDe(vue('error'), false).voie).toBe('local');
    expect(accesDe(vue('on'), true).voie).toBe('local');
    expect(accesDe(vue('off', { allowed: false }), false).voie).toBe('local');
    expect(accesDe(null, false).voie).toBe('local');
  });
  const salon = (view: TunnelView, joinUrl: string) =>
    renderToStaticMarkup(
      <TvLobby
        lobby={lobby()}
        joinUrl={joinUrl}
        canStart
        emotes={{}}
        onStart={() => undefined}
        handoff={null}
        onHandoff={() => undefined}
        distance={{ view, error: null, acces: accesDe(view, false), preferer: () => undefined }}
      />,
    );
  it('ne parle plus de certificat une fois l’adresse ouverte', () => {
    // Les coupures permises dans l’adresse ne comptent pas.
    const html = salon(vue('on'), 'https://fete.pages.dev/j/5363').replaceAll('<wbr/>', '');
    expect(html).toContain('https://fete.pages.dev/j/5363');
    expect(html).not.toMatch(/certificat/i);
    expect(html).toContain('amis absents');
  });
  it('pendant l’ouverture, n’affiche aucun QR code trompeur', () => {
    const html = salon(vue('starting'), 'https://192.168.1.156/j/5363');
    expect(html).toContain('On prépare l’adresse');
    expect(html).not.toContain('192.168.1.156');
    expect(html).toContain('Utiliser l’adresse de la maison');
  });
  it('en panne, revient à la maison et le dit', () => {
    const html = salon(vue('error'), 'https://192.168.1.156/j/5363');
    expect(html).toContain('Cloudflare ne répond pas.');
    expect(html).toContain('192.168.1.156');
    expect(html).toContain('Passer par Cloudflare');
  });
});
