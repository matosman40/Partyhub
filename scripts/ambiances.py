#!/usr/bin/env python3
"""Fabrique les fonds sonores du Doublage sauvage (packages/web/public/sons/ambiance-*.mp3).

Tout est synthétisé avec les instruments de musiques.py. Les mélodies citées sont du domaine public (Bach vers 1705,
Fučík 1897, Villoldo 1903) ; les autres sont originales. Usage : python3 scripts/ambiances.py
"""
import subprocess
import sys
import tempfile
import wave
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).parent))
sys.argv = sys.argv[:1]
from musiques import (SR, Piste, bass, brass, clap, clarinette, env, hat, hz, kick, melodie, midi, osc, piano, pizz,
                      pompe, reverb, rhodes, rng, snare, xylo)

OUT = Path(__file__).parent.parent / "packages/web/public/sons"


def nappe(m, d=2.0):
    """Cordes tenues, un peu désaccordées."""
    n = int((d + 0.5) * SR)
    s = sum(osc(hz(m) * k, n, [(h, 1 / h**1.4) for h in range(1, 8)]) for k in (0.996, 1, 1.004))
    a = np.minimum(1, np.arange(n) / (0.35 * SR)) * np.minimum(1, (n - np.arange(n)) / (0.45 * SR))
    return s * a * 0.3


def orgue(m, d=1.0):
    n = int((d + 0.15) * SR)
    s = osc(hz(m), n, [(0.5, 0.5), (1, 1), (2, 0.7), (3, 0.4), (4, 0.45), (6, 0.2), (8, 0.2)])
    e = np.minimum(1, np.arange(n) / (0.02 * SR)) * np.minimum(1, (n - np.arange(n)) / (0.12 * SR))
    return s * e * 0.3


def sax(m, d=0.8):
    n = int((d + 0.12) * SR)
    t = np.arange(n) / SR
    f = hz(m) * (1 - 0.06 * np.exp(-t / 0.06)) * (1 + 0.009 * np.sin(2 * np.pi * 5 * t) * np.minimum(1, t / 0.35))
    ph = 2 * np.pi * np.cumsum(f) / SR
    s = sum(a * np.sin(k * ph) for k, a in ((1, 1), (2, 0.65), (3, 0.5), (4, 0.3), (5, 0.18), (6, 0.1)))
    s = s + rng.normal(0, 0.05, n)
    e = np.minimum(1, np.arange(n) / (0.05 * SR)) * np.minimum(1, (n - np.arange(n)) / (0.1 * SR))
    return s * e * 0.42


def theremine(m, d=1.0):
    n = int((d + 0.2) * SR)
    t = np.arange(n) / SR
    f = hz(m) * (1 + 0.02 * np.sin(2 * np.pi * 6 * t)) * (1 - 0.12 * np.exp(-t / 0.12))
    ph = 2 * np.pi * np.cumsum(f) / SR
    e = np.minimum(1, np.arange(n) / (0.08 * SR)) * np.minimum(1, (n - np.arange(n)) / (0.18 * SR))
    return (np.sin(ph) + 0.18 * np.sin(2 * ph)) * e * 0.6


def sifflet(m, d=0.5):
    n = int((d + 0.08) * SR)
    t = np.arange(n) / SR
    ph = 2 * np.pi * np.cumsum(hz(m) * (1 + 0.008 * np.sin(2 * np.pi * 5.5 * t))) / SR
    e = np.minimum(1, np.arange(n) / (0.03 * SR)) * np.minimum(1, (n - np.arange(n)) / (0.07 * SR))
    return (np.sin(ph) + rng.normal(0, 0.03, n)) * e * 0.6


def accords(p, suite, inst, d, gain, t0=0.0):
    for i, a in enumerate(suite):
        for j, x in enumerate(a.split("/")):
            p.add(inst(midi(x), d * p.beat), t0 + i * d, gain, (-0.5, 0.1, 0.5, -0.1)[j % 4])


def suspense():
    p = Piste(84, 32)
    for t in range(0, 32, 4):
        accords(p, [("D3/F3/A3" if t % 8 == 0 else "C#3/F3/G#3")], nappe, 4, 0.16, t)
    for t in range(64):
        p.add(pizz(midi(("D2", "D2", "Eb2", "D2", "F2", "Eb2", "D2", "C#2")[t % 8])), t / 2, 0.34, -0.2)
    melodie(p, xylo, "-:6 A5:.5 G#5:.5 F5:1 -:6 D5:.5 Eb5:.5 A5:1 " * 2, 0, 0.16, 0.4)
    return p


def slow():
    p = Piste(66, 32, swing=0.12)
    s_, k, h = snare(True), kick(), hat()
    suite = ["D3/F4/A4/C5/E5", "G2/F4/B4/D5/E5", "C3/E4/G4/B4/D5", "A2/G4/C#5/E5/Bb4"]
    for i in range(8):
        a = suite[i % 4].split("/")
        for x in a[1:]:
            p.add(rhodes(midi(x), 3.2), i * 4, 0.1, 0.3)
        p.add(bass(midi(a[0]), 1.6), i * 4, 0.5)
        p.add(bass(midi(a[0]) + 7, 0.8), i * 4 + 2.5, 0.36)
        for b in range(4):
            p.add(k if b % 2 == 0 else s_, i * 4 + b, 0.34)
            p.add(h, i * 4 + b + 0.5, 0.12, 0.4)
    melodie(p, sax, "-:.5 A4:.5 C5:.5 E5:1.5 D5:.5 C5:.5 B4:2.5 -:.5 A4:.5 G4:.5 "
                    "E5:1 D5:.5 B4:.5 G4:2 -:.5 A4:.5 Bb4:.5 C#5:.5 E5:2 "
                    "-:.5 F5:1 E5:.5 D5:.5 C5:1.5 B4:1 D5:1 F5:.5 E5:1.5 "
                    "D5:.5 C5:.5 B4:.5 G4:1 E4:1.5 -:.5 G4:.5 A4:3", 0, 0.26, -0.15)
    return p


def western():
    p = Piste(96, 32)
    k, c = kick(), clap()
    suite = ["A2/E3/A3/C4", "A2/E3/A3/C4", "F2/C3/F3/A3", "G2/D3/G3/B3", "A2/E3/A3/C4", "D3/A3/D4/F4", "E2/B2/E3/G#3",
             "A2/E3/A3/C4"]
    for i, a in enumerate(suite):
        n = a.split("/")
        for b in range(4):
            p.add(pizz(midi(n[0 if b % 2 == 0 else 1])), i * 4 + b, 0.4, -0.3)
            for d in (0.5, 0.75):
                p.add(pizz(midi(n[2]) + 12), i * 4 + b + d, 0.15, 0.3)
                p.add(pizz(midi(n[3]) + 12), i * 4 + b + d, 0.15, 0.3)
        p.add(k, i * 4, 0.4)
        p.add(c, i * 4 + 3, 0.12, 0.5)
    melodie(p, sifflet, "A5:.25 D6:.25 A5:.25 D6:.25 A5:3 -:3 F5:1 G5:1 A5:2 C6:1 B5:1 G5:2 "
                        "A5:.25 D6:.25 A5:.25 D6:.25 A5:3 D6:1 C6:1 A5:2 G#5:2 B5:2 A5:3 -:1", 0, 0.24, 0.1)
    return p


def orgue_hante():
    """Toccata et fugue en ré mineur de Bach, dans un château mal isolé."""
    p = Piste(76, 32)
    t = melodie(p, orgue, "A5:.25 G5:.25 A5:1.5 -:.5 G5:.25 F5:.25 E5:.25 D5:.25 C#5:.5 D5:2 "
                          "A4:.25 G4:.25 A4:1.5 -:.5 E4:.5 F4:.5 C#4:.5 D4:2.5", 0, 0.42)
    accords(p, ["D2/D3/F3/A3", "C#3/E3/G3/Bb3", "D3/F3/A3/D4"], orgue, 3, 0.22, t)
    melodie(p, orgue, "D5:.5 E5:.5 F5:.5 G5:.5 A5:1 F5:1 Bb5:1 G5:1 E5:1 C#5:1 D5:.5 F5:.5 A5:.5 D6:.5 C#6:2", 21, 0.26)
    for i in range(16):
        p.add(orgue(midi("D2"), 1.8 * p.beat), i * 2, 0.13)
    return p


def ascenseur():
    p = Piste(126, 32)
    r, h = snare(True), hat()
    suite = ["F2/A3/C4/E4", "D2/F3/A3/C4", "G2/Bb3/D4/F4", "C2/Bb3/E4/G4"] * 2
    for i, a in enumerate(suite):
        n = a.split("/")
        p.add(bass(midi(n[0]) + 12, 0.6), i * 4, 0.42)
        p.add(bass(midi(n[0]) + 19, 0.5), i * 4 + 1.5, 0.32)
        p.add(bass(midi(n[0]) + 12, 0.5), i * 4 + 2, 0.36)
        p.add(bass(midi(n[0]) + 19, 0.5), i * 4 + 3.5, 0.32)
        for d in (0, 1.5, 3, 3.5):
            for x in n[1:]:
                p.add(rhodes(midi(x), 0.35), i * 4 + d, 0.1, -0.3)
        for b in range(8):
            p.add(h, i * 4 + b / 2, 0.1, 0.4)
        for d in (0, 1.5, 3):
            p.add(r, i * 4 + d, 0.12, 0.2)
    melodie(p, clarinette, "C5:1.5 A4:.5 E5:1 D5:1 C5:1.5 A4:.5 F4:2 D5:1.5 Bb4:.5 F5:1 D5:1 E5:3 -:1 "
                           "A5:1.5 G5:.5 E5:1 C5:1 D5:1.5 C5:.5 A4:2 Bb4:1 D5:1 F5:1 A5:1 G5:2 E5:1 -:1", 0, 0.2, 0.2)
    return p


def tango():
    """El choclo (Villoldo), pour une rupture en talons."""
    p = Piste(116, 32)
    s_, k = snare(True), kick()
    for i, a in enumerate(["D3/F4/A4", "D3/F4/A4", "A2/E4/G4", "A2/E4/G4", "A2/E4/G4", "A2/C#4/G4", "D3/F4/A4", "D3/F4/A4"]):
        n = a.split("/")
        for b, g in ((0, 0.5), (1.5, 0.34), (2, 0.42), (3, 0.42)):
            p.add(bass(midi(n[0]), 0.4), i * 4 + b, g)
            for x in n[1:]:
                p.add(piano(midi(x), 0.15), i * 4 + b, 0.15, 0.3)
            p.add(k if b in (0, 2) else s_, i * 4 + b, 0.28)
    melodie(p, clarinette, "A4:.5 D5:.5 F5:.5 A5:.5 G#5:.5 A5:.5 F5:1 E5:.5 D5:.5 F5:.5 A5:.5 D5:2 "
                           "E5:.5 G5:.5 Bb5:.5 C#6:.5 A5:1 G5:1 F5:.5 E5:.5 G5:.5 Bb5:.5 E5:2 "
                           "A5:.5 G#5:.5 A5:.5 Bb5:.5 A5:1 G5:1 F5:.5 E5:.5 D5:.5 C#5:.5 E5:2 "
                           "D5:.5 F5:.5 A5:.5 D6:.5 C#6:.5 D6:.5 A5:1 D5:2 -:2", 0, 0.24, -0.2)
    return p


def espion():
    p = Piste(132, 32)
    s_, k, h = snare(), kick(), hat()
    for i in range(8):
        n = ("E2", "G2", "A2", "Bb2") if i % 4 < 3 else ("C3", "B2", "A2", "G2")
        for b in range(4):
            p.add(bass(midi(n[b]), 0.35), i * 4 + b, 0.5)
            p.add(h, i * 4 + b + 0.5, 0.18, 0.4)
        p.add(k, i * 4, 0.5)
        p.add(s_, i * 4 + 1, 0.2)
        p.add(k, i * 4 + 2.5, 0.36)
        p.add(s_, i * 4 + 3, 0.2)
    for t in (3.5, 11.5, 19.5, 27.5):
        for x in ("E4", "G4", "B4", "D5"):
            p.add(brass(midi(x), 0.3), t, 0.12, 0.3)
    melodie(p, clarinette, "-:4 E4:.5 G4:.5 Bb4:1 A4:.5 G4:.5 E4:1 -:4 B4:.5 D5:.5 F5:1 E5:2 "
                           "-:4 E5:.5 D5:.5 Bb4:1 B4:.5 G4:.5 E4:1 -:2 C5:1 B4:1 A4:.5 G4:.5 E4:3", 0, 0.22, -0.3)
    return p


def melo():
    p = Piste(62, 32)
    suite = ["A2/E3/C4/A4", "F2/C3/A3/F4", "D2/A2/F3/D4", "E2/B2/G#3/E4"] * 2
    for i, a in enumerate(suite):
        n = [midi(x) for x in a.split("/")]
        for b in range(8):
            p.add(piano(n[(0, 1, 2, 3, 2, 1, 2, 3)[b]], 0.6), i * 4 + b / 2, 0.24, -0.2)
        for x in n[1:]:
            p.add(nappe(x + 12, 4 * p.beat), i * 4, 0.08, 0.3)
    melodie(p, nappe, "E5:3 D5:.5 C5:.5 A4:4 F5:2 E5:1 D5:1 E5:4 A5:2 G5:1 E5:1 F5:2 C5:2 D5:2 F5:1 A5:1 G#5:4", 0, 0.3)
    return p


def martiens():
    p = Piste(100, 32)
    for i in range(8):
        accords(p, [("C3/Eb3/F#3" if i % 2 == 0 else "B2/D3/F3")], nappe, 4, 0.13, i * 4)
        for b in range(8):
            n = int(0.09 * SR)
            p.add(osc(700 + 240 * ((i * 8 + b) * 7 % 5), n, [(1, 1)]) * env(n, 0.002, 0.04), i * 4 + b / 2, 0.13,
                  (-1) ** b * 0.7)
    melodie(p, theremine, "C5:2 F#5:2 F5:1 Eb5:1 B4:2 D5:2 Ab5:2 G5:3 -:1 Eb5:2 A5:2 G#5:1 F5:1 C5:2 B4:2 F5:2 E5:4", 0,
            0.3)
    return p


def cirque():
    """L'Entrée des gladiateurs de Fučík : le nez rouge est fourni."""
    p = Piste(144, 32)
    s_, k = snare(), kick()
    a = ("C6:.5 B5:.25 Bb5:.25 B5:.5 Bb5:.25 A5:.25 Ab5:1 G5:.5 Gb5:.5 "
         "G5:.5 E5:.25 Eb5:.25 E5:.5 Eb5:.25 D5:.25 Db5:1 C5:.5 B4:.5 ")
    b = ("C5:.5 E5:.5 G5:.5 C6:.5 B5:.5 A5:.5 G5:.5 F5:.5 D5:.5 F5:.5 A5:.5 G5:.5 C5:1 -:1 ")
    for i in range(2):
        melodie(p, xylo, a + b, i * 16, 0.3, 0.2)
        melodie(p, clarinette, a + b, i * 16, 0.13, -0.3, -12)
        pompe(p, ["C3/E4/G4/C5", "C3/E4/G4/C5", "G2/D4/F4/B4", "C3/E4/G4/C5"], i * 16, 4)
    for t in range(32):
        p.add(k if t % 2 == 0 else s_, t, 0.3)
    return p


def ecrire(nom, p):
    s = reverb((p.l + p.r) / 2)
    s = np.tanh(s / np.percentile(np.abs(s), 99.7) * 0.8)
    s *= 0.8 / np.abs(s).max()
    with tempfile.NamedTemporaryFile(suffix=".wav") as tmp:
        with wave.open(tmp.name, "wb") as w:
            w.setnchannels(1)
            w.setsampwidth(2)
            w.setframerate(SR)
            w.writeframes((s * 32767).astype("<i2").tobytes())
        out = OUT / f"ambiance-{nom}.mp3"
        subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", tmp.name, "-codec:a", "libmp3lame", "-b:a", "80k",
                        "-map_metadata", "-1", str(out)], check=True)
    print(f"{out.name} : {len(s) / SR:.1f} s, {out.stat().st_size // 1024} Ko, RMS {np.sqrt((s**2).mean()):.3f}")


for nom, f in (("suspense", suspense), ("slow", slow), ("western", western), ("orgue", orgue_hante),
               ("ascenseur", ascenseur), ("tango", tango), ("espion", espion), ("melo", melo), ("martiens", martiens),
               ("cirque", cirque)):
    ecrire(nom, f())
