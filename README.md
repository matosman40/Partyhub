<div align="center">

# 🎉 PartyHub

**Des jeux de soirée sur la TV, chacun avec son téléphone.**
On scanne un QR code et on joue : rien à installer pour les invités, aucun compte à créer.

[![Télécharger l’application Android TV](https://img.shields.io/badge/📺_Android_TV-Télécharger_l’APK-FFD23F?style=for-the-badge&labelColor=14122E)](https://github.com/matosman40/Partyhub/releases/download/tv-v1.0.0/PartyHub-TV.apk)
[![Télécharger pour Windows](https://img.shields.io/badge/🪟_Windows-Télécharger_l’installateur-7BE495?style=for-the-badge&labelColor=14122E)](https://github.com/matosman40/Partyhub/releases/download/windows/PartyHub-Windows.msi)
[![Installer le serveur](https://img.shields.io/badge/🐳_Serveur-Docker_ou_CasaOS-3247E0?style=for-the-badge&labelColor=14122E)](#installation-docker-compose-casaos)
[![Dernière version](https://img.shields.io/github/v/release/matosman40/Partyhub?style=for-the-badge&label=Version&labelColor=14122E&color=FF4F8B)](https://github.com/matosman40/Partyhub/releases/latest)

![Le salon d’une partie : QR code et joueurs](docs/images/salon.webp)

</div>

## En trois étapes

1. **Installez PartyHub** sur une machine de la maison : [une commande suffit](#installation-docker-compose-casaos) sur un serveur (CasaOS, NAS, mini-PC), ou un [installateur](docs/WINDOWS.md) sur un PC Windows.
2. **Sur la TV**, installez l’application Android TV ci-dessous, ou ouvrez simplement l’adresse du serveur dans un navigateur.
3. **Chacun scanne le QR code** affiché à l’écran, et la partie commence.

## 📺 L’application Android TV

|                    |                                                                                                                                                                                                                                            |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Téléchargement** | [**PartyHub-TV.apk**](https://github.com/matosman40/Partyhub/releases/download/tv-v1.0.0/PartyHub-TV.apk) (environ 60 Ko) · [empreinte SHA-256](https://github.com/matosman40/Partyhub/releases/download/tv-v1.0.0/PartyHub-TV.apk.sha256) |
| **Compatible**     | Android TV, Google TV et boîtiers Android, à partir d’Android 6                                                                                                                                                                            |
| **Sur la TV**      | Avec l’application **Downloader**, saisissez l’adresse du fichier, puis acceptez les applications inconnues                                                                                                                                |

L’application est minuscule parce qu’elle n’embarque aucun jeu : elle ouvre votre serveur en plein écran, à la télécommande.
Les nouveaux jeux arrivent donc sans la mettre à jour. Le détail est dans [android-tv/README.md](android-tv/README.md).

## 🪟 Sur un ordinateur Windows

[**PartyHub-Windows.msi**](https://github.com/matosman40/Partyhub/releases/download/windows/PartyHub-Windows.msi) installe tout : le serveur, le HTTPS des micros et un raccourci sur le Bureau. Windows avertit que l’éditeur est inconnu, car l’installateur n’est pas signé. Le guide pas à pas est dans [docs/WINDOWS.md](docs/WINDOWS.md).

## 🍻 Les jeux de soirée

| Jeu                                                                                                                                        | Joueurs | L’idée                                                                                    |
| ------------------------------------------------------------------------------------------------------------------------------------------ | ------- | ----------------------------------------------------------------------------------------- |
| 🍻 **La Dernière Tournée**                                                                                                                 | 2 à 8   | Le jeu d’apéro de la Faucheuse : photos, cris, aveux et réflexes                          |
| 🎤 **Karaoké**                                                                                                                             | 1 à 12  | Chansons entières, téléphone en guise de micro, voix sur la TV, seul ou à plusieurs       |
| 🎬 **Doublage sauvage**                                                                                                                    | 1 à 12  | Doublez un film, un dessin animé ou une vieille pub : solo, duo, trio ou quatuor          |
| 📼 **VO massacrée**                                                                                                                        | 1 à 8   | Écrivez de faux sous-titres, que l’autre équipe devra doubler                             |
| 🌐 **N’importe quoi**                                                                                                                      | 3 à 10  | Une image, un bruit ou un film venus d’internet : inventez la suite                       |
| 👂 **Les sons impossibles**                                                                                                                | 3 à 12  | Reconnaissez un son ralenti, mélangé, ou fait par un joueur, en dix secondes              |
| 🎟️ **Le cinéma interactif**                                                                                                                | 2 à 12  | Votez chaque scène d’un film catastrophe, et tâchez d’y survivre                          |
| 🎥 **Le réalisateur fou**                                                                                                                  | 3 à 12  | Massacrez un film culte et regardez vos bandes-annonces                                   |
| 🗣️ **Le grand doublage**                                                                                                                   | 3 à 10  | Une scène absurde, une réplique par téléphone, une consigne de jeu impossible             |
| 🕶️ **Qui suis-je ? Version cinéma**                                                                                                        | 3 à 10  | Tout le monde sait qui vous êtes, sauf vous. Et quelqu’un ment                            |
| 🚬 **L’enquête impossible**                                                                                                                | 3 à 10  | Un coupable parmi vous : croisez les fiches et les témoignages                            |
| 🧰 **La boîte à outils**                                                                                                                   | 1 à 12  | Dés, minuteur, scores, buzzers et tirages pour vos vrais jeux de société                  |
| 💬 **Faux sous-titres**                                                                                                                    | 3 à 8   | Chacun traduit le même extrait, à sa façon                                                |
| 📊 **Le grand sondage**                                                                                                                    | 3 à 12  | Retrouvez les réponses les plus citées. Trois erreurs, et l’autre équipe vole la cagnotte |
| 🤯 **Le cerveau collectif**                                                                                                                | 3 à 8   | Une énigme, et chacun n’a qu’un morceau de la réponse                                     |
| 🫵 **Le défi synchronisé**                                                                                                                 | 3 à 10  | La même consigne pour tous, en secret, puis tout est révélé                               |
| ☎️ **Le téléphone dessiné**                                                                                                                | 3 à 10  | Une phrase, un dessin, une phrase, un désastre                                            |
| 🖍️ **Dessinateur bourré**                                                                                                                  | 3 à 10  | Dessinez les yeux fermés, votre équipe devine                                             |
| 📢 **Bruits de bouche**                                                                                                                    | 3 à 8   | Imitez la chasse d’eau ou la roulette du dentiste                                         |
| 🤥 **Vrai ou mytho**                                                                                                                       | 3 à 10  | Une anecdote : vraie, ou totalement inventée ?                                            |
| 🎩 **Trois manches**                                                                                                                       | 3 à 12  | Le même personnage à faire deviner en mimant, en parlant, puis en un mot                  |
| 📷 **La photo impossible**                                                                                                                 | 3 à 10  | Soixante secondes pour photographier l’improbable                                         |
| 🔞 **Zéro Dignité**                                                                                                                        | 3 à 10  | Le plus trash de la maison                                                                |
| 🤳 **Sur le front**, 🥔 **La Patate chaude**, ⚰️ **Mort de rire**, 💀 **Humour noir**, 🥴 **L’Éthylotest de la honte**, 🕵️ **L’Imposteur** | 2 à 12  | Et de quoi finir la nuit                                                                  |

Le catalogue compte aussi des jeux de cartes (Tarot, Rami 51, Président, Poker), des quiz, des mots croisés, un escape
game et un magasin de jeux. L’IA est facultative : avec une clé Gemini gratuite, elle invente de nouvelles cartes.

### 🔑 Clés gratuites, toutes facultatives

Elles se saisissent et **se testent** dans l’administration, **Système → Réglages du serveur**. Elles restent sur votre serveur.

| Service                                               | Ce que ça ajoute                                                          |
| ----------------------------------------------------- | ------------------------------------------------------------------------- |
| [YouTube Data API](https://console.cloud.google.com/) | Les chansons entières du Karaoké                                          |
| [Gemini](https://aistudio.google.com/)                | Des cartes et des questions inédites (rubrique Intelligence artificielle) |
| [Klipy](https://klipy.com/)                           | Des GIF à envoyer sur la TV, dans tous les jeux                           |
| [ElevenLabs](https://elevenlabs.io/)                  | Un présentateur dans tous les jeux, et le narrateur du Cinéma interactif  |
| [Freesound](https://freesound.org/apiv2/apply)        | Les vrais bruits, et plus de quatre-vingts sons à deviner                 |
| [TMDB](https://www.themoviedb.org/settings/api)       | Les films de N’importe quoi et du Réalisateur fou                         |

<div align="center">

![Le grand sondage et son présentateur](docs/images/grand-sondage.webp)

![Trois écrans de téléphone](docs/images/telephones.webp)

</div>

> [!NOTE]
> Sur une installation neuve, les jeux intégrés sont désactivés : l’administrateur les active un par un, ou tous avec
> `BUILTIN_GAMES=on`. Plusieurs jeux de soirée sont réservés aux adultes. L’alcool n’est jamais obligatoire.

## Fonctionnalités

- Catalogue sur l'écran principal : fiche par jeu, filtres (joueurs, type, durée, IA, jeux récents), recherche, affichage en fiches ou en liste, création de salle avec code court et QR code.
- Salle d'attente avec joueurs connectés, joueurs prêts, réglages du jeu et bouton de lancement.
- Interface smartphone : pseudo, réponses tactiles, retour immédiat, reconnexion automatique.
- Reconnexion après coupure : un joueur absent garde sa place et ses points pendant le délai de grâce.
- Championnat du salon, pour tous les jeux multijoueurs : de 1 à 10 manches, 2 à 4 équipes, rangs de
  progression (Recrue à Légende), icônes de victoire et podium de fin de partie.
- Administration protégée par mot de passe : activer ou désactiver les jeux, consulter les salles,
  supprimer les salles inactives, régler les limites.
- Persistance SQLite (réglages, jeux activés, statistiques) dans un volume Docker.
- Tout tient sur le réseau local, sans clé ni compte. Quelques jeux lisent des vidéos ou des chansons sur internet, et des
  clés gratuites (YouTube, Gemini) ajoutent des chansons entières et des cartes inédites.
- Invités à distance, si vous le voulez, par un tunnel Cloudflare gratuit : [docs/REMOTE-ACCESS.md](docs/REMOTE-ACCESS.md).

## Installation (Docker Compose, CasaOS)

Prérequis : Docker avec le plugin Compose (`docker compose version`), et un terminal sur le serveur
(sur CasaOS : application Terminal, ou SSH). L'image est téléchargée depuis GHCR : aucune compilation n'est nécessaire.

```bash
# 1. Télécharger PartyHub
sudo mkdir -p /DATA/AppData && cd /DATA/AppData
sudo git clone https://github.com/matosman40/Partyhub.git partyhub
cd partyhub

# 2. Installer : l'installation se fait directement en HTTPS sur le réseau local (Caddy, certificat interne).
#    L'adresse du serveur est détectée ; sinon, indiquez-la : sudo sh install.sh 192.168.1.156
sudo sh install.sh
```

Le script démarre PartyHub, attend qu'il réponde, puis indique l'adresse à ouvrir : `https://<adresse-du-serveur>`.
Le certificat étant interne, il faut une fois l'installer sur chaque appareil (page `/certificat`, voir
[docs/HTTPS-LAN.md](docs/HTTPS-LAN.md)). Les réglages se modifient ensuite dans l'administration, rubrique
**Système → Réglages du serveur**, sans éditer `.env`. Pour vérifier à la main : `sudo docker compose ps` (le service
doit afficher « healthy »), et `sudo docker compose logs -f` pour le journal.

Le détail pour CasaOS est dans [docs/CASAOS.md](docs/CASAOS.md).

**Mise à jour** (les données du volume `partyhub-data` sont conservées) : depuis la rubrique _Système_ de
l'administration, après une installation unique du service de mise à jour, ou à la main. Le détail, les règles et le
dépannage sont dans [docs/MISE-A-JOUR.md](docs/MISE-A-JOUR.md).

```bash
cd /DATA/AppData/partyhub
sudo git fetch --tags
sudo git checkout vX.Y.Z           # la version voulue (liste : git tag -l 'v*')
sudo docker compose pull           # télécharge l'image de cette version
sudo docker compose up -d
```

Ne jamais lancer `docker compose down -v` : l'option `-v` supprime les données.

**Mot de passe administrateur** : si `ADMIN_PASSWORD` est vide, un mot de passe aléatoire est écrit une seule fois
dans le volume (`/data/admin-password.txt`). Lisez-le, puis supprimez le fichier :

```bash
sudo docker compose exec partyhub cat /data/admin-password.txt
sudo docker compose exec partyhub rm /data/admin-password.txt
```

**Compilation locale (développeurs)** : `sudo docker compose -f compose.dev.yaml up -d --build`.

## Développement local

Prérequis : Node.js 22.12 ou plus récent, npm, et les outils de compilation habituels
(`python3`, `make`, `g++`) pour `better-sqlite3` si aucun binaire précompilé n'est disponible.

```bash
npm install
npm run build          # compile shared, games, web puis server
npm test               # tests d'intégration et unitaires (serveur réel sur port aléatoire)
npm run typecheck      # vérification des types de tous les packages
```

Lancer en développement avec rechargement à chaud (deux terminaux) :

```bash
npm run build -w @partyhub/games     # une fois, les vues de jeu sont importées compilées
npm run dev:server                   # API et Socket.IO sur le port 8282
npm run dev:web                      # interface sur http://localhost:5173 (relais vers 8282)
```

## Structure du projet

```
packages/
├── shared/    Contrats communs : protocole Socket.IO, types des jeux, schémas Zod, codes de salle
├── games/     Jeux (plugins) : logique serveur + vues React ; registre explicite des jeux
│   └── src/quiz-party/   Quiz Party (module.ts, questions.fr.json, client/) ; autres jeux sur le même modèle
├── server/    Backend Node.js : HTTP (Express), temps réel (Socket.IO), salles, base SQLite
│   └── src/__tests__/    Tests d'intégration (flow) et unitaires du moteur (quiz)
└── web/       Frontend React + Vite : accueil, écran TV, joueur, administration
docs/          Installation CasaOS, ajout d'un jeu, accès distant
compose.yaml   Déploiement Docker Compose (métadonnées CasaOS incluses)
Dockerfile     Build multi-étapes, utilisateur non privilégié, healthcheck
```

Le serveur est l'unique autorité sur les états de jeu et les scores. Le navigateur n'envoie que des
intentions (« réponse 2 »), jamais un score ou une bonne réponse. Chaque client ne reçoit que sa vue :
la bonne réponse n'apparaît qu'à la révélation, et les réponses privées restent privées.

## Scénario de test manuel (plusieurs téléphones)

1. Démarrer le serveur, ouvrir l'accueil sur un ordinateur ou une TV, puis cliquer sur **Créer la salle** de Quiz Party.
2. Noter le code affiché ou scanner le QR code avec un premier téléphone.
3. Entrer un pseudo différent sur deux autres téléphones (ou onglets privés). Vérifier que le pseudo déjà pris est refusé.
4. Sur chaque téléphone, toucher **Je suis prêt !**. Vérifier le compteur « prêt(s) » sur l'écran principal.
5. Régler le nombre de questions et le temps de réponse, puis cliquer sur **Lancer la partie**.
6. Répondre depuis les téléphones. Vérifier que l'écran principal affiche la révélation dès que tous ont répondu.
7. Couper le Wi-Fi d'un téléphone quelques secondes, le rétablir : le joueur doit retrouver sa place sans changer de score.
8. Vérifier le classement après chaque question puis le classement final, avec les égalités.
9. Cliquer sur **Rejouer avec les mêmes joueurs** (ou sur **Manche suivante** si un championnat est réglé dans le menu), puis sur **Retour au catalogue**.
10. Ouvrir `/admin`, se connecter, vérifier la salle dans la liste, puis désactiver Quiz Party : la salle en cours doit être fermée.

## Variables d'environnement

Le fichier `.env` sert à l'installation. Les réglages du serveur se modifient ensuite dans l'administration (**Système → Réglages du serveur**) : une valeur saisie l'emporte sur `.env`, et s'applique après un redémarrage (bouton proposé dans l'administration). « Rétablir » revient à la valeur du fichier. Les clés d'IA se règlent dans **Système → Intelligence artificielle**.

| Variable                             | Défaut                                           | Rôle                                                                                                                                                                                                                                                                                                                                                              |
| ------------------------------------ | ------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `PARTYHUB_PORT`                      | `8282`                                           | Port HTTP de `compose.dev.yaml` (développement seulement)                                                                                                                                                                                                                                                                                                         |
| `PARTYHUB_HTTPS_PORT`                | `443`                                            | Port HTTPS publié sur la machine hôte (Caddy)                                                                                                                                                                                                                                                                                                                     |
| `PARTYHUB_HOST`                      | renseignée par `install.sh`                      | Adresse du serveur pour le HTTPS (voir [docs/HTTPS-LAN.md](docs/HTTPS-LAN.md))                                                                                                                                                                                                                                                                                    |
| `ADMIN_PASSWORD`                     | généré                                           | Mot de passe de l'administration, prioritaire s'il est défini                                                                                                                                                                                                                                                                                                     |
| `LOG_LEVEL`                          | `info`                                           | `fatal`, `error`, `warn`, `info`, `debug`, `trace`                                                                                                                                                                                                                                                                                                                |
| `LOG_DIR`                            | `DATA_DIR/logs`                                  | Dossier du journal des erreurs (fichier `partyhub.log`, JSON une ligne par événement)                                                                                                                                                                                                                                                                             |
| `LOG_MAX_MB`                         | `5`                                              | Taille d'un fichier de journal avant rotation (1 à 100)                                                                                                                                                                                                                                                                                                           |
| `LOG_FILES`                          | `6`                                              | Nombre d'anciens fichiers gardés en plus du courant                                                                                                                                                                                                                                                                                                               |
| `COOKIE_SECURE`                      | `false` (`true` dans `compose.yaml`)             | `true` uniquement derrière un proxy HTTPS                                                                                                                                                                                                                                                                                                                         |
| `TRUST_PROXY`                        | `loopback` (`172.16.0.0/12` dans `compose.yaml`) | Proxys de confiance pour lire l'adresse réelle des joueurs dans `X-Forwarded-For`. Même syntaxe qu'Express : `loopback`, une adresse, ou un réseau comme `172.16.0.0/12` (voir [docs/REMOTE-ACCESS.md](docs/REMOTE-ACCESS.md))                                                                                                                                    |
| `DATA_DIR`                           | `./data` (`/data` dans Docker)                   | Dossier de la base SQLite                                                                                                                                                                                                                                                                                                                                         |
| `DB_BACKUP_EVERY_HOURS`              | `24`                                             | Sauvegarde automatique de la base, en heures (`0` pour la désactiver)                                                                                                                                                                                                                                                                                             |
| `DB_BACKUP_KEEP`                     | `7`                                              | Nombre de sauvegardes de la base conservées                                                                                                                                                                                                                                                                                                                       |
| `DB_BACKUP_DIR`                      | `<DATA_DIR>/backups`                             | Dossier des sauvegardes de la base                                                                                                                                                                                                                                                                                                                                |
| `ASSET_MAX_AUDIO_MB`                 | `15`                                             | Taille maximale d'un fichier audio de la médiathèque (1 à 512)                                                                                                                                                                                                                                                                                                    |
| `ASSET_MAX_VIDEO_MB`                 | `80`                                             | Taille maximale d'une vidéo de la médiathèque (1 à 2048)                                                                                                                                                                                                                                                                                                          |
| `ASSET_MAX_IMAGE_MB`                 | `5`                                              | Taille maximale d'une image de la médiathèque (1 à 64)                                                                                                                                                                                                                                                                                                            |
| `ASSET_MAX_FONT_MB`                  | `2`                                              | Taille maximale d'une police de la médiathèque (1 à 16)                                                                                                                                                                                                                                                                                                           |
| `BUILTIN_GAMES`                      | `off`                                            | `on` active les jeux intégrés sur une installation neuve ; `off` les laisse désactivés (les installations existantes ne changent pas)                                                                                                                                                                                                                             |
| `GITHUB_TOKEN`                       | vide                                             | Jeton GitHub (lecture des releases). Requis pour les dépôts privés ; évite aussi la limite d'appels anonymes. Jamais affiché ni sauvegardé                                                                                                                                                                                                                        |
| `PARTYHUB_STORE_REPO`                | matosman40/jeux-partyhub                         | Dépôt de jeux du magasin (auteur/nom). Modifiable aussi dans l'administration.                                                                                                                                                                                                                                                                                    |
| `AI_PROVIDER`                        | déduit de la clé                                 | Un ou plusieurs fournisseurs, par ordre de préférence, séparés par des virgules (ex. `groq,anthropic`). `none` ou `off` désactive l'IA. Sans valeur, un seul fournisseur est utilisé : le premier dont la clé est présente                                                                                                                                        |
| `*_API_KEY`                          | vide                                             | Clé d'un fournisseur : `ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `GROQ_API_KEY`, `OPENROUTER_API_KEY`, `MISTRAL_API_KEY`, `CEREBRAS_API_KEY`, `GEMINI_API_KEY`, `AI_CUSTOM_API_KEY`. Sert à écrire les aventures du jeu « Aventure IA » et des cartes inédites pour les jeux de soirée. Sans clé utilisable, une histoire de secours est jouée. Reste sur le serveur |
| `AI_<FOURNISSEUR>_MODEL`             | voir tableau                                     | Modèle utilisé chez ce fournisseur, par exemple `AI_GROQ_MODEL`. Obligatoire pour les fournisseurs sans modèle par défaut (tous les gratuits, et `custom`)                                                                                                                                                                                                        |
| `AI_<FOURNISSEUR>_BASE_URL`          | adresse officielle                               | Adresse de remplacement (passerelle ou proxy), en `http` ou `https`. Obligatoire pour `custom` (`AI_CUSTOM_BASE_URL`)                                                                                                                                                                                                                                             |
| `AI_<FOURNISSEUR>_MAX_CALLS_PER_DAY` | illimité                                         | Plafond d'appels sur 24 heures glissantes pour ce fournisseur (1 à 1000000). Une fois atteint, le fournisseur suivant de la liste répond. Sert à rester dans un palier gratuit                                                                                                                                                                                    |
| `AI_TIMEOUT_MS`                      | `30000`                                          | Délai maximal d'un appel à l'IA, de 5000 à 120000 ms                                                                                                                                                                                                                                                                                                              |
| `AI_MAX_CALLS_PER_HOUR`              | `300`                                            | Plafond global d'appels à l'IA par heure, tous fournisseurs confondus (1 à 100000)                                                                                                                                                                                                                                                                                |
| `PORT`, `HOST`                       | `8282`, `0.0.0.0`                                | Écoute du serveur dans le conteneur                                                                                                                                                                                                                                                                                                                               |

### Fournisseurs d'IA

Les identifiants ci-dessous se mettent dans `AI_PROVIDER`. Les variables `AI_<FOURNISSEUR>_…` reprennent ces identifiants en majuscules (`AI_GROQ_MODEL`, `AI_OPENROUTER_MODEL`, etc.).

| Identifiant  | Service                                    | Modèle par défaut       | Palier gratuit                         |
| ------------ | ------------------------------------------ | ----------------------- | -------------------------------------- |
| `anthropic`  | Anthropic (API Claude)                     | `claude-haiku-5-5`      | non                                    |
| `openai`     | OpenAI (API)                               | `gpt-4o-mini`           | non                                    |
| `groq`       | Groq                                       | aucun : à donner        | oui                                    |
| `openrouter` | OpenRouter                                 | aucun : à donner        | oui, pour les modèles marqués gratuits |
| `mistral`    | Mistral AI                                 | aucun : à donner        | oui                                    |
| `cerebras`   | Cerebras                                   | aucun : à donner        | oui                                    |
| `gemini`     | Google Gemini (clés « AIza » et « AQ. »)   | `gemini-3.5-flash-lite` | oui                                    |
| `custom`     | Autre service compatible avec l'API OpenAI | aucun : à donner        | selon le service                       |

- Les modèles gratuits et leurs quotas changent souvent : le nom du modèle se donne dans `AI_<FOURNISSEUR>_MODEL`, il n'est fixé nulle part dans le code. Vérifier la documentation du fournisseur avant de configurer.
- Les plafonds (par jour et par heure) sont comptés en mémoire : ils repartent de zéro au redémarrage du serveur.
- Quand un fournisseur échoue (erreur, délai dépassé, plafond atteint), le suivant de la liste prend le relais. Une partie interrompue (fin ou relance) ne déclenche pas de relais.
- Les fournisseurs gratuits ont été vérifiés d'après leur documentation, pas par un appel réel : faire un essai avant une soirée.
- Les clés peuvent aussi être saisies dans l'administration, section **Système → Intelligence artificielle** (derrière le mot de passe administrateur). Une clé saisie là prend le pas sur la variable d'environnement du même fournisseur, s'applique tout de suite et ne se réaffiche jamais. Le bouton **Tester** envoie un appel minimal pour vérifier la clé et le modèle.
- Les clés saisies dans l'administration sont chiffrées (AES-256-GCM) avec une clé locale, `ai-secret.key`, créée à côté de la base dans le dossier de données (droits 0600). Une sauvegarde de la base reste protégée sans ce fichier, mais une copie du dossier de données entier ne l'est pas. Sans `ai-secret.key` (restauration partielle, par exemple), les clés saisies deviennent illisibles : l'administration demande alors de les ressaisir. Sauvegarder ce fichier avec la base.
- Les modèles proposés pour une clé saisie dans l'administration sont des suggestions : vérifier chacun avec **Tester**, car les noms de modèles changent souvent.

### Images (Aventure IA et autres jeux)

Les images (portraits des personnages, fonds de décor) sont générées par une IA d'image, puis gardées dans une bibliothèque partagée et reprises dans les parties suivantes. Elles sont facultatives : sans clé, les jeux gardent leur rendu habituel.

| Variable                                        | Défaut                              | Rôle                                                                                                                                                      |
| ----------------------------------------------- | ----------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN` | vide                                | Cloudflare Workers AI (FLUX.1 schnell), gratuit dans la limite d'un quota quotidien. Le même compte sert à l'analyse des photos (création de personnage). |
| `MODELSCOPE_API_KEY`                            | vide                                | ModelScope (Qwen-Image). Usage non commercial uniquement, avec un compte Alibaba vérifié.                                                                 |
| `MODELSCOPE_ALLOW_NONCOMMERCIAL`                | vide (désactivé)                    | Mettre `1` pour déclarer un usage non commercial. Sans cela, ModelScope reste désactivé.                                                                  |
| `IMAGE_PROVIDERS`                               | ceux dont la clé est présente       | Ordre d'appel, séparé par des virgules (ex. `cloudflare,modelscope`).                                                                                     |
| `IMAGE_MAX_PER_DAY`                             | `150`                               | Nombre maximal d'images par jour, tous fournisseurs confondus (1 à 100000).                                                                               |
| `IMAGE_TIMEOUT_MS`                              | `60000`                             | Délai maximal pour une image, de 5000 à 300000 ms.                                                                                                        |
| `PORTRAIT_ENABLED`                              | activée si Cloudflare est configuré | `0` ou `false` désactive la création de personnage à partir d'une photo.                                                                                  |
| `PORTRAIT_MAX_PER_DAY`                          | `50`                                | Nombre maximal d'analyses de photo par jour, tous profils confondus (1 à 1000). Compté en mémoire, remis à zéro au redémarrage.                           |

- Les images sont stockées dans la base, et suivent ses sauvegardes. Le plafond journalier est compté en base, donc il survit au redémarrage.
- Les clés d'images se règlent dans l'environnement du serveur. Il n'y a pas encore d'écran d'administration pour elles.
- ModelScope n'est pas autorisé pour un usage commercial : pour un service public ou payant, utiliser Cloudflare, ou un autre fournisseur.
- La création de personnage à partir d'une photo (« Créer depuis une photo », dans le profil) utilise le même compte Cloudflare. La photo n'est ni gardée ni journalisée, et n'entre pas dans la bibliothèque d'images : voir [docs/PERSONNAGES-PACK.md](docs/PERSONNAGES-PACK.md), section « Créer depuis une photo ».

Réglages modifiables depuis l'administration (sans redémarrage) : joueurs maximum par salle, délai de
reconnexion, délai d'inactivité, durée maximale d'une salle, nombre de chiffres du code de salle (4 à 6, 4 par défaut).
Les salles déjà ouvertes gardent leur code. Pour chaque jeu (intégré, cartes, médias, plateau ou
paquet importé), l'administration permet aussi de modifier les réglages par défaut (durées, manches, etc.), la
présentation (nom, icône, description, durée estimée), la notice, et d'activer ou désactiver le jeu. Le nombre de
joueurs reste fixé par le code du jeu. La structure du jeu (cartes, cases, questions) d'un paquet ne change pas : il
se transforme en copie modifiable.

## Ajouter un jeu (paquets `.phgame`)

Un jeu peut être livré dans un seul fichier `.phgame` et importé dans l'administration, section « Paquets de jeux ».
Le fichier est vérifié avant installation : version du moteur, empreintes, licences, images et définition du jeu.
Le format, les règles et les limites sont décrits dans [docs/PHGAME.md](docs/PHGAME.md). Un exemple est fourni :
`examples/exemple-cartes.phgame`.

Les jeux de plateau (parcours avec dés et cases spéciales) se créent dans l'administration, section « Jeux de plateau ».
Ils ne sont pas encore livrables en paquet `.phgame`.

**Sources GitHub** : un jeu peut aussi être installé et mis à jour depuis la dernière release d'un dépôt GitHub
(section « Sources GitHub », sous les paquets). Mise à jour manuelle, ou automatique une fois par jour. Une seule version
par jeu est installée. Le modèle de publication pour les dépôts de jeux est dans [docs/PUBLIER-UN-JEU.md](docs/PUBLIER-UN-JEU.md).

## Sécurité

- Les réponses et les scores sont validés côté serveur ; les commandes sont limitées en fréquence par socket.
- Les codes de salle inconnus sont ralentis par adresse : au-delà de 50 codes différents en 10 minutes, une adresse
  reçoit une réponse toutes les 2 secondes. Les connexions valides ne sont jamais ralenties, et les codes répétés ne
  comptent pas.
- Les envois de médiathèque sont lus en flux : rien n'est gardé en mémoire, et la taille maximale est contrôlée pendant l'envoi.
- Les commandes d'hôte ne sont acceptées que d'un socket ayant présenté le jeton d'hôte, reçu une seule fois à la création.
- Les commandes déjà traitées (même `commandId`) sont ignorées : pas de double réponse.
- L'administration exige une session cookie `httpOnly`, `SameSite=strict`, et la connexion est limitée à 5 tentatives par 15 minutes.
- En-têtes de sécurité (CSP, `nosniff`, `frame-ancestors`). Les journaux ne contiennent jamais de réponse ni de jeton.
- Le conteneur tourne avec l'utilisateur `node`, sans capacités Linux superflues.

Pour un accès depuis Internet, voir [docs/REMOTE-ACCESS.md](docs/REMOTE-ACCESS.md) : HTTPS obligatoire, administration
bloquée depuis l'extérieur, de préférence via un VPN.

Pour que le micro, la caméra et les capteurs de mouvement (gyroscope) des téléphones fonctionnent sur le réseau local, PartyHub doit être servi en HTTPS :
voir [docs/HTTPS-LAN.md](docs/HTTPS-LAN.md) : Caddy avec certificat interne, déjà inclus dans `compose.yaml`.

## Sauvegarde et restauration de la base

PartyHub sauvegarde sa base (profils, statistiques, réglages, jeux) chaque jour, dans le dossier `backups` du
dossier de données (`/data/backups` dans Docker). Sept copies sont conservées. La copie est cohérente même pendant
que le serveur fonctionne. L'administration, section « Base de données », affiche les sauvegardes et en crée une
immédiatement.

Avant chaque mise à jour du schéma (migration), une copie de la base est créée dans `migrations/` (`/data/migrations` dans Docker). Ces copies ne sont jamais supprimées automatiquement : conservez celle de la version précédente jusqu’à avoir vérifié la nouvelle version.

Ces fichiers contiennent des données personnelles (pseudos, statistiques) : ne les publiez pas.

Copie hors du serveur :

```bash
sudo docker cp partyhub:/data/backups ./sauvegardes-partyhub
```

Restauration. Attention : la base actuelle est remplacée, et tout ce qui a été fait depuis la sauvegarde est perdu.

```bash
sudo docker compose stop partyhub
sudo docker run --rm -v partyhub-data:/data alpine sh -c \
  'cp /data/backups/partyhub-AAAAMMJJ-HHMMSS.db /data/partyhub.db && rm -f /data/partyhub.db-wal /data/partyhub.db-shm'
sudo docker compose start partyhub
```

Remplacez `partyhub-AAAAMMJJ-HHMMSS.db` par le nom voulu (date en UTC, affichée dans l'administration). Les fichiers
de la médiathèque (dossier `assets`) ne sont pas dans la sauvegarde : copiez-les à part.

## Sauvegarde complète des jeux et de la médiathèque

Dans l'administration, « Sauvegarde » propose deux formats :

- **ZIP complet** : jeux de cartes, de questions médias et de plateau, textes et notices modifiés, et les fichiers de
  la médiathèque avec leurs identifiants (les jeux les référencent par ces identifiants). Limite : 512 Mio de médias.
  Au-delà, copiez le dossier `assets` à part.
- **JSON** : les définitions seules, sans les fichiers, pour une copie légère ou une relecture.

À la restauration, rien n'est écrasé par défaut : une définition identique à une existante est ignorée (doublon), et
un fichier déjà présent n'est pas remplacé. Cochez « Remplacer les jeux de même nom » pour mettre à jour un jeu au lieu
d'en ajouter une copie. Le résumé indique ce qui a été ajouté, ignoré ou remplacé.

## Limites de la première version

- Les salles et leurs parties sont en mémoire : un redémarrage du serveur interrompt les parties en cours.
  Les réglages, les jeux activés et les statistiques, eux, sont persistés.
- Les sessions d'administration sont stockées dans la base : elles survivent à un redémarrage et expirent au bout de
  12 heures. Une restauration de sauvegarde rétablit aussi les sessions qu'elle contient, jusqu'à leur expiration.
- Sur un réseau local en HTTP, le navigateur de l'écran principal doit rester ouvert pendant la partie.
- Les jeux fournis sont volontairement simples : pas de blind test audio. Ils suivent le guide
  [docs/ADDING-A-GAME.md](docs/ADDING-A-GAME.md) pour en ajouter d'autres.

## Licence et ressources

PartyHub est distribué sous licence MIT (voir [LICENSE](LICENSE)).

Aucun graphisme, logo ni personnage n'est repris d'un produit existant. Les visages des personnages et les objets viennent d'illustrations libres, créditées dans [docs/CREDITS.md](docs/CREDITS.md).
Les contenus (questions du quiz, mots, prompts, cartes des jeux) sont fournis à titre d'exemple et modifiables dans le dossier de chaque jeu (`packages/games/src/<jeu>/*.fr.json`).
