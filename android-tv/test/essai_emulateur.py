#!/usr/bin/env python3
"""Essai de l'APK sur un émulateur Android TV, à la télécommande seulement.

Le serveur PartyHub répond en HTTPS (certificat local de Caddy) sur la machine hôte, que l'émulateur voit en 10.0.2.2.
Le test vérifie : serveur trouvé tout seul, certificat accepté, salle créée, QR code lisible sur la capture de la TV,
téléphones entrés par l'adresse du QR code, partie lancée depuis la télécommande.

Usage : essai_emulateur.py <apk> <dossier des captures>
"""
import re
import subprocess
import sys
import time
from pathlib import Path

from playwright.sync_api import sync_playwright

APK, OUT = sys.argv[1], Path(sys.argv[2])
OUT.mkdir(parents=True, exist_ok=True)
PACKAGE = "fr.matosman40.partyhub.tv"
step = 0


def adb(*args: str, binary: bool = False):
    result = subprocess.run(["adb", *args], capture_output=True, timeout=120)
    return result.stdout if binary else result.stdout.decode(errors="replace")


def shot(name: str) -> Path:
    global step
    step += 1
    path = OUT / f"{step:02d}-{name}.png"
    path.write_bytes(adb("exec-out", "screencap", "-p", binary=True))
    print("capture", path.name, flush=True)
    return path


def key(*names: str, wait: float = 1.0) -> None:
    for name in names:
        adb("shell", "input", "keyevent", f"KEYCODE_{name}")
        time.sleep(wait)


def check_alive() -> None:
    """L'application est toujours au premier plan ; sinon, sa trace d'erreur est affichée."""
    if PACKAGE in adb("shell", "dumpsys activity activities | grep -E 'ResumedActivity'"):
        return
    print(adb("logcat", "-d", "-b", "crash")[-6000:])
    lines = adb("logcat", "-d", "-b", "all").splitlines()
    wanted = re.compile(r"partyhub|Killing|lowmemorykiller|lmkd|am_kill|am_proc_died|Force stopping|FATAL|DEBUG +:", re.I)
    print("\n".join(line[:260] for line in lines if wanted.search(line))[-9000:])
    sys.exit("PartyHub TV n'est plus à l'écran")


def native_text(expected: str, timeout: int) -> str:
    """Attend un texte dans les écrans natifs de l'application."""
    end = time.time() + timeout
    dump = ""
    while time.time() < end:
        adb("shell", "uiautomator", "dump", "/sdcard/ui.xml")
        dump = adb("shell", "cat", "/sdcard/ui.xml")
        if expected in dump:
            return dump
        time.sleep(1)
    shot("echec")
    sys.exit(f"Texte absent de l'écran : {expected}")


def keyboard_shown() -> bool:
    return "mInputShown=true" in adb("shell", "dumpsys", "input_method")


def qr_url(timeout: int) -> str:
    end = time.time() + timeout
    while time.time() < end:
        path = shot("salle")
        text = subprocess.run(["zbarimg", "-q", "--raw", str(path)], capture_output=True, text=True).stdout.strip()
        # L'écran peut montrer un autre QR code que celui de la partie : on ne garde que ce dernier.
        for line in text.splitlines():
            if "/j/" in line:
                return line
        time.sleep(3)
    sys.exit("Aucun QR code lisible sur l'écran de la TV")


def main() -> None:
    # Sur un émulateur neuf, le Play Store met à jour les services Google et arrête les applications ouvertes.
    adb("shell", "pm", "disable-user", "--user", "0", "com.android.vending")
    time.sleep(20)
    adb("install", "-r", APK)
    if PACKAGE not in adb("shell", "pm", "list", "packages", PACKAGE):
        sys.exit("APK non installé")
    leanback = adb("shell", "cmd", "package", "resolve-activity", "--brief", "-a", "android.intent.action.MAIN",
                   "-c", "android.intent.category.LEANBACK_LAUNCHER", PACKAGE)
    assert "MainActivity" in leanback, f"Absente de l'accueil Android TV : {leanback}"
    print(adb("shell", "dumpsys", "webviewupdate")[:400])

    adb("shell", "am", "start", "-W", "-n", f"{PACKAGE}/.MainActivity")
    native_text("https://10.0.2.2", 60)
    shot("serveur-trouve")
    key("DPAD_CENTER", wait=1)
    native_text("Faire confiance", 20)
    shot("certificat")
    key("DPAD_CENTER", wait=12)
    shot("profil")
    check_alive()
    key("DPAD_CENTER", wait=5)
    shot("accueil")
    key("DPAD_CENTER", wait=3)
    # Champ de recherche : le clavier attend OK, puis se referme par Retour sans quitter la page.
    key("DPAD_DOWN", wait=1.5)
    assert not keyboard_shown(), "Le clavier s'ouvre sans avoir été demandé"
    key("DPAD_CENTER", wait=2)
    shot("clavier")
    assert keyboard_shown(), "OK dans un champ n'ouvre pas le clavier"
    key("BACK", wait=2)
    assert not keyboard_shown(), "Retour ne referme pas le clavier"
    for _ in range(2):
        key("DPAD_DOWN", wait=0.7)
    shot("catalogue")
    key("DPAD_CENTER", wait=4)
    shot("fiche")
    check_alive()
    key("DPAD_CENTER", wait=4)

    url = qr_url(40)
    print("QR code :", url, flush=True)
    assert re.fullmatch(r"https://10\.0\.2\.2/j/\w+", url), url

    with sync_playwright() as p:
        browser = p.chromium.launch(args=["--host-resolver-rules=MAP 10.0.2.2 127.0.0.1"])
        phones = []
        for name in ("Zoé", "Karim", "Lucie", "Paul"):
            context = browser.new_context(viewport={"width": 390, "height": 800}, is_mobile=True, has_touch=True,
                                          ignore_https_errors=True)
            phone = context.new_page()
            phone.goto(url)
            phone.locator("form.create-profile input[autocomplete=nickname]").fill(name)
            phone.locator("form.create-profile button[type=submit]").click()
            phone.get_by_role("button", name="Entrer dans la salle").click(timeout=15000)
            phone.wait_for_timeout(1000)
            phones.append(phone)
        time.sleep(2)
        shot("joueurs")
        # Première flèche : la sélection arrive sur « Lancer la partie ». OK la lance.
        key("DPAD_DOWN", wait=1)
        shot("lancer")
        key("DPAD_CENTER", wait=8)
        shot("partie")
        phones[0].screenshot(path=str(OUT / "telephone.png"))
        launched = phones[0].locator("body").inner_text()
        print("Téléphone :", " / ".join(launched.split("\n"))[:300])
        assert "En attente" not in launched or "manche" in launched.lower(), "La partie n'a pas démarré"
        browser.close()

    key("BACK", wait=2)
    native_text("Quitter l’écran de la salle", 15)
    shot("retour")
    # La lecture de l'écran (uiautomator) pose un repère d'accessibilité : fermer la fenêtre avant qu'il soit retiré
    # fait planter Android lui-même (ViewRootImpl.setAccessibilityFocus), sans rapport avec l'application.
    time.sleep(3)
    key("BACK", wait=1)

    # Relance : le serveur est retenu, la page revient sans question.
    adb("shell", "am", "force-stop", PACKAGE)
    adb("shell", "am", "start", "-W", "-n", f"{PACKAGE}/.MainActivity")
    time.sleep(10)
    shot("relance")
    crashes = adb("logcat", "-d", "-b", "crash")
    assert PACKAGE not in crashes, crashes[-3000:]
    print("Essai réussi")


if __name__ == "__main__":
    main()
