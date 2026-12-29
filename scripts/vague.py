"""Prépare les PNG générés pour PartyHub : retire le voile autour du sujet, rogne et passe en WebP.

Usage : python3 scripts/vague.py <hauteur max> <dossier de sortie> <nom>=<fichier.png>…
"""

import sys
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage

# Les images arrivent avec un voile à peine visible autour du sujet, et un intérieur pas tout à fait opaque.
BAS, HAUT = 110, 225
COURBE = [0 if a <= BAS else 255 if a >= HAUT else round((a - BAS) * 255 / (HAUT - BAS)) for a in range(256)]


def preparer(source: str, hauteur: int, sortie: Path) -> None:
    image = Image.open(source).convert("RGBA")
    image.putalpha(image.getchannel("A").point(COURBE))
    # Les poussières isolées fausseraient le rognage.
    alpha = np.array(image.getchannel("A"))
    zones, _ = ndimage.label(alpha > 0)
    tailles = np.bincount(zones.ravel())
    alpha[tailles[zones] < alpha.size * 0.0004] = 0
    image.putalpha(Image.fromarray(alpha))
    image = image.crop(image.getchannel("A").getbbox())
    image.thumbnail((hauteur, hauteur), Image.LANCZOS)
    sortie.parent.mkdir(parents=True, exist_ok=True)
    image.save(sortie, "WEBP", quality=86, method=6)
    print(sortie.name, image.size, sortie.stat().st_size // 1024, "Ko")


if __name__ == "__main__":
    for paire in sys.argv[3:]:
        nom, fichier = paire.split("=", 1)
        preparer(fichier, int(sys.argv[1]), Path(sys.argv[2]) / f"{nom}.webp")
