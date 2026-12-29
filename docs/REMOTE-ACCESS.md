# Accès à distance sécurisé

PartyHub est conçu pour le réseau local. Ouvrir le port 8282 directement sur Internet est déconseillé :
le trafic serait en clair et l'administration serait exposée.

Pour le seul réseau local, avec micro et caméra sur les téléphones, voir [HTTPS-LAN.md](HTTPS-LAN.md).

Pour jouer un soir avec des amis à distance, le plus simple est l'invitation intégrée. Les options A et B servent à un
accès permanent.

## Inviter à distance (intégré)

1. Une seule fois : menu → Administration → Système → Invités à distance → « Passer par Cloudflare pour toutes les
   salles ».
2. Créez une salle : son QR code passe par Cloudflare. Micro et caméra marchent sans certificat, à la maison comme
   ailleurs. La première salle de la soirée demande une à deux minutes, les suivantes sont immédiates.
3. Pour des amis absents : « Envoyer le lien à des amis absents », dans le salon de la TV.

Si Cloudflare ou internet est en panne, la salle revient à l'adresse de la maison et l'écrit. On peut aussi la choisir :
« Utiliser l'adresse de la maison ».

L'adresse est temporaire (`https://….trycloudflare.com`) et passe par Cloudflare : ni compte, ni nom de domaine, ni port
à ouvrir. Elle change à chaque ouverture, sans garantie de disponibilité. Elle se ferme après 30 minutes
sans salle, ou au bout de 8 heures.

Les invités arrivent par une entrée séparée du serveur : l'administration, le magasin et la création de salles leur sont
refusés, quels que soient les en-têtes envoyés. Cette option ne marche qu'avec l'image Docker, qui contient
`cloudflared`. Ailleurs, installez-le et indiquez son chemin dans `CLOUDFLARED_BIN`.

## Adresse fixe gratuite

Avec un compte Cloudflare gratuit, les invitations peuvent garder toujours la même adresse, en HTTPS et sans certificat à
installer : `https://ma-soiree.pages.dev`. Sans nom de domaine. À faire une seule fois :

1. Dans PartyHub : Administration → Système → Invités à distance → « Adresse fixe gratuite » → « Télécharger le
   programme (zip) ».
2. Sur <https://dash.cloudflare.com>, « Storage & Databases » → « KV » : créez un espace nommé `partyhub`.
3. « Workers & Pages » → « Create application » → « Drag and drop your files » : choisissez un nom (il sera dans
   l'adresse), déposez le zip et déployez. Il faut un projet **Pages**, dont l'adresse finit par `pages.dev` : un
   Worker de fichiers (« static assets ») refuse les liaisons. Accès direct :
   <https://dash.cloudflare.com/?to=/:account/workers-and-pages/create/pages>.
4. Dans ce projet, « Settings » → « Bindings » → « Add » → « KV namespace » : nom de variable `ADRESSE`, en majuscules, et
   l'espace `partyhub`.
5. La liaison ne compte qu'après un nouveau dépôt : « Create a new deployment », « Production », et le même zip.
6. Dans PartyHub, collez l'adresse du projet, puis « Enregistrer et vérifier ».

Les menus de Cloudflare peuvent changer de nom. L'adresse ne répond que lorsque l'accès à distance est ouvert depuis la
TV ; sinon elle affiche une page d'attente. Après une ouverture, comptez jusqu'à une minute avant que tous la voient.
L'administration, le magasin et la création de salles y restent fermés.

Le zip contient une clé : ne le publiez pas. L'offre gratuite est limitée à 100 000 requêtes par jour. En cas de panne de
cette adresse, PartyHub utilise l'adresse temporaire. Un Worker classique (`https://nom.compte.workers.dev`) convient
aussi : collez-y le contenu de `_worker.js`, avec la même liaison.

## Accès permanent

Deux options, par ordre de préférence.

## Option A (recommandée) : VPN

Installer un VPN maillé comme WireGuard ou Tailscale sur le serveur et sur les appareils qui en ont besoin.
Les joueurs à distance se connectent au VPN puis ouvrent l'adresse locale ou VPN du serveur. Aucun port n'est
ouvert sur la box, et l'administration n'est accessible qu'aux appareils autorisés.

## Option B : reverse proxy HTTPS

Obligatoire dès que le site est accessible depuis Internet : sans HTTPS, les mots de passe et les cookies voyagent en clair.

### 1. Prérequis

- Un nom de domaine pointant vers l'adresse publique de votre box.
- Redirection des ports 80 et 443 de la box vers le serveur (le port 80 sert au certificat Let's Encrypt).

### 2. Caddy (certificat automatique)

Exemple de `Caddyfile` :

```caddy
partyhub.example.com {
    # L'administration n'est jamais accessible depuis Internet.
    @admin path /admin /admin/* /api/admin /api/admin/*
    respond @admin 403

    # Transmission HTTP et WebSocket (Caddy gère l'upgrade automatiquement).
    # PartyHub n'est plus publié sur l'hôte : ce proxy rejoint le conteneur sur le réseau Docker (voir le README).
    reverse_proxy partyhub:8282

    header {
        Strict-Transport-Security "max-age=31536000"
        -Server
    }
}
```

Dans `.env`, passer `COOKIE_SECURE=true` puis relancer le conteneur :

```bash
sudo docker compose up -d
```

L'administration reste accessible sur le réseau local, par HTTPS : `https://<adresse-locale>/admin`.

### 3. Autres proxys

Nginx Proxy Manager, Traefik ou Nginx fonctionnent de la même façon. Trois points à ne pas oublier :

- transmettre les en-têtes `Upgrade` et `Connection` pour Socket.IO (`/socket.io/`) ;
- bloquer `/admin` et `/api/admin` depuis l'extérieur ;
- activer `COOKIE_SECURE=true`.

### 4. Adresse réelle des joueurs

Le proxy transmet l'adresse du joueur dans l'en-tête `X-Forwarded-For`. PartyHub ne le lit que si la connexion vient
d'un proxy de confiance (variable `TRUST_PROXY`, `loopback` par défaut dans le code, `172.16.0.0/12` dans `compose.yaml`). Avec Docker, la connexion arrive souvent
depuis la passerelle du réseau Docker, et non depuis le proxy : sans réglage, tous les joueurs semblent venir de la
même adresse, ce qui fausse le ralentissement des codes inconnus et les journaux.

Dans `.env`, indiquez le réseau Docker, puis relancez le conteneur :

```bash
TRUST_PROXY=172.16.0.0/12
```

```bash
sudo docker compose up -d
```

Ne mettez que le réseau du proxy. Une valeur trop large (par exemple `0.0.0.0/0`) permettrait à n'importe quel client
de se faire passer pour une autre adresse.

## Sécurité supplémentaire

- Changer le mot de passe administrateur pour une phrase longue et unique.
- Garder PartyHub à jour avec une version publiée (`git checkout vX.Y.Z`, puis `docker compose pull` et
  `docker compose up -d`, voir [MISE-A-JOUR.md](MISE-A-JOUR.md)).
- Ne pas publier le port 8282 à la fois en direct et derrière le proxy.
- Surveiller les journaux : `sudo docker compose logs --since 24h | grep -i "tentative"`.
