"""Pose les icônes générées (fond transparent) sur une tuile à rayons de 512×512.

Usage : python3 scripts/icones.py <dossier des PNG> [planche.jpg]
"""

import math
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy import ndimage

SORTIE = Path("packages/web/public/game-icons")
TAILLE = 512
FONDS = {
    "telephone-dessine": ("#5a2bd6", "#4a1fb8"),
    "dessinateur-bourre": ("#0f8f8a", "#0b7774"),
    "bruitages": ("#3247e0", "#2536b8"),
    "vrai-ou-mytho": ("#6a2bb0", "#561f94"),
    "trois-manches": ("#1f5fd0", "#174cab"),
    "photo-impossible": ("#ffb020", "#f59a0a"),
    "grand-sondage": ("#3a2a9c", "#2d1f80"),
    "cerveau-collectif": ("#14122e", "#241f52"),
    "defi-synchronise": ("#7a2fd0", "#6523b2"),
    "bombes-party": ("#ff5a3c", "#e8442a"),
    "imposteur": ("#b3123f", "#930c32"),
}


def sujet(fichier: Path) -> Image.Image:
    image = Image.open(fichier).convert("RGBA")
    alpha = np.array(image.getchannel("A"))
    alpha = np.clip((alpha.astype(int) - 110) * 255 // 115, 0, 255).astype("uint8")
    cote = alpha.shape[0]
    if fichier.stem == "vrai-ou-mytho":
        alpha[:, : cote * 27 // 200] = 0
    zones, _ = ndimage.label(alpha > 0)
    # Des bouts d’icônes voisines traînent sur les bords : petits et collés au cadre.
    for n, boite in enumerate(ndimage.find_objects(zones), 1):
        y, x = boite
        aire = int((zones[boite] == n).sum())
        bord = min(y.start, x.start, cote - y.stop, cote - x.stop) < cote * 0.1
        if aire < cote * cote * 0.0004 or (bord and aire < cote * cote * 0.0035):
            alpha[boite][zones[boite] == n] = 0
    image.putalpha(Image.fromarray(alpha))
    return image.crop(image.getchannel("A").getbbox())


def tuile(nom: str, dessin: Image.Image) -> Image.Image:
    a, b = FONDS[nom]
    grand = TAILLE * 2
    fond = Image.new("RGB", (grand, grand), a)
    trait = ImageDraw.Draw(fond)
    for k in range(0, 16, 2):
        angles = [math.radians(22.5 * (k + d) + 8) for d in (0, 1)]
        trait.polygon(
            [(grand / 2, grand / 2)]
            + [(grand / 2 + grand * math.cos(t), grand / 2 + grand * math.sin(t)) for t in angles],
            fill=b,
        )
    fond = fond.resize((TAILLE, TAILLE), Image.LANCZOS)
    dessin.thumbnail((430, 430), Image.LANCZOS)
    x, y = (TAILLE - dessin.width) // 2, (TAILLE - dessin.height) // 2
    # L’onde de droite est coupée net sur l’original : elle sort de la tuile.
    if nom == "bruitages":
        x = TAILLE - dessin.width + 4
    ombre = Image.new("RGBA", fond.size)
    ombre.paste((8, 6, 26, 130), (x + 8, y + 12), dessin.getchannel("A"))
    fond.paste(ombre, (0, 0), ombre.filter(ImageFilter.GaussianBlur(5)))
    fond.paste(dessin, (x, y), dessin)
    return fond


if __name__ == "__main__":
    tuiles = []
    for nom in FONDS:
        t = tuile(nom, sujet(Path(sys.argv[1]) / f"{nom}.png"))
        t.save(SORTIE / f"{nom}.webp", "WEBP", quality=86, method=6)
        tuiles.append(t)
    if len(sys.argv) > 2:
        planche = Image.new("RGB", (6 * 300, 600))
        for k, t in enumerate(tuiles):
            planche.paste(t.resize((290, 290)), (k % 6 * 300, k // 6 * 300))
        planche.save(sys.argv[2])
