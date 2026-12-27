import { PHOTO_MAX_CHARS } from '../limits.js';

const ESSAIS = [
  { cote: 1000, qualite: 0.78 },
  { cote: 800, qualite: 0.7 },
  { cote: 640, qualite: 0.6 },
  { cote: 420, qualite: 0.5 },
];

/** Réduit une image ou une vue de caméra en JPEG, sous la limite d’envoi. */
export function reduire(source: CanvasImageSource, largeur: number, hauteur: number): string {
  for (const { cote, qualite } of largeur > 0 && hauteur > 0 ? ESSAIS : []) {
    const echelle = Math.min(1, cote / Math.max(largeur, hauteur));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(largeur * echelle));
    canvas.height = Math.max(1, Math.round(hauteur * echelle));
    const context = canvas.getContext('2d');
    if (!context) break;
    // Fond blanc : une image transparente ne devient pas noire.
    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(source, 0, 0, canvas.width, canvas.height);
    const url = canvas.toDataURL('image/jpeg', qualite);
    if (url.length <= PHOTO_MAX_CHARS) return url;
  }
  throw new Error('Cette image ne peut pas être envoyée. Essayez-en une autre.');
}

/** Charge une image (fichier du téléphone ou adresse de ce serveur) et la réduit. */
export async function reduireImage(from: Blob | string): Promise<string> {
  const src = typeof from === 'string' ? from : URL.createObjectURL(from);
  try {
    const img = new Image();
    img.src = src;
    await img.decode().catch(() => {
      throw new Error('Cette image ne peut pas être lue. Essayez-en une autre.');
    });
    return reduire(img, img.naturalWidth, img.naturalHeight);
  } finally {
    if (typeof from !== 'string') URL.revokeObjectURL(src);
  }
}
