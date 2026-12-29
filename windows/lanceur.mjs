/**
 * Lance PartyHub sur un ordinateur Windows : le serveur, puis Caddy pour le HTTPS (sans lui, les téléphones refusent
 * d'ouvrir leur micro et leur caméra). La fenêtre reste ouverte pendant la soirée ; la fermer arrête tout.
 *
 * Les parties et les réglages vivent dans %LOCALAPPDATA%\PartyHub : une mise à jour ou une désinstallation n'y touche pas.
 */
import { spawn, spawnSync } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { adresseLocale } from './reseau.mjs';

const ICI = path.dirname(fileURLToPath(import.meta.url));
const ESSAI = process.env.PARTYHUB_ESSAI === '1';
const DONNEES = process.env.PARTYHUB_DOSSIER ?? path.join(process.env.LOCALAPPDATA ?? os.homedir(), 'PartyHub');
const CADDY = path.join(DONNEES, 'certificats');
const RACINE = path.join(CADDY, 'pki', 'authorities', 'local', 'root.crt');
const PORT = 8282;
const dire = (texte = '') => console.log(texte);

mkdirSync(path.join(DONNEES, 'data'), { recursive: true });
mkdirSync(CADDY, { recursive: true });
const journal = path.join(DONNEES, 'lanceur.log');
writeFileSync(journal, '');
const noter = (bloc) => appendFileSync(journal, bloc);

const enfants = new Set();
let fini = false;

function lancer(nom, programme, args, env) {
  const enfant = spawn(programme, args, {
    cwd: ICI,
    env: { ...process.env, ...env },
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  });
  enfants.add(enfant);
  enfant.stdout.on('data', noter);
  enfant.stderr.on('data', noter);
  enfant.on('error', (err) => noter(`${nom} : ${err.message}\n`));
  const depuis = Date.now();
  enfant.on('exit', (code) => {
    enfants.delete(enfant);
    if (fini) return;
    noter(`${nom} s'est arrêté (code ${code}).\n`);
    // Le bouton « Redémarrer » de l'administration arrête le serveur : on le relance, comme le fait Docker.
    setTimeout(() => !fini && lancer(nom, programme, args, env), Date.now() - depuis < 5000 ? 5000 : 500);
  });
}

function arreter(code = 0) {
  if (fini) return;
  fini = true;
  for (const enfant of enfants) enfant.kill();
  process.exit(code);
}
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP', 'SIGBREAK']) process.on(signal, () => arreter());
process.on('exit', () => enfants.forEach((e) => e.kill()));

const libre = (port, hote) =>
  new Promise((resolve) => {
    const s = createServer();
    s.once('error', () => resolve(false));
    s.listen(port, hote, () => s.close(() => resolve(true)));
  });

async function attendre(condition, secondes) {
  for (let i = 0; i < secondes * 4; i++) {
    if (await condition()) return true;
    await new Promise((r) => setTimeout(r, 250));
  }
  return false;
}
const vivant = () =>
  fetch(`http://127.0.0.1:${PORT}/api/health`)
    .then((r) => r.ok)
    .catch(() => false);

const ouvrir = (url) => {
  if (!ESSAI) spawn('cmd', ['/c', 'start', '', url], { stdio: 'ignore', windowsHide: true }).unref();
};

/** Propose à Windows d'accepter le certificat de PartyHub. Windows affiche sa propre question : la réponse vous revient. */
function proposerCertificat() {
  const temoin = path.join(DONNEES, 'certificat-propose.txt');
  const empreinte = readFileSync(RACINE, 'utf8');
  if (ESSAI || (existsSync(temoin) && readFileSync(temoin, 'utf8') === empreinte)) return;
  dire('  Première fois : Windows va demander si vous faites confiance au certificat de PartyHub.');
  dire('  Il ne sert que sur ce PC, pour votre réseau. Répondez « Oui » pour éviter une alerte du navigateur.');
  dire();
  spawnSync('certutil', ['-user', '-addstore', 'Root', RACINE], { stdio: 'ignore', windowsHide: true });
  writeFileSync(temoin, empreinte);
}

async function principal() {
  dire();
  dire('  PartyHub démarre…');
  dire();
  const adresse = adresseLocale(os.networkInterfaces());
  if (!adresse) {
    dire('  Aucun réseau trouvé. Connectez ce PC à la box (Wi-Fi ou câble), puis relancez PartyHub.');
    return attendreTouche();
  }
  const dejaLa = path.join(DONNEES, 'adresse.txt');
  if (await vivant()) {
    dire('  PartyHub tourne déjà : j’ouvre sa page.');
    ouvrir(existsSync(dejaLa) ? readFileSync(dejaLa, 'utf8') : `https://${adresse}`);
    return;
  }
  const https = (await libre(443, '0.0.0.0')) ? 443 : 8443;
  const url = `https://${adresse}${https === 443 ? '' : `:${https}`}`;

  lancer('serveur', process.execPath, [path.join('app', 'packages', 'server', 'dist', 'index.js')], {
    NODE_ENV: 'production',
    HOST: '127.0.0.1',
    PORT: String(PORT),
    DATA_DIR: path.join(DONNEES, 'data'),
    BUILTIN_GAMES: process.env.BUILTIN_GAMES ?? 'on',
    COOKIE_SECURE: 'true',
    TRUST_PROXY: 'loopback',
    CLOUDFLARED_BIN: path.join(ICI, 'cloudflared.exe'),
  });
  lancer(
    'https',
    path.join(ICI, 'caddy.exe'),
    ['run', '--config', path.join(ICI, 'Caddyfile'), '--adapter', 'caddyfile'],
    {
      PARTYHUB_HOST: adresse,
      PARTYHUB_HTTPS_PORT: String(https),
      PARTYHUB_PORT: String(PORT),
      PARTYHUB_CADDY: CADDY.replaceAll('\\', '/'),
    },
  );

  if (!(await attendre(vivant, 60)) || !(await attendre(() => existsSync(RACINE), 30))) {
    dire('  PartyHub n’a pas démarré. Le détail est dans ce fichier :');
    dire(`  ${journal}`);
    return attendreTouche();
  }
  proposerCertificat();
  writeFileSync(dejaLa, url);

  dire('  ✔ PartyHub est prêt.');
  dire();
  dire(`     Adresse :          ${url}`);
  dire(`     Pour la TV :       la même adresse, dans l’application PartyHub TV ou un navigateur`);
  dire(`     Administration :   ${url}/admin`);
  const secret = path.join(DONNEES, 'data', 'admin-password.txt');
  if (existsSync(secret)) dire(`     Mot de passe :     dans le fichier ${secret}`);
  dire();
  dire('  Laissez cette fenêtre ouverte pendant la soirée. La fermer arrête PartyHub.');
  dire();
  ouvrir(url);
}

function attendreTouche() {
  if (ESSAI) return arreter(1);
  dire();
  dire('  Appuyez sur Entrée pour fermer.');
  process.stdin.once('data', () => arreter(1));
}

await principal();
