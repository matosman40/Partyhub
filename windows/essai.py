"""Essai de la version Windows : une TV et deux téléphones, par l'adresse du réseau local, comme à la maison."""
import sys
from playwright.sync_api import sync_playwright

B = sys.argv[1]
with sync_playwright() as p:
    b = p.chromium.launch(channel='chrome', args=['--ignore-certificate-errors', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--autoplay-policy=no-user-gesture-required'])
    ctx = lambda **k: b.new_context(ignore_https_errors=True, **k)
    tels = []
    for nom in ('Zoé', 'Karim'):
        f = ctx(viewport=dict(width=390, height=760), is_mobile=True, has_touch=True).new_page()
        f.goto(B + '/join')
        f.locator('form.create-profile input[autocomplete=nickname]').fill(nom)
        f.locator('form.create-profile button[type=submit]').click()
        f.wait_for_timeout(500)
        tels.append(f)
    assert tels[0].evaluate('isSecureContext && !!navigator.mediaDevices'), 'micro indisponible : contexte non sûr'
    ecran = ctx(viewport=dict(width=1280, height=720), user_agent='Mozilla/5.0 (Linux; Android 12) Chrome/120 Android TV PartyHubTV/1.0')
    # Ce que l'application Android TV ajoute à la page.
    ecran.add_init_script(open('android-tv/app/src/main/assets/tv.js', encoding='utf-8').read())
    tv = ecran.new_page()
    tv.goto(B)
    tv.wait_for_timeout(1500)
    tv.keyboard.press('Enter')
    tv.goto(B + '/jeux/derniere-tournee')
    tv.get_by_role('button', name='Créer la salle').click()
    tv.wait_for_url('**/tv/*')
    code = tv.url.split('/')[-1]
    for f in tels:
        f.goto(f'{B}/j/{code}')
        f.get_by_role('button', name='Entrer dans la salle').click()
        f.wait_for_timeout(300)
    tv.get_by_role('button', name='Lancer la partie').click()
    tv.locator('.game-host').wait_for(timeout=20000)
    print('Partie lancée avec deux téléphones, salle', code)
    b.close()
