#!/usr/bin/env python3
"""Fabrique les musiques d'ambiance de PartyHub (packages/web/public/sons/musique-*.mp3).

Tout est synthétisé ici : aucun enregistrement extérieur. Les mélodies citées sont du domaine public
(Offenbach 1858, Grieg 1875, Chopin 1839, Joplin 1902) ; les autres sont des grilles d'accords originales.
Il faut numpy et ffmpeg. Le résultat est toujours le même (graine fixe).

Usage : python3 scripts/musiques.py [dossier de sortie]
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
    """Disco original, 118 à la noire : l'énergie d'une soirée qui commence."""
    p = Piste(118, 64)
    grille = [("A2", "C4 E4 G4 B4"), ("D2", "C4 F#4 A4 E5"), ("G2", "B3 D4 F#4 A4"), ("C3", "B3 E4 G4 D5")]
    k, c, h, ho = kick(), clap(), hat(), hat(True)
    for bar in range(16):
        root, chord = grille[bar % 4]
        t = bar * 4
        notes = [midi(x) for x in chord.split()]
        for b in range(4):
            p.add(k, t + b, 0.75)
            p.add(ho, t + b + 0.5, 0.28, 0.2)
            for s in (0, 0.25, 0.75):
                p.add(h, t + b + s, 0.2, -0.2)
            if b % 2:
                p.add(c, t + b, 0.4)
            m = midi(root)
            for j, o in enumerate((0, 12, 0, 12)):
                p.add(bass(m + o, 0.11), t + b + j * 0.25, 0.32 if j % 2 == 0 else 0.22)
        for s in (0.5, 1.25, 2.5, 3.25):
            for i, m in enumerate(notes):
                p.add(rhodes(m, 0.18), t + s, 0.085, -0.5 + i / 3)
        if bar % 8 >= 4:
            motif = [0, 2, 3, 2, 1, 2, 3, 1]
            for j, i in enumerate(motif):
                p.add(pizz(notes[i] + 12), t + j * 0.5, 0.17, 0.45 * (-1) ** j)
    return p


def salon():
    """Lounge original, 92 à la noire : on patiente en parlant, sans se faire couvrir."""
    p = Piste(92, 64, swing=0.12)
    grille = [("D2", "F3 A3 C4 E4"), ("G2", "F3 A3 B3 E4"), ("C2", "E3 G3 B3 D4"), ("A2", "G3 C#4 E4 F4")]
    k, s_, h = kick(), snare(True), hat()
    penta = [midi(x) for x in ("D5", "E5", "G5", "A5", "C6", "A4")]
    for bar in range(16):
        root, chord = grille[bar % 4]
        t = bar * 4
        for m in chord.split():
            p.add(rhodes(midi(m), 1.6), t, 0.12, rng.uniform(-0.4, 0.4))
            p.add(rhodes(midi(m), 0.5), t + 2.5, 0.08, rng.uniform(-0.4, 0.4))
        r = midi(root)
        for b, o in ((0, 0), (1.5, 7), (2, 12), (3, 7)):
            p.add(bass(r + o, 0.35), t + b, 0.34)
        for b in (0, 2.5):
            p.add(k, t + b, 0.5)
        for b in (1, 3):
            p.add(s_, t + b, 0.35)
        for b in range(8):
            p.add(h, t + b * 0.5, 0.13, 0.25)
        if bar % 4 != 3:
            for b in (0.5, 1, 2, 3.5):
                if rng.random() < 0.7:
                    p.add(xylo(int(rng.choice(penta)), 0.5), t + b, 0.1, rng.uniform(-0.5, 0.5))
    return p


def partie():
    """Dans l'antre du roi de la montagne (Grieg) : ça commence à pas de loup, puis ça s'emballe."""
    p = Piste(138, 64)
    a = ("A3:.5 B3:.5 C4:.5 D4:.5 E4:.5 C4:.5 E4:1 D#4:.5 B3:.5 D#4:1 D4:.5 Bb3:.5 D4:1 "
         "A3:.5 B3:.5 C4:.5 D4:.5 E4:.5 C4:.5 E4:.5 A4:.5 G4:.5 E4:.5 C4:.5 E4:.5 G4:2 ")
    k, c, h, s_ = kick(), clap(), hat(), snare()
    for tour in range(4):
        t = tour * 16
        up = 12 if tour in (1, 3) else 0
        melodie(p, pizz, a, t, 0.4, -0.15, up)
        if tour >= 2:
            melodie(p, xylo, a, t, 0.22, 0.4, 12)
        if tour == 3:
            melodie(p, brass, a, t, 0.1, -0.4, 0)
        for bar, (r, ch) in enumerate((("A2", "C4 E4"), ("B2", "D#4 F#4"), ("A2", "C4 E4"), ("C3", "E4 G4"))):
            for b in range(4):
                m = midi(r) if b % 2 == 0 else midi(r) - 5
                if b % 2 == 0:
                    p.add(tuba(m), t + bar * 4 + b, 0.38)
                else:
                    for x in ch.split():
                        p.add(pizz(midi(x)), t + bar * 4 + b, 0.14, 0.3)
                if tour >= 1:
                    p.add(h, t + bar * 4 + b + 0.5, 0.18, 0.2)
                if tour >= 2:
                    p.add(k, t + bar * 4 + b, 0.5)
                    if b % 2:
                        p.add(c if tour == 3 else s_, t + bar * 4 + b, 0.28)
    return p


def macabre():
    """La Marche funèbre de Chopin, en fanfare de squelettes : bien trop joyeuse pour l'occasion."""
    p = Piste(116, 64, swing=0.14)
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
    p = Piste(96, 64)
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
    """Le Galop infernal d'Offenbach (le French cancan) : le podium."""
    p = Piste(156, 64)
    a = ("C4:2 D4:.5 F4:.5 E4:.5 D4:.5 G4:1 G4:1 G4:.5 A4:.5 E4:.5 F4:.5 D4:1 D4:1 D4:.5 F4:.5 E4:.5 D4:.5 "
         "C4:.5 C5:.5 B4:.5 A4:.5 G4:.5 F4:.5 E4:.5 D4:.5 ")
    k, c, h = kick(), clap(), hat()
    for i in range(4):
        t = i * 16
        melodie(p, brass, a, t, 0.15, -0.2, 12)
        melodie(p, xylo, a, t, 0.26, 0.3, 12 if i % 2 == 0 else 24)
        pompe(p, ["C3/E4/G4/C5", "G2/D4/F4/B4", "G2/D4/F4/B4", "C3/E4/G4/C5"], t, 4, gain=(0.42, 0.1))
        for b in range(16):
            p.add(k, t + b, 0.45)
            p.add(h, t + b + 0.5, 0.2, 0.2)
            if b % 2:
                p.add(c, t + b, 0.24)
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
    for nom, f in (("accueil", accueil), ("salon", salon), ("partie", partie), ("macabre", macabre),
                   ("cartes", cartes), ("fin", fin)):
        ecrire(nom, f())
