# PartyHub sur un ordinateur Windows

Pour héberger PartyHub sans serveur, sans Docker et sans ligne de commande : un ordinateur Windows 10 ou 11 (64 bits),
branché sur la même box que la TV et les téléphones.

## Installer

1. Téléchargez [**PartyHub-Windows.msi**](https://github.com/matosman40/Partyhub/releases/download/windows/PartyHub-Windows.msi) (environ 130 Mo).
2. Ouvrez le fichier. Windows affiche « Windows a protégé votre ordinateur », car l’installateur n’est pas signé (un certificat
   de signature est payant). Choisissez **Informations complémentaires**, puis **Exécuter quand même**. Pour vérifier le
   fichier avant, comparez son empreinte avec `PartyHub-Windows.msi.sha256` : `Get-FileHash PartyHub-Windows.msi`.
3. Acceptez la licence, puis l’autorisation d’administrateur : elle sert à ranger les fichiers et à laisser les téléphones
   du réseau joindre ce PC.

## Jouer

1. Double-cliquez sur **PartyHub**, sur le Bureau. Une fenêtre noire s’ouvre : laissez-la ouverte pendant la soirée.
2. La première fois, Windows demande si vous faites confiance au certificat de PartyHub. Répondez **Oui** : il ne sert que
   sur ce PC, et évite une alerte du navigateur.
3. La page s’ouvre toute seule. Pour la TV, saisissez l’adresse affichée (par exemple `https://192.168.1.42`) dans
   l’application [PartyHub TV](../android-tv/README.md) ou dans son navigateur. Un câble HDMI marche aussi.
4. Les téléphones scannent le QR code. La première fois, ils installent le certificat, comme sur un serveur : la page
   `/certificat` explique tout (voir [HTTPS-LAN.md](HTTPS-LAN.md)).

Fermer la fenêtre noire arrête PartyHub.

## Bon à savoir

- **Réglages et parties** : dans `%LOCALAPPDATA%\PartyHub`. Le mot de passe d’administration y est écrit au premier
  lancement, dans `data\admin-password.txt`. Lisez-le, puis supprimez le fichier.
- **Mise à jour** : téléchargez le nouveau MSI et installez-le par-dessus, PartyHub fermé. Rien n’est perdu.
- **Désinstallation** : Paramètres → Applications. Vos données restent ; supprimez le dossier ci-dessus pour tout effacer.
- **Mise en veille** : réglez l’alimentation sur « Jamais » pour la soirée, sinon la partie s’arrête avec le PC.

## Les téléphones ne trouvent pas le PC

- Le réseau du PC doit être déclaré **privé** : Paramètres → Réseau et Internet → votre réseau → « Réseau privé ». Sur un
  réseau public, Windows bloque les téléphones.
- PC, TV et téléphones doivent être sur la même box, pas sur un Wi-Fi « invité ».
- Un autre logiciel occupe le port 443 ? PartyHub passe tout seul sur 8443 : l’adresse affichée se termine alors par `:8443`.
- PartyHub ne démarre pas ? Le détail est dans `%LOCALAPPDATA%\PartyHub\lanceur.log`.

## Pour les développeurs

Le dossier `windows/` contient le lanceur, la configuration de Caddy et la description WiX. Le workflow
[`windows.yml`](../.github/workflows/windows.yml) construit le MSI, l’installe sur un vrai Windows, joue une partie en HTTPS,
vérifie que le serveur redémarre, puis désinstalle le tout avant de publier.
