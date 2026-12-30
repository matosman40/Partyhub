#!/usr/bin/env python3
"""Fabrique les musiques d'ambiance de PartyHub (packages/web/public/sons/musique-*.mp3).

Tout est synthétisé ici : aucun enregistrement extérieur. Les mélodies citées sont du domaine public
(Offenbach 1858, Chopin 1839, Joplin 1902) ; les autres sont des grilles d'accords originales.
Il faut numpy et ffmpeg. Le résultat est toujours le même (graine fixe).

Usage : python3 scripts/musiques.py [dossier de sortie] [musiques à refaire]
"""
import subprocess
import sys
import tempfile
import wave
from pathlib import Path

import numpy as np

SR = 44100
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else Path(__file__).parent.parent / "packages/web/public/sons")
rng = np.random.default_rng(7)
NAMES = {"C": 0, "D": 2, "E": 4, "F": 5, "G": 7, "A": 9, "B": 11}


def midi(name: str) -> int:
    """« C#4 », « Bb3 » -> numéro MIDI."""
    n = NAMES[name[0]] + name.count("#") - name[1:].count("b")
    return n + 12 * (int(name[-1]) + 1)


def hz(m: float) -> float:
    return 440 * 2 ** ((m - 69) / 12)


class Piste:
    """Une boucle : ce qui dépasse la fin revient au début, pour un raccord sans coupure."""

    def __init__(self, bpm: float, temps: int, swing: float = 0.0):
        self.beat = 60 / bpm
        self.n = int(round(temps * self.beat * SR))
        self.temps = temps
        self.swing = swing
        self.l = np.zeros(self.n)
        self.r = np.zeros(self.n)

    def at(self, t: float) -> float:
        """Position en secondes ; le swing retarde les contretemps."""
        frac = t % 1
        if self.swing and abs(frac - 0.5) < 0.01:
            t += self.swing
        elif self.swing and abs(frac - 0.75) < 0.01:
            t += self.swing * 0.35
        return t * self.beat

    def pomper(self, creux: float = 0.55, duree: float = 0.22) -> None:
        """Compression en rythme : tout s'écrase sur chaque temps, comme en club. À appeler avant la batterie."""
        t = (np.arange(self.n) / SR) % self.beat
        g = 1 - creux * np.exp(-t / (duree * 0.45))
        self.l *= g
        self.r *= g

    def add(self, sig: np.ndarray, t: float, gain: float = 1.0, pan: float = 0.0):
        start = int(self.at(t) * SR) % self.n
        idx = (start + np.arange(len(sig))) % self.n
        np.add.at(self.l, idx, sig * gain * np.sqrt((1 - pan) / 2))
        np.add.at(self.r, idx, sig * gain * np.sqrt((1 + pan) / 2))


def env(n: int, attack: float, tau: float) -> np.ndarray:
    t = np.arange(n) / SR
    e = np.exp(-t / tau)
    a = max(1, int(attack * SR))
    e[:a] *= np.linspace(0, 1, a)
    k = min(n, int(0.01 * SR))
    e[-k:] *= np.linspace(1, 0, k)
    return e


def osc(f: float, n: int, partials) -> np.ndarray:
    t = np.arange(n) / SR
    out = np.zeros(n)
    for k, a in partials:
        if f * k < SR * 0.42:
            out += a * np.sin(2 * np.pi * f * k * t)
    return out


def xylo(m, d=0.5):
    n = int(max(0.35, d) * SR)
    return osc(hz(m), n, [(1, 1), (3.0, 0.35), (6.2, 0.12)]) * env(n, 0.001, 0.16)


def pizz(m, d=0.3):
    n = int(0.45 * SR)
    return osc(hz(m), n, [(k, 1 / k**1.3) for k in range(1, 9)]) * env(n, 0.002, 0.11)


def piano(m, d=0.5):
    n = int((d + 0.5) * SR)
    f = hz(m)
    s = osc(f, n, [(1, 1), (2, 0.5), (3, 0.28), (4, 0.16), (5, 0.09), (7, 0.04)])
    s += 0.5 * osc(f * 1.003, n, [(1, 1), (2, 0.4)])
    return s * env(n, 0.002, 0.28 + d * 0.35) * 0.7


def rhodes(m, d=1.0):
    n = int((d + 0.6) * SR)
    t = np.arange(n) / SR
    f = hz(m)
    mod = np.sin(2 * np.pi * f * t) * 1.1 * np.exp(-t / 0.35)
    return np.sin(2 * np.pi * f * t + mod) * env(n, 0.006, 0.9) * (1 + 0.12 * np.sin(2 * np.pi * 4.6 * t))


def brass(m, d=0.4):
    n = int((d + 0.12) * SR)
    s = osc(hz(m), n, [(k, 1 / k) for k in range(1, 11)])
    e = np.ones(n)
    a, r = int(0.025 * SR), int(0.1 * SR)
    e[:a] = np.linspace(0, 1, a)
    e[-r:] = np.linspace(1, 0, r)
    return s * e * 0.55


def bass(m, d=0.4):
    n = int((d + 0.08) * SR)
    return osc(hz(m), n, [(1, 1), (2, 0.45), (3, 0.2), (4, 0.08)]) * env(n, 0.004, 0.25 + d * 0.5)


def tuba(m, d=0.35):
    n = int((d + 0.1) * SR)
    return osc(hz(m), n, [(1, 1), (2, 0.6), (3, 0.35), (4, 0.15)]) * env(n, 0.015, 0.22)


def kick():
    n = int(0.28 * SR)
    t = np.arange(n) / SR
    return np.sin(2 * np.pi * (46 * t + 90 * 0.03 * (1 - np.exp(-t / 0.03)))) * env(n, 0.001, 0.09)


def highpass(x, a=0.75):
    y = np.zeros_like(x)
    y[1:] = x[1:] - a * x[:-1]
    return y


def snare(brush=False):
    n = int(0.2 * SR)
    s = highpass(rng.normal(0, 0.4, n)) * env(n, 0.004 if brush else 0.001, 0.05)
    return s * (0.5 if brush else 1) + (0 if brush else 0.5) * osc(190, n, [(1, 1)]) * env(n, 0.001, 0.04)


def clap():
    n = int(0.22 * SR)
    s = np.zeros(n)
    for d in (0, 0.011, 0.022):
        k = int(d * SR)
        s[k:] += highpass(rng.normal(0, 0.35, n - k), 0.6) * env(n - k, 0.001, 0.045)
    return s


def hat(open_=False):
    n = int((0.22 if open_ else 0.06) * SR)
    return highpass(highpass(rng.normal(0, 0.3, n), 0.95), 0.95) * env(n, 0.001, 0.07 if open_ else 0.016)


def clarinette(m, d=0.4):
    """Bois un peu canaille : harmoniques impaires, et la note attrapée par en dessous."""
    n = int((d + 0.08) * SR)
    t = np.arange(n) / SR
    f = hz(m) * (1 - 0.045 * np.exp(-t / 0.03)) * (1 + 0.006 * np.sin(2 * np.pi * 5.5 * t) * np.minimum(1, t / 0.2))
    ph = 2 * np.pi * np.cumsum(f) / SR
    s = sum(a * np.sin(k * ph) for k, a in ((1, 1), (3, 0.42), (5, 0.2), (7, 0.09), (2, 0.08)))
    e = np.ones(n)
    a, r = int(0.018 * SR), int(0.06 * SR)
    e[:a] = np.linspace(0, 1, a)
    e[-r:] = np.linspace(1, 0, r)
    return s * e * 0.6


def cloche():
    n = int(0.16 * SR)
    return (osc(562, n, [(1, 1), (1.504, 0.8), (3.1, 0.2)])) * env(n, 0.001, 0.05)


def montee(d):
    """Souffle qui monte, juste avant que ça reparte."""
    n = int(d * SR)
    t = np.linspace(0, 1, n)
    s = highpass(rng.normal(0, 0.35, n), 0.9) * t**2.2
    ph = 2 * np.pi * np.cumsum(180 * 7 ** t) / SR
    return s + 0.16 * np.sin(ph) * t**2


def cymbale():
    n = int(1.4 * SR)
    return highpass(highpass(rng.normal(0, 0.3, n), 0.9), 0.9) * env(n, 0.002, 0.42)


def fill(p, t, snare_, kick_):
    """Roulement d'un temps ou deux, pour annoncer la suite."""
    for i, d in enumerate((0, 0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.625, 1.75, 1.875)):
        p.add(snare_, t + d, 0.16 + i * 0.03, (-1) ** i * 0.3)
    p.add(kick_, t, 0.6)
    p.add(kick_, t + 1, 0.6)


def melodie(p: Piste, inst, notes, t0=0.0, gain=0.3, pan=0.0, transpose=0):
    """`notes` : « nom:durée » séparés par des espaces ; « - » est un silence. Renvoie le temps de fin."""
    t = t0
    for item in notes.split():
        name, dur = item.split(":")
        d = float(dur)
        if name != "-":
            p.add(inst(midi(name) + transpose, d * p.beat * 0.9), t, gain, pan)
        t += d
    return t


def pompe(p: Piste, accords, t0, temps_par_accord, low=tuba, gain=(0.42, 0.13)):
    """Basse sur les temps forts, accord sur les temps faibles."""
    t = t0
    for a in accords:
        notes = [midi(x) for x in a.split("/")]
        for b in range(temps_par_accord):
            if b % 2 == 0:
                root = notes[0] if b % 4 == 0 else notes[0] - 5
                p.add(low(root, 0.3), t + b, gain[0])
            else:
                for i, m in enumerate(notes[1:]):
                    p.add(piano(m, 0.12), t + b, gain[1], (-0.4, 0.0, 0.4)[i % 3])
        t += temps_par_accord


def accueil():
    """Disco original, 122 à la noire : cocottes, cuivres et montées. On doit avoir envie d'entrer."""
    p = Piste(122, 64)
    grille = [("A2", "C4 E4 G4 B4"), ("D2", "C4 F#4 A4 E5"), ("G2", "B3 D4 F#4 A4"), ("C3", "B3 E4 G4 D5")]
    k, c, h, ho, sn = kick(), clap(), hat(), hat(True), snare()
    accroche = "E5:.5 G5:.25 A5:.5 -:.25 A5:.25 G5:.25 E5:.5 D5:.5 E5:1 D5:.25 E5:.25 G5:.5 E5:.5 D5:.25 B4:.5 A4:.75 -:1 "
    for bar in range(16):
        root, chord = grille[bar % 4]
        t = bar * 4
        notes = [midi(x) for x in chord.split()]
        for s in (0.5, 1.25, 1.75, 2.5, 3.25, 3.75):
            for i, m in enumerate(notes):
                p.add(rhodes(m, 0.14), t + s, 0.085, -0.5 + i / 3)
        if bar % 4 == 3 or bar >= 8:
            for s in (0, 0.75, 2.5):
                for i, m in enumerate(notes[:3]):
                    p.add(brass(m + 12, 0.13), t + s, 0.075, (-0.5, 0, 0.5)[i])
    for t0 in (16, 48):
        melodie(p, clarinette, accroche, t0, 0.17, 0.2)
        melodie(p, clarinette, accroche, t0 + 8, 0.17, 0.2)
    melodie(p, xylo, accroche, 48, 0.12, -0.5, 12)
    melodie(p, xylo, accroche, 56, 0.12, -0.5, 12)
    p.pomper(0.45)
    for bar in range(16):
        root = midi(grille[bar % 4][0])
        t = bar * 4
        vide = bar == 7
        for b in range(4):
            if not vide:
                p.add(k, t + b, 0.8)
                p.add(ho, t + b + 0.5, 0.3, 0.2)
                for s in (0, 0.25, 0.75):
                    p.add(h, t + b + s, 0.2, -0.2)
                if b % 2:
                    p.add(c, t + b, 0.42)
            for j, o in enumerate((0, 12, 0, 12)):
                p.add(bass(root + o, 0.11), t + b + j * 0.25, 0.34 if j % 2 == 0 else 0.24)
        if bar % 4 == 3:
            fill(p, t + 2, sn, k)
    p.add(montee(4 * p.beat), 28, 0.4)
    p.add(cymbale(), 32, 0.35)
    p.add(cymbale(), 0, 0.3)
    return p


def salon():
    """Bossa-funk original, 108 à la noire : on patiente en hochant la tête, et on s'entend encore parler."""
    p = Piste(108, 64, swing=0.1)
    grille = [("D2", "F3 A3 C4 E4"), ("G2", "F3 A3 B3 E4"), ("C2", "E3 G3 B3 D4"), ("A2", "G3 C#4 E4 F4")]
    k, s_, h, cl, co = kick(), snare(True), hat(), clap(), cloche()
    motifs = ["A4:.5 C5:.5 D5:.25 E5:.75 D5:.5 C5:.5 A4:1 ", "B4:.5 D5:.5 E5:.25 F5:.75 E5:.5 D5:.5 B4:1 ",
              "G4:.5 B4:.5 D5:.25 E5:.75 G5:.5 E5:.5 D5:1 ", "C#5:.5 E5:.5 G5:.25 F5:.75 E5:.5 C#5:.5 A4:1 "]
    for bar in range(16):
        root, chord = grille[bar % 4]
        t = bar * 4
        for s in (0, 1.5, 2.5, 3.5):
            for i, m in enumerate(chord.split()):
                p.add(rhodes(midi(m), 0.28), t + s, 0.085, -0.45 + i * 0.3)
        r = midi(root)
        for b, o in ((0, 0), (0.75, 0), (1.5, 7), (2, 12), (2.75, 10), (3.5, 7)):
            p.add(bass(r + o, 0.2), t + b, 0.34)
        for b in (0, 1.5, 2, 3.5):
            p.add(k, t + b, 0.5)
        for b in (1, 3):
            p.add(cl if bar >= 8 else s_, t + b, 0.26)
        for b in range(8):
            p.add(h, t + b * 0.5, 0.15 if b % 2 else 0.1, 0.25)
        for b in (0, 0.75, 1.5, 2.5, 3):
            if bar % 8 >= 4:
                p.add(co, t + b, 0.05, -0.55)
        if 4 <= bar < 8 or bar >= 12:
            melodie(p, clarinette if bar >= 12 else xylo, motifs[bar % 4], t, 0.13 if bar >= 12 else 0.17, 0.3)
    return p


def folie():
    """Electro-swing original, 128 à la noire : la musique des jeux trash. Contrebasse, clarinette et grosse caisse."""
    p = Piste(128, 64, swing=0.16)
    grille = ["A2/A4/C5/E5", "A2/A4/C5/E5", "D3/A4/D5/F5", "E3/G#4/B4/D5"]
    theme = ("E5:.5 A5:.5 C6:.5 B5:.5 A5:.5 E5:.5 -:1 E5:.5 A5:.5 C6:.5 E6:.5 D6:.5 C6:.5 -:1 "
             "D6:.5 C6:.5 A5:.5 F5:.5 D5:.5 F5:.5 A5:1 G#5:.5 B5:.5 E5:.5 D6:.5 C6:.5 B5:.5 A5:1 ")
    reponse = ("A5:.5 A5:.5 -:.5 G#5:.5 A5:1 -:1 A5:.5 A5:.5 -:.5 C6:.5 A5:1 -:1 "
               "F5:.5 A5:.5 D6:.5 C6:.5 A5:.5 F5:.5 D5:1 E5:.5 G#5:.5 B5:.5 G#5:.5 E5:1 -:1 ")
    k, c, h, ho, sn, co = kick(), clap(), hat(), hat(True), snare(), cloche()
    for i in range(4):
        t = i * 16
        melodie(p, clarinette, theme if i % 2 == 0 else reponse, t, 0.2 if i != 2 else 0.12, 0.15)
        if i in (1, 3):
            melodie(p, brass, reponse, t, 0.09, -0.4, -12)
        if i == 3:
            melodie(p, xylo, theme, t, 0.12, 0.55, 12)
    for bar in range(16):
        accord = [midi(x) for x in grille[bar % 4].split("/")]
        t = bar * 4
        for b in range(4):
            for i, m in enumerate(accord[1:]):
                p.add(piano(m - 12, 0.1), t + b + 0.5, 0.11, (-0.45, 0, 0.45)[i])
    p.pomper(0.5)
    marche = (0, 7, 12, 7)
    for bar in range(16):
        r = midi(grille[bar % 4].split("/")[0])
        t = bar * 4
        casse = bar in (8, 9)
        for b in range(4):
            p.add(pizz(r + marche[b], 0.4), t + b, 0.5)
            p.add(bass(r + marche[b], 0.3), t + b, 0.26)
            if casse:
                p.add(co, t + b, 0.1, 0.3)
                p.add(c, t + b + 0.5, 0.16)
                continue
            p.add(k, t + b, 0.82)
            p.add(ho, t + b + 0.5, 0.26, 0.25)
            p.add(h, t + b, 0.16, -0.25)
            if b % 2:
                p.add(c, t + b, 0.4)
                p.add(sn, t + b, 0.16)
        if bar in (3, 7, 11, 15):
            fill(p, t + 2, sn, k)
    p.add(montee(4 * p.beat), 36, 0.45)
    p.add(cymbale(), 40, 0.4)
    p.add(cymbale(), 0, 0.3)
    return p


def passe_bas(x, coupure):
    """Filtre doux en fréquence : la musique passe comme par un vieux haut-parleur. En boucle, donc sans raccord audible."""
    f = np.fft.rfftfreq(len(x), 1 / SR)
    return np.fft.irfft(np.fft.rfft(x) / np.sqrt(1 + (f / coupure) ** 6), len(x))


def bande(p: Piste, profondeur=0.0016):
    """Pleurage d'une vieille cassette : la hauteur flotte lentement. Les cycles tombent juste sur la boucle."""
    t = np.arange(p.n) / p.n
    d = profondeur * SR * (np.sin(2 * np.pi * 38 * t) + 0.35 * np.sin(2 * np.pi * 171 * t + 1))
    pos = np.arange(p.n) + d
    for nom in ("l", "r"):
        setattr(p, nom, np.interp(pos, np.arange(p.n), getattr(p, nom), period=p.n))


def flute(m, d=0.5):
    """Voix ronde et soufflée, presque une sinusoïde, avec un vibrato qui arrive tard."""
    n = int((d + 0.18) * SR)
    t = np.arange(n) / SR
    f = hz(m) * (1 + 0.005 * np.sin(2 * np.pi * 4.8 * t) * np.clip((t - 0.25) / 0.3, 0, 1))
    ph = 2 * np.pi * np.cumsum(f) / SR
    e = np.ones(n)
    i, o = int(0.05 * SR), int(0.18 * SR)
    e[:i] = np.linspace(0, 1, i)
    e[-o:] = np.linspace(1, 0, o)
    return (np.sin(ph) + 0.16 * np.sin(2 * ph) + 0.05 * np.sin(3 * ph)) * e * 0.8


def partie():
    """Lofi original, 78 à la noire : piano électrique, batterie feutrée, craquements de vinyle. On joue, on respire."""
    p = Piste(78, 128, swing=0.13)
    couplet = [("D2", "F3 A3 C4 E4"), ("G2", "F3 A3 B3 E4"), ("C2", "E3 G3 B3 D4"), ("A2", "G3 B3 C4 E4")]
    pont = [("F2", "E3 G3 A3 C4"), ("E2", "D3 G3 B3 D4"), ("D2", "F3 A3 C4 E4"), ("G2", "F3 A3 C4 D4")]
    grille = (couplet * 2 + pont * 2) * 2
    themes = ("A4:1 C5:.5 E5:1.5 D5:.5 C5:.5 B4:1.5 A4:.5 -:2 G4:1 B4:.5 D5:1.5 C5:.5 B4:.5 C5:2 -:2 ",
              "E5:1.5 D5:.5 C5:1 A4:1 B4:2 -:2 D5:1.5 C5:.5 B4:1 G4:1 A4:2.5 -:1.5 ",
              "C5:1 -:.5 A4:.5 G4:1 A4:1 B4:2 -:2 A4:1 -:.5 C5:.5 E5:1 D5:1 C5:.5 D5:.5 -:3 ")
    k, sn, h, ho = kick(), snare(True), hat(), hat(True)
    # Accords étalés, un peu en retard, jamais deux mesures pareilles.
    for bar, (_, accord) in enumerate(grille):
        t = bar * 4
        for depart, duree, gain in ((0, 1.7, 0.2), (2.63, 0.9, 0.14)) if bar % 2 == 0 else ((0, 1.2, 0.19), (1.63, 0.5, 0.11), (3, 0.8, 0.13)):
            for i, m in enumerate(accord.split()):
                p.add(rhodes(midi(m), duree * p.beat), t + depart + 0.03 * i, gain, -0.45 + i * 0.3)
    for debut, theme, inst, gain, octave in ((16, 0, rhodes, 0.2, 12), (32, 2, flute, 0.19, 0), (48, 2, rhodes, 0.18, 12),
                                             (64, 1, flute, 0.19, 0), (80, 0, flute, 0.19, 0), (96, 2, rhodes, 0.18, 12)):
        melodie(p, inst, themes[theme], debut, gain, 0.2, octave)
        # L'écho d'une croche, dans l'autre oreille.
        melodie(p, inst, themes[theme], debut + 0.75, gain * 0.3, -0.5, octave)
    p.pomper(0.22, 0.3)
    for bar, (fond, _) in enumerate(grille):
        t = bar * 4
        r = midi(fond)
        for depart, o, duree in ((0, 0, 1.2), (1.75, 7, 0.3), (2.5, 12, 0.6)) if bar % 2 == 0 else ((0, 0, 1.4), (2.5, 0, 0.5), (3.5, 7, 0.3)):
            p.add(bass(r + 12 + o if r < 42 else r + o, duree * p.beat), t + depart, 0.2)
        # La batterie se tait au début de chaque pont : on reprend son souffle.
        if bar in (0, 16, 17):
            continue
        for depart, g in ((0, 0.44), (2.5, 0.34)) if bar % 2 == 0 else ((0, 0.44), (1.75, 0.24), (2.5, 0.34)):
            p.add(k, t + depart, g)
        for depart in (1, 3):
            p.add(sn, t + depart + 0.03, 0.62, 0.05)
        for i in range(8):
            p.add(h, t + i * 0.5, (0.2 if i % 2 else 0.32) * rng.uniform(0.7, 1.1), 0.25)
        if bar % 4 == 3:
            p.add(ho, t + 3.5, 0.12, 0.25)
    bande(p)
    p.l, p.r = passe_bas(p.l, 4600), passe_bas(p.r, 4600)
    # Poussière sur le disque : un souffle, et des craquements au hasard.
    niveau = np.sqrt(np.mean(p.l**2 + p.r**2) / 2)
    souffle = passe_bas(rng.normal(0, 1, p.n), 5200)
    p.l += souffle * niveau * 0.018
    p.r += np.roll(souffle, 2411) * niveau * 0.018
    for _ in range(int(p.n / SR * 5)):
        n = int(rng.uniform(0.0008, 0.003) * SR)
        i = int(rng.integers(0, p.n - n))
        c = rng.normal(0, 1, n) * np.linspace(1, 0, n) * niveau * rng.uniform(0.1, 0.55)
        g = rng.uniform(0.3, 1)
        p.l[i:i + n] += c * g
        p.r[i:i + n] += c * (1.3 - g)
    return p



def action():
    """Lofi qui court, 118 à la noire : mêmes couleurs que la musique de partie, avec grosse caisse, claps et basse funk."""
    p = Piste(118, 128, swing=0.08)
    a = [("D2", "F3 A3 C4 E4"), ("G2", "F3 A3 B3 E4"), ("C2", "E3 G3 B3 D4"), ("A2", "G3 B3 C4 E4")]
    b = [("F2", "E3 A3 C4 G4"), ("G2", "F3 B3 D4 A4"), ("E2", "D3 G3 B3 F4"), ("A2", "G3 C4 E4 B4")]
    grille = (a * 2 + b * 2) * 2
    accroche = ("A4:.5 C5:.5 D5:.25 E5:.75 -:.5 E5:.5 D5:.5 C5:.5 D5:.5 B4:.5 G4:.5 A4:1 -:1.5 "
                "G4:.5 B4:.5 C5:.25 D5:.75 -:.5 D5:.5 E5:.5 G5:.5 E5:1 D5:.5 C5:.5 A4:1 -:1 ")
    reponse = ("C5:.75 C5:.25 A4:.5 C5:.5 E5:1 -:1 D5:.75 D5:.25 B4:.5 D5:.5 G5:1 -:1 "
               "E5:.75 D5:.25 B4:.5 G4:.5 B4:1 -:1 C5:.5 E5:.5 G5:.5 E5:.5 A5:1 -:1 ")
    k, c, sn, h, ho, co = kick(), clap(), snare(), hat(), hat(True), cloche()
    for bar, (_, accord) in enumerate(grille):
        t = bar * 4
        notes = [midi(x) for x in accord.split()]
        for depart, duree, g in ((0, 0.3, 0.17), (0.75, 0.14, 0.13), (1.5, 0.3, 0.15), (2.75, 0.14, 0.13), (3.5, 0.25, 0.14)):
            for i, m in enumerate(notes):
                p.add(rhodes(m, duree * p.beat) if duree > 0.2 else pizz(m, 0.2), t + depart, g, -0.45 + i * 0.3)
    for debut, theme, inst, gain, octave in ((16, accroche, rhodes, 0.2, 12), (32, reponse, flute, 0.18, 0),
                                             (48, reponse, flute, 0.18, 0), (80, accroche, flute, 0.19, 0),
                                             (96, reponse, rhodes, 0.19, 12), (112, reponse, flute, 0.19, 0)):
        melodie(p, inst, theme, debut, gain, 0.15, octave)
        melodie(p, inst, theme, debut + 0.75, gain * 0.28, -0.5, octave)
    for debut in (48, 80, 112):
        melodie(p, xylo, reponse if debut != 80 else accroche, debut, 0.12, -0.4, 12)
    p.pomper(0.42)
    for bar, (fond, _) in enumerate(grille):
        t = bar * 4
        r = midi(fond)
        r += 12 if r < 42 else 0
        for depart, o, duree in ((0, 0, 0.4), (0.75, 0, 0.18), (1.5, 12, 0.18), (1.75, 7, 0.18), (2.5, 0, 0.3), (3.25, 10, 0.18), (3.5, 12, 0.3)):
            p.add(bass(r + o, duree * p.beat), t + depart, 0.27)
        # Une mesure suspendue à mi-parcours, puis tout repart.
        if bar == 15:
            for b_ in range(4):
                p.add(c, t + b_, 0.3)
            continue
        for b_ in range(4):
            p.add(k, t + b_, 0.62)
            p.add(ho, t + b_ + 0.5, 0.3, 0.2)
            p.add(h, t + b_ + 0.25, 0.2, -0.25)
            p.add(h, t + b_ + 0.75, 0.24, -0.25)
            if b_ % 2:
                p.add(c, t + b_, 0.42)
                p.add(sn, t + b_, 0.18)
        if bar >= 16:
            for depart in (0.5, 1.25, 2.5, 3.25):
                p.add(co, t + depart, 0.06, -0.55)
        if bar % 8 == 7:
            fill(p, t + 2, sn, k)
    p.add(montee(4 * p.beat), 60, 0.35)
    p.add(cymbale(), 64, 0.35)
    p.add(cymbale(), 0, 0.25)
    bande(p, 0.0007)
    p.l, p.r = passe_bas(p.l, 7500), passe_bas(p.r, 7500)
    return p


def macabre():
    """La Marche funèbre de Chopin, en fanfare de squelettes : bien trop joyeuse pour l'occasion."""
    p = Piste(126, 64, swing=0.14)
    a = "Bb4:1 Bb4:.75 Bb4:.25 Bb4:1 Db5:.75 C5:.25 C5:.75 Bb4:.25 Bb4:.75 A4:.25 Bb4:2 "
    b = "Bb4:1 Bb4:.75 Bb4:.25 Bb4:1 Db5:.75 C5:.25 C5:.75 Bb4:.25 Bb4:.75 A4:.25 Bb4:1 F5:1 "
    c = "Db5:1 Db5:.75 Db5:.25 Db5:1 F5:.75 Eb5:.25 Eb5:.75 Db5:.25 Db5:.75 C5:.25 Db5:2 "
    s_, k, h = snare(True), kick(), hat()
    ordre = [a, b, a, c, a, b, c, a]
    for i, phrase in enumerate(ordre):
        t = i * 8
        melodie(p, xylo, phrase, t, 0.34, 0.15, 12)
        if i >= 2:
            melodie(p, brass, phrase, t, 0.085, -0.45, -12)
        if i >= 4:
            melodie(p, xylo, phrase, t, 0.14, 0.6, 15 if phrase != c else 12)
        chords = ["Bb2/F4/Bb4/Db5", "Gb2/Gb4/Bb4/Db5"] if phrase != c else ["Db3/F4/Ab4/Db5", "Ab2/Eb4/Gb4/C5"]
        pompe(p, chords, t, 4, gain=(0.42, 0.075))
        for b_ in range(8):
            p.add(s_, t + b_ + (0.5 if b_ % 4 == 3 else 0), 0.3 if b_ % 2 else 0.12)
            p.add(h, t + b_ + 0.5, 0.12, 0.3)
            if b_ % 2 == 0:
                p.add(k, t + b_, 0.45)
    return p


def cartes():
    """The Entertainer (Joplin) : le piano du saloon, pour les jeux de cartes."""
    p = Piste(104, 64)
    a = ("D4:.25 D#4:.25 E4:.25 C5:.5 E4:.25 C5:.5 E4:.25 C5:1.5 "
         "C5:.25 D5:.25 D#5:.25 E5:.25 C5:.25 D5:.25 E5:.5 B4:.25 D5:.5 C5:1.5 ")
    b = ("D4:.25 D#4:.25 E4:.25 C5:.5 E4:.25 C5:.5 E4:.25 C5:1.5 "
         "A4:.25 G4:.25 F#4:.25 A4:.25 C5:.25 E5:.5 D5:.25 C5:.25 A4:.25 D5:1.5 ")
    s_ = snare(True)
    for i in range(8):
        t = i * 8
        melodie(p, piano, a if i % 2 == 0 else b, t - 0.5, 0.3, 0.1)
        melodie(p, piano, a if i % 2 == 0 else b, t - 0.5, 0.13, -0.2, 12)
        chords = (["C3/E4/G4/C5", "F3/F4/A4/C5", "C3/E4/G4/C5", "G2/F4/G4/B4"] if i % 2 == 0
                  else ["C3/E4/G4/C5", "F3/F4/A4/C5", "D3/F#4/A4/C5", "G2/F4/G4/B4"])
        pompe(p, chords, t, 2, gain=(0.34, 0.1))
        if i >= 4:
            for b_ in range(8):
                p.add(s_, t + b_ + 0.5, 0.14, 0.3)
    return p


def fin():
    """Disco-house original, 130 à la noire, en majeur : le podium. Cuivres, claps, basse qui saute, et on lève les bras."""
    p = Piste(130, 128)
    grille = [("F2", "F3 A3 C4 E4"), ("G2", "G3 B3 D4 E4"), ("A2", "A3 C4 E4 G4"), ("C3", "G3 C4 E4 G4")]
    k, c, h, ho, sn, co = kick(), clap(), hat(), hat(True), snare(), cloche()
    crochet = ("C5:.75 C5:.25 E5:.5 G5:.5 A5:.75 G5:.25 E5:.5 G5:.5 B5:.75 A5:.25 G5:.5 E5:.5 D5:.5 E5:.5 G5:1 "
               "C6:.75 C6:.25 B5:.5 A5:.5 G5:.5 A5:.25 G5:.25 E5:1 G5:.5 E5:.5 D5:.5 E5:.25 D5:.25 C5:1.5 -:.5 ")
    chant = ("E5:1.5 F5:.5 G5:1 A5:1 G5:1.5 E5:.5 D5:1 G5:1 A5:1.5 G5:.5 E5:1 C5:1 D5:.5 E5:.5 D5:.5 C5:.5 E5:2 ")
    for bar in range(32):
        root, chord = grille[bar % 4]
        t = bar * 4
        notes = [midi(x) for x in chord.split()]
        # Piano house, à contretemps.
        for s in (0, 0.75, 1.5, 2.5, 3.25):
            for i, m in enumerate(notes):
                p.add(piano(m, 0.16), t + s, 0.12, -0.5 + i / 3)
        # Coups de cuivres.
        if bar % 8 >= 4 or bar >= 24:
            for s in (0, 1.5, 3.25):
                for i, m in enumerate(notes[1:]):
                    p.add(brass(m + 12, 0.16), t + s, 0.075, (-0.6, 0, 0.6)[i])
    for t0 in (0, 16, 64, 96, 112):
        melodie(p, brass, crochet, t0, 0.17, -0.15)
        melodie(p, xylo, crochet, t0, 0.17, 0.35, 12)
    for t0 in (32, 48, 80):
        melodie(p, clarinette, chant, t0, 0.19, 0.15)
        melodie(p, brass, chant, t0, 0.07, -0.3, 12)
    p.pomper(0.5)
    for bar in range(32):
        r = midi(grille[bar % 4][0])
        t = bar * 4
        pause = bar in (15, 23)
        for b in range(4):
            if not pause:
                p.add(k, t + b, 0.9)
                p.add(ho, t + b + 0.5, 0.34, 0.2)
                p.add(h, t + b + 0.25, 0.18, -0.25)
                p.add(h, t + b + 0.75, 0.2, -0.25)
                if b % 2:
                    p.add(c, t + b, 0.5)
                    p.add(sn, t + b, 0.2)
            # Basse en octaves : c'est elle qui fait sauter.
            for j, o in enumerate((0, 12)):
                p.add(bass(r + o, 0.17), t + b + j * 0.5, 0.42 if j == 0 else 0.34)
            if bar >= 16:
                p.add(co, t + b + 0.5, 0.07, -0.55)
        if bar % 8 == 7:
            fill(p, t + 2, sn, k)
    for t0 in (60, 92, 124):
        p.add(montee(4 * p.beat), t0, 0.32)
    for t0 in (0, 32, 64, 96):
        p.add(cymbale(), t0, 0.4)
    return p


def reverb(x: np.ndarray) -> np.ndarray:
    """Petite salle : quelques échos amortis, qui bouclent aussi."""
    y = x.copy()
    for d, g in ((0.023, 0.16), (0.041, 0.12), (0.067, 0.09), (0.103, 0.06)):
        y += g * np.roll(x, int(d * SR))
    return y


def ecrire(nom: str, p: Piste) -> None:
    s = np.stack([reverb(p.l), reverb(np.roll(p.r, 60))], axis=1)
    s = np.tanh(s / np.percentile(np.abs(s), 99.7) * 0.8)
    s *= 0.8 / np.abs(s).max()
    with tempfile.NamedTemporaryFile(suffix=".wav") as tmp:
        with wave.open(tmp.name, "wb") as w:
            w.setnchannels(2)
            w.setsampwidth(2)
            w.setframerate(SR)
            w.writeframes((s * 32767).astype("<i2").tobytes())
        out = OUT / f"musique-{nom}.mp3"
        subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", tmp.name, "-codec:a", "libmp3lame", "-b:a", "112k",
                        "-map_metadata", "-1", str(out)], check=True)
    print(f"{out.name} : {len(s) / SR:.1f} s, {out.stat().st_size // 1024} Ko, RMS {np.sqrt((s**2).mean()):.3f}")


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    seules = set(sys.argv[2:])
    for nom, f in (("accueil", accueil), ("salon", salon), ("partie", partie), ("action", action), ("macabre", macabre), ("folie", folie),
                   ("cartes", cartes), ("fin", fin)):
        if not seules or nom in seules:
            ecrire(nom, f())
