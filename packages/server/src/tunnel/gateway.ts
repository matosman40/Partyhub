import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { NextFunction, Request, Response } from 'express';
import { isIP } from 'node:net';

/**
 * Entrée séparée pour les invités à distance. `cloudflared` ne connaît que ce port, ouvert sur la machine elle-même :
 * tout ce qui y arrive vient d’internet et porte une marque que le visiteur ne peut ni poser ni retirer. Le reste du
 * serveur s’en sert pour fermer l’administration, sans se fier à un en-tête.
 */
const A_DISTANCE = Symbol('invité à distance');

type Marked = IncomingMessage & { [A_DISTANCE]?: true };

export const isRemote = (req: IncomingMessage): boolean => (req as Marked)[A_DISTANCE] === true;

function mark(req: IncomingMessage): void {
  (req as Marked)[A_DISTANCE] = true;
  // Cloudflare donne l’adresse du visiteur. Celles qu’il aurait écrites lui-même sont effacées.
  const ip = req.headers['cf-connecting-ip'];
  delete req.headers['x-forwarded-for'];
  delete req.headers['x-forwarded-host'];
  if (typeof ip === 'string' && isIP(ip) !== 0) req.headers['x-forwarded-for'] = ip;
  req.headers['x-forwarded-proto'] = 'https';
}

/** Ouvre l’entrée et transmet tout au serveur principal, pages et temps réel. */
export function openGateway(main: Server): Promise<{ port: number; close: () => void }> {
  const gateway = createServer((req, res) => {
    mark(req);
    main.emit('request', req, res);
  });
  gateway.on('upgrade', (req, socket, head) => {
    mark(req);
    main.emit('upgrade', req, socket, head);
  });
  return new Promise((resolve, reject) => {
    gateway.once('error', reject);
    gateway.listen(0, '127.0.0.1', () => {
      resolve({
        port: (gateway.address() as AddressInfo).port,
        close: () => {
          gateway.close();
          gateway.closeAllConnections();
        },
      });
    });
  });
}

/** Refuse la suite à un invité à distance. Pour l’administration et la création de salles. */
export function homeOnly(req: Request, res: Response, next: NextFunction): void {
  if (!isRemote(req)) return next();
  res.status(403).json({ error: 'Réservé au réseau de la maison.' });
}
