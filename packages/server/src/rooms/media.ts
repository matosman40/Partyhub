import { randomBytes } from 'node:crypto';
import type { RoomMedia } from '@partyhub/shared';

/**
 * Photos et sons envoyés pendant une partie. Ils vivent en mémoire, jamais sur le disque, et disparaissent avec la
 * salle. L’adresse contient 24 octets aléatoires : on ne peut pas la deviner.
 */

export const ROOM_MEDIA_PATH = '/api/media-salle';
const MAX_ITEMS = 120;
const MAX_BYTES = 24 * 1024 * 1024;
const DATA_URL =
  /^data:(image\/(?:jpeg|png|webp)|audio\/(?:webm|mp4|ogg))(?:;codecs=[\w.,"-]{1,40})?;base64,([A-Za-z0-9+/]+={0,2})$/;

export interface RoomMediaItem {
  mime: string;
  bytes: Buffer;
}

/** Le contenu commence bien comme le type annoncé : un fichier déguisé est refusé. */
function matches(mime: string, b: Buffer): boolean {
  const ascii = (from: number, to: number) => b.subarray(from, to).toString('latin1');
  switch (mime) {
    case 'image/jpeg':
      return b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
    case 'image/png':
      return ascii(1, 4) === 'PNG';
    case 'image/webp':
      return ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP';
    case 'audio/webm':
      return b.length > 4 && b.readUInt32BE(0) === 0x1a45dfa3;
    case 'audio/mp4':
      return ascii(4, 8) === 'ftyp';
    default:
      return ascii(0, 4) === 'OggS';
  }
}

export class RoomMediaStore {
  private readonly items = new Map<string, RoomMediaItem>();
  private readonly rooms = new Map<string, string[]>();

  get(id: string): RoomMediaItem | undefined {
    return this.items.get(id);
  }

  /** Rangement propre à une salle. Au-delà des limites, les plus anciens laissent la place. */
  forRoom(roomId: string): RoomMedia {
    return {
      put: (dataUrl) => {
        const [, mime, encoded] = DATA_URL.exec(dataUrl) ?? [];
        if (!mime || !encoded) return null;
        const bytes = Buffer.from(encoded, 'base64');
        if (!matches(mime, bytes)) return null;
        const id = randomBytes(24).toString('base64url');
        const ids = this.rooms.get(roomId) ?? [];
        ids.push(id);
        this.rooms.set(roomId, ids);
        this.items.set(id, { mime, bytes });
        let total = ids.reduce((sum, key) => sum + (this.items.get(key)?.bytes.length ?? 0), 0);
        while (ids.length > 1 && (ids.length > MAX_ITEMS || total > MAX_BYTES)) {
          const oldest = ids.shift()!;
          total -= this.items.get(oldest)?.bytes.length ?? 0;
          this.items.delete(oldest);
        }
        return `${ROOM_MEDIA_PATH}/${id}`;
      },
    };
  }

  clear(roomId: string): void {
    for (const id of this.rooms.get(roomId) ?? []) this.items.delete(id);
    this.rooms.delete(roomId);
  }
}
