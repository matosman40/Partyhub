import type { MicroLien } from '@partyhub/games/client';
import type { MicroSignal } from '@partyhub/shared';
import type { AppSocket } from './realtime.js';

/** Messages du micro en direct, d’un côté et de l’autre (voir micro-direct.ts dans les jeux). */
const ecouter = (socket: AppSocket): MicroLien['ecouter'] => {
  return (recevoir) => {
    const lu = (e: { de: string; signal: MicroSignal }) => recevoir(e.de, e.signal);
    socket.on('room:micro', lu);
    return () => void socket.off('room:micro', lu);
  };
};

export const microDuJoueur = (socket: AppSocket): MicroLien => ({
  envoyer: (signal, vers) => void socket.emit('player:micro', { vers, signal }),
  ecouter: ecouter(socket),
  // `volatile` : si le réseau cale, on perd un instant de voix au lieu de prendre du retard sur la musique.
  envoyerSon: (son, hz) => void socket.volatile.emit('player:son', { son, hz }),
});

export const microsDeLaTv = (socket: AppSocket): MicroLien => ({
  envoyer: (signal, playerId) => {
    if (playerId) socket.emit('host:micro', { playerId, signal });
  },
  ecouter: ecouter(socket),
  ecouterSon: (recevoir) => {
    const lu = (e: { de: string; son: ArrayBuffer; hz: number }) => recevoir(e.de, e.son, e.hz);
    socket.on('room:son', lu);
    return () => void socket.off('room:son', lu);
  },
});
