# PartyHub TV (Android TV et Google TV)

Application qui ouvre PartyHub en plein écran sur une télévision. La TV affiche la salle et son QR code ; chaque joueur
le scanne et joue avec son téléphone, dans son navigateur. Les jeux, les salles et les questions restent ceux du serveur
PartyHub : un jeu ajouté depuis le magasin apparaît sur la TV sans mettre à jour l'application.

Il faut Android 6 ou plus récent, et un serveur PartyHub allumé sur le même réseau.

## Installer

1. Téléchargez `PartyHub-TV.apk` depuis les [releases](https://github.com/matosman40/Partyhub/releases) (« PartyHub TV »).
   Sur la TV, le plus simple est l'application **Downloader** : saisissez-y l'adresse du fichier.
2. Acceptez l'installation d'applications inconnues quand la TV le demande.
3. Lancez **PartyHub TV**. Le serveur est cherché sur le réseau ; sinon, saisissez son adresse, par exemple `192.168.1.156`.
4. Au premier lancement, l'application demande de faire confiance au certificat local (voir plus bas).

Si la page reste vide sur une TV ancienne, mettez à jour **Android System WebView** (ou Chrome) depuis le Play Store.

## Télécommande

| Touche | Effet |
|---|---|
| Flèches | Déplacer la sélection (cadre jaune) |
| OK | Activer ; dans un champ, ouvrir le clavier |
| Retour | Fermer un menu, revenir en arrière ; demande confirmation avant de quitter une salle |
| Retour (appui long) ou Menu | Menu de l'application : pointeur, recharger, changer de serveur, fermer |
| Lecture/Pause | Afficher ou masquer le pointeur, pour les écrans que les flèches ne parcourent pas |

## Certificat local

PartyHub est servi en HTTPS avec un certificat interne (voir [HTTPS-LAN.md](../docs/HTTPS-LAN.md)). À la première connexion,
l'application lit le certificat racine du serveur, vérifie qu'il signe bien le certificat présenté, et vous demande de
l'accepter. Ensuite, seul un certificat signé par cette racine est admis. Si le volume `partyhub-caddy-data` est recréé,
l'application le signale : choisissez à nouveau le serveur.

Les téléphones, eux, suivent les mêmes règles qu'avant : avertissement du navigateur tant que le certificat racine n'est
pas installé.

## Compiler

Avec le SDK Android 35, Java 17 et Gradle 8.11 : `cd android-tv && gradle assembleRelease`.

Le workflow **Application Android TV** compile l'APK et l'essaie sur un émulateur à chaque changement de ce dossier. Pour
publier : augmentez `versionCode` et `versionName` dans `app/build.gradle`, puis fusionnez dans `main`. La release
`tv-vX.Y.Z` est créée une fois l'essai réussi.

### Clé de signature

Android n'installe une mise à jour que si elle est signée avec la même clé. Créez-la une fois, gardez-en une copie, et
ajoutez deux secrets au dépôt (**Settings → Secrets and variables → Actions**) :

```bash
keytool -genkeypair -keystore partyhub-tv.keystore -storetype PKCS12 -alias partyhub-tv \
  -keyalg RSA -keysize 3072 -validity 10000 -dname "CN=PartyHub TV"
base64 -w0 partyhub-tv.keystore   # à coller dans TV_KEYSTORE_BASE64
```

`TV_KEYSTORE_PASSWORD` contient le mot de passe choisi. Sans ces secrets, une clé temporaire est créée à chaque
compilation : il faut alors désinstaller l'ancienne version avant d'installer la nouvelle.
