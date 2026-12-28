"""Vectorise les corps des personnages (PNG détourés à couleurs clés) en tracés SVG recolorables.

Usage : python3 scripts/corps.py DOSSIER   (pip install potracer opencv-python-headless pillow numpy)
DOSSIER contient corps-{repos,joie,triste,salut,danse}.png : peau verte, haut bleu, pantalon gris, chaussures blanches.
Écrit packages/games/src/client/corps.data.ts. L’origine des tracés est le milieu du haut du cou.
"""

import pathlib
import sys

import cv2
import numpy as np
import potrace
from PIL import Image

ECHELLE = 0.17
# humeur : (fichier, sommet de l’épaule, hauteur du poignet, écart donné aux bras levés à gauche / à droite, en pixels)
# Sans cet écart, un bras levé passerait derrière la tête, plus large que le cou.
POSES = {
    "idle": ("corps-repos", 0, 0, 0, 0),
    "joy": ("corps-joie", 440, 200, 95, 95),
    "sad": ("corps-triste", 0, 0, 0, 0),
    "wave": ("corps-salut", 380, 240, 75, 0),
    "dance": ("corps-danse", 430, 220, 0, 110),
}
MARGE = 200


def ecarter(a, haut, poignet, gauche, droite, cou):
    """Penche les bras levés vers l’extérieur ; la main, au-dessus du poignet, n’est pas déformée."""
    h, w = a.shape[:2]
    y, x = np.mgrid[0:h, 0:w].astype("float32")
    t = np.clip((haut - y) / max(1, haut - poignet), 0, 1)
    t = np.where(y < haut, t, 0)
    dx = np.where(x < cou, gauche * t, -droite * t)
    # au-dessus du cou, chaque côté reste chez lui
    return cv2.remap(a, (x + dx).astype("float32"), y, cv2.INTER_LINEAR, borderValue=(0, 0, 0, 0))


def trace(masque, x0, y0, mini):
    m = masque.astype("uint8")
    n, lab, st, _ = cv2.connectedComponentsWithStats(m)
    for k in range(1, n):
        if st[k, 4] < mini:
            m[lab == k] = 0
    q = lambda p: f"{(p.x - x0) * ECHELLE:.1f} {(p.y - y0) * ECHELLE:.1f}"
    d = ""
    for c in potrace.Bitmap(m == 0).trace(turdsize=12, alphamax=1.1, opttolerance=0.9):
        d += "M" + q(c.start_point)
        for s in c.segments:
            d += f"L{q(s.c)}L{q(s.end_point)}" if s.is_corner else f"C{q(s.c1)} {q(s.c2)} {q(s.end_point)}"
        d += "Z"
    return d


def corps(png, haut, poignet, gauche, droite):
    a = np.array(Image.open(png).convert("RGBA"))
    a = cv2.copyMakeBorder(a, 0, 0, MARGE, MARGE, cv2.BORDER_CONSTANT, value=(0, 0, 0, 0))
    a[a[..., 3] < 128] = 0
    r, g, b = (a[..., i].astype(int) for i in range(3))
    vert = (g > 110) & (g - r > 60) & (g - b > 60)
    # cou : la peau la plus haute, au milieu de l’image
    bande = vert[:, MARGE + 440 : MARGE + 600]
    y0 = int(np.argmax(bande.sum(1) > 60))
    xs = np.where(vert[y0 + 12, MARGE + 420 : MARGE + 620])[0]
    x0 = MARGE + 420 + (xs.min() + xs.max()) / 2
    if gauche or droite:
        a = ecarter(a, haut, poignet, gauche, droite, x0)
        r, g, b = (a[..., i].astype(int) for i in range(3))
    plein = a[..., 3] > 127
    vif, terne = np.maximum(np.maximum(r, g), b), np.minimum(np.minimum(r, g), b)
    couche = {
        "peau": (g > 110) & (g - r > 60) & (g - b > 60),
        "haut": (b > 110) & (b - r > 60) & (b - g > 60),
        "pantalon": (vif > 34) & (vif < 135) & (vif - terne < 40),
        "blanc": terne > 140,
        "jaune": (r > 130) & (g > 100) & (b < 90) & (r - b > 90),
    }
    pan = cv2.morphologyEx(couche["pantalon"].astype("uint8"), cv2.MORPH_OPEN, np.ones((5, 5), "uint8"))
    couche["pantalon"] = pan > 0
    s = {"encre": trace(plein, x0, y0, 150)}
    s.update({k: trace(m & plein, x0, y0, 150) for k, m in couche.items()})
    ys, xs = np.where(couche["haut"] & plein)
    s["torse"] = [round(float(v) * ECHELLE, 1) for v in (np.median(xs) - x0, np.median(ys) - y0)]
    print(png.name, "cou", x0 - MARGE, y0, "torse", s["torse"], {k: len(v) for k, v in s.items()})
    return s


def main():
    src = pathlib.Path(sys.argv[1])
    sortie = pathlib.Path(__file__).parent.parent / "packages/games/src/client/corps.data.ts"
    lignes = [
        "// Fichier produit par scripts/corps.py : ne pas modifier à la main.",
        "// Origine : milieu du haut du cou. Une couleur par tracé, « encre » (la silhouette) dessous.",
        "/* eslint-disable */",
        "// prettier-ignore",
        "export const CORPS = {",
    ]
    for humeur, (f, *r) in POSES.items():
        s = corps(src / f"{f}.png", *r)
        lignes.append(f"  {humeur}: {{")
        for k, v in s.items():
            lignes.append(f"    {k}: {v if k == 'torse' else chr(39) + v + chr(39)},")
        lignes.append("  },")
    lignes.append("} as const;\n")
    sortie.write_text("\n".join(lignes), encoding="utf-8")


main()
